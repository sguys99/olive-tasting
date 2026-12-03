import { describe, expect, it } from 'vitest'
import { createApiClient, MEMO_DEBOUNCE_MS, RATING_COALESCE_MS, RATING_MAX_WAIT_MS, type FlushOutcome, type ResultsOutcome } from './client.ts'
import { createMockTransport, MOCK_KEYS } from './mock.ts'
import { visibleSaveState } from '../lib/tastingFlow.ts'
import { QUEUE_STORAGE_KEY } from './queue.ts'
import { SESSION_PREFIX, sessionKey } from './session.ts'
import { createMemoryStorage, type KeyValueStorage } from './storage.ts'
import { createFakeClock, createFakeEnv, deferred, type Deferred, type FakeClock } from './test-helpers.ts'
import type { ApiFailure, ApiRequest, ApiResult, SendOptions, Transport } from './types.ts'

const EVENT = '20261208-picb'
const OIL = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200']
const PERSON = { name: '홍길동', phone: '010-0000-0000', consentPrivacy: true, consentSms: false }

function setup(storage = createMemoryStorage(), clock = createFakeClock()) {
  const env = createFakeEnv()
  const sent: ApiRequest[] = []
  const mock = createMockTransport({ storage, clock, delayMs: [0, 0], seed: false, log: () => {} })
  const transport = ((req: ApiRequest) => {
    sent.push(req)
    return mock(req)
  }) as Transport
  const client = createApiClient({ transport, mode: 'mock', storage, clock, env, random: () => 0.5 })
  return { client, storage, clock, env, sent }
}

