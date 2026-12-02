// 재전송 큐. 쓰기 요청(join, saveRating, updateProfile, logClick)을 localStorage에 남겨 두고 성공할 때까지 보낸다
// - join(낙관적 입장의 등록)이 큐에 있는 동안 그 clientToken을 쓰는 요청은 보류한다 (등록 전에 보내면 invalid_token)
//   등록이 끝나면 보류가 풀리고, 서버가 다른 토큰을 주면(복원) retoken으로 보류 요청의 토큰을 바꾼다
// - 같은 키(같은 참석자, 같은 제품의 saveRating 등)는 마지막 값 하나로 합친다
//   updateProfile은 필드 단위로 합친다 (수신 동의 변경과 한 병 변경이 겹쳐도 서로의 필드를 지우지 않는다)
// - 같은 키가 전송 중이면 끝난 뒤 최신 값으로 한 번만 다시 보낸다 (연속 탭 중복 전송 방지)
// - 모아 보내기 창: debounceMs 동안 같은 키 입력이 멈추면 보낸다 (선호와 태그 1초, 메모 1.5초)
//   창이 겹치면 더 늦게 끝나는 쪽 기준으로 한 건, maxWaitMs를 주면 계속 바뀌어도 그 안에는 보낸다
// - 재시도 가능 실패는 지수 백오프(상한 있음), online과 화면 복귀 때 즉시 재시도
// - 재시도해도 소용없는 오류는 큐에서 빼고 상태로 알린다
// - 묶어 보내기(batch): 같은 묶음 키(같은 참석자, 같은 회차의 saveRating)는 준비된 것을 모아 요청 하나로 보낸다
//   묶음 키마다 전송 중인 요청은 하나 (서버가 쓰기를 직렬화하므로 여러 개를 동시에 보내도 빨라지지 않는다. 그동안 쌓인 것은 다음 묶음으로)
// - 화면을 끄거나 앱을 전환하면(hidden, pagehide) 모아 보내기 창, 백오프, 동시 전송 제한을 무시하고 남은 요청을 keepalive로 바로 보낸다
//   응답을 받으면 평소처럼 처리하고, 못 받으면(페이지가 멈춤) 큐에 남아 화면이 돌아올 때 다시 보낸다 (서버 upsert라 중복 무해)

import { browserEnv, systemClock, type Clock, type PageEnv, type TimerHandle } from './env.ts'
import { isObject, readJson, writeJson, type KeyValueStorage } from './storage.ts'
import { isUuid } from '../lib/validate.ts'
import {
  isRetryable,
  type ApiFailure,
  type ApiResult,
  type QueuedRequest,
  type SendOptions,
  type TokenRequest,
  type UpdateProfileRequest,
} from './types.ts'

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
  /** busy(서버 잠금 대기 초과) 재시도 간격의 하한과 상한. 이 사이에서 무작위 */
  busyMinMs: number
  busyMaxMs: number
}

export const DEFAULT_BACKOFF: BackoffOptions = {
  baseMs: 2_000,
  factor: 2,
  maxMs: 30_000,
  jitter: 0.2,
  busyMinMs: 1_500,
  busyMaxMs: 3_000,
}

/** attempts번째 실패 뒤 대기 시간. random은 0 이상 1 미만 */
export function backoffDelay(attempts: number, options: BackoffOptions, random: () => number): number {
  const raw = Math.min(options.maxMs, options.baseMs * options.factor ** Math.max(0, attempts - 1))
  const spread = 1 - options.jitter + 2 * options.jitter * random()
  return Math.round(Math.min(options.maxMs, raw * spread))
}

/**
 * 실패 종류별 재시도 대기 시간
 * - busy: 서버가 다른 기기의 쓰기를 처리 중일 뿐이라 늘리지 않고 busyMinMs~busyMaxMs 사이 무작위로 다시 보낸다
 *   (지수 백오프로 16초까지 기다리면 잠금이 비어도 기록이 늦게 저장된다. 무작위 간격으로 기기끼리 다시 몰리지 않게)
 * - network, timeout, server_error: 지수 백오프
 * - 어느 쪽이든 maxMs를 넘지 않는다
 */
