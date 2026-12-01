// 시간, 타이머, 페이지 상태(온라인, 화면 표시). 테스트에서 바꿔 끼울 수 있게 주입한다

export type TimerHandle = unknown

export interface Clock {
  now(): number
  setTimeout(fn: () => void, ms: number): TimerHandle
  clearTimeout(handle: TimerHandle): void
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
}

export interface PageEnv {
  isOnline(): boolean
  isVisible(): boolean
  /** 연결 복구. 해제 함수를 돌려준다 */
  onOnline(fn: () => void): () => void
  /** 화면이 다시 보임 (탭 복귀, 앱 전환 후 복귀) */
  onVisible(fn: () => void): () => void
  /** 화면이 가려짐, 페이지 떠남 (pagehide 포함) */
  onHidden(fn: () => void): () => void
}

const noop = () => {}

/** 브라우저 기본값. window, document가 없는 환경(테스트)에서는 항상 온라인, 표시 중 */
export const browserEnv: PageEnv = {
  isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
  isVisible: () => (typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'),
  onOnline(fn) {
    if (typeof window === 'undefined') return noop
    window.addEventListener('online', fn)
    return () => window.removeEventListener('online', fn)
  },
  onVisible(fn) {
    if (typeof document === 'undefined') return noop
    const handler = () => {
      if (document.visibilityState === 'visible') fn()
    }
    document.addEventListener('visibilitychange', handler)
    return () => document.removeEventListener('visibilitychange', handler)
  },
  onHidden(fn) {
    if (typeof document === 'undefined' || typeof window === 'undefined') return noop
    const handler = () => {
      if (document.visibilityState === 'hidden') fn()
    }
    document.addEventListener('visibilitychange', handler)
    window.addEventListener('pagehide', fn)
    return () => {
      document.removeEventListener('visibilitychange', handler)
      window.removeEventListener('pagehide', fn)
    }
  },
}

/** 개발 모드에서만 남기는 기록. 요청 본문(이름, 전화번호)은 넣지 않는다 */
export function devLog(line: string): void {
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') console.debug(`[api] ${line}`)
}
