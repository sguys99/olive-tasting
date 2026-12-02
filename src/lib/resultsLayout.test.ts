import { describe, expect, it } from 'vitest'
import { completeReveal, LEGEND_GAP, placeLegend } from './resultsLayout.ts'

describe('이름표 위치 (placeLegend)', () => {
  const W = [70, 40, 40] // "매우 좋음 5", "좋음 5", "보통 2"

  it('각 이름표를 칸 시작점에 둔다', () => {
    // 5 / 5 / 2, 폭 300: 칸 시작 0, 125, 250
    expect(placeLegend([5, 5, 2], W, 300)).toEqual([0, 125, 250])
  })

  it('겹치면 오른쪽으로 민다 (앞 끝 + 12px)', () => {
    // 1 / 9 / 2: 둘째 칸 시작 25 → 0 + 70 + 12 = 82
    expect(placeLegend([1, 9, 2], W, 300)).toEqual([0, 70 + LEGEND_GAP, 250])
  })

  it('마지막이 줄 밖이면 오른쪽 끝에 붙이고 가운데를 당긴다', () => {
    // 6 / 5 / 1, 폭 220: 보통 시작 201.7 → 220 - 40 = 180, 좋음 시작 110 그대로
    const xs = placeLegend([6, 5, 1], W, 220)
    expect(xs?.[2]).toBe(180)
    expect(xs?.[1]).toBeCloseTo(110)
  })

  it('그래도 겹치면 null (왼쪽부터 차례로)', () => {
    expect(placeLegend([10, 1, 1], W, 160)).toBeNull()
  })

  it('0명 칸도 자리를 갖는다. 기록이 없으면 null', () => {
    const xs = placeLegend([0, 10, 2], W, 300)
    expect(xs?.[0]).toBe(0)
    expect(xs?.[1]).toBe(82)
    expect(placeLegend([0, 0, 0], W, 300)).toBeNull()
    expect(placeLegend([1, 1, 1], W, 0)).toBeNull()
  })
})

describe('공개 진행 (completeReveal)', () => {
  it('묶음의 마지막 병이 끝나면 그 묶음을 돌려준다', () => {
    let pending = { oil: ['a', 'b', 'c'], balsamic: ['d'] }
    let r = completeReveal(pending, 'b')
    expect(r.done).toBeNull()
    pending = r.pending as typeof pending
    r = completeReveal(pending, 'd')
    expect(r.done).toBe('balsamic')
    r = completeReveal(r.pending, 'a')
    r = completeReveal(r.pending, 'c')
    expect(r.done).toBe('oil')
    expect(r.pending).toEqual({})
  })

  it('기다리지 않는 병은 그대로', () => {
    const pending = { oil: ['a'] }
    expect(completeReveal(pending, 'z')).toEqual({ pending, done: null })
  })
})
