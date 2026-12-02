// 시음 순서 화면의 기록 상태 (basic-plan 4.2, 5.4)
// 기록은 src/api 세션(localStorage)에 있고, 복원(새로고침, 다른 기기 기록 병합)도 세션이 맡는다. 이 훅은 그 값을 읽어
// 진행률, 결과 잠금, 저장 상태를 계산하고, 입력 규칙을 거친 변경만 saveRating으로 넘긴다
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import {
  flushAll,
  flushPending,
  flushProduct,
  getApiClient,
  getPendingProductIds,
  getSaveStatus,
  subscribeSaveStatus,
  subscribeSession,
  type FlushOutcome,
  type SaveStatus,
  type Session,
} from '../api/index.ts'
import { copy, getEvent, type ProductGroup, type ProductId, type TastingEvent } from '../content/index.ts'
import { getUnlockedGroups, isSessionWriteLocked } from '../lib/lock.ts'
import { createEmptyRecord, getCheckedIds, getProgress, type Progress, type TastingRecord } from '../lib/record.ts'
import { createRecordActions, type RecordActions, type RecordChange } from '../lib/recordActions.ts'
import { useSession } from './session.ts'

const IDLE: SaveStatus = { state: 'idle', pending: 0 }
const NO_PENDING: ReadonlySet<ProductId> = new Set()

/** 재전송 큐의 저장 상태 (saved, saving, offline, error. 아직 보낸 것이 없으면 idle) */
export function useSaveStatus(): SaveStatus {
  return useSyncExternalStore(subscribeSaveStatus, getSaveStatus, () => IDLE)
}

/** 아직 서버에 반영되지 않은 제품 (큐에 남은 기록). 큐 상태나 세션(토큰)이 바뀌면 다시 계산 */
export function usePendingProductIds(eventId: string): ReadonlySet<ProductId> {
  const subscribe = useCallback(
    (listener: () => void) => {
      const offStatus = subscribeSaveStatus(listener)
      const offSession = subscribeSession(eventId, listener)
      return () => {
        offStatus()
        offSession()
      }
    },
    [eventId],
  )
  return useSyncExternalStore(subscribe, () => getPendingProductIds(eventId), () => NO_PENDING)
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
  /** 기록 기간(D+7)이 끝나 읽기만 가능(기기 시계 또는 서버 거부). 입력 컨트롤을 막는다 */
  writeLocked: boolean
  /** 모아 보내기 창에서 기다리는 저장을 지금 보낸다 (상세나 결과로 이동하기 직전) */
  flush(): void
  /** 그 병의 기다리는 저장만 지금 보낸다 (다른 병으로 넘길 때) */
  flushProduct(productId: ProductId): void
  /**
   * 아직 서버에 반영되지 않은 제품 (모아 보내기 대기, 전송 중, 재시도 대기, 등록 전 보류)
   * 기호 레일의 병별 "저장 중" 표시. 선호를 고르기 전(초안)은 보내지 않으므로 들어가지 않는다
   */
  pendingProductIds: ReadonlySet<ProductId>
  /**
   * "기록 마치기": 남은 기록을 모두 지금 보내고 결과를 기다린다 (최대 30초)
   * ok: false면 error로 사유 (network, busy, timeout 등은 계속 자동 재전송. not_registered는 등록 전이거나 실패)
   */
  flushAll(): Promise<FlushOutcome>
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
  const pendingProductIds = usePendingProductIds(eventId)
  const sending = useMemo(
    () => ({
      flushProduct: (productId: ProductId) => flushProduct(eventId, productId),
      flushAll: () => flushAll(eventId),
    }),
    [eventId],
  )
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
    // 서버 시계로만 잠긴 경계(기기 시계가 늦음)는 서버 거부 뒤 세션의 serverLocked로 잠긴다
    writeLocked: event ? isSessionWriteLocked(event, session) : false,
    flush: flushPending,
    pendingProductIds,
    ...sending,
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
