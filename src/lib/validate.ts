// 입력 검증. apps-script/Code.gs cleanName_, cleanPhone_, cleanMemo_, cleanTags_와 같은 규칙
// 실패 시 사유 코드만 반환한다. 화면 문구는 src/content가 담당한다

import { getFlavorTags } from '../content/index.ts'
import type { FlavorTag, ProductGroup, ProductId, Rating, TastingEvent } from '../content/index.ts'
import { getProductGroup } from './record.ts'

export const NAME_MAX = 20
export const MEMO_MAX = 60
export const TAGS_MAX = 3

export type NameError = 'name_required' | 'name_too_long' | 'name_invalid'
export type PhoneError = 'phone_required' | 'phone_invalid'
export type ConsentError = 'consent_required'
export type MemoError = 'memo_invalid' | 'memo_too_long'
export type TagsError = 'tags_invalid' | 'tags_too_many' | 'tag_not_allowed' | 'tag_duplicate'
export type RatingError = 'rating_invalid'
export type ProductError = 'product_unknown'

export type Validation<T, E extends string> = { ok: true; value: T } | { ok: false; error: E }

const pass = <T>(value: T): { ok: true; value: T } => ({ ok: true, value })
const fail = <E extends string>(error: E): { ok: false; error: E } => ({ ok: false, error })

/** 글자 수 (코드 포인트 기준. 이모지 하나가 1자) */
export function charLength(s: string): number {
  return Array.from(s).length
}

/** 제어 문자 제거. keepNewline이면 \n(U+000A)은 남긴다 */
function stripControls(s: string, keepNewline: boolean): string {
  let out = ''
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0
    const isControl = code <= 0x1f || code === 0x7f
    if (!isControl || (keepNewline && code === 0x0a)) out += ch
  }
  return out
}

/**
 * 보이지 않는 서식 문자: 방향 제어(U+202A~202E, U+2066~2069, U+200E, U+200F), 폭 없는 문자(U+200B~200D, U+2060, U+FEFF)
 * Code.gs INVISIBLE_FORMAT_CHARS와 같다. 메모는 이모지 결합(U+200D)만 남긴다
 */
const INVISIBLE_FORMAT_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g
const INVISIBLE_FORMAT_CHARS_EXCEPT_ZWJ = /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g

/** 이름 첫 글자로 쓸 수 없는 문자 (내려받은 명단을 엑셀에서 열 때 수식으로 실행되지 않게) */
const NAME_FORBIDDEN_START = /^[=+\-@]/

/** 이름 정규화: NFC, 제어 문자와 보이지 않는 서식 문자 제거, 앞뒤 공백 제거 */
export function normalizeName(value: string): string {
  return stripControls(value.normalize('NFC'), false).replace(INVISIBLE_FORMAT_CHARS, '').trim()
}

/** 이름: 정규화 후 1~20자, =, +, -, @ 로 시작하면 안 됨 */
export function validateName(value: unknown): Validation<string, NameError> {
  if (typeof value !== 'string') return fail('name_required')
  const name = normalizeName(value)
  const len = charLength(name)
  if (len < 1) return fail('name_required')
  if (len > NAME_MAX) return fail('name_too_long')
  if (NAME_FORBIDDEN_START.test(name)) return fail('name_invalid')
  return pass(name)
}

/** 전화번호에서 숫자만 남긴다 */
export function phoneDigits(value: string): string {
  return value.replace(/\D/g, '')
}

/** 전화번호: 숫자만 남겨 10~11자리, 010으로 시작. 성공 값은 숫자 문자열 */
export function validatePhone(value: unknown): Validation<string, PhoneError> {
  if (typeof value !== 'string') return fail('phone_required')
  const digits = phoneDigits(value)
  if (digits === '') return fail('phone_required')
  if (!/^010\d{7,8}$/.test(digits)) return fail('phone_invalid')
  return pass(digits)
}

/**
 * 전화번호 표시 형식 (입력 중 자동 하이픈용). 숫자는 최대 11자리까지만 남긴다
 * 예: 010 → 010, 0100000 → 010-0000, 0100000000 → 010-000-0000, 01000000000 → 010-0000-0000
 */
export function formatPhone(value: string): string {
  const d = phoneDigits(value).slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
}

/** 입장 동의: 개인정보 수집 동의는 반드시 true */
export function validateConsent(value: unknown): Validation<true, ConsentError> {
  return value === true ? pass(true) : fail('consent_required')
}

export interface JoinFields {
  name: string
  /** 숫자만 */
  phone: string
}

export type JoinErrors = Partial<{ name: NameError; phone: PhoneError; consent: ConsentError }>

/** 입장 폼 전체 검증. 실패하면 항목별 사유 코드 */
export function validateJoin(input: {
  name: unknown
  phone: unknown
  consentPrivacy: unknown
}): { ok: true; value: JoinFields } | { ok: false; errors: JoinErrors } {
  const name = validateName(input.name)
  const phone = validatePhone(input.phone)
  const consent = validateConsent(input.consentPrivacy)
  if (name.ok && phone.ok && consent.ok) return { ok: true, value: { name: name.value, phone: phone.value } }
  const errors: JoinErrors = {}
  if (!name.ok) errors.name = name.error
  if (!phone.ok) errors.phone = phone.error
  if (!consent.ok) errors.consent = consent.error
  return { ok: false, errors }
}

