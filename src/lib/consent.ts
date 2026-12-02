// 내 기록의 문자 수신 동의 행 (basic-plan 4.5, DESIGN.md 5.12, decisions.md 2026-12-02)
// 화면 상태 판단과 바꿀 수 있는 마지막 날 표시. 화면 문구는 호출하는 쪽이 넘긴다

/** 판단에 필요한 세션 모양 (src/api Session의 일부) */
export interface ConsentSessionLike {
  registration: 'pending' | 'registered' | 'failed'
  /** 서버가 수신 동의 변경을 거부한 사유 */
  consentError?: string
}

export type ConsentRowState =
  /** 등록 실패: 행을 두지 않는다. 다시 입장할 때 입장 폼에서 다시 고른다 */
  | { kind: 'hidden' }
  /** 쓰기 잠금(기기 시계 또는 서버 거부): 현재 값만 보여 주고 바꿀 수 없다 */
  | { kind: 'locked' }
  /** 바꿀 수 있다 (등록 중이면 큐가 등록 뒤에 보낸다). rejected: 직전 변경이 서버에서 거부돼 되돌아감 */
  | { kind: 'editable'; rejected: boolean }

export function getConsentRowState(session: ConsentSessionLike, writeLocked: boolean): ConsentRowState {
  if (session.registration === 'failed') return { kind: 'hidden' }
  if (writeLocked || session.consentError === 'write_locked') return { kind: 'locked' }
  return { kind: 'editable', rejected: session.consentError !== undefined }
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** 쓰기 잠금 시각(ISO 8601)의 한국 시간 월, 일. "12월 15일까지" 표시용. 읽을 수 없으면 null */
export function getKstMonthDay(iso: string): { month: number; day: number } | null {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return null
  const kst = new Date(t + KST_OFFSET_MS)
  return { month: kst.getUTCMonth() + 1, day: kst.getUTCDate() }
}
