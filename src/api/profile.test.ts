// 집에서도 즐기고 싶은 한 병(updateProfile.homePick)과 취향 카드 클릭(card_save, card_share) (Code.gs 2026-12-02.6)
// 테스트 데이터는 가짜 값만
import { describe, expect, it } from 'vitest'
import { createApiClient, type ApiClient } from './client.ts'
import { createMockTransport, MOCK_KEYS } from './mock.ts'
import { createSyncQueue, mergeProfileRequests, queueKey } from './queue.ts'
import { loadSession, sessionKey } from './session.ts'
import { createMemoryStorage, type KeyValueStorage } from './storage.ts'
import { createFakeClock, createFakeEnv, deferred, type Deferred, type FakeClock } from './test-helpers.ts'
import type { ApiRequest, ApiResult, JoinRequest, QueuedRequest, Transport, UpdateProfileRequest } from './types.ts'

const EVENT = '20261208-picb'
const ORDER = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']
const TOKEN = '00000000-0000-4000-8000-000000000001'
const PERSON = { name: '홍길동', phone: '010-0000-0000', consentPrivacy: true, consentSms: false }

const profile = (fields: Partial<UpdateProfileRequest>): UpdateProfileRequest => ({
  action: 'updateProfile',
  token: TOKEN,
  eventId: EVENT,
  ...fields,
})

describe('updateProfile 합치기 (필드 단위)', () => {
  it('새 요청에 있는 필드가 이기고, 없는 필드는 앞 요청 값을 남긴다', () => {
    expect(mergeProfileRequests(profile({ consentSms: true }), profile({ homePick: 'valeri-dark' }))).toEqual(
      profile({ consentSms: true, homePick: 'valeri-dark' }),
    )
    expect(mergeProfileRequests(profile({ consentSms: true, homePick: 'valeri-dark' }), profile({ consentSms: false }))).toEqual(
      profile({ consentSms: false, homePick: 'valeri-dark' }),
    )
    // null(지우기)도 값이다
    expect(mergeProfileRequests(profile({ homePick: 'valeri-dark' }), profile({ homePick: null }))).toEqual(profile({ homePick: null }))
  })

  it('취향 카드 클릭은 제품 ID 자리가 빈 칸이고 클릭마다 따로', () => {
    const a = queueKey({ action: 'logClick', token: TOKEN, eventId: EVENT, type: 'card_save' })
    const b = queueKey({ action: 'logClick', token: TOKEN, eventId: EVENT, type: 'card_save' })
    expect(a).toMatch(new RegExp(`^logClick\\|${EVENT}\\|${TOKEN}\\|\\|card_save\\|`))
    expect(a).not.toBe(b)
  })
})

