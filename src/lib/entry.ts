// 메인(입장) 화면의 판단 로직 (basic-plan 4.1, DESIGN.md 5.12)
// 재방문 자동 이동, 첫 오류 항목, 등록 상태 변화 알림, 동의 상세 줄. 화면 문구는 호출하는 쪽이 넘긴다

import type { TastingEvent } from '../content/index.ts'
import { getCheckedIds, getGroupProductIds, type TastingRecords } from './record.ts'
import type { JoinErrors } from './validate.ts'

/** 판단에 필요한 세션 모양 (src/api Session의 일부) */
export interface EntrySessionLike {
  token: string
  registration: 'pending' | 'registered' | 'failed'
  joinError?: string
  /** 서버가 쓰기를 write_locked로 거부함 (src/api Session.serverLocked) */
  serverLocked?: boolean
  records: TastingRecords
}

export type EntryDecision =
  /** 입장 폼을 보여 준다 */
  | { kind: 'form' }
  /** 이미 입장한 기기: 시음 순서로 바로 보낸다. notice가 있으면 그 화면에서 한 번 알린다 */
  | { kind: 'resume'; notice: 'resumed' | null }

/**
 * 재방문 판정 (4.1)
 * - 세션이 없으면 입장 폼
 * - 등록 실패(failed)면 입장 폼. 다시 입장하면 같은 토큰과 기록으로 등록을 다시 시도한다
 * - 등록 중(pending), 등록 완료면 시음 순서로. 기록한 병이 있으면 "이어서 열었습니다"를 알린다
 */
export function decideEntry(session: EntrySessionLike | null): EntryDecision {
  if (!session || session.registration === 'failed') return { kind: 'form' }
  return { kind: 'resume', notice: getCheckedIds(session.records).size > 0 ? 'resumed' : null }
}

/** 입장 폼 항목. 화면 위에서 아래 순서 */
export type EntryField = 'name' | 'phone' | 'consent'

export const ENTRY_FIELDS: readonly EntryField[] = ['name', 'phone', 'consent']

/** 제출 실패 시 포커스를 옮길 첫 오류 항목 (5.12). 오류가 없으면 null */
export function firstInvalidField(errors: JoinErrors): EntryField | null {
  return ENTRY_FIELDS.find((field) => errors[field] !== undefined) ?? null
}

/** 입장 오류 문구 (copy.entry.errors와 같은 모양) */
export interface EntryErrorCopy {
  nameRequired: string
  nameTooLong: string
  nameInvalid: string
  phoneRequired: string
  phoneInvalid: string
  consentRequired: string
}

/** 오류 코드 → 항목별 문구. {max} 자리는 호출하는 쪽이 채운 문구를 넘긴다 */
export function entryErrorMessages(errors: JoinErrors, text: EntryErrorCopy): Partial<Record<EntryField, string>> {
  const out: Partial<Record<EntryField, string>> = {}
  if (errors.name) {
    out.name =
      errors.name === 'name_too_long'
        ? text.nameTooLong
        : errors.name === 'name_invalid'
          ? text.nameInvalid
          : text.nameRequired
  }
  if (errors.phone) out.phone = errors.phone === 'phone_required' ? text.phoneRequired : text.phoneInvalid
  if (errors.consent) out.consent = text.consentRequired
  return out
}

/**
 * 등록 상태 변화 알림 (낙관적 입장 뒤 백그라운드 등록의 결과)
 * - restored: 등록 중 → 완료로 바뀌며 토큰이 서버 값으로 바뀜 (같은 이름과 번호로 다른 기기에서 입장, 기록 복원)
 * - closed: 쓰기 잠금 이후라 신규 등록이 거절됨
 * - failed: 그 밖의 이유로 등록 실패 (다시 입장 안내)
 * - locked: 등록된 세션의 쓰기가 서버 시계 기준 쓰기 잠금으로 거부됨 (기기 시계로는 아직 열림). 잠금 화면으로 바뀌며 한 번 알린다
 * 처음 보는 세션(prev 없음)이나 같은 상태면 null
 */
export function registrationNotice(
  prev: EntrySessionLike | null,
  next: EntrySessionLike | null,
): 'restored' | 'failed' | 'closed' | 'locked' | null {
  if (!prev || !next) return null
  if (next.serverLocked && !prev.serverLocked && prev.token === next.token) return 'locked'
  if (prev.registration === next.registration) return null
  if (next.registration === 'failed') return next.joinError === 'write_locked' ? 'closed' : 'failed'
  if (prev.registration === 'pending' && next.registration === 'registered' && prev.token !== next.token) {
    return 'restored'
  }
  return null
}

/** 한 줄 안내의 제품 수 ("오일 3종, 발사믹 3종") */
export function lineupCounts(event: Pick<TastingEvent, 'groups'>): { oil: string; balsamic: string } {
  return {
    oil: String(getGroupProductIds(event, 'oil').length),
    balsamic: String(getGroupProductIds(event, 'balsamic').length),
  }
}

/**
 * 동의 상세 줄. {이름} 자리를 값으로 채우고, 값이 비어 있는 자리가 있는 줄은 뺀다
 * 보유 기간, 문의처처럼 운영팀 확정 전인 값을 지어내지 않고 줄째 숨기기 위함 (TODO(확정 필요))
 */
export function consentDetailLines(lines: readonly string[], values: Record<string, string>): string[] {
  const out: string[] = []
  for (const line of lines) {
    let empty = false
    const filled = line.replace(/\{(\w+)\}/g, (match, key: string) => {
      if (!Object.hasOwn(values, key)) return match
      const value = values[key]?.trim() ?? ''
      if (!value) empty = true
      return value
    })
    if (!empty) out.push(filled)
  }
  return out
}
