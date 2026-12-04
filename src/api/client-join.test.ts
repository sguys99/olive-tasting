// 낙관적 입장: 즉시 반환, 등록 전 요청 보류(게이트), 복원 시 토큰 교체와 병합, 재전송 멱등, 등록 실패 상태
import { describe, expect, it } from 'vitest'
import { getEvent } from '../content/index.ts'
import { visibleSaveState } from '../lib/tastingFlow.ts'
import { createApiClient, RATING_COALESCE_MS, type ResultsOutcome } from './client.ts'
import { createMockServer, createMockTransport, MOCK_KEYS } from './mock.ts'
import { QUEUE_STORAGE_KEY } from './queue.ts'
import { sessionKey, showsAdminTab, type Session } from './session.ts'
import { createMemoryStorage } from './storage.ts'
import { createFakeClock, createFakeEnv, deferred, flushPromises, type FakeClock } from './test-helpers.ts'
import type { ApiFailure, ApiRequest, Transport } from './types.ts'

const EVENT = '20261208-picb'
// 테스트 데이터는 가짜 값만
const PERSON = { name: '홍길동', phone: '010-0000-0000', consentPrivacy: true, consentSms: false }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

interface SetupOptions {
  /** 목 서버 데이터 저장소 (기기 두 대가 같은 서버를 쓰는 경우 공유) */
  serverStorage?: ReturnType<typeof createMemoryStorage>
  storage?: ReturnType<typeof createMemoryStorage>
  clock?: FakeClock
  fail?: (req: ApiRequest) => ApiFailure | null
}

/**
 * hold()를 부르면 그 뒤 join 응답을 release()까지 붙잡는다 (서버 처리도 release 뒤)
 * holdResults()는 results를 서버가 처리한 뒤 응답만 releaseResults()까지 붙잡는다
 */
function setup(options: SetupOptions = {}) {
  const serverStorage = options.serverStorage ?? createMemoryStorage()
  const storage = options.storage ?? createMemoryStorage()
  const clock = options.clock ?? createFakeClock()
  const env = createFakeEnv()
  const server = createMockServer({ storage: serverStorage, clock, seed: false })
  const mock = createMockTransport({
    storage: serverStorage,
    server,
    clock,
    delayMs: [0, 0],
    log: () => {},
    ...(options.fail ? { fail: options.fail } : {}),
  })
  const sent: ApiRequest[] = []
  let gate: ReturnType<typeof deferred<void>> | undefined
  let resultsGate: ReturnType<typeof deferred<void>> | undefined
  const transport = (async (req: ApiRequest) => {
    sent.push(req)
    if (req.action === 'join' && gate) await gate.promise
    const out = mock(req)
    if (req.action === 'results' && resultsGate) await resultsGate.promise
    return out
  }) as Transport
  const client = createApiClient({ transport, mode: 'mock', storage, clock, env, random: () => 0.5 })
  return {
    client,
    storage,
    serverStorage,
    clock,
    env,
    sent,
    hold: () => void (gate = deferred<void>()),
    release: () => {
      gate?.resolve()
      gate = undefined
    },
    holdResults: () => void (resultsGate = deferred<void>()),
    releaseResults: () => {
      resultsGate?.resolve()
      resultsGate = undefined
    },
  }
}

const actions = (sent: ApiRequest[]) => sent.map((r) => r.action)

