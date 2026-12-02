// 제품 상세의 순수 로직 (basic-plan 4.3, DESIGN.md 5.13)
// 이전/다음 병, 어울리는 음식 고르기, 자사몰 링크, 상세에서 돌아갈 화면과 병

import { buildShopUrl, type EventProductPairing, type Product, type ProductId, type ShopLink } from '../content/index.ts'

export interface DetailNeighbors {
  /** 시음 순서 안의 위치 (0부터) */
  index: number
  /** 처음 병이면 undefined */
  prev: ProductId | undefined
  /** 마지막 병이면 undefined */
  next: ProductId | undefined
}

/** 회차 시음 순서(event.order) 기준 이전, 다음 병. 순서에 없는 제품이면 null */
export function getDetailNeighbors(order: readonly ProductId[], productId: ProductId): DetailNeighbors | null {
  const index = order.indexOf(productId)
  if (index < 0) return null
  return { index, prev: order[index - 1], next: order[index + 1] }
}

export interface DetailPairing {
  /**
   * 어울리는 음식 본문. 회차 코스 페어링(운영팀 제공) → 소개서 일반 추천(product.suggestedPairing) 순서
   * 둘 다 없으면 null (화면은 copy.detail.noPairing)
   */
  text: string | null
  source: 'course' | 'suggested' | null
  /** 집에서 해볼 요리 (P1, 회차 JSON). 없으면 null이고 섹션을 그리지 않는다 */
  recipe: string | null
}

function clean(value: string | null | undefined): string | null {
  const v = value?.trim()
  return v ? v : null
}

/**
 * 어울리는 음식 (DESIGN.md 5.13). 회차 pairing이 null이거나 그 제품 항목이 비어 있으면 소개서 추천으로 채운다
 * 확정 시안(b.html)도 소개서 추천을 쓰고, 추천이 없는 트로피코만 noPairing 문구를 보였다
 */
export function pickPairing(
  eventPairing: Record<ProductId, EventProductPairing> | null,
  product: Pick<Product, 'id' | 'suggestedPairing'>,
): DetailPairing {
  const entry = eventPairing && Object.hasOwn(eventPairing, product.id) ? eventPairing[product.id] : undefined
  const course = clean(entry?.course)
  const recipe = clean(entry?.recipe)
  if (course) return { text: course, source: 'course', recipe }
  const suggested = clean(product.suggestedPairing)
  if (suggested) return { text: suggested, source: 'suggested', recipe }
  return { text: null, source: null, recipe }
}

export interface ShopLinkUrl extends ShopLink {
  url: string
}

/** 자사몰 구매 링크 (UTM 포함). primary는 구매 버튼, extra는 보조 링크(예: 트로피코 100ml) */
export function getShopLinks(
  shop: Product['shop'],
  campaign: string,
): { primary: ShopLinkUrl; extra: ShopLinkUrl[] } {
  const withUrl = ({ idx, label }: ShopLink): ShopLinkUrl => ({ idx, label, url: buildShopUrl(idx, campaign) })
  return { primary: withUrl(shop), extra: shop.extra.map(withUrl) }
}

/**
 * 상세로 들어올 때 넘기는 이동 상태 (어디서 왔는지)
 * - tasting: 시음 순서의 "제품 보기"
 * - records: 내 기록의 "제품 보기"
 * 이전/다음(replace)도 이어 붙여, 상세 기록 바로 뒤가 어느 화면인지 알 수 있게 한다
 */
export type DetailOrigin = 'tasting' | 'records'

export interface DetailEntryState {
  detailFrom: DetailOrigin
}

export const DETAIL_FROM_TASTING: DetailEntryState = { detailFrom: 'tasting' }
export const DETAIL_FROM_RECORDS: DetailEntryState = { detailFrom: 'records' }

/** 이동 상태의 출처. 주소로 바로 들어왔으면(새로고침한 새 탭, 공유 링크 등) null */
export function getDetailOrigin(state: unknown): DetailOrigin | null {
  if (typeof state !== 'object' || state === null) return null
  const from = (state as Partial<DetailEntryState>).detailFrom
  return from === 'tasting' || from === 'records' ? from : null
}

export function isFromTasting(state: unknown): boolean {
  return getDetailOrigin(state) === 'tasting'
}

export type DetailMove = { kind: 'back' } | { kind: 'navigate'; to: string; replace: true }

/**
 * 상세를 닫을 때의 이동
 * - 시음 순서나 내 기록에서 왔으면 back: 기록 바로 뒤가 그 화면이라 뒤로 가기와 같은 결과가 되고, 기록이 쌓이지 않는다
 * - 주소로 바로 들어왔으면 그 병의 시음 순서(to)로 replace
 */
export function closeDetailAction(state: unknown, to: string): DetailMove {
  return getDetailOrigin(state) ? { kind: 'back' } : { kind: 'navigate', to, replace: true }
}

/**
 * 상세의 "기록 고치기", "이 병 기록하기": 시음 순서의 그 병(to)으로
 * - 시음 순서에서 왔으면 back (닫기와 같음)
 * - 내 기록에서 왔거나 주소로 바로 왔으면 상세를 시음 순서로 replace. 내 기록에서 왔으면 시음 순서에서 뒤로 가기가 내 기록으로 간다
 */
export function recordLinkAction(state: unknown, to: string): DetailMove {
  return isFromTasting(state) ? { kind: 'back' } : { kind: 'navigate', to, replace: true }
}

/*
 * 돌아갈 병 표시 (회차별 1개, 메모리)
 * 상세에서 이전/다음으로 병을 바꾼 뒤 닫기나 기기 뒤로 가기로 돌아가면, 기록 뒤의 시음 순서 주소는 처음 병(?p=)이다
 * 상세가 지금 병을 여기에 남기고, 시음 순서가 처음 열 때 ?p보다 먼저 읽은 뒤 지운다
 */
const detailReturn = new Map<string, ProductId>()

export function rememberDetailReturn(eventId: string, productId: ProductId): void {
  detailReturn.set(eventId, productId)
}

export function peekDetailReturn(eventId: string): ProductId | undefined {
  return detailReturn.get(eventId)
}

export function clearDetailReturn(eventId: string): void {
  detailReturn.delete(eventId)
}

/*
 * 내 기록으로 돌아갈 병 (회차별 1개, 메모리)
 * 내 기록에서 상세로 갔다가 닫거나 뒤로 가면 내 기록이 다시 그려지며 맨 위로 간다(PageFrame)
 * 상세가 지금 병을 남기고, 내 기록이 처음 그릴 때 꺼내 그 병의 기록으로 스크롤한다 (꺼내면 지운다)
 */
const recordsReturn = new Map<string, ProductId>()

export function rememberRecordsReturn(eventId: string, productId: ProductId): void {
  recordsReturn.set(eventId, productId)
}

export function takeRecordsReturn(eventId: string): ProductId | undefined {
  const id = recordsReturn.get(eventId)
  recordsReturn.delete(eventId)
  return id
}
