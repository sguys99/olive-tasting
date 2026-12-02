import { describe, expect, it } from 'vitest'
import { backoffDelay, createSyncQueue, DEFAULT_BACKOFF, QUEUE_STORAGE_KEY, type SaveStatus } from './queue.ts'
import { createMemoryStorage } from './storage.ts'
import { createFakeClock, createFakeEnv, deferred, flushPromises, type Deferred } from './test-helpers.ts'
import type { ApiFailure, ApiResult, QueuedRequest, SaveRatingRequest } from './types.ts'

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
})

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
    await clock.advance(2_000)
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

  it('재시도 가능 실패는 지수 백오프로 다시 보낸다', async () => {
    const { calls, send } = scriptedSend((_req, n) => (n <= 3 ? failWith(n === 2 ? 'busy' : 'timeout') : OK))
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
