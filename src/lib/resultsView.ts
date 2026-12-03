// 오늘의 결과 화면 상태 (basic-plan 4.4, DESIGN.md 5.10, 5.14, 7.4)
// 서버 응답(results)과 이 기기의 기록으로 화면에 그릴 값을 만든다. 시각화(선택 3)와 무관한 데이터와 상태만 둔다
// - 응답 상태: reduceResults (실패해도 이전 값 유지, 서버 반영 대기면 잠시 뒤 다시 불러오기 예약)
// - 화면 값: buildResultsView (묶음별 잠금, 열린 제품 결과와 내 선택, 오늘의 최애, 참여 인원, 집계 시각)
// - 결과 공개 연출은 묶음마다 이 기기에서 처음 열람할 때 한 번 (readFreshReveals). 본 기록은 그 묶음의 마지막 병이 재생된 뒤 (markRevealSeen)

import type { ProductGroup, ProductId, Rating, TastingEvent } from '../content/index.ts'
import { getUnlockedGroups } from './lock.ts'
import { PRODUCT_GROUPS, getCheckedIds, getGroupProductIds, type RecordsInput, type TastingRecords } from './record.ts'
import { listResultProducts, pickFavorite, type ProductResult, type ResultsData } from './results.ts'

/** 결과 조회 한 번의 결과 (src/api ResultsOutcome과 호환되는 최소 형태) */
export type ResultsLoad = { ok: true; data: ResultsData } | { ok: false; error: string }

/** 서버 반영 대기를 확인했을 때 다시 불러오기까지 (ms) */
export const SYNC_RETRY_MS = 3_000
/** 서버 반영 대기로 연달아 다시 불러오는 상한. 넘기면 20초 정기 갱신에 맡긴다 */
export const SYNC_RETRY_MAX = 5

/**
 * 화면에 오류로 알리지 않는 실패
 * - no_session: 화면이 입장으로 보낸다
 * - not_registered: 등록 중이면 대기, 실패면 화면이 다시 입장을 안내한다
 * - invalid_token: 클라이언트가 세션을 등록 실패로 바꾸고 화면이 다시 입장을 안내한다
 * - result_locked: 서버 기준 잠김 (묶음 잠금과 같게 본다)
 */
const QUIET_FAILURES: readonly string[] = ['no_session', 'not_registered', 'invalid_token', 'result_locked']

export interface ResultsState {
  /** 마지막으로 받은 성공 응답. 실패해도 지우지 않는다 */
  data: ResultsData | null
  /** 응답을 한 번이라도 받았는지 (성공, 실패 무관) */
  settled: boolean
  /** 마지막 조회의 실패 사유. 성공하면 null */
  error: string | null
  /** 서버 반영 대기를 연달아 확인한 횟수 */
  syncChecks: number
  /** 다시 불러오기 예약 (ms). null이면 정기 갱신(20초)만 */
  retryInMs: number | null
  /** 이번 화면 열람에서 처음 공개된 묶음 (연출 대상). 20초 갱신 때는 늘지 않는다 */
  revealed: readonly ProductGroup[]
  /** 응답을 받을 때마다 1씩 (예약 효과의 기준) */
  seq: number
}

export const INITIAL_RESULTS_STATE: ResultsState = {
  data: null,
  settled: false,
  error: null,
  syncChecks: 0,
  retryInMs: null,
  revealed: [],
  seq: 0,
}

export interface ResultsAction {
  outcome: ResultsLoad
  /** 응답을 받은 때의 이 기기 기준 잠금 (getUnlockedGroups) */
  deviceUnlocked: Readonly<Record<ProductGroup, boolean>>
  /** 이번 응답으로 처음 공개되는 묶음 (readFreshReveals) */
  fresh?: readonly ProductGroup[]
}

function isServerUnlocked(data: ResultsData | null, group: ProductGroup): boolean {
  return data?.groups[group]?.unlocked === true
}

