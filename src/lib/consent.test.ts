import { describe, expect, it } from 'vitest'
import { getConsentRowState, getKstMonthDay } from './consent.ts'

describe('getConsentRowState', () => {
  it('등록 완료, 등록 중이면 바꿀 수 있다', () => {
    expect(getConsentRowState({ registration: 'registered' }, false)).toEqual({ kind: 'editable', rejected: false })
    expect(getConsentRowState({ registration: 'pending' }, false)).toEqual({ kind: 'editable', rejected: false })
  })

  it('등록 실패면 숨긴다 (쓰기 잠금이어도)', () => {
    expect(getConsentRowState({ registration: 'failed' }, false)).toEqual({ kind: 'hidden' })
    expect(getConsentRowState({ registration: 'failed', consentError: 'write_locked' }, true)).toEqual({ kind: 'hidden' })
  })

  it('기기 시계로 잠겼거나 서버가 write_locked로 거부했으면 잠금', () => {
    expect(getConsentRowState({ registration: 'registered' }, true)).toEqual({ kind: 'locked' })
    expect(getConsentRowState({ registration: 'registered', consentError: 'write_locked' }, false)).toEqual({ kind: 'locked' })
  })

  it('그 밖의 거부는 바꿀 수 있게 두고 거부를 알린다', () => {
    expect(getConsentRowState({ registration: 'registered', consentError: 'invalid_input' }, false)).toEqual({
      kind: 'editable',
      rejected: true,
    })
  })
})

describe('getKstMonthDay', () => {
  it('한국 시간 기준 월, 일', () => {
    expect(getKstMonthDay('2026-12-15T23:59:59+09:00')).toEqual({ month: 12, day: 15 })
    // UTC로는 15일이지만 한국 시간으로는 16일
    expect(getKstMonthDay('2026-12-15T16:00:00Z')).toEqual({ month: 12, day: 16 })
  })

  it('읽을 수 없으면 null', () => {
    expect(getKstMonthDay('')).toBeNull()
    expect(getKstMonthDay('not a date')).toBeNull()
  })
})
