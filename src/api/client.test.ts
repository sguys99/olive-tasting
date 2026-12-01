import { describe, expect, it } from 'vitest'
import { createApiClient, MEMO_DEBOUNCE_MS, RATING_COALESCE_MS, RATING_MAX_WAIT_MS, type ResultsOutcome } from './client.ts'
import { createMockTransport, MOCK_KEYS } from './mock.ts'
import { sessionKey } from './session.ts'
import { createMemoryStorage } from './storage.ts'
import { createFakeClock, createFakeEnv } from './test-helpers.ts'
import type { ApiRequest, Transport } from './types.ts'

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
    expect(actions.lastIndexOf('saveRating')).toBeLessThan(actions.indexOf('results'))
  })

  it('결과 폴링: 보일 때만 20초마다, 가려지면 멈추고 돌아오면 바로', async () => {
    const { client, clock, env, sent } = setup()
    await client.join(EVENT, PERSON)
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
