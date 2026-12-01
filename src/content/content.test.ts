import { describe, expect, it } from 'vitest'
import {
  RATING_OPTIONS,
  buildShopUrl,
  getEvent,
  getFlavorTags,
  getProduct,
  getProducts,
  listEventIds,
} from './index.ts'

// API 계약과 apps-script/Code.gs CONFIG가 복제하는 값. 바꾸면 세 곳을 함께 수정한다
const CONTRACT = {
  eventId: '20261208-picb',
  products: [
    { id: 'trofico-4drops', group: 'oil', symbol: '①' },
    { id: 'vassilakis-mg200', group: 'oil', symbol: '②' },
    { id: 'vassilakis-eg200', group: 'oil', symbol: '③' },
    { id: 'valeri-dark', group: 'balsamic', symbol: 'A' },
    { id: 'castelli-white', group: 'balsamic', symbol: 'B' },
    { id: 'castelli-dark', group: 'balsamic', symbol: 'C' },
  ],
  flavorTags: {
    oil: ['풀향', '과일향', '고소함', '쓴맛', '매운맛', '부드러움'],
    balsamic: ['단맛', '산미', '과일향', '숙성향', '진한 점도', '산뜻함'],
  },
  writeLockAt: '2026-12-15T23:59:59+09:00',
}

describe('12/8 PICB 회차', () => {
  it('제품 6종의 ID, 묶음, 기호, 순서가 계약과 일치한다', () => {
    const products = getProducts(CONTRACT.eventId)
    expect(products?.map((p) => ({ id: p.id, group: p.group, symbol: p.symbol }))).toEqual(CONTRACT.products)
  })

  it('쓰기 잠금, 결과 잠금, UTM 캠페인이 계약과 일치한다', () => {
    const event = getEvent(CONTRACT.eventId)
    expect(event?.writeLockAt).toBe(CONTRACT.writeLockAt)
    expect(event?.resultUnlock).toBe('group')
    expect(event?.utmCampaign).toBe('20261208_picb')
  })

  it('향미 태그와 선호 라벨이 계약과 일치한다', () => {
    expect(getFlavorTags('oil')).toEqual(CONTRACT.flavorTags.oil)
    expect(getFlavorTags('balsamic')).toEqual(CONTRACT.flavorTags.balsamic)
    expect(RATING_OPTIONS).toEqual([
      { value: 3, label: '매우 좋음' },
      { value: 2, label: '좋음' },
      { value: 1, label: '보통' },
    ])
  })
})

describe('모든 회차', () => {
  it.each(listEventIds())('%s: 파일 키와 eventId가 같고 순서의 제품이 모두 등록되어 있다', (eventId) => {
    const event = getEvent(eventId)
    expect(event?.eventId).toBe(eventId)
    const products = getProducts(eventId) ?? []
    expect(products.map((p) => p.id)).toEqual(event?.order)
    expect(new Set(event?.order).size).toBe(event?.order.length)
    // 묶음 구성과 제품의 group이 어긋나지 않는다
    for (const g of event?.groups ?? []) {
      for (const id of g.productIds) expect(getProduct(eventId, id)?.group).toBe(g.group)
    }
  })

  it.each(listEventIds())('%s: 화면 문구에 Em dash와 중간점이 없다', (eventId) => {
    // meta(출처, 확인 대기)는 화면에 노출하지 않으므로 제외
    const text = JSON.stringify({ event: getEvent(eventId), products: getProducts(eventId) }, (key, value: unknown) =>
      key === 'meta' ? undefined : value,
    )
    expect(text).not.toMatch(/[—·・]/)
  })

  it('없는 회차는 undefined', () => {
    expect(getEvent('19990101-none')).toBeUndefined()
    expect(getProducts('19990101-none')).toBeUndefined()
    expect(getEvent('toString')).toBeUndefined()
  })
})

describe('buildShopUrl', () => {
  it('규칙의 링크 형식을 만든다', () => {
    expect(buildShopUrl(33, '20261208_picb')).toBe(
      'https://vanaplace.com/shop_view/?idx=33&utm_source=tasting&utm_medium=qr&utm_campaign=20261208_picb',
    )
  })

  it('제품의 기본, 보조 링크 idx가 basic-plan 8.1과 일치한다', () => {
    const idx = Object.fromEntries(
      (getProducts(CONTRACT.eventId) ?? []).map((p) => [p.id, [p.shop.idx, ...p.shop.extra.map((e) => e.idx)]]),
    )
    expect(idx).toEqual({
      'trofico-4drops': [1, 2],
      'vassilakis-mg200': [4],
      'vassilakis-eg200': [3],
      'valeri-dark': [33],
      'castelli-white': [27],
      'castelli-dark': [26],
    })
  })
})