/** 참석자 토큰(participants.id) 형식: UUID. Code.gs TOKEN_PATTERN과 같다 (대소문자 무관) */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

/** 메모 정규화: NFC, 줄바꿈 통일(\n), 줄바꿈 외 제어 문자와 보이지 않는 서식 문자(U+200D 제외) 제거, 앞뒤 공백 제거 */
export function normalizeMemo(value: string): string {
  return stripControls(value.normalize('NFC').replace(/\r\n?/g, '\n'), true)
    .replace(INVISIBLE_FORMAT_CHARS_EXCEPT_ZWJ, '')
    .trim()
}

/** 메모: 정규화 후 최대 60자. 빈 문자열, undefined, null은 빈 메모 */
export function validateMemo(value: unknown): Validation<string, MemoError> {
  if (value === undefined || value === null) return pass('')
  if (typeof value !== 'string') return fail('memo_invalid')
  const memo = normalizeMemo(value)
  if (charLength(memo) > MEMO_MAX) return fail('memo_too_long')
  return pass(memo)
}

/** 향미 태그: 묶음별 허용 목록, 최대 3개, 중복 불가. 순서는 입력 그대로 */
export function validateTags(value: unknown, group: ProductGroup): Validation<FlavorTag[], TagsError> {
  if (value === undefined || value === null) return pass([])
  if (!Array.isArray(value)) return fail('tags_invalid')
  if (value.length > TAGS_MAX) return fail('tags_too_many')
  const allowed: readonly string[] = getFlavorTags(group)
  const seen = new Set<string>()
  for (const tag of value as unknown[]) {
    if (typeof tag !== 'string' || !allowed.includes(tag)) return fail('tag_not_allowed')
    if (seen.has(tag)) return fail('tag_duplicate')
    seen.add(tag)
  }
  return pass([...(value as FlavorTag[])])
}

export function isRating(value: unknown): value is Rating {
  return value === 1 || value === 2 || value === 3
}

export function validateRating(value: unknown): Validation<Rating, RatingError> {
  return isRating(value) ? pass(value) : fail('rating_invalid')
}

export interface RatingFields {
  productId: ProductId
  rating: Rating
  tags: FlavorTag[]
  memo: string
}

export type RatingInputError = ProductError | RatingError | TagsError | MemoError

/** saveRating 입력 검증 (서버와 같은 순서: 제품, 선호, 태그, 메모). 성공 값은 정규화된 값 */
export function validateRatingInput(
  event: Pick<TastingEvent, 'groups'>,
  input: { productId: unknown; rating: unknown; tags?: unknown; memo?: unknown },
): Validation<RatingFields, RatingInputError> {
  if (typeof input.productId !== 'string') return fail('product_unknown')
  const group = getProductGroup(event, input.productId)
  if (!group) return fail('product_unknown')
  const rating = validateRating(input.rating)
  if (!rating.ok) return rating
  const tags = validateTags(input.tags, group)
  if (!tags.ok) return tags
  const memo = validateMemo(input.memo)
  if (!memo.ok) return memo
  return pass({ productId: input.productId, rating: rating.value, tags: tags.value, memo: memo.value })
}

/**
 * 번호 입력의 한 번 편집 결과 (자동 하이픈 입력용)
 * 하이픈 바로 뒤에서 지우기를 누르면 하이픈만 지워져 형식이 그대로 돌아오므로, 그때는 하이픈 앞 숫자를 지운다
 * prev: 직전 표시 값, raw: 브라우저가 넘긴 값, caret: raw 기준 커서 위치
 * 반환: 새 표시 값과, 그 값에서 커서 앞에 와야 할 숫자 개수
 */
export function editPhone(prev: string, raw: string, caret: number): { value: string; digitsBeforeCaret: number } {
  let digits = phoneDigits(raw)
  let before = phoneDigits(raw.slice(0, caret)).length
  const onlySeparatorRemoved = raw.length < prev.length && digits === phoneDigits(prev)
  if (onlySeparatorRemoved && before > 0) {
    digits = digits.slice(0, before - 1) + digits.slice(before)
    before -= 1
  }
  const value = formatPhone(digits)
  return { value, digitsBeforeCaret: Math.min(before, phoneDigits(value).length) }
}

/** 표시 값에서 숫자 n개 뒤의 문자 위치 (커서 복원용). n이 0이면 0 */
export function caretAfterDigits(formatted: string, n: number): number {
  if (n <= 0) return 0
  let seen = 0
  for (let i = 0; i < formatted.length; i += 1) {
    if (/\d/.test(formatted[i] ?? '')) seen += 1
    if (seen === n) return i + 1
  }
  return formatted.length
}