export function retryDelay(error: ApiFailure, attempts: number, options: BackoffOptions, random: () => number): number {
  if (error === 'busy') {
    const delay = options.busyMinMs + (options.busyMaxMs - options.busyMinMs) * random()
    return Math.round(Math.min(options.maxMs, delay))
  }
  return backoffDelay(attempts, options, random)
}

/** saveRating 합치기 키 */
export function ratingKey(eventId: string, token: string, productId: string): string {
  return `saveRating|${eventId}|${token}|${productId}`
}

/** updateProfile 합치기 키 */
export function profileKey(eventId: string, token: string): string {
  return `updateProfile|${eventId}|${token}`
}

/** join 키. 같은 clientToken의 등록은 마지막 입력 하나로 합친다 */
export function joinKey(eventId: string, clientToken: string): string {
  return `join|${eventId}|${clientToken}`
}

/**
 * 같은 참석자의 updateProfile 두 건을 필드 단위로 합친다. next에 있는 필드가 이기고, 없는 필드는 prev 값을 남긴다
 * (예: 수신 동의 변경이 큐에 있는 동안 한 병을 고르면 두 값을 함께 보낸다)
 */
export function mergeProfileRequests(prev: UpdateProfileRequest, next: UpdateProfileRequest): UpdateProfileRequest {
  const merged: UpdateProfileRequest = { action: 'updateProfile', token: next.token, eventId: next.eventId }
  const consentSms = next.consentSms !== undefined ? next.consentSms : prev.consentSms
  if (consentSms !== undefined) merged.consentSms = consentSms
  const homePick = next.homePick !== undefined ? next.homePick : prev.homePick
  if (homePick !== undefined) merged.homePick = homePick
  return merged
}

/** 같은 키의 새 요청이 들어올 때 남길 값. updateProfile만 필드 단위로 합치고 나머지는 새 값 */
function mergeQueued(prev: QueuedRequest, next: QueuedRequest): QueuedRequest {
  if (prev.action === 'updateProfile' && next.action === 'updateProfile') return mergeProfileRequests(prev, next)
  return next
}

let clickSeq = 0

