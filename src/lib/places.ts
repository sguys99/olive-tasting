// 협업 레스토랑 페이지 규칙 (plan.md 7-a, DESIGN.md 5.18, 시안 design/mockups/places/a.html)
// - 지도: scripts/map/build-seoul-map.py가 만든 viewBox 1000 폭 좌표를 잘라 낸 범위(CROP) 안의 백분율로 놓는다
// - 회차가 있는 곳은 채운 점과 "지금까지의 시음회", 없는 곳은 속 빈 점과 "다른 레스토랑"

import type { Place, PlaceRound } from '../content/index.ts'

/** 지도에서 보여 줄 범위 (viewBox 좌표). 6곳과 이름표가 모두 들어가는 가장 작은 상자 + 여백 */
export const MAP_CROP = { x: 320, y: 320, w: 460, h: 370 } as const

/**
 * 이름표 쪽: l 왼쪽, r 오른쪽, b 아래. 쎄떼와 더피타하우스는 390px에서 약 17px 떨어져 서로 반대쪽으로 낸다
 * 모르는 장소(회차 교체로 새로 생김)는 오른쪽
 */
export const LABEL_SIDE: Record<string, 'l' | 'r' | 'b'> = {
  sette: 'l',
  picb: 'l',
  pitahouse: 'b',
  takwol: 'r',
  arouse: 'r',
  eumeatery: 'r',
}

/**
 * 구 이름 자리 (viewBox 좌표). 잘라 낸 범위 안에서 이름표와 겹치지 않게 옮겼다
 * 종로구 중심은 범위 밖이라 PICB, 탁월한밥맛 위로. PICB가 서대문구로 읽히지 않게 서대문구는 뺀다
 */
export const GU_LABELS: Record<string, [number, number]> = {
  마포구: [350, 416],
  종로구: [560, 345],
  중구: [552, 430],
  용산구: [528, 516],
  성동구: [640, 408],
  동작구: [436, 612],
  영등포구: [356, 548],
  강남구: [748, 600],
  서초구: [604, 672],
}

/** viewBox 좌표 → 잘라 낸 지도 안의 백분율 (CSS left, top) */
export function toMapPercent([x, y]: readonly [number, number]): { left: string; top: string } {
  return {
    left: `${(((x - MAP_CROP.x) / MAP_CROP.w) * 100).toFixed(2)}%`,
    top: `${(((y - MAP_CROP.y) / MAP_CROP.h) * 100).toFixed(2)}%`,
  }
}

/** 가장 최근 회차 (date 기준). 없으면 null */
export function latestRound(place: Place): PlaceRound | null {
  return place.rounds.reduce<PlaceRound | null>((a, r) => (a === null || r.date > a.date ? r : a), null)
}

/** KST 날짜 (YYYY-MM-DD) */
export function kstDate(ms: number): string {
  return new Date(ms + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** 이 회차가 오늘(KST) 열리는지. 오늘이면 "오늘"과 고리로 강조한다 */
export function isTodayRound(round: PlaceRound, startsAt: string | undefined, nowMs: number): boolean {
  if (!round.eventId || !startsAt) return false
  return kstDate(Date.parse(startsAt)) === kstDate(nowMs)
}

/** 목록 묶음: 회차가 있는 곳(최근 회차 먼저), 그 밖(가나다순) */
export function groupPlaces(list: readonly Place[]): { withRounds: Place[]; others: Place[] } {
  const withRounds = list
    .filter((p) => p.rounds.length > 0)
    .sort((a, b) => (latestRound(b)?.date ?? '').localeCompare(latestRound(a)?.date ?? ''))
  const others = list.filter((p) => p.rounds.length === 0).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  return { withRounds, others }
}

/**
 * 지나온 선: 회차가 있는 곳을 오래된 회차부터 잇는 SVG path. 두 곳 사이는 살짝 굽혀(-22) 가운데 점을 비켜 간다
 * 회차가 있는 곳이 2곳 미만이면 빈 문자열(선 없음)
 */
export function routePath(list: readonly Place[], points: Readonly<Record<string, readonly [number, number]>>): string {
  const seq = list
    .filter((p) => p.rounds.length > 0 && points[p.id])
    .sort((a, b) => (a.rounds[0]?.date ?? '').localeCompare(b.rounds[0]?.date ?? ''))
  if (seq.length < 2) return ''
  return seq
    .map((p, i) => {
      const [x, y] = points[p.id]!
      if (i === 0) return `M${x} ${y}`
      const [px, py] = points[seq[i - 1]!.id]!
      return `Q${(px + x) / 2 - 22} ${(py + y) / 2} ${x} ${y}`
    })
    .join(' ')
}

/** 등장 연출 순서(ms): 회차 없는 곳 0, 첫 회차 150, 선 390~690, 그다음 회차 690 (DESIGN.md 7.4) */
export function revealDelay(list: readonly Place[], place: Place): number {
  if (!place.rounds.length) return 0
  const seq = list.filter((p) => p.rounds.length > 0).sort((a, b) => (a.rounds[0]?.date ?? '').localeCompare(b.rounds[0]?.date ?? ''))
  return seq.indexOf(place) === 0 ? 150 : 690
}

/** 협업 레스토랑 페이지로 들어올 때 넘기는 이동 상태 (닫기가 어디로 돌아갈지) */
export type PlacesOrigin = 'results' | 'records'

export interface PlacesEntryState {
  placesFrom: PlacesOrigin
}

export function getPlacesOrigin(state: unknown): PlacesOrigin | null {
  if (typeof state !== 'object' || state === null) return null
  const from = (state as Partial<PlacesEntryState>).placesFrom
  return from === 'results' || from === 'records' ? from : null
}
