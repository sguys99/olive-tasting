import { describe, expect, it } from 'vitest'
import { getEvent } from '../content/index.ts'
import type { TastingEvent } from '../content/index.ts'
import {
  caretAfterDigits,
  charLength,
  editPhone,
  formatPhone,
  validateJoin,
  validateMemo,
  validateName,
  validatePhone,
  validateRating,
  validateRatingInput,
  validateTags,
} from './validate.ts'

const event = getEvent('20261208-picb') as TastingEvent

describe('이름', () => {
  it('앞뒤 공백 제거', () => {
    expect(validateName('  홍길동 ')).toEqual({ ok: true, value: '홍길동' })
  })

  it('빈 값, 공백만, 문자열 아님은 name_required', () => {
    expect(validateName('')).toEqual({ ok: false, error: 'name_required' })
    expect(validateName('   ')).toEqual({ ok: false, error: 'name_required' })
    expect(validateName(undefined)).toEqual({ ok: false, error: 'name_required' })
  })

  it('19, 20자 허용, 21자 거부', () => {
    expect(validateName('가'.repeat(19)).ok).toBe(true)
    expect(validateName('가'.repeat(20)).ok).toBe(true)
    expect(validateName('가'.repeat(21))).toEqual({ ok: false, error: 'name_too_long' })
  })

  it('이모지는 코드 포인트 하나를 1자로 셈', () => {
    const emoji = '😀'.repeat(20)
    expect(emoji.length).toBe(40)
    expect(charLength(emoji)).toBe(20)
    expect(validateName(emoji).ok).toBe(true)
    expect(validateName(emoji + '😀')).toEqual({ ok: false, error: 'name_too_long' })
  })

  it('제어 문자 제거, NFC 정규화', () => {
    expect(validateName('홍\u0000길\t동\n')).toEqual({ ok: true, value: '홍길동' })
    // 한글 자모 분리형(NFD) → 완성형
    const nfd = '홍길동'.normalize('NFD')
    expect(nfd.length).toBeGreaterThan(3)
    expect(validateName(nfd)).toEqual({ ok: true, value: '홍길동' })
  })

  it('=, +, -, @ 로 시작하면 name_invalid (탭, CR, 앞 공백을 지운 뒤 판정)', () => {
    for (const name of ['=홍길동', '+홍길동', '-홍길동', '@홍길동', '\t=홍길동', '\r+홍길동', ' @홍길동', '\u200B=홍길동']) {
      expect(validateName(name)).toEqual({ ok: false, error: 'name_invalid' })
    }
    // 가운데나 끝에 오는 기호는 허용
    expect(validateName('홍-길동')).toEqual({ ok: true, value: '홍-길동' })
    expect(validateName('홍길동@')).toEqual({ ok: true, value: '홍길동@' })
  })

  it('방향 제어 문자와 폭 없는 문자 제거', () => {
    expect(validateName('\u202E홍길\u200B동\u2066\u2069\u200E\u200F\u200C\u200D\u2060\uFEFF')).toEqual({
      ok: true,
      value: '홍길동',
    })
  })
})

describe('전화번호', () => {
  it('하이픈, 공백을 빼고 숫자만 반환', () => {
    expect(validatePhone('010-0000-0000')).toEqual({ ok: true, value: '01000000000' })
    expect(validatePhone(' 010 0000 0000 ')).toEqual({ ok: true, value: '01000000000' })
    expect(validatePhone('010.000.0000')).toEqual({ ok: true, value: '0100000000' })
  })

  it('10, 11자리 허용, 9, 12자리 거부', () => {
    expect(validatePhone('0100000000').ok).toBe(true)
    expect(validatePhone('01000000000').ok).toBe(true)
    expect(validatePhone('010000000')).toEqual({ ok: false, error: 'phone_invalid' })
    expect(validatePhone('010000000000')).toEqual({ ok: false, error: 'phone_invalid' })
  })

  it('010이 아니면 거부', () => {
    expect(validatePhone('011-000-0000')).toEqual({ ok: false, error: 'phone_invalid' })
    expect(validatePhone('02-0000-0000')).toEqual({ ok: false, error: 'phone_invalid' })
  })

  it('숫자가 없으면 phone_required', () => {
    expect(validatePhone('')).toEqual({ ok: false, error: 'phone_required' })
    expect(validatePhone(' - ')).toEqual({ ok: false, error: 'phone_required' })
  })
})

describe('전화번호 표시 형식', () => {
  it.each([
    ['', ''],
    ['01', '01'],
    ['010', '010'],
    ['0100', '010-0'],
    ['0100000', '010-0000'],
    ['01000000', '010-0000-0'],
    ['0100000000', '010-000-0000'],
    ['01000000000', '010-0000-0000'],
    ['010-0000-0000', '010-0000-0000'],
    ['010 0000 00001', '010-0000-0000'],
  ])('%s → %s', (input, expected) => {
    expect(formatPhone(input)).toBe(expected)
  })
})

describe('입장 폼', () => {
  it('모두 맞으면 정규화된 값', () => {
    expect(validateJoin({ name: ' 홍길동', phone: '010-0000-0000', consentPrivacy: true })).toEqual({
      ok: true,
      value: { name: '홍길동', phone: '01000000000' },
    })
  })

  it('항목별 사유 코드', () => {
    expect(validateJoin({ name: '', phone: '011-0000-0000', consentPrivacy: false })).toEqual({
      ok: false,
      errors: { name: 'name_required', phone: 'phone_invalid', consent: 'consent_required' },
    })
  })
})

