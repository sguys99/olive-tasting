import { describe, expect, it } from 'vitest'
import { getEvent } from '../content/index.ts'
import type { Rating, TastingEvent } from '../content/index.ts'
import { aggregateProducts, buildResults, listResultProducts, pickFavorite, type ProductResult, type ResultRow } from './results.ts'

const event = getEvent('20261208-picb') as TastingEvent
const OIL = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200']
const BALSAMIC = ['valeri-dark', 'castelli-white', 'castelli-dark']

// 가짜 참석자 ID
const P1 = '00000000-0000-4000-8000-000000000001'
const P2 = '00000000-0000-4000-8000-000000000002'
const P3 = '00000000-0000-4000-8000-000000000003'

function row(participantId: string, productId: string, rating: Rating, extra: Partial<ResultRow> = {}): ResultRow {
  return {
    participantId,
    productId,
    rating,
    tags: [],
    memo: '',
    hidden: false,
    updatedAt: '2026-12-08T19:30:00+09:00',
    ...extra,
  }
}

const UPDATED_AT = '2026-12-08T20:00:00.000Z'

describe('집계', () => {
  it('선호 수와 응답 수', () => {
    const rows = [row(P1, 'trofico-4drops', 3), row(P2, 'trofico-4drops', 3), row(P3, 'trofico-4drops', 1)]
    const p = aggregateProducts(event, rows).get('trofico-4drops')
    expect(p?.counts).toEqual({ '3': 2, '2': 0, '1': 1 })
    expect(p?.responses).toBe(3)
  })

  it('응답 없는 제품은 0으로 채움', () => {
    const p = aggregateProducts(event, []).get('castelli-dark')
    expect(p).toEqual({ productId: 'castelli-dark', counts: { '3': 0, '2': 0, '1': 0 }, responses: 0, tags: [], memos: [] })
  })

  it('태그는 count 내림차순, 동률이면 허용 목록 순서, 0개는 제외', () => {
    const rows = [
      row(P1, 'trofico-4drops', 3, { tags: ['매운맛', '쓴맛'] }),
      row(P2, 'trofico-4drops', 2, { tags: ['쓴맛', '풀향'] }),
      row(P3, 'trofico-4drops', 1, { tags: ['부드러움', '매운맛', '쓴맛'] }),
    ]
    // 쓴맛 3, 매운맛 2, 풀향 1, 부드러움 1 (풀향이 허용 목록에서 앞)
    expect(aggregateProducts(event, rows).get('trofico-4drops')?.tags).toEqual([
      { tag: '쓴맛', count: 3 },
      { tag: '매운맛', count: 2 },
      { tag: '풀향', count: 1 },
      { tag: '부드러움', count: 1 },
    ])
  })

  it('묶음 허용 목록에 없는 태그는 집계하지 않음', () => {
    const rows = [row(P1, 'valeri-dark', 3, { tags: ['풀향', '단맛'] })]
    expect(aggregateProducts(event, rows).get('valeri-dark')?.tags).toEqual([{ tag: '단맛', count: 1 }])
  })

  it('메모: 최신순, 숨김과 빈 메모 제외, 앞뒤 공백 제거', () => {
    const rows = [
      row(P1, 'castelli-white', 3, { memo: '첫 메모', updatedAt: '2026-12-08T19:10:00+09:00' }),
      row(P2, 'castelli-white', 2, { memo: '  나중 메모 ', updatedAt: '2026-12-08T19:40:00+09:00' }),
      row(P3, 'castelli-white', 1, { memo: '숨긴 메모', hidden: true, updatedAt: '2026-12-08T19:50:00+09:00' }),
      row('00000000-0000-4000-8000-000000000004', 'castelli-white', 1, { memo: '   ' }),
    ]
    const p = aggregateProducts(event, rows).get('castelli-white')
    expect(p?.memos).toEqual(['나중 메모', '첫 메모'])
    // 숨김과 빈 메모 행도 선호 집계에는 포함
    expect(p?.responses).toBe(4)
  })

  it('메모 시각이 같으면 입력 순서 유지', () => {
    const rows = [row(P1, 'castelli-dark', 3, { memo: '가' }), row(P2, 'castelli-dark', 3, { memo: '나' })]
    expect(aggregateProducts(event, rows).get('castelli-dark')?.memos).toEqual(['가', '나'])
  })

  it('회차에 없는 제품 행은 무시', () => {
    const map = aggregateProducts(event, [row(P1, 'unknown', 3)])
    expect(map.has('unknown')).toBe(false)
    expect(map.size).toBe(6)
  })
})

