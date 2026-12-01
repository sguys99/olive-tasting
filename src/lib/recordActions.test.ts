import { describe, expect, it } from 'vitest'
import { createApiClient, MEMO_DEBOUNCE_MS, RATING_COALESCE_MS } from '../api/client.ts'
import { createMockTransport } from '../api/mock.ts'
import { createMemoryStorage } from '../api/storage.ts'
import { createFakeClock, createFakeEnv } from '../api/test-helpers.ts'
import type { ApiRequest, Transport } from '../api/types.ts'
import { createRecordActions } from './recordActions.ts'

const EVENT = '20261208-picb'
const OIL = 'trofico-4drops'
const PERSON = { name: '홍길동', phone: '010-0000-0000', consentPrivacy: true, consentSms: false }

async function setup() {
  const storage = createMemoryStorage()
  const clock = createFakeClock()
  const env = createFakeEnv()
  const sent: ApiRequest[] = []
  const mock = createMockTransport({ storage, clock, delayMs: [0, 0], seed: false, log: () => {} })
  const transport = ((req: ApiRequest) => {
    sent.push(req)
    return mock(req)
  }) as Transport
  const client = createApiClient({ transport, mode: 'mock', storage, clock, env, random: () => 0.5 })
  const actions = createRecordActions(client, EVENT)
  return { client, clock, sent, actions }
}

const ratings = (sent: ApiRequest[]) => sent.filter((r) => r.action === 'saveRating')

describe('기록 입력 동작', () => {
  it('입장 전에는 no_session', async () => {
    const { actions } = await setup()
    expect(actions.setRating(OIL, 3)).toEqual({ ok: false, error: 'no_session' })
    expect(actions.setMemo(OIL, '향긋함')).toEqual({ ok: false, error: 'no_session' })
  })

  it('연속 탭: 같은 선호를 다시 누르면 세션도 전송도 건드리지 않는다', async () => {
    const { client, clock, sent, actions } = await setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(actions.setRating(OIL, 3)).toMatchObject({ ok: true, changed: true, queued: true })
    expect(actions.setRating(OIL, 3)).toEqual({ ok: true, changed: false })
    await clock.advance(RATING_COALESCE_MS)
    expect(ratings(sent)).toHaveLength(1)

    // 전송이 끝난 뒤 같은 값을 다시 눌러도 다시 보내지 않는다
    const savedAt = client.getSession(EVENT)?.savedAt
    expect(actions.setRating(OIL, 3)).toEqual({ ok: true, changed: false })
    await clock.advance(5_000)
    expect(ratings(sent)).toHaveLength(1)
    expect(client.getSession(EVENT)?.savedAt).toBe(savedAt)
  })

  it('다른 선호로 바꾸고 태그를 연달아 누르면 1초 모아 최신 상태 1건', async () => {
    const { client, clock, sent, actions } = await setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    actions.setRating(OIL, 3)
    actions.setRating(OIL, 2)
    actions.toggleTag(OIL, '풀향')
    actions.toggleTag(OIL, '쓴맛')
    actions.toggleTag(OIL, '풀향')
    await clock.advance(RATING_COALESCE_MS)
    expect(ratings(sent)).toEqual([expect.objectContaining({ productId: OIL, rating: 2, tags: ['쓴맛'], memo: '' })])
  })

  it('향미 4개째는 tags_max로 거부하고 기록은 그대로', async () => {
    const { client, clock, actions } = await setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    actions.setRating(OIL, 1)
    actions.toggleTag(OIL, '풀향')
    actions.toggleTag(OIL, '과일향')
    actions.toggleTag(OIL, '고소함')
    expect(actions.toggleTag(OIL, '쓴맛')).toEqual({ ok: false, error: 'tags_max' })
    expect(client.getSession(EVENT)?.records[OIL]?.tags).toEqual(['풀향', '과일향', '고소함'])
  })

  it('메모는 60자로 잘라 저장하고 1.5초 디바운스로 보낸다. 같은 메모는 다시 보내지 않는다', async () => {
    const { client, clock, sent, actions } = await setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    actions.setRating(OIL, 3)
    await clock.advance(RATING_COALESCE_MS)
    sent.length = 0

    expect(actions.setMemo(OIL, '가'.repeat(65))).toMatchObject({ ok: true, changed: true })
    expect(client.getSession(EVENT)?.records[OIL]?.memo).toBe('가'.repeat(60))
    await clock.advance(MEMO_DEBOUNCE_MS - 1)
    expect(ratings(sent)).toHaveLength(0)
    await clock.advance(1)
    expect(ratings(sent)).toHaveLength(1)

    expect(actions.setMemo(OIL, '가'.repeat(61))).toEqual({ ok: true, changed: false })
    await clock.advance(MEMO_DEBOUNCE_MS)
    expect(ratings(sent)).toHaveLength(1)
  })

  it('선호 전 태그, 메모는 세션에만 남는다 (queued: false)', async () => {
    const { client, clock, actions } = await setup()
    client.join(EVENT, PERSON)
    await clock.advance(0)
    expect(actions.toggleTag(OIL, '풀향')).toMatchObject({ ok: true, changed: true, queued: false })
  })

  it('쓰기 잠금 이후에는 write_locked', async () => {
    const { client, clock, actions } = await setup()
    client.join(EVENT, PERSON)
    await clock.advance(Date.parse('2026-12-16T00:00:00+09:00') - clock.now())
    expect(actions.setRating(OIL, 2)).toEqual({ ok: false, error: 'write_locked' })
  })
})