describe('재전송 큐: 수신 동의와 한 병이 겹칠 때', () => {
  function manualQueue() {
    const calls: { req: QueuedRequest; reply: Deferred<ApiResult<unknown>> }[] = []
    const clock = createFakeClock()
    const queue = createSyncQueue({
      send: (req) => {
        const reply = deferred<ApiResult<unknown>>()
        calls.push({ req, reply })
        return reply.promise
      },
      storage: createMemoryStorage(),
      clock,
      env: createFakeEnv(),
      random: () => 0.5,
    })
    return { calls, clock, queue }
  }
  const OK: ApiResult<unknown> = { ok: true, data: {}, ms: 1 }

  it('재시도를 기다리는 수신 동의에 한 병이 들어오면 두 필드를 한 요청으로 보낸다', async () => {
    const { calls, clock, queue } = manualQueue()
    queue.enqueue(profile({ consentSms: true }))
    calls[0]?.reply.resolve({ ok: false, error: 'network', ms: 1 })
    await clock.advance(0)
    queue.enqueue(profile({ homePick: 'castelli-white' }))
    await clock.advance(0)
    expect(calls[1]?.req).toEqual(profile({ consentSms: true, homePick: 'castelli-white' }))
  })

  it('전송 중에 다른 필드가 바뀌면 끝난 뒤 두 필드를 합친 값으로 한 번 더 보낸다', async () => {
    const { calls, clock, queue } = manualQueue()
    queue.enqueue(profile({ homePick: 'valeri-dark' }))
    queue.enqueue(profile({ consentSms: false }))
    expect(calls).toHaveLength(1)
    calls[0]?.reply.resolve(OK)
    await clock.advance(0)
    expect(calls[1]?.req).toEqual(profile({ consentSms: false, homePick: 'valeri-dark' }))
    calls[1]?.reply.resolve(OK)
    await clock.advance(0)
    expect(queue.list()).toEqual([])
  })

  it('retoken: 옮겨 온 변경과 서버 토큰의 변경을 필드 단위로 합친다', async () => {
    const { clock, queue } = manualQueue()
    const SERVER = '00000000-0000-4000-8000-000000000002'
    const join: JoinRequest & { clientToken: string } = {
      action: 'join',
      eventId: EVENT,
      name: '홍길동',
      phone: '01000000000',
      consentPrivacy: true,
      consentSms: false,
      clientToken: TOKEN,
    }
    queue.enqueue(join)
    queue.enqueue(profile({ homePick: 'castelli-dark' }))
    queue.enqueue({ ...profile({ consentSms: true }), token: SERVER, eventId: EVENT })
    await clock.advance(0)
    queue.retoken(EVENT, TOKEN, SERVER)
    const moved = queue.list().filter((r) => r.action === 'updateProfile')
    expect(moved).toEqual([{ action: 'updateProfile', token: SERVER, eventId: EVENT, consentSms: true, homePick: 'castelli-dark' }])
  })
})

