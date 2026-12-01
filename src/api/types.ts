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

export type ApiRequest = JoinRequest | SaveRatingRequest | ResultsRequest | UpdateProfileRequest | LogClickRequest
export type ApiAction = ApiRequest['action']

/** 재전송 큐로 보내는 쓰기 요청 */
export type QueuedRequest = SaveRatingRequest | UpdateProfileRequest | LogClickRequest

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
  results: ResultsData
  updateProfile: EmptyData
  logClick: EmptyData
}

/** 호출 결과. ms는 왕복 시간 (목 API는 주입한 지연 포함) */
export type ApiResult<T> = { ok: true; data: T; ms: number } | { ok: false; error: ApiFailure; ms: number }

/** 요청 하나를 보내고 결과를 받는 함수. 실제 호출과 목 API가 같은 형태 */
export type Transport = <R extends ApiRequest>(req: R) => Promise<ApiResult<ApiDataMap[R['action']]>>
