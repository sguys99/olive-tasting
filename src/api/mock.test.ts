import { describe, expect, it } from 'vitest'
import { createMockServer, createMockTransport, MOCK_KEYS, parseDelayFlag, parseFailFlag, SEED_PARTICIPANTS } from './mock.ts'
import { createMemoryStorage } from './storage.ts'
import { createFakeClock } from './test-helpers.ts'
import type { JoinRequest, SaveRatingItem, SaveRatingRequest, SaveRatingsRequest, Transport } from './types.ts'

const EVENT = '20261208-picb'
const OIL = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200']
// 테스트 데이터는 가짜 값만
const PERSON: JoinRequest = {
  action: 'join',
  eventId: EVENT,
  name: '홍길동',
  phone: '01000000000',
  consentPrivacy: true,
  consentSms: true,
}

function setup(options: { seed?: boolean; now?: number } = {}) {
  const storage = createMemoryStorage()
  const clock = createFakeClock(options.now)
  const api: Transport = createMockTransport({
    storage,
    clock,
    delayMs: [0, 0],
    seed: options.seed ?? false,
    log: () => {},
  })
  return { storage, clock, api }
}

describe('목 API join', () => {
  it('신규 입장은 UUID 토큰, 같은 이름 + 전화번호(하이픈 무관)면 기록과 함께 복원', async () => {
    const { api } = setup()
    const first = await api(PERSON)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.data.token).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(first.data).toMatchObject({ restored: false, consentSms: true, ratings: [] })

    const saved = await api({
      action: 'saveRating',
      token: first.data.token,
      eventId: EVENT,
      productId: 'vassilakis-mg200',
      rating: 2,
      tags: ['풀향'],
      memo: '  쌉쌀함  ',
    })
    expect(saved.ok).toBe(true)

    const again = await api({ ...PERSON, phone: '010-0000-0000', consentSms: false })
    expect(again.ok && again.data).toMatchObject({
      token: first.data.token,
      restored: true,
      consentSms: true, // 복원 시 기존 값 유지
      ratings: [{ productId: 'vassilakis-mg200', rating: 2, tags: ['풀향'], memo: '쌉쌀함' }],
    })
    // 응답에 이름, 전화번호 없음
    expect(JSON.stringify(again)).not.toContain('홍길동')
    expect(JSON.stringify(again)).not.toContain('0100000')
  })

  it('다른 전화번호면 다른 참석자', async () => {
    const { api } = setup()
    const a = await api(PERSON)
    const b = await api({ ...PERSON, phone: '010-0000-0001' })
    expect(a.ok && b.ok && a.data.token !== b.data.token).toBe(true)
  })

  it('clientToken: 신규면 그 값(소문자)을 id로, 재전송은 복원, 이미 쓰인 값이나 형식 오류는 새로 발급, 복원이면 무시', async () => {
    const { api } = setup()
    const ct = '0f0e0d0c-0b0a-4908-8706-050403020100'
    const first = await api({ ...PERSON, clientToken: ct.toUpperCase() })
    expect(first.ok && first.data).toMatchObject({ token: ct, restored: false })
    expect((await api({ action: 'saveRating', token: ct, eventId: EVENT, productId: 'valeri-dark', rating: 2, tags: [], memo: '' })).ok).toBe(true)
    // 같은 clientToken 재전송: 같은 이름 + 번호이므로 복원 (멱등)
    const again = await api({ ...PERSON, clientToken: ct })
    expect(again.ok && again.data).toMatchObject({ token: ct, restored: true, ratings: [{ productId: 'valeri-dark' }] })
    // 다른 사람이 같은 clientToken: 새 UUID
    const other = await api({ ...PERSON, phone: '01000000001', clientToken: ct })
    expect(other.ok && other.data.restored).toBe(false)
    expect(other.ok && other.data.token).not.toBe(ct)
    // 형식 오류는 거부하지 않고 새 UUID
    const bad = await api({ ...PERSON, phone: '01000000002', clientToken: 'abc' })
    expect(bad.ok && bad.data.token).toMatch(/^[0-9a-f-]{36}$/)
    // 기존 참석자가 새 clientToken으로 들어오면 기존 토큰으로 복원
    const restored = await api({ ...PERSON, clientToken: '11111111-1111-4111-8111-111111111111' })
    expect(restored.ok && restored.data).toMatchObject({ token: ct, restored: true })
  })

  it('입력 오류와 회차 오류는 서버와 같은 코드', async () => {
    const { api } = setup()
    expect(await api({ ...PERSON, consentPrivacy: false as unknown as true })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(await api({ ...PERSON, phone: '02-000-0000' })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(await api({ ...PERSON, name: '   ' })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(await api({ ...PERSON, eventId: 'nope' })).toMatchObject({ ok: false, error: 'unknown_event' })
  })

  it('이름과 전화번호 원문은 목 저장소에도 남기지 않는다', async () => {
    const { api, storage } = setup()
    await api(PERSON)
    const dump = JSON.stringify(storage.dump())
    expect(dump).not.toContain('홍길동')
    expect(dump).not.toContain('01000000000')
  })
})

describe('목 API saveRating과 쓰기 잠금', () => {
  it('토큰, 태그, 메모 검증', async () => {
    const { api } = setup()
    const joined = await api(PERSON)
    if (!joined.ok) throw new Error('join 실패')
    const base: SaveRatingRequest = {
      action: 'saveRating',
      token: joined.data.token,
      eventId: EVENT,
      productId: 'trofico-4drops',
      rating: 3,
      tags: [],
      memo: '',
    }
    expect(await api({ ...base, token: 'bad' })).toMatchObject({ ok: false, error: 'invalid_token' })
    expect(await api({ ...base, token: '00000000-0000-4000-8000-000000000000' })).toMatchObject({ ok: false, error: 'invalid_token' })
    expect(await api({ ...base, tags: ['단맛'] as SaveRatingRequest['tags'] })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(await api({ ...base, memo: '가'.repeat(61) })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(await api({ ...base, productId: 'unknown' })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(await api(base)).toMatchObject({ ok: true })
  })

  it('쓰기 잠금 이후: 신규 입장, 저장 거부, 복원과 결과는 허용', async () => {
    const { api, clock } = setup({ now: Date.parse('2026-12-08T20:00:00+09:00') })
    const joined = await api(PERSON)
    if (!joined.ok) throw new Error('join 실패')
    await clock.advance(8 * 24 * 3600 * 1000) // 12/16
    expect(await api({ ...PERSON, phone: '010-0000-0001' })).toMatchObject({ ok: false, error: 'write_locked' })
    expect(
      await api({ action: 'saveRating', token: joined.data.token, eventId: EVENT, productId: 'trofico-4drops', rating: 3, tags: [], memo: '' }),
    ).toMatchObject({ ok: false, error: 'write_locked' })
    expect(await api({ action: 'updateProfile', token: joined.data.token, eventId: EVENT, consentSms: false })).toMatchObject({
      ok: false,
      error: 'write_locked',
    })
    expect(await api(PERSON)).toMatchObject({ ok: true, data: { restored: true } })
    expect(await api({ action: 'results', token: joined.data.token, eventId: EVENT })).toMatchObject({ ok: true })
    expect(
      await api({ action: 'logClick', token: joined.data.token, eventId: EVENT, productId: 'trofico-4drops', type: 'shop' }),
    ).toMatchObject({ ok: true })
  })

  it('vp-mock:writeLocked 플래그로 쓰기 잠금 흉내', async () => {
    const { api, storage } = setup()
    storage.setItem(MOCK_KEYS.writeLocked, '1')
    expect(await api(PERSON)).toMatchObject({ ok: false, error: 'write_locked' })
  })
})

describe('목 API saveRatings (묶어 보내기)', () => {
  async function registered() {
    const ctx = setup()
    const joined = await ctx.api(PERSON)
    if (!joined.ok) throw new Error('join 실패')
    const base: SaveRatingsRequest = { action: 'saveRatings', token: joined.data.token, eventId: EVENT, items: [] }
    const rows = () => (JSON.parse(ctx.storage.getItem(MOCK_KEYS.db) ?? '{}') as { ratings: { productId: string; rating: number; memo: string }[] }).ratings
    return { ...ctx, base, rows }
  }
  const item = (productId: string, rating: 1 | 2 | 3, memo = ''): SaveRatingItem => ({ productId, rating, tags: [], memo })

  it('여러 제품을 한 번에 upsert, 같은 제품은 마지막 값, 응답은 updatedAt만', async () => {
    const { api, base, rows } = await registered()
    const res = await api({ ...base, items: [item(OIL[0] ?? '', 1, '처음'), item(OIL[1] ?? '', 2), item(OIL[0] ?? '', 3, '마지막')] })
    expect(res).toEqual({ ok: true, data: { updatedAt: expect.any(String) }, ms: 0 })
    expect(rows().map((r) => [r.productId, r.rating, r.memo])).toEqual([
      [OIL[0], 3, '마지막'],
      [OIL[1], 2, ''],
    ])
    // 기존 행은 고친다
    await api({ ...base, items: [item(OIL[1] ?? '', 3), item(OIL[2] ?? '', 1)] })
    expect(rows().map((r) => [r.productId, r.rating])).toEqual([
      [OIL[0], 3],
      [OIL[1], 3],
      [OIL[2], 1],
    ])
  })

  it('하나라도 잘못되면 아무것도 쓰지 않고 invalid_input. 토큰 오류는 invalid_token', async () => {
    const { api, base, rows } = await registered()
    const bad: SaveRatingsRequest['items'][] = [
      [],
      Array.from({ length: 7 }, () => item(OIL[0] ?? '', 1)),
      [item(OIL[0] ?? '', 1), item('unknown', 1)],
      [item(OIL[0] ?? '', 1), { ...item(OIL[1] ?? '', 1), tags: ['단맛'] as SaveRatingItem['tags'] }],
      [item(OIL[0] ?? '', 1, '가'.repeat(61))],
      [null as unknown as SaveRatingItem],
    ]
    for (const items of bad) expect(await api({ ...base, items })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(await api({ ...base, items: 'x' as unknown as SaveRatingItem[] })).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(rows()).toHaveLength(0)
    expect(await api({ ...base, token: '00000000-0000-4000-8000-000000000000', items: [item(OIL[0] ?? '', 1)] })).toMatchObject({
      ok: false,
      error: 'invalid_token',
    })
  })

  it('쓰기 잠금 이후 거부', async () => {
    const { api, base, storage } = await registered()
    storage.setItem(MOCK_KEYS.writeLocked, '1')
    expect(await api({ ...base, items: [item(OIL[0] ?? '', 1)] })).toMatchObject({ ok: false, error: 'write_locked' })
  })
})

describe('목 API results', () => {
  it('오일 3종을 저장해야 오일 결과가 열리고, 집계는 buildResults와 같은 형태', async () => {
    const { api } = setup()
    const joined = await api(PERSON)
    if (!joined.ok) throw new Error('join 실패')
    const token = joined.data.token

    const before = await api({ action: 'results', token, eventId: EVENT })
    expect(before.ok && before.data.groups.oil).toEqual({ unlocked: false, products: [] })

    for (const productId of OIL) {
      await api({ action: 'saveRating', token, eventId: EVENT, productId, rating: 3, tags: ['풀향', '쓴맛'], memo: '좋아요' })
    }
    const after = await api({ action: 'results', token, eventId: EVENT })
    if (!after.ok) throw new Error('results 실패')
    expect(after.data.participants).toBe(1)
    expect(after.data.groups.balsamic.unlocked).toBe(false)
    expect(after.data.groups.oil.unlocked).toBe(true)
    expect(after.data.groups.oil.products.map((p) => p.productId)).toEqual(OIL)
    expect(after.data.groups.oil.products[0]).toEqual({
      productId: 'trofico-4drops',
      counts: { '3': 1, '2': 0, '1': 0 },
      responses: 1,
      tags: [
        { tag: '풀향', count: 1 },
        { tag: '쓴맛', count: 1 },
      ],
      memos: ['좋아요'],
    })
  })

  it('시드: 가짜 참석자 기록이 결과에 들어가고 숨김 메모는 빠진다. 같은 값으로 재현된다', async () => {
    const run = async () => {
      const { api } = setup({ seed: true })
      const joined = await api(PERSON)
      if (!joined.ok) throw new Error('join 실패')
      for (const productId of OIL) {
        await api({ action: 'saveRating', token: joined.data.token, eventId: EVENT, productId, rating: 2, tags: [], memo: '' })
      }
      const res = await api({ action: 'results', token: joined.data.token, eventId: EVENT })
      if (!res.ok) throw new Error('results 실패')
      return res.data
    }
    const data = await run()
    expect(data.participants).toBe(SEED_PARTICIPANTS + 1)
    const first = data.groups.oil.products[0]
    expect(first?.responses).toBe(SEED_PARTICIPANTS + 1)
    const again = await run()
    expect(again.groups.oil.products.map((p) => p.counts)).toEqual(data.groups.oil.products.map((p) => p.counts))
  })

  it('새 서버 인스턴스(새로고침)에서도 데이터 유지', async () => {
    const { api, storage, clock } = setup()
    const joined = await api(PERSON)
    if (!joined.ok) throw new Error('join 실패')
    const server = createMockServer({ storage, clock, seed: false })
    const res = server.handle(JSON.stringify({ action: 'results', token: joined.data.token, eventId: EVENT }))
    expect(res).toMatchObject({ ok: true, participants: 1 })
  })
})

describe('목 API 지연과 실패 주입', () => {
  it('플래그 해석', () => {
    expect(parseFailFlag('network')).toEqual({ error: 'network', rate: 1 })
    expect(parseFailFlag('timeout:0.3')).toEqual({ error: 'timeout', rate: 0.3 })
    expect(parseFailFlag('nope')).toBeNull()
    expect(parseFailFlag(null)).toBeNull()
    expect(parseDelayFlag('0', [300, 900])).toEqual([0, 0])
    expect(parseDelayFlag('100-200', [300, 900])).toEqual([100, 200])
    expect(parseDelayFlag('abc', [300, 900])).toEqual([300, 900])
  })

  it('network: 서버가 처리하지 않는다. timeout: 처리는 되고 응답만 실패', async () => {
    const { api, storage } = setup()
    storage.setItem(MOCK_KEYS.fail, 'network')
    expect(await api(PERSON)).toMatchObject({ ok: false, error: 'network' })
    storage.setItem(MOCK_KEYS.fail, 'timeout')
    expect(await api(PERSON)).toMatchObject({ ok: false, error: 'timeout' })
    storage.removeItem(MOCK_KEYS.fail)
    // timeout 때 이미 등록되었으므로 복원
    expect(await api(PERSON)).toMatchObject({ ok: true, data: { restored: true } })
  })

  it('지연: 설정한 시간이 지나야 응답', async () => {
    const storage = createMemoryStorage({ [MOCK_KEYS.delay]: '500' })
    const clock = createFakeClock()
    const api = createMockTransport({ storage, clock, seed: false, log: () => {} })
    let done = false
    void api(PERSON).then(() => (done = true))
    await clock.advance(499)
    expect(done).toBe(false)
    await clock.advance(1)
    expect(done).toBe(true)
  })
})

describe('목 API 관리자 (2026-12-04.1)', () => {
  const ADMIN: JoinRequest = { ...PERSON, name: '관리자테스트', phone: '01000009999' }

  it('관리자 번호로 입장하면 join 응답에 admin, 일반 참석자는 없음', async () => {
    const { api } = setup()
    const admin = await api(ADMIN)
    const guest = await api(PERSON)
    expect(admin.ok && admin.data.admin).toBe(true)
    expect(guest.ok && 'admin' in guest.data).toBe(false)
  })

  it('조회: 관리자 아님은 forbidden, PIN 틀림은 남은 횟수, 맞으면 참석자와 숨김 메모까지', async () => {
    const { api } = setup()
    const admin = await api(ADMIN)
    const guest = await api(PERSON)
    if (!admin.ok || !guest.ok) throw new Error('join 실패')
    await api({ action: 'saveRating', token: guest.data.token, eventId: EVENT, productId: OIL[0]!, rating: 3, tags: [], memo: '숨길 메모' })
    for (const productId of OIL.slice(1)) await api({ action: 'saveRating', token: guest.data.token, eventId: EVENT, productId, rating: 2, tags: [], memo: '' })
    const before = await api({ action: 'results', token: guest.data.token, eventId: EVENT })
    expect(JSON.stringify(before)).toContain('숨길 메모') // 오일 결과가 열려 메모가 보이는 상태에서 시작

    const denied = await api({ action: 'adminOverview', token: guest.data.token, eventId: EVENT, pin: '0000' })
    expect(denied).toMatchObject({ ok: false, error: 'forbidden' })
    const wrong = await api({ action: 'adminOverview', token: admin.data.token, eventId: EVENT, pin: '1111' })
    expect(wrong).toMatchObject({ ok: false, error: 'pin_wrong', info: { remaining: 4 } })

    const ok = await api({ action: 'adminOverview', token: admin.data.token, eventId: EVENT, pin: '0000' })
    if (!ok.ok) throw new Error('조회 실패')
    expect(ok.data.participants.map((p) => p.isAdmin)).toEqual([true, false])
    const memo = ok.data.participants[1]!
    expect(memo.ratings[0]).toMatchObject({ productId: OIL[0], memo: '숨길 메모', hidden: false })
    expect(JSON.stringify(ok.data)).not.toContain(guest.data.token)

    const hide = await api({ action: 'adminSetHidden', token: admin.data.token, eventId: EVENT, pin: '0000', ref: memo.ref, productId: OIL[0]!, hidden: true })
    expect(hide).toMatchObject({ ok: true, data: { hidden: true } })
    const results = await api({ action: 'results', token: guest.data.token, eventId: EVENT })
    expect(JSON.stringify(results)).not.toContain('숨길 메모')
  })
})
