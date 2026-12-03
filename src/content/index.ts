// 콘텐츠 로더. JSON에 타입을 입히고 회차별로 묶어 제공한다
// 회차 추가: events/<회차 코드>.json, 새 제품은 products/<제품 ID>.json을 만들고 아래 목록에 등록한다
// 회차 교체 시 apps-script/Code.gs의 CONFIG(회차 코드, 일시, 장소, 제목, 인원, 제품 ID, 쓰기 잠금 일시)도 함께 수정한다 (어긋나면 src/api/code-gs.test.ts 실패)

import event20261208Picb from './events/20261208-picb.json'
import castelliDark from './products/castelli-dark.json'
import castelliWhite from './products/castelli-white.json'
import trofico4drops from './products/trofico-4drops.json'
import valeriDark from './products/valeri-dark.json'
import vassilakisEg200 from './products/vassilakis-eg200.json'
import vassilakisMg200 from './products/vassilakis-mg200.json'
import copyJson from './copy.json'
import placesJson from './places.json'
import seoulMapJson from './seoul-map.json'
import tastingJson from './tasting.json'
import type {
  EventData,
  FlavorTag,
  PlacesContent,
  SeoulMap,
  Product,
  ProductGroup,
  ProductId,
  RatingOption,
  SiteCopy,
  TastingContent,
  TastingEvent,
} from './types.ts'

export type * from './types.ts'

/** 회차 코드 → 회차 원본 */
const EVENTS: Record<string, EventData> = {
  '20261208-picb': event20261208Picb as EventData,
}

/** 제품 ID → 제품. 여러 회차가 같은 제품을 공유한다 */
const PRODUCTS: Record<ProductId, Product> = Object.fromEntries(
  [trofico4drops, vassilakisMg200, vassilakisEg200, valeriDark, castelliWhite, castelliDark].map((p) => [
    p.id,
    p as Product,
  ]),
)

/** 회차와 무관한 공통 콘텐츠: 묶음 이름, 향미 태그, 선호 라벨, 자사몰 링크 설정 */
export const tasting = tastingJson as TastingContent

/** 회차와 무관한 화면 문구, 브랜드 자산 */
export const copy = copyJson as SiteCopy

/** 협업 레스토랑 (회차와 무관) */
export const places = (placesJson as PlacesContent).places

/** 서울 지도 (scripts/map/build-seoul-map.py 생성) */
export const seoulMap = seoulMapJson as unknown as SeoulMap

/** 등록된 회차 코드 목록 */
export function listEventIds(): string[] {
  return Object.keys(EVENTS)
}

/** 회차. 없는 회차 코드면 undefined */
export function getEvent(eventId: string): TastingEvent | undefined {
  const data = Object.hasOwn(EVENTS, eventId) ? EVENTS[eventId] : undefined
  if (!data) return undefined
  return { ...data, order: data.groups.flatMap((g) => g.productIds) }
}

/** 시작 일시가 가장 늦은 회차 코드 (루트 주소로 들어왔을 때 보낼 곳). 회차가 없으면 undefined */
export function getLatestEventId(): string | undefined {
  let latest: EventData | undefined
  for (const data of Object.values(EVENTS)) {
    if (!latest || Date.parse(data.startsAt) > Date.parse(latest.startsAt)) latest = data
  }
  return latest?.eventId
}

/** 회차 날짜를 한국 시간 기준 "12월 8일" 형태로 */
export function formatEventDay(startsAt: string): string {
  return new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' }).format(
    new Date(startsAt),
  )
}

/** 문구의 {이름} 자리를 값으로 바꾼다. 없는 이름은 그대로 둔다 */
export function fillCopy(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (Object.hasOwn(values, key) ? (values[key] ?? match) : match))
}

/** 회차의 제품을 시음 순서대로. 없는 회차 코드면 undefined */
export function getProducts(eventId: string): Product[] | undefined {
  const event = getEvent(eventId)
  if (!event) return undefined
  return event.order.map((id) => {
    const product = PRODUCTS[id]
    if (!product) throw new Error(`회차 ${eventId}의 제품 ${id}가 등록되지 않았습니다`)
    return product
  })
}

/** 회차에 속한 제품 하나. 회차나 제품이 없으면 undefined */
export function getProduct(eventId: string, productId: ProductId): Product | undefined {
  return getProducts(eventId)?.find((p) => p.id === productId)
}

/** 묶음별 향미 태그 허용 목록 */
export function getFlavorTags(group: ProductGroup): readonly FlavorTag[] {
  return tasting.flavorTags[group]
}

/** 선호 3단계 선택지 (3 매우 좋음, 2 좋음, 1 보통 순) */
export const RATING_OPTIONS: readonly RatingOption[] = tasting.ratings

/**
 * 자사몰 상품 링크 (UTM 포함)
 * 형식: https://vanaplace.com/shop_view/?idx=N&utm_source=tasting&utm_medium=qr&utm_campaign=<회차>
 */
export function buildShopUrl(idx: number, campaign: string): string {
  const { baseUrl, utmSource, utmMedium } = tasting.shop
  const query = [
    `idx=${idx}`,
    `utm_source=${encodeURIComponent(utmSource)}`,
    `utm_medium=${encodeURIComponent(utmMedium)}`,
    `utm_campaign=${encodeURIComponent(campaign)}`,
  ].join('&')
  return `${baseUrl}?${query}`
}

/**
 * 취향 카드의 다음 시음회 안내 링크 (UTM 포함, decisions.md 2026-12-02)
 * 형식: https://vanaplace.com/?utm_source=tasting&utm_medium=card&utm_campaign=<회차>
 */
export function buildNextEventUrl(event: Pick<EventData, 'nextEvent' | 'utmCampaign'>): string {
  const { url, utmMedium } = event.nextEvent
  const query = [
    `utm_source=${encodeURIComponent(tasting.shop.utmSource)}`,
    `utm_medium=${encodeURIComponent(utmMedium)}`,
    `utm_campaign=${encodeURIComponent(event.utmCampaign)}`,
  ].join('&')
  // 해시 주소(#/e/...)면 UTM은 # 앞에 둔다 (뒤에 붙이면 화면 경로의 일부가 된다)
  const hash = url.indexOf('#')
  return hash < 0 ? `${url}?${query}` : `${url.slice(0, hash)}?${query}${url.slice(hash)}`
}

/** public/ 기준 상대 경로에 배포 base를 붙인다 (예: images/bottles/x.webp → /olive-tasting/images/bottles/x.webp) */
export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
}