describe('results 응답', () => {
  const others = [...OIL, ...BALSAMIC].map((id) => row(P2, id, 3, { memo: '좋아요' }))

  it('잠긴 묶음은 products 빈 배열', () => {
    const res = buildResults(event, [...others, row(P1, OIL[0] as string, 2)], {
      viewerId: P1,
      participants: 2,
      updatedAt: UPDATED_AT,
    })
    expect(res).toEqual({
      ok: true,
      participants: 2,
      updatedAt: UPDATED_AT,
      groups: { oil: { unlocked: false, products: [] }, balsamic: { unlocked: false, products: [] } },
    })
  })

  it('group: 본인이 오일 3종을 저장하면 오일만 시음 순서대로 열림', () => {
    const mine = OIL.map((id) => row(P1, id, 1))
    const res = buildResults(event, [...others, ...mine], { viewerId: P1, participants: 2, updatedAt: UPDATED_AT })
    expect(res.groups.oil.unlocked).toBe(true)
    expect(res.groups.oil.products.map((p) => p.productId)).toEqual(OIL)
    expect(res.groups.oil.products[0]?.counts).toEqual({ '3': 1, '2': 0, '1': 1 })
    expect(res.groups.balsamic).toEqual({ unlocked: false, products: [] })
  })

  it('다른 참석자의 기록으로는 열리지 않음', () => {
    const res = buildResults(event, others, { viewerId: P1, participants: 2, updatedAt: UPDATED_AT })
    expect(res.groups.oil.unlocked).toBe(false)
  })

  it('all: 6종을 모두 저장해야 열림', () => {
    const allMode: TastingEvent = { ...event, resultUnlock: 'all' }
    const five = [...OIL, ...BALSAMIC.slice(0, 2)].map((id) => row(P1, id, 2))
    const locked = buildResults(allMode, [...others, ...five], { viewerId: P1, participants: 2 })
    expect(locked.groups.oil.unlocked).toBe(false)
    const six = [...five, row(P1, BALSAMIC[2] as string, 2)]
    const open = buildResults(allMode, [...others, ...six], { viewerId: P1, participants: 2 })
    expect(open.groups.oil.unlocked && open.groups.balsamic.unlocked).toBe(true)
    expect(listResultProducts(open.groups).map((p) => p.productId)).toEqual([...OIL, ...BALSAMIC])
  })
})

describe('오늘의 최애', () => {
  const result = (productId: string, three: number): ProductResult => ({
    productId,
    counts: { '3': three, '2': 0, '1': 0 },
    responses: three,
    tags: [],
    memos: [],
  })

  it('매우 좋음 수가 가장 많은 제품', () => {
    expect(pickFavorite(event, [result('trofico-4drops', 1), result('castelli-white', 4), result('valeri-dark', 2)])).toBe(
      'castelli-white',
    )
  })

  it('동률이면 시음 순서가 앞선 제품 (입력 순서와 무관)', () => {
    expect(pickFavorite(event, [result('castelli-dark', 3), result('vassilakis-eg200', 3), result('valeri-dark', 3)])).toBe(
      'vassilakis-eg200',
    )
  })

  it('매우 좋음이 없거나 결과가 비면 null', () => {
    expect(pickFavorite(event, [result('trofico-4drops', 0)])).toBeNull()
    expect(pickFavorite(event, [])).toBeNull()
  })
})