/** 이 기기에서는 열렸는데 서버는 아직 잠긴 묶음이 있는지 (저장이 서버에 닿기 전) */
function isWaitingSync(data: ResultsData | null, deviceUnlocked: Readonly<Record<ProductGroup, boolean>>): boolean {
  return PRODUCT_GROUPS.some((g) => deviceUnlocked[g] && !isServerUnlocked(data, g))
}

/**
 * 조회 결과 반영
 * - 성공: 값을 바꾸고 오류를 지운다
 * - 실패: 이전 값을 그대로 두고 사유만 남긴다
 * - 서버 반영 대기(기기는 열림, 서버는 잠김)를 확인하면 SYNC_RETRY_MS 뒤 다시 불러오기 예약 (SYNC_RETRY_MAX번까지)
 *   연결 오류는 예약하지 않는다 (연결이 돌아오면 폴러가 바로 다시 부른다)
 */
export function reduceResults(state: ResultsState, action: ResultsAction): ResultsState {
  const { outcome, deviceUnlocked } = action
  const data = outcome.ok ? outcome.data : state.data
  const serverAnswered = outcome.ok || outcome.error === 'result_locked'
  const waiting = serverAnswered && isWaitingSync(outcome.ok ? data : null, deviceUnlocked)
  const syncChecks = waiting ? state.syncChecks + 1 : 0
  const fresh = (action.fresh ?? []).filter((g) => !state.revealed.includes(g))
  return {
    data,
    settled: true,
    error: outcome.ok ? null : outcome.error,
    syncChecks,
    retryInMs: waiting && syncChecks <= SYNC_RETRY_MAX ? SYNC_RETRY_MS : null,
    revealed: fresh.length > 0 ? [...state.revealed, ...fresh] : state.revealed,
    seq: state.seq + 1,
  }
}

/**
 * 묶음 상태
 * - locked: 이 기기 기준 아직 다 기록하지 않음 (열리는 조건을 부제로)
 * - loading: 기기 기준 열렸고 첫 응답을 기다리는 중이거나, 받은 값 없이 조회가 실패함 (서버 잠금 여부를 모름)
 *   첫 응답 전에는 본문을 비우고, 실패 뒤에는 묶음 제목과 불러오는 중으로 자리를 남긴다 (5.14). 응답이 오면 그 자리에 막대
 * - waiting: 기기 기준 열렸지만 서버 반영 전 (잠금이 아니라 "저장 중"으로 보여 준다)
 * - open: 서버가 결과를 보냄
 */
export type GroupPhase = 'locked' | 'loading' | 'waiting' | 'open'

export interface ProductResultView extends ProductResult {
  /** 이 기기의 내 선호. 없으면 null */
  mine: Rating | null
}

export interface GroupResultView {
  group: ProductGroup
  phase: GroupPhase
  /** 이 기기 기록 기준 열림 */
  deviceUnlocked: boolean
  /** 서버 응답 기준 열림 */
  serverUnlocked: boolean
  /** 열리기까지 남은 병 수 (이 기기 기준). 열렸으면 0 */
  remaining: number
  /** "이어서 기록하기"로 열 병 (기록 전 첫 병). 없으면 null */
  nextProductId: ProductId | null
  /** open일 때 묶음 순서대로 */
  products: ProductResultView[]
  /** 묶음의 병 전체(묶음 순서)와 이 기기의 기록 여부. 잠긴 묶음, 서버 반영 대기의 불 꺼진 병 줄 (5.15) */
  bottles: { productId: ProductId; recorded: boolean }[]
  /** 이번 열람에서 처음 공개됨. 공개 연출은 이 묶음이 처음 그려질 때 한 번 */
  reveal: boolean
}

export type FavoriteView =
  /** 6종을 다 기록하지 않음 */
  | { kind: 'locked' }
  /** 6종 기록, 첫 응답 대기 (또는 받은 값 없이 조회 실패) */
  | { kind: 'loading' }
  /** 6종 기록, 서버 반영 전 */
  | { kind: 'waiting' }
  /** 매우 좋음을 받은 병이 없음 */
  | { kind: 'none' }
  /** count: 매우 좋음 인원, responses: 그 병의 기록 인원 ("12명 중 7명") */
  | { kind: 'ready'; productId: ProductId; count: number; responses: number }

