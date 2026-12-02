import { describe, expect, it } from 'vitest'
import { backoffDelay, createSyncQueue, DEFAULT_BACKOFF, QUEUE_STORAGE_KEY, retryDelay, type SaveStatus } from './queue.ts'
import { createMemoryStorage } from './storage.ts'
import { createFakeClock, createFakeEnv, deferred, flushPromises, type Deferred } from './test-helpers.ts'
import type { ApiFailure, ApiResult, QueuedRequest, SaveRatingRequest, SendOptions } from './types.ts'

const TOKEN = '00000000-0000-4000-8000-000000000001'
const EVENT = '20261208-picb'

function rating(productId: string, value: 1 | 2 | 3, memo = ''): SaveRatingRequest {
  return { action: 'saveRating', token: TOKEN, eventId: EVENT, productId, rating: value, tags: [], memo }
}

const OK: ApiResult<unknown> = { ok: true, data: { updatedAt: '2026-12-08T10:30:00.000Z' }, ms: 1 }
const failWith = (error: ApiFailure): ApiResult<unknown> => ({ ok: false, error, ms: 1 })

/** 요청마다 수동으로 응답하는 가짜 전송 */
function manualSend() {
  const calls: { req: QueuedRequest; reply: Deferred<ApiResult<unknown>> }[] = []
  const send = (req: QueuedRequest) => {
    const reply = deferred<ApiResult<unknown>>()
    calls.push({ req, reply })
    return reply.promise
  }
  return { calls, send }
}

/** 정해진 응답을 바로 돌려주는 가짜 전송 */
function scriptedSend(script: (req: QueuedRequest, n: number) => ApiResult<unknown>) {
  const calls: QueuedRequest[] = []
  let n = 0
  const send = (req: QueuedRequest) => {
    calls.push(req)
    return Promise.resolve(script(req, ++n))
  }
  return { calls, send }
}

function setup(send: (req: QueuedRequest) => Promise<ApiResult<unknown>>, extra: { storage?: ReturnType<typeof createMemoryStorage> } = {}) {
  const clock = createFakeClock()
  const env = createFakeEnv()
  const storage = extra.storage ?? createMemoryStorage()
  const rejected: ApiFailure[] = []
  const queue = createSyncQueue({
    send,
    storage,
    clock,
    env,
    random: () => 0.5, // 흔들기 없음
    onReject: (_req, error) => rejected.push(error),
  })
  const states: SaveStatus['state'][] = []
  queue.subscribe((s) => states.push(s.state))
  return { queue, clock, env, storage, rejected, states }
}

describe('백오프 계산', () => {
  it('2배씩 늘고 상한에서 멈춘다', () => {
    const noJitter = () => 0.5
    expect(backoffDelay(1, DEFAULT_BACKOFF, noJitter)).toBe(2_000)
    expect(backoffDelay(2, DEFAULT_BACKOFF, noJitter)).toBe(4_000)
    expect(backoffDelay(3, DEFAULT_BACKOFF, noJitter)).toBe(8_000)
    expect(backoffDelay(10, DEFAULT_BACKOFF, noJitter)).toBe(30_000)
    // 흔들기 ±20%, 상한은 넘지 않음
    expect(backoffDelay(1, DEFAULT_BACKOFF, () => 0)).toBe(1_600)
    expect(backoffDelay(10, DEFAULT_BACKOFF, () => 0.999)).toBe(30_000)
  })

  it('busy는 횟수와 무관하게 1.5~3초 사이 무작위, 그 외는 지수 백오프', () => {
    expect(retryDelay('busy', 1, DEFAULT_BACKOFF, () => 0)).toBe(1_500)
    expect(retryDelay('busy', 1, DEFAULT_BACKOFF, () => 0.5)).toBe(2_250)
    expect(retryDelay('busy', 4, DEFAULT_BACKOFF, () => 0.5)).toBe(2_250)
    expect(retryDelay('busy', 10, DEFAULT_BACKOFF, () => 0.999)).toBeLessThan(3_000)
    // 상한(maxMs)은 busy에도 적용
    expect(retryDelay('busy', 1, { ...DEFAULT_BACKOFF, maxMs: 1_000 }, () => 0.5)).toBe(1_000)
    for (const error of ['network', 'timeout', 'server_error'] as const) {
      expect(retryDelay(error, 1, DEFAULT_BACKOFF, () => 0.5)).toBe(2_000)
      expect(retryDelay(error, 4, DEFAULT_BACKOFF, () => 0.5)).toBe(16_000)
    }
  })
})

