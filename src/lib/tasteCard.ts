// 집에서도 즐기고 싶은 한 병과 취향 카드의 순수 로직 (P2, 선택 4 A안, DESIGN.md 5.16, 7.4)
// 태그 문장, 카드 배치 값, 공유와 인앱 판정, 파일 이름, 현상 기록. 그리기(Canvas)와 화면은 src/components/card/
// 화면 문구는 호출하는 쪽이 넘긴다

import type { EventGroup, ProductId, Rating } from '../content/index.ts'
import type { TastingRecords } from './record.ts'

/* ---------- 태그 문장 ---------- */

/** 받침이 있으면 "과", 없으면 "와". 한글 음절이 아니면(영문, 숫자로 끝남) "와" */
export function josaWaGwa(word: string): '과' | '와' {
  const code = word.charCodeAt(word.length - 1)
  if (code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0) return '과'
  return '와'
}

/**
 * 받침이 있으면 "을", 없으면 "를" (고른 병 읽기 문장). 제품명이 숫자로 끝나는 경우(EG200)가 있어 숫자는 읽는 소리로 판단한다
 * 0(영, 십, 백, 천), 1, 3, 6, 7, 8은 받침 있음. 그 밖(영문, 빈 문자열)은 "를"
 */
export function josaEulReul(word: string): '을' | '를' {
  const last = word.charAt(word.length - 1)
  if (/[013678]/.test(last)) return '을'
  const code = last.charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0) return '을'
  return '를'
}

/** 병마다 카드 문장에 넣는 태그 수 */
export const TAGS_PER_BOTTLE = 2
/** 카드 문장의 태그 최대 수 */
export const MAX_SENTENCE_TAGS = 4

/** 카드 문장 후보: 병별 태그 묶음 (병 하나의 태그만 "과/와"로 잇기 위해 병 단위로 둔다) */
export type TagGroups = readonly (readonly string[])[]

/**
 * 카드 문장 후보 태그: 고른 병의 태그를 먼저, 이어서 같은 종류(오일은 오일, 발사믹은 발사믹) 병 중 선호가 높은 병(같으면 시음 순서)의 태그
 * 다른 종류의 향미가 고른 병을 묘사하는 문장으로 읽히지 않게 종류 밖 병은 넣지 않는다 (12/3)
 * 병마다 앞 2개, 앞 병에 나온 태그는 빼고, 태그가 남지 않은 병은 묶음을 만들지 않는다
 * 선호가 없는 병은 뒤로 (6종 기록 뒤에만 카드를 만들어 보통 없다). 고른 병이 어느 묶음에도 없으면 고른 병의 태그만
 */
export function getCardTagPool(
  groups: readonly Pick<EventGroup, 'productIds'>[],
  records: TastingRecords,
  pick: ProductId,
): string[][] {
  const rank = (id: ProductId) => records[id]?.rating ?? 0
  const sameKind = groups.find((g) => g.productIds.includes(pick))?.productIds ?? []
  const rest = sameKind
    .filter((id) => id !== pick)
    .map((id, i) => ({ id, i }))
    .sort((a, b) => rank(b.id) - rank(a.id) || a.i - b.i)
    .map((x) => x.id)
  const seen = new Set<string>()
  const out: string[][] = []
  for (const id of [pick, ...rest]) {
    const group: string[] = []
    for (const tag of (records[id]?.tags ?? []).slice(0, TAGS_PER_BOTTLE)) {
      if (seen.has(tag)) continue
      seen.add(tag)
      group.push(tag)
    }
    if (group.length) out.push(group)
  }
  return out
}

/**
 * 병 묶음 안에서만 "과/와"로 잇고 묶음 사이는 쉼표. 다른 병의 태그가 한 쌍으로 읽히지 않게 한다
 * 예: [["단맛", "숙성향"], ["풀향", "매운맛"]] → "단맛과 숙성향, 풀향과 매운맛", [["산뜻함"], ["풀향", "매운맛"]] → "산뜻함, 풀향과 매운맛"
 */
export function joinTagSentence(groups: TagGroups): string {
  return groups
    .filter((g) => g.length)
    .map((g) => g.reduce((acc, tag, i) => (i === 0 ? tag : `${acc}${josaWaGwa(g[i - 1] ?? '')} ${tag}`), ''))
    .join(', ')
}

/** 앞에서부터 태그 max개까지만 남긴 묶음 */
function takeTags(groups: TagGroups, max: number): string[][] {
  const out: string[][] = []
  let left = max
  for (const g of groups) {
    if (left <= 0) break
    const part = g.slice(0, left)
    if (part.length) out.push(part)
    left -= part.length
  }
  return out
}

