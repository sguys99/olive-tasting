// 결과 집계. apps-script/Code.gs buildSnapshot_, handleResults_와 같은 응답을 만든다
// 목 API는 이 함수로 서버와 같은 results 응답을 만들고, 화면은 응답 타입과 최애 계산을 쓴다

import { getFlavorTags } from '../content/index.ts'
import type { FlavorTag, ProductGroup, ProductId, Rating, TastingEvent } from '../content/index.ts'
import { getUnlockedGroups } from './lock.ts'
import { PRODUCT_GROUPS, getGroupProductIds } from './record.ts'

export type RatingKey = '3' | '2' | '1'
export type RatingCounts = Record<RatingKey, number>

export interface TagCount {
  tag: FlavorTag
  count: number
}

export interface ProductResult {
  productId: ProductId
  counts: RatingCounts
  /** 선호를 남긴 인원 */
  responses: number
  /** count 내림차순, 동률이면 허용 목록 순서. 0개인 태그는 없음 */
  tags: TagCount[]
  /** 숨김 아님, 비어 있지 않은 메모만 최신순. 작성자 정보 없음 */
  memos: string[]
}

export interface GroupResult {
  unlocked: boolean
  /** 잠긴 묶음은 빈 배열 */
  products: ProductResult[]
}

export interface ResultsData {
  /** 입장 인원 */
  participants: number
  /** 집계 시각 (ISO 8601) */
  updatedAt: string
  groups: Record<ProductGroup, GroupResult>
}

/** results 성공 응답 */
export interface ResultsResponse extends ResultsData {
  ok: true
}

/** 집계 입력: ratings 시트 한 행 (참석자 x 제품당 1행) */
export interface ResultRow {
  participantId: string
  productId: ProductId
  rating: Rating
  tags: readonly string[]
  memo: string
  /** 운영자가 숨긴 메모. 선호와 태그 집계에는 포함하고 메모 목록에서만 뺀다 */
  hidden: boolean
  /** ISO 8601. 메모 최신순 정렬 기준 */
  updatedAt: string
}

function toTime(iso: string): number {
  const t = Date.parse(iso)
  return Number.isNaN(t) ? 0 : t
}

/** 회차 제품별 집계 (잠금과 무관한 전체 값) */
export function aggregateProducts(
  event: Pick<TastingEvent, 'groups'>,
  rows: readonly ResultRow[],
): Map<ProductId, ProductResult> {
  const result = new Map<ProductId, ProductResult>()

  for (const group of PRODUCT_GROUPS) {
    const allowed = getFlavorTags(group)
    for (const productId of getGroupProductIds(event, group)) {
      const own = rows.filter((r) => r.productId === productId && (r.rating === 1 || r.rating === 2 || r.rating === 3))
      const counts: RatingCounts = { '3': 0, '2': 0, '1': 0 }
      const tagCounts = new Map<string, number>()
      const memos: { text: string; time: number }[] = []

      for (const r of own) {
        counts[String(r.rating) as RatingKey]++
        for (const raw of r.tags) {
          const tag = raw.trim()
          if (allowed.includes(tag as FlavorTag)) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
        }
        const memo = r.memo.trim()
        if (memo && !r.hidden) memos.push({ text: memo, time: toTime(r.updatedAt) })
      }

      const tags = allowed
        .map((tag, order) => ({ tag, count: tagCounts.get(tag) ?? 0, order }))
        .filter((t) => t.count > 0)
        .sort((a, b) => b.count - a.count || a.order - b.order)
        .map(({ tag, count }) => ({ tag, count }))

      result.set(productId, {
        productId,
        counts,
        responses: own.length,
        tags,
        // 같은 시각이면 입력 순서 유지 (안정 정렬)
        memos: memos.sort((a, b) => b.time - a.time).map((m) => m.text),
      })
    }
  }
  return result
}

export interface BuildResultsOptions {
  /** 결과를 요청한 참석자. 이 참석자의 행으로 잠금을 판정한다 */
  viewerId: string
  /** 입장 인원 */
  participants: number
  /** 집계 시각. 기본값은 현재 시각 */
  updatedAt?: string
}

/** results 응답 생성. 잠금 판정은 서버처럼 저장된 행(viewer의 rating) 기준 */
export function buildResults(
  event: Pick<TastingEvent, 'groups' | 'order' | 'resultUnlock'>,
  rows: readonly ResultRow[],
  options: BuildResultsOptions,
): ResultsResponse {
  const aggregates = aggregateProducts(event, rows)
  const unlocked = getUnlockedGroups(
    event,
    rows.filter((r) => r.participantId === options.viewerId),
  )
  const groups = Object.fromEntries(
    PRODUCT_GROUPS.map((group) => [
      group,
      {
        unlocked: unlocked[group],
        products: unlocked[group]
          ? getGroupProductIds(event, group).flatMap((id) => {
              const p = aggregates.get(id)
              return p ? [p] : []
            })
          : [],
      },
    ]),
  ) as Record<ProductGroup, GroupResult>

  return {
    ok: true,
    participants: options.participants,
    updatedAt: options.updatedAt ?? new Date().toISOString(),
    groups,
  }
}

/** 응답에서 열린 묶음의 제품 결과를 묶음 순서대로 */
export function listResultProducts(groups: Record<ProductGroup, GroupResult>): ProductResult[] {
  return PRODUCT_GROUPS.flatMap((g) => groups[g].products)
}

/**
 * 오늘의 최애: 매우 좋음(3) 수가 가장 많은 제품. 동률이면 시음 순서가 앞선 제품
 * 매우 좋음이 하나도 없으면 null
 */
export function pickFavorite(
  event: Pick<TastingEvent, 'order'>,
  products: readonly ProductResult[],
): ProductId | null {
  let best: ProductId | null = null
  let bestCount = 0
  for (const id of event.order) {
    const count = products.find((p) => p.productId === id)?.counts['3'] ?? 0
    if (count > bestCount) {
      best = id
      bestCount = count
    }
  }
  return best
}