describe('목 API: 한 병, 취향 카드 클릭', () => {
  function setup() {
    const storage = createMemoryStorage()
    const api = createMockTransport({ storage, clock: createFakeClock(), delayMs: [0, 0], seed: false, log: () => {} })
    return { storage, api }
  }
  const JOIN: JoinRequest = { action: 'join', eventId: EVENT, name: '홍길동', phone: '01000000000', consentPrivacy: true, consentSms: true }

  it('신규 입장은 homePick null, 고르면 복원 응답에 들어가고 null로 지운다. 수신 동의만 바꾸면 그대로', async () => {
    const { api } = setup()
    const first = await api(JOIN)
    if (!first.ok) throw new Error(first.error)
    expect(first.data.homePick).toBeNull()
    const token = first.data.token
    expect((await api(profile({ token, homePick: 'castelli-white' }))).ok).toBe(true)
    expect((await api(profile({ token, consentSms: false }))).ok).toBe(true)
    const restored = await api(JOIN)
    expect(restored.ok && restored.data).toMatchObject({ restored: true, consentSms: false, homePick: 'castelli-white' })
    expect(JSON.stringify(restored)).not.toMatch(/홍길동|01000000000/)
    expect((await api(profile({ token, consentSms: true, homePick: null }))).ok).toBe(true)
    const cleared = await api(JOIN)
    expect(cleared.ok && cleared.data).toMatchObject({ consentSms: true, homePick: null })
  })

  it('필드가 없거나 회차 밖의 제품이면 invalid_input, 쓰기 잠금이면 write_locked', async () => {
    const { api, storage } = setup()
    const first = await api(JOIN)
    if (!first.ok) throw new Error(first.error)
    const token = first.data.token
    const errorOf = async (req: ApiRequest) => {
      const out = await api(req)
      return out.ok ? 'ok' : out.error
    }
    expect(await errorOf(profile({ token }))).toBe('invalid_input')
    expect(await errorOf(profile({ token, homePick: 'other' }))).toBe('invalid_input')
    storage.setItem(MOCK_KEYS.writeLocked, '1')
    expect(await errorOf(profile({ token, homePick: 'valeri-dark' }))).toBe('write_locked')
  })

  it('card_save, card_share는 제품 ID 없이 기록, 제품 ID를 보내면 invalid_input. shop은 제품 필수', async () => {
    const { api, storage } = setup()
    const first = await api(JOIN)
    if (!first.ok) throw new Error(first.error)
    const token = first.data.token
    const click = (extra: Record<string, unknown>) => api({ action: 'logClick', token, eventId: EVENT, ...extra } as ApiRequest)
    expect((await click({ type: 'card_save' })).ok).toBe(true)
    expect((await click({ type: 'card_share' })).ok).toBe(true)
    expect(await click({ type: 'card_save', productId: 'valeri-dark' })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(await click({ type: 'shop' })).toMatchObject({ ok: false, error: 'invalid_input' })
    const db = JSON.parse(storage.getItem(MOCK_KEYS.db) ?? '{}') as { clicks: { productId: string; type: string }[] }
    expect(db.clicks.map((c) => [c.productId, c.type])).toEqual([
      ['', 'card_save'],
      ['', 'card_share'],
    ])
  })
})

describe('API 클라이언트: 한 병 고르기', () => {
  function setup(storage: KeyValueStorage = createMemoryStorage(), clock: FakeClock = createFakeClock(), options: { transport?: Transport } = {}) {
    const sent: ApiRequest[] = []
    const mock = createMockTransport({ storage, clock, delayMs: [0, 0], seed: false, log: () => {} })
    const base = options.transport ?? mock
    const transport = ((req: ApiRequest) => {
      sent.push(req)
      return base(req)
    }) as Transport
    const env = createFakeEnv()
    const client = createApiClient({ transport, mode: 'mock', storage, clock, env, random: () => 0.5 })
    return { client, storage, clock, env, sent, mock }
  }

  async function rateAll(client: ApiClient, clock: FakeClock, ids: readonly string[] = ORDER) {
    for (const id of ids) client.saveRating(EVENT, id, { rating: 2 })
    client.flushPending()
    await clock.advance(0)
  }

  const profileSent = (sent: ApiRequest[]) => sent.filter((r) => r.action === 'updateProfile')

  it('6종 기록 전에는 고를 수 없고(지우기는 가능), 회차 밖의 제품도 거부', async () => {
    const { client, clock } = setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    await rateAll(client, clock, ORDER.slice(0, 5))
    expect(client.updateHomePick(EVENT, 'valeri-dark')).toEqual({ ok: false, error: 'invalid_input' })
    expect(client.updateHomePick(EVENT, null)).toEqual({ ok: true })
    await rateAll(client, clock, ORDER.slice(5))
    expect(client.updateHomePick(EVENT, 'other')).toEqual({ ok: false, error: 'invalid_input' })
    expect(client.updateHomePick(EVENT, 'valeri-dark')).toEqual({ ok: true })
  })

  it('세션에 바로 반영하고 서버 반영 뒤 확인된 값을 남긴다. 다시 고르면 바뀌고 같은 값이면 보내지 않는다', async () => {
    const { client, clock, sent } = setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ homePickSynced: null })
    await rateAll(client, clock)
    sent.length = 0

    expect(client.updateHomePick(EVENT, 'castelli-white')).toEqual({ ok: true })
    expect(client.getSession(EVENT)?.homePick).toBe('castelli-white')
    await clock.advance(0)
    expect(profileSent(sent)).toEqual([{ action: 'updateProfile', token: client.getSession(EVENT)?.token, eventId: EVENT, homePick: 'castelli-white' }])
    expect(client.getSession(EVENT)).toMatchObject({ homePick: 'castelli-white', homePickSynced: 'castelli-white' })

    expect(client.updateHomePick(EVENT, 'castelli-white')).toEqual({ ok: true })
    await clock.advance(0)
    expect(profileSent(sent)).toHaveLength(1)

    client.updateHomePick(EVENT, 'trofico-4drops')
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ homePick: 'trofico-4drops', homePickSynced: 'trofico-4drops' })

    client.updateHomePick(EVENT, null)
    expect(client.getSession(EVENT)?.homePick).toBeUndefined()
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ homePickSynced: null })
  })

  it('서버가 쓰기 잠금으로 거부하면 서버 값으로 되돌리고 사유를 남긴다. 새로고침해도 남는다', async () => {
    const { client, clock, storage } = setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    await rateAll(client, clock)
    client.updateHomePick(EVENT, 'valeri-dark')
    await clock.advance(0)

    storage.setItem(MOCK_KEYS.writeLocked, '1')
    client.updateHomePick(EVENT, 'castelli-dark')
    expect(client.getSession(EVENT)?.homePick).toBe('castelli-dark')
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ homePick: 'valeri-dark', homePickSynced: 'valeri-dark', homePickError: 'write_locked', serverLocked: true })
    expect(loadSession(storage, EVENT)).toMatchObject({ homePick: 'valeri-dark', homePickError: 'write_locked', serverLocked: true })
    // 서버 잠금은 세션에 남아 다시 고르면 기기에서 바로 거부한다
    expect(client.updateHomePick(EVENT, 'castelli-dark')).toEqual({ ok: false, error: 'write_locked' })

    // (서버 잠금 표시가 없다면) 다시 고르면 사유를 지우고, 반영되면 확인된 값이 바뀐다
    storage.removeItem(MOCK_KEYS.writeLocked)
    const raw = JSON.parse(storage.getItem(sessionKey(EVENT)) ?? '{}') as Record<string, unknown>
    delete raw.serverLocked
    storage.setItem(sessionKey(EVENT), JSON.stringify(raw))
    client.reloadSession(EVENT)
    client.updateHomePick(EVENT, 'castelli-dark')
    expect(client.getSession(EVENT)?.homePickError).toBeUndefined()
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ homePick: 'castelli-dark', homePickSynced: 'castelli-dark' })
  })

  it('수신 동의와 한 병이 함께 거부되면 둘 다 각자의 서버 값으로 되돌린다 (서로 지우지 않음)', async () => {
    const { client, clock, storage, env, sent } = setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    await rateAll(client, clock)
    // 끊긴 동안 두 변경이 한 요청으로 합쳐진다
    storage.setItem(MOCK_KEYS.fail, 'network')
    env.online = false
    client.updateConsentSms(EVENT, true)
    client.updateHomePick(EVENT, 'castelli-white')
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: true, homePick: 'castelli-white' })

    storage.removeItem(MOCK_KEYS.fail)
    storage.setItem(MOCK_KEYS.writeLocked, '1')
    sent.length = 0
    env.goOnline()
    await clock.advance(0)
    expect(profileSent(sent).at(-1)).toMatchObject({ consentSms: true, homePick: 'castelli-white' })
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: false, consentError: 'write_locked', homePickError: 'write_locked' })
    expect(client.getSession(EVENT)?.homePick).toBeUndefined()
  })

  it('수신 동의가 전송 중일 때 고른 한 병은 수신 동의 값을 지우지 않고 함께 반영된다', async () => {
    const storage = createMemoryStorage()
    const clock = createFakeClock()
    const mock = createMockTransport({ storage, clock, delayMs: [0, 0], seed: false, log: () => {} })
    let gate: Deferred<void> | null = null
    const slow = (async (req: ApiRequest) => {
      if (req.action === 'updateProfile' && gate) await gate.promise
      return mock(req)
    }) as Transport
    const { client, sent } = setup(storage, clock, { transport: slow })
    client.join(EVENT, PERSON)
    await clock.advance(0)
    await rateAll(client, clock)
    sent.length = 0
    gate = deferred<void>()
    client.updateConsentSms(EVENT, true)
    await clock.advance(0)
    client.updateHomePick(EVENT, 'valeri-dark')
    gate.resolve()
    gate = null
    await clock.advance(0)
    await clock.advance(0)
    expect(profileSent(sent)).toEqual([
      { action: 'updateProfile', token: client.getSession(EVENT)?.token, eventId: EVENT, consentSms: true },
      { action: 'updateProfile', token: client.getSession(EVENT)?.token, eventId: EVENT, consentSms: true, homePick: 'valeri-dark' },
    ])
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: true, consentSmsSynced: true, homePick: 'valeri-dark', homePickSynced: 'valeri-dark' })
  })

  it('다른 기기에서 다시 입장하면 서버의 한 병을 복원한다', async () => {
    const storage = createMemoryStorage()
    const clock = createFakeClock()
    const a = setup(storage, clock)
    a.client.join(EVENT, PERSON)
    await clock.advance(0)
    await rateAll(a.client, clock)
    a.client.updateHomePick(EVENT, 'castelli-dark')
    await clock.advance(0)
    a.client.dispose()

    // 다른 기기: 목 서버 데이터만 같고 세션, 큐는 새로
    const otherDevice = createMemoryStorage({ [MOCK_KEYS.db]: storage.getItem(MOCK_KEYS.db) ?? '' })
    const b = setup(otherDevice, clock)
    b.client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(b.client.getSession(EVENT)).toMatchObject({ registration: 'registered', homePick: 'castelli-dark', homePickSynced: 'castelli-dark' })
    expect(Object.keys(b.client.getSession(EVENT)?.records ?? {})).toHaveLength(6)
  })

  it('등록 전에 고른 값이 큐에 있으면 서버 값보다 기기 값. 구버전 서버(homePick 없음)면 기기 값을 그대로 둔다', async () => {
    const storage = createMemoryStorage()
    const clock = createFakeClock()
    // 구버전 서버 흉내: join 응답에서 homePick을 뺀다
    const mock = createMockTransport({ storage, clock, delayMs: [0, 0], seed: false, log: () => {} })
    let joinGate: Deferred<void> | null = deferred<void>()
    const oldServer = (async (req: ApiRequest) => {
      if (req.action === 'join' && joinGate) await joinGate.promise
      const out = (await mock(req)) as ApiResult<Record<string, unknown>>
      if (req.action === 'join' && out.ok) delete out.data.homePick
      return out
    }) as Transport
    const { client } = setup(storage, clock, { transport: oldServer })
    client.join(EVENT, PERSON)
    await rateAll(client, clock)
    expect(client.getSession(EVENT)?.registration).toBe('pending')
    expect(client.updateHomePick(EVENT, 'vassilakis-mg200')).toEqual({ ok: true })
    joinGate.resolve()
    joinGate = null
    await clock.advance(0)
    await clock.advance(0)
    const s = client.getSession(EVENT)
    expect(s).toMatchObject({ registration: 'registered', homePick: 'vassilakis-mg200', homePickSynced: 'vassilakis-mg200' })
  })

  it('취향 카드 저장, 공유 클릭은 제품 ID 없이 보낸다', async () => {
    const { client, clock, sent } = setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    sent.length = 0
    expect(client.logCardClick(EVENT, 'card_save')).toEqual({ ok: true })
    expect(client.logCardClick(EVENT, 'card_share')).toEqual({ ok: true })
    await clock.advance(0)
    expect(sent).toEqual([
      { action: 'logClick', token: client.getSession(EVENT)?.token, eventId: EVENT, type: 'card_save' },
      { action: 'logClick', token: client.getSession(EVENT)?.token, eventId: EVENT, type: 'card_share' },
    ])
    expect(client.getSaveStatus().state).toBe('saved')
    expect(client.logCardClick('19990101-none', 'card_save')).toEqual({ ok: false, error: 'unknown_event' })
  })
})

