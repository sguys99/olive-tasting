import { describe, expect, it } from 'vitest'
import {
  isLive,
  kstMonthDay,
  kstTime,
  minutesSince,
  personStatus,
  productStats,
  STALL_MS,
  summarize,
  withMemoHidden,
  type AdminOverviewData,
  type AdminParticipant,
} from './admin.ts'

const START = '2026-12-08T19:00:00+09:00'
const at = (hm: string) => new Date(`2026-12-08T${hm}:00+09:00`).toISOString()
const NOW = Date.parse(at('19:42'))
const IDS = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

function person(over: Partial<AdminParticipant> & { n: number }): AdminParticipant {
  const { n, ...rest } = over
  return {
    ref: `ref${n}`,
    name: '홍길동',
    last4: '0000',
    reserved: true,
    joinedAt: at('19:01'),
    lastActiveAt: at('19:40'),
    consentSms: false,
    visitNo: 1,
    homePick: null,
    isAdmin: false,
    ratings: [],
    ...rest,
  }
}
const rated = (count: number, memo = '') =>
  IDS.slice(0, count).map((productId, i) => ({ productId, rating: ((i % 3) + 1) as 1 | 2 | 3, tags: [], memo: i === 0 ? memo : '', hidden: false, updatedAt: at('19:10') }))

function data(participants: AdminParticipant[], over: Partial<AdminOverviewData> = {}): AdminOverviewData {
  return {
    serverVersion: '2026-12-04.1',
    now: at('19:42'),
    event: { eventId: '20261208-picb', startsAt: START, venue: 'PICB', title: '', guests: 12, writeLockAt: '2026-12-15T23:59:59+09:00' },
    events: [],
    reservationsLoaded: true,
    participants,
    absent: [{ name: '홍길동', last4: '0011' }],
    clicks: { shop: { 'valeri-dark': 2 }, share: {}, cardSave: 1, cardShare: 0 },
    ...over,
  }
}

describe('행사 진행과 멈춤', () => {
  it('행사 중: 시작부터 5시간', () => {
    expect(isLive(START, Date.parse(at('18:59')))).toBe(false)
    expect(isLive(START, NOW)).toBe(true)
    expect(isLive(START, Date.parse('2026-12-09T00:00:00+09:00'))).toBe(false)
  })

  it('멈춤: 6병 미만 + 마지막 활동 15분 이상, 행사 중에만', () => {
    const p = person({ n: 1, ratings: rated(1), lastActiveAt: new Date(NOW - STALL_MS).toISOString() })
    expect(personStatus(p, 6, NOW, true)).toBe('stalled')
    expect(personStatus(p, 6, NOW, false)).toBe('active')
    expect(personStatus({ ...p, lastActiveAt: new Date(NOW - STALL_MS + 1000).toISOString() }, 6, NOW, true)).toBe('active')
    expect(personStatus({ ...p, ratings: rated(6) }, 6, NOW, true)).toBe('done')
  })

  it('지난 분', () => {
    expect(minutesSince(at('19:12'), NOW)).toBe(30)
    expect(minutesSince('', NOW)).toBe(0)
  })
})

describe('요약', () => {
  const people = [
    person({ n: 1, ratings: rated(6, '좋아요'), consentSms: true, visitNo: 2 }),
    person({ n: 2, ratings: rated(1), lastActiveAt: at('19:12') }),
    person({ n: 3, ratings: rated(3), reserved: false }),
  ]

  it('예약 대비 입장, 예약 외, 미입장, 진행 상태, 기록과 메모 수', () => {
    expect(summarize(data(people), 6, NOW)).toEqual({
      joined: 3,
      reserved: 3,
      reservedJoined: 2,
      walkIn: 1,
      absent: 1,
      done: 1,
      stalled: 1,
      active: 1,
      records: 10,
      memos: 1,
      hiddenMemos: 0,
      consentSms: 1,
      returning: 1,
    })
  })

  it('예약 명단이 없으면 예약 관련 수는 null', () => {
    const s = summarize(data(people, { reservationsLoaded: false, absent: [] }), 6, NOW)
    expect([s.reserved, s.reservedJoined, s.walkIn, s.absent]).toEqual([null, null, null, null])
  })
})

describe('제품별 결과와 메모', () => {
  const people = [
    person({ n: 1, name: '김철수', last4: '0002', ratings: [{ productId: 'valeri-dark', rating: 3, tags: [], memo: '먼저', hidden: false, updatedAt: at('19:10') }], homePick: 'valeri-dark' }),
    person({ n: 2, ratings: [{ productId: 'valeri-dark', rating: 1, tags: [], memo: '나중', hidden: true, updatedAt: at('19:30') }] }),
  ]

  it('선호 분포, 숨긴 메모 포함 최신순, 한 병과 구매 클릭', () => {
    const [stat] = productStats(data(people), ['valeri-dark'])
    expect(stat).toMatchObject({ counts: { 1: 1, 2: 0, 3: 1 }, responses: 2, homePicks: 1, shop: 2 })
    expect(stat!.memos.map((m) => [m.text, m.hidden, m.last4])).toEqual([
      ['나중', true, '0000'],
      ['먼저', false, '0002'],
    ])
  })

  it('메모 숨김 먼저 반영: 그 참석자 x 제품만', () => {
    const next = withMemoHidden(data(people), 'ref1', 'valeri-dark', true)
    expect(next.participants.map((p) => p.ratings[0]!.hidden)).toEqual([true, true])
    expect(people[0]!.ratings[0]!.hidden).toBe(false)
  })
})

it('KST 시각 표시', () => {
  expect(kstTime('2026-12-08T10:42:10.000Z')).toBe('19:42')
  expect(kstMonthDay('2026-12-08T15:30:00.000Z')).toBe('12.9')
  expect(kstTime('')).toBe('')
})
