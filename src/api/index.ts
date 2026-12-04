// src/api 공개 API. 화면은 이 파일에서만 가져온다
// 기본 클라이언트는 처음 쓸 때 만든다 (VITE_API_URL이 비어 있으면 목 API)

import { createDefaultApiClient, type ApiClient } from './client.ts'
import { createMockControls, type MockControls } from './mock.ts'
import { getBrowserStorage } from './storage.ts'

// 개발 서버 HMR로 이 모듈이 다시 실행되면 만들어 둔 클라이언트를 이어 쓴다
// (새로 만들면 큐와 세션 캐시를 가진 인스턴스가 둘이 되어 서로의 기록을 덮는다. 배포 빌드에서는 import.meta.hot이 없다)
let client = import.meta.hot?.data.client as ApiClient | undefined

/** 앱 전체가 함께 쓰는 클라이언트 */
export function getApiClient(): ApiClient {
  if (!client) {
    client = createDefaultApiClient()
    if (import.meta.hot) import.meta.hot.data.client = client
  }
  return client
}

// 화면용 함수 (기본 클라이언트에 위임)
export const join: ApiClient['join'] = (...args) => getApiClient().join(...args)
export const getSession: ApiClient['getSession'] = (...args) => getApiClient().getSession(...args)
export const subscribeSession: ApiClient['subscribeSession'] = (...args) => getApiClient().subscribeSession(...args)
export const clearSession: ApiClient['clearSession'] = (...args) => getApiClient().clearSession(...args)
export const saveRating: ApiClient['saveRating'] = (...args) => getApiClient().saveRating(...args)
export const updateConsentSms: ApiClient['updateConsentSms'] = (...args) => getApiClient().updateConsentSms(...args)
export const logClick: ApiClient['logClick'] = (...args) => getApiClient().logClick(...args)
export const updateHomePick: ApiClient['updateHomePick'] = (...args) => getApiClient().updateHomePick(...args)
export const logCardClick: ApiClient['logCardClick'] = (...args) => getApiClient().logCardClick(...args)
export const fetchResults: ApiClient['fetchResults'] = (...args) => getApiClient().fetchResults(...args)
export const getCachedResults: ApiClient['getCachedResults'] = (...args) => getApiClient().getCachedResults(...args)
export const createResultsPoller: ApiClient['createResultsPoller'] = (...args) =>
  getApiClient().createResultsPoller(...args)
export const getSaveStatus: ApiClient['getSaveStatus'] = () => getApiClient().getSaveStatus()
export const subscribeSaveStatus: ApiClient['subscribeSaveStatus'] = (...args) =>
  getApiClient().subscribeSaveStatus(...args)
export const retryNow: ApiClient['retryNow'] = () => getApiClient().retryNow()
export const flushPending: ApiClient['flushPending'] = () => getApiClient().flushPending()
export const flushProduct: ApiClient['flushProduct'] = (...args) => getApiClient().flushProduct(...args)
export const flushAll: ApiClient['flushAll'] = (...args) => getApiClient().flushAll(...args)
export const getPendingProductIds: ApiClient['getPendingProductIds'] = (...args) => getApiClient().getPendingProductIds(...args)
export const verifySession: ApiClient['verifySession'] = (...args) => getApiClient().verifySession(...args)
export const adminOverview: ApiClient['adminOverview'] = (...args) => getApiClient().adminOverview(...args)
export const adminSetHidden: ApiClient['adminSetHidden'] = (...args) => getApiClient().adminSetHidden(...args)
export const isAdminDevice: ApiClient['isAdminDevice'] = () => getApiClient().isAdminDevice()

/** 'mock'이면 목 API (개발 표시용) */
export function getApiModeInUse(): ApiClient['mode'] {
  return getApiClient().mode
}

/** 목 API 개발 설정 (지연, 실패 주입, 시드, 쓰기 잠금, 데이터 초기화) */
export function getMockControls(): MockControls {
  return createMockControls(getBrowserStorage())
}

export {
  createApiClient,
  createDefaultApiClient,
  FLUSH_ALL_TIMEOUT_MS,
  MEMO_DEBOUNCE_MS,
  RATING_COALESCE_MS,
  RATING_MAX_WAIT_MS,
} from './client.ts'
export type {
  ActionOutcome,
  ApiClient,
  ApiClientOptions,
  FlushFailure,
  FlushOutcome,
  JoinInput,
  JoinOutcome,
  LocalFailure,
  RatingPatch,
  ResultsOutcome,
  SaveOutcome,
} from './client.ts'
export type { Registration, Session } from './session.ts'
export { showsAdminTab } from './session.ts'
export type { SaveState, SaveStatus } from './queue.ts'
export type { Poller } from './poller.ts'
export { RESULTS_POLL_MS } from './poller.ts'
export { getApiMode, getApiUrl, warmUpServer, type ApiMode } from './transport.ts'
export { createMemoryStorage, type KeyValueStorage } from './storage.ts'
export { MOCK_KEYS, type MockControls } from './mock.ts'
export { isRetryable } from './types.ts'
export type { ApiErrorCode, ApiFailure, ApiResult, CardClickType, ClickType, ProductClickType } from './types.ts'
