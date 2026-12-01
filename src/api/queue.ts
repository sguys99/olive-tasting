// 재전송 큐. 쓰기 요청(saveRating, updateProfile, logClick)을 localStorage에 남겨 두고 성공할 때까지 보낸다
// - 같은 키(같은 참석자, 같은 제품의 saveRating 등)는 마지막 값 하나로 합친다
// - 같은 키가 전송 중이면 끝난 뒤 최신 값으로 한 번만 다시 보낸다 (연속 탭 중복 전송 방지)
// - 모아 보내기 창: debounceMs 동안 같은 키 입력이 멈추면 보낸다 (선호와 태그 1초, 메모 1.5초)
//   창이 겹치면 더 늦게 끝나는 쪽 기준으로 한 건, maxWaitMs를 주면 계속 바뀌어도 그 안에는 보낸다
// - 재시도 가능 실패는 지수 백오프(상한 있음), online과 화면 복귀 때 즉시 재시도
// - 재시도해도 소용없는 오류는 큐에서 빼고 상태로 알린다

import { browserEnv, systemClock, type Clock, type PageEnv, type TimerHandle } from './env.ts'
import { isObject, readJson, writeJson, type KeyValueStorage } from './storage.ts'
import { isRetryable, type ApiFailure, type ApiResult, type QueuedRequest } from './types.ts'

export const QUEUE_STORAGE_KEY = 'vp-queue'
const QUEUE_VERSION = 1

/**
 * 저장 상태 (DESIGN.md 5.9)
 * - idle: 아직 보낸 적 없음
 * - saving: 전송 중이거나 곧 보냄 (디바운스 대기 포함)
 * - saved: 남은 요청 없음
 * - offline: 재시도 대기 (연결 끊김, 서버 일시 오류)
 * - error: 재시도해도 소용없는 오류로 요청을 버림. 다음 성공 때 풀린다
 */
export type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'error'

export interface SaveStatus {
  state: SaveState
  /** 서버에 아직 반영되지 않은 요청 수 */
  pending: number
  /** error: 버린 요청의 오류, offline: 마지막 재시도 가능 실패 */
  error?: ApiFailure
  /** 마지막 전송 성공 시각 (epoch ms) */
  lastSavedAt?: number
}

export interface BackoffOptions {
  baseMs: number
  factor: number
  maxMs: number
  /** 0.2면 ±20% 흔들기 (여러 기기가 동시에 몰리지 않게) */
  jitter: number
}

export const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 2_000, factor: 2, maxMs: 30_000, jitter: 0.2 }

/** attempts번째 실패 뒤 대기 시간. random은 0 이상 1 미만 */
export function backoffDelay(attempts: number, options: BackoffOptions, random: () => number): number {
  const raw = Math.min(options.maxMs, options.baseMs * options.factor ** Math.max(0, attempts - 1))
  const spread = 1 - options.jitter + 2 * options.jitter * random()
  return Math.round(Math.min(options.maxMs, raw * spread))
}

/** saveRating 합치기 키 */
export function ratingKey(eventId: string, token: string, productId: string): string {
  return `saveRating|${eventId}|${token}|${productId}`
}

let clickSeq = 0

/** 요청의 합치기 키. logClick은 클릭마다 따로 */
export function queueKey(req: QueuedRequest): string {
  switch (req.action) {
    case 'saveRating':
      return ratingKey(req.eventId, req.token, req.productId)
    case 'updateProfile':
      return `updateProfile|${req.eventId}|${req.token}`
    case 'logClick':
      return `logClick|${req.eventId}|${req.token}|${req.productId}|${req.type}|${Date.now()}-${++clickSeq}`
  }
}

interface Entry {
  key: string
  req: QueuedRequest
  /** 마지막 변경 이후 연속 실패 수 */
  attempts: number
  /** 백오프 대기 끝 (epoch ms, 0이면 없음) */
  retryAt: number
  /** 모아 보내기 창 끝 (epoch ms, 0이면 없음). 마지막 입력마다 늦춰진다 */
  debounceUntil: number
  /** 창이 아무리 늦춰져도 이때는 보낸다 (epoch ms, 0이면 상한 없음) */
  maxWaitUntil: number
  /** 값이 바뀔 때마다 증가. 전송 중 값이 바뀌었는지 판단 */
  version: number
}