/**
 * 한 줄에 들어가는 문장: 최대 4개에서 시작해 너비를 넘으면 뒤에서부터 하나씩 줄인다(1개까지)
 * measure는 Canvas measureText 폭. 태그가 없으면 빈 문장
 */
export function fitTagSentence(
  pool: TagGroups,
  maxWidth: number,
  measure: (text: string) => number,
): { tags: string[]; sentence: string } {
  let count = Math.min(MAX_SENTENCE_TAGS, pool.reduce((n, g) => n + g.length, 0))
  let groups = takeTags(pool, count)
  let sentence = joinTagSentence(groups)
  while (count > 1 && measure(sentence) > maxWidth) {
    count -= 1
    groups = takeTags(pool, count)
    sentence = joinTagSentence(groups)
  }
  return { tags: groups.flat(), sentence }
}

/* ---------- 선반 ---------- */

/** 아직 고르지 않았을 때 비춰 두는 병: 매우 좋음을 준 첫 병(시음 순서). 없으면 null */
export function getPickHintId(order: readonly ProductId[], records: TastingRecords): ProductId | null {
  return order.find((id) => records[id]?.rating === 3) ?? null
}

/** 선호가 없는 첫 병 ("이어서 기록하기"의 목적지). 모두 기록했으면 null */
export function getFirstUnratedId(order: readonly ProductId[], records: TastingRecords): ProductId | null {
  return order.find((id) => records[id]?.rating === undefined) ?? null
}

/** 선반의 로빙 tabindex를 받을 병: 고른 병 > 권하는 병 > 첫 병 */
export function getShelfFocusId(order: readonly ProductId[], pick: ProductId | null, hint: ProductId | null): ProductId | null {
  return pick ?? hint ?? order[0] ?? null
}

/** 화살표 키로 옮겨 갈 병 (끝에서 처음으로 돈다). 화살표가 아니면 null */
export function getShelfArrowTarget(order: readonly ProductId[], current: ProductId, key: string): ProductId | null {
  const i = order.indexOf(current)
  if (i < 0 || order.length === 0) return null
  if (key === 'ArrowRight' || key === 'ArrowDown') return order[(i + 1) % order.length] ?? null
  if (key === 'ArrowLeft' || key === 'ArrowUp') return order[(i - 1 + order.length) % order.length] ?? null
  if (key === 'Home') return order[0] ?? null
  if (key === 'End') return order[order.length - 1] ?? null
  return null
}

/* ---------- 카드 배치 (논리 360x450, 3배로 그림) ---------- */

export const CARD_W = 360
export const CARD_H = 450
export const CARD_SCALE = 3
export const CARD_GUTTER = 24
/** 문장과 제품명이 들어갈 폭 (312) */
export const CARD_INNER_W = CARD_W - CARD_GUTTER * 2
/** 병 최대 높이 157 = 471px. public 누끼 높이 472px를 넘겨 키우지 않는다 (확대로 흐려짐 방지, 12/3) */
export const CARD_BOTTLE_MAX = 157
/** 바닥 줄 선호 밑선 길이 (화면 20/12/4를 카드 기호 18px에 맞춘 값, a.html) */
export const CARD_PREF_MARK: Record<Rating, number> = { 3: 16, 2: 10, 1: 4 }
/** 제품명: display 30, 한 줄을 넘으면 title 25 */
export const CARD_NAME_SIZES = [30, 25] as const

export interface CardLayout {
  /** 바닥 줄 오른쪽 첫 줄(회차), 둘째 줄(주소) 글자 기준선 */
  footBase1: number
  footBase2: number
  /** 바닥 줄 왼쪽 기호 기준선, 선호 밑선 y */
  symbolBase: number
  prefMarkY: number
  /** 괘선 y */
  ruleY: number
  /** 문장 기준선. 문장이 없으면 null */
  sentenceBase: number | null
  /** "집에서도 즐기고 싶은 한 병" 기준선 */
  labelBase: number
  /** 제품명 기준선 */
  nameBase: number
  /** 무대 바닥 (병 아래 24px) */
  stageBottom: number
  bottleBottom: number
  bottleH: number
  /** 바닥 빛 타원 중심 y (300x52, 바닥에서 6px), 접지 중심 y (120x12, 바닥에서 20px) */
  floorCy: number
  contactCy: number
}

