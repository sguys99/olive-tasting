import { describe, expect, it } from 'vitest'
import { places, seoulMap, type Place } from '../content/index.ts'
import {
  getPlacesOrigin,
  groupPlaces,
  isTodayRound,
  kstDate,
  LABEL_SIDE,
  MAP_CROP,
  revealDelay,
  routePath,
  toMapPercent,
} from './places.ts'

const place = (id: string, name: string, rounds: Place['rounds'] = []): Place => ({
  id,
  name,
  gu: '마포구',
  naverUrl: 'https://naver.me/x',
  lat: 0,
  lng: 0,
  rounds,
})

describe('콘텐츠와 지도 데이터', () => {
  it('모든 장소가 지도 점, 이름표 쪽을 갖고 잘라 낸 범위 안에 있다', () => {
    for (const p of places) {
      const pt = seoulMap.points[p.id]
      expect(pt, p.id).toBeDefined()
      expect(LABEL_SIDE[p.id], p.id).toBeDefined()
      const [x, y] = pt!
      expect(x).toBeGreaterThan(MAP_CROP.x)
      expect(x).toBeLessThan(MAP_CROP.x + MAP_CROP.w)
      expect(y).toBeGreaterThan(MAP_CROP.y)
      expect(y).toBeLessThan(MAP_CROP.y + MAP_CROP.h)
    }
    expect(Object.keys(seoulMap.points).sort()).toEqual(places.map((p) => p.id).sort())
  })

  it('네이버 지도 링크는 https, 회차 eventId는 등록된 회차 형식', () => {
    for (const p of places) {
      expect(p.naverUrl).toMatch(/^https:\/\/naver\.me\/\w+$/)
      for (const r of p.rounds) if (r.eventId) expect(r.eventId).toMatch(/^\d{8}-[a-z0-9-]+$/)
    }
  })
})

describe('배치와 묶음', () => {
  it('백분율 좌표', () => {
    expect(toMapPercent([MAP_CROP.x, MAP_CROP.y])).toEqual({ left: '0.00%', top: '0.00%' })
    expect(toMapPercent([MAP_CROP.x + MAP_CROP.w / 2, MAP_CROP.y + MAP_CROP.h])).toEqual({ left: '50.00%', top: '100.00%' })
  })

  const list = [
    place('b', '나', [{ date: '2026-10', label: '10월' }]),
    place('a', '가'),
    place('c', '다', [{ date: '2026-12-08', label: '12월 8일', eventId: '20261208-picb' }]),
    place('d', '라'),
  ]

  it('회차 있는 곳은 최근 회차 먼저, 나머지는 가나다순', () => {
    const g = groupPlaces(list)
    expect(g.withRounds.map((p) => p.id)).toEqual(['c', 'b'])
    expect(g.others.map((p) => p.id)).toEqual(['a', 'd'])
  })

  it('지나온 선: 오래된 회차부터, 2곳 미만이면 없음', () => {
    expect(routePath(list, { b: [0, 0], c: [100, 50] })).toBe('M0 0 Q28 25 100 50')
    expect(routePath([list[0]!], { b: [0, 0] })).toBe('')
  })

  it('등장 순서: 회차 없는 곳 0, 첫 회차 150, 다음 회차 690', () => {
    expect(list.map((p) => revealDelay(list, p))).toEqual([150, 0, 690, 0])
  })
})

describe('오늘 회차', () => {
  const round = { date: '2026-12-08', label: '12월 8일', eventId: '20261208-picb' }
  const start = '2026-12-08T19:00:00+09:00'

  it('KST 같은 날이면 오늘 (자정 넘으면 아님), eventId 없으면 아님', () => {
    expect(isTodayRound(round, start, Date.parse('2026-12-08T09:00:00+09:00'))).toBe(true)
    expect(isTodayRound(round, start, Date.parse('2026-12-08T23:59:00+09:00'))).toBe(true)
    expect(isTodayRound(round, start, Date.parse('2026-12-09T00:01:00+09:00'))).toBe(false)
    expect(isTodayRound({ date: '2026-10', label: '10월' }, start, Date.parse(start))).toBe(false)
    expect(kstDate(Date.parse('2026-12-07T15:30:00Z'))).toBe('2026-12-08')
  })
})

it('이동 상태: 결과, 내 기록만', () => {
  expect(getPlacesOrigin({ placesFrom: 'records' })).toBe('records')
  expect(getPlacesOrigin({ placesFrom: 'x' })).toBeNull()
  expect(getPlacesOrigin(null)).toBeNull()
})