/** random 0.5일 때 busy 재시도 간격 */
const BUSY_DELAY = retryDelay('busy', 1, DEFAULT_BACKOFF, () => 0.5)

describe('재전송 큐', () => {
  it('즉시 보내고 성공하면 saved', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock, states } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3))
    expect(queue.getStatus().state).toBe('saving')
    await clock.advance(0)
    expect(calls).toHaveLength(1)
    expect(queue.getStatus()).toMatchObject({ state: 'saved', pending: 0 })
    expect(states).toEqual(['saving', 'saved'])
  })

  it('전송 중 같은 제품을 여러 번 바꾸면 끝난 뒤 최신 값으로 한 번만 다시 보낸다', async () => {
    const { calls, send } = manualSend()
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 1))
    queue.enqueue(rating('trofico-4drops', 2))
    queue.enqueue(rating('trofico-4drops', 3))
    await clock.advance(0)
    expect(calls).toHaveLength(1)
    expect((calls[0]?.req as SaveRatingRequest).rating).toBe(1)

    calls[0]?.reply.resolve(OK)
    await clock.advance(0)
    expect(calls).toHaveLength(2)
    expect((calls[1]?.req as SaveRatingRequest).rating).toBe(3)

    calls[1]?.reply.resolve(OK)
    await clock.advance(0)
    expect(calls).toHaveLength(2)
    expect(queue.getStatus().state).toBe('saved')
  })

  it('재시도 대기 중에 쌓인 같은 제품 요청은 마지막 값 하나로 합친다', async () => {
    const { calls, send } = scriptedSend((_req, n) => (n === 1 ? failWith('network') : OK))
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 1))
    await clock.advance(0)
    expect(queue.getStatus()).toMatchObject({ state: 'offline', pending: 1, error: 'network' })
    // 백오프 대기 중 메모 입력 두 번: 디바운스가 끝나면 마지막 값 하나만 보낸다
    calls.length = 0
    queue.enqueue(rating('trofico-4drops', 2), { debounceMs: 1500 })
    queue.enqueue(rating('trofico-4drops', 3), { debounceMs: 1500 })
    await clock.advance(1500)
    expect(calls).toHaveLength(1)
    expect((calls[0] as SaveRatingRequest).rating).toBe(3)
    expect(queue.getStatus().pending).toBe(0)
  })

  it('서버가 바빠 재시도를 기다리는 동안은 offline이 아니라 saving', async () => {
    const { send } = scriptedSend((_req, n) => (n === 1 ? failWith('busy') : OK))
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3))
    await clock.advance(0)
    expect(queue.getStatus()).toMatchObject({ state: 'saving', pending: 1, error: 'busy' })
    await clock.advance(BUSY_DELAY - 1)
    expect(queue.getStatus().state).toBe('saving')
    await clock.advance(1)
    expect(queue.getStatus().state).toBe('saved')
  })

  it('busy가 이어져도 간격을 늘리지 않고 짧게 다시 보낸다', async () => {
    const { calls, send } = scriptedSend((_req, n) => (n <= 4 ? failWith('busy') : OK))
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3))
    await clock.advance(0)
    for (let i = 2; i <= 5; i++) {
      await clock.advance(BUSY_DELAY - 1)
      expect(calls).toHaveLength(i - 1)
      await clock.advance(1)
      expect(calls).toHaveLength(i)
    }
    expect(queue.getStatus().state).toBe('saved')
  })

  it('다른 제품은 각각 보낸다', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3))
    queue.enqueue(rating('vassilakis-mg200', 2))
    queue.enqueue(rating('vassilakis-eg200', 1))
    await clock.advance(0)
    expect(calls.map((r) => (r as SaveRatingRequest).productId)).toEqual([
      'trofico-4drops',
      'vassilakis-mg200',
      'vassilakis-eg200',
    ])
  })

  it('busy 외 재시도 가능 실패는 지수 백오프로 다시 보낸다', async () => {
    const { calls, send } = scriptedSend((_req, n) => (n <= 3 ? failWith(n === 2 ? 'server_error' : 'timeout') : OK))
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3))
    await clock.advance(0)
    expect(calls).toHaveLength(1)
    await clock.advance(1_999)
    expect(calls).toHaveLength(1)
    await clock.advance(1)
    expect(calls).toHaveLength(2) // 2초 뒤
    await clock.advance(3_999)
    expect(calls).toHaveLength(2)
    await clock.advance(1)
    expect(calls).toHaveLength(3) // 4초 뒤
    await clock.advance(8_000)
    expect(calls).toHaveLength(4) // 8초 뒤 성공
    expect(queue.getStatus().state).toBe('saved')
  })

  it('online, 화면 복귀 때 백오프를 기다리지 않고 바로 재시도', async () => {
    const { calls, send } = scriptedSend((_req, n) => (n === 1 ? failWith('network') : n === 2 ? failWith('server_error') : OK))
    const { queue, clock, env } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3))
    await clock.advance(0)
    env.online = false
    expect(calls).toHaveLength(1)

    env.goOnline()
    await clock.advance(0)
    expect(calls).toHaveLength(2)

    env.hide()
    env.show()
    await clock.advance(0)
    expect(calls).toHaveLength(3)
    expect(queue.getStatus().state).toBe('saved')
  })

  it('navigator.onLine이 false면 상태는 offline', async () => {
    const { send } = manualSend()
    const { queue, env } = setup(send)
    env.online = false
    queue.enqueue(rating('trofico-4drops', 3))
    expect(queue.getStatus().state).toBe('offline')
  })

  it.each<ApiFailure>(['invalid_input', 'unknown_event', 'invalid_token', 'write_locked'])(
    '재시도 불가 오류(%s)는 큐에서 빼고 error 상태로 알린다',
    async (code) => {
      const { calls, send } = scriptedSend((_req, n) => (n === 1 ? failWith(code) : OK))
      const { queue, clock, rejected } = setup(send)
      queue.enqueue(rating('trofico-4drops', 3))
      await clock.advance(60_000)
      expect(calls).toHaveLength(1)
      expect(rejected).toEqual([code])
      expect(queue.getStatus()).toMatchObject({ state: 'error', error: code, pending: 0 })

      // 다음 성공 때 error가 풀린다
      queue.enqueue(rating('vassilakis-mg200', 2))
      await clock.advance(0)
      expect(queue.getStatus().state).toBe('saved')
    },
  )

  it('디바운스: 입력이 멈추고 1.5초 뒤 한 번만 보낸다', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3, '풀'), { debounceMs: 1500 })
    await clock.advance(1000)
    queue.enqueue(rating('trofico-4drops', 3, '풀향'), { debounceMs: 1500 })
    await clock.advance(1000)
    queue.enqueue(rating('trofico-4drops', 3, '풀향이 진함'), { debounceMs: 1500 })
    expect(queue.getStatus().state).toBe('saving')
    await clock.advance(1499)
    expect(calls).toHaveLength(0)
    await clock.advance(1)
    expect(calls).toHaveLength(1)
    expect((calls[0] as SaveRatingRequest).memo).toBe('풀향이 진함')
  })

  it('디바운스 중 즉시 요청(창 없음)이 오면 기다리지 않고 최신 값으로 보낸다', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3, '메모'), { debounceMs: 1500 })
    await clock.advance(500)
    queue.enqueue(rating('trofico-4drops', 2, '메모'))
    await clock.advance(0)
    expect(calls).toHaveLength(1)
    await clock.advance(5000)
    expect(calls).toHaveLength(1)
  })

  it('모아 보내기 창이 겹치면 더 늦게 끝나는 쪽 기준으로 한 건', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3, '메모'), { debounceMs: 1500 }) // 1500에 끝남
    await clock.advance(200)
    queue.enqueue(rating('trofico-4drops', 2, '메모'), { debounceMs: 1000, maxWaitMs: 3000 }) // 1200 < 1500
    await clock.advance(1299)
    expect(calls).toHaveLength(0)
    await clock.advance(1)
    expect(calls).toHaveLength(1)
    expect((calls[0] as SaveRatingRequest).rating).toBe(2)
  })

  it('maxWaitMs: 창이 계속 늦춰져도 처음 열린 뒤 상한에 보낸다', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock } = setup(send)
    const start = clock.now()
    for (let i = 0; i < 10; i++) {
      queue.enqueue(rating('trofico-4drops', ((i % 3) + 1) as 1 | 2 | 3), { debounceMs: 1000, maxWaitMs: 3000 })
      await clock.advance(400)
      if (clock.now() - start < 3000) expect(calls).toHaveLength(0)
    }
    // 3000에 1건 (그때까지의 최신 값 i = 7), 마지막 입력(3600) 1초 뒤 1건
    expect(calls).toHaveLength(1)
    expect((calls[0] as SaveRatingRequest).rating).toBe(2)
    await clock.advance(600)
    expect(calls).toHaveLength(2)
    expect((calls[1] as SaveRatingRequest).rating).toBe(1)
  })

  it('전송 중 바뀐 값은 새 창이 끝난 뒤 최신 값으로 한 번만 보낸다', async () => {
    const { calls, send } = manualSend()
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 1), { debounceMs: 1000, maxWaitMs: 3000 })
    await clock.advance(1000)
    expect(calls).toHaveLength(1)
    queue.enqueue(rating('trofico-4drops', 2), { debounceMs: 1000, maxWaitMs: 3000 })
    await clock.advance(300)
    queue.enqueue(rating('trofico-4drops', 3), { debounceMs: 1000, maxWaitMs: 3000 })
    calls[0]?.reply.resolve(OK)
    await clock.advance(999)
    expect(calls).toHaveLength(1)
    await clock.advance(1)
    expect(calls).toHaveLength(2)
    expect((calls[1]?.req as SaveRatingRequest).rating).toBe(3)
    calls[1]?.reply.resolve(OK)
    await clock.advance(10_000)
    expect(calls).toHaveLength(2)
    expect(queue.getStatus().state).toBe('saved')
  })

  it('화면을 떠나면 모아 보내기 창(선호 1초, 상한 포함)의 요청도 바로 보낸다', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock, env } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3), { debounceMs: 1000, maxWaitMs: 3000 })
    env.hide()
    await clock.advance(0)
    expect(calls).toHaveLength(1)
    await clock.advance(5000)
    expect(calls).toHaveLength(1)
  })

  it('화면을 떠나면 디바운스 대기 요청을 바로 보낸다', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock, env } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3, '메모'), { debounceMs: 1500 })
    env.hide()
    await clock.advance(0)
    expect(calls).toHaveLength(1)
  })

  it('localStorage에 남겨 두고 다음 방문 때 이어서 보낸다', async () => {
    const storage = createMemoryStorage()
    const first = setup(scriptedSend(() => failWith('network')).send, { storage })
    first.queue.enqueue(rating('trofico-4drops', 3))
    first.queue.enqueue({ action: 'logClick', token: TOKEN, eventId: EVENT, productId: 'trofico-4drops', type: 'shop' })
    await first.clock.advance(0)
    first.queue.dispose()
    expect(storage.getItem(QUEUE_STORAGE_KEY)).toContain('trofico-4drops')

    const { calls, send } = scriptedSend(() => OK)
    const second = setup(send, { storage })
    await second.clock.advance(0)
    expect(calls.map((r) => r.action).sort()).toEqual(['logClick', 'saveRating'])
    expect(second.queue.getStatus().pending).toBe(0)
  })

  it('저장된 큐가 손상되어도 빈 큐로 시작한다', async () => {
    const storage = createMemoryStorage({ [QUEUE_STORAGE_KEY]: '{not json' })
    const { calls, send } = scriptedSend(() => OK)
    const { queue } = setup(send, { storage })
    expect(queue.getStatus().pending).toBe(0)
    expect(calls).toHaveLength(0)
  })

  it('whenSettled: 보낼 수 있는 요청이 끝나면 풀린다', async () => {
    const { calls, send } = manualSend()
    const { queue, clock } = setup(send)
    queue.enqueue(rating('trofico-4drops', 3))
    let settled = false
    void queue.whenSettled().then(() => (settled = true))
    await clock.advance(0)
    expect(settled).toBe(false)
    calls[0]?.reply.resolve(OK)
    await clock.advance(0)
    expect(settled).toBe(true)
  })

  it('logClick은 합치지 않는다', async () => {
    const { calls, send } = scriptedSend(() => OK)
    const { queue, clock } = setup(send)
    const click: QueuedRequest = { action: 'logClick', token: TOKEN, eventId: EVENT, productId: 'trofico-4drops', type: 'shop' }
    queue.enqueue(click)
    queue.enqueue(click)
    await clock.advance(0)
    expect(calls).toHaveLength(2)
  })

  it('join이 큐에 있으면 같은 토큰 요청은 보류, retoken으로 서버 토큰으로 바꾸고 같은 키는 최신 값으로 덮는다', async () => {
    const { calls, send } = manualSend()
    const { queue, clock } = setup(send)
    const SERVER = '00000000-0000-4000-8000-000000000002'
    queue.enqueue({ action: 'join', eventId: EVENT, name: '홍길동', phone: '01000000000', consentPrivacy: true, consentSms: false, clientToken: TOKEN })
    queue.enqueue(rating('trofico-4drops', 3))
    queue.enqueue({ action: 'updateProfile', token: TOKEN, eventId: EVENT, consentSms: true })
    // 이전 방문에서 서버 토큰으로 못 보낸 같은 제품 기록 (전송 중)
    queue.enqueue({ ...rating('trofico-4drops', 1), token: SERVER })
    await clock.advance(10_000)
    expect(calls.map((c) => c.req.action)).toEqual(['join', 'saveRating'])
    expect(calls[1]?.req).toMatchObject({ token: SERVER, rating: 1 })
    let settled = false
    void queue.whenSettled().then(() => (settled = true))
    await clock.advance(0)
    expect(settled).toBe(false)

    queue.retoken(EVENT, TOKEN, SERVER)
    calls[0]?.reply.resolve({ ok: true, data: {}, ms: 1 })
    await clock.advance(0)
    expect(calls[2]?.req).toMatchObject({ action: 'updateProfile', token: SERVER })
    // 전송 중이던 같은 키는 끝난 뒤 옮겨 온 최신 값(선호 3)으로 한 번 더
    calls[1]?.reply.resolve(OK)
    await clock.advance(0)
    expect(calls[3]?.req).toMatchObject({ action: 'saveRating', token: SERVER, rating: 3 })
    expect(queue.list().every((r) => r.action !== 'join' && r.token === SERVER)).toBe(true)
    calls[2]?.reply.resolve(OK)
    calls[3]?.reply.resolve(OK)
    await clock.advance(0)
    expect(queue.getStatus()).toMatchObject({ state: 'saved', pending: 0 })
    expect(settled).toBe(true)
  })

  it('isHeld: 밖에서 보류한 요청만 남으면 error 상태, 풀리면 flush로 보낸다', async () => {
    const { calls, send } = scriptedSend(() => OK)
    let hold = true
    const queue = createSyncQueue({ send, storage: createMemoryStorage(), clock: createFakeClock(), env: createFakeEnv(), isHeld: () => hold })
    queue.enqueue(rating('trofico-4drops', 3))
    await flushPromises()
    expect(calls).toHaveLength(0)
    expect(queue.getStatus()).toMatchObject({ state: 'error', pending: 1 })
    hold = false
    queue.flush()
    await flushPromises()
    expect(calls).toHaveLength(1)
    expect(queue.getStatus()).toMatchObject({ state: 'saved', pending: 0 })
  })
})