describe('API 클라이언트', () => {
  it('입장: 전화번호는 숫자만 보내고, 세션에는 토큰과 동의만 남긴다', async () => {
    const { client, storage, sent } = setup()
    const out = await client.join(EVENT, PERSON)
    expect(out.ok).toBe(true)
    expect(sent[0]).toMatchObject({ action: 'join', phone: '01000000000' })
    const raw = storage.getItem(sessionKey(EVENT)) ?? ''
    expect(raw).not.toContain('홍길동')
    expect(raw).not.toContain('0100000')
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: false, records: {} })
  })

  it('입장 입력 오류는 보내지 않고 항목별 사유', async () => {
    const { client, sent } = setup()
    const out = await client.join(EVENT, { ...PERSON, phone: '123', consentPrivacy: false })
    expect(out).toEqual({ ok: false, error: 'invalid_input', fields: { phone: 'phone_invalid', consent: 'consent_required' } })
    expect(sent).toHaveLength(0)
  })

  it('선호 전 태그, 메모는 세션에만. 선호를 고르면 전체 기록을 보낸다', async () => {
    const { client, clock, sent } = setup()
    await client.join(EVENT, PERSON)
    sent.length = 0
    expect(client.saveRating(EVENT, 'trofico-4drops', { tags: ['풀향'] })).toMatchObject({ ok: true, queued: false })
    expect(client.saveRating(EVENT, 'trofico-4drops', { memo: ' 향긋함 ' })).toMatchObject({ ok: true, queued: false })
    await clock.advance(5_000)
    expect(sent).toHaveLength(0)
    // 입장 등록만 끝난 상태 (보낼 기록 없음)
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })

    client.saveRating(EVENT, 'trofico-4drops', { rating: 3 })
    expect(client.getSaveStatus().state).toBe('saving')
    await clock.advance(RATING_COALESCE_MS)
    expect(sent).toEqual([
      { action: 'saveRating', token: client.getSession(EVENT)?.token, eventId: EVENT, productId: 'trofico-4drops', rating: 3, tags: ['풀향'], memo: '향긋함' },
    ])
    expect(client.getSaveStatus().state).toBe('saved')
    // 세션에는 입력 원문, 서버 저장 시각 반영
    expect(client.getSession(EVENT)?.records['trofico-4drops']).toMatchObject({ memo: ' 향긋함 ', updatedAt: expect.any(String) })
  })

  it('메모만 바꾸면 1.5초 디바운스, 선호와 태그는 1초 모아 보낸다', async () => {
    const { client, clock, sent } = setup()
    await client.join(EVENT, PERSON)
    client.saveRating(EVENT, 'trofico-4drops', { rating: 2 })
    await clock.advance(RATING_COALESCE_MS)
    sent.length = 0

    client.saveRating(EVENT, 'trofico-4drops', { memo: '풀' })
    await clock.advance(800)
    client.saveRating(EVENT, 'trofico-4drops', { memo: '풀향' })
    await clock.advance(MEMO_DEBOUNCE_MS - 1)
    expect(sent).toHaveLength(0)
    await clock.advance(1)
    expect(sent).toHaveLength(1)

    client.saveRating(EVENT, 'trofico-4drops', { tags: ['과일향'] })
    await clock.advance(RATING_COALESCE_MS - 1)
    expect(sent).toHaveLength(1)
    await clock.advance(1)
    expect(sent).toHaveLength(2)
  })

  it('연속 탭: 선호 후 태그 3개를 0.3초 간격으로 누르면 마지막 탭 1초 뒤 1건만 보낸다', async () => {
    const { client, clock, sent } = setup()
    await client.join(EVENT, PERSON)
    sent.length = 0
    client.saveRating(EVENT, 'trofico-4drops', { rating: 3 })
    // 세션(화면)에는 바로 반영
    expect(client.getSession(EVENT)?.records['trofico-4drops']?.rating).toBe(3)
    const tags: ('풀향' | '과일향' | '고소함')[] = []
    for (const tag of ['풀향', '과일향', '고소함'] as const) {
      await clock.advance(300)
      tags.push(tag)
      client.saveRating(EVENT, 'trofico-4drops', { tags: [...tags] })
      expect(client.getSession(EVENT)?.records['trofico-4drops']?.tags).toEqual(tags)
    }
    await clock.advance(RATING_COALESCE_MS - 1)
    expect(sent).toHaveLength(0)
    await clock.advance(1)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ action: 'saveRating', rating: 3, tags: ['풀향', '과일향', '고소함'] })
    await clock.advance(10_000)
    expect(sent).toHaveLength(1)
    expect(client.getSaveStatus().state).toBe('saved')
  })

  it('계속 눌러도 첫 변경 후 3초 상한에는 보내고, 그 뒤 변경은 새 창으로 보낸다', async () => {
    const { client, clock, sent } = setup()
    await client.join(EVENT, PERSON)
    sent.length = 0
    // 0.5초마다 선호를 바꿔 1초 창이 계속 늦춰지는 경우
    for (let i = 0; i < 8; i++) {
      client.saveRating(EVENT, 'trofico-4drops', { rating: ((i % 3) + 1) as 1 | 2 | 3 })
      await clock.advance(500)
      if (i === 5) expect(sent).toHaveLength(1) // 3초 시점
    }
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ rating: 3 }) // 3초 시점의 최신 값 (i = 5)
    await clock.advance(RATING_COALESCE_MS)
    expect(sent).toHaveLength(2)
    expect(sent[1]).toMatchObject({ rating: 2 }) // 마지막 값 (i = 7)
    expect(RATING_MAX_WAIT_MS).toBe(3_000)
  })

  it('선호 창에 메모가 섞이면 더 늦게 끝나는 메모 창 기준으로 1건', async () => {
    const { client, clock, sent } = setup()
    await client.join(EVENT, PERSON)
    sent.length = 0
    client.saveRating(EVENT, 'trofico-4drops', { rating: 2 })
    await clock.advance(500)
    client.saveRating(EVENT, 'trofico-4drops', { memo: '고소함' })
    // 선호 창(1초)은 지났지만 메모 창(0.5 + 1.5초)이 남아 있다
    await clock.advance(MEMO_DEBOUNCE_MS - 1)
    expect(sent).toHaveLength(0)
    await clock.advance(1)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ rating: 2, memo: '고소함' })

    // 메모 입력 중 선호를 바꿔도 메모 창이 더 늦으면 그 기준
    client.saveRating(EVENT, 'trofico-4drops', { memo: '고소함, 매움' })
    await clock.advance(200)
    client.saveRating(EVENT, 'trofico-4drops', { rating: 3 })
    await clock.advance(MEMO_DEBOUNCE_MS - 200 - 1)
    expect(sent).toHaveLength(1)
    await clock.advance(1)
    expect(sent).toHaveLength(2)
    expect(sent[1]).toMatchObject({ rating: 3, memo: '고소함, 매움' })
  })

  it('화면을 떠나거나(pagehide, hidden) flushPending이면 모아 두던 선호를 바로 보낸다', async () => {
    const { client, clock, env, sent } = setup()
    await client.join(EVENT, PERSON)
    sent.length = 0
    client.saveRating(EVENT, 'trofico-4drops', { rating: 3 })
    env.hide()
    await clock.advance(0)
    expect(sent).toHaveLength(1)

    env.show()
    client.saveRating(EVENT, 'vassilakis-mg200', { rating: 1 })
    client.flushPending()
    await clock.advance(0)
    expect(sent).toHaveLength(2)
    await clock.advance(10_000)
    expect(sent).toHaveLength(2)
  })

  it('입력 검증: 다른 묶음 태그, 60자 넘는 메모, 입장 전 저장은 거부', async () => {
    const { client } = setup()
    expect(client.saveRating(EVENT, 'trofico-4drops', { rating: 3 })).toEqual({ ok: false, error: 'no_session' })
    await client.join(EVENT, PERSON)
    expect(client.saveRating(EVENT, 'trofico-4drops', { tags: ['단맛'] })).toMatchObject({ error: 'invalid_input', reason: 'tag_not_allowed' })
    expect(client.saveRating(EVENT, 'trofico-4drops', { memo: '가'.repeat(61) })).toMatchObject({ reason: 'memo_too_long' })
    expect(client.saveRating(EVENT, 'nope', { rating: 3 })).toMatchObject({ reason: 'product_unknown' })
  })

  it('쓰기 잠금 이후 저장, 동의 변경은 로컬에서 바로 거부', async () => {
    // 잠금 이후에는 신규 입장이 안 되므로 세션을 직접 둔다
    const storage = createMemoryStorage({
      [sessionKey(EVENT)]: JSON.stringify({ v: 1, eventId: EVENT, token: '00000000-0000-4000-8000-000000000001', consentSms: false, records: {}, savedAt: '' }),
    })
    const locked = setup(storage, createFakeClock(Date.parse('2026-12-16T00:00:00+09:00'))).client
    expect(locked.saveRating(EVENT, 'trofico-4drops', { rating: 3 })).toEqual({ ok: false, error: 'write_locked' })
    expect(locked.updateConsentSms(EVENT, true)).toEqual({ ok: false, error: 'write_locked' })
    expect(locked.getSession(EVENT)?.consentSms).toBe(false)
  })

  it('수신 동의: 기기에 바로 반영하고, 서버 반영 뒤 확인된 값을 남긴다. 같은 값이면 보내지 않는다', async () => {
    const { client, clock, sent } = setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ registration: 'registered', consentSms: false, consentSmsSynced: false })
    sent.length = 0

    expect(client.updateConsentSms(EVENT, false)).toEqual({ ok: true })
    expect(sent).toHaveLength(0)

    expect(client.updateConsentSms(EVENT, true)).toEqual({ ok: true })
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: true, consentSmsSynced: false })
    expect(client.getSaveStatus().state).toBe('saving')
    await clock.advance(0)
    expect(sent).toEqual([{ action: 'updateProfile', token: client.getSession(EVENT)?.token, eventId: EVENT, consentSms: true }])
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: true, consentSmsSynced: true })
    expect(client.getSaveStatus().state).toBe('saved')
  })

  it('수신 동의: 서버가 쓰기 잠금으로 거부하면 기기 값을 서버 값으로 되돌리고 사유를 남긴다', async () => {
    const { client, clock, storage } = setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    // 기기 시계로는 아직 기록 기간, 서버 시계로는 잠김
    storage.setItem(MOCK_KEYS.writeLocked, '1')
    expect(client.updateConsentSms(EVENT, true)).toEqual({ ok: true })
    expect(client.getSession(EVENT)?.consentSms).toBe(true)
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: false, consentError: 'write_locked', serverLocked: true })
    // 새로고침해도 남는다
    const reloaded = createApiClient({ transport: (() => new Promise(() => {})) as Transport, mode: 'mock', storage, clock, env: createFakeEnv() })
    expect(reloaded.getSession(EVENT)).toMatchObject({ consentSms: false, consentSmsSynced: false, consentError: 'write_locked', serverLocked: true })
    reloaded.dispose()
    // 서버 잠금은 세션에 남아 다시 바꾸면 기기에서 바로 거부한다
    expect(client.updateConsentSms(EVENT, true)).toEqual({ ok: false, error: 'write_locked' })

    // (서버 잠금 표시가 없다면) 거부 사유는 다시 바꾸면 지우고, 반영되면 확인된 값이 바뀐다
    storage.removeItem(MOCK_KEYS.writeLocked)
    const raw = JSON.parse(storage.getItem(sessionKey(EVENT)) ?? '{}') as Record<string, unknown>
    delete raw.serverLocked
    storage.setItem(sessionKey(EVENT), JSON.stringify(raw))
    client.reloadSession(EVENT)
    expect(client.updateConsentSms(EVENT, true)).toEqual({ ok: true })
    expect(client.getSession(EVENT)?.consentError).toBeUndefined()
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: true, consentSmsSynced: true })
  })

  it('수신 동의: 서버 값을 모르는 옛 세션은 처음 바꿀 때 바꾸기 전 값을 기준으로 삼아 거부되면 되돌린다', async () => {
    const storage = createMemoryStorage({
      [sessionKey(EVENT)]: JSON.stringify({
        v: 2,
        eventId: EVENT,
        token: '00000000-0000-4000-8000-000000000001',
        registration: 'registered',
        consentSms: true,
        records: {},
        savedAt: '',
      }),
    })
    const { client, clock } = setup(storage)
    storage.setItem(MOCK_KEYS.writeLocked, '1')
    expect(client.updateConsentSms(EVENT, false)).toEqual({ ok: true })
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: false, consentSmsSynced: true })
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ consentSms: true, consentError: 'write_locked' })
  })

  it('끊긴 동안 쌓인 기록은 연결되면 보내고, 같은 사람이 다시 입장해도 보낼 기록을 지킨다', async () => {
    const { client, clock, env, storage } = setup()
    await client.join(EVENT, PERSON)
    storage.setItem(MOCK_KEYS.fail, 'network')
    env.online = false
    client.saveRating(EVENT, 'trofico-4drops', { rating: 1 })
    await clock.advance(RATING_COALESCE_MS)
    expect(client.getSaveStatus()).toMatchObject({ state: 'offline', pending: 1 })

    // 끊긴 상태에서 복원 시도: 새 토큰으로 바로 입장 → 서버가 기존 토큰으로 복원 → 못 보낸 기기 값(선호 1)을 지킨다
    storage.removeItem(MOCK_KEYS.fail)
    client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(client.getSession(EVENT)).toMatchObject({ registration: 'registered' })
    expect(client.getSession(EVENT)?.records['trofico-4drops']?.rating).toBe(1)

    env.goOnline()
    await clock.advance(0)
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
  })

  it('결과: 모아 보내기 창의 선호를 바로 보내 반영된 뒤 조회, 오일 3종 완료 시 오일 결과 열림', async () => {
    const { client, clock, sent } = setup()
    await client.join(EVENT, PERSON)
    for (const id of OIL) client.saveRating(EVENT, id, { rating: 3 })
    // 1초 창을 기다리지 않고 3종째 저장 직후 결과를 연다
    const pending = client.fetchResults(EVENT)
    await clock.advance(0)
    const res = await pending
    expect(res.ok && res.data.groups.oil.unlocked).toBe(true)
    expect(res.ok && res.data.groups.balsamic.unlocked).toBe(false)
    const actions = sent.map((r) => r.action)
    // 3종은 한 요청으로 묶여 결과 조회 전에 반영된다
    expect(actions.filter((a) => a === 'saveRating' || a === 'saveRatings')).toEqual(['saveRatings'])
    expect(actions.indexOf('saveRatings')).toBeLessThan(actions.indexOf('results'))
  })

  it('결과 폴링: 보일 때만 20초마다, 가려지면 멈추고 돌아오면 바로', async () => {
    const { client, clock, env, sent } = setup()
    await client.join(EVENT, PERSON)
    // 폴링은 저장(입장 등록 포함)을 기다리지 않으므로 등록을 먼저 끝낸다
    await clock.advance(0)
    const results: ResultsOutcome[] = []
    const poller = client.createResultsPoller(EVENT, (r) => results.push(r))
    const count = () => sent.filter((r) => r.action === 'results').length

    poller.start()
    await clock.advance(0)
    expect(count()).toBe(1)
    await clock.advance(20_000)
    expect(count()).toBe(2)

    env.hide()
    await clock.advance(60_000)
    expect(count()).toBe(2)
    env.show()
    await clock.advance(0)
    expect(count()).toBe(3)

    poller.stop()
    await clock.advance(60_000)
    expect(count()).toBe(3)
    expect(results.every((r) => r.ok)).toBe(true)
  })

  it('결과 폴링: 저장을 기다리지 않고 바로 조회, 저장이 반영되면 한 번 더. 받은 결과는 같은 참석자에게만 남긴다', async () => {
    const storage = createMemoryStorage()
    const clock = createFakeClock()
    const env = createFakeEnv()
    const sent: ApiRequest[] = []
    const mock = createMockTransport({ storage, clock, delayMs: [0, 0], seed: false, log: () => {} })
    let hold: Deferred<void> | null = null
    const transport = (async (req: ApiRequest) => {
      sent.push(req)
      if (req.action === 'saveRatings' && hold) await hold.promise
      return mock(req)
    }) as Transport
    const client = createApiClient({ transport, mode: 'mock', storage, clock, env, random: () => 0.5 })
    await client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(client.getCachedResults(EVENT)).toBeNull()

    hold = deferred()
    for (const id of OIL) client.saveRating(EVENT, id, { rating: 3 })
    const results: ResultsOutcome[] = []
    const poller = client.createResultsPoller(EVENT, (r) => results.push(r))
    poller.start()
    await clock.advance(0)
    // 저장 응답 전에 조회했다 (서버는 아직 잠김)
    expect(sent.map((r) => r.action).slice(1)).toEqual(['saveRatings', 'results'])
    expect(results).toHaveLength(1)
    expect(results[0]?.ok && results[0].data.groups.oil.unlocked).toBe(false)

    hold.resolve()
    await clock.advance(0)
    expect(results).toHaveLength(2)
    expect(results[1]?.ok && results[1].data.groups.oil.unlocked).toBe(true)
    expect(client.getCachedResults(EVENT)?.groups.oil.unlocked).toBe(true)

    poller.stop()
    client.clearSession(EVENT)
    expect(client.getCachedResults(EVENT)).toBeNull()
  })

  it('입장 전 결과 조회는 no_session', async () => {
    const { client } = setup()
    expect(await client.fetchResults(EVENT)).toEqual({ ok: false, error: 'no_session', ms: 0 })
  })

  it('세션 구독과 나가기', async () => {
    const { client } = setup()
    const seen: (string | null)[] = []
    client.subscribeSession(EVENT, (s) => seen.push(s ? 'in' : null))
    await client.join(EVENT, PERSON)
    client.clearSession(EVENT)
    expect(seen).toEqual(['in', null])
    expect(client.getSession(EVENT)).toBeNull()
  })
})

