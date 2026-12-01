// 회차별 세션 (localStorage `vp-session:<eventId>`)
// 토큰, 문자 수신 동의, 내 기록만 둔다. 이름과 전화번호는 저장하지 않는다 (다시 입장하면 서버 join으로 복원)

import { getEvent } from '../content/index.ts'
import type { FlavorTag, ProductId } from '../content/index.ts'
import type { TastingRecord, TastingRecords } from '../lib/record.ts'
import { isRating } from '../lib/validate.ts'
import { isObject, readJson, removeKey, writeJson, type KeyValueStorage } from './storage.ts'

export const SESSION_PREFIX = 'vp-session:'
const SESSION_VERSION = 1

export interface Session {
  eventId: string
  /** participants.id (UUID) */
  token: string
  consentSms: boolean
  records: TastingRecords
  /** 마지막으로 세션을 쓴 시각 (ISO 8601) */
  savedAt: string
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
  if (!isObject(raw) || raw.v !== SESSION_VERSION || raw.eventId !== eventId) return null
  if (typeof raw.token !== 'string' || !raw.token) return null
  if (typeof raw.consentSms !== 'boolean') return null
  const allowed = new Set<ProductId>(getEvent(eventId)?.order ?? [])
  const records: TastingRecords = {}
  if (isObject(raw.records)) {
    for (const [productId, value] of Object.entries(raw.records)) {
      if (!allowed.has(productId)) continue
      const record = parseRecord(productId, value)
      if (record) records[productId] = record
    }
  }
  return {
    eventId,
    token: raw.token,
    consentSms: raw.consentSms,
    records,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '',
  }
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