/**
 * 아래에서 위로 쌓는다: 바닥 줄 → 괘선 → 문장 → 한 병 문구 → 제품명 → 남은 높이가 무대 (a.html drawCard와 같은 수치)
 * nameSize는 제품명 글자 크기(30 또는 25)
 */
export function computeCardLayout(nameSize: number, hasSentence: boolean): CardLayout {
  const footBase2 = CARD_H - CARD_GUTTER - 2
  const footBase1 = footBase2 - 19.5
  const symbolBase = footBase2 - 6
  const prefMarkY = footBase2 + 1
  const footTop = footBase1 - 13
  const ruleY = footTop - 20
  let y = ruleY - 24
  let sentenceBase: number | null = null
  if (hasSentence) {
    sentenceBase = y - 9
    y -= 31.5 + 16
  }
  const labelBase = y - 5
  y -= 21 + 4
  const nameBase = y - nameSize * 0.3 * 1.3 + 2
  y -= nameSize * 1.3
  const stageBottom = y - 16
  const bottleBottom = stageBottom - 24
  const bottleH = Math.min(CARD_BOTTLE_MAX, bottleBottom - 28)
  return {
    footBase1,
    footBase2,
    symbolBase,
    prefMarkY,
    ruleY,
    sentenceBase,
    labelBase,
    nameBase,
    stageBottom,
    bottleBottom,
    bottleH,
    floorCy: stageBottom - 6 - 26,
    contactCy: stageBottom - 20 - 6,
  }
}

/**
 * 실제로 그릴 병 높이(논리). 배치 높이와 원본 높이/배율 중 작은 값이라 어떤 누끼도 확대하지 않는다.
 * 원본 높이를 알 수 없으면(0) 배치 높이 그대로
 */
export function getCardBottleH(layoutH: number, naturalHeight: number, scale: number = CARD_SCALE): number {
  return naturalHeight > 0 ? Math.min(layoutH, naturalHeight / scale) : layoutH
}

/** 카드 바닥 줄의 회차 날짜 "2026.12.8" (한국 시간). 읽을 수 없으면 빈 문자열 */
export function formatCardDate(startsAt: string): string {
  const t = Date.parse(startsAt)
  if (!Number.isFinite(t)) return ''
  const kst = new Date(t + 9 * 60 * 60 * 1000)
  return `${kst.getUTCFullYear()}.${kst.getUTCMonth() + 1}.${kst.getUTCDate()}`
}

/** 카드에 쓰는 주소 글자: 다음 시음회 안내 주소의 호스트("vanaplace.com", www. 제외). 읽을 수 없으면 빈 문자열 */
export function formatCardHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** 저장 파일 이름. 회차와 제품 ID만 (이름, 번호 없음) */
export function cardFileName(eventId: string, productId: ProductId): string {
  const safe = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '')
  return `vanaplace-${safe(eventId)}-${safe(productId)}.png`
}

/* ---------- 저장, 공유, 인앱 ---------- */

export type InAppBrowser = 'kakao' | 'naver'