describe('API 클라이언트 저장 경로 (묶어 보내기, 병 이동, keepalive, 기록 마치기)', () => {
  const SIX = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

  interface PathOptions {
    /** 목 전송 앞에서 응답을 바꾼다. null이면 목 서버로 */
    intercept?: (req: ApiRequest) => ApiFailure | null
    delayMs?: number
  }

  function pathSetup(options: PathOptions = {}) {
    const storage = createMemoryStorage()
    const clock = createFakeClock()
    const env = createFakeEnv()
    const sent: { req: ApiRequest; options: SendOptions | undefined }[] = []
    const delay = options.delayMs ?? 0
    const mock = createMockTransport({ storage, clock, delayMs: [delay, delay], seed: false, log: () => {} })
    const transport = ((req: ApiRequest, opts?: SendOptions) => {
      sent.push({ req, options: opts })
      const forced = options.intercept?.(req) ?? null
      if (forced) return Promise.resolve<ApiResult<unknown>>({ ok: false, error: forced, ms: 0 })
      return mock(req)
    }) as Transport
    const client = createApiClient({ transport, mode: 'mock', storage, clock, env, random: () => 0.5 })
    const actions = () => sent.map((x) => x.req.action)
    return { client, storage, clock, env, sent, actions }
  }

  async function joined(options: PathOptions = {}) {
    const ctx = pathSetup(options)
    ctx.client.join(EVENT, PERSON)
    await ctx.clock.advance(options.delayMs ?? 0)
    expect(ctx.client.getSession(EVENT)?.registration).toBe('registered')
    ctx.sent.length = 0
    return ctx
  }

  it('6병을 0.7초 간격으로 기록하면 앞 요청이 끝날 때마다 쌓인 병을 묶어 요청 3건으로 저장한다 (전에는 6건)', async () => {
    // 서버 응답 2.5초 (12/2 실기기 실측 건당 시간)
    const { client, clock, sent, actions } = await joined({ delayMs: 2_500 })
    for (const id of SIX) {
      client.saveRating(EVENT, id, { rating: 3 })
      client.saveRating(EVENT, id, { tags: id.startsWith('trofico') || id.startsWith('vassilakis') ? ['풀향'] : ['단맛'] })
      // 다음 병으로 넘긴다 (병 이동 즉시 전송)
      await clock.advance(700)
      client.flushProduct(EVENT, id)
    }
    await clock.advance(10_000)
    // 0번 혼자(0.7초) → 응답(3.2초) 때 준비된 1~3번 → 응답(5.7초) 때 4~5번
    expect(actions()).toEqual(['saveRating', 'saveRatings', 'saveRatings'])
    const items = sent.flatMap((x) => (x.req.action === 'saveRatings' ? x.req.items.map((i) => i.productId) : []))
    expect(items).toEqual(SIX.slice(1))
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
    const records = client.getSession(EVENT)?.records ?? {}
    expect(SIX.every((id) => typeof records[id]?.updatedAt === 'string')).toBe(true)
  })

  it('병 이동(flushProduct): 그 병의 대기 중인 선호를 모으기 대기 없이 바로 보낸다', async () => {
    const { client, clock, sent } = await joined()
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    client.saveRating(EVENT, SIX[1] ?? '', { rating: 3 })
    client.flushProduct(EVENT, SIX[0] ?? '')
    await clock.advance(0)
    expect(sent.map((x) => x.req)).toEqual([expect.objectContaining({ action: 'saveRating', productId: SIX[0], rating: 2 })])
    // 다른 병은 원래 창대로
    await clock.advance(RATING_COALESCE_MS)
    expect(sent).toHaveLength(2)
  })

  it('화면을 끄면(hidden, pagehide) 남은 기록을 keepalive로 바로 보낸다', async () => {
    const { client, clock, env, sent } = await joined()
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    client.saveRating(EVENT, SIX[1] ?? '', { rating: 3, memo: '메모' })
    env.hide()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.req.action).toBe('saveRatings')
    expect(sent[0]?.options).toEqual({ keepalive: true })
    await clock.advance(0)
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
  })

  it('구버전 서버(saveRatings를 모름)에서도 저장되고, 그 뒤로는 한 건씩 보낸다', async () => {
    const { client, clock, actions, storage } = await joined({ intercept: (req) => (req.action === 'saveRatings' ? 'invalid_input' : null) })
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    client.saveRating(EVENT, SIX[1] ?? '', { rating: 3 })
    await clock.advance(RATING_COALESCE_MS)
    expect(actions()).toEqual(['saveRatings', 'saveRating', 'saveRating'])
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
    const db = JSON.parse(storage.getItem(MOCK_KEYS.db) ?? '{}') as { ratings: unknown[] }
    expect(db.ratings).toHaveLength(2)

    client.saveRating(EVENT, SIX[2] ?? '', { rating: 1 })
    client.saveRating(EVENT, SIX[3] ?? '', { rating: 1 })
    await clock.advance(RATING_COALESCE_MS)
    expect(actions().slice(3)).toEqual(['saveRating', 'saveRating'])
  })

  it('묶음이 invalid_token으로 거부되면 세션을 등록 실패로 바꾸고 기록은 남긴다', async () => {
    let deleted = false
    const { client, clock, actions } = await joined({ intercept: (req) => (deleted && req.action !== 'join' ? 'invalid_token' : null) })
    deleted = true
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    client.saveRating(EVENT, SIX[1] ?? '', { rating: 3 })
    await clock.advance(RATING_COALESCE_MS)
    expect(actions()).toEqual(['saveRatings'])
    const session = client.getSession(EVENT)
    expect(session).toMatchObject({ registration: 'failed', joinError: 'invalid_token' })
    expect(session?.records[SIX[0] ?? '']?.rating).toBe(2)
    expect(session?.records[SIX[1] ?? '']?.rating).toBe(3)
  })

  it('pendingProductIds: 큐에 남은 병만, 바뀌기 전까지 같은 Set', async () => {
    const { client, clock } = await joined()
    const empty = client.getPendingProductIds(EVENT)
    expect(empty.size).toBe(0)
    client.saveRating(EVENT, SIX[0] ?? '', { tags: ['풀향'] }) // 선호 전 초안은 보내지 않음
    expect(client.getPendingProductIds(EVENT)).toBe(empty)
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    client.saveRating(EVENT, SIX[3] ?? '', { rating: 1 })
    const two = client.getPendingProductIds(EVENT)
    expect([...two]).toEqual([SIX[0], SIX[3]])
    expect(client.getPendingProductIds(EVENT)).toBe(two)
    await clock.advance(RATING_COALESCE_MS)
    expect(client.getPendingProductIds(EVENT).size).toBe(0)
  })

  it('flushAll: 창을 기다리지 않고 모두 보내고 ok', async () => {
    const { client, clock, actions } = await joined({ delayMs: 500 })
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    client.saveRating(EVENT, SIX[1] ?? '', { memo: '아직 선호 없음' })
    client.saveRating(EVENT, SIX[2] ?? '', { rating: 3, memo: '메모' })
    let out: FlushOutcome | undefined
    void client.flushAll(EVENT).then((r) => (out = r))
    await clock.advance(500)
    expect(out).toEqual({ ok: true })
    expect(actions()).toEqual(['saveRatings'])
  })

  it('flushAll: 연결이 끊기면 사유와 남은 수를 돌려주고 큐는 계속 다시 보낸다', async () => {
    let offline = true
    const { client, clock } = await joined({ intercept: (req) => (offline && req.action !== 'join' ? 'network' : null) })
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    client.saveRating(EVENT, SIX[1] ?? '', { rating: 3 })
    let out: FlushOutcome | undefined
    void client.flushAll(EVENT).then((r) => (out = r))
    await clock.advance(0)
    expect(out).toEqual({ ok: false, error: 'network', pending: 2 })
    offline = false
    await clock.advance(10_000)
    expect(client.getSaveStatus()).toMatchObject({ state: 'saved', pending: 0 })
  })

  it('flushAll: 재시도해도 소용없는 거부(쓰기 잠금 등)는 실패로 알린다', async () => {
    const { client, clock } = await joined({ intercept: (req) => (req.action === 'saveRating' ? 'write_locked' : null) })
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    let out: FlushOutcome | undefined
    void client.flushAll(EVENT).then((r) => (out = r))
    await clock.advance(0)
    expect(out).toEqual({ ok: false, error: 'write_locked', pending: 0 })
  })

  it('flushAll: 등록 전 보류 기록은 not_registered, 입장 전은 no_session', async () => {
    const { client, clock } = pathSetup({ intercept: (req) => (req.action === 'join' ? 'invalid_input' : null) })
    expect(await client.flushAll(EVENT)).toEqual({ ok: false, error: 'no_session', pending: 0 })
    client.join(EVENT, PERSON)
    client.saveRating(EVENT, SIX[0] ?? '', { rating: 2 })
    let out: FlushOutcome | undefined
    void client.flushAll(EVENT).then((r) => (out = r))
    await clock.advance(0)
    expect(client.getSession(EVENT)?.registration).toBe('failed')
    expect(out).toEqual({ ok: false, error: 'not_registered', pending: 1 })
  })
})

