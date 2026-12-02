// 연결 상태 알림 판단 (입력 예외 처리, plan 4단계). 화면 문구는 호출하는 쪽이 고른다 (copy.ui.toast)
// 저장 상태 표시(DESIGN.md 5.9)는 계속 보이고, 토스트는 상태가 바뀌는 순간에만 한 번 띄운다

/** 판단에 필요한 저장 상태 모양 (src/api SaveStatus의 일부) */
export interface SaveStatusLike {
  state: 'idle' | 'saving' | 'saved' | 'offline' | 'error'
  error?: string
}

export type ConnectionNotice =
  /** 연결 끊김: "기록은 이 휴대폰에 남습니다" */
  | 'offline'
  /** 끊겼다가 다시 연결됨 */
  | 'online'
  /** 연결은 있는데 전송이 끊기거나 시간 초과: "연결이 불안정해 자동으로 다시 보냅니다" */
  | 'unstable'

/** 브라우저 online, offline 이벤트로 바뀐 연결 상태 → 알림 */
export function connectionNotice(prevOnline: boolean, nextOnline: boolean): ConnectionNotice | null {
  if (prevOnline === nextOnline) return null
  return nextOnline ? 'online' : 'offline'
}

/**
 * 저장 상태 변화 → 알림. 기기는 온라인인데 재시도 대기(offline)로 들어간 순간, 원인이 연결 문제일 때만
 * 서버 혼잡(busy)과 서버 오류는 알리지 않는다 (12명 동시 저장 때 busy가 몇 번 나와도 곧 풀림)
 * 기기가 오프라인이면 connectionNotice가 이미 알렸으므로 넘긴다
 */
export function saveStatusNotice(prev: SaveStatusLike, next: SaveStatusLike, deviceOnline: boolean): ConnectionNotice | null {
  if (!deviceOnline || prev.state === 'offline' || next.state !== 'offline') return null
  return next.error === 'network' || next.error === 'timeout' ? 'unstable' : null
}
