// 목 API. VITE_API_URL이 비어 있을 때 Apps Script 대신 같은 계약, 같은 오류 코드로 응답한다
// - 검증은 src/lib(validateJoin, validateRatingInput, isWriteLocked), 결과는 buildResults로 만든다
// - 저장은 localStorage `vp-mock:db` (새로고침해도 유지). 이름과 전화번호 원문은 저장하지 않고 해시만 둔다
// - 개발용 설정 (localStorage, 요청마다 다시 읽음)
//   vp-mock:delay  "300-900"(기본) | "0" | "1500"           응답 지연(ms)
//   vp-mock:fail   "network" | "timeout:0.3" | "busy" ...   실패 주입. ":비율"이 없으면 항상
//   vp-mock:seed   "0"이면 가짜 참석자 시드 끔 (기본 켜짐, db를 새로 만들 때만 적용)
//   vp-mock:writeLocked "1"이면 쓰기 잠금 상태로 응답
// - 관리자(2026-12-04.1): 가짜 번호 010-0000-9999로 입장하면 관리자, PIN은 0000 (실서버 값은 Script Properties에만)

import { getEvent, getFlavorTags, listEventIds } from '../content/index.ts'
import type { FlavorTag, ProductId, Rating, TastingEvent } from '../content/index.ts'
import { isWriteLocked } from '../lib/lock.ts'
import { getGroupProductIds, PRODUCT_GROUPS } from '../lib/record.ts'
import { buildResults, type ResultRow } from '../lib/results.ts'
import { isUuid, validateJoin, validateRatingInput, type RatingFields } from '../lib/validate.ts'
import { devLog, systemClock, type Clock } from './env.ts'
import { isObject, readJson, readText, removeKey, writeJson, type KeyValueStorage } from './storage.ts'
import { toResult } from './transport.ts'
import { createUuid } from './uuid.ts'
import {
  API_ERROR_CODES,
  SAVE_RATINGS_MAX,
  type ApiErrorCode,
  type ApiFailure,
  type ApiRequest,
  type ApiResult,
  type Transport,
} from './types.ts'

export const MOCK_PREFIX = 'vp-mock:'
export const MOCK_KEYS = {
  db: `${MOCK_PREFIX}db`,
  delay: `${MOCK_PREFIX}delay`,
  fail: `${MOCK_PREFIX}fail`,
  seed: `${MOCK_PREFIX}seed`,
  writeLocked: `${MOCK_PREFIX}writeLocked`,
} as const

/** Code.gs CONFIG.LIMITS.BODY_MAX */
const BODY_MAX = 4000
/** Code.gs CLICK_TYPES, CARD_CLICK_TYPES (2026-12-02.6) */
const CLICK_TYPES = ['shop', 'share', 'card_save', 'card_share']
const CARD_CLICK_TYPES = ['card_save', 'card_share']
const DB_VERSION = 1

/** 목 관리자 번호와 PIN (가짜 값. 실서버는 Code.gs Script Properties ADMIN_PHONES, ADMIN_PIN) */
export const MOCK_ADMIN_PHONE = '01000009999'
export const MOCK_ADMIN_PIN = '0000'
/** 목 관리자 화면에 보일 가짜 이름 (참석자 원문 이름은 저장하지 않으므로 입장 순서로 붙인다) */
const MOCK_NAMES = ['홍길동', '김철수', '이영희', '박영수', '최순자', '정다운', '한별', '윤하나', '서지혜', '오민재', '강하람', '문지원']

interface MockParticipant {
  id: string
  eventId: string
  /** 이름 + 전화번호 숫자의 해시. 시드 참석자는 빈 문자열 (복원 불가) */
  identity: string
  consentSms: boolean
  /** 집에서도 즐기고 싶은 한 병 (Code.gs participants.home_pick). 없으면 null 또는 필드 없음 */
  homePick?: ProductId | null
  createdAt: string
  /** 관리자 번호로 입장 */
  admin?: true
}