describe('세션: 한 병 필드', () => {
  const base = { v: 2, eventId: EVENT, token: TOKEN, registration: 'registered', consentSms: false, records: {}, savedAt: '' }
  const load = (raw: Record<string, unknown>) =>
    loadSession(createMemoryStorage({ [sessionKey(EVENT)]: JSON.stringify(raw) }), EVENT)

  it('옛 세션(필드 없음)은 고른 병 없음, 서버 값 모름으로 읽는다', () => {
    const s = load(base)
    expect(s).not.toBeNull()
    expect(s?.homePick).toBeUndefined()
    expect(s?.homePickSynced).toBeUndefined()
    expect(s?.homePickError).toBeUndefined()
  })

  it('회차 제품 값만 남기고, 확인된 값은 null(서버에 없음)도 읽는다', () => {
    expect(load({ ...base, homePick: 'valeri-dark', homePickSynced: null, homePickError: 'write_locked' })).toMatchObject({
      homePick: 'valeri-dark',
      homePickSynced: null,
      homePickError: 'write_locked',
    })
    const bad = load({ ...base, homePick: 'other', homePickSynced: 3, homePickError: 'oops' })
    expect(bad?.homePick).toBeUndefined()
    expect(bad?.homePickSynced).toBeUndefined()
    expect(bad?.homePickError).toBeUndefined()
  })
})
