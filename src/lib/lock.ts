// 결과 잠금과 쓰기 잠금. apps-script/Code.gs handleResults_, isWriteLocked_와 같은 판정

import type { ProductGroup, ResultUnlock, TastingEvent } from '../content/index.ts'
import { PRODUCT_GROUPS, getCheckedIds, getGroupProductIds, type RecordsInput } from './record.ts'

type UnlockEvent = Pick<TastingEvent, 'groups' | 'order' | 'resultUnlock'>

/**
 * 묶음별 결과 열람 가능 여부
 * - group: 그 묶음 제품을 모두 체크 완료하면 열림
 * - all: 회차 제품 전체를 체크 완료하면 모든 묶음이 열림
 * 회차에 없는 묶음은 서버와 같이 열림(빈 목록)으로 본다
 */
export function getUnlockedGroups(
  event: UnlockEvent,
  records: RecordsInput,
  mode: ResultUnlock = event.resultUnlock,
): Record<ProductGroup, boolean> {
  const checked = getCheckedIds(records)
  const allDone = event.order.every((id) => checked.has(id))
  return Object.fromEntries(
    PRODUCT_GROUPS.map((g) => [
      g,
      mode === 'all' ? allDone : getGroupProductIds(event, g).every((id) => checked.has(id)),
    ]),
  ) as Record<ProductGroup, boolean>
}

export function isGroupUnlocked(event: UnlockEvent, records: RecordsInput, group: ProductGroup): boolean {
  return getUnlockedGroups(event, records)[group]
}

/**
 * 쓰기 잠금: writeLockAt을 지나면 신규 입장, 기록 저장, 동의 변경을 막는다
 * 서버(Date.now() > writeLockAt)와 같이 그 시각 자체는 아직 허용한다
 */
export function isWriteLocked(event: Pick<TastingEvent, 'writeLockAt'>, now: number | Date = Date.now()): boolean {
  const t = typeof now === 'number' ? now : now.getTime()
  return t > Date.parse(event.writeLockAt)
}

/**
 * 이 세션의 쓰기 잠금: 기기 시계로 잠겼거나(isWriteLocked), 서버가 쓰기를 write_locked로 거부한 적이 있다(serverLocked)
 * 기기 시계가 늦은 휴대폰은 서버 시계로만 잠긴 경계에 있을 수 있다. 화면은 두 경우를 같은 잠금 화면으로 보여 준다
 */
export function isSessionWriteLocked(
  event: Pick<TastingEvent, 'writeLockAt'>,
  session: { serverLocked?: boolean } | null | undefined,
  now: number | Date = Date.now(),
): boolean {
  return isWriteLocked(event, now) || session?.serverLocked === true
}

/**
 * 이번 변경으로 새로 열린 묶음 (시음 순서에서 "오일 결과가 열렸습니다" 알림용)
 * 열려 있던 묶음, 계속 잠긴 묶음은 넣지 않는다. 순서는 PRODUCT_GROUPS
 */
export function getNewlyUnlocked(
  prev: Record<ProductGroup, boolean>,
  next: Record<ProductGroup, boolean>,
): ProductGroup[] {
  return PRODUCT_GROUPS.filter((g) => next[g] && !prev[g])
}

/**
 * 하단 탭 결과 부제의 상태 (DESIGN.md 5.10, decisions.md 2026-12-02). 이 기기 기록 기준(getUnlockedGroups)
 * - locked: 모두 잠김 "오일 3종 뒤" (탭 잠김)
 * - oil, balsamic: 그 묶음만 열림 "오일 열림", "발사믹 열림". 지금 볼 수 있는 것을 쓴다
 * - open: 모두 열림 "열림"
 */
export type ResultsTabState = 'locked' | 'oil' | 'balsamic' | 'open'

export function getResultsTabState(unlocked: Readonly<Record<ProductGroup, boolean>>): ResultsTabState {
  if (unlocked.oil && unlocked.balsamic) return 'open'
  if (unlocked.oil) return 'oil'
  if (unlocked.balsamic) return 'balsamic'
  return 'locked'
}