interface MockRating extends ResultRow {
  eventId: string
}

interface MockClick {
  participantId: string
  eventId: string
  /** 취향 카드 클릭은 빈 문자열 */
  productId: ProductId
  type: string
  createdAt: string
}

interface MockDb {
  v: number
  participants: MockParticipant[]
  ratings: MockRating[]
  clicks: MockClick[]
  /** 시드를 넣은 회차 */
  seeded: string[]
}

class MockError extends Error {
  code: ApiErrorCode
  constructor(code: ApiErrorCode) {
    super(code)
    this.code = code
  }
}

function fail(code: ApiErrorCode): never {
  throw new MockError(code)
}

/** 참석자 id → 관리자 화면 참조값 (Code.gs participantRef_처럼 16자리 hex. 목은 id 앞부분) */
function mockRef(id: string): string {
  return id.replace(/-/g, '').slice(0, 16)
}

/** 문자열 해시 (cyrb53). 개발용 식별 비교에만 쓴다 */
function hash(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** 시드가 고정된 난수 (mulberry32) */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function emptyDb(): MockDb {
  return { v: DB_VERSION, participants: [], ratings: [], clicks: [], seeded: [] }
}

function loadDb(storage: KeyValueStorage): MockDb {
  const raw = readJson(storage, MOCK_KEYS.db)
  if (
    !isObject(raw) ||
    raw.v !== DB_VERSION ||
    !Array.isArray(raw.participants) ||
    !Array.isArray(raw.ratings) ||
    !Array.isArray(raw.clicks) ||
    !Array.isArray(raw.seeded)
  ) {
    return emptyDb()
  }
  return raw as unknown as MockDb
}

/** 시드 메모 (개발용 가짜 데이터, 화면 문구 아님) */
const SEED_MEMOS: Record<string, string[]> = {
  oil: [
    '첫 향이 풀처럼 싱그러워요',
    '끝맛이 매콤하게 남아요',
    '빵에 찍어 먹고 싶은 맛',
    '생각보다 부드러워요',
    '쌉쌀한 여운이 좋아요',
    '토마토 줄기 냄새 같아요',
    '샐러드에 뿌리면 좋겠어요',
    '목 뒤가 칼칼해요',
  ],
  balsamic: [
    '새콤달콤해서 샐러드에 좋겠어요',
    '진하고 묵직한 단맛',
    '산뜻해서 디저트에 어울릴 듯',
    '숙성된 향이 깊어요',
    '생각보다 덜 시큼해요',
    '치즈에 올려 보고 싶어요',
    '졸인 과일 같은 단맛',
    '닭 요리랑 잘 맞을 것 같아요',
  ],
}

/** 가짜 참석자 수. 화면에서 입장한 나를 더하면 12명 (12/8 회차 인원) */
export const SEED_PARTICIPANTS = 11

/**
 * 시음 순서 자리별 선호 비율 [매우 좋음, 좋음]. 나머지가 보통
 * 결과 화면에서 막대 모양이 병마다 다르게 보이도록 (결과 시안 data.js와 비슷한 분포)
 */
const SEED_LEANS: readonly [number, number][] = [
  [0.42, 0.84],
  [0.33, 0.83],
  [0.5, 0.67],
  [0.58, 0.91],
  [0.25, 0.75],
  [0.42, 0.84],
]

/** 가짜 참석자 기록. 이름, 전화번호 없음. 같은 회차면 항상 같은 값 */
function seedEvent(db: MockDb, event: TastingEvent, now: number): void {
  const rand = seededRandom(20261208)
  for (let i = 0; i < SEED_PARTICIPANTS; i++) {
    const id = createUuid(rand)
    db.participants.push({
      id,
      eventId: event.eventId,
      identity: '',
      consentSms: false,
      createdAt: new Date(now - (60 - i) * 60_000).toISOString(),
    })
    // 마지막 두 명은 오일만 기록 (진행 중인 참석자)
    const groups = i >= SEED_PARTICIPANTS - 2 ? PRODUCT_GROUPS.slice(0, 1) : PRODUCT_GROUPS
    for (const group of groups) {
      const allowed = getFlavorTags(group)
      const memos = SEED_MEMOS[group] ?? []
      for (const productId of getGroupProductIds(event, group)) {
        const slot = Math.max(0, event.order.indexOf(productId))
        const [very, good] = SEED_LEANS[slot % SEED_LEANS.length] ?? [0.4, 0.8]
        const r = rand()
        const rating: Rating = r < very ? 3 : r < good ? 2 : 1
        // 병마다 자주 고르는 향미가 다르게: 자리만큼 돌린 목록의 앞쪽일수록 잘 고른다
        const order = allowed.map((_, k) => allowed[(k + slot) % allowed.length] as FlavorTag)
        const tags = order.filter((_, k) => rand() < 0.72 - k * 0.14).slice(0, 3)
        // 같은 병에 같은 메모가 겹치지 않게 참석자마다 다른 자리에서 고른다
        const memo = rand() < 0.5 ? (memos[(i * 3 + slot) % memos.length] ?? '') : ''
        db.ratings.push({
          participantId: id,
          eventId: event.eventId,
          productId,
          rating,
          tags,
          memo,
          // 운영자 숨김 메모 동작 확인용으로 첫 참석자의 첫 메모만 숨김
          hidden: i === 0 && memo !== '' && productId === event.order[0],
          updatedAt: new Date(now - (55 - i * 4) * 60_000 + db.ratings.length * 1000).toISOString(),
        })
      }
    }
  }
}

export interface MockServerOptions {
  storage: KeyValueStorage
  clock?: Pick<Clock, 'now'>
  random?: () => number
  /** 가짜 참석자 시드. 기본은 저장소 설정(vp-mock:seed)이 "0"이 아니면 켜짐 */
  seed?: boolean
}

export interface MockServer {
  /** doPost와 같다: 요청 본문 문자열 → 응답 객체 */
  handle(body: string): Record<string, unknown>
  /** 목 데이터 전체 삭제 */
  reset(): void
}

export function createMockServer(options: MockServerOptions): MockServer {
  const { storage, clock = systemClock, random = Math.random } = options
  const seedEnabled = () => options.seed ?? readText(storage, MOCK_KEYS.seed) !== '0'
  const writeLocked = (event: TastingEvent) =>
    readText(storage, MOCK_KEYS.writeLocked) === '1' || isWriteLocked(event, clock.now())

  function requireParticipant(db: MockDb, token: unknown, eventId: string): string {
    if (!isUuid(token)) fail('invalid_token')
    const id = token.toLowerCase()
    if (!db.participants.some((p) => p.id === id && p.eventId === eventId)) fail('invalid_token')
    return id
  }

  /** 관리자 확인: 토큰의 참석자(회차 무관)가 관리자인지, PIN이 맞는지. PIN 실패는 응답 객체 (목은 잠금 없이 남은 횟수 4 고정) */
  function checkAdmin(db: MockDb, req: Record<string, unknown>): Record<string, unknown> | null {
    if (!isUuid(req.token)) fail('invalid_token')
    const token = req.token.toLowerCase()
    if (!db.participants.some((p) => p.id === token && p.admin)) fail('forbidden')
    return req.pin === MOCK_ADMIN_PIN ? null : { ok: false, error: 'pin_wrong', remaining: 4 }
  }

  function checkToken(token: unknown): void {
    if (!isUuid(token)) fail('invalid_token')
  }

  function restore(db: MockDb, p: MockParticipant, event: TastingEvent) {
    const ratings = db.ratings
      .filter((r) => r.participantId === p.id && r.eventId === event.eventId && event.order.includes(r.productId))
      .sort((a, b) => event.order.indexOf(a.productId) - event.order.indexOf(b.productId))
      .map((r) => ({ productId: r.productId, rating: r.rating, tags: [...r.tags], memo: r.memo, updatedAt: r.updatedAt }))
    const homePick = p.homePick && event.order.includes(p.homePick) ? p.homePick : null
    return { ok: true, token: p.id, consentSms: p.consentSms, homePick, restored: true, ratings }
  }

  function checkRatingFields(event: TastingEvent, raw: Record<string, unknown>): RatingFields {
    const checked = validateRatingInput(event, { productId: raw.productId, rating: raw.rating, tags: raw.tags, memo: raw.memo })
    if (!checked.ok) fail('invalid_input')
    return checked.value
  }

  /** 참석자 x 제품당 1행 upsert. 모두 같은 시각 */
  function upsertRatings(db: MockDb, id: string, event: TastingEvent, items: RatingFields[]): string {
    const updatedAt = new Date(clock.now()).toISOString()
    for (const { productId, rating, tags, memo } of items) {
      const existing = db.ratings.find((r) => r.participantId === id && r.eventId === event.eventId && r.productId === productId)
      if (existing) Object.assign(existing, { rating, tags, memo, updatedAt })
      else db.ratings.push({ participantId: id, eventId: event.eventId, productId, rating, tags, memo, hidden: false, updatedAt })
    }
    return updatedAt
  }

  const handlers: Record<string, (db: MockDb, req: Record<string, unknown>, event: TastingEvent) => Record<string, unknown>> = {
    join(db, req, event) {
      const checked = validateJoin({ name: req.name, phone: req.phone, consentPrivacy: req.consentPrivacy })
      if (!checked.ok) fail('invalid_input')
      if (typeof req.consentSms !== 'boolean') fail('invalid_input')
      const identity = hash(`${checked.value.name}\u0000${checked.value.phone}`)
      const admin = checked.value.phone === MOCK_ADMIN_PHONE
      const found = db.participants.find((p) => p.eventId === event.eventId && p.identity === identity)
      if (found) return { ...restore(db, found, event), ...(admin ? { admin: true } : {}) }
      if (writeLocked(event)) fail('write_locked')
      // Code.gs와 같은 규칙: 아직 쓰이지 않은 clientToken이면 그대로 id, 형식 오류나 이미 쓰인 값이면 새로 발급
      const clientToken = isUuid(req.clientToken) ? req.clientToken.toLowerCase() : null
      const id = clientToken && !db.participants.some((p) => p.id === clientToken) ? clientToken : createUuid(random)
      db.participants.push({
        id,
        eventId: event.eventId,
        identity,
        consentSms: req.consentSms,
        createdAt: new Date(clock.now()).toISOString(),
        ...(admin ? { admin: true as const } : {}),
      })
      return { ok: true, token: id, consentSms: req.consentSms, homePick: null, restored: false, ratings: [], ...(admin ? { admin: true } : {}) }
    },

    saveRating(db, req, event) {
      checkToken(req.token)
      const item = checkRatingFields(event, req)
      if (writeLocked(event)) fail('write_locked')
      const id = requireParticipant(db, req.token, event.eventId)
      return { ok: true, updatedAt: upsertRatings(db, id, event, [item]) }
    },

    // Code.gs handleSaveRatings_와 같은 규칙: 1~6건, 하나라도 잘못되면 전체 invalid_input, 같은 제품은 마지막 값
    saveRatings(db, req, event) {
      checkToken(req.token)
      const items = req.items
      if (!Array.isArray(items) || items.length < 1 || items.length > SAVE_RATINGS_MAX) fail('invalid_input')
      const byProduct = new Map<ProductId, RatingFields>()
      for (const raw of items as unknown[]) {
        if (!isObject(raw)) fail('invalid_input')
        const item = checkRatingFields(event, raw)
        // 같은 제품이 다시 오면 자리는 처음 그대로, 값은 마지막 것
        byProduct.set(item.productId, item)
      }
      if (writeLocked(event)) fail('write_locked')
      const id = requireParticipant(db, req.token, event.eventId)
      return { ok: true, updatedAt: upsertRatings(db, id, event, [...byProduct.values()]) }
    },

    results(db, req, event) {
      const id = requireParticipant(db, req.token, event.eventId)
      const rows = db.ratings.filter((r) => r.eventId === event.eventId)
      const participants = db.participants.filter((p) => p.eventId === event.eventId).length
      return { ...buildResults(event, rows, { viewerId: id, participants, updatedAt: new Date(clock.now()).toISOString() }) }
    },

    // Code.gs handleUpdateProfile_와 같은 규칙: consentSms, homePick 각각 선택, 둘 중 하나는 필수. 없는 필드는 그대로
    updateProfile(db, req, event) {
      checkToken(req.token)
      const hasConsent = req.consentSms !== undefined
      const hasPick = req.homePick !== undefined
      if (!hasConsent && !hasPick) fail('invalid_input')
      if (hasConsent && typeof req.consentSms !== 'boolean') fail('invalid_input')
      if (hasPick && req.homePick !== null && (typeof req.homePick !== 'string' || !event.order.includes(req.homePick))) {
        fail('invalid_input')
      }
      if (writeLocked(event)) fail('write_locked')
      const id = requireParticipant(db, req.token, event.eventId)
      const p = db.participants.find((x) => x.id === id && x.eventId === event.eventId)
      if (p && typeof req.consentSms === 'boolean') p.consentSms = req.consentSms
      if (p && hasPick) p.homePick = typeof req.homePick === 'string' ? req.homePick : null
      return { ok: true }
    },

    // Code.gs handleAdminOverview_와 같은 모양. 예약 명단은 목에 없다 (reservationsLoaded false)
    adminOverview(db, req, event) {
      const denied = checkAdmin(db, req)
      if (denied) return denied
      const people = db.participants
        .filter((p) => p.eventId === event.eventId)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
      const participants = people.map((p, i) => {
        const ratings = db.ratings
          .filter((r) => r.participantId === p.id && r.eventId === event.eventId && event.order.includes(r.productId))
          .map((r) => ({ productId: r.productId, rating: r.rating, tags: [...r.tags], memo: r.memo, hidden: r.hidden, updatedAt: r.updatedAt ?? p.createdAt }))
        const times = [p.createdAt, ...ratings.map((r) => r.updatedAt)]
        for (const c of db.clicks) if (c.participantId === p.id && c.eventId === event.eventId) times.push(c.createdAt)
        return {
          ref: mockRef(p.id),
          name: MOCK_NAMES[i % MOCK_NAMES.length]!,
          last4: String(i + 1).padStart(4, '0'),
          reserved: null,
          joinedAt: p.createdAt,
          lastActiveAt: times.sort().at(-1)!,
          consentSms: p.consentSms,
          visitNo: 1,
          homePick: p.homePick ?? null,
          isAdmin: p.admin === true,
          ratings,
        }
      })
      const clicks = { shop: {} as Record<string, number>, share: {} as Record<string, number>, cardSave: 0, cardShare: 0 }
      for (const c of db.clicks) {
        if (c.eventId !== event.eventId) continue
        if (c.type === 'shop' || c.type === 'share') clicks[c.type][c.productId] = (clicks[c.type][c.productId] ?? 0) + 1
        else if (c.type === 'card_save') clicks.cardSave++
        else if (c.type === 'card_share') clicks.cardShare++
      }
      const events = listEventIds()
        .map((id) => getEvent(id)!)
        .map((e) => ({ eventId: e.eventId, startsAt: e.startsAt, venue: e.venue.name }))
        .sort((a, b) => (a.startsAt < b.startsAt ? 1 : -1))
      return {
        ok: true,
        serverVersion: 'mock',
        now: new Date(clock.now()).toISOString(),
        event: { eventId: event.eventId, startsAt: event.startsAt, venue: event.venue.name, title: event.title, guests: event.guests, writeLockAt: event.writeLockAt },
        events,
        reservationsLoaded: false,
        participants,
        absent: [],
        clicks,
      }
    },

    adminSetHidden(db, req, event) {
      const denied = checkAdmin(db, req)
      if (denied) return denied
      if (typeof req.ref !== 'string' || typeof req.hidden !== 'boolean') fail('invalid_input')
      if (typeof req.productId !== 'string' || !event.order.includes(req.productId)) fail('invalid_input')
      const p = db.participants.find((x) => x.eventId === event.eventId && mockRef(x.id) === req.ref)
      const row = p && db.ratings.find((r) => r.participantId === p.id && r.eventId === event.eventId && r.productId === req.productId)
      if (!row) fail('invalid_input')
      row.hidden = req.hidden
      return { ok: true, hidden: req.hidden }
    },

    // Code.gs handleLogClick_와 같은 규칙: 카드 클릭은 제품 ID 없음(보내면 invalid_input), 그 밖은 회차 제품 필수
    logClick(db, req, event) {
      checkToken(req.token)
      if (typeof req.type !== 'string' || !CLICK_TYPES.includes(req.type)) fail('invalid_input')
      let productId = ''
      if (CARD_CLICK_TYPES.includes(req.type)) {
        if (req.productId !== undefined && req.productId !== null && req.productId !== '') fail('invalid_input')
      } else {
        if (typeof req.productId !== 'string' || !event.order.includes(req.productId)) fail('invalid_input')
        productId = req.productId
      }
      const id = requireParticipant(db, req.token, event.eventId)
      db.clicks.push({
        participantId: id,
        eventId: event.eventId,
        productId,
        type: req.type,
        createdAt: new Date(clock.now()).toISOString(),
      })
      return { ok: true }
    },
  }

  return {
    handle(body) {
      try {
        if (!body || body.length > BODY_MAX) fail('invalid_input')
        let req: unknown
        try {
          req = JSON.parse(body)
        } catch {
          fail('invalid_input')
        }
        if (!isObject(req)) fail('invalid_input')
        const handler = typeof req.action === 'string' && Object.hasOwn(handlers, req.action) ? handlers[req.action] : undefined
        if (!handler) fail('invalid_input')
        if (typeof req.eventId !== 'string') fail('invalid_input')
        const event = getEvent(req.eventId)
        if (!event) fail('unknown_event')

        const db = loadDb(storage)
        if (seedEnabled() && !db.seeded.includes(event.eventId)) {
          seedEvent(db, event, clock.now())
          db.seeded.push(event.eventId)
        }
        const response = handler(db, req, event)
        writeJson(storage, MOCK_KEYS.db, db)
        return response
      } catch (err) {
        if (err instanceof MockError) return { ok: false, error: err.code }
        return { ok: false, error: 'server_error' }
      }
    },
    reset() {
      removeKey(storage, MOCK_KEYS.db)
    },
  }
}

/** vp-mock:fail 값 해석. "network" → 항상, "timeout:0.3" → 30% */
export function parseFailFlag(value: string | null): { error: ApiFailure; rate: number } | null {
  if (!value) return null
  const [code = '', rateText] = value.split(':')
  const known: readonly string[] = ['network', 'timeout', ...API_ERROR_CODES]
  if (!known.includes(code)) return null
  const rate = rateText === undefined ? 1 : Number(rateText)
  if (!Number.isFinite(rate)) return null
  return { error: code as ApiFailure, rate: Math.min(1, Math.max(0, rate)) }
}

/** vp-mock:delay 값 해석. "300-900" → [300, 900], "0" → [0, 0] */
export function parseDelayFlag(value: string | null, fallback: [number, number]): [number, number] {
  if (!value) return fallback
  const parts = value.split('-').map((x) => Number(x.trim()))
  const min = parts[0] ?? NaN
  const max = parts[1] ?? min
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) return fallback
  return [min, max]
}

