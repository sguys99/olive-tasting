import { describe, expect, it } from 'vitest'
import { copy, getEvent } from '../content/index.ts'
import type { TastingEvent } from '../content/index.ts'
import {
  consentDetailLines,
  decideEntry,
  entryErrorMessages,
  firstInvalidField,
  lineupCounts,
  registrationNotice,
  type EntrySessionLike,
} from './entry.ts'
import type { TastingRecords } from './record.ts'
import { formatPhone, validateJoin } from './validate.ts'

const event = getEvent('20261208-picb') as TastingEvent
const TOKEN_A = '00000000-0000-4000-8000-000000000001'
const TOKEN_B = '00000000-0000-4000-8000-000000000002'

function session(patch: Partial<EntrySessionLike> = {}): EntrySessionLike {
  return { token: TOKEN_A, registration: 'pending', records: {}, ...patch }
}

const oneRated: TastingRecords = { 'trofico-4drops': { productId: 'trofico-4drops', rating: 3, tags: [], memo: '' } }
const draftOnly: TastingRecords = { 'trofico-4drops': { productId: 'trofico-4drops', tags: ['풀향'], memo: '' } }

describe('재방문 판정', () => {
  it('세션이 없으면 입장 폼', () => {
    expect(decideEntry(null)).toEqual({ kind: 'form' })
  })

  it('등록 중, 등록 완료면 시음 순서로 바로 이동', () => {
    expect(decideEntry(session({ registration: 'pending' })).kind).toBe('resume')
    expect(decideEntry(session({ registration: 'registered' })).kind).toBe('resume')
  })

  it('등록 실패면 입장 폼 (다시 입장 = 등록 재시도)', () => {
    expect(decideEntry(session({ registration: 'failed', joinError: 'invalid_input' }))).toEqual({ kind: 'form' })
  })

  it('기록한 병이 있을 때만 "이어서 열었습니다" 알림', () => {
    expect(decideEntry(session({ registration: 'registered', records: oneRated }))).toEqual({
      kind: 'resume',
      notice: 'resumed',
    })
    expect(decideEntry(session({ registration: 'registered', records: draftOnly }))).toEqual({
      kind: 'resume',
      notice: null,
    })
  })
})

describe('입장 폼 오류', () => {
  it('첫 오류 항목은 화면 순서(이름, 번호, 동의)', () => {
    expect(firstInvalidField({ consent: 'consent_required', phone: 'phone_invalid' })).toBe('phone')
    expect(firstInvalidField({ consent: 'consent_required' })).toBe('consent')
    expect(firstInvalidField({})).toBeNull()
  })

  it('검증 결과를 항목별 문구로 (가짜 값)', () => {
    const checked = validateJoin({ name: ' ', phone: '010-0000', consentPrivacy: false })
    expect(checked.ok).toBe(false)
    if (checked.ok) return
    expect(entryErrorMessages(checked.errors, copy.entry.errors)).toEqual({
      name: copy.entry.errors.nameRequired,
      phone: copy.entry.errors.phoneInvalid,
      consent: copy.entry.errors.consentRequired,
    })
    expect(firstInvalidField(checked.errors)).toBe('name')
  })

  it('번호가 비면 phoneRequired, 이름이 길면 nameTooLong', () => {
    const checked = validateJoin({ name: '홍'.repeat(21), phone: '', consentPrivacy: true })
    if (checked.ok) throw new Error('실패해야 함')
    const text = entryErrorMessages(checked.errors, copy.entry.errors)
    expect(text.name).toBe(copy.entry.errors.nameTooLong)
    expect(text.phone).toBe(copy.entry.errors.phoneRequired)
    expect(text.consent).toBeUndefined()
  })

  it('기호로 시작하는 이름은 nameInvalid', () => {
    const checked = validateJoin({ name: '=홍길동', phone: '010-0000-0000', consentPrivacy: true })
    if (checked.ok) throw new Error('실패해야 함')
    expect(entryErrorMessages(checked.errors, copy.entry.errors)).toEqual({ name: copy.entry.errors.nameInvalid })
  })

  it('자동 하이픈 값 그대로 통과 (홍길동, 010-0000-0000)', () => {
    const phone = formatPhone('01000000000')
    expect(phone).toBe('010-0000-0000')
    expect(validateJoin({ name: '홍길동', phone, consentPrivacy: true })).toEqual({
      ok: true,
      value: { name: '홍길동', phone: '01000000000' },
    })
  })
})

describe('등록 상태 변화 알림', () => {
  it('등록 중 → 완료, 토큰이 바뀌면 복원', () => {
    expect(registrationNotice(session(), session({ token: TOKEN_B, registration: 'registered' }))).toBe('restored')
  })

  it('같은 토큰으로 완료되면 알리지 않음 (신규 등록)', () => {
    expect(registrationNotice(session(), session({ registration: 'registered' }))).toBeNull()
  })

  it('실패는 쓰기 잠금과 그 밖으로 나눈다', () => {
    expect(registrationNotice(session(), session({ registration: 'failed', joinError: 'write_locked' }))).toBe('closed')
    expect(registrationNotice(session(), session({ registration: 'failed', joinError: 'invalid_input' }))).toBe('failed')
  })

  it('등록된 세션이 서버 쓰기 잠금으로 거부되면 한 번 locked (이미 잠긴 세션, 다른 사람 세션은 알리지 않음)', () => {
    const registered = session({ registration: 'registered' })
    expect(registrationNotice(registered, { ...registered, serverLocked: true })).toBe('locked')
    expect(registrationNotice({ ...registered, serverLocked: true }, { ...registered, serverLocked: true })).toBeNull()
    expect(registrationNotice(registered, { ...registered, token: TOKEN_B, serverLocked: true })).toBeNull()
  })

  it('처음 보는 세션, 같은 상태, 세션 없음은 null', () => {
    expect(registrationNotice(null, session({ registration: 'failed' }))).toBeNull()
    expect(registrationNotice(session(), session())).toBeNull()
    expect(registrationNotice(session(), null)).toBeNull()
  })
})

describe('한 줄 안내, 동의 상세', () => {
  it('묶음별 제품 수', () => {
    expect(lineupCounts(event)).toEqual({ oil: '3', balsamic: '3' })
  })

  it('값을 채우고, 빈 값 자리가 있는 줄은 뺀다', () => {
    const lines = ['수집 항목: 이름', '보유 기간: {retention}', '문의: {contact}', '{unknown} 그대로']
    expect(consentDetailLines(lines, { retention: '', contact: '  ' })).toEqual(['수집 항목: 이름', '{unknown} 그대로'])
    expect(consentDetailLines(lines, { retention: '행사 후 1년', contact: '경영지원' })).toEqual([
      '수집 항목: 이름',
      '보유 기간: 행사 후 1년',
      '문의: 경영지원',
      '{unknown} 그대로',
    ])
  })
})
