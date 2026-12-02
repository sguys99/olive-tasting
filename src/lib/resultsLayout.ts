// 결과 블록의 배치와 공개 진행 (DESIGN.md 5.15, 7.4). DOM 없이 계산만 한다
// - placeLegend: 선호 막대 칸 아래 이름표 위치
// - completeReveal: 공개 연출을 마친 병을 지우고, 묶음의 마지막 병이면 그 묶음을 돌려준다

import type { ProductGroup, ProductId } from '../content/index.ts'

/** 이름표 사이 최소 간격 (px). 4px 척도 spacing 3 */
export const LEGEND_GAP = 12

/**
 * 이름표 위치 (왼쪽 끝 x, px)
 * - 각 이름표를 자기 칸 시작점(앞 칸 인원 합 / 기록 인원 x 줄 폭)에 둔다
 * - 겹치면 오른쪽으로 민다(앞 이름표 끝 + gap)
 * - 마지막 이름표가 줄 밖으로 나가면 오른쪽 끝에 붙이고 가운데 이름표를 그만큼 당긴다
 * - 그래도 겹치면 null: 위치 계산을 버리고 왼쪽부터 차례로 놓는다 (flex)
 * counts와 widths는 막대 순서(매우 좋음, 좋음, 보통)
 */
export function placeLegend(
  counts: readonly number[],
  widths: readonly number[],
  lineWidth: number,
  gap = LEGEND_GAP,
): number[] | null {
  const total = counts.reduce((a, b) => a + b, 0)
  if (total <= 0 || lineWidth <= 0 || counts.length !== widths.length || counts.length === 0) return null
  const starts: number[] = []
  let acc = 0
  for (const c of counts) {
    starts.push((acc / total) * lineWidth)
    acc += c
  }
  const x: number[] = [0]
  for (let i = 1; i < counts.length; i++) {
    x.push(Math.max(starts[i] ?? 0, (x[i - 1] ?? 0) + (widths[i - 1] ?? 0) + gap))
  }
  const last = counts.length - 1
  if ((x[last] ?? 0) + (widths[last] ?? 0) > lineWidth) {
    x[last] = lineWidth - (widths[last] ?? 0)
    for (let i = last - 1; i >= 1; i--) {
      x[i] = Math.min(x[i] ?? 0, (x[i + 1] ?? 0) - gap - (widths[i] ?? 0))
    }
  }
  for (let i = 1; i < x.length; i++) {
    if ((x[i] ?? 0) < (x[i - 1] ?? 0) + (widths[i - 1] ?? 0) + gap - 0.5) return null
  }
  return x
}

/** 공개 연출을 기다리는 병 (묶음별) */
export type RevealPending = Partial<Record<ProductGroup, readonly ProductId[]>>

/**
 * 한 병의 공개 연출이 끝났을 때. 그 병을 지우고, 묶음에 남은 병이 없으면 done에 그 묶음
 * 기다리는 병이 아니면 그대로 (done null)
 */
export function completeReveal(
  pending: RevealPending,
  productId: ProductId,
): { pending: RevealPending; done: ProductGroup | null } {
  for (const [group, ids] of Object.entries(pending) as [ProductGroup, readonly ProductId[]][]) {
    if (!ids.includes(productId)) continue
    const rest = ids.filter((id) => id !== productId)
    const next: RevealPending = { ...pending }
    if (rest.length > 0) {
      next[group] = rest
      return { pending: next, done: null }
    }
    delete next[group]
    return { pending: next, done: group }
  }
  return { pending, done: null }
}