describe('서버 시계로만 잠긴 경계 (write_locked 거부)', () => {
  it('저장이 write_locked로 거부되면 세션을 잠금으로 표시하고, 이후 쓰기는 기기에서 바로 거부한다', async () => {
    const { client, clock, storage } = setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    client.saveRating(EVENT, OIL[0] ?? '', { rating: 3 })
    await clock.advance(RATING_COALESCE_MS)
    // 기기 시계로는 아직 기록 기간, 서버 시계로는 잠김
    storage.setItem(MOCK_KEYS.writeLocked, '1')
    expect(client.saveRating(EVENT, OIL[1] ?? '', { rating: 2 })).toMatchObject({ ok: true, queued: true })
    await clock.advance(RATING_COALESCE_MS)
    const session = client.getSession(EVENT)
    expect(session).toMatchObject({ registration: 'registered', serverLocked: true })
    // 큐는 재시도 불가 오류(error)지만 화면은 기기 시계 잠금과 같게: "저장 실패" 대신 숨김 (거부된 기록은 서버 확인이 없다)
    expect(client.getSaveStatus()).toMatchObject({ state: 'error', error: 'write_locked' })
    expect(session && visibleSaveState(client.getSaveStatus().state, session)).toBe('idle')
    expect(client.saveRating(EVENT, OIL[2] ?? '', { rating: 1 })).toEqual({ ok: false, error: 'write_locked' })
    expect(client.updateConsentSms(EVENT, true)).toEqual({ ok: false, error: 'write_locked' })
    // 새로고침해도 남는다
    const reloaded = createApiClient({ transport: (() => new Promise(() => {})) as Transport, mode: 'mock', storage, clock, env: createFakeEnv() })
    expect(reloaded.getSession(EVENT)?.serverLocked).toBe(true)
    reloaded.dispose()
  })

  it('그 밖의 재시도 불가 오류는 잠금으로 보지 않고 저장 실패로 보인다', async () => {
    const storage = createMemoryStorage()
    const clock = createFakeClock()
    const fail = (req: ApiRequest): ApiFailure | null => (req.action === 'saveRating' || req.action === 'saveRatings' ? 'unknown_event' : null)
    const transport = createMockTransport({ storage, clock, delayMs: [0, 0], seed: false, log: () => {}, fail })
    const client = createApiClient({ transport, mode: 'mock', storage, clock, env: createFakeEnv(), random: () => 0.5 })
    client.join(EVENT, PERSON)
    await clock.advance(0)
    client.saveRating(EVENT, OIL[0] ?? '', { rating: 2 })
    await clock.advance(RATING_COALESCE_MS)
    const session = client.getSession(EVENT)
    expect(session?.serverLocked).toBeUndefined()
    expect(session && visibleSaveState(client.getSaveStatus().state, session)).toBe('error')
  })
})

