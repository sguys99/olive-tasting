// 내 기록 화면의 순수 로직 (basic-plan 4.5, decisions.md 2026-12-02)
// 선호 요약(n/6, 단계별 수), "매우 좋음"을 고른 병, 시음 순서대로의 기록 목록

import type { ProductId, Rating, TastingEvent } from '../content/index.ts'
import { isChecked, type TastingRecord, type TastingRecords } from './record.ts'

/** 가장 높은 선호 (매우 좋음). 자사몰 바로가기 묶음의 기준 */
export const TOP_RATING: Rating = 3

export interface RatingSummary {
  /** 선호를 고른 병 수 (체크 완료 기준) */
  done: number
  /** 회차 병 수 */
  total: number
  /** 선호 단계별 병 수. 고르지 않은 단계는 0 */
  counts: Record<Rating, number>
}

/** 선호 요약. 회차 순서에 없는 기록은 세지 않는다 */
export function summarizeRatings(event: Pick<TastingEvent, 'order'>, records: TastingRecords): RatingSummary {
  const counts: Record<Rating, number> = { 1: 0, 2: 0, 3: 0 }
  let done = 0
  for (const id of event.order) {
    const record = records[id]
    if (!record || !isChecked(record) || record.rating === undefined) continue
    counts[record.rating] += 1
    done += 1
  }
  return { done, total: event.order.length, counts }
}

/** "매우 좋음"을 고른 병 (시음 순서대로) */
export function getFavoriteIds(event: Pick<TastingEvent, 'order'>, records: TastingRecords): ProductId[] {
  return event.order.filter((id) => records[id]?.rating === TOP_RATING)
}

export interface RecordEntry {
  productId: ProductId
  /** 선호를 골랐으면 그 기록, 아니면 null (향미만 고른 초안도 "기록 전"으로 본다) */
  record: TastingRecord | null
}

/** 시음 순서대로 6종 전체. 기록 없는 병도 자리를 지킨다 */
export function getRecordEntries(event: Pick<TastingEvent, 'order'>, records: TastingRecords): RecordEntry[] {
  return event.order.map((productId) => {
    const record = records[productId]
    return { productId, record: record && isChecked(record) ? record : null }
  })
}

/*
 * "다른 사람으로 입장" (decisions.md 2026-12-02)
 * 세션을 지워도 큐에 남은 기록은 옛 토큰으로 계속 전송된다(api clearSession). 등록 전(pending)이어도 큐의 join이
 * 같은 토큰 요청을 붙잡아 두므로 등록 뒤에 나간다. 다만 등록 실패(failed) 세션의 기록은 다시 입장해야 보낼 수 있어
 * 세션을 지우면 서버에 닿지 못한다. 확인 UI가 이 차이를 한 줄로 알린다
 */

/** 확인 UI의 안내 한 줄 */
export type SwitchNotice =
  /** 보낼 것이 없음 (기본 안내만) */
  | 'none'
  /** 보내는 중인 기록이 있고 연결됨: 마저 보낸 뒤(상한 SWITCH_FLUSH_TIMEOUT_MS) 닫는다 */
  | 'sending'
  /** 보내는 중인 기록이 있고 오프라인: 기다리지 않고 닫는다. 큐가 연결되면 보낸다 */
  | 'offline'
  /** 등록 실패: 저장되지 않은 기록은 이 휴대폰에서 지워진다 */
  | 'unsaved'

export interface SwitchInput {
  registration: 'pending' | 'registered' | 'failed'
  /** 아직 서버에 가지 않은 병 수 (getPendingProductIds) */
  pending: number
  /** 선호를 고른 병 수 */
  done: number
  online: boolean
}

export function getSwitchNotice({ registration, pending, done, online }: SwitchInput): SwitchNotice {
  if (registration === 'failed') return pending > 0 || done > 0 ? 'unsaved' : 'none'
  if (pending === 0) return 'none'
  return online ? 'sending' : 'offline'
}

/** 닫기 전에 남은 기록을 보낼 때 기다리는 상한. 넘기면 그대로 닫고 큐가 이어서 보낸다 */
export const SWITCH_FLUSH_TIMEOUT_MS = 10_000
