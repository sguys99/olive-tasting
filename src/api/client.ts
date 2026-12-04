// 화면이 쓰는 API 클라이언트. 세션, 재전송 큐, 결과 조회를 묶는다
// 기록은 세션(localStorage)에 먼저 반영 → 큐로 백그라운드 전송. 화면은 반환값과 구독으로 상태를 본다
// 입장은 낙관적: 기기에서 토큰을 만들어 바로 세션을 열고, 서버 등록(join)은 큐로 보낸다 (decisions.md 2026-12-01)

import { getEvent } from '../content/index.ts'
import type { FlavorTag, ProductId, Rating } from '../content/index.ts'
import { isAllRated, resolveHomePick } from '../lib/homePick.ts'
import { isSessionWriteLocked, isWriteLocked } from '../lib/lock.ts'
import { createEmptyRecord, getProductGroup, type TastingRecord, type TastingRecords } from '../lib/record.ts'
import type { AdminOverviewData } from '../lib/admin.ts'
import type { ResultsData } from '../lib/results.ts'
import {
  isRating,
  normalizeMemo,
  validateJoin,
  validateMemo,
  validateTags,
  type JoinErrors,
  type RatingInputError,
} from '../lib/validate.ts'
import { createRatingBatcher } from './batch.ts'
import { browserEnv, systemClock, type Clock, type PageEnv } from './env.ts'
import { createMockTransport } from './mock.ts'
import { createPoller, type Poller } from './poller.ts'
import { createSyncQueue, joinKey, profileKey, ratingKey, type BackoffOptions, type SaveStatus, type SyncQueue } from './queue.ts'
import { ADMIN_DEVICE_KEY, loadSession, mergeJoinRecords, removeSession, saveSession, SESSION_PREFIX, type Session } from './session.ts'
import { getBrowserStorage, readText, removeKey, writeText, type KeyValueStorage } from './storage.ts'
import { createHttpTransport, getApiMode, getApiUrl, type ApiMode } from './transport.ts'
import type {
  ApiFailure,
  ApiResult,
  CardClickType,
  JoinData,
  ProductClickType,
  QueuedJoinRequest,
  QueuedRequest,
  SaveRatingData,
  SaveRatingRequest,
  SendOptions,
  Transport,
  UpdateProfileRequest,
} from './types.ts'
import { createClientToken } from './uuid.ts'

/** 메모는 입력이 이만큼 멈춘 뒤 보낸다 */
export const MEMO_DEBOUNCE_MS = 1_500
/**
 * 선호와 태그는 마지막 변경 후 이만큼 모아 제품별 최신 상태 1건으로 보낸다
 * 서버 쓰기 1건이 잠금 안에서 약 1초 직렬화되므로 연속 탭을 한 건으로 줄인다 (decisions.md 2026-12-01)
 */
export const RATING_COALESCE_MS = 1_000
/** 계속 눌러도 첫 변경 후 이 시간 안에는 보낸다 (모아 보내기 창 상한) */
export const RATING_MAX_WAIT_MS = 3_000
/**
 * flushAll 대기 상한. 앞 요청이 전송 중이면 끝난 뒤 남은 것을 보내므로 응답 대기 상한(20초)보다 길게
 * 넘으면 실패(timeout)로 돌려주고 큐는 계속 보낸다
 */
export const FLUSH_ALL_TIMEOUT_MS = 30_000

export interface JoinInput {
  name: string
  /** 하이픈이 있어도 된다. 숫자만 보낸다 */
  phone: string
  consentPrivacy: boolean
  consentSms: boolean
}

export type JoinOutcome =
  /** 바로 입장. 서버 등록은 백그라운드 (session.registration으로 확인, subscribeSession으로 변화 수신) */
  | { ok: true; session: Session; pending: true }
  /** invalid_input이면 fields에 항목별 사유 */
  | { ok: false; error: 'invalid_input' | 'unknown_event'; fields?: JoinErrors }

export interface RatingPatch {
  rating?: Rating
  tags?: FlavorTag[]
  memo?: string
}

export type LocalFailure = 'no_session' | 'unknown_event' | 'write_locked' | 'invalid_input'

export type SaveOutcome =
  /** queued: 서버 전송을 예약했는지 (선호가 없으면 세션에만 저장) */
  | { ok: true; record: TastingRecord; queued: boolean }
  | { ok: false; error: LocalFailure; reason?: RatingInputError }

export type ActionOutcome = { ok: true } | { ok: false; error: LocalFailure }

/**
 * flushAll 실패 사유
 * - ApiFailure: 서버나 연결 오류 (busy, network, timeout 등은 큐가 계속 다시 보낸다. invalid_token, write_locked 등은 버려짐)
 * - not_registered: 등록이 안 끝났거나 실패해 보류 중 (session.registration 확인, failed면 다시 입장 안내)
 * - no_session: 입장 정보 없음
 */
export type FlushFailure = ApiFailure | 'no_session' | 'not_registered'

/** ok: 이 참석자의 기록이 모두 서버에 반영됨. pending: 아직 큐에 남은 기록 수 */
export type FlushOutcome = { ok: true } | { ok: false; error: FlushFailure; pending: number }

/** not_registered: 서버 등록이 아직 안 끝났거나 실패해 조회할 수 없음 (session.registration 확인) */
export type ResultsOutcome = ApiResult<ResultsData> | { ok: false; error: 'no_session' | 'not_registered'; ms: 0 }

