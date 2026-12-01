import { describe, expect, it } from 'vitest'
import { loadSession, mergeJoinRecords, removeSession, saveSession, sessionKey, type Session } from './session.ts'
import { createMemoryStorage, type KeyValueStorage } from './storage.ts'

const EVENT = '20261208-picb'
const session: Session = {
  eventId: EVENT,
  token: '00000000-0000-4000-8000-000000000001',
  registration: 'registered',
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

  it('이전 형식(v1)은 등록 완료로 읽는다', () => {
    const v1: Partial<Session> = { ...session }
    delete v1.registration
    const storage = createMemoryStorage({ [sessionKey(EVENT)]: JSON.stringify({ v: 1, ...v1 }) })
    expect(loadSession(storage, EVENT)).toEqual({ ...session, registration: 'registered' })
  })

  it('v2: 등록 상태와 실패 사유를 저장하고 읽는다. 알 수 없는 상태면 null', () => {
    const storage = createMemoryStorage()
    const failed: Session = { ...session, registration: 'failed', joinError: 'write_locked' }
    saveSession(storage, failed)
    expect(loadSession(storage, EVENT)).toEqual(failed)
    storage.setItem(sessionKey(EVENT), JSON.stringify({ ...session, v: 2, registration: 'unknown' }))
    expect(loadSession(storage, EVENT)).toBeNull()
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

describe('join 기록 병합', () => {
  const T1 = '2026-12-08T10:30:00.000Z'
  const T2 = '2026-12-08T10:40:00.000Z'
  it('제품별: 안 보낸 변경 > 한쪽에만 있는 기록 > updatedAt이 늦은 쪽, 초안은 서버에 밀린다', () => {
    const merged = mergeJoinRecords(
      {
        a: { productId: 'a', rating: 1, tags: [], memo: '서버', updatedAt: T1 },
        b: { productId: 'b', rating: 1, tags: [], memo: '서버', updatedAt: T2 },
        c: { productId: 'c', rating: 1, tags: [], memo: '서버', updatedAt: T1 },
        d: { productId: 'd', rating: 2, tags: [], memo: '서버', updatedAt: T1 },
        e: { productId: 'e', rating: 2, tags: [], memo: '서버', updatedAt: T1 },
      },
      {
        a: { productId: 'a', rating: 3, tags: [], memo: '기기 ', updatedAt: T2 },
        b: { productId: 'b', rating: 3, tags: [], memo: '기기', updatedAt: T1 },
        c: { productId: 'c', tags: ['풀향'], memo: '초안' },
        e: { productId: 'e', rating: 3, tags: [], memo: '기기 원문 ' },
        f: { productId: 'f', tags: [], memo: '서버에 없음' },
      },
      {
        d: { action: 'saveRating', token: 't', eventId: 'x', productId: 'd', rating: 3, tags: ['고소함'], memo: '큐' },
        e: { action: 'saveRating', token: 't', eventId: 'x', productId: 'e', rating: 3, tags: [], memo: '기기 원문' },
      },
    )
    expect(merged.a?.memo).toBe('기기 ') // 기기 updatedAt이 늦음
    expect(merged.b?.memo).toBe('서버') // 서버 updatedAt이 늦음
    expect(merged.c?.memo).toBe('서버') // 기기 초안(updatedAt 없음)
    expect(merged.d).toEqual({ productId: 'd', rating: 3, tags: ['고소함'], memo: '큐' }) // 이전 방문에서 못 보낸 요청
    expect(merged.e?.memo).toBe('기기 원문 ') // 안 보낸 변경: 기기 기록(입력 원문)
    expect(merged.f?.memo).toBe('서버에 없음')
  })
})
