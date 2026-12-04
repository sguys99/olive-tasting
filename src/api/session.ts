// 회차별 세션 (localStorage `vp-session:<eventId>`)
// 토큰, 등록 상태, 문자 수신 동의, 집에서도 즐기고 싶은 한 병, 내 기록만 둔다. 이름과 전화번호는 저장하지 않는다 (다시 입장하면 서버 join으로 복원)
// 저장 형식: v2 (registration 추가). v1은 서버 응답을 받은 뒤에만 만들었으므로 registered로 읽는다
// homePick 필드(12/2)는 선택이라 형식 번호를 올리지 않는다. 없는 옛 세션은 "고른 병 없음, 서버 값 모름"으로 읽는다

import { getEvent } from '../content/index.ts'
import type { FlavorTag, ProductId } from '../content/index.ts'
import type { TastingRecord, TastingRecords } from '../lib/record.ts'
import { isHomePickCandidate } from '../lib/homePick.ts'
import { isRating } from '../lib/validate.ts'
import { isObject, readJson, removeKey, writeJson, type KeyValueStorage } from './storage.ts'
import { isApiErrorCode, type ApiFailure, type SaveRatingRequest } from './types.ts'

export const SESSION_PREFIX = 'vp-session:'
const SESSION_VERSION = 2

/**
 * 서버 등록 상태 (낙관적 입장)
 * - pending: 기기에서 만든 토큰으로 바로 입장, 등록 요청을 백그라운드로 보내는 중. 기록은 저장되고 전송은 등록 뒤로 보류
 * - registered: 서버 등록 완료 (토큰이 participants.id와 같다)
 * - failed: 재시도해도 안 되는 오류(invalid_input, unknown_event, write_locked 등)로 등록 실패. 기록은 지우지 않고
 *   전송만 보류한다. 같은 기기에서 다시 입장(join)하면 같은 토큰과 기록으로 등록을 다시 시도한다
 *   등록 뒤에 서버가 참석자를 모른다고 거부(invalid_token: 운영자가 참석자 행을 지움 등)해도 failed로 바꾼다
 */
export type Registration = 'pending' | 'registered' | 'failed'

export interface Session {
  eventId: string
  /** participants.id (UUID). pending이면 기기에서 만든 값, 복원되면 서버 값으로 바뀐다 */
  token: string
  registration: Registration
  /** failed일 때 서버 오류 코드 */
  joinError?: ApiFailure
  /** 문자 수신 동의. 화면에 보이는 값 (바꾸면 서버 반영 전에 바로 바뀐다) */
  consentSms: boolean
  /**
   * 서버에 있다고 확인된 수신 동의 (join 응답, updateProfile 성공). 서버가 변경을 거부하면 이 값으로 되돌린다
   * 이 필드가 생기기 전 세션은 없을 수 있다 (등록 뒤 처음 바꿀 때 바꾸기 전 값으로 채운다)
   */
  consentSmsSynced?: boolean
  /** 수신 동의 변경이 서버에서 거부된 사유 (write_locked 등). 다시 바꾸거나 반영되면 지운다 */
  consentError?: ApiFailure
  /**
   * 집에서도 즐기고 싶은 한 병 (회차 제품 ID). 화면에 보이는 값, 없으면 고르지 않음
   * 고르기 규칙과 화면 상태는 src/lib/homePick.ts
   */
  homePick?: ProductId
  /**
   * 서버에 있다고 확인된 한 병 (join 응답, updateProfile 성공). null은 서버에도 없음, undefined는 모름(옛 세션, 구버전 서버)
   * 서버가 변경을 거부하면 이 값으로 되돌린다
   */
  homePickSynced?: ProductId | null
  /** 한 병 변경이 서버에서 거부된 사유. 다시 고르거나 반영되면 지운다 */
  homePickError?: ApiFailure
  /**
   * 서버가 쓰기(기록, 수신 동의, 한 병)를 write_locked로 거부함. 기기 시계로는 아직 잠기기 전이어도 쓰기 잠금으로 본다
   * (src/lib/lock.ts isSessionWriteLocked). 잠금은 풀리지 않으므로 한 번 켜면 지우지 않는다
   */
  serverLocked?: true
  /** 관리자 번호로 입장 (join 응답 admin). 화면의 "운영" 탭 표시용이며 권한은 서버가 토큰 + PIN으로 매번 확인한다 */
  admin?: true
  records: TastingRecords
  /** 마지막으로 세션을 쓴 시각 (ISO 8601) */
  savedAt: string
}

const REGISTRATIONS: readonly Registration[] = ['pending', 'registered', 'failed']

/** 이 기기가 관리자로 확인된 적 있음 ('1'). join 응답마다 갱신. 이름, 번호 없이 표시만 남긴다 */
export const ADMIN_DEVICE_KEY = 'vp-admin-device'

/**
 * 운영 탭 표시: 서버가 관리자로 확인한 세션, 또는 관리자로 확인된 적 있는 기기의 등록 중 세션
 * (join 응답을 기다리지 않고 탭을 보인다. 관리자가 아니라는 응답이 오면 기기 표시가 지워져 사라진다. 권한은 서버가 토큰 + PIN으로 확인)
 */
export function showsAdminTab(session: Session | null, adminDevice: boolean): boolean {
  return session?.admin === true || (adminDevice && session?.registration === 'pending')
}

