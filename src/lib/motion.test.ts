import { describe, expect, it } from 'vitest'
import type { MotionEnv } from './motion.ts'
import { cssTimeToMs, isMotionReduced, scrollBehavior } from './motion.ts'

const env = (reduced: boolean, isStatic: boolean): MotionEnv => ({
  prefersReducedMotion: () => reduced,
  isStatic: () => isStatic,
})

describe('움직임 줄이기', () => {
  it('설정이 없으면 연출하고 부드럽게 스크롤', () => {
    expect(isMotionReduced(env(false, false))).toBe(false)
    expect(scrollBehavior(env(false, false))).toBe('smooth')
  })

  it('prefers-reduced-motion이면 즉시 이동', () => {
    expect(isMotionReduced(env(true, false))).toBe(true)
    expect(scrollBehavior(env(true, false))).toBe('auto')
  })

  it('?static(is-static)이면 즉시 이동', () => {
    expect(isMotionReduced(env(false, true))).toBe(true)
    expect(scrollBehavior(env(false, true))).toBe('auto')
  })

  it('브라우저 밖(환경 없음)은 연출하지 않는다', () => {
    expect(isMotionReduced(null)).toBe(true)
    expect(scrollBehavior(null)).toBe('auto')
    // 기본 인자: vitest node 환경에는 window가 없다
    expect(scrollBehavior()).toBe('auto')
  })
})

describe('CSS 시간 값', () => {
  it('ms와 s를 모두 읽는다 (빌드 압축은 2200ms를 2.2s로 바꾼다)', () => {
    expect(cssTimeToMs('180ms')).toBe(180)
    expect(cssTimeToMs(' .9s')).toBe(900)
    expect(cssTimeToMs('2.2s')).toBe(2200)
    expect(cssTimeToMs('1.4s')).toBe(1400)
  })

  it('읽을 수 없으면 null', () => {
    expect(cssTimeToMs('')).toBeNull()
    expect(cssTimeToMs('fast')).toBeNull()
    expect(cssTimeToMs('180')).toBeNull()
  })
})