export type QueueSend = (req: QueuedRequest) => Promise<ApiResult<unknown>>

export interface SyncQueueOptions {
  send: QueueSend
  storage: KeyValueStorage
  storageKey?: string
  clock?: Clock
  env?: PageEnv
  random?: () => number
  backoff?: Partial<BackoffOptions>
  /** 동시에 보내는 요청 수 (서버가 LockService로 직렬화하므로 작게) */
  maxConcurrent?: number
  onSuccess?: (req: QueuedRequest, data: unknown) => void
  onReject?: (req: QueuedRequest, error: ApiFailure) => void
}

export interface EnqueueOptions {
  /** 지정하면 이 시간 동안 같은 키 입력이 멈춘 뒤 보낸다. 없으면 즉시 */
  debounceMs?: number
  /** debounceMs와 함께 쓴다. 창이 처음 열린 뒤 이 시간이 지나면 입력이 계속돼도 보낸다 */
  maxWaitMs?: number
}

export interface SyncQueue {
  enqueue(req: QueuedRequest, options?: EnqueueOptions): void
  /** 백오프를 무시하고 지금 다시 시도 */
  flush(): void
  /** 모아 보내기 창에서 기다리는 요청(선호, 태그, 메모)을 지금 보낸다 (화면을 떠날 때, 결과 조회 직전) */
  flushDebounced(): void
  hasPending(key: string): boolean
  getStatus(): SaveStatus
  /** 상태가 바뀔 때마다 호출. 해제 함수를 돌려준다 */
  subscribe(listener: (status: SaveStatus) => void): () => void
  /**
   * 지금 보낼 수 있는 요청이 모두 끝날 때까지 대기 (백오프, 모아 보내기 창 대기 요청은 기다리지 않음)
   * 결과 조회 직전에 flushDebounced와 함께 써서 방금 저장한 선호가 서버에 반영되게 한다
   */
  whenSettled(timeoutMs?: number): Promise<void>
  dispose(): void
}

const QUEUED_ACTIONS = new Set(['saveRating', 'updateProfile', 'logClick'])

function parseStored(raw: unknown): { key: string; req: QueuedRequest }[] {
  if (!isObject(raw) || raw.v !== QUEUE_VERSION || !Array.isArray(raw.entries)) return []
  const out: { key: string; req: QueuedRequest }[] = []
  for (const item of raw.entries as unknown[]) {
    if (!isObject(item) || typeof item.key !== 'string' || !isObject(item.req)) continue
    const req = item.req
    if (typeof req.action !== 'string' || !QUEUED_ACTIONS.has(req.action)) continue
    if (typeof req.token !== 'string' || typeof req.eventId !== 'string') continue
    out.push({ key: item.key, req: req as unknown as QueuedRequest })
  }
  return out
}

