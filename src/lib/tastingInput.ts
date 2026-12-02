// 시음 기록 입력 규칙 (DESIGN.md 5.6~5.8, basic-plan 4.2)
// 선호는 해제 없이 바꾸기만, 향미 태그는 최대 3개, 메모는 60자(한글 조합 중에는 자르지 않음)
// 같은 값을 다시 누르면 "바뀐 것 없음"으로 돌려줘 전송하지 않게 한다 (연속 탭 중복 전송 방지)

import type { FlavorTag, Rating } from '../content/index.ts'
import type { TastingRecord } from './record.ts'
import { MEMO_MAX, TAGS_MAX, charLength } from './validate.ts'

/**
 * 선호 선택. 지금 값과 같으면 null(바뀐 것 없음). 다시 눌러도 해제하지 않는다 (5.6)
 */
export function pickRating(current: Rating | undefined, next: Rating): Rating | null {
  return current === next ? null : next
}

export type TagToggle =
  | { ok: true; tags: FlavorTag[] }
  /** tags_max: 이미 3개를 골라 더 고를 수 없음. 선택은 그대로 (토스트 "향미는 3개까지 고를 수 있습니다") */
  | { ok: false; reason: 'tags_max' }

/** 향미 태그 토글. 고른 태그는 빼고, 새 태그는 끝에 붙인다. 가득 차면 거부 */
export function toggleTag(tags: readonly FlavorTag[], tag: FlavorTag, max: number = TAGS_MAX): TagToggle {
  if (tags.includes(tag)) return { ok: true, tags: tags.filter((t) => t !== tag) }
  if (tags.length >= max) return { ok: false, reason: 'tags_max' }
  return { ok: true, tags: [...tags, tag] }
}

/** 태그가 가득 찼는지 (비선택 태그를 dim으로 그릴 때) */
export function isTagsFull(tags: readonly FlavorTag[], max: number = TAGS_MAX): boolean {
  return tags.length >= max
}

export interface RecordPatch {
  rating?: Rating
  tags?: FlavorTag[]
  memo?: string
}

function sameTags(a: readonly FlavorTag[], b: readonly FlavorTag[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i])
}

/**
 * 지금 기록과 비교해 실제로 바뀌는 항목만 남긴다. 바뀐 것이 없으면 null (보내지 않음)
 * 태그는 순서까지 같아야 같은 값으로 본다 (서버에 순서대로 저장)
 */
export function diffRecordPatch(record: Pick<TastingRecord, 'rating' | 'tags' | 'memo'> | undefined, patch: RecordPatch): RecordPatch | null {
  const out: RecordPatch = {}
  if (patch.rating !== undefined && patch.rating !== record?.rating) out.rating = patch.rating
  if (patch.tags !== undefined && !sameTags(record?.tags ?? [], patch.tags)) out.tags = [...patch.tags]
  if (patch.memo !== undefined && patch.memo !== (record?.memo ?? '')) out.memo = patch.memo
  return Object.keys(out).length > 0 ? out : null
}

type Segmenter = { segment(input: string): Iterable<{ segment: string }> }

let segmenter: Segmenter | null | undefined

/** 글자(grapheme) 나누기. Intl.Segmenter가 없는 브라우저(구형 삼성 인터넷 등)는 null → 코드 포인트로 대신한다 */
function getSegmenter(): Segmenter | null {
  if (segmenter !== undefined) return segmenter
  const Ctor = (Intl as { Segmenter?: new (locale: string, options: { granularity: 'grapheme' }) => Segmenter }).Segmenter
  segmenter = Ctor ? new Ctor('ko', { granularity: 'grapheme' }) : null
  return segmenter
}

/** 사람이 보는 글자 단위로 나눈다 (결합 이모지, 피부색 이모지는 한 글자) */
export function splitGraphemes(s: string): string[] {
  const seg = getSegmenter()
  return seg ? Array.from(seg.segment(s), (x) => x.segment) : Array.from(s)
}

