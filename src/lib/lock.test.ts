import { describe, expect, it } from 'vitest'
import { getEvent } from '../content/index.ts'
import type { Rating, TastingEvent } from '../content/index.ts'
import { getNewlyUnlocked, getResultsTabState, getUnlockedGroups, isGroupUnlocked, isSessionWriteLocked, isWriteLocked } from './lock.ts'

const event = getEvent('20261208-picb') as TastingEvent
const allMode: TastingEvent = { ...event, resultUnlock: 'all' }

const rated = (ids: string[], rating: Rating = 2) => ids.map((productId) => ({ productId, rating }))
const OIL = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200']
const BALSAMIC = ['valeri-dark', 'castelli-white', 'castelli-dark']

describe('결과 잠금: group', () => {
  it('묶음 2종 완료면 잠김, 3종 완료면 그 묶음만 열림', () => {
    expect(getUnlockedGroups(event, rated(OIL.slice(0, 2)))).toEqual({ oil: false, balsamic: false })
    expect(getUnlockedGroups(event, rated(OIL))).toEqual({ oil: true, balsamic: false })
    expect(getUnlockedGroups(event, rated(BALSAMIC))).toEqual({ oil: false, balsamic: true })
  })

  it('6종 완료면 모두 열림', () => {
    expect(getUnlockedGroups(event, rated([...OIL, ...BALSAMIC]))).toEqual({ oil: true, balsamic: true })
  })

  it('선호 없는 기록은 완료로 보지 않음', () => {
    const records = [...rated(OIL.slice(0, 2)), { productId: OIL[2] as string, rating: null }]
    expect(isGroupUnlocked(event, records, 'oil')).toBe(false)
  })
})

describe('결과 잠금: all', () => {
  it('5종 완료면 전부 잠김', () => {
    expect(getUnlockedGroups(allMode, rated([...OIL, ...BALSAMIC.slice(0, 2)]))).toEqual({ oil: false, balsamic: false })
  })

  it('한 묶음만 완료해도 잠김', () => {
    expect(getUnlockedGroups(allMode, rated(OIL))).toEqual({ oil: false, balsamic: false })
  })

  it('6종 완료면 전부 열림', () => {
    expect(getUnlockedGroups(allMode, rated([...OIL, ...BALSAMIC]))).toEqual({ oil: true, balsamic: true })
  })

  it('mode 인자로 회차 설정을 덮어쓸 수 있음', () => {
    expect(getUnlockedGroups(event, rated(OIL), 'all')).toEqual({ oil: false, balsamic: false })
  })
})

describe('쓰기 잠금', () => {
  const lockAt = Date.parse('2026-12-15T23:59:59+09:00')

  it('잠금 시각 직전과 그 시각은 허용 (서버와 같이 초과부터 잠금)', () => {
    expect(isWriteLocked(event, lockAt - 1)).toBe(false)
    expect(isWriteLocked(event, lockAt)).toBe(false)
  })

  it('잠금 시각 1ms 뒤부터 잠금', () => {
    expect(isWriteLocked(event, lockAt + 1)).toBe(true)
    expect(isWriteLocked(event, new Date('2026-12-16T00:00:00+09:00'))).toBe(true)
  })

  it('행사 당일은 허용', () => {
    expect(isWriteLocked(event, new Date('2026-12-08T19:00:00+09:00'))).toBe(false)
  })

  it('세션 기준: 기기 시계로 잠겼거나 서버가 거부한 적이 있으면(serverLocked) 잠금', () => {
    expect(isSessionWriteLocked(event, null, lockAt - 1)).toBe(false)
    expect(isSessionWriteLocked(event, {}, lockAt - 1)).toBe(false)
    expect(isSessionWriteLocked(event, { serverLocked: true }, lockAt - 1)).toBe(true)
    expect(isSessionWriteLocked(event, {}, lockAt + 1)).toBe(true)
  })
})

describe('새로 열린 묶음', () => {
  it('이번 변경으로 열린 묶음만', () => {
    const closed = { oil: false, balsamic: false }
    expect(getNewlyUnlocked(closed, { oil: true, balsamic: false })).toEqual(['oil'])
    expect(getNewlyUnlocked({ oil: true, balsamic: false }, { oil: true, balsamic: true })).toEqual(['balsamic'])
    expect(getNewlyUnlocked({ oil: true, balsamic: false }, { oil: true, balsamic: false })).toEqual([])
    expect(getNewlyUnlocked(closed, { oil: true, balsamic: true })).toEqual(['oil', 'balsamic'])
  })
})

describe('하단 탭 결과 부제 (getResultsTabState)', () => {
  it('모두 잠김, 오일만, 발사믹만, 모두 열림', () => {
    expect(getResultsTabState({ oil: false, balsamic: false })).toBe('locked')
    expect(getResultsTabState({ oil: true, balsamic: false })).toBe('oil')
    expect(getResultsTabState({ oil: false, balsamic: true })).toBe('balsamic')
    expect(getResultsTabState({ oil: true, balsamic: true })).toBe('open')
  })
})