describe('낙관적 입장', () => {
  it('입력 검증 후 기기 토큰으로 바로 세션을 열고, 등록은 백그라운드로 보낸다', async () => {
    const { client, clock, sent, storage, hold, release } = setup()
    hold()
    const out = client.join(EVENT, PERSON)
    // Promise가 아닌 즉시 결과
    expect(out).toMatchObject({ ok: true, pending: true })
    if (!out.ok) return
    expect(out.session.token).toMatch(UUID)
    expect(client.getSession(EVENT)).toMatchObject({ token: out.session.token, registration: 'pending', consentSms: false, records: {} })
    expect(sent[0]).toMatchObject({ action: 'join', phone: '01000000000', clientToken: out.session.token })
    expect(client.getSaveStatus()).toMatchObject({ state: 'saving', pending: 1 })

    release()
    await clock.advance(0)
    // 신규 등록: 서버가 clientToken을 그대로 id로 쓴다
    expect(client.getSession(EVENT)).toMatchObject({ token: out.session.token, registration: 'registered' })
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
    // 등록이 끝나면 기기 저장소에 이름과 전화번호가 남지 않는다
    const dump = JSON.stringify(storage.dump())
    expect(dump).not.toContain('홍길동')
    expect(dump).not.toContain('0100000')
  })

  it('세션 알림 안에서 바로 읽어도 pending (화면 구독이 실패로 오인하지 않음)', () => {
    const { client, hold } = setup()
    hold()
    const seen: (string | undefined)[] = []
    client.subscribeSession(EVENT, () => seen.push(client.getSession(EVENT)?.registration))
    expect(client.join(EVENT, PERSON).ok).toBe(true)
    expect(seen).toEqual(['pending'])
    expect(client.getSession(EVENT)?.registration).toBe('pending')
  })

  it('입력 오류, 없는 회차는 세션을 만들지 않고 바로 거부', () => {
    const { client, sent } = setup()
    expect(client.join(EVENT, { ...PERSON, name: ' ' })).toMatchObject({ ok: false, error: 'invalid_input', fields: { name: 'name_required' } })
    expect(client.join('nope', PERSON)).toEqual({ ok: false, error: 'unknown_event' })
    expect(client.getSession(EVENT)).toBeNull()
    expect(sent).toHaveLength(0)
  })

  it('게이트: 등록 전 저장, 동의 변경, 클릭은 보류했다가 등록 뒤 같은 토큰으로 보낸다', async () => {
    const { client, clock, sent, hold, release } = setup()
    hold()
    client.join(EVENT, PERSON)
    const token = client.getSession(EVENT)?.token
    expect(client.saveRating(EVENT, 'trofico-4drops', { rating: 3, tags: ['풀향'] })).toMatchObject({ ok: true, queued: true })
    expect(client.updateConsentSms(EVENT, true)).toEqual({ ok: true })
    expect(client.logClick(EVENT, 'trofico-4drops', 'shop')).toEqual({ ok: true })
    // 세션(화면)에는 바로 반영
    expect(client.getSession(EVENT)?.records['trofico-4drops']?.rating).toBe(3)
    await clock.advance(RATING_COALESCE_MS + 5_000)
    expect(actions(sent)).toEqual(['join'])
    expect(client.getSaveStatus()).toMatchObject({ state: 'saving', pending: 4 })

    // 등록 전 결과 조회는 not_registered
    const results = client.fetchResults(EVENT)
    await clock.advance(5_000)
    expect(await results).toEqual({ ok: false, error: 'not_registered', ms: 0 })

    release()
    await clock.advance(0)
    expect(actions(sent).slice(1).sort()).toEqual(['logClick', 'saveRating', 'updateProfile'])
    expect(sent.slice(1).every((r) => 'token' in r && r.token === token)).toBe(true)
    // 서버가 받아들였다 (invalid_token으로 버려지지 않음)
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: true, records: { 'trofico-4drops': { updatedAt: expect.any(String) } } })
    const res: ResultsOutcome = await client.fetchResults(EVENT)
    expect(res.ok).toBe(true)
  })

  it('복원: 다른 기기에서 같은 이름 + 전화번호로 들어오면 서버 토큰으로 바꾸고 기록을 병합한다', async () => {
    const serverStorage = createMemoryStorage()
    const clock = createFakeClock()
    // 기기 A: 2종 저장, 문자 수신 동의
    const a = setup({ serverStorage, clock })
    a.client.join(EVENT, { ...PERSON, consentSms: true })
    a.client.saveRating(EVENT, 'trofico-4drops', { rating: 3, memo: 'A 메모' })
    a.client.saveRating(EVENT, 'vassilakis-mg200', { rating: 2, tags: ['고소함'] })
    await clock.advance(RATING_COALESCE_MS)
    const tokenA = a.client.getSession(EVENT)?.token
    expect(a.client.getSaveStatus().state).toBe('saved')

    // 기기 B: 등록 응답 전에 1종은 다시 저장(아직 안 보낸 변경), 1종은 선호 없는 초안
    const b = setup({ serverStorage, clock })
    b.hold()
    b.client.join(EVENT, PERSON)
    const tokenB = b.client.getSession(EVENT)?.token
    expect(tokenB).not.toBe(tokenA)
    b.client.saveRating(EVENT, 'trofico-4drops', { rating: 1 })
    b.client.saveRating(EVENT, 'valeri-dark', { tags: ['단맛'] })
    const seen: Session['registration'][] = []
    b.client.subscribeSession(EVENT, (s) => s && seen.push(s.registration))
    await clock.advance(RATING_COALESCE_MS)
    b.release()
    await clock.advance(0)

    const session = b.client.getSession(EVENT)
    expect(session).toMatchObject({ token: tokenA, registration: 'registered', consentSms: true })
    expect(seen).toContain('registered')
    // 아직 안 보낸 기기 변경 우선, 기기에 없는 제품은 서버 기록, 서버에 없는 초안은 유지
    expect(session?.records['trofico-4drops']).toMatchObject({ rating: 1, memo: '' })
    expect(session?.records['vassilakis-mg200']).toMatchObject({ rating: 2, tags: ['고소함'], updatedAt: expect.any(String) })
    expect(session?.records['valeri-dark']).toMatchObject({ tags: ['단맛'] })
    expect(session?.records['valeri-dark']?.rating).toBeUndefined()
    // 보류했던 저장은 서버 토큰으로 바뀌어 전송
    const saves = b.sent.filter((r) => r.action === 'saveRating')
    expect(saves).toEqual([expect.objectContaining({ token: tokenA, productId: 'trofico-4drops', rating: 1 })])
    expect(b.client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
    expect(JSON.stringify(b.storage.dump())).not.toContain(tokenB)

    // 서버에도 기기 B의 변경이 반영됐다 (기기 A가 다시 들어오면 보인다)
    const c = setup({ serverStorage, clock })
    c.client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(c.client.getSession(EVENT)?.records['trofico-4drops']?.rating).toBe(1)
  })

  it('복원 + 입장 폼에서 수신 동의를 켬: 서버 값이 꺼져 있으면 켠 값으로 바꾸고 서버에도 보낸다', async () => {
    const serverStorage = createMemoryStorage()
    const clock = createFakeClock()
    const a = setup({ serverStorage, clock })
    a.client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(a.client.getSession(EVENT)).toMatchObject({ registration: 'registered', consentSms: false })

    const b = setup({ serverStorage, clock })
    b.client.join(EVENT, { ...PERSON, consentSms: true })
    await clock.advance(0)
    expect(b.client.getSession(EVENT)).toMatchObject({ token: a.client.getSession(EVENT)?.token, consentSms: true, consentSmsSynced: true })
    expect(b.sent.filter((r) => r.action === 'updateProfile')).toEqual([expect.objectContaining({ consentSms: true })])

    // 서버에도 켜졌다 (다른 기기에서 다시 들어오면 보인다)
    const c = setup({ serverStorage, clock })
    c.client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(c.client.getSession(EVENT)?.consentSms).toBe(true)
  })

  it('복원 + 입장 폼에서 수신 동의를 켜지 않음: 철회로 보지 않고 서버 값(켬)을 그대로 둔다', async () => {
    const serverStorage = createMemoryStorage()
    const clock = createFakeClock()
    const a = setup({ serverStorage, clock })
    a.client.join(EVENT, { ...PERSON, consentSms: true })
    await clock.advance(0)

    const b = setup({ serverStorage, clock })
    b.client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(b.client.getSession(EVENT)).toMatchObject({ consentSms: true, consentSmsSynced: true })
    expect(actions(b.sent)).not.toContain('updateProfile')
  })

  it('재전송 멱등: 서버는 처리했는데 응답만 timeout이면 다시 보내 같은 토큰으로 복원 응답', async () => {
    let joins = 0
    const { client, clock, sent, serverStorage } = setup({
      fail: (req) => (req.action === 'join' && ++joins === 1 ? 'timeout' : null),
    })
    client.join(EVENT, PERSON)
    const token = client.getSession(EVENT)?.token
    client.saveRating(EVENT, 'trofico-4drops', { rating: 2 })
    await clock.advance(0)
    expect(client.getSession(EVENT)?.registration).toBe('pending')
    expect(client.getSaveStatus()).toMatchObject({ state: 'saving', error: 'timeout' })

    await clock.advance(2_000) // 첫 백오프
    expect(actions(sent)).toEqual(['join', 'join', 'saveRating'])
    expect(sent[1]).toMatchObject({ clientToken: token })
    expect(client.getSession(EVENT)).toMatchObject({ token, registration: 'registered' })
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
    // 서버 참석자는 1명
    const db = JSON.parse(serverStorage.getItem(MOCK_KEYS.db) ?? '{}') as { participants: unknown[] }
    expect(db.participants).toHaveLength(1)
  })

  it('등록 실패(write_locked 등): 실패 상태를 알리고 기록은 지키며, 다시 입장하면 같은 토큰으로 재시도', async () => {
    const { client, clock, sent, serverStorage } = setup()
    serverStorage.setItem(MOCK_KEYS.writeLocked, '1')
    const seen: (string | undefined)[] = []
    client.subscribeSession(EVENT, (s) => seen.push(s ? `${s.registration}${s.joinError ? `:${s.joinError}` : ''}` : undefined))
    client.join(EVENT, PERSON)
    const token = client.getSession(EVENT)?.token
    client.saveRating(EVENT, 'trofico-4drops', { rating: 3 })
    await clock.advance(RATING_COALESCE_MS + 60_000)

    expect(client.getSession(EVENT)).toMatchObject({ token, registration: 'failed', joinError: 'write_locked' })
    expect(seen).toContain('failed:write_locked')
    expect(client.getSession(EVENT)?.records['trofico-4drops']?.rating).toBe(3)
    // 보류한 저장은 보내지 않고 남겨 둔다 (보내면 invalid_token으로 버려짐)
    expect(actions(sent)).toEqual(['join'])
    expect(client.getSaveStatus()).toMatchObject({ state: 'error', pending: 1, error: 'write_locked' })
    expect(await client.fetchResults(EVENT)).toEqual({ ok: false, error: 'not_registered', ms: 0 })

    // 다시 입장: 같은 토큰, 기록 유지
    serverStorage.removeItem(MOCK_KEYS.writeLocked)
    const again = client.join(EVENT, PERSON)
    expect(again.ok && again.session).toMatchObject({ token, registration: 'pending', records: { 'trofico-4drops': { rating: 3 } } })
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ token, registration: 'registered' })
    expect(client.getSession(EVENT)?.joinError).toBeUndefined()
    expect(actions(sent)).toEqual(['join', 'join', 'saveRating'])
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
  })

  it('새로고침: 등록 요청과 보류한 기록이 저장소에 남아 이어서 보낸다', async () => {
    const storage = createMemoryStorage()
    const serverStorage = createMemoryStorage()
    const clock = createFakeClock()
    const first = setup({ storage, serverStorage, clock })
    first.hold()
    first.client.join(EVENT, PERSON)
    const token = first.client.getSession(EVENT)?.token
    first.client.saveRating(EVENT, 'trofico-4drops', { rating: 2 })
    first.client.flushPending()
    first.client.dispose()
    // 응답 전에 페이지가 닫힘
    expect(storage.getItem(sessionKey(EVENT))).toContain('"registration":"pending"')
    expect(storage.getItem(QUEUE_STORAGE_KEY)).toContain('"action":"join"')

    const second = setup({ storage, serverStorage, clock })
    expect(second.client.getSession(EVENT)).toMatchObject({ token, registration: 'pending' })
    await clock.advance(0)
    expect(actions(second.sent)).toEqual(['join', 'saveRating'])
    expect(second.client.getSession(EVENT)).toMatchObject({ token, registration: 'registered' })
    expect(second.client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
  })

  it('등록 실패 전에 바꾼 수신 동의는 다시 입장할 때 폼에서 고른 값으로 덮는다', async () => {
    const { client, clock, sent, serverStorage } = setup()
    serverStorage.setItem(MOCK_KEYS.writeLocked, '1')
    client.join(EVENT, PERSON)
    const token = client.getSession(EVENT)?.token
    // 등록 중에 켬 → 큐에서 등록 뒤로 보류
    expect(client.updateConsentSms(EVENT, true)).toEqual({ ok: true })
    await clock.advance(60_000)
    expect(client.getSession(EVENT)).toMatchObject({ registration: 'failed', consentSms: true })
    expect(actions(sent)).toEqual(['join'])

    // 다시 입장하며 수신 동의를 고르지 않음 → 보류된 "켬"이 아니라 폼 값이 서버와 화면에 남는다
    serverStorage.removeItem(MOCK_KEYS.writeLocked)
    client.join(EVENT, { ...PERSON, consentSms: false })
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ token, registration: 'registered', consentSms: false, consentSmsSynced: false })
    expect(sent.filter((r) => r.action === 'updateProfile')).toEqual([{ action: 'updateProfile', token, eventId: EVENT, consentSms: false }])
    const db = JSON.parse(serverStorage.getItem(MOCK_KEYS.db) ?? '{}') as { participants: { id: string; consentSms: boolean }[] }
    expect(db.participants.find((p) => p.id === token)?.consentSms).toBe(false)
  })

  it('등록 요청이 사라진 pending 세션은 실패로 바꿔 다시 입장을 안내한다', () => {
    const storage = createMemoryStorage({
      [sessionKey(EVENT)]: JSON.stringify({
        v: 2,
        eventId: EVENT,
        token: '00000000-0000-4000-8000-000000000009',
        registration: 'pending',
        consentSms: false,
        records: {},
        savedAt: '',
      }),
    })
    const { client } = setup({ storage })
    expect(client.getSession(EVENT)?.registration).toBe('failed')
  })
})