/** 카카오톡, 네이버 앱 인앱 브라우저 (다운로드가 막히는 경우가 많아 길게 눌러 저장으로 안내). 그 밖은 null */
export function detectInAppBrowser(userAgent: string): InAppBrowser | null {
  if (/KAKAOTALK/i.test(userAgent)) return 'kakao'
  if (/NAVER\(inapp|; NAVER\b/i.test(userAgent)) return 'naver'
  return null
}

/** 카카오톡에서 기본 브라우저로 여는 주소 */
export function kakaoOpenExternalUrl(pageUrl: string): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(pageUrl)}`
}

/**
 * 시작할 때 카카오톡 인앱이면 기본 브라우저로 넘길지.
 * 이 브라우저에 vp- 기록(세션, 미전송 큐 등)이 하나라도 있으면 넘기지 않는다 (저장소가 브라우저마다 따로라 기록이 사라져 보임)
 */
export function shouldOpenExternal(userAgent: string, storageKeys: readonly string[]): boolean {
  return detectInAppBrowser(userAgent) === 'kakao' && !storageKeys.some((key) => key.startsWith('vp-'))
}

/** 공유에 필요한 navigator 모양 (테스트는 가짜) */
export interface ShareNavigatorLike {
  share?: (data: ShareData) => Promise<void>
  canShare?: (data: ShareData) => boolean
}

/** 공유 버튼을 둘지: 공유 API가 있을 때만 (없으면 저장 1칸) */
export function isShareAvailable(nav: ShareNavigatorLike | undefined): boolean {
  return typeof nav?.share === 'function'
}

/** 공유 문구: "VANAPLACE 시음회에서 고른 한 병, {name}" + 줄바꿈 + "다음 시음회 안내 보기 {주소}" */
export function buildShareText(firstLine: string, nextLabel: string, nextUrl: string): string {
  return `${firstLine}\n${nextLabel} ${nextUrl}`
}

/**
 * 공유 데이터: 파일 공유가 되면 PNG 파일 + 문구, 아니면 문구만(주소가 문구 안에 있다)
 * canShare가 던지면(일부 브라우저의 형식 검사) 문구만
 */
export function buildShareData(nav: ShareNavigatorLike, file: File, text: string): ShareData {
  return canShareFile(nav, file) ? { files: [file], text } : { text }
}

function canShareFile(nav: ShareNavigatorLike, file: File): boolean {
  try {
    return typeof nav.canShare === 'function' && nav.canShare({ files: [file] })
  } catch {
    return false
  }
}

/** 공유 결과 → 상태 한 줄. 취소(AbortError)는 조용히 "취소" 안내, 그 밖은 실패 */
export type ShareResult = 'shared' | 'cancelled' | 'failed'

export function classifyShareError(error: unknown): Exclude<ShareResult, 'shared'> {
  return error instanceof Error && error.name === 'AbortError' ? 'cancelled' : 'failed'
}

/** 공유 시트를 열고 결과를 돌려준다. 'shared'일 때만 card_share를 기록한다 (취소, 실패는 기록하지 않음, 12/3) */
export async function runShare(share: () => Promise<void>): Promise<ShareResult> {
  try {
    await share()
    return 'shared'
  } catch (error) {
    return classifyShareError(error)
  }
}

/* ---------- 현상 기록 (7.4 연출 포인트 4) ---------- */

/** 회차별 카드 현상 기록 (localStorage `vp-card-developed:<회차>`, "1") */
export const CARD_DEVELOPED_PREFIX = 'vp-card-developed:'

export function cardDevelopedKey(eventId: string): string {
  return `${CARD_DEVELOPED_PREFIX}${eventId}`
}

/** localStorage와 같은 최소 형태 (테스트는 메모리 저장소) */
export interface DevelopedStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** 이 회차의 카드가 이미 현상됐는지. 저장소를 못 쓰면(null, 접근 실패) 현상하지 않은 것으로 본다 */
export function isCardDeveloped(storage: DevelopedStorage | null, eventId: string): boolean {
  if (!storage) return false
  try {
    return storage.getItem(cardDevelopedKey(eventId)) === '1'
  } catch {
    return false
  }
}

/** 현상한 것으로 기록. 저장이 막혀도 예외 없이 넘어간다 (다음 열람에 한 번 더 현상) */
export function markCardDeveloped(storage: DevelopedStorage | null, eventId: string): void {
  if (!storage) return
  try {
    storage.setItem(cardDevelopedKey(eventId), '1')
  } catch {
    // 저장이 막혀도 이번 열람은 그대로
  }
}

/** 카드를 들일 때의 연출: 처음 한 번 현상, 바뀌면 불투명도 교체, 움직임 줄이기면 없음 */
export type CardEntrance = 'develop' | 'swap' | 'none'

export function chooseCardEntrance(opts: { developed: boolean; hadImage: boolean; reduced: boolean }): CardEntrance {
  if (opts.reduced) return 'none'
  if (!opts.developed) return 'develop'
  return opts.hadImage ? 'swap' : 'none'
}

/** 처음 고를 때 카드 현상까지 기다리는 시간: 병에 빛이 오르는 동안(a.html 760ms) */
export const DEVELOP_DELAY_MS = 760
/** 처음 고를 때 카드 쪽으로 내리기 전 병에 빛이 오르는 것을 보이는 시간 (t-base) */
export const PICK_SCROLL_DELAY_MS = 240
/** "카드를 만드는 중"은 그리기가 이보다 오래 걸릴 때만 */
export const CARD_BUSY_DELAY_MS = 300

/**
 * 카드와 버튼이 하단 고정 영역 위 16px에 들어오도록 내릴 거리. 이미 보이면 0
 * frameBottom은 카드 프레임 아래 끝(뷰포트 기준), below는 프레임 아래 버튼까지의 높이
 */
export function getCardScrollDelta(frameBottom: number, below: number, viewportH: number, fixedBottomH: number): number {
  const limit = viewportH - fixedBottomH - 16
  const bottom = frameBottom + below
  return bottom > limit ? Math.ceil(bottom - limit) : 0
}