export interface ApiClient {
  readonly mode: ApiMode
  /**
   * 입장 (낙관적, 동기). 입력 검증 후 기기에서 만든 토큰으로 세션을 바로 열고(registration: 'pending')
   * 서버 등록은 큐로 보낸다. 등록 전 저장, 동의 변경, 클릭 기록은 큐에서 보류했다가 등록 뒤 보낸다
   * - 같은 이름 + 전화번호가 서버에 있으면(다른 기기에서 입장) 서버 토큰으로 바꾸고 서버 기록과 병합해 세션을 갱신
   * - 등록이 재시도 불가 오류로 끝나면 registration: 'failed' (기록은 남김). 다시 join하면 같은 토큰으로 재시도
   * - 등록 뒤 저장, 동의 변경, 클릭이 invalid_token(서버가 참석자를 모름)으로 거부돼도 'failed'. 다시 join하면 서버에 없는 기록을 다시 보낸다
   */
  join(eventId: string, input: JoinInput): JoinOutcome
  /** 입장 전이면 null. 바뀌기 전까지 같은 객체를 돌려준다 */
  getSession(eventId: string): Session | null
  subscribeSession(eventId: string, listener: (session: Session | null) => void): () => void
  /**
   * 저장소의 세션을 다시 읽고 구독자에게 알린다 (다른 탭이 같은 세션을 썼을 때, storage 이벤트)
   * 메모리에 둔 옛 세션으로 다음 변경을 쓰면 다른 탭이 쓴 기록(태그 등)을 지우게 된다
   */
  reloadSession(eventId: string): void
  /** 이 기기에서 나가기 (다른 사람으로 입장). 보내지 못한 기록은 큐에 남아 계속 전송된다 */
  clearSession(eventId: string): void
  /**
   * 기록 저장. 세션에 바로 반영하고 전송은 백그라운드로
   * - 선호, 태그는 1초 모아 보내기(상한 3초), 메모만 바뀌면 1.5초 디바운스
   * - options.debounce: true면 메모 방식, false면 선호와 태그 방식으로 덮어쓰기
   * - 선호가 아직 없으면 서버에 보내지 않는다 (서버는 선호 없는 기록을 받지 않음)
   */
  saveRating(eventId: string, productId: ProductId, patch: RatingPatch, options?: { debounce?: boolean }): SaveOutcome
  updateConsentSms(eventId: string, consentSms: boolean): ActionOutcome
  /**
   * 집에서도 즐기고 싶은 한 병 고르기 (null이면 지우기). 세션에 바로 반영하고 updateProfile로 백그라운드 전송
   * - 고르기는 6종 모두 선호를 기록한 뒤에만 (아니면 invalid_input). 회차 밖의 제품도 invalid_input. 지우기는 언제나
   * - 같은 값이고 보낼 것도 없으면 아무것도 하지 않는다
   * - 서버가 재시도 불가 오류로 거부하면 서버에 있는 값(homePickSynced)으로 되돌리고 homePickError를 남긴다
   *   (수신 동의와 같은 방식. 화면 상태는 src/lib/homePick.ts getHomePickState)
   * - 수신 동의 변경과 큐에서 겹치면 필드 단위로 합쳐 한 요청으로 보낸다
   */
  updateHomePick(eventId: string, productId: ProductId | null): ActionOutcome
  /** 자사몰 링크, 제품 공유 클릭 기록 (쓰기 잠금 이후에도 허용) */
  logClick(eventId: string, productId: ProductId, type: ProductClickType): ActionOutcome
  /** 취향 카드 저장(card_save), 공유(card_share) 기록. 제품 ID 없이 보낸다 (쓰기 잠금 이후에도 허용) */
  logCardClick(eventId: string, type: CardClickType): ActionOutcome
  /**
   * 결과 조회. 기본으로 모아 보내기 창에서 기다리는 저장을 바로 보내고, 끝나길 잠깐 기다린 뒤 조회한다
   * (3종째 선호 직후 결과를 열어도 서버 잠금이 풀린 상태로 조회되게)
   * invalid_token(서버가 참석자를 모름)이면 세션을 등록 실패로 바꾼다 (쓰기 거부와 같은 규칙)
   */
  fetchResults(eventId: string, options?: { waitForSync?: boolean }): Promise<ResultsOutcome>
  /**
   * 이 참석자가 마지막으로 받은 결과 (이번 페이지 로드 안, 회차별). 없거나 다른 참석자의 것이면 null
   * 결과 화면에 다시 들어올 때 응답을 기다리지 않고 먼저 그린다 (decisions.md 2026-12-03 응답 지연)
   */
  getCachedResults(eventId: string): ResultsData | null
  /**
   * 결과 화면용 20초 폴링 (화면이 보일 때만)
   * 저장을 기다리지 않고 바로 조회하고, 보내던 기록이 모두 반영되면 한 번 더 조회한다
   */
  createResultsPoller(eventId: string, onResult: (result: ResultsOutcome) => void, options?: { intervalMs?: number }): Poller
  getSaveStatus(): SaveStatus
  subscribeSaveStatus(listener: (status: SaveStatus) => void): () => void
  /** 백오프를 무시하고 지금 재전송 (예: 저장 상태를 눌렀을 때) */
  retryNow(): void
  /** 모아 보내기 창에서 기다리는 선호, 태그, 메모를 지금 보낸다 (상세 화면을 떠날 때) */
  flushPending(): void
  /** 그 병의 기다리는 기록만 지금 보낸다 (시음 화면에서 다른 병으로 넘길 때) */
  flushProduct(eventId: string, productId: ProductId): void
  /**
   * 남은 기록을 모두 지금 보내고(창, 백오프 무시) 결과를 기다린다 ("기록 마치기")
   * 실패해도 재시도 가능한 기록은 큐에 남아 계속 전송된다
   */
  flushAll(eventId: string, options?: { timeoutMs?: number }): Promise<FlushOutcome>
  /**
   * 이 참석자의 기록 중 아직 서버에 반영되지 않은 제품 (모아 보내기 대기, 전송 중, 재시도 대기, 등록 전 보류)
   * 바뀌기 전까지 같은 Set을 돌려준다 (useSyncExternalStore 스냅숏). 변화는 subscribeSaveStatus, subscribeSession으로 알 수 있다
   */
  getPendingProductIds(eventId: string): ReadonlySet<ProductId>
  /**
   * 등록된 세션이 서버에 아직 있는지 results로 확인한다 (decisions.md 2026-12-02. 운영자가 참석자 행을 지운 기기)
   * - 회차별로 이 클라이언트(페이지 로드)에서 처음 부를 때만 본다. 그때 registered가 아니면(입장 전, 등록 중, 실패) 확인하지 않는다
   *   이후 등록은 이번 로드의 서버 응답으로 끝나므로 다시 볼 필요가 없다
   * - 오프라인이면 연결이 돌아올 때 한 번 시도한다
   * - invalid_token이면 failed로 바꾼다 (쓰기 거부와 같은 규칙). 그 밖의 오류와 성공 응답은 버린다
   * - 큐를 거치지 않고 transport로 바로 보낸다 (보내지 않은 기록이 있어도 기다리지 않음)
   */
  verifySession(eventId: string): Promise<void>
  /**
   * 관리자 조회 (큐를 거치지 않음). sessionEventId 세션의 토큰으로, targetEventId 회차를 본다
   * 등록 전 세션이면 invalid_token. 권한(관리자 번호, PIN)은 서버가 확인한다
   */
  adminOverview(sessionEventId: string, targetEventId: string, pin: string): Promise<ApiResult<AdminOverviewData>>
  /** 이 기기가 관리자로 확인된 적 있는지 (마지막 join 응답 기준). 운영 탭을 응답 전에 보이는 데만 쓴다 (showsAdminTab) */
  isAdminDevice(): boolean
  /** 관리자 메모 숨김 켜기/끄기 */
  adminSetHidden(
    sessionEventId: string,
    targetEventId: string,
    pin: string,
    target: { ref: string; productId: ProductId; hidden: boolean },
  ): Promise<ApiResult<{ hidden: boolean }>>
  dispose(): void
}