export function sessionKey(eventId: string): string {
  return `${SESSION_PREFIX}${eventId}`
}

function parseRecord(productId: string, raw: unknown): TastingRecord | undefined {
  if (!isObject(raw)) return undefined
  if (raw.productId !== productId) return undefined
  if (raw.rating !== undefined && !isRating(raw.rating)) return undefined
  if (!Array.isArray(raw.tags) || !raw.tags.every((t) => typeof t === 'string')) return undefined
  if (typeof raw.memo !== 'string') return undefined
  if (raw.updatedAt !== undefined && typeof raw.updatedAt !== 'string') return undefined
  const record: TastingRecord = { productId, tags: [...(raw.tags as FlavorTag[])], memo: raw.memo }
  if (raw.rating !== undefined) record.rating = raw.rating
  if (raw.updatedAt !== undefined) record.updatedAt = raw.updatedAt
  return record
}

/**
 * 저장된 값 → 세션. 토큰이 없거나 형식이 어긋나면 null (입장 전으로 본다)
 * 기록은 손상된 제품만 버리고 나머지는 살린다
 */
export function parseSession(raw: unknown, eventId: string): Session | null {
  if (!isObject(raw) || (raw.v !== 1 && raw.v !== SESSION_VERSION) || raw.eventId !== eventId) return null
  if (typeof raw.token !== 'string' || !raw.token) return null
  if (typeof raw.consentSms !== 'boolean') return null
  const order = getEvent(eventId)?.order ?? []
  const allowed = new Set<ProductId>(order)
  const records: TastingRecords = {}
  if (isObject(raw.records)) {
    for (const [productId, value] of Object.entries(raw.records)) {
      if (!allowed.has(productId)) continue
      const record = parseRecord(productId, value)
      if (record) records[productId] = record
    }
  }
  let registration: Registration = 'registered'
  if (raw.v === SESSION_VERSION) {
    if (!REGISTRATIONS.includes(raw.registration as Registration)) return null
    registration = raw.registration as Registration
  }
  const session: Session = {
    eventId,
    token: raw.token,
    registration,
    consentSms: raw.consentSms,
    records,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '',
  }
  const joinError = raw.joinError
  if (registration === 'failed' && isFailure(joinError)) session.joinError = joinError
  if (typeof raw.consentSmsSynced === 'boolean') session.consentSmsSynced = raw.consentSmsSynced
  if (isFailure(raw.consentError)) session.consentError = raw.consentError
  // 회차 밖의 값(손상, 회차 교체)은 버린다
  if (isHomePickCandidate(order, raw.homePick)) session.homePick = raw.homePick
  if (raw.homePickSynced === null || isHomePickCandidate(order, raw.homePickSynced)) session.homePickSynced = raw.homePickSynced
  if (isFailure(raw.homePickError)) session.homePickError = raw.homePickError
  if (raw.serverLocked === true) session.serverLocked = true
  if (raw.admin === true) session.admin = true
  return session
}

function isFailure(value: unknown): value is ApiFailure {
  return isApiErrorCode(value) || value === 'network' || value === 'timeout'
}

function time(iso: string | undefined): number {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : 0
}

/**
 * join 응답의 서버 기록과 기기 기록을 제품별로 합친다 (다른 기기에서 쓴 기록 복원)
 * 1) 아직 보내지 않은 변경(pending: 큐에 남은 saveRating)이 있으면 기기 값. 기기 기록이 없으면 보낼 요청 값
 * 2) 한쪽에만 있으면 그쪽
 * 3) 둘 다 있으면 updatedAt(서버 저장 시각)이 더 늦은 쪽. 기기 기록에 updatedAt이 없으면(선호 없는 초안 등) 서버
 * 고른 쪽 기록 객체를 복사하지 않고 그대로 넣는다 (client가 서버 기록을 골랐는지 같은 객체인지로 판단)
 */
export function mergeJoinRecords(
  server: TastingRecords,
  local: TastingRecords,
  pending: Partial<Record<ProductId, SaveRatingRequest>>,
): TastingRecords {
  const merged: TastingRecords = {}
  const ids = new Set<ProductId>([...Object.keys(server), ...Object.keys(local), ...Object.keys(pending)])
  for (const productId of ids) {
    const s = server[productId]
    const l = local[productId]
    const p = pending[productId]
    let pick: TastingRecord | undefined
    if (p) {
      pick = l && l.rating !== undefined ? l : { productId, rating: p.rating, tags: [...p.tags], memo: p.memo }
    } else if (!s || !l) {
      pick = s ?? l
    } else {
      pick = l.updatedAt !== undefined && time(l.updatedAt) > time(s.updatedAt) ? l : s
    }
    if (pick) merged[productId] = pick
  }
  return merged
}

/** 읽기 실패, 손상이면 null */
export function loadSession(storage: KeyValueStorage, eventId: string): Session | null {
  return parseSession(readJson(storage, sessionKey(eventId)), eventId)
}

/** 저장 실패(용량 초과 등)하면 false. 화면 상태는 메모리 세션으로 계속 간다 */
export function saveSession(storage: KeyValueStorage, session: Session): boolean {
  return writeJson(storage, sessionKey(session.eventId), { v: SESSION_VERSION, ...session })
}

export function removeSession(storage: KeyValueStorage, eventId: string): void {
  removeKey(storage, sessionKey(eventId))
}