describe('메모', () => {
  it('없으면 빈 메모', () => {
    expect(validateMemo(undefined)).toEqual({ ok: true, value: '' })
    expect(validateMemo('')).toEqual({ ok: true, value: '' })
  })

  it('trim 후 60자 허용, 61자 거부', () => {
    expect(validateMemo(`  ${'가'.repeat(60)}  `)).toEqual({ ok: true, value: '가'.repeat(60) })
    expect(validateMemo('가'.repeat(61))).toEqual({ ok: false, error: 'memo_too_long' })
  })

  it('이모지 60개 허용', () => {
    expect(validateMemo('🫒'.repeat(60)).ok).toBe(true)
    expect(validateMemo('🫒'.repeat(61)).ok).toBe(false)
  })

  it('줄바꿈은 \\n으로 통일해 남기고 다른 제어 문자는 제거', () => {
    expect(validateMemo('첫 줄\r\n둘째\t줄\u0007')).toEqual({ ok: true, value: '첫 줄\n둘째줄' })
  })

  it('방향 제어 문자와 폭 없는 문자 제거, 이모지 결합(U+200D)은 유지, 수식 모양은 그대로 둔다', () => {
    expect(validateMemo('\u202E고소\u200B함\u2066\u2069\uFEFF')).toEqual({ ok: true, value: '고소함' })
    expect(validateMemo('👨\u200D👩\u200D👧')).toEqual({ ok: true, value: '👨\u200D👩\u200D👧' })
    expect(validateMemo('=맛있음')).toEqual({ ok: true, value: '=맛있음' })
  })

  it('문자열이 아니면 memo_invalid', () => {
    expect(validateMemo(42)).toEqual({ ok: false, error: 'memo_invalid' })
  })
})

describe('향미 태그', () => {
  it('허용 목록 안에서 최대 3개, 순서 유지', () => {
    expect(validateTags(['매운맛', '풀향', '쓴맛'], 'oil')).toEqual({ ok: true, value: ['매운맛', '풀향', '쓴맛'] })
    expect(validateTags([], 'oil')).toEqual({ ok: true, value: [] })
    expect(validateTags(undefined, 'oil')).toEqual({ ok: true, value: [] })
  })

  it('4개는 거부', () => {
    expect(validateTags(['풀향', '과일향', '고소함', '쓴맛'], 'oil')).toEqual({ ok: false, error: 'tags_too_many' })
  })

  it('다른 묶음 태그는 거부', () => {
    expect(validateTags(['단맛'], 'oil')).toEqual({ ok: false, error: 'tag_not_allowed' })
    expect(validateTags(['풀향'], 'balsamic')).toEqual({ ok: false, error: 'tag_not_allowed' })
    // 과일향은 두 묶음 모두 허용
    expect(validateTags(['과일향'], 'balsamic').ok).toBe(true)
  })

  it('중복 거부', () => {
    expect(validateTags(['풀향', '풀향'], 'oil')).toEqual({ ok: false, error: 'tag_duplicate' })
  })

  it('배열이 아니면 tags_invalid', () => {
    expect(validateTags('풀향', 'oil')).toEqual({ ok: false, error: 'tags_invalid' })
  })
})

describe('선호', () => {
  it('1~3 정수만 허용', () => {
    for (const v of [1, 2, 3]) expect(validateRating(v).ok).toBe(true)
    for (const v of [0, 4, 2.5, '3', null, undefined]) expect(validateRating(v)).toEqual({ ok: false, error: 'rating_invalid' })
  })
})

describe('saveRating 입력', () => {
  it('정규화된 값을 반환', () => {
    expect(
      validateRatingInput(event, { productId: 'valeri-dark', rating: 3, tags: ['단맛', '숙성향'], memo: ' 진하다 ' }),
    ).toEqual({ ok: true, value: { productId: 'valeri-dark', rating: 3, tags: ['단맛', '숙성향'], memo: '진하다' } })
  })

  it('회차에 없는 제품은 product_unknown', () => {
    expect(validateRatingInput(event, { productId: 'unknown', rating: 3 })).toEqual({ ok: false, error: 'product_unknown' })
  })

  it('제품의 묶음 기준으로 태그 검증', () => {
    expect(validateRatingInput(event, { productId: 'valeri-dark', rating: 3, tags: ['풀향'] })).toEqual({
      ok: false,
      error: 'tag_not_allowed',
    })
  })

  it('선호가 없으면 rating_invalid', () => {
    expect(validateRatingInput(event, { productId: 'valeri-dark', rating: undefined })).toEqual({
      ok: false,
      error: 'rating_invalid',
    })
  })
})

describe('editPhone, caretAfterDigits', () => {
  it('숫자를 더하면 자동 하이픈', () => {
    expect(editPhone('010-000', '010-0000', 8)).toEqual({ value: '010-0000', digitsBeforeCaret: 7 })
    expect(editPhone('010-0000', '010-00001', 9)).toEqual({ value: '010-0000-1', digitsBeforeCaret: 8 })
  })
  it('하이픈 뒤에서 지우면 하이픈 앞 숫자를 지운다', () => {
    // '010-|0012'에서 지우기: 브라우저는 '0100012', 커서 3을 넘긴다
    expect(editPhone('010-0012', '0100012', 3)).toEqual({ value: '010-012', digitsBeforeCaret: 2 })
  })
  it('숫자가 아닌 글자와 11자리 초과는 버린다', () => {
    expect(editPhone('', '010a0000b0012 9', 15).value).toBe('010-0000-0012')
  })
  it('숫자 n개 뒤의 커서 위치', () => {
    expect(caretAfterDigits('010-0000-0012', 0)).toBe(0)
    expect(caretAfterDigits('010-0000-0012', 3)).toBe(3)
    expect(caretAfterDigits('010-0000-0012', 4)).toBe(5)
    expect(caretAfterDigits('010-0000-0012', 20)).toBe(13)
  })
})