export interface ApiClientOptions {
  transport: Transport
  mode: ApiMode
  storage: KeyValueStorage
  clock?: Clock
  env?: PageEnv
  random?: () => number
  backoff?: Partial<BackoffOptions>
  queueStorageKey?: string
  /** 입장 토큰 생성 (테스트용). 기본 createClientToken */
  createToken?: () => string
}

function withoutConsentError(session: Session): Session {
  if (session.consentError === undefined) return session
  const next = { ...session }
  delete next.consentError
  return next
}

function withoutHomePickError(session: Session): Session {
  if (session.homePickError === undefined) return session
  const next = { ...session }
  delete next.homePickError
  return next
}

/** 세션의 한 병을 바꾼다 (null이면 필드를 지운다) */
function withHomePick(session: Session, homePick: ProductId | null): Session {
  const next = { ...session }
  if (homePick === null) delete next.homePick
  else next.homePick = homePick
  return next
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const { transport, mode, storage, clock = systemClock, env = browserEnv, random = Math.random } = options
  const createToken = options.createToken ?? (() => createClientToken())
  const sessions = new Map<string, Session | null>()
  const sessionListeners = new Map<string, Set<(session: Session | null) => void>>()
  let queueReady = false

  /** 저장된 세션 그대로 (상태 보정 없음). 큐 생성 중에도 부를 수 있다 */
  function peekSession(eventId: string): Session | null {
    if (!sessions.has(eventId)) sessions.set(eventId, loadSession(storage, eventId))
    return sessions.get(eventId) ?? null
  }

  function getSession(eventId: string): Session | null {
    const session = peekSession(eventId)
    if (session?.registration === 'pending' && queueReady && !queue.hasPending(joinKey(eventId, session.token))) {
      // 등록 요청이 사라짐(저장소 손상 등). 이름과 전화번호를 남기지 않으므로 다시 보낼 수 없다 → 다시 입장 안내
      const failed: Session = { ...session, registration: 'failed' }
      sessions.set(eventId, failed)
      saveSession(storage, failed)
      return failed
    }
    return session
  }

  function setSession(eventId: string, session: Session | null): void {
    sessions.set(eventId, session)
    if (session) saveSession(storage, session)
    else removeSession(storage, eventId)
    notifySession(eventId, session)
  }

  function notifySession(eventId: string, session: Session | null): void {
    for (const listener of [...(sessionListeners.get(eventId) ?? [])]) {
      try {
        listener(session)
      } catch {
        // 화면 쪽 오류는 무시
      }
    }
  }

  function updateSession(eventId: string, change: (session: Session) => Session): Session | null {
    const current = peekSession(eventId)
    if (!current) return null
    const next = { ...change(current), savedAt: new Date(clock.now()).toISOString() }
    setSession(eventId, next)
    return next
  }

  /**
   * 서버가 참석자를 모름(invalid_token: 운영자가 참석자 행을 지움 등): 등록 실패로 바꿔 다시 입장을 안내한다
   * 그 사이 다른 사람으로 입장했거나(토큰이 바뀜) 이미 실패, 등록 중이면 건드리지 않는다
   */
  function markTokenRejected(eventId: string, token: string): void {
    const s = peekSession(eventId)
    if (!s || s.token !== token || s.registration !== 'registered') return
    updateSession(eventId, (cur) => ({ ...cur, registration: 'failed', joinError: 'invalid_token' }))
  }

  /**
   * 서버가 쓰기를 write_locked로 거부함(기기 시계로는 아직 잠기기 전, 서버 시계로만 잠긴 경계): 세션을 잠금으로 표시해
   * 화면이 쓰기 잠금 화면으로 바뀌게 한다. 그 사이 다른 사람으로 입장했거나(토큰이 바뀜) 이미 표시했으면 그대로
   */
  function markServerLocked(eventId: string, token: string): void {
    const s = peekSession(eventId)
    if (!s || s.token !== token || s.serverLocked) return
    updateSession(eventId, (cur) => ({ ...cur, serverLocked: true }))
  }

  /** 이번 로드에서 등록이 끝난 횟수 (회차별). 확인 응답이 오기 전에 다시 입장해 같은 토큰으로 등록되면 옛 응답을 버린다 */
  const joinedCount = new Map<string, number>()

  /** saveRating이 재시도 불가 오류로 버려진 횟수와 마지막 오류 (flushAll 결과 판단) */
  let ratingRejects = 0
  let lastRatingReject: ApiFailure | undefined

  const queue: SyncQueue = createSyncQueue({
    send: (req: QueuedRequest, sendOptions?: SendOptions) => transport(req, sendOptions),
    // 같은 참석자의 선호, 태그, 메모는 saveRatings 하나로 묶는다 (구버전 서버면 한 건씩으로 되돌아감, batch.ts)
    batch: createRatingBatcher(transport),
    storage,
    ...(options.queueStorageKey ? { storageKey: options.queueStorageKey } : {}),
    clock,
    env,
    random,
    ...(options.backoff ? { backoff: options.backoff } : {}),
    // 등록에 실패한 세션의 요청은 다시 입장할 때까지 보류 (보내면 invalid_token으로 버려진다)
    isHeld(req) {
      const s = peekSession(req.eventId)
      return s !== null && s.token === req.token && s.registration !== 'registered'
    },
    onSuccess(req, data) {
      if (req.action === 'join') {
        onJoined(req, data as JoinData)
        return
      }
      if (req.action === 'updateProfile') {
        onProfileSaved(req)
        return
      }
      if (req.action !== 'saveRating') return
      // 다른 참석자로 바뀌었거나 기록이 없으면 건드리지 않는다
      const record = getSession(req.eventId)?.records[req.productId]
      if (getSession(req.eventId)?.token !== req.token || !record) return
      const { updatedAt } = data as SaveRatingData
      updateSession(req.eventId, (s) => ({ ...s, records: { ...s.records, [req.productId]: { ...record, updatedAt } } }))
      resendIfStale(req, record)
    },
    onReject(req, error) {
      if (req.action === 'saveRating') {
        ratingRejects += 1
        lastRatingReject = error
      }
      if (req.action === 'updateProfile' && error !== 'invalid_token') {
        onProfileRejected(req, error)
        if (error === 'write_locked') markServerLocked(req.eventId, req.token)
        return
      }
      if (req.action !== 'join' && error === 'write_locked') {
        markServerLocked(req.eventId, req.token)
        return
      }
      if (req.action !== 'join') {
        // 기록은 세션에 그대로 남고(거부된 저장 내용도 이미 세션에 반영돼 있다), 남은 요청은 isHeld로 보류된다
        // 다시 입장하면 onJoined가 서버에 없는 기록을 다시 보낸다
        if (error === 'invalid_token') markTokenRejected(req.eventId, req.token)
        return
      }
      // 전송 중 다시 입장해 최신 입력이 남아 있으면 그 결과를 기다린다
      if (queue.hasPending(joinKey(req.eventId, req.clientToken))) return
      const s = peekSession(req.eventId)
      if (!s || s.token !== req.clientToken || s.registration === 'registered') return
      updateSession(req.eventId, (cur) => ({ ...cur, registration: 'failed', joinError: error }))
    },
  })
  queueReady = true

  /**
   * 저장 성공 응답의 값(선호, 태그, 메모)이 지금 세션 기록과 다르고 이 큐에 그 병의 대기 요청이 없으면 세션 값을 한 번 다시 보낸다
   * 같은 기기의 두 탭: 새 탭이 저장소의 큐(vp-queue)에서 읽어 보낸 옛 스냅숏(선호만, 태그 없음)이 다른 탭의 최신 요청보다
   * 늦게 서버에 닿으면 서버 값이 옛 값이 된다. 세션은 storage 이벤트로 최신 값을 읽어 두므로 그 값으로 덮는다
   * - 이 큐에 대기 요청이 있으면(전송 중 바뀐 값 포함) 그 요청이 최신 값을 보낸다
   * - 다시 보낸 요청의 응답은 보낸 값이 세션과 같아 여기서 멈춘다 (세션이 또 바뀌었으면 그 변경이 큐에 들어 있다)
   * - 등록 전, 서버 잠금, 쓰기 잠금 뒤에는 보내지 않는다 (보내도 보류되거나 거부된다)
   */
  function resendIfStale(req: SaveRatingRequest, record: TastingRecord): void {
    const event = getEvent(req.eventId)
    const s = peekSession(req.eventId)
    if (!event || !s || s.token !== req.token || s.registration !== 'registered') return
    if (isSessionWriteLocked(event, s, clock.now()) || record.rating === undefined) return
    if (queue.hasPending(ratingKey(req.eventId, req.token, req.productId))) return
    const memo = normalizeMemo(record.memo)
    const same =
      record.rating === req.rating &&
      memo === req.memo &&
      record.tags.length === req.tags.length &&
      record.tags.every((tag, i) => tag === req.tags[i])
    if (same) return
    queue.enqueue({ action: 'saveRating', token: req.token, eventId: req.eventId, productId: req.productId, rating: record.rating, tags: [...record.tags], memo })
  }

  /** 수신 동의, 한 병이 서버에 반영됨: 요청에 든 필드만 확인된 값을 갱신하고 그 필드의 지난 거부 사유를 지운다 */
  function onProfileSaved(req: UpdateProfileRequest): void {
    const s = peekSession(req.eventId)
    if (!s || s.token !== req.token) return
    const consent = req.consentSms !== undefined && (s.consentSmsSynced !== req.consentSms || s.consentError !== undefined)
    const pick = req.homePick !== undefined && (s.homePickSynced !== req.homePick || s.homePickError !== undefined)
    if (!consent && !pick) return
    updateSession(req.eventId, (cur) => {
      let next = cur
      if (consent && req.consentSms !== undefined) next = withoutConsentError({ ...next, consentSmsSynced: req.consentSms })
      if (pick && req.homePick !== undefined) next = withoutHomePickError({ ...next, homePickSynced: req.homePick })
      return next
    })
  }

  /**
   * 수신 동의, 한 병 변경이 재시도 불가 오류(서버 시계 기준 write_locked 등)로 거부됨: 요청에 든 필드만 화면 값을
   * 서버에 있는 값으로 되돌리고 사유를 남긴다. 그 사이 다시 바꿔 큐에 새 값이 있으면 그 결과를 기다린다
   * (큐가 필드 단위로 합치므로 새 요청에도 거부된 필드가 들어 있다). 서버 값을 모르면(옛 세션) 화면 값을 그대로 둔다
   */
  function onProfileRejected(req: UpdateProfileRequest, error: ApiFailure): void {
    const s = peekSession(req.eventId)
    if (!s || s.token !== req.token || queue.hasPending(profileKey(req.eventId, req.token))) return
    updateSession(req.eventId, (cur) => {
      let next = cur
      if (req.consentSms !== undefined) next = { ...next, consentSms: next.consentSmsSynced ?? next.consentSms, consentError: error }
      if (req.homePick !== undefined) {
        const synced = next.homePickSynced
        next = { ...(synced === undefined ? next : withHomePick(next, synced)), homePickError: error }
      }
      return next
    })
  }

  /** 큐에 남은 (아직 서버에 반영되지 않은) 이 참석자의 updateProfile. 필드 단위로 합쳐져 있다 */
  function pendingProfile(eventId: string, token: string): UpdateProfileRequest | undefined {
    for (const req of queue.list()) {
      if (req.action === 'updateProfile' && req.eventId === eventId && req.token === token) return req
    }
    return undefined
  }

  /** 큐에 남은 (아직 서버에 반영되지 않은) 제품별 saveRating */
  function pendingRatings(eventId: string, token: string): Partial<Record<ProductId, SaveRatingRequest>> {
    const out: Partial<Record<ProductId, SaveRatingRequest>> = {}
    for (const req of queue.list()) {
      if (req.action === 'saveRating' && req.eventId === eventId && req.token === token) out[req.productId] = req
    }
    return out
  }

  /**
   * 등록 완료. 서버 토큰이 기기 토큰과 다르면(같은 이름 + 전화번호가 이미 있어 복원, 또는 토큰 충돌)
   * 보류 중인 요청의 토큰을 서버 토큰으로 바꾸고, 서버 기록과 기기 기록을 병합한다
   */
  function onJoined(req: QueuedJoinRequest, data: JoinData): void {
    const { eventId, clientToken } = req
    if (queue.hasPending(joinKey(eventId, clientToken))) return
    const token = data.token
    // 세션이 바뀌었어도(나가기) 보류된 기록은 서버 토큰으로 보낸다
    if (token !== clientToken) queue.retoken(eventId, clientToken, token)
    // 관리자 확인 결과를 기기에 남긴다 (다음 입장부터 응답 전에 운영 탭을 보인다)
    if (data.admin === true) writeText(storage, ADMIN_DEVICE_KEY, '1')
    else removeKey(storage, ADMIN_DEVICE_KEY)
    const s = peekSession(eventId)
    if (!s || s.token !== clientToken) return
    const fromServer: TastingRecords = {}
    for (const r of data.ratings) {
      fromServer[r.productId] = { productId: r.productId, rating: r.rating, tags: [...r.tags], memo: r.memo, updatedAt: r.updatedAt }
    }
    const pending = pendingRatings(eventId, token)
    const records = mergeJoinRecords(fromServer, s.records, pending)
    // 수신 동의와 한 병은 서버 값 (등록 전에 바꾼 값이 큐에 남아 있으면 그 값이 곧 반영되므로 기기 값. 필드 단위)
    const profile = pendingProfile(eventId, token)
    // 복원인데 입장 폼에서 수신 동의를 켰고 서버 값은 꺼짐: 이번에 켠 값을 따른다 (서버 join은 복원이면 폼 값을 쓰지 않는다)
    // 폼에서 켜지 않은 것은 철회로 보지 않는다(서버 값 유지). 등록 전에 바꾼 값이 큐에 있으면 그 값이 곧 반영되므로 건드리지 않는다
    const optIn = data.restored && req.consentSms && !data.consentSms && profile?.consentSms === undefined
    const consentSms = profile?.consentSms !== undefined ? s.consentSms : optIn || data.consentSms
    const next: Session = {
      eventId,
      token,
      registration: 'registered',
      consentSms,
      consentSmsSynced: data.consentSms,
      records,
      savedAt: new Date(clock.now()).toISOString(),
    }
    const order = getEvent(eventId)?.order ?? []
    // 구버전 서버(homePick 없음)면 서버 값을 모르므로 기기 값을 그대로 둔다
    const serverPick = data.homePick === undefined ? undefined : resolveHomePick(order, data.homePick)
    const homePick = profile?.homePick !== undefined || serverPick === undefined ? (s.homePick ?? null) : serverPick
    if (homePick !== null) next.homePick = homePick
    if (serverPick !== undefined) next.homePickSynced = serverPick
    if (data.admin === true) next.admin = true
    joinedCount.set(eventId, (joinedCount.get(eventId) ?? 0) + 1)
    setSession(eventId, next)
    if (optIn) queue.enqueue({ action: 'updateProfile', token, eventId, consentSms: true })
    resendLocalRecords(eventId, token, records, fromServer, pending)
  }

  /**
   * 병합 결과에서 기기 기록을 고른 제품(서버에 없거나 서버보다 늦음) 중 큐에 없는 것을 다시 보낸다
   * 예: 참석자 행이 지워져 invalid_token으로 버려진 저장, 그 전에 서버에 갔던 기록 (다시 입장하면 서버에는 기록이 없다)
   * 큐에 남은 변경(pending)은 이미 보낼 예정이라 건드리지 않는다. 선호 없는 초안은 서버가 받지 않으므로 보내지 않는다
   */
  function resendLocalRecords(
    eventId: string,
    token: string,
    records: TastingRecords,
    fromServer: TastingRecords,
    pending: Partial<Record<ProductId, SaveRatingRequest>>,
  ): void {
    const event = getEvent(eventId)
    if (!event || isWriteLocked(event, clock.now())) return
    const resend: SaveRatingRequest[] = []
    for (const [productId, record] of Object.entries(records)) {
      // mergeJoinRecords는 고른 쪽 객체를 그대로 돌려준다. 서버 객체면 서버에 이미 있는 기록
      if (!record || record.rating === undefined || pending[productId] || record === fromServer[productId]) continue
      resend.push({
        action: 'saveRating',
        token,
        eventId,
        productId,
        rating: record.rating,
        tags: [...record.tags],
        memo: normalizeMemo(record.memo),
      })
    }
    // 등록으로 보류가 풀린 기록과 함께 한 묶음으로 보낸다
    queue.enqueueMany(resend)
  }

  function join(eventId: string, input: JoinInput): JoinOutcome {
    if (!getEvent(eventId)) return { ok: false, error: 'unknown_event' }
    const checked = validateJoin(input)
    if (!checked.ok) return { ok: false, error: 'invalid_input', fields: checked.errors }
    // 등록이 끝나지 않은 세션(전송 중, 실패)은 같은 토큰과 기록을 이어 쓴다 (다시 입장 = 등록 재시도)
    const current = getSession(eventId)
    const reuse = current && current.registration !== 'registered' ? current : null
    const session: Session = {
      eventId,
      token: reuse?.token ?? createToken(),
      registration: 'pending',
      consentSms: input.consentSms,
      records: reuse?.records ?? {},
      savedAt: new Date(clock.now()).toISOString(),
    }
    // 등록 전에 고른 한 병도 이어 쓴다 (보낼 값은 큐에 보류돼 있다)
    if (reuse?.homePick !== undefined) session.homePick = reuse.homePick
    // 등록 요청을 먼저 큐에 넣고 세션을 연다. 구독자가 알림 안에서 getSession을 부르면
    // 큐에 등록 요청이 없는 pending 세션을 "요청이 사라짐"으로 보고 failed로 바꾸기 때문
    queue.enqueue({
      action: 'join',
      eventId,
      name: checked.value.name,
      phone: checked.value.phone,
      consentPrivacy: true,
      consentSms: input.consentSms,
      clientToken: session.token,
    })
    // 등록 실패 전에 바꾼 수신 동의가 보류돼 있으면 방금 입장 폼에서 고른 값으로 덮는다
    // (그대로 두면 등록 뒤 옛 값이 서버에 가고, 화면은 폼 값을 보여 어긋난다)
    if (reuse && queue.hasPending(profileKey(eventId, reuse.token))) {
      queue.enqueue({ action: 'updateProfile', token: reuse.token, eventId, consentSms: input.consentSms })
    }
    setSession(eventId, session)
    return { ok: true, session, pending: true }
  }

  function saveRating(eventId: string, productId: ProductId, patch: RatingPatch, opts: { debounce?: boolean } = {}): SaveOutcome {
    const event = getEvent(eventId)
    if (!event) return { ok: false, error: 'unknown_event' }
    const session = getSession(eventId)
    if (!session) return { ok: false, error: 'no_session' }
    if (isSessionWriteLocked(event, session, clock.now())) return { ok: false, error: 'write_locked' }
    const group = getProductGroup(event, productId)
    if (!group) return { ok: false, error: 'invalid_input', reason: 'product_unknown' }
    if (patch.rating !== undefined && !isRating(patch.rating)) {
      return { ok: false, error: 'invalid_input', reason: 'rating_invalid' }
    }
    if (patch.tags !== undefined) {
      const tags = validateTags(patch.tags, group)
      if (!tags.ok) return { ok: false, error: 'invalid_input', reason: tags.error }
    }
    if (patch.memo !== undefined) {
      const memo = validateMemo(patch.memo)
      if (!memo.ok) return { ok: false, error: 'invalid_input', reason: memo.error }
    }

    const prev = session.records[productId] ?? createEmptyRecord(productId)
    const record: TastingRecord = { ...prev }
    if (patch.rating !== undefined) record.rating = patch.rating
    if (patch.tags !== undefined) record.tags = [...patch.tags]
    // 입력 중인 원문을 그대로 둔다 (공백 정리는 보낼 때)
    if (patch.memo !== undefined) record.memo = patch.memo
    updateSession(eventId, (s) => ({ ...s, records: { ...s.records, [productId]: record } }))

    if (record.rating === undefined) return { ok: true, record, queued: false }
    const memoOnly = patch.rating === undefined && patch.tags === undefined && patch.memo !== undefined
    const debounce = opts.debounce ?? memoOnly
    // 창이 겹치면 큐가 더 늦게 끝나는 쪽 기준으로 한 건으로 합친다
    queue.enqueue(
      {
        action: 'saveRating',
        token: session.token,
        eventId,
        productId,
        rating: record.rating,
        tags: [...record.tags],
        memo: normalizeMemo(record.memo),
      },
      debounce ? { debounceMs: MEMO_DEBOUNCE_MS } : { debounceMs: RATING_COALESCE_MS, maxWaitMs: RATING_MAX_WAIT_MS },
    )
    return { ok: true, record, queued: true }
  }

  function updateConsentSms(eventId: string, consentSms: boolean): ActionOutcome {
    const event = getEvent(eventId)
    if (!event) return { ok: false, error: 'unknown_event' }
    const session = getSession(eventId)
    if (!session) return { ok: false, error: 'no_session' }
    if (isSessionWriteLocked(event, session, clock.now())) return { ok: false, error: 'write_locked' }
    // 큐에 보낼 수신 동의가 있는지 (한 병만 기다리는 요청은 수신 동의의 서버 값을 바꾸지 않는다)
    const waiting = pendingProfile(eventId, session.token)?.consentSms !== undefined
    // 이미 그 값이고 보낼 것도 없으면 아무것도 하지 않는다
    if (consentSms === session.consentSms && !waiting && session.consentError === undefined) return { ok: true }
    updateSession(eventId, (s) => {
      const next: Session = withoutConsentError({ ...s, consentSms })
      // 서버 값을 모르는 옛 세션: 등록됐고 보낼 것이 없으면 바꾸기 전 값이 서버 값이다 (거부되면 되돌릴 기준)
      if (next.consentSmsSynced === undefined && s.registration === 'registered' && !waiting) next.consentSmsSynced = s.consentSms
      return next
    })
    queue.enqueue({ action: 'updateProfile', token: session.token, eventId, consentSms })
    return { ok: true }
  }

  function updateHomePick(eventId: string, productId: ProductId | null): ActionOutcome {
    const event = getEvent(eventId)
    if (!event) return { ok: false, error: 'unknown_event' }
    const session = getSession(eventId)
    if (!session) return { ok: false, error: 'no_session' }
    if (isSessionWriteLocked(event, session, clock.now())) return { ok: false, error: 'write_locked' }
    if (productId !== null && (!event.order.includes(productId) || !isAllRated(event.order, session.records))) {
      return { ok: false, error: 'invalid_input' }
    }
    // 큐에 보낼 한 병이 있는지 (수신 동의만 기다리는 요청은 한 병의 서버 값을 바꾸지 않는다)
    const waiting = pendingProfile(eventId, session.token)?.homePick !== undefined
    if (productId === (session.homePick ?? null) && !waiting && session.homePickError === undefined) return { ok: true }
    updateSession(eventId, (s) => {
      const next = withHomePick(withoutHomePickError(s), productId)
      // 서버 값을 모르는 옛 세션: 등록됐고 보낼 것이 없으면 바꾸기 전 값이 서버 값이다 (거부되면 되돌릴 기준)
      if (next.homePickSynced === undefined && s.registration === 'registered' && !waiting) next.homePickSynced = s.homePick ?? null
      return next
    })
    queue.enqueue({ action: 'updateProfile', token: session.token, eventId, homePick: productId })
    return { ok: true }
  }

  function logClick(eventId: string, productId: ProductId, type: ProductClickType): ActionOutcome {
    const event = getEvent(eventId)
    if (!event) return { ok: false, error: 'unknown_event' }
    if (!event.order.includes(productId)) return { ok: false, error: 'invalid_input' }
    const session = getSession(eventId)
    if (!session) return { ok: false, error: 'no_session' }
    queue.enqueue({ action: 'logClick', token: session.token, eventId, productId, type })
    return { ok: true }
  }

  function logCardClick(eventId: string, type: CardClickType): ActionOutcome {
    if (!getEvent(eventId)) return { ok: false, error: 'unknown_event' }
    const session = getSession(eventId)
    if (!session) return { ok: false, error: 'no_session' }
    queue.enqueue({ action: 'logClick', token: session.token, eventId, type })
    return { ok: true }
  }

  function flushProduct(eventId: string, productId: ProductId): void {
    queue.flushDebounced((req) => req.action === 'saveRating' && req.eventId === eventId && req.productId === productId)
  }

  /** 이 세션의 큐에 남은 saveRating 제품 (넣은 순서) */
  function pendingProductList(eventId: string, token: string): ProductId[] {
    const ids: ProductId[] = []
    for (const req of queue.list()) {
      if (req.action === 'saveRating' && req.eventId === eventId && req.token === token && !ids.includes(req.productId)) {
        ids.push(req.productId)
      }
    }
    return ids
  }

  const pendingIdsCache = new Map<string, { signature: string; ids: ReadonlySet<ProductId> }>()

  function getPendingProductIds(eventId: string): ReadonlySet<ProductId> {
    const session = peekSession(eventId)
    const list = session ? pendingProductList(eventId, session.token) : []
    const signature = [...list].sort().join('|')
    const cached = pendingIdsCache.get(eventId)
    if (cached?.signature === signature) return cached.ids
    const ids: ReadonlySet<ProductId> = new Set(list)
    pendingIdsCache.set(eventId, { signature, ids })
    return ids
  }

  async function flushAll(eventId: string, opts: { timeoutMs?: number } = {}): Promise<FlushOutcome> {
    if (!getSession(eventId)) return { ok: false, error: 'no_session', pending: 0 }
    const rejectsBefore = ratingRejects
    queue.sendAllNow()
    await queue.whenSettled(opts.timeoutMs ?? FLUSH_ALL_TIMEOUT_MS)
    // 기다리는 동안 등록이 끝나 토큰이 바뀌었을 수 있다
    const session = getSession(eventId)
    if (!session) return { ok: false, error: 'no_session', pending: 0 }
    const pending = pendingProductList(eventId, session.token).length
    if (ratingRejects !== rejectsBefore && lastRatingReject) return { ok: false, error: lastRatingReject, pending }
    if (pending === 0) return { ok: true }
    if (session.registration !== 'registered') return { ok: false, error: 'not_registered', pending }
    const status = queue.getStatus()
    // 재시도 대기면 마지막 실패 사유, 대기 상한을 넘겨 아직 전송 중이면 timeout
    return { ok: false, error: status.error ?? (env.isOnline() ? 'timeout' : 'network'), pending }
  }

  /** 회차별 마지막 결과. 참석자가 바뀌면 쓰지 않도록 토큰과 함께 둔다 */
  const lastResults = new Map<string, { token: string; data: ResultsData }>()

  function keepResults(eventId: string, token: string, out: ApiResult<ResultsData>): void {
    if (out.ok) lastResults.set(eventId, { token, data: out.data })
  }

  function getCachedResults(eventId: string): ResultsData | null {
    const kept = lastResults.get(eventId)
    return kept && kept.token === getSession(eventId)?.token ? kept.data : null
  }

  async function fetchResults(eventId: string, opts: { waitForSync?: boolean } = {}): Promise<ResultsOutcome> {
    if (!getSession(eventId)) return { ok: false, error: 'no_session', ms: 0 }
    // 모아 보내기 창의 기록은 늘 바로 보낸다. 반영까지 기다릴지는 선택
    queue.flushDebounced()
    if (opts.waitForSync ?? true) await queue.whenSettled()
    // 기다리는 동안 등록이 끝나 토큰이 바뀌었을 수 있다
    const session = getSession(eventId)
    if (!session) return { ok: false, error: 'no_session', ms: 0 }
    if (session.registration !== 'registered') return { ok: false, error: 'not_registered', ms: 0 }
    const { token } = session
    const joined = joinedCount.get(eventId) ?? 0
    const out = await transport({ action: 'results', token, eventId })
    keepResults(eventId, token, out)
    // 서버가 참석자를 모름: 쓰기 거부, verifySession과 같이 등록 실패로 바꾼다 (응답 대기 중 다시 입장했으면 그대로)
    if (!out.ok && out.error === 'invalid_token' && (joinedCount.get(eventId) ?? 0) === joined) markTokenRejected(eventId, token)
    return out
  }

  /** 회차별 확인 여부 (이번 로드에서 한 번만) */
  const verifyStarted = new Set<string>()
  const verifyOffline = new Map<string, () => void>()

  async function sendVerify(eventId: string): Promise<void> {
    const session = getSession(eventId)
    if (!session || session.registration !== 'registered') return
    const { token } = session
    const joined = joinedCount.get(eventId) ?? 0
    let out: ApiResult<ResultsData>
    try {
      out = await transport({ action: 'results', token, eventId })
    } catch {
      return
    }
    // 확인 응답도 결과라서 남겨 둔다 (결과 화면 첫 진입을 바로 그림)
    keepResults(eventId, token, out)
    if (out.ok || out.error !== 'invalid_token') return
    if ((joinedCount.get(eventId) ?? 0) !== joined) return
    markTokenRejected(eventId, token)
  }

  function verifySession(eventId: string): Promise<void> {
    if (verifyStarted.has(eventId)) return Promise.resolve()
    verifyStarted.add(eventId)
    const session = getSession(eventId)
    if (!session || session.registration !== 'registered') return Promise.resolve()
    if (env.isOnline()) return sendVerify(eventId)
    // 오프라인: 연결이 돌아오면 한 번 (그때 상태로 다시 판단)
    verifyOffline.set(
      eventId,
      env.onOnline(() => {
        verifyOffline.get(eventId)?.()
        verifyOffline.delete(eventId)
        void sendVerify(eventId)
      }),
    )
    return Promise.resolve()
  }

  function adminToken(sessionEventId: string): string | null {
    const s = getSession(sessionEventId)
    return s && s.registration === 'registered' ? s.token : null
  }

  async function adminOverview(sessionEventId: string, targetEventId: string, pin: string) {
    const token = adminToken(sessionEventId)
    if (!token) return { ok: false as const, error: 'invalid_token' as const, ms: 0 }
    return transport({ action: 'adminOverview', token, eventId: targetEventId, pin })
  }

  async function adminSetHidden(
    sessionEventId: string,
    targetEventId: string,
    pin: string,
    target: { ref: string; productId: ProductId; hidden: boolean },
  ) {
    const token = adminToken(sessionEventId)
    if (!token) return { ok: false as const, error: 'invalid_token' as const, ms: 0 }
    return transport({ action: 'adminSetHidden', token, eventId: targetEventId, pin, ...target })
  }

  return {
    mode,
    join,
    getSession,
    subscribeSession(eventId, listener) {
      let set = sessionListeners.get(eventId)
      if (!set) sessionListeners.set(eventId, (set = new Set()))
      set.add(listener)
      return () => {
        set.delete(listener)
      }
    },
    reloadSession(eventId) {
      sessions.delete(eventId)
      notifySession(eventId, peekSession(eventId))
    },
    clearSession: (eventId) => setSession(eventId, null),
    saveRating,
    updateConsentSms,
    updateHomePick,
    logClick,
    logCardClick,
    fetchResults,
    getCachedResults,
    createResultsPoller: (eventId, onResult, opts = {}) => {
      const poller = createPoller({
        load: () => fetchResults(eventId, { waitForSync: false }),
        onResult,
        clock,
        env,
        ...(opts.intervalMs ? { intervalMs: opts.intervalMs } : {}),
      })
      // 보내던 기록이 모두 반영되는 순간 다시 조회 (저장 지연이 결과 첫 표시를 막지 않게)
      let pending = 0
      let off: (() => void) | undefined
      return {
        ...poller,
        start() {
          poller.start()
          pending = queue.getStatus().pending
          off ??= queue.subscribe((status) => {
            if (pending > 0 && status.pending === 0) poller.refresh()
            pending = status.pending
          })
        },
        stop() {
          off?.()
          off = undefined
          poller.stop()
        },
      }
    },
    getSaveStatus: () => queue.getStatus(),
    subscribeSaveStatus: (listener) => queue.subscribe(listener),
    retryNow: () => queue.flush(),
    flushPending: () => queue.flushDebounced(),
    flushProduct,
    flushAll,
    getPendingProductIds,
    verifySession,
    adminOverview,
    adminSetHidden,
    isAdminDevice: () => readText(storage, ADMIN_DEVICE_KEY) === '1',
    dispose: () => {
      verifyOffline.forEach((off) => off())
      verifyOffline.clear()
      queue.dispose()
    },
  }
}

let warnedMock = false

/** 기본 클라이언트: 브라우저 localStorage + VITE_API_URL 유무로 실제 호출 또는 목 API */
export function createDefaultApiClient(): ApiClient {
  const storage = getBrowserStorage()
  const url = getApiUrl()
  const mode = getApiMode(url)
  if (mode === 'mock' && import.meta.env.PROD && !warnedMock) {
    warnedMock = true
    // 배포본이 목 API로 돌면 기록이 시트에 가지 않는다
    console.warn('[api] VITE_API_URL이 비어 있어 목 API로 동작합니다. 기록은 이 기기에만 남습니다')
  }
  const transport = mode === 'http' ? createHttpTransport({ url }) : createMockTransport({ storage })
  const client = createApiClient({ transport, mode, storage })
  // 같은 기기의 다른 탭이 세션을 바꾸면 다시 읽는다 (storage 이벤트는 바꾼 탭이 아닌 다른 탭에서만 온다)
  // 재전송 큐(vp-queue)는 탭마다 메모리에 두고 다시 읽지 않는다. 다른 탭의 남은 요청은 그 탭이 보낸다
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key?.startsWith(SESSION_PREFIX)) client.reloadSession(e.key.slice(SESSION_PREFIX.length))
    })
  }
  return client
}