/** 메모 글자 수 표시용 (n/60). 사람이 보는 글자 기준 */
export function memoLength(s: string): number {
  return splitGraphemes(s).length
}

/**
 * 메모를 60자에 맞춰 자른다 (조합이 끝난 뒤에만 부른다)
 * - 서버와 validateMemo는 코드 포인트로 세므로 코드 포인트 60을 넘지 않게 자른다
 * - 자르는 자리는 글자 경계. 결합 이모지를 반쪽으로 남기지 않는다
 * 한글 음절은 NFC에서 글자 하나가 코드 포인트 하나라 두 기준이 같다
 */
export function clampMemo(s: string, max: number = MEMO_MAX): string {
  if (charLength(s) <= max) return s
  let out = ''
  let used = 0
  for (const g of splitGraphemes(s)) {
    const len = charLength(g)
    if (used + len > max) break
    out += g
    used += len
  }
  return out
}

/** 테스트용: Intl.Segmenter가 없는 환경 흉내 (null) 또는 원래대로 (undefined) */
export function setSegmenterForTest(value: Segmenter | null | undefined): void {
  segmenter = value
}

/*
 * 한글 조합(IME) 입력 상태. 화면 훅(src/components/useImeText.ts)이 이벤트를 넘기고, 자를 시점과 저장할 값을 받는다
 * 브라우저마다 이벤트 순서가 다르다
 * - Chrome(안드로이드 포함): input(isComposing: true) → compositionend. 마지막 input 뒤에 끝난다
 * - Safari(iOS 포함): compositionend → input(isComposing: false). 끝난 뒤 input이 한 번 더 온다
 * 두 순서 모두 compositionend에서 한 번 자르고 저장하며, 뒤따르는 같은 값의 input은 저장하지 않는다
 */

export interface ImeTextState {
  /** 입력란에 보이는 값 (조합 중이면 60자를 넘을 수 있다) */
  value: string
  composing: boolean
  /** 마지막으로 저장을 요청한 값 */
  committed: string
  /** 마지막으로 반영한 바깥 값 (세션의 메모) */
  source: string
}

export type ImeTextEvent =
  | { type: 'change'; value: string; isComposing: boolean }
  | { type: 'compositionstart' }
  | { type: 'compositionend'; value: string }
  /** 조합 중 포커스를 잃음. compositionend가 오지 않는 브라우저 대비 */
  | { type: 'blur'; value: string }
  /** 바깥 값이 바뀜 (다른 기기 기록 복원 등) */
  | { type: 'external'; value: string }

export interface ImeTextStep {
  state: ImeTextState
  /** 저장할 값. 없으면 저장하지 않는다 */
  commit?: string
}

export function initImeText(value: string): ImeTextState {
  return { value, composing: false, committed: value, source: value }
}

function settle(state: ImeTextState, raw: string, max: number): ImeTextStep {
  const value = clampMemo(raw, max)
  const next: ImeTextState = { ...state, value, composing: false }
  if (value === state.committed) return { state: next }
  return { state: { ...next, committed: value }, commit: value }
}

export function reduceImeText(state: ImeTextState, event: ImeTextEvent, max: number = MEMO_MAX): ImeTextStep {
  switch (event.type) {
    case 'compositionstart':
      return { state: { ...state, composing: true } }
    case 'change':
      // 조합 중에는 자르지도 저장하지도 않는다 (자르면 조합 중인 글자가 깨지거나 두 번 들어간다)
      if (state.composing || event.isComposing) return { state: { ...state, value: event.value } }
      return settle(state, event.value, max)
    case 'compositionend':
      return settle(state, event.value, max)
    case 'blur':
      return state.composing ? settle(state, event.value, max) : { state }
    case 'external':
      if (event.value === state.source) return { state }
      // 조합 중에는 덮어쓰지 않는다. 조합이 끝난 뒤 다시 비교된다
      if (state.composing) return { state }
      if (event.value === state.committed) return { state: { ...state, source: event.value } }
      return { state: { value: event.value, composing: false, committed: event.value, source: event.value } }
  }
}