export interface ResultsViewModel {
  /** 첫 응답 전 */
  loading: boolean
  /** 마지막 조회가 실패함 (조용한 실패 제외). 이전 값은 그대로 보인다 */
  error: boolean
  groups: GroupResultView[]
  favorite: FavoriteView
  /** 이 기기에서 6종을 모두 기록함 */
  allDone: boolean
  /** 참여 인원. 응답 전이면 null */
  participants: number | null
  /** 집계 시각 "HH:MM" (KST). 응답 전이거나 형식 오류면 null */
  updatedAtLabel: string | null
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** ISO 시각 → KST "HH:MM". 형식 오류면 null */
export function formatKstTime(iso: string): string | null {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return null
  const d = new Date(t + KST_OFFSET_MS)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

type ViewEvent = Pick<TastingEvent, 'groups' | 'order' | 'resultUnlock'>

/** 이 기기 기준 묶음 잠금 (하단 탭과 같은 기준) */
export function getDeviceUnlocked(event: ViewEvent, records: RecordsInput): Record<ProductGroup, boolean> {
  return getUnlockedGroups(event, records)
}

export function buildResultsView(event: ViewEvent, records: TastingRecords, state: ResultsState): ResultsViewModel {
  const checked = getCheckedIds(records)
  const deviceUnlocked = getDeviceUnlocked(event, records)
  const { data } = state
  const loading = !state.settled
  const error = state.error !== null && !QUIET_FAILURES.includes(state.error)
  // 받은 값이 없는데 첫 응답 대기이거나 조회가 실패함: 서버 잠금 여부를 모르므로 "저장 중"(waiting)으로 단정하지 않는다
  // (오류 줄 "불러오기 실패"와 "기록을 저장하는 중입니다"가 함께 나오지 않게. 조용한 실패는 서버 답으로 본다)
  const unknown = data === null && (loading || error)
  const firstUnchecked = (ids: readonly ProductId[]) => ids.find((id) => !checked.has(id)) ?? null

  const groups = PRODUCT_GROUPS.filter((g) => getGroupProductIds(event, g).length > 0).map((group): GroupResultView => {
    const ids = getGroupProductIds(event, group)
    // 전체 모드(resultUnlock: all)면 회차 전체를 다 기록해야 열린다
    const scope = event.resultUnlock === 'all' ? event.order : ids
    const serverUnlocked = isServerUnlocked(data, group)
    const device = deviceUnlocked[group]
    const phase: GroupPhase = serverUnlocked ? 'open' : !device ? 'locked' : unknown ? 'loading' : 'waiting'
    const products =
      phase === 'open'
        ? (data?.groups[group]?.products ?? []).map((p) => ({ ...p, mine: records[p.productId]?.rating ?? null }))
        : []
    return {
      group,
      phase,
      deviceUnlocked: device,
      serverUnlocked,
      remaining: device ? 0 : scope.filter((id) => !checked.has(id)).length,
      nextProductId: firstUnchecked(ids) ?? firstUnchecked(event.order),
      products,
      bottles: ids.map((productId) => ({ productId, recorded: checked.has(productId) })),
      reveal: phase === 'open' && state.revealed.includes(group),
    }
  })

  const allDone = event.order.length > 0 && event.order.every((id) => checked.has(id))
  const serverAll = groups.every((g) => g.serverUnlocked)
  let favorite: FavoriteView
  if (!allDone) favorite = { kind: 'locked' }
  else if (!serverAll || !data) favorite = { kind: unknown ? 'loading' : 'waiting' }
  else {
    const all = listResultProducts(data.groups)
    const productId = pickFavorite(event, all)
    const found = all.find((p) => p.productId === productId)
    favorite = productId
      ? { kind: 'ready', productId, count: found?.counts['3'] ?? 0, responses: found?.responses ?? 0 }
      : { kind: 'none' }
  }

  return {
    loading: loading && data === null,
    error,
    groups,
    favorite,
    allDone,
    participants: data ? data.participants : null,
    updatedAtLabel: data ? formatKstTime(data.updatedAt) : null,
  }
}

/**
 * "이어서 기록하기 →"를 둘 묶음 (5.15): 처음 잠긴 묶음, 그 묶음에서 이어 기록할 병이 있을 때만
 * 쓰기 잠금(기기 시계 또는 서버 거부, lib/lock.ts isSessionWriteLocked)이면 기록할 수 없어 두지 않는다 (5.14)
 */
export function getContinueGroup(groups: readonly GroupResultView[], writeLocked: boolean): ProductGroup | null {
  if (writeLocked) return null
  const first = groups.find((g) => g.phase === 'locked')
  return first?.nextProductId ? first.group : null
}

/** 응답에서 결과가 열린 묶음 (제품이 있는 묶음만) */
export function getOpenGroups(data: ResultsData): ProductGroup[] {
  return PRODUCT_GROUPS.filter((g) => data.groups[g]?.unlocked === true && data.groups[g].products.length > 0)
}

/** 결과 공개를 본 묶음 기록 (localStorage `vp-results-seen:<회차>`, 묶음 이름 배열) */
export const RESULTS_SEEN_PREFIX = 'vp-results-seen:'

export function resultsSeenKey(eventId: string): string {
  return `${RESULTS_SEEN_PREFIX}${eventId}`
}

/** localStorage와 같은 최소 형태 (테스트는 메모리 저장소) */
export interface SeenStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function readSeen(storage: SeenStorage, eventId: string): ProductGroup[] {
  try {
    const raw: unknown = JSON.parse(storage.getItem(resultsSeenKey(eventId)) ?? '[]')
    return Array.isArray(raw) ? PRODUCT_GROUPS.filter((g) => raw.includes(g)) : []
  } catch {
    return []
  }
}

/**
 * 아직 공개 연출을 보지 않은 묶음 (회차별). 읽기만 하고 기록하지 않는다
 * 기록은 그 묶음의 마지막 병이 재생된 뒤 markRevealSeen이 한다 (DESIGN.md 7.4). 끝까지 보지 않고 떠나면 다음 열람에 다시 재생
 * 저장소를 못 쓰면(null, 접근 실패) 열린 묶음을 모두 처음으로 본다. 같은 열람 안에서는 reduceResults가 한 번만 넣는다
 */
export function readFreshReveals(
  storage: SeenStorage | null,
  eventId: string,
  open: readonly ProductGroup[],
): ProductGroup[] {
  if (!storage) return [...open]
  const seen = readSeen(storage, eventId)
  return open.filter((g) => !seen.includes(g))
}

/** 묶음의 공개 연출을 본 것으로 기록한다. 저장이 막혀도 예외 없이 넘어간다 (다음 열람에 한 번 더 연출) */
export function markRevealSeen(storage: SeenStorage | null, eventId: string, group: ProductGroup): void {
  if (!storage) return
  const seen = readSeen(storage, eventId)
  if (seen.includes(group)) return
  try {
    storage.setItem(resultsSeenKey(eventId), JSON.stringify(PRODUCT_GROUPS.filter((g) => g === group || seen.includes(g))))
  } catch {
    // 저장이 막혀도 이번 열람은 그대로
  }
}

/**
 * early 안내 (5.15): 묶음 안 병들의 기록 인원 최댓값이 참여 인원의 절반 미만이면 그 최댓값, 아니면 null
 * "먼저 기록한 {count}명의 결과예요"
 */
export function getEarlyCount(products: readonly Pick<ProductResult, 'responses'>[], participants: number | null): number | null {
  if (participants === null || products.length === 0) return null
  const most = Math.max(...products.map((p) => p.responses))
  return most * 2 < participants ? most : null
}

/** "n명 기록"은 0 < 기록 인원 < 참여 인원일 때만 (같으면 머리의 "n명 참여"와 같은 사실, 0이면 빈 문구가 맡는다) */
export function shouldShowResponses(responses: number, participants: number | null): boolean {
  return responses > 0 && participants !== null && responses < participants
}
