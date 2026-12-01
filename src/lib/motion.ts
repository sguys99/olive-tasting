// 움직임 줄이기 판단 (DESIGN.md 7.5)
// prefers-reduced-motion: reduce 또는 ?static(<html class="is-static">, index.html이 붙인다)이면 연출 없이 최종 상태로 간다
// CSS 쪽은 base.css가 처리하고, 여기는 JS가 고르는 값(스크롤 방식, 연출 클래스 부착 여부)만 맡는다

/** 판단에 쓰는 환경. 테스트에서는 가짜를 넘기고, 브라우저에서는 생략한다 */
export interface MotionEnv {
  prefersReducedMotion: () => boolean
  isStatic: () => boolean
}

function browserEnv(): MotionEnv | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null
  return {
    prefersReducedMotion: () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    isStatic: () => document.documentElement.classList.contains('is-static'),
  }
}

/** 움직임을 줄여야 하면 true. 브라우저 밖(테스트, 사전 렌더)에서는 연출하지 않는 쪽으로 true */
export function isMotionReduced(env: MotionEnv | null = browserEnv()): boolean {
  if (!env) return true
  return env.isStatic() || env.prefersReducedMotion()
}

/** scrollIntoView, scrollTo에 넘길 방식. 움직임을 줄이면 즉시 이동 */
export function scrollBehavior(env: MotionEnv | null = browserEnv()): ScrollBehavior {
  return isMotionReduced(env) ? 'auto' : 'smooth'
}

/** CSS 시간 값("180ms", ".9s", "2.2s")을 ms 숫자로. 빌드 압축이 ms를 s로 바꾸므로 둘 다 읽는다. 읽을 수 없으면 null */
export function cssTimeToMs(value: string): number | null {
  const match = /^\s*(-?\d*\.?\d+)(ms|s)\s*$/i.exec(value)
  if (!match) return null
  const n = Number(match[1])
  return match[2]?.toLowerCase() === 's' ? Math.round(n * 1000) : n
}

/** 시간 토큰(--toast-hold 등)을 ms로 읽는다. 타이머 길이를 토큰과 맞출 때. 읽을 수 없으면 fallback */
export function readTimeToken(name: `--${string}`, fallback: number): number {
  if (typeof document === 'undefined') return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name)
  return cssTimeToMs(raw) ?? fallback
}
