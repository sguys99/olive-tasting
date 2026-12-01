// 참석자 기록 상태와 체크 완료, 진행률
// 체크 완료 = 선호(rating) 선택. 진행률과 결과 잠금은 이 기준 하나로 계산한다

import type { FlavorTag, ProductGroup, ProductId, Rating, TastingEvent } from '../content/index.ts'

/** 제품 하나에 대한 내 기록. localStorage 세션과 목 API가 같은 형태를 쓴다 */
export interface TastingRecord {
  productId: ProductId
  /** 선호를 고르기 전이면 없음 */
  rating?: Rating
  tags: FlavorTag[]
  memo: string
  /** 서버 저장 시각 (ISO 8601). 아직 저장되지 않았으면 없음 */
  updatedAt?: string
}

/** 제품 ID → 내 기록 */
export type TastingRecords = Partial<Record<ProductId, TastingRecord>>

/** 체크 완료 판정에 필요한 최소 형태. 서버 응답(rating: null 가능)도 받는다 */
export interface RatedLike {
  productId: ProductId
  rating?: Rating | null
}

/** 기록 묶음. 제품 ID 맵이나 배열 모두 받는다 */
export type RecordsInput = Partial<Record<ProductId, RatedLike>> | readonly RatedLike[]

/** results 응답 groups 키 순서 (Code.gs CONFIG.GROUPS와 같음) */
export const PRODUCT_GROUPS: readonly ProductGroup[] = ['oil', 'balsamic']

export function createEmptyRecord(productId: ProductId): TastingRecord {
  return { productId, tags: [], memo: '' }
}

/** 체크 완료 = 선호가 있음 */
export function isChecked(record: RatedLike | undefined): boolean {
  const r = record?.rating
  return r === 1 || r === 2 || r === 3
}

/** 체크 완료한 제품 ID 집합 */
export function getCheckedIds(records: RecordsInput): Set<ProductId> {
  const list: readonly (RatedLike | undefined)[] = Array.isArray(records)
    ? (records as readonly RatedLike[])
    : Object.values(records as Partial<Record<ProductId, RatedLike>>)
  const ids = new Set<ProductId>()
  for (const r of list) {
    if (r && isChecked(r)) ids.add(r.productId)
  }
  return ids
}

/** 제품이 속한 묶음. 회차에 없는 제품이면 undefined */
export function getProductGroup(event: Pick<TastingEvent, 'groups'>, productId: ProductId): ProductGroup | undefined {
  return event.groups.find((g) => g.productIds.includes(productId))?.group
}

/** 묶음의 제품 ID (시음 순서). 회차에 없는 묶음이면 빈 배열 */
export function getGroupProductIds(event: Pick<TastingEvent, 'groups'>, group: ProductGroup): ProductId[] {
  return event.groups.filter((g) => g.group === group).flatMap((g) => g.productIds)
}

export interface ProgressCount {
  done: number
  total: number
}

export interface Progress extends ProgressCount {
  groups: Record<ProductGroup, ProgressCount>
}

/** 전체 진행률(n/6)과 묶음별 완료 수 */
export function getProgress(event: TastingEvent, records: RecordsInput): Progress {
  const checked = getCheckedIds(records)
  const count = (ids: readonly ProductId[]): ProgressCount => ({
    done: ids.filter((id) => checked.has(id)).length,
    total: ids.length,
  })
  const groups = Object.fromEntries(
    PRODUCT_GROUPS.map((g) => [g, count(getGroupProductIds(event, g))]),
  ) as Record<ProductGroup, ProgressCount>
  return { ...count(event.order), groups }
}
