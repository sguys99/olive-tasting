// API 계약 타입. apps-script/Code.gs의 요청, 응답 형태와 같다
// 응답에 이름과 전화번호는 없다 (join 요청에만 들어간다)

import type { FlavorTag, ProductId, Rating } from '../content/index.ts'
import type { ResultsData } from '../lib/results.ts'

/** 서버 오류 코드 (항상 HTTP 200 + ok:false) */
export type ApiErrorCode =
  | 'invalid_input'
  | 'unknown_event'
  | 'invalid_token'
  | 'write_locked'
  | 'result_locked'
  | 'busy'
  | 'server_error'

export const API_ERROR_CODES: readonly ApiErrorCode[] = [
  'invalid_input',
  'unknown_event',
  'invalid_token',
  'write_locked',
  'result_locked',
  'busy',
  'server_error',
]

/** 서버 오류 + 전송 실패 (network: 연결 실패, timeout: 응답 시간 초과) */
export type ApiFailure = ApiErrorCode | 'network' | 'timeout'

/** 다시 보내면 성공할 수 있는 실패. 나머지는 재시도해도 같은 결과 */
export const RETRYABLE_FAILURES: readonly ApiFailure[] = ['busy', 'server_error', 'network', 'timeout']

export function isRetryable(error: ApiFailure): boolean {
  return RETRYABLE_FAILURES.includes(error)
}

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && (API_ERROR_CODES as readonly string[]).includes(value)
}

export type ClickType = 'shop' | 'share'

export interface JoinRequest {
  action: 'join'
  eventId: string
  name: string
  /** 숫자만 */
  phone: string
  consentPrivacy: true
  consentSms: boolean
  /**
   * 휴대폰이 미리 만든 토큰 (UUID, 선택). 신규 등록이면 서버가 이 값을 participants.id로 쓴다
   * 같은 이름 + 전화번호가 이미 있으면(복원) 무시, 다른 사람이 이미 쓴 값이거나 형식 오류면 서버가 새로 발급
   */
  clientToken?: string
}

export interface SaveRatingRequest {
  action: 'saveRating'
  token: string
  eventId: string
  productId: ProductId
  rating: Rating
  tags: FlavorTag[]
  memo: string
}

/** saveRatings의 항목 (saveRating에서 action, token, eventId를 뺀 값) */
export type SaveRatingItem = Pick<SaveRatingRequest, 'productId' | 'rating' | 'tags' | 'memo'>

/** 묶어 보내기 상한 (Code.gs CONFIG.LIMITS.BATCH_MAX, 한 회차 제품 수) */
export const SAVE_RATINGS_MAX = 6

/**
 * 여러 제품의 기록을 한 요청으로 (Code.gs 2026-12-02.2부터). 같은 제품이 여러 번이면 마지막 값
 * 항목 중 하나라도 잘못되면 전체 invalid_input. 구버전 서버도 모르는 동작이라 invalid_input
 */
export interface SaveRatingsRequest {
  action: 'saveRatings'
  token: string
  eventId: string
  items: SaveRatingItem[]
}

export interface ResultsRequest {
  action: 'results'
  token: string
  eventId: string
}

export interface UpdateProfileRequest {
  action: 'updateProfile'
  token: string
  eventId: string
  consentSms: boolean
}

export interface LogClickRequest {
  action: 'logClick'
  token: string
  eventId: string
  productId: ProductId
  type: ClickType
}

export type ApiRequest =
  | JoinRequest
  | SaveRatingRequest
  | SaveRatingsRequest
  | ResultsRequest
  | UpdateProfileRequest
  | LogClickRequest
export type ApiAction = ApiRequest['action']

/** 재전송 큐로 보내는 쓰기 요청. join은 낙관적 입장의 백그라운드 등록 (clientToken 필수) */
export type QueuedJoinRequest = JoinRequest & { clientToken: string }
export type QueuedRequest = QueuedJoinRequest | SaveRatingRequest | UpdateProfileRequest | LogClickRequest
/** 참석자 토큰이 필요한 쓰기 요청 (등록 전에는 큐에서 보류) */
export type TokenRequest = SaveRatingRequest | UpdateProfileRequest | LogClickRequest

/** join 응답의 기존 기록 (복원 시) */
export interface JoinRating {
  productId: ProductId
  rating: Rating
  tags: FlavorTag[]
  memo: string
  updatedAt: string
}

export interface JoinData {
  /** participants.id (UUID) */
  token: string
  /** 복원이면 기존 값 */
  consentSms: boolean
  restored: boolean
  ratings: JoinRating[]
}

export interface SaveRatingData {
  updatedAt: string
}

export type EmptyData = Record<string, never>

/** 동작별 성공 응답 (ok 필드 제외) */
export interface ApiDataMap {
  join: JoinData
  saveRating: SaveRatingData
  /** 묶음 전체가 같은 시각 */
  saveRatings: SaveRatingData
  results: ResultsData
  updateProfile: EmptyData
  logClick: EmptyData
}

/** 호출 결과. ms는 왕복 시간 (목 API는 주입한 지연 포함) */
export type ApiResult<T> = { ok: true; data: T; ms: number } | { ok: false; error: ApiFailure; ms: number }

export interface SendOptions {
  /**
   * 화면을 끄거나 앱을 전환할 때: fetch keepalive로 보내 페이지가 멈추거나 닫혀도 요청이 서버에 닿게 한다
   * (본문 합계 64KB 제한. 요청 하나는 BODY_MAX 4000자 이하)
   */
  keepalive?: boolean
}

/** 요청 하나를 보내고 결과를 받는 함수. 실제 호출과 목 API가 같은 형태 */
export type Transport = <R extends ApiRequest>(req: R, options?: SendOptions) => Promise<ApiResult<ApiDataMap[R['action']]>>
