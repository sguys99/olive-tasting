// 집에서도 즐기고 싶은 한 병 (P2, decisions.md 2026-12-02 E 제안, 선택 4)
// 6종을 모두 기록한 뒤 6병 중 한 병을 고른다. 다시 고르면 바뀌고, 고른 병은 내 기록 위쪽, 구매 링크, 취향 카드 주인공이 된다
// 판단만 한다. 화면 문구는 호출하는 쪽이 넘긴다

import type { ProductId } from '../content/index.ts'
import type { TastingRecords } from './record.ts'

/** 회차 시음 순서의 모든 병에 선호가 있는지 (체크 완료 = 선호 선택) */
export function isAllRated(order: readonly ProductId[], records: TastingRecords): boolean {
  return order.length > 0 && order.every((id) => records[id]?.rating !== undefined)
}

/** 선호가 아직 없는 병 수 */
export function countUnrated(order: readonly ProductId[], records: TastingRecords): number {
  return order.filter((id) => records[id]?.rating === undefined).length
}

/** 고를 수 있는 값인지 (이 회차의 제품 ID) */
export function isHomePickCandidate(order: readonly ProductId[], value: unknown): value is ProductId {
  return typeof value === 'string' && order.includes(value)
}

/** 저장된 값 → 이 회차 제품 ID 또는 null (없거나 회차 밖의 값) */
export function resolveHomePick(order: readonly ProductId[], value: unknown): ProductId | null {
  return isHomePickCandidate(order, value) ? value : null
}

/** 판단에 필요한 세션 모양 (src/api Session의 일부) */
export interface HomePickSessionLike {
  registration: 'pending' | 'registered' | 'failed'
  records: TastingRecords
  /** 고른 병 (화면에 보이는 값) */
  homePick?: string
  /** 서버가 한 병 변경을 거부한 사유 */
  homePickError?: string
}

export type HomePickState =
  /** 등록 실패: 고르기를 두지 않는다 (다시 입장 안내가 먼저) */
  | { kind: 'hidden' }
  /** 쓰기 잠금(기기 시계 또는 서버 거부): 고른 병만 보여 주고 바꿀 수 없다 */
  | { kind: 'locked'; pick: ProductId | null }
  /**
   * 6종 기록 전: 고를 수 없다. remaining은 선호가 없는 병 수
   * 전에 고른 병이 있으면(다른 기기 복원 등으로 기록이 6종 미만이 된 드문 경우) 값은 지우지 않고 pick으로 돌려준다.
   * 화면은 잠긴 모양으로 보여 주고, 6종을 다시 채우면 그대로 열린다
   */
  | { kind: 'waiting'; remaining: number; pick: ProductId | null }
  /** 고를 수 있다 (등록 중이면 큐가 등록 뒤에 보낸다). rejected: 직전 변경이 서버에서 거부돼 되돌아감 */
  | { kind: 'open'; pick: ProductId | null; rejected: boolean }

/** 한 병 고르기 상태. 순서: 등록 실패 > 쓰기 잠금 > 6종 기록 전 > 고를 수 있음 */
export function getHomePickState(
  order: readonly ProductId[],
  session: HomePickSessionLike,
  writeLocked: boolean,
): HomePickState {
  if (session.registration === 'failed') return { kind: 'hidden' }
  const pick = resolveHomePick(order, session.homePick)
  if (writeLocked || session.homePickError === 'write_locked') return { kind: 'locked', pick }
  const remaining = countUnrated(order, session.records)
  if (remaining > 0) return { kind: 'waiting', remaining, pick }
  return { kind: 'open', pick, rejected: session.homePickError !== undefined }
}

/**
 * 취향 카드 주인공과 구매 링크로 쓸 병: 6종을 모두 기록했고 고른 병이 있을 때만 그 병, 아니면 null
 * (6종 미만으로 잠긴 상태의 고른 값은 카드에 쓰지 않는다)
 */
export function getActiveHomePick(order: readonly ProductId[], session: Pick<HomePickSessionLike, 'records' | 'homePick'>): ProductId | null {
  if (!isAllRated(order, session.records)) return null
  return resolveHomePick(order, session.homePick)
}
