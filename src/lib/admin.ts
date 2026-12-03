// 관리자 화면의 데이터 규칙 (plan.md 7-a, decisions.md 12/3)
// - 서버(adminOverview)는 시트 원자료만 돌려주고, 요약, 멈춤 판정, 제품별 분포는 여기서 계산한다
// - 이름과 번호 뒤 4자리가 들어 있으므로 화면 메모리에만 두고 localStorage, 콘솔에 남기지 않는다

import type { ProductId, Rating } from '../content/index.ts'

export interface AdminRating {
  productId: ProductId
  rating: Rating
  tags: string[]
  memo: string
  hidden: boolean
  updatedAt: string
}

export interface AdminParticipant {
  /** 참석자 참조값 (토큰 아님, 메모 숨김 요청에 쓴다) */
  ref: string
  name: string
  /** 전화번호 뒤 4자리 (동명이인 구분) */
  last4: string
  /** 예약 명단에 있는지. 예약 명단이 없으면 null */
  reserved: boolean | null
  joinedAt: string
  lastActiveAt: string
  consentSms: boolean
  visitNo: number | null
  homePick: ProductId | null
  isAdmin: boolean
  ratings: AdminRating[]
}

export interface AdminOverviewData {
  serverVersion: string
  now: string
  event: { eventId: string; startsAt: string; venue: string; title: string; guests: number; writeLockAt: string }
  events: { eventId: string; startsAt: string; venue: string }[]
  reservationsLoaded: boolean
  participants: AdminParticipant[]
  /** 예약했지만 입장하지 않은 사람 (예약 명단이 없으면 빈 배열) */
  absent: { name: string; last4: string }[]
  clicks: {
    shop: Partial<Record<ProductId, number>>
    share: Partial<Record<ProductId, number>>
    cardSave: number
    cardShare: number
  }
}

/** 멈춤: 6병을 다 기록하지 않았고 마지막 활동 뒤 이만큼 지남 (decisions.md 12/3) */
export const STALL_MS = 15 * 60 * 1000
/** 멈춤 판정은 행사 시작부터 이 시간 안에서만 (행사 뒤에는 "멈춤"이 의미 없음) */
export const LIVE_WINDOW_MS = 5 * 60 * 60 * 1000
/** 관리자 화면 자동 갱신 간격 (보일 때만) */
export const ADMIN_POLL_MS = 30_000

export type PersonStatus = 'done' | 'stalled' | 'active'

/** 행사 진행 중인지 (시작 ~ 시작 + 5시간) */
export function isLive(startsAt: string, nowMs: number): boolean {
  const start = Date.parse(startsAt)
  return Number.isFinite(start) && nowMs >= start && nowMs < start + LIVE_WINDOW_MS
}

export function personStatus(p: AdminParticipant, total: number, nowMs: number, live: boolean): PersonStatus {
  if (p.ratings.length >= total) return 'done'
  const last = Date.parse(p.lastActiveAt)
  if (live && Number.isFinite(last) && nowMs - last >= STALL_MS) return 'stalled'
  return 'active'
}

/** 마지막 활동 뒤 지난 분 (멈춤 문구 "30분째 멈춤"용) */
export function minutesSince(iso: string, nowMs: number): number {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? Math.max(0, Math.floor((nowMs - t) / 60_000)) : 0
}

export interface AdminSummary {
  joined: number
  /** 예약 인원 (예약 명단이 없으면 null) */
  reserved: number | null
  /** 예약하고 입장한 인원 */
  reservedJoined: number | null
  walkIn: number | null
  absent: number | null
  done: number
  stalled: number
  active: number
  records: number
  memos: number
  hiddenMemos: number
  consentSms: number
  returning: number
}

export function summarize(data: AdminOverviewData, total: number, nowMs: number): AdminSummary {
  const live = isLive(data.event.startsAt, nowMs)
  const people = data.participants
  const status = people.map((p) => personStatus(p, total, nowMs, live))
  const loaded = data.reservationsLoaded
  const reservedJoined = people.filter((p) => p.reserved === true).length
  const memos = people.flatMap((p) => p.ratings.filter((r) => r.memo))
  return {
    joined: people.length,
    reserved: loaded ? reservedJoined + data.absent.length : null,
    reservedJoined: loaded ? reservedJoined : null,
    walkIn: loaded ? people.filter((p) => p.reserved === false).length : null,
    absent: loaded ? data.absent.length : null,
    done: status.filter((s) => s === 'done').length,
    stalled: status.filter((s) => s === 'stalled').length,
    active: status.filter((s) => s === 'active').length,
    records: people.reduce((n, p) => n + p.ratings.length, 0),
    memos: memos.length,
    hiddenMemos: memos.filter((r) => r.hidden).length,
    consentSms: people.filter((p) => p.consentSms).length,
    returning: people.filter((p) => (p.visitNo ?? 0) >= 2).length,
  }
}

export interface AdminMemo {
  ref: string
  name: string
  last4: string
  productId: ProductId
  text: string
  hidden: boolean
  updatedAt: string
}

export interface AdminProductStat {
  productId: ProductId
  counts: Record<Rating, number>
  responses: number
  /** 최신순, 숨긴 메모 포함 */
  memos: AdminMemo[]
  /** 집에서도 즐기고 싶은 한 병으로 고른 수 */
  homePicks: number
  shop: number
}

/** 제품별 선호 분포, 메모, 한 병, 구매 클릭 (결과 전체 보기: 관리자 본인의 진행과 무관) */
export function productStats(data: AdminOverviewData, productIds: readonly ProductId[]): AdminProductStat[] {
  return productIds.map((productId) => {
    const counts: Record<Rating, number> = { 1: 0, 2: 0, 3: 0 }
    const memos: AdminMemo[] = []
    for (const p of data.participants) {
      const r = p.ratings.find((x) => x.productId === productId)
      if (!r) continue
      counts[r.rating]++
      if (r.memo) memos.push({ ref: p.ref, name: p.name, last4: p.last4, productId, text: r.memo, hidden: r.hidden, updatedAt: r.updatedAt })
    }
    memos.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
    return {
      productId,
      counts,
      responses: counts[1] + counts[2] + counts[3],
      memos,
      homePicks: data.participants.filter((p) => p.homePick === productId).length,
      shop: data.clicks.shop[productId] ?? 0,
    }
  })
}

/** 메모 숨김을 서버 응답 전에 화면에 먼저 반영 (실패하면 이전 값으로 되돌린다) */
export function withMemoHidden(data: AdminOverviewData, ref: string, productId: ProductId, hidden: boolean): AdminOverviewData {
  return {
    ...data,
    participants: data.participants.map((p) =>
      p.ref !== ref ? p : { ...p, ratings: p.ratings.map((r) => (r.productId === productId ? { ...r, hidden } : r)) },
    ),
  }
}

/** ISO 시각 → KST "HH:MM" (빈 값이면 빈 문자열) */
export function kstTime(iso: string): string {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t + 9 * 60 * 60 * 1000).toISOString().slice(11, 16) : ''
}

/** ISO 시각 → KST "M.D" */
export function kstMonthDay(iso: string): string {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const d = new Date(t + 9 * 60 * 60 * 1000)
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()}`
}

export type AdminFilter = 'all' | PersonStatus | 'absent'
