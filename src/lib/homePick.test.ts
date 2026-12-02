import { describe, expect, it } from 'vitest'
import {
  countUnrated,
  getActiveHomePick,
  getHomePickState,
  isAllRated,
  isHomePickCandidate,
  resolveHomePick,
} from './homePick.ts'
import type { TastingRecords } from './record.ts'

const ORDER = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

function rated(ids: readonly string[]): TastingRecords {
  return Object.fromEntries(ids.map((id) => [id, { productId: id, rating: 2 as const, tags: [], memo: '' }]))
}

const ALL = rated(ORDER)
const FIVE = rated(ORDER.slice(0, 5))

describe('isAllRated, countUnrated', () => {
  it('6종 모두 선호가 있어야 완료. 태그, 메모만 있는 초안은 기록 전', () => {
    expect(isAllRated(ORDER, ALL)).toBe(true)
    expect(isAllRated(ORDER, FIVE)).toBe(false)
    expect(countUnrated(ORDER, FIVE)).toBe(1)
    const draft: TastingRecords = { ...FIVE, 'castelli-dark': { productId: 'castelli-dark', tags: ['단맛'], memo: '진해요' } }
    expect(isAllRated(ORDER, draft)).toBe(false)
    expect(isAllRated([], {})).toBe(false)
  })
})

describe('isHomePickCandidate, resolveHomePick', () => {
  it('회차 제품 ID만 고를 수 있다', () => {
    expect(isHomePickCandidate(ORDER, 'valeri-dark')).toBe(true)
    expect(isHomePickCandidate(ORDER, 'other')).toBe(false)
    expect(isHomePickCandidate(ORDER, null)).toBe(false)
    expect(resolveHomePick(ORDER, 'castelli-white')).toBe('castelli-white')
    expect(resolveHomePick(ORDER, 'other')).toBeNull()
    expect(resolveHomePick(ORDER, undefined)).toBeNull()
  })
})

describe('getHomePickState', () => {
  it('6종 기록 뒤 고를 수 있다', () => {
    expect(getHomePickState(ORDER, { registration: 'registered', records: ALL }, false)).toEqual({
      kind: 'open',
      pick: null,
      rejected: false,
    })
    expect(getHomePickState(ORDER, { registration: 'pending', records: ALL, homePick: 'valeri-dark' }, false)).toEqual({
      kind: 'open',
      pick: 'valeri-dark',
      rejected: false,
    })
  })

  it('6종 기록 전이면 남은 병 수와 함께 기다림', () => {
    expect(getHomePickState(ORDER, { registration: 'registered', records: FIVE }, false)).toEqual({
      kind: 'waiting',
      remaining: 1,
      pick: null,
    })
  })

  it('고른 뒤 기록이 6종 미만이 되면 값은 지우지 않고 기다림(잠김)으로 돌려준다', () => {
    expect(getHomePickState(ORDER, { registration: 'registered', records: FIVE, homePick: 'valeri-dark' }, false)).toEqual({
      kind: 'waiting',
      remaining: 1,
      pick: 'valeri-dark',
    })
  })

  it('등록 실패면 숨기고, 쓰기 잠금(기기 시계 또는 서버 거부)이면 고른 병만 보여 준다', () => {
    expect(getHomePickState(ORDER, { registration: 'failed', records: ALL, homePick: 'valeri-dark' }, true)).toEqual({ kind: 'hidden' })
    expect(getHomePickState(ORDER, { registration: 'registered', records: ALL, homePick: 'valeri-dark' }, true)).toEqual({
      kind: 'locked',
      pick: 'valeri-dark',
    })
    expect(getHomePickState(ORDER, { registration: 'registered', records: FIVE, homePickError: 'write_locked' }, false)).toEqual({
      kind: 'locked',
      pick: null,
    })
  })

  it('그 밖의 거부는 고를 수 있게 두고 거부를 알린다. 회차 밖의 값은 고르지 않은 것으로', () => {
    expect(
      getHomePickState(ORDER, { registration: 'registered', records: ALL, homePick: 'other', homePickError: 'invalid_input' }, false),
    ).toEqual({ kind: 'open', pick: null, rejected: true })
  })
})

describe('getActiveHomePick', () => {
  it('6종 기록 + 고른 병이 있을 때만 카드와 구매 링크에 쓴다', () => {
    expect(getActiveHomePick(ORDER, { records: ALL, homePick: 'castelli-dark' })).toBe('castelli-dark')
    expect(getActiveHomePick(ORDER, { records: ALL })).toBeNull()
    expect(getActiveHomePick(ORDER, { records: FIVE, homePick: 'castelli-dark' })).toBeNull()
  })
})