/** 요청의 합치기 키. logClick은 클릭마다 따로 (취향 카드 클릭은 제품 ID 자리가 빈 칸) */
export function queueKey(req: QueuedRequest): string {
  switch (req.action) {
    case 'join':
      return joinKey(req.eventId, req.clientToken)
    case 'saveRating':
      return ratingKey(req.eventId, req.token, req.productId)
    case 'updateProfile':
      return profileKey(req.eventId, req.token)
    case 'logClick':
      return `logClick|${req.eventId}|${req.token}|${req.productId ?? ''}|${req.type}|${Date.now()}-${++clickSeq}`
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

export type QueueSend = (req: QueuedRequest, options?: SendOptions) => Promise<ApiResult<unknown>>

/** 묶어 보내기 설정 */
export interface QueueBatch {
  /** 묶음 키. 같은 키끼리 한 요청으로 보낸다. null이면 묶지 않고 하나씩 */
  key(req: QueuedRequest): string | null
  /** 한 요청에 담는 최대 수 */
  max: number
  /** 2건 이상을 한 요청으로 보낸다 (1건이면 send). 결과는 reqs와 같은 순서, 같은 길이 */
  send(reqs: QueuedRequest[], options?: SendOptions): Promise<ApiResult<unknown>[]>
}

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
  /** 묶어 보내기. 없으면 하나씩 */
  batch?: QueueBatch
  onSuccess?: (req: QueuedRequest, data: unknown) => void
  onReject?: (req: QueuedRequest, error: ApiFailure) => void
  /**
   * 큐 밖의 이유로 보류할 요청 (예: 등록에 실패한 세션의 기록). 같은 clientToken의 join이 큐에 있으면 묻지 않고 보류
   * 보류가 풀릴 조건이 바뀌면 flush()로 다시 확인시킨다
   */
  isHeld?: (req: TokenRequest) => boolean
}

export interface EnqueueOptions {
  /** 지정하면 이 시간 동안 같은 키 입력이 멈춘 뒤 보낸다. 없으면 즉시 */
  debounceMs?: number
  /** debounceMs와 함께 쓴다. 창이 처음 열린 뒤 이 시간이 지나면 입력이 계속돼도 보낸다 */
  maxWaitMs?: number
}

export interface SyncQueue {
  enqueue(req: QueuedRequest, options?: EnqueueOptions): void
  /** 여러 요청을 한꺼번에 넣는다 (묶음이 갈라지지 않게 다 넣은 뒤 보낸다) */
  enqueueMany(reqs: QueuedRequest[], options?: EnqueueOptions): void
  /** 백오프를 무시하고 지금 다시 시도 */
  flush(): void
  /**
   * 모아 보내기 창에서 기다리는 요청(선호, 태그, 메모)을 지금 보낸다 (화면을 떠날 때, 결과 조회 직전)
   * filter를 주면 그 요청만 (병을 넘길 때 그 병의 기록만)
   */
  flushDebounced(filter?: (req: QueuedRequest) => boolean): void
  /**
   * 화면을 끄거나 앱을 전환할 때: 창, 백오프, 동시 전송 제한 없이 남은 요청을 keepalive로 지금 보낸다
   * 보류 중이거나 이미 전송 중인 요청은 그대로 둔다. hidden, pagehide에서 자동으로 부른다
   */
  flushKeepalive(): void
  /** 창과 백오프를 모두 무시하고 지금 보낼 수 있는 요청을 보낸다 (동시 전송 제한, 묶음은 그대로). "기록 마치기" */
  sendAllNow(): void
  hasPending(key: string): boolean
  /** 남아 있는 요청 (보류 포함, 넣은 순서) */
  list(): QueuedRequest[]
  /**
   * from 토큰으로 쌓인 요청(join 제외)을 to 토큰으로 바꾼다 (복원으로 서버 토큰이 다를 때)
   * 같은 키가 이미 있으면 옮겨 온 요청이 최신 값으로 덮는다
   */
  retoken(eventId: string, from: string, to: string): void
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

const TOKEN_ACTIONS = new Set(['saveRating', 'updateProfile', 'logClick'])

function isStoredRequest(req: Record<string, unknown>): boolean {
  if (typeof req.eventId !== 'string' || typeof req.action !== 'string') return false
  if (req.action === 'join') {
    return isUuid(req.clientToken) && typeof req.name === 'string' && typeof req.phone === 'string' && typeof req.consentSms === 'boolean'
  }
  return TOKEN_ACTIONS.has(req.action) && typeof req.token === 'string'
}

function parseStored(raw: unknown): { key: string; req: QueuedRequest }[] {
  if (!isObject(raw) || raw.v !== QUEUE_VERSION || !Array.isArray(raw.entries)) return []
  const out: { key: string; req: QueuedRequest }[] = []
  for (const item of raw.entries as unknown[]) {
    if (!isObject(item) || typeof item.key !== 'string' || !isObject(item.req)) continue
    if (!isStoredRequest(item.req)) continue
    out.push({ key: item.key, req: item.req as unknown as QueuedRequest })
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
    isHeld,
  } = options
  const backoff: BackoffOptions = { ...DEFAULT_BACKOFF, ...options.backoff }

  const entries = new Map<string, Entry>()
  /** 전송 중인 키 → 보낸 version */
  const inFlight = new Map<string, number>()
  /** 전송 중인 요청 수 (묶음 하나 = 요청 하나) */
  let requestsInFlight = 0
  /** 묶음 키 → 전송 중인 요청 수 */
  const groupsInFlight = new Map<string, number>()
  const batch = options.batch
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

  /** 등록(join)이 끝나지 않은 토큰의 요청이면 보내지 않고 둔다 */
  function held(e: Entry): boolean {
    const req = e.req
    if (req.action === 'join') return false
    if (entries.has(joinKey(req.eventId, req.token))) return true
    try {
      return isHeld?.(req) ?? false
    } catch {
      return false
    }
  }

  function computeStatus(): SaveStatus {
    const pending = entries.size
    if (pending === 0) {
      if (lastRejected) return { state: 'error', pending, error: lastRejected, lastSavedAt }
      return { state: lastSavedAt === undefined ? 'idle' : 'saved', pending, lastSavedAt }
    }
    const active = [...entries.values()].filter((e) => !held(e))
    // 남은 요청이 모두 보류: 등록 실패로 막혀 있다 (다시 입장해야 풀림)
    if (active.length === 0) return { state: 'error', pending, error: lastRejected, lastSavedAt }
    const waitingRetry = active.every((e) => e.attempts > 0 && !inFlight.has(e.key))
    // 서버가 바쁘거나 늦은 재시도(busy, server_error, timeout)는 저장 중으로 보인다. 오프라인 문구는 연결이 끊겼을 때만 (12/2 사용자 선택)
    if (!env.isOnline() || (waitingRetry && lastRetryable === 'network')) {
      return { state: 'offline', pending, error: lastRetryable, lastSavedAt }
    }
    if (waitingRetry) return { state: 'saving', pending, error: lastRetryable, lastSavedAt }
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
    return inFlight.size === 0 && ![...entries.values()].some((e) => readyAt(e) <= now && !held(e))
  }

  function scheduleWake(): void {
    if (disposed) return
    const now = clock.now()
    let next = Infinity
    for (const e of entries.values()) {
      if (inFlight.has(e.key) || held(e)) continue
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

  function groupOf(e: Entry): string | null {
    if (!batch) return null
    try {
      return batch.key(e.req)
    } catch {
      return null
    }
  }

  /**
   * 보낼 수 있는 요청을 보낸다
   * urgent(화면을 끌 때): 창, 백오프, 동시 전송 제한을 무시하고 keepalive로. 보류, 전송 중인 요청은 건너뛴다
   */
  function pump(urgent = false): void {
    if (disposed) return
    const now = clock.now()
    const sendOptions: SendOptions | undefined = urgent ? { keepalive: true } : undefined
    const sendable = (e: Entry) => !inFlight.has(e.key) && !held(e) && (urgent || readyAt(e) <= now)
    for (const entry of entries.values()) {
      if (!urgent && requestsInFlight >= maxConcurrent) break
      if (!sendable(entry)) continue
      const group = groupOf(entry)
      if (group === null) {
        dispatch([entry], null, sendOptions)
        continue
      }
      // 같은 묶음이 전송 중이면 끝난 뒤 그동안 쌓인 것과 함께 보낸다
      if (!urgent && groupsInFlight.has(group)) continue
      const members = [entry]
      for (const other of entries.values()) {
        if (members.length >= (batch?.max ?? 1)) break
        if (other === entry || !sendable(other) || groupOf(other) !== group) continue
        members.push(other)
      }
      dispatch(members, group, sendOptions)
    }
    scheduleWake()
    notify()
  }

  function dispatch(members: Entry[], group: string | null, sendOptions: SendOptions | undefined): void {
    const sent = members.map((entry) => {
      inFlight.set(entry.key, entry.version)
      // 보낸 순간 창을 닫는다. 전송 중 바뀐 값은 새 창에서 모인다
      entry.debounceUntil = 0
      entry.maxWaitUntil = 0
      return { key: entry.key, req: entry.req, version: entry.version }
    })
    requestsInFlight += 1
    if (group !== null) groupsInFlight.set(group, (groupsInFlight.get(group) ?? 0) + 1)
    const network: ApiResult<unknown> = { ok: false, error: 'network', ms: 0 }
    let promise: Promise<ApiResult<unknown>[]>
    try {
      const reqs = sent.map((x) => x.req)
      const [first] = reqs
      // 1건은 단건 요청 (구버전 서버와 같은 형식)
      promise =
        reqs.length > 1 && batch
          ? batch.send(reqs, sendOptions)
          : first
            ? send(first, sendOptions).then((result) => [result])
            : Promise.resolve([])
    } catch {
      promise = Promise.resolve(sent.map(() => network))
    }
    promise
      .catch((): ApiResult<unknown>[] => sent.map(() => network))
      .then((results) => {
        requestsInFlight -= 1
        if (group !== null) {
          const left = (groupsInFlight.get(group) ?? 1) - 1
          if (left > 0) groupsInFlight.set(group, left)
          else groupsInFlight.delete(group)
        }
        sent.forEach((x, i) => complete(x.key, x.req, x.version, results[i] ?? network))
        persist()
        pump()
      })
  }

  /** 요청 하나의 결과 반영. 저장과 다음 전송은 dispatch가 묶음 단위로 한 번 */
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
        current.retryAt = now + retryDelay(result.error, current.attempts, backoff, random)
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
  }

  function enqueue(req: QueuedRequest, opts: EnqueueOptions = {}): void {
    enqueueMany([req], opts)
  }

  /** 여러 요청을 넣고 한 번에 보낸다 (하나씩 enqueue하면 첫 요청이 혼자 먼저 나가 묶음이 갈라진다) */
  function enqueueMany(reqs: QueuedRequest[], opts: EnqueueOptions = {}): void {
    if (disposed || reqs.length === 0) return
    for (const req of reqs) put(req, opts)
    persist()
    pump()
  }

  function put(req: QueuedRequest, opts: EnqueueOptions): void {
    const key = queueKey(req)
    const now = clock.now()
    const windowed = opts.debounceMs !== undefined && opts.debounceMs > 0
    const debounceUntil = windowed ? now + (opts.debounceMs ?? 0) : 0
    const maxWaitUntil = windowed && opts.maxWaitMs !== undefined && opts.maxWaitMs > 0 ? now + opts.maxWaitMs : 0
    const current = entries.get(key)
    if (current) {
      current.req = mergeQueued(current.req, req)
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
  }

  function flush(): void {
    for (const e of entries.values()) e.retryAt = 0
    pump()
  }

  function flushDebounced(filter?: (req: QueuedRequest) => boolean): void {
    for (const e of entries.values()) {
      if (filter && !filter(e.req)) continue
      e.debounceUntil = 0
      e.maxWaitUntil = 0
    }
    pump()
  }

  function sendAllNow(): void {
    for (const e of entries.values()) {
      e.retryAt = 0
      e.debounceUntil = 0
      e.maxWaitUntil = 0
    }
    pump()
  }

  function flushKeepalive(): void {
    for (const e of entries.values()) {
      e.debounceUntil = 0
      e.maxWaitUntil = 0
    }
    pump(true)
  }

  function retoken(eventId: string, from: string, to: string): void {
    if (disposed || from === to) return
    let moved = false
    for (const entry of [...entries.values()]) {
      const req = entry.req
      if (req.action === 'join' || req.eventId !== eventId || req.token !== from) continue
      // 보류 중인 요청은 전송 중일 수 없다. 혹시 전송 중이면 끝난 결과를 따른다
      if (inFlight.has(entry.key)) continue
      const next: QueuedRequest = { ...req, token: to }
      const key = queueKey(next)
      entries.delete(entry.key)
      const existing = entries.get(key)
      if (existing) {
        // 옮겨 온 요청이 최신 값 (updateProfile은 필드 단위로)
        existing.req = mergeQueued(existing.req, next)
        existing.version += 1
        existing.attempts = 0
        existing.retryAt = 0
        existing.debounceUntil = Math.max(existing.debounceUntil, entry.debounceUntil)
        if (entry.maxWaitUntil > 0) {
          existing.maxWaitUntil = existing.maxWaitUntil > 0 ? Math.min(existing.maxWaitUntil, entry.maxWaitUntil) : entry.maxWaitUntil
        }
      } else {
        entries.set(key, { ...entry, key, req: next })
      }
      moved = true
    }
    if (moved) {
      persist()
      pump()
    }
  }

  const unsubscribes = [env.onOnline(flush), env.onVisible(flush), env.onHidden(flushKeepalive)]

  // 복원한 요청이 있으면 시작하자마자 보낸다
  if (entries.size > 0) pump()

  return {
    enqueue,
    enqueueMany,
    flush,
    flushDebounced,
    flushKeepalive,
    sendAllNow,
    hasPending: (key) => entries.has(key),
    list: () => [...entries.values()].map((e) => e.req),
    retoken,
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
