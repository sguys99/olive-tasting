import { describe, expect, it } from 'vitest'
import { loadSession, removeSession, saveSession, sessionKey, type Session } from './session.ts'
import { createMemoryStorage, type KeyValueStorage } from './storage.ts'

const EVENT = '20261208-picb'
const session: Session = {
  eventId: EVENT,
  token: '00000000-0000-4000-8000-000000000001',
  consentSms: false,
  records: {
    'trofico-4drops': { productId: 'trofico-4drops', rating: 3, tags: ['풀향'], memo: '좋아요', updatedAt: '2026-12-08T10:31:00.000Z' },
    'valeri-dark': { productId: 'valeri-dark', tags: ['단맛'], memo: '' },
  },
  savedAt: '2026-12-08T10:31:00.000Z',
}

describe('세션', () => {
  it('저장하고 그대로 읽는다. 이름, 전화번호 필드는 없다', () => {
    const storage = createMemoryStorage()
    expect(saveSession(storage, session)).toBe(true)
    expect(loadSession(storage, EVENT)).toEqual(session)
    const raw = storage.getItem(sessionKey(EVENT)) ?? ''
    expect(raw).not.toMatch(/name|phone/)
  })

  it('회차별로 따로', () => {
    const storage = createMemoryStorage()
    saveSession(storage, session)
    expect(loadSession(storage, '20270112-other')).toBeNull()
    removeSession(storage, EVENT)
    expect(loadSession(storage, EVENT)).toBeNull()
  })

  it.each([
    ['JSON 손상', '{"v":1,"token":'],
    ['배열', '[]'],
    ['버전 다름', JSON.stringify({ ...session, v: 99 })],
    ['토큰 없음', JSON.stringify({ ...session, v: 1, token: '' })],
    ['동의 값 형식 오류', JSON.stringify({ ...session, v: 1, consentSms: 'yes' })],
    ['다른 회차 값', JSON.stringify({ ...session, v: 1, eventId: 'other' })],
  ])('%s면 빈 세션(null)', (_label, raw) => {
    const storage = createMemoryStorage({ [sessionKey(EVENT)]: raw })
    expect(loadSession(storage, EVENT)).toBeNull()
  })

  it('손상된 기록만 버리고 나머지는 살린다', () => {
    const raw = JSON.stringify({
      v: 1,
      ...session,
      records: {
        'trofico-4drops': session.records['trofico-4drops'],
        'vassilakis-mg200': { productId: 'vassilakis-mg200', rating: 7, tags: [], memo: '' },
        'castelli-dark': { productId: 'castelli-dark', rating: 2, tags: 'x', memo: '' },
        'not-in-event': { productId: 'not-in-event', rating: 2, tags: [], memo: '' },
        'castelli-white': { productId: 'valeri-dark', rating: 2, tags: [], memo: '' },
      },
    })
    const storage = createMemoryStorage({ [sessionKey(EVENT)]: raw })
    expect(Object.keys(loadSession(storage, EVENT)?.records ?? {})).toEqual(['trofico-4drops'])
  })

  it('저장소 접근이 예외를 던져도 안전하게 실패', () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      removeItem: () => {
        throw new Error('SecurityError')
      },
    }
    expect(loadSession(broken, EVENT)).toBeNull()
    expect(saveSession(broken, session)).toBe(false)
    expect(() => removeSession(broken, EVENT)).not.toThrow()
  })
})