describe('같은 기기의 두 탭 (같은 저장소, 세션 다시 읽기)', () => {
  /** 탭마다 클라이언트. 세션 키를 쓰면 다른 탭에 storage 이벤트처럼 비동기로 reloadSession을 부른다 */
  function tabs(clock: FakeClock) {
    const base = createMemoryStorage()
    const clients: ReturnType<typeof createApiClient>[] = []
    const open = (delay: number) => {
      const index = clients.length
      const notify = (key: string) => {
        if (!key.startsWith(SESSION_PREFIX)) return
        for (const [i, other] of clients.entries()) {
          if (i !== index) void Promise.resolve().then(() => other.reloadSession(key.slice(SESSION_PREFIX.length)))
        }
      }
      const storage: KeyValueStorage = {
        getItem: (key) => base.getItem(key),
        setItem: (key, value) => {
          base.setItem(key, value)
          notify(key)
        },
        removeItem: (key) => {
          base.removeItem(key)
          notify(key)
        },
      }
      const mock = createMockTransport({ storage: base, clock, delayMs: [delay, delay], seed: false, log: () => {} })
      const transport = ((req: ApiRequest, o?: SendOptions) => {
        sent.push({ tab: index, req: JSON.parse(JSON.stringify(req)) as ApiRequest })
        return mock(req, o)
      }) as Transport
      const client = createApiClient({ transport, mode: 'mock', storage, clock, env: createFakeEnv(), random: () => 0.5 })
      clients.push(client)
      return client
    }
    /** 탭별로 보낸 요청 (서버 도착 순서가 아닌 보낸 순서) */
    const sent: { tab: number; req: ApiRequest }[] = []
    return { base, open, sent }
  }

  /** 그 병의 저장을 보낸 횟수 (saveRating 단건, saveRatings 묶음의 항목) */
  function ratingSends(sent: { tab: number; req: ApiRequest }[], productId: string, tab?: number): number {
    let n = 0
    for (const x of sent) {
      if (tab !== undefined && x.tab !== tab) continue
      if (x.req.action === 'saveRating' && x.req.productId === productId) n += 1
      if (x.req.action === 'saveRatings') n += x.req.items.filter((item) => item.productId === productId).length
    }
    return n
  }

  it('다른 탭이 쓴 태그를 옛 캐시로 지우지 않는다 (탭 B의 늦은 응답이 세션을 다시 써도)', async () => {
    const clock = createFakeClock()
    const { base, open } = tabs(clock)
    const a = open(300)
    a.join(EVENT, PERSON)
    await clock.advance(1_000)
    // 탭 B: 같은 세션을 읽어 둔 상태에서 다른 병 선호를 고름 (응답이 늦다)
    const b = open(1_500)
    b.getSession(EVENT)
    b.saveRating(EVENT, OIL[2] ?? '', { rating: 3 })
    // 다른 탭의 storage 이벤트가 닿은 뒤 (사람이 두 탭을 같은 순간에 누를 수는 없다)
    await clock.advance(0)
    // 탭 A: 발사믹 A 선호 + 태그
    a.saveRating(EVENT, 'valeri-dark', { rating: 2 })
    a.saveRating(EVENT, 'valeri-dark', { tags: ['단맛'] })
    await clock.advance(20_000)
    const stored = JSON.parse(base.getItem(sessionKey(EVENT)) ?? '{}') as { records?: Record<string, { tags: string[]; rating?: number }> }
    expect(stored.records?.['valeri-dark']).toMatchObject({ rating: 2, tags: ['단맛'] })
    expect(stored.records?.[OIL[2] ?? '']).toMatchObject({ rating: 3 })
    // 두 탭 화면도 같은 기록
    expect(a.getSession(EVENT)?.records['valeri-dark']?.tags).toEqual(['단맛'])
    expect(b.getSession(EVENT)?.records['valeri-dark']?.tags).toEqual(['단맛'])
    expect(serverTags(base, 'valeri-dark')).toEqual(['단맛'])
  })

  it('새 탭이 저장소 큐에서 보낸 옛 스냅숏(선호만)이 최신 요청보다 늦게 성공해도 최신 세션 값을 다시 보내 서버가 최신 값', async () => {
    const clock = createFakeClock()
    const { base, open, sent } = tabs(clock)
    const a = open(300)
    a.join(EVENT, PERSON)
    await clock.advance(1_000)
    // 탭 A: 선호만 고름 (1초 창에서 대기, 저장소 큐에 선호만 든 요청)
    a.saveRating(EVENT, 'valeri-dark', { rating: 2 })
    // 탭 B: 열리자마자 저장소 큐의 옛 스냅숏을 보낸다 (응답이 늦다)
    const b = open(1_500)
    await clock.advance(100)
    // 탭 A: 태그. A의 요청(선호 + 태그)이 B의 옛 스냅숏보다 먼저 서버에 닿는다
    a.saveRating(EVENT, 'valeri-dark', { tags: ['단맛'] })
    await clock.advance(20_000)
    expect(serverTags(base, 'valeri-dark')).toEqual(['단맛'])
    // 옛 스냅숏, A의 최신 요청, 옛 스냅숏 성공 뒤 B가 다시 보낸 최신 값
    expect(ratingSends(sent, 'valeri-dark', 1)).toBe(2)
    expect(ratingSends(sent, 'valeri-dark')).toBe(3)
    const stored = JSON.parse(base.getItem(sessionKey(EVENT)) ?? '{}') as { records?: Record<string, { tags: string[]; rating?: number }> }
    expect(stored.records?.['valeri-dark']).toMatchObject({ rating: 2, tags: ['단맛'] })
    expect(a.getSession(EVENT)?.records['valeri-dark']?.tags).toEqual(['단맛'])
    expect(b.getSession(EVENT)?.records['valeri-dark']?.tags).toEqual(['단맛'])
  })

  it('다시 보낸 값이 성공하면 더 보내지 않고, 한 탭의 평소 저장은 다시 보내지 않는다', async () => {
    const clock = createFakeClock()
    const { open, sent } = tabs(clock)
    const a = open(300)
    a.join(EVENT, PERSON)
    await clock.advance(1_000)
    a.saveRating(EVENT, 'valeri-dark', { rating: 2 })
    open(1_500)
    await clock.advance(100)
    a.saveRating(EVENT, 'valeri-dark', { tags: ['단맛'] })
    await clock.advance(20_000)
    const settled = sent.length
    await clock.advance(120_000)
    expect(sent.length).toBe(settled)
    // 한 탭: 선호, 전송 중 태그, 메모. 응답마다 세션과 같거나 큐에 최신 값이 있어 다시 보내지 않는다
    const single = tabs(clock)
    const c = single.open(900)
    c.join(EVENT, PERSON)
    await clock.advance(1_000)
    c.saveRating(EVENT, 'castelli-dark', { rating: 1 })
    await clock.advance(1_200)
    c.saveRating(EVENT, 'castelli-dark', { tags: ['산미'] })
    await clock.advance(5_000)
    c.saveRating(EVENT, 'castelli-dark', { memo: '  진하다  ' })
    await clock.advance(20_000)
    expect(ratingSends(single.sent, 'castelli-dark')).toBe(3)
    expect(serverTags(single.base, 'castelli-dark')).toEqual(['산미'])
  })
})

