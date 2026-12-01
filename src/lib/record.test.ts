import { describe, expect, it } from 'vitest'
import { getEvent } from '../content/index.ts'
import type { TastingEvent } from '../content/index.ts'
import { createEmptyRecord, getCheckedIds, getProductGroup, getProgress, isChecked, type TastingRecords } from './record.ts'

const event = getEvent('20261208-picb') as TastingEvent

describe('체크 완료와 진행률', () => {
  it('선호가 있어야 체크 완료', () => {
    expect(isChecked(createEmptyRecord('trofico-4drops'))).toBe(false)
    expect(isChecked({ productId: 'trofico-4drops', rating: 1 })).toBe(true)
    expect(isChecked({ productId: 'trofico-4drops', rating: null })).toBe(false)
    expect(isChecked(undefined)).toBe(false)
  })

  it('태그와 메모만 있으면 미완료', () => {
    const records: TastingRecords = {
      'trofico-4drops': { productId: 'trofico-4drops', tags: ['풀향'], memo: '향이 좋다' },
    }
    expect(getProgress(event, records).done).toBe(0)
  })

  it('빈 기록은 0/6, 묶음별 0/3', () => {
    const p = getProgress(event, {})
    expect(p).toEqual({ done: 0, total: 6, groups: { oil: { done: 0, total: 3 }, balsamic: { done: 0, total: 3 } } })
  })

  it('맵과 배열 입력 모두 집계', () => {
    const list = [
      { productId: 'trofico-4drops', rating: 3 as const },
      { productId: 'vassilakis-mg200', rating: 2 as const },
      { productId: 'castelli-white', rating: 1 as const },
    ]
    const map: TastingRecords = Object.fromEntries(list.map((r) => [r.productId, { ...r, tags: [], memo: '' }]))
    for (const input of [list, map]) {
      const p = getProgress(event, input)
      expect(p.done).toBe(3)
      expect(p.groups.oil).toEqual({ done: 2, total: 3 })
      expect(p.groups.balsamic).toEqual({ done: 1, total: 3 })
    }
  })

  it('회차에 없는 제품 기록은 진행률에 넣지 않음', () => {
    expect(getCheckedIds([{ productId: 'unknown', rating: 3 }]).size).toBe(1)
    expect(getProgress(event, [{ productId: 'unknown', rating: 3 }]).done).toBe(0)
  })

  it('제품 묶음 조회', () => {
    expect(getProductGroup(event, 'vassilakis-eg200')).toBe('oil')
    expect(getProductGroup(event, 'castelli-dark')).toBe('balsamic')
    expect(getProductGroup(event, 'unknown')).toBeUndefined()
  })
})
