import { describe, expect, it } from 'vitest'
import {
  RATING_OPTIONS,
  buildNextEventUrl,
  buildShopUrl,
  copy,
  fillCopy,
  formatEventDay,
  getEvent,
  getFlavorTags,
  getLatestEventId,
  getProduct,
  getProducts,
  listEventIds,
  tasting,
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

/** public/images/bottles/*.webp 원본 바이트 (경로 → 바이트). Vite가 data URI로 넣어 준다 */
const BOTTLE_FILES: Record<string, Uint8Array> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('/public/images/bottles/*.webp', { eager: true, query: '?inline', import: 'default' }),
  ).map(([path, dataUri]) => [path, Uint8Array.from(atob(dataUri.split(',')[1] ?? ''), (c) => c.charCodeAt(0))]),
)

/** WebP 헤더에서 가로, 세로 (VP8X 확장 형식. 알파가 있는 WebP는 이 형식) */
function readWebpSize(b: Uint8Array): { width: number; height: number } | undefined {
  const tag = String.fromCharCode(...b.slice(12, 16))
  if (tag !== 'VP8X') return undefined
  const u24 = (i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16)
  return { width: u24(24) + 1, height: u24(27) + 1 }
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
  // Code.gs EVENT_ID_PATTERN과 같다. 이 형식을 벗어난 회차 코드는 서버가 unknown_event로 거부한다
  it.each(listEventIds())('%s: 회차 코드가 서버 형식(날짜 8자리-영소문자, 숫자, 하이픈 32자 이내)을 따른다', (eventId) => {
    expect(eventId).toMatch(/^\d{8}-[a-z0-9-]{1,32}$/)
  })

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

  it.each(listEventIds())('%s: 병 이미지가 public/images/bottles에 있고 크기, 대체 텍스트 규칙을 지킨다', (eventId) => {
    for (const p of getProducts(eventId) ?? []) {
      expect(p.image.src).toBe(`images/bottles/${p.id}.webp`)
      const bytes = BOTTLE_FILES[`/public/${p.image.src}`]
      expect(bytes, `${p.image.src} 파일 없음`).toBeDefined()
      if (!bytes) continue
      // DESIGN.md 6: 장당 200KB 이하
      expect(bytes.length).toBeLessThanOrEqual(200 * 1024)
      expect(p.image.alt).toBe(`${p.nameKo} 병`)
      // 6병 같은 높이로 맞춘 원본 (표시 높이 최대 236px의 2배). JSON의 width, height가 실제 파일과 같다
      expect(p.image.height).toBe(472)
      expect(readWebpSize(bytes)).toEqual({ width: p.image.width, height: p.image.height })
    }
  })

  it.each(listEventIds())('%s: 화면 문구에 Em dash와 중간점이 없다', (eventId) => {
    // meta(출처, 확인 대기)는 화면에 노출하지 않으므로 제외
    const text = JSON.stringify({ event: getEvent(eventId), products: getProducts(eventId) }, (key, value: unknown) =>
      key === 'meta' ? undefined : value,
    )
    expect(text).not.toMatch(/[—–·・]/)
  })

  it.each(listEventIds())('%s: 제목 줄을 이으면 제목과 같다', (eventId) => {
    const event = getEvent(eventId)
    expect(event?.titleLines.join(' ')).toBe(event?.title)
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

describe('buildNextEventUrl', () => {
  it('12/8 회차: 협업 레스토랑 페이지 + 취향 카드 UTM(해시 앞), 카드 이미지 주소 글자는 브랜드 주소', () => {
    const event = getEvent(CONTRACT.eventId)
    expect(event && buildNextEventUrl(event)).toBe(
      'https://sguys99.github.io/olive-tasting/?utm_source=tasting&utm_medium=card&utm_campaign=20261208_picb#/e/20261208-picb/places',
    )
    expect(event?.nextEvent.label).toBe('함께하는 레스토랑 보기')
    expect(event?.nextEvent.cardHost).toBe('vanaplace.com')
  })

  it('해시 없는 주소는 끝에 UTM', () => {
    expect(buildNextEventUrl({ nextEvent: { url: 'https://vanaplace.com/', cardHost: 'vanaplace.com', utmMedium: 'card', label: 'x' }, utmCampaign: 'c' })).toBe(
      'https://vanaplace.com/?utm_source=tasting&utm_medium=card&utm_campaign=c',
    )
  })

  it.each(listEventIds())('%s: 안내 링크는 https 주소, utm_medium은 card, 캠페인은 회차 값', (eventId) => {
    const event = getEvent(eventId)
    expect(event?.nextEvent.url).toMatch(/^https:\/\/[^?#]+\/(#\/e\/[^?]+)?$/)
    expect(event?.nextEvent.utmMedium).toBe('card')
    expect(event?.nextEvent.label.trim()).not.toBe('')
    const url = new URL(event ? buildNextEventUrl(event) : '')
    expect(url.searchParams.get('utm_source')).toBe('tasting')
    expect(url.searchParams.get('utm_campaign')).toBe(event?.utmCampaign)
  })
})

describe('화면 문구 (copy.json)', () => {
  it('Em dash, En dash, 중간점, 느낌표가 없다 (시음 공통 문구 포함)', () => {
    expect(JSON.stringify(copy)).not.toMatch(/[—–·・!]/)
    expect(JSON.stringify(tasting)).not.toMatch(/[—–·・!]/)
  })

  it('회차 날짜는 한국 시간 기준, 문구 자리 채우기', () => {
    expect(formatEventDay('2026-12-08T19:00:00+09:00')).toBe('12월 8일')
    // 한국 시간 새벽 1시는 UTC로 전날이어도 한국 날짜를 쓴다
    expect(formatEventDay('2026-12-09T01:00:00+09:00')).toBe('12월 9일')
    expect(fillCopy(copy.entry.lineup, { oil: '3', balsamic: '3' })).toBe('오일 3종, 발사믹 3종')
    expect(fillCopy(copy.entry.formNote, { guests: '12' })).toBe('정원 12명')
    expect(fillCopy('{day}, {none}', { day: 'A' })).toBe('A, {none}')
  })

  it('루트 주소는 시작 일시가 가장 늦은 회차로 보낸다', () => {
    const latest = getLatestEventId()
    const starts = listEventIds().map((id) => Date.parse(getEvent(id)?.startsAt ?? ''))
    expect(Date.parse(getEvent(latest ?? '')?.startsAt ?? '')).toBe(Math.max(...starts))
  })
})
