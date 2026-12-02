// 시음 순서 화면의 흐름 판단 (basic-plan 4.2, DESIGN.md 5.5, 5.6, 7.4)
// 처음 열 병, 병을 기록한 뒤의 알림, 첫 선호 뒤 자동 스크롤 거리를 정한다. 화면은 src/pages/Tasting.tsx

import type { ProductGroup, ProductId, TastingEvent } from '../content/index.ts'
import { getGroupProductIds, getProductGroup, type ProgressCount } from './record.ts'

/**
 * 처음 열 병의 순서 번호
 * - 주소에 있는 병(?p=)이 회차 제품이면 그 병 (새로고침, 상세에서 돌아옴)
 * - 아니면 아직 선호를 고르지 않은 첫 병, 모두 기록했으면 첫 병
 */
export function pickStartIndex(order: readonly ProductId[], checked: ReadonlySet<ProductId>, requested?: string | null): number {
  if (requested) {
    const i = order.indexOf(requested)
    if (i >= 0) return i
  }
  const next = order.findIndex((id) => !checked.has(id))
  return next >= 0 ? next : 0
}

export type CompletionNotice =
  /** 묶음 결과가 새로 열림 ("오일 결과가 열렸습니다") */
  | { kind: 'unlocked'; group: ProductGroup }
  /** 모든 병을 기록함 ("6병을 모두 기록했습니다") */
  | { kind: 'allDone' }

/**
 * 선호를 고른 뒤 띄울 알림. 한 번에 토스트 하나라 결과가 열린 알림을 먼저 고른다
 * newlyUnlocked는 src/lib/lock.ts getNewlyUnlocked 결과
 */
export function completionNotice(
  newlyUnlocked: readonly ProductGroup[],
  prev: ProgressCount,
  next: ProgressCount,
): CompletionNotice | null {
  const group = newlyUnlocked[0]
  if (group) return { kind: 'unlocked', group }
  if (next.total > 0 && next.done === next.total && prev.done < prev.total) return { kind: 'allDone' }
  return null
}

/**
 * 이 병 아래에 둘 묶음 결과 링크 ("오일 결과 보기 →", 12/2 결정). 두지 않으면 null
 * - 묶음의 마지막 병이고 뒤에 다음 묶음이 있을 때만. 회차의 마지막 병은 "기록 마치기"가 끝을 맡고 결과는 하단 탭으로 간다
 * - 그 묶음 결과가 열렸을 때만. 한 번 열리면 선호를 지울 수 없으므로 계속 남는다
 */
export function groupResultsLink(
  event: Pick<TastingEvent, 'groups' | 'order'>,
  productId: ProductId,
  unlocked: Readonly<Record<ProductGroup, boolean>>,
): ProductGroup | null {
  const index = event.order.indexOf(productId)
  if (index < 0 || index === event.order.length - 1) return null
  const group = getProductGroup(event, productId)
  if (!group || getGroupProductIds(event, group).at(-1) !== productId) return null
  return unlocked[group] ? group : null
}

/**
 * 자동 스크롤이 넘지 않을 위끝: 하단 탭 위끝. 토스트가 떠 있으면(결과 열림 토스트 등) 토스트 위끝 (12/3)
 * 토스트가 메모 입력을 가리지 않게 한다
 */
export function revealLimitTop(tabTop: number, toastTop: number | null): number {
  return toastTop === null ? tabTop : Math.min(tabTop, toastTop)
}

/**
 * 첫 선호 뒤 자동 스크롤 거리 (5.6): 메모 아래 안내의 아래 끝이 하단 탭(또는 토스트) 위 gap(16px) 안에 들어오게
 * 이미 보이면 0 (움직이지 않음)
 */
export function revealScrollDelta(targetBottom: number, limitTop: number, gap: number): number {
  const over = targetBottom - (limitTop - gap)
  return over > 0 ? Math.ceil(over) : 0
}

/** 현재 병과 이웃 병인지. 밝기 전환(filter)은 이 병들만 둔다 (보급형 기기 성능) */
export function isNearIndex(index: number, current: number): boolean {
  return Math.abs(index - current) <= 1
}

/** 메모 카운터 표시값. 조합 중에 60자를 넘겨도 60에서 멈춘다 (5.8) */
export function memoCounter(length: number, max: number): number {
  return Math.min(Math.max(0, length), max)
}

type SaveStateLike = 'idle' | 'saving' | 'saved' | 'offline' | 'error'

/** 저장됨 판단에 필요한 세션 모양 (src/api Session의 일부) */
export interface SavedSessionLike {
  registration: 'pending' | 'registered' | 'failed'
  /** 서버가 쓰기를 write_locked로 거부함 (src/api Session.serverLocked) */
  serverLocked?: boolean
  records: Partial<Record<string, { rating?: unknown; updatedAt?: string }>>
}

/**
 * 상단 바 저장 상태 (5.9). 큐가 비어 있고 이번에 보낸 것이 없으면(idle, 새로고침 직후) 서버 확인을 받은 기록만 있을 때 "저장됨"
 * - 서버 확인 = record.updatedAt. saveRating 성공 응답과 join 복원 응답의 서버 저장 시각만 들어간다 (기기에서는 만들지 않음)
 * - 등록이 끝나지 않았거나(pending, failed: 참석자 행이 지워진 경우 포함), 선호가 있는데 updatedAt이 없는 기록이 있으면
 *   서버에 없는 기록일 수 있으므로 idle 그대로 둔다 (아무것도 보이지 않음)
 * - 등록 실패(failed)면 큐 상태와 상관없이 숨긴다. 남은 요청은 다시 입장할 때까지 보류라 "다시 보내는 중"이 아니고,
 *   다시 입장 안내는 화면의 안내 줄이 맡는다
 * - 서버 쓰기 잠금으로 거부됨(serverLocked)이면 그 거부(error)는 "저장 실패"로 보이지 않고 기기 시계 잠금 화면과 같게 본다
 *   (잠금 안내는 토스트와 잠긴 입력이 맡는다. 서버 확인을 받은 기록만 있으면 "저장됨", 아니면 숨김)
 */
export function visibleSaveState(state: SaveStateLike, session: SavedSessionLike): SaveStateLike {
  if (session.registration === 'failed') return 'idle'
  if (state === 'error' && session.serverLocked) return visibleSaveState('idle', session)
  if (state !== 'idle') return state
  const list = Object.values(session.records)
  if (list.length === 0 || session.registration !== 'registered') return 'idle'
  const confirmed = list.every((r) => !r || r.rating === undefined || r.updatedAt !== undefined)
  return confirmed ? 'saved' : 'idle'
}
