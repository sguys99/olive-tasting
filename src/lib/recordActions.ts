// 시음 기록 입력 동작: 입력 규칙(tastingInput) → 바뀐 것만 api saveRating으로 넘긴다
// React와 무관하게 만들어 테스트한다. 화면은 src/components/useTastingRecords.ts로 쓴다
// 전송 시점(선호, 태그 1초 모아 보내기, 메모 1.5초 디바운스)은 src/api 큐가 정한다

import type { FlavorTag, ProductId, Rating } from '../content/index.ts'
import type { TastingRecord, TastingRecords } from './record.ts'
import { clampMemo, diffRecordPatch, pickRating, toggleTag, type RecordPatch } from './tastingInput.ts'

/** api 클라이언트에서 쓰는 부분 (src/api ApiClient와 같은 모양) */
export interface RecordPort {
  getSession(eventId: string): { records: TastingRecords } | null
  saveRating(
    eventId: string,
    productId: ProductId,
    patch: RecordPatch,
  ): { ok: true; record: TastingRecord; queued: boolean } | { ok: false; error: RecordSaveError; reason?: string }
}

export type RecordSaveError = 'no_session' | 'unknown_event' | 'write_locked' | 'invalid_input'

export type RecordChange =
  /** 같은 값을 다시 누름. 저장, 전송하지 않는다 */
  | { ok: true; changed: false }
  /** 세션에 반영. queued면 서버 전송 예약 (선호가 없으면 세션에만) */
  | { ok: true; changed: true; record: TastingRecord; queued: boolean }
  /** tags_max: 향미 4개째. 그 밖은 api 거부 (write_locked: 기록 기간 끝, no_session: 입장 정보 없음) */
  | { ok: false; error: 'tags_max' | RecordSaveError; reason?: string }

export interface RecordActions {
  /** 선호 선택. 같은 값을 다시 누르면 changed: false (해제하지 않음) */
  setRating(productId: ProductId, rating: Rating): RecordChange
  /** 향미 태그 토글. 3개가 찬 상태에서 새 태그를 누르면 tags_max */
  toggleTag(productId: ProductId, tag: FlavorTag): RecordChange
  /** 메모 저장 (조합이 끝난 값). 60자를 넘으면 잘라서 저장한다 */
  setMemo(productId: ProductId, memo: string): RecordChange
}

export function createRecordActions(port: RecordPort, eventId: string): RecordActions {
  // 화면이 그린 시점의 값이 아니라 지금 세션 값과 비교한다 (한 프레임 안의 연속 탭)
  const current = (productId: ProductId) => port.getSession(eventId)?.records[productId]

  function apply(productId: ProductId, patch: RecordPatch): RecordChange {
    if (!port.getSession(eventId)) return { ok: false, error: 'no_session' }
    const diff = diffRecordPatch(current(productId), patch)
    if (!diff) return { ok: true, changed: false }
    const out = port.saveRating(eventId, productId, diff)
    if (!out.ok) return out.reason === undefined ? { ok: false, error: out.error } : { ok: false, error: out.error, reason: out.reason }
    return { ok: true, changed: true, record: out.record, queued: out.queued }
  }

  return {
    setRating(productId, rating) {
      const next = pickRating(current(productId)?.rating, rating)
      if (next === null) return port.getSession(eventId) ? { ok: true, changed: false } : { ok: false, error: 'no_session' }
      return apply(productId, { rating: next })
    },
    toggleTag(productId, tag) {
      const toggled = toggleTag(current(productId)?.tags ?? [], tag)
      if (!toggled.ok) return { ok: false, error: toggled.reason }
      return apply(productId, { tags: toggled.tags })
    },
    setMemo(productId, memo) {
      return apply(productId, { memo: clampMemo(memo) })
    },
  }
}