export function createSyncQueue(options: SyncQueueOptions): SyncQueue {
  const {
    send,
    storage,
    storageKey = QUEUE_STORAGE_KEY,
    clock = systemClock,
    env = browserEnv,
    random = Math.random,
    maxConcurrent = 2,
    onSuccess,
    onReject,
  } = options
  const backoff: BackoffOptions = { ...DEFAULT_BACKOFF, ...options.backoff }

  const entries = new Map<string, Entry>()
  /** 전송 중인 키 → 보낸 version */
  const inFlight = new Map<string, number>()
  const listeners = new Set<(status: SaveStatus) => void>()
  let settleWaiters: (() => void)[] = []
  let wakeTimer: TimerHandle | undefined
  let wakeAt = 0
  let lastSavedAt: number | undefined
  let lastRetryable: ApiFailure | undefined
  let lastRejected: ApiFailure | undefined
  let status: SaveStatus = { state: 'idle', pending: 0 }
  let disposed = false

  // 지난 방문에서 못 보낸 요청은 바로 보낸다
  for (const { key, req } of parseStored(readJson(storage, storageKey))) {
    entries.set(key, { key, req, attempts: 0, retryAt: 0, debounceUntil: 0, maxWaitUntil: 0, version: 0 })
  }

  function persist(): void {
    writeJson(storage, storageKey, {
      v: QUEUE_VERSION,
      entries: [...entries.values()].map(({ key, req }) => ({ key, req })),
    })
  }

  function computeStatus(): SaveStatus {
    const pending = entries.size
    if (pending === 0) {
      if (lastRejected) return { state: 'error', pending, error: lastRejected, lastSavedAt }
      return { state: lastSavedAt === undefined ? 'idle' : 'saved', pending, lastSavedAt }
    }
    const waitingRetry = [...entries.values()].every((e) => e.attempts > 0 && !inFlight.has(e.key))
    if (!env.isOnline() || waitingRetry) return { state: 'offline', pending, error: lastRetryable, lastSavedAt }
    return { state: 'saving', pending, lastSavedAt }
  }

  function notify(): void {
    const next = computeStatus()
    const changed =
      next.state !== status.state ||
      next.pending !== status.pending ||
      next.error !== status.error ||
      next.lastSavedAt !== status.lastSavedAt
    if (changed) {
      // 같은 상태면 같은 객체를 돌려준다 (useSyncExternalStore 스냅숏)
      status = next
      for (const listener of [...listeners]) {
        try {
          listener(status)
        } catch {
          // 화면 쪽 오류가 큐를 멈추지 않게
        }
      }
    }
    if (settleWaiters.length > 0 && isSettled()) {
      const waiters = settleWaiters
      settleWaiters = []
      waiters.forEach((resolve) => resolve())
    }
  }

  function readyAt(e: Entry): number {
    const windowEnd = e.maxWaitUntil > 0 ? Math.min(e.debounceUntil, e.maxWaitUntil) : e.debounceUntil
    return Math.max(e.retryAt, windowEnd)
  }

  function isSettled(): boolean {
    const now = clock.now()
    return inFlight.size === 0 && ![...entries.values()].some((e) => readyAt(e) <= now)
  }

  function scheduleWake(): void {
    if (disposed) return
    const now = clock.now()
    let next = Infinity
    for (const e of entries.values()) {
      if (inFlight.has(e.key)) continue
      const at = readyAt(e)
      if (at > now && at < next) next = at
    }
    if (next === Infinity) {
      if (wakeTimer !== undefined) clock.clearTimeout(wakeTimer)
      wakeTimer = undefined
      wakeAt = 0
      return
    }
    if (wakeTimer !== undefined && wakeAt === next) return
    if (wakeTimer !== undefined) clock.clearTimeout(wakeTimer)
    wakeAt = next
    wakeTimer = clock.setTimeout(() => {
      wakeTimer = undefined
      wakeAt = 0
      pump()
    }, next - now)
  }

  function pump(): void {
    if (disposed) return
    const now = clock.now()
    for (const entry of entries.values()) {
      if (inFlight.size >= maxConcurrent) break
      if (inFlight.has(entry.key) || readyAt(entry) > now) continue
      dispatch(entry)
    }
    scheduleWake()
    notify()
  }

  function dispatch(entry: Entry): void {
    const { key, req, version } = entry
    inFlight.set(key, version)
    // 보낸 순간 창을 닫는다. 전송 중 바뀐 값은 새 창에서 모인다
    entry.debounceUntil = 0
    entry.maxWaitUntil = 0
    let promise: Promise<ApiResult<unknown>>
    try {
      promise = send(req)
    } catch {
      promise = Promise.resolve({ ok: false, error: 'network', ms: 0 })
    }
    promise
      .catch((): ApiResult<unknown> => ({ ok: false, error: 'network', ms: 0 }))
      .then((result) => complete(key, req, version, result))
  }

  function complete(key: string, req: QueuedRequest, version: number, result: ApiResult<unknown>): void {
    inFlight.delete(key)
    const current = entries.get(key)
    const changed = current !== undefined && current.version !== version
    const now = clock.now()

    if (result.ok) {
      lastSavedAt = now
      lastRetryable = undefined
      lastRejected = undefined
      if (current && !changed) entries.delete(key)
      else if (current) {
        // 전송 중 바뀐 최신 값을 한 번 더 보낸다
        current.attempts = 0
        current.retryAt = 0
      }
      try {
        onSuccess?.(req, result.data)
      } catch {
        // 무시
      }
    } else if (isRetryable(result.error)) {
      lastRetryable = result.error
      if (current) {
        current.attempts += 1
        current.retryAt = now + backoffDelay(current.attempts, backoff, random)
      }
    } else {
      lastRejected = result.error
      // 바뀐 값은 통과할 수도 있으니 남긴다
      if (current && !changed) entries.delete(key)
      try {
        onReject?.(req, result.error)
      } catch {
        // 무시
      }
    }
    persist()
    pump()
  }

  function enqueue(req: QueuedRequest, opts: EnqueueOptions = {}): void {
    if (disposed) return
    const key = queueKey(req)
    const now = clock.now()
    const windowed = opts.debounceMs !== undefined && opts.debounceMs > 0
    const debounceUntil = windowed ? now + (opts.debounceMs ?? 0) : 0
    const maxWaitUntil = windowed && opts.maxWaitMs !== undefined && opts.maxWaitMs > 0 ? now + opts.maxWaitMs : 0
    const current = entries.get(key)
    if (current) {
      current.req = req
      current.version += 1
      if (windowed) {
        // 열린 창에 섞이면 더 늦게 끝나는 쪽 기준 (선호 1초 창에 메모 1.5초가 들어오는 경우 등)
        current.debounceUntil = Math.max(current.debounceUntil, debounceUntil)
        // 상한은 창이 처음 열린 때 기준으로 고정 (계속 눌러도 늦춰지지 않게)
        if (maxWaitUntil > 0 && current.maxWaitUntil === 0) current.maxWaitUntil = maxWaitUntil
      } else {
        current.debounceUntil = 0
        current.maxWaitUntil = 0
      }
      // 사용자가 다시 입력한 때가 재시도하기 좋은 때
      current.retryAt = 0
    } else {
      entries.set(key, { key, req, attempts: 0, retryAt: 0, debounceUntil, maxWaitUntil, version: 0 })
    }
    persist()
    pump()
  }

  function flush(): void {
    for (const e of entries.values()) e.retryAt = 0
    pump()
  }

  function flushDebounced(): void {
    for (const e of entries.values()) {
      e.debounceUntil = 0
      e.maxWaitUntil = 0
    }
    pump()
  }

  const unsubscribes = [env.onOnline(flush), env.onVisible(flush), env.onHidden(flushDebounced)]

  // 복원한 요청이 있으면 시작하자마자 보낸다
  if (entries.size > 0) pump()

  return {
    enqueue,
    flush,
    flushDebounced,
    hasPending: (key) => entries.has(key),
    getStatus: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    whenSettled(timeoutMs = 5_000) {
      if (isSettled()) return Promise.resolve()
      return new Promise<void>((resolve) => {
        let done = false
        const finish = () => {
          if (done) return
          done = true
          clock.clearTimeout(timer)
          settleWaiters = settleWaiters.filter((w) => w !== finish)
          resolve()
        }
        const timer = clock.setTimeout(finish, timeoutMs)
        settleWaiters.push(finish)
      })
    },
    dispose() {
      disposed = true
      unsubscribes.forEach((off) => off())
      if (wakeTimer !== undefined) clock.clearTimeout(wakeTimer)
      wakeTimer = undefined
      const waiters = settleWaiters
      settleWaiters = []
      waiters.forEach((resolve) => resolve())
      listeners.clear()
    },
  }
}