function serverTags(storage: KeyValueStorage, productId: string): string[] | undefined {
  const db = JSON.parse(storage.getItem(MOCK_KEYS.db) ?? '{}') as { ratings?: { productId: string; tags: string[] }[] }
  return db.ratings?.find((r) => r.productId === productId)?.tags
}

describe('선호 뒤 태그 경합 (응답 지연별, 0~2500ms 뒤 태그)', () => {
  it('세션 태그와 서버 태그가 마지막 입력과 같고 큐가 빈다', async () => {
    const failures: string[] = []
    for (const delay of [0, 900, 2_500]) {
      for (let tagAt = 0; tagAt <= 2_500; tagAt += 250) {
        const storage = createMemoryStorage()
        const clock = createFakeClock()
        const transport = createMockTransport({ storage, clock, delayMs: [delay, delay], seed: false, log: () => {} })
        const client = createApiClient({ transport, mode: 'mock', storage, clock, env: createFakeEnv(), random: () => 0.5 })
        client.join(EVENT, PERSON)
        await clock.advance(delay + 50)
        client.saveRating(EVENT, 'valeri-dark', { rating: 2 })
        await clock.advance(tagAt)
        client.saveRating(EVENT, 'valeri-dark', { tags: ['단맛'] })
        await clock.advance(20_000)
        const local = client.getSession(EVENT)?.records['valeri-dark']?.tags
        const server = serverTags(storage, 'valeri-dark')
        const queue = storage.getItem(QUEUE_STORAGE_KEY)
        if (JSON.stringify(local) !== '["단맛"]' || JSON.stringify(server) !== '["단맛"]' || !queue?.includes('"entries":[]')) {
          failures.push(`delay=${delay} tagAt=${tagAt} local=${JSON.stringify(local)} server=${JSON.stringify(server)} queue=${queue}`)
        }
        client.dispose()
      }
    }
    expect(failures).toEqual([])
  })
})
