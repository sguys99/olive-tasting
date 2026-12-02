import { describe, expect, it } from 'vitest'
import { getFavoriteIds, getRecordEntries, getSwitchNotice, summarizeRatings } from './myRecords.ts'
import type { TastingRecords } from './record.ts'

const EVENT = {
  order: ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark'],
}

const RECORDS: TastingRecords = {
  'castelli-dark': { productId: 'castelli-dark', rating: 3, tags: [], memo: '' },
  'trofico-4drops': { productId: 'trofico-4drops', rating: 3, tags: ['풀향'], memo: '맵다' },
  'vassilakis-mg200': { productId: 'vassilakis-mg200', rating: 1, tags: [], memo: '' },
  // 향미만 고른 초안: 기록 전으로 본다
  'valeri-dark': { productId: 'valeri-dark', tags: ['단맛'], memo: '' },
  // 회차 순서에 없는 제품은 세지 않는다
  'other-product': { productId: 'other-product', rating: 2, tags: [], memo: '' },
}

describe('summarizeRatings', () => {
  it('선호를 고른 병 수와 단계별 수를 센다', () => {
    expect(summarizeRatings(EVENT, RECORDS)).toEqual({ done: 3, total: 6, counts: { 3: 2, 2: 0, 1: 1 } })
  })

  it('기록이 없으면 모두 0', () => {
    expect(summarizeRatings(EVENT, {})).toEqual({ done: 0, total: 6, counts: { 1: 0, 2: 0, 3: 0 } })
  })
})

describe('getFavoriteIds', () => {
  it('매우 좋음을 고른 병만 시음 순서대로', () => {
    expect(getFavoriteIds(EVENT, RECORDS)).toEqual(['trofico-4drops', 'castelli-dark'])
  })

  it('없으면 빈 배열', () => {
    expect(getFavoriteIds(EVENT, { 'vassilakis-mg200': { productId: 'vassilakis-mg200', rating: 1, tags: [], memo: '' } })).toEqual([])
  })
})

describe('getRecordEntries', () => {
  it('시음 순서대로 6종 모두, 선호 없는 병은 record null', () => {
    const entries = getRecordEntries(EVENT, RECORDS)
    expect(entries.map((e) => e.productId)).toEqual(EVENT.order)
    expect(entries.map((e) => e.record?.rating ?? null)).toEqual([3, 1, null, null, null, 3])
    expect(entries[0]?.record).toBe(RECORDS['trofico-4drops'])
  })
})

describe('getSwitchNotice', () => {
  const base = { registration: 'registered' as const, pending: 0, done: 3, online: true }

  it('보낼 기록이 없으면 기본 안내만', () => {
    expect(getSwitchNotice(base)).toBe('none')
    expect(getSwitchNotice({ ...base, registration: 'pending' })).toBe('none')
  })

  it('보내는 중이면 연결 상태에 따라 기다리거나(sending) 큐에 맡긴다(offline)', () => {
    expect(getSwitchNotice({ ...base, pending: 2 })).toBe('sending')
    expect(getSwitchNotice({ ...base, registration: 'pending', pending: 1 })).toBe('sending')
    expect(getSwitchNotice({ ...base, pending: 2, online: false })).toBe('offline')
  })

  it('등록 실패면 기록이 있을 때 지워진다고 알린다', () => {
    expect(getSwitchNotice({ ...base, registration: 'failed', pending: 1 })).toBe('unsaved')
    expect(getSwitchNotice({ ...base, registration: 'failed', pending: 0, done: 2 })).toBe('unsaved')
    expect(getSwitchNotice({ ...base, registration: 'failed', pending: 0, done: 0 })).toBe('none')
  })
})
