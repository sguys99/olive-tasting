// 시음 순서 화면의 기록 상태 (basic-plan 4.2, 5.4)
// 기록은 src/api 세션(localStorage)에 있고, 복원(새로고침, 다른 기기 기록 병합)도 세션이 맡는다. 이 훅은 그 값을 읽어
// 진행률, 결과 잠금, 저장 상태를 계산하고, 입력 규칙을 거친 변경만 saveRating으로 넘긴다
import { useMemo, useSyncExternalStore } from 'react'
import { getApiClient, getSaveStatus, subscribeSaveStatus, flushPending, type SaveStatus, type Session } from '../api/index.ts'
import { copy, getEvent, type ProductGroup, type ProductId, type TastingEvent } from '../content/index.ts'
import { getUnlockedGroups, isWriteLocked } from '../lib/lock.ts'
import { createEmptyRecord, getCheckedIds, getProgress, type Progress, type TastingRecord } from '../lib/record.ts'
import { createRecordActions, type RecordActions, type RecordChange } from '../lib/recordActions.ts'
import { useSession } from './session.ts'

const IDLE: SaveStatus = { state: 'idle', pending: 0 }

/** 재전송 큐의 저장 상태 (saved, saving, offline, error. 아직 보낸 것이 없으면 idle) */
export function useSaveStatus(): SaveStatus {
  return useSyncExternalStore(subscribeSaveStatus, getSaveStatus, () => IDLE)
}

export interface TastingRecordsState extends RecordActions {
  /** 없는 회차 코드면 undefined */
  event: TastingEvent | undefined
  /** 입장 전이면 null (화면은 메인으로 보낸다) */
  session: Session | null
  /** 제품의 기록. 없으면 빈 기록 (선호 없음, 태그 없음, 빈 메모) */
  getRecord(productId: ProductId): TastingRecord
  /** 선호를 고른 제품 (기호 레일의 기록됨) */
  checked: ReadonlySet<ProductId>
  /** n/6과 묶음별 완료 수 */
  progress: Progress
  /** 묶음별 결과 열람 가능 (src/lib/lock.ts) */
  unlocked: Record<ProductGroup, boolean>
  saveStatus: SaveStatus
  /** 기록 기간(D+7)이 끝나 읽기만 가능. 입력 컨트롤을 막는다 */
  writeLocked: boolean
  /** 모아 보내기 창에서 기다리는 저장을 지금 보낸다 (상세나 결과로 이동하기 직전) */
  flush(): void
}

const EMPTY_PROGRESS = (event: TastingEvent | undefined): Progress => ({
  done: 0,
  total: event?.order.length ?? 0,
  groups: { oil: { done: 0, total: 0 }, balsamic: { done: 0, total: 0 } },
})

export function useTastingRecords(eventId: string): TastingRecordsState {
  const session = useSession(eventId)
  const saveStatus = useSaveStatus()
  const event = useMemo(() => getEvent(eventId), [eventId])
  const actions = useMemo(() => createRecordActions(getApiClient(), eventId), [eventId])
  const records = session?.records

  const derived = useMemo(() => {
    const recs = records ?? {}
    return {
      checked: getCheckedIds(recs),
      progress: event ? getProgress(event, recs) : EMPTY_PROGRESS(event),
      unlocked: event ? getUnlockedGroups(event, recs) : { oil: false, balsamic: false },
    }
  }, [event, records])

  return {
    event,
    session,
    getRecord: (productId) => records?.[productId] ?? createEmptyRecord(productId),
    ...derived,
    saveStatus,
    // 렌더 시점 기준. 잠금 시각(12/15 23:59)을 화면을 연 채 넘기면 저장 시 api가 write_locked로 거부한다
    writeLocked: event ? isWriteLocked(event) : false,
    flush: flushPending,
    ...actions,
  }
}

/**
 * 입력 결과 → 토스트 문구. 띄울 것이 없으면 null
 * 화면: const out = setRating(id, 3); const msg = recordChangeMessage(out); if (msg) showToast(msg)
 */
export function recordChangeMessage(change: RecordChange): string | null {
  if (change.ok) return null
  switch (change.error) {
    case 'tags_max':
      return copy.tasting.tags.maxToast
    case 'write_locked':
      return copy.tasting.writeLocked
    case 'no_session':
      return copy.ui.session.expired
    case 'invalid_input':
      return change.reason === 'memo_invalid' ? copy.tasting.memo.invalid : copy.ui.toast.generic
    case 'unknown_event':
      return copy.ui.toast.generic
  }
}