export interface MockTransportOptions {
  storage: KeyValueStorage
  server?: MockServer
  clock?: Clock
  random?: () => number
  /** 응답 지연 범위(ms). 저장소 설정(vp-mock:delay)이 우선 */
  delayMs?: [number, number]
  /** 실패 주입 (개발, 테스트용). 저장소 설정(vp-mock:fail)보다 우선 */
  fail?: (req: ApiRequest) => ApiFailure | null
  /** 가짜 참석자 시드 (createMockServer의 seed) */
  seed?: boolean
  log?: (line: string) => void
}

export const DEFAULT_MOCK_DELAY: [number, number] = [300, 900]

/**
 * 목 전송. 지연 → 실패 주입 → 서버 처리 순서
 * - network, busy, server_error 등: 서버가 처리하지 않음
 * - timeout: 서버는 처리했지만 응답을 못 받은 경우 (재전송이 멱등인지 확인용)
 */
export function createMockTransport(options: MockTransportOptions): Transport {
  const { storage, clock = systemClock, random = Math.random, log = devLog } = options
  const server =
    options.server ?? createMockServer({ storage, clock, random, ...(options.seed === undefined ? {} : { seed: options.seed }) })
  const sleep = (ms: number) => new Promise<void>((resolve) => (ms > 0 ? clock.setTimeout(resolve, ms) : resolve()))

  // keepalive는 실제 전송에만 의미가 있다 (목은 같은 페이지 안에서 처리)
  const send = async (req: ApiRequest): Promise<ApiResult<unknown>> => {
    const [min, max] = parseDelayFlag(readText(storage, MOCK_KEYS.delay), options.delayMs ?? DEFAULT_MOCK_DELAY)
    const delay = Math.round(min + (max - min) * random())
    let injected: ApiFailure | null = options.fail?.(req) ?? null
    if (!injected) {
      const flag = parseFailFlag(readText(storage, MOCK_KEYS.fail))
      if (flag && random() < flag.rate) injected = flag.error
    }
    await sleep(delay)
    let result: ApiResult<unknown>
    if (injected === 'timeout') {
      server.handle(JSON.stringify(req))
      result = { ok: false, error: 'timeout', ms: delay }
    } else if (injected) {
      result = { ok: false, error: injected, ms: delay }
    } else {
      // 직렬화를 거쳐 실제 응답과 같은 값만 넘긴다
      const response = JSON.parse(JSON.stringify(server.handle(JSON.stringify(req)))) as unknown
      result = toResult(response, delay)
    }
    log(`mock ${req.action} ${result.ok ? 'ok' : result.error} ${delay}ms`)
    return result
  }

  return send as Transport
}

/** 개발용 목 설정 쓰기 (개발 패널이나 콘솔에서 사용) */
export function createMockControls(storage: KeyValueStorage) {
  const set = (key: string, value: string | null) => {
    try {
      if (value === null) storage.removeItem(key)
      else storage.setItem(key, value)
    } catch {
      // 무시
    }
  }
  return {
    /** null이면 해제. rate는 0~1 */
    setFailure(error: ApiFailure | null, rate = 1) {
      set(MOCK_KEYS.fail, error === null ? null : rate >= 1 ? error : `${error}:${rate}`)
    },
    setDelay(min: number, max = min) {
      set(MOCK_KEYS.delay, `${min}-${max}`)
    },
    setSeed(enabled: boolean) {
      set(MOCK_KEYS.seed, enabled ? null : '0')
    },
    setWriteLocked(locked: boolean) {
      set(MOCK_KEYS.writeLocked, locked ? '1' : null)
    },
    /** 목 데이터 삭제 (다음 요청 때 시드부터 다시) */
    resetData() {
      set(MOCK_KEYS.db, null)
    },
  }
}

export type MockControls = ReturnType<typeof createMockControls>