describe('재전송 큐 묶어 보내기와 keepalive', () => {
  const IDS = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

  /** 단건 전송과 묶음 전송을 모두 수동으로 응답하는 가짜 */
  function batchSetup(options: { max?: number } = {}) {
    const singles: { req: QueuedRequest; options: SendOptions | undefined; reply: Deferred<ApiResult<unknown>> }[] = []
    const batches: { reqs: QueuedRequest[]; options: SendOptions | undefined; reply: Deferred<ApiResult<unknown>[]> }[] = []
    const clock = createFakeClock()
    const env = createFakeEnv()
    const succeeded: string[] = []
    const rejected: ApiFailure[] = []
    const queue = createSyncQueue({
      send: (req, opts) => {
        const reply = deferred<ApiResult<unknown>>()
        singles.push({ req, options: opts, reply })
        return reply.promise
      },
      batch: {
        key: (req) => (req.action === 'saveRating' ? `g|${req.token}` : null),
        max: options.max ?? 6,
        send: (reqs, opts) => {
          const reply = deferred<ApiResult<unknown>[]>()
          batches.push({ reqs, options: opts, reply })
          return reply.promise
        },
      },
      storage: createMemoryStorage(),
      clock,
      env,
      random: () => 0.5,
      onSuccess: (req) => succeeded.push(req.action === 'saveRating' ? req.productId : req.action),
      onReject: (_req, error) => rejected.push(error),
    })
    return { queue, clock, env, singles, batches, succeeded, rejected }
  }

  const productOf = (req: QueuedRequest | undefined) => (req?.action === 'saveRating' ? req.productId : '')

  it('준비된 6건은 요청 하나로 보내고, 성공하면 항목마다 onSuccess', async () => {
    const { queue, clock, singles, batches, succeeded } = batchSetup()
    for (const id of IDS) queue.enqueue(rating(id, 3), { debounceMs: 1000, maxWaitMs: 3000 })
    await clock.advance(1000)
    expect(singles).toHaveLength(0)
    expect(batches).toHaveLength(1)
    expect(batches[0]?.reqs.map(productOf)).toEqual(IDS)
    batches[0]?.reply.resolve(IDS.map(() => OK))
    await clock.advance(0)
    expect(succeeded).toEqual(IDS)
    expect(queue.getStatus()).toMatchObject({ state: 'saved', pending: 0 })
  })

  it('1건이면 단건 요청 (구버전 서버와 같은 형식)', async () => {
    const { queue, clock, singles, batches } = batchSetup()
    queue.enqueue(rating(IDS[0] ?? '', 2))
    await clock.advance(0)
    expect(batches).toHaveLength(0)
    expect(singles.map((s) => s.req.action)).toEqual(['saveRating'])
  })

  it('묶음 상한을 넘으면 나눠 보낸다', async () => {
    const { queue, clock, batches, singles } = batchSetup({ max: 4 })
    queue.enqueueMany(IDS.map((id) => rating(id, 1)))
    await clock.advance(0)
    expect(batches.map((b) => b.reqs.length)).toEqual([4])
    batches[0]?.reply.resolve([OK, OK, OK, OK])
    await clock.advance(0)
    expect(batches).toHaveLength(2)
    expect(batches[1]?.reqs.map(productOf)).toEqual(IDS.slice(4))
    expect(singles).toHaveLength(0)
  })

  it('같은 묶음이 전송 중이면 그동안 쌓인 기록은 끝난 뒤 한 번에 보낸다', async () => {
    const { queue, clock, singles, batches } = batchSetup()
    queue.enqueue(rating(IDS[0] ?? '', 3))
    await clock.advance(0)
    expect(singles).toHaveLength(1)
    // 서버가 느린 동안 나머지 5병을 기록
    for (const id of IDS.slice(1)) {
      queue.enqueue(rating(id, 2), { debounceMs: 1000, maxWaitMs: 3000 })
      await clock.advance(400)
    }
    await clock.advance(1000)
    expect(batches).toHaveLength(0)
    singles[0]?.reply.resolve(OK)
    await clock.advance(0)
    expect(batches).toHaveLength(1)
    expect(batches[0]?.reqs.map(productOf)).toEqual(IDS.slice(1))
  })

  it('항목별 결과: 성공한 것만 빠지고, 재시도 가능 실패는 백오프 뒤 다시, 재시도 불가 실패는 거부', async () => {
    const { queue, clock, singles, batches, succeeded, rejected } = batchSetup()
    queue.enqueueMany(IDS.slice(0, 3).map((id) => rating(id, 3)))
    await clock.advance(0)
    batches[0]?.reply.resolve([OK, failWith('busy'), failWith('invalid_input')])
    await clock.advance(0)
    expect(succeeded).toEqual([IDS[0]])
    expect(rejected).toEqual(['invalid_input'])
    expect(queue.list().map(productOf)).toEqual([IDS[1]])
    expect(queue.getStatus()).toMatchObject({ state: 'saving', pending: 1, error: 'busy' })
    await clock.advance(BUSY_DELAY)
    expect(singles.map((s) => productOf(s.req))).toEqual([IDS[1]])
  })

  it('묶음 전송이 예외로 끝나도 항목마다 network 실패로 처리', async () => {
    const clock = createFakeClock()
    const queue = createSyncQueue({
      send: () => Promise.resolve(OK),
      batch: { key: () => 'g', max: 6, send: () => Promise.reject(new Error('boom')) },
      storage: createMemoryStorage(),
      clock,
      env: createFakeEnv(),
      random: () => 0.5,
    })
    queue.enqueueMany(IDS.slice(0, 2).map((id) => rating(id, 3)))
    await clock.advance(0)
    expect(queue.getStatus()).toMatchObject({ pending: 2, error: 'network' })
  })

  it('flushDebounced(filter): 넘긴 병의 기록만 창을 닫고 보낸다', async () => {
    const { queue, clock, singles, batches } = batchSetup()
    queue.enqueue(rating(IDS[0] ?? '', 3), { debounceMs: 1000, maxWaitMs: 3000 })
    queue.enqueue(rating(IDS[1] ?? '', 3), { debounceMs: 1000, maxWaitMs: 3000 })
    queue.flushDebounced((req) => productOf(req) === IDS[0])
    await clock.advance(0)
    expect(singles.map((s) => productOf(s.req))).toEqual([IDS[0]])
    expect(batches).toHaveLength(0)
  })

  it('화면을 끄면 창, 백오프, 동시 전송 제한 없이 keepalive로 바로 보내고, 응답 전에는 큐에 남긴다', async () => {
    const { queue, clock, env, singles, batches } = batchSetup()
    // 0번은 전송 중(일반), 1번은 재시도 대기, 2~3번은 모으기 창, 프로필은 묶지 않는 요청
    queue.enqueue(rating(IDS[0] ?? '', 3))
    await clock.advance(0)
    queue.enqueue(rating(IDS[1] ?? '', 3))
    singles[0]?.reply.resolve(OK)
    await clock.advance(0)
    singles[1]?.reply.resolve(failWith('timeout'))
    await clock.advance(0)
    expect(queue.list().map(productOf)).toEqual([IDS[1]])
    queue.enqueue(rating(IDS[2] ?? '', 3), { debounceMs: 1000, maxWaitMs: 3000 })
    queue.enqueue(rating(IDS[3] ?? '', 3, '메모'), { debounceMs: 1500 })
    queue.enqueue({ action: 'updateProfile', token: TOKEN, eventId: EVENT, consentSms: true })
    await clock.advance(0)
    const before = singles.length

    env.hide()
    // 이벤트 처리 안에서 동기로 보내야 페이지가 멈추기 전에 요청이 나간다
    expect(batches).toHaveLength(1)
    expect(batches[0]?.options).toEqual({ keepalive: true })
    expect(batches[0]?.reqs.map(productOf)).toEqual([IDS[1], IDS[2], IDS[3]])
    // 프로필은 hide 전에 이미 일반 전송 중 → 그대로
    expect(singles.length).toBe(before)
    // 응답을 못 받으면(페이지 멈춤) 큐에 그대로 남는다
    expect(queue.list()).toHaveLength(4)

    // 다시 hide/pagehide가 와도 전송 중인 것은 또 보내지 않는다
    env.hide()
    expect(batches).toHaveLength(1)

    // 돌아와서 응답이 오면 정상 처리
    env.show()
    batches[0]?.reply.resolve([OK, OK, OK])
    singles.at(-1)?.reply.resolve(OK)
    await clock.advance(0)
    expect(queue.getStatus()).toMatchObject({ state: 'saved', pending: 0 })
  })

  it('keepalive 요청이 실패로 끝나면 남겨 두고 화면 복귀 때 일반 전송으로 다시 보낸다', async () => {
    const { queue, clock, env, singles } = batchSetup()
    queue.enqueue(rating(IDS[0] ?? '', 3), { debounceMs: 1000, maxWaitMs: 3000 })
    env.hide()
    expect(singles[0]?.options).toEqual({ keepalive: true })
    singles[0]?.reply.resolve(failWith('network'))
    await clock.advance(0)
    expect(queue.list()).toHaveLength(1)
    env.show()
    await clock.advance(0)
    expect(singles).toHaveLength(2)
    expect(singles[1]?.options).toBeUndefined()
  })

  it('sendAllNow: 창과 백오프를 무시하고 한 묶음으로', async () => {
    const { queue, clock, singles, batches } = batchSetup()
    queue.enqueue(rating(IDS[0] ?? '', 3))
    await clock.advance(0)
    singles[0]?.reply.resolve(failWith('busy'))
    await clock.advance(0)
    queue.enqueue(rating(IDS[1] ?? '', 3), { debounceMs: 1000, maxWaitMs: 3000 })
    queue.sendAllNow()
    expect(batches).toHaveLength(1)
    expect(batches[0]?.options).toBeUndefined()
    expect(batches[0]?.reqs.map(productOf)).toEqual([IDS[0], IDS[1]])
  })
})
