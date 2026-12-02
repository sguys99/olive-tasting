import { describe, expect, it } from 'vitest'
import { completionNotice, isNearIndex, memoCounter, pickStartIndex, revealScrollDelta, visibleSaveState } from './tastingFlow.ts'

const ORDER = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

describe('pickStartIndex', () => {
  it('주소의 병이 회차 제품이면 그 병을 연다', () => {
    expect(pickStartIndex(ORDER, new Set(), 'valeri-dark')).toBe(3)
  })

  it('주소의 병이 없거나 회차 제품이 아니면 아직 기록하지 않은 첫 병', () => {
    const checked = new Set(['trofico-4drops', 'vassilakis-mg200'])
    expect(pickStartIndex(ORDER, checked)).toBe(2)
    expect(pickStartIndex(ORDER, checked, 'unknown')).toBe(2)
    expect(pickStartIndex(ORDER, checked, '')).toBe(2)
    expect(pickStartIndex(ORDER, new Set(['vassilakis-mg200']), null)).toBe(0)
  })

  it('모두 기록했으면 첫 병', () => {
    expect(pickStartIndex(ORDER, new Set(ORDER))).toBe(0)
  })
})

describe('completionNotice', () => {
  const p = (done: number, total = 6) => ({ done, total })

  it('새로 열린 묶음이 있으면 결과 열림 알림', () => {
    expect(completionNotice(['oil'], p(2), p(3))).toEqual({ kind: 'unlocked', group: 'oil' })
  })

  it('결과가 열리면서 모두 기록해도 결과 열림 알림을 먼저 고른다', () => {
    expect(completionNotice(['balsamic'], p(5), p(6))).toEqual({ kind: 'unlocked', group: 'balsamic' })
  })

  it('마지막 병을 기록해 모두 채웠을 때만 모두 기록 알림', () => {
    expect(completionNotice([], p(5), p(6))).toEqual({ kind: 'allDone' })
    expect(completionNotice([], p(6), p(6))).toBeNull()
    expect(completionNotice([], p(3), p(4))).toBeNull()
    expect(completionNotice([], p(0, 0), p(0, 0))).toBeNull()
  })
})

describe('revealScrollDelta', () => {
  it('안내가 하단 탭 위 16px 안에 들어오도록 넘친 만큼만 올린다', () => {
    // 화면 844, 하단 탭 위끝 780 → 안내 아래 끝은 764까지
    expect(revealScrollDelta(900.2, 780, 16)).toBe(137)
  })

  it('이미 보이면 움직이지 않는다', () => {
    expect(revealScrollDelta(764, 780, 16)).toBe(0)
    expect(revealScrollDelta(500, 780, 16)).toBe(0)
  })
})

describe('isNearIndex', () => {
  it('현재 병과 바로 옆 병만', () => {
    expect(isNearIndex(2, 2)).toBe(true)
    expect(isNearIndex(1, 2)).toBe(true)
    expect(isNearIndex(3, 2)).toBe(true)
    expect(isNearIndex(4, 2)).toBe(false)
    expect(isNearIndex(0, 2)).toBe(false)
  })
})

describe('memoCounter', () => {
  it('60에서 멈춘다', () => {
    expect(memoCounter(12, 60)).toBe(12)
    expect(memoCounter(61, 60)).toBe(60)
    expect(memoCounter(0, 60)).toBe(0)
  })
})

describe('visibleSaveState', () => {
  it('보낸 것이 없는 idle은 기록이 있으면 저장됨, 없으면 그대로', () => {
    expect(visibleSaveState('idle', true)).toBe('saved')
    expect(visibleSaveState('idle', false)).toBe('idle')
  })

  it('그 밖의 상태는 그대로', () => {
    expect(visibleSaveState('saving', true)).toBe('saving')
    expect(visibleSaveState('offline', true)).toBe('offline')
    expect(visibleSaveState('error', false)).toBe('error')
  })
})