interface MockDbShape {
  participants: { id: string }[]
  ratings: { participantId: string; productId: string; rating: number; memo: string }[]
}

function readDb(serverStorage: ReturnType<typeof createMemoryStorage>): MockDbShape {
  return JSON.parse(serverStorage.getItem(MOCK_KEYS.db) ?? '{}') as MockDbShape
}

/** 운영자가 시트에서 참석자 행(과 기록 행)을 지운 상황 */
function deleteParticipant(serverStorage: ReturnType<typeof createMemoryStorage>, token: string, withRatings: boolean): void {
  const db = readDb(serverStorage)
  db.participants = db.participants.filter((p) => p.id !== token)
  if (withRatings) db.ratings = db.ratings.filter((r) => r.participantId !== token)
  serverStorage.setItem(MOCK_KEYS.db, JSON.stringify(db))
}

describe('참석자 행이 지워진 세션 (invalid_token)', () => {
  const order = getEvent(EVENT)?.order ?? []

  /** 6종을 모두 기록해 서버 확인까지 받은 등록 세션 */
  async function registeredWithSix(storage = createMemoryStorage()) {
    const ctx = setup({ storage })
    ctx.client.join(EVENT, PERSON)
    order.forEach((id, i) => ctx.client.saveRating(EVENT, id, { rating: ((i % 3) + 1) as 1 | 2 | 3, memo: `메모 ${i}` }))
    await ctx.clock.advance(RATING_COALESCE_MS + 1_000)
    expect(ctx.client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
    const token = ctx.client.getSession(EVENT)?.token ?? ''
    return { ...ctx, token }
  }

  it('등록 뒤 저장이 invalid_token으로 거부되면 세션을 failed로 바꾸고 기록(거부된 변경 포함)은 지킨다', async () => {
    expect(order).toHaveLength(6)
    const { client, clock, serverStorage, token } = await registeredWithSix()
    deleteParticipant(serverStorage, token, true)
    const seen: (string | undefined)[] = []
    client.subscribeSession(EVENT, (s) => seen.push(s ? `${s.registration}${s.joinError ? `:${s.joinError}` : ''}` : undefined))

    const first = order[0] ?? ''
    client.saveRating(EVENT, first, { rating: 1, memo: '바꾼 메모' })
    await clock.advance(RATING_COALESCE_MS + 1_000)

    expect(seen).toContain('failed:invalid_token')
    const session = client.getSession(EVENT)
    expect(session).toMatchObject({ token, registration: 'failed', joinError: 'invalid_token' })
    expect(Object.keys(session?.records ?? {})).toHaveLength(6)
    expect(session?.records[first]).toMatchObject({ rating: 1, memo: '바꾼 메모' })
    // 저장됨으로 보이지 않는다
    expect(client.getSaveStatus().state).toBe('error')
    expect(visibleSaveState(client.getSaveStatus().state, session ?? { registration: 'failed', records: {} })).toBe('idle')

    // 실패 뒤 입력은 보내지 않고 보류 (보내면 다시 invalid_token으로 버려진다)
    const second = order[1] ?? ''
    client.saveRating(EVENT, second, { rating: 3 })
    await clock.advance(RATING_COALESCE_MS + 60_000)
    expect(client.getSaveStatus()).toMatchObject({ state: 'error', pending: 1 })
  })

  it('결과 조회가 invalid_token이면 세션을 failed로 바꾸고 기록은 지킨다', async () => {
    const { client, serverStorage, token } = await registeredWithSix()
    deleteParticipant(serverStorage, token, true)
    const res = await client.fetchResults(EVENT)
    expect(res).toMatchObject({ ok: false, error: 'invalid_token' })
    const session = client.getSession(EVENT)
    expect(session).toMatchObject({ token, registration: 'failed', joinError: 'invalid_token' })
    expect(Object.keys(session?.records ?? {})).toHaveLength(6)
    // 실패 뒤에는 조회하지 않고 not_registered (화면이 다시 입장을 안내)
    expect(await client.fetchResults(EVENT)).toEqual({ ok: false, error: 'not_registered', ms: 0 })
  })

  it('새로고침해도 실패 상태가 남고, 큐가 비어 있어도(idle) 저장됨으로 보이지 않는다', async () => {
    const storage = createMemoryStorage()
    const first = await registeredWithSix(storage)
    deleteParticipant(first.serverStorage, first.token, true)
    first.client.saveRating(EVENT, order[0] ?? '', { rating: 2 })
    await first.clock.advance(RATING_COALESCE_MS + 1_000)
    first.client.dispose()

    const second = setup({ storage, serverStorage: first.serverStorage, clock: first.clock })
    const session = second.client.getSession(EVENT)
    expect(session).toMatchObject({ registration: 'failed', joinError: 'invalid_token' })
    expect(second.client.getSaveStatus().state).toBe('idle')
    expect(visibleSaveState('idle', session ?? { registration: 'failed', records: {} })).not.toBe('saved')
  })

  it('같은 이름과 번호로 다시 입장하면 기록 6건을 서버에 다시 보낸다', async () => {
    const { client, clock, serverStorage, sent, token } = await registeredWithSix()
    deleteParticipant(serverStorage, token, true)
    const first = order[0] ?? ''
    client.saveRating(EVENT, first, { rating: 1, memo: '바꾼 메모' })
    await clock.advance(RATING_COALESCE_MS + 1_000)
    expect(client.getSession(EVENT)?.registration).toBe('failed')

    sent.length = 0
    const again = client.join(EVENT, PERSON)
    expect(again.ok && again.session).toMatchObject({ registration: 'pending' })
    await clock.advance(1_000)

    const session = client.getSession(EVENT)
    expect(session).toMatchObject({ registration: 'registered' })
    expect(session?.joinError).toBeUndefined()
    const newToken = session?.token ?? ''
    // 6건은 묶어 보내기 한 번으로 간다
    expect(actions(sent)).toEqual(['join', 'saveRatings'])
    const batch = sent.find((r) => r.action === 'saveRatings')
    if (batch?.action !== 'saveRatings') throw new Error('no batch')
    expect(batch.token).toBe(newToken)
    expect(new Set(batch.items.map((r) => r.productId))).toEqual(new Set(order))
    // 거부됐던 변경도 그대로 올라간다
    expect(batch.items.find((r) => r.productId === first)).toMatchObject({ rating: 1, memo: '바꾼 메모' })
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
    expect(visibleSaveState('idle', session ?? { registration: 'failed', records: {} })).toBe('saved')

    // 서버(목 시트)에 6건이 새 참석자 기록으로 남았다
    const db = readDb(serverStorage)
    expect(db.participants.map((p) => p.id)).toContain(newToken)
    const rows = db.ratings.filter((r) => r.participantId === newToken)
    expect(rows).toHaveLength(6)
    expect(rows.find((r) => r.productId === first)).toMatchObject({ rating: 1, memo: '바꾼 메모' })
  })

  it('복원 응답이 같은 기록을 가지고 있으면 다시 보내지 않는다 (정상 재입장은 추가 전송 없음)', async () => {
    const { client, clock, serverStorage, token } = await registeredWithSix()
    // 참석자 행이 지워지지 않은 상태에서 다른 이유로 실패한 세션을 다시 입장
    const s = client.getSession(EVENT)
    if (!s) throw new Error('no session')
    // 실패 세션을 저장소에 직접 만든다 (같은 토큰, 서버 확인을 받은 기록)
    client.dispose()
    const storage = createMemoryStorage({ [sessionKey(EVENT)]: JSON.stringify({ v: 2, ...s, registration: 'failed', joinError: 'invalid_input' }) })
    const next = setup({ storage, serverStorage, clock })
    next.client.join(EVENT, PERSON)
    await clock.advance(1_000)
    expect(next.client.getSession(EVENT)).toMatchObject({ token, registration: 'registered' })
    expect(actions(next.sent)).toEqual(['join'])
  })
})

describe('화면을 열 때 등록 세션 확인 (verifySession)', () => {
  const order = getEvent(EVENT)?.order ?? []

  /** 6종을 기록해 서버 확인까지 받은 뒤, 같은 기기 저장소로 새로고침한 클라이언트 */
  async function reloadedRegistered(options: { deleted: boolean; fail?: SetupOptions['fail'] }) {
    const storage = createMemoryStorage()
    const first = setup({ storage })
    first.client.join(EVENT, PERSON)
    order.forEach((id) => first.client.saveRating(EVENT, id, { rating: 3 }))
    await first.clock.advance(RATING_COALESCE_MS + 1_000)
    const token = first.client.getSession(EVENT)?.token ?? ''
    expect(first.client.getSession(EVENT)?.registration).toBe('registered')
    first.client.dispose()
    if (options.deleted) deleteParticipant(first.serverStorage, token, true)
    const next = setup({
      storage,
      serverStorage: first.serverStorage,
      clock: first.clock,
      ...(options.fail ? { fail: options.fail } : {}),
    })
    return { ...next, token }
  }

  it('서버에서 지운 참석자면 failed로 바꾸고 기록은 지킨다', async () => {
    const { client, sent, token } = await reloadedRegistered({ deleted: true })
    await client.verifySession(EVENT)
    expect(sent).toEqual([{ action: 'results', token, eventId: EVENT }])
    const session = client.getSession(EVENT)
    expect(session).toMatchObject({ token, registration: 'failed', joinError: 'invalid_token' })
    expect(Object.keys(session?.records ?? {})).toHaveLength(6)
  })

  it('참석자가 있으면 그대로 registered, 회차별로 한 번만 확인한다', async () => {
    const { client, sent } = await reloadedRegistered({ deleted: false })
    await client.verifySession(EVENT)
    await client.verifySession(EVENT)
    await client.verifySession(EVENT)
    expect(actions(sent)).toEqual(['results'])
    expect(client.getSession(EVENT)?.registration).toBe('registered')
  })

  it('네트워크 오류, 시간 초과, 혼잡은 무시하고 registered 유지 (다시 확인하지 않음)', async () => {
    for (const error of ['network', 'timeout', 'busy'] as const) {
      const { client, sent } = await reloadedRegistered({ deleted: true, fail: (req) => (req.action === 'results' ? error : null) })
      await client.verifySession(EVENT)
      await client.verifySession(EVENT)
      expect(actions(sent)).toEqual(['results'])
      expect(client.getSession(EVENT)?.registration).toBe('registered')
    }
  })

  it('세션 없음, 등록 중(pending), 실패(failed)면 확인하지 않는다', async () => {
    const none = setup()
    await none.client.verifySession(EVENT)
    expect(none.sent).toHaveLength(0)

    // 등록 중에 처음 열고, 이번 로드에서 등록이 끝나도 다시 확인하지 않는다 (방금 서버 응답으로 등록됨)
    const pending = setup()
    pending.hold()
    pending.client.join(EVENT, PERSON)
    await pending.client.verifySession(EVENT)
    pending.release()
    await pending.clock.advance(1_000)
    expect(pending.client.getSession(EVENT)?.registration).toBe('registered')
    await pending.client.verifySession(EVENT)
    expect(actions(pending.sent)).toEqual(['join'])

    const { client, token } = await reloadedRegistered({ deleted: false })
    const s = client.getSession(EVENT)
    if (!s) throw new Error('no session')
    client.dispose()
    const storage = createMemoryStorage({ [sessionKey(EVENT)]: JSON.stringify({ v: 2, ...s, registration: 'failed', joinError: 'invalid_input' }) })
    const failed = setup({ storage })
    await failed.client.verifySession(EVENT)
    expect(failed.sent).toHaveLength(0)
    expect(failed.client.getSession(EVENT)).toMatchObject({ token, registration: 'failed' })
  })

  it('응답 전에 다른 사람으로 입장하면 새 세션을 건드리지 않는다', async () => {
    const { client, clock, token, holdResults, releaseResults } = await reloadedRegistered({ deleted: true })
    holdResults()
    const verifying = client.verifySession(EVENT)
    client.clearSession(EVENT)
    client.join(EVENT, { ...PERSON, name: '임꺽정' })
    await clock.advance(1_000)
    const other = client.getSession(EVENT)
    expect(other?.token).not.toBe(token)
    expect(other?.registration).toBe('registered')
    releaseResults()
    await verifying
    expect(client.getSession(EVENT)).toMatchObject({ token: other?.token, registration: 'registered' })
  })

  it('응답 전에 실패 → 같은 토큰으로 다시 등록되면 옛 invalid_token 응답을 버린다', async () => {
    const { client, clock, token, holdResults, releaseResults } = await reloadedRegistered({ deleted: true })
    holdResults()
    const verifying = client.verifySession(EVENT)
    // 쓰기 거부로 먼저 failed가 되고, 다시 입장해 같은 토큰으로 서버에 등록된다
    client.saveRating(EVENT, order[0] ?? '', { rating: 1 })
    await clock.advance(RATING_COALESCE_MS + 1_000)
    expect(client.getSession(EVENT)?.registration).toBe('failed')
    client.join(EVENT, PERSON)
    await clock.advance(1_000)
    expect(client.getSession(EVENT)).toMatchObject({ token, registration: 'registered' })
    releaseResults()
    await verifying
    expect(client.getSession(EVENT)).toMatchObject({ token, registration: 'registered' })
  })

  it('오프라인이면 건너뛰고, 연결이 돌아오면 한 번 확인한다', async () => {
    const { client, env, sent, token } = await reloadedRegistered({ deleted: true })
    env.online = false
    await client.verifySession(EVENT)
    expect(sent).toHaveLength(0)
    env.goOnline()
    await flushPromises()
    expect(actions(sent)).toEqual(['results'])
    expect(client.getSession(EVENT)).toMatchObject({ token, registration: 'failed', joinError: 'invalid_token' })
    env.goOnline()
    await flushPromises()
    expect(actions(sent)).toEqual(['results'])
  })
})

describe('관리자 기기 표시 (운영 탭을 입장 응답 전에)', () => {
  const ADMIN = { ...PERSON, phone: '010-0000-9999' }

  it('관리자 응답이면 기기에 남고, 다음 입장은 응답 전에도 탭 표시. 관리자가 아니라는 응답이면 지운다', async () => {
    const { client, clock, hold, release } = setup()
    expect(client.isAdminDevice()).toBe(false)
    hold()
    client.join(EVENT, ADMIN)
    // 처음 입장: 응답 전에는 알 수 없다
    expect(showsAdminTab(client.getSession(EVENT), client.isAdminDevice())).toBe(false)
    release()
    await clock.advance(0)
    expect(client.isAdminDevice()).toBe(true)
    expect(showsAdminTab(client.getSession(EVENT), client.isAdminDevice())).toBe(true)

    // 나가기 뒤 다른 사람으로 입장: 응답 전에는 탭이 보이고, 응답이 오면 사라진다
    client.clearSession(EVENT)
    hold()
    client.join(EVENT, PERSON)
    expect(showsAdminTab(client.getSession(EVENT), client.isAdminDevice())).toBe(true)
    release()
    await clock.advance(0)
    expect(client.isAdminDevice()).toBe(false)
    expect(showsAdminTab(client.getSession(EVENT), client.isAdminDevice())).toBe(false)
  })

  it('등록 실패 세션에는 기기 표시가 있어도 탭을 보이지 않는다', () => {
    const failed = { registration: 'failed', admin: undefined } as unknown as Session
    expect(showsAdminTab(failed, true)).toBe(false)
    expect(showsAdminTab(null, true)).toBe(false)
  })
})
