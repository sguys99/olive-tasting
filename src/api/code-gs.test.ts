// apps-script/Code.gs의 CONFIG와 시트 도우미를 직접 불러와 확인한다 (2026-12-03.2)
// - 회차 JSON과 CONFIG가 어긋나면 서버가 회차를 거부하거나 events 시트가 틀리게 나온다
// - Code.gs 맨 위 정의는 Apps Script 서비스를 부르지 않으므로 그대로 실행할 수 있다
import { describe, expect, it } from 'vitest'
import codeGs from '../../apps-script/Code.gs?raw'
import { getEvent, getFlavorTags, listEventIds } from '../content/index.ts'

type Row = unknown[]
type Table = { rows: Row[]; sheet: { getRange: (row: number, col: number) => { setValue: (v: unknown) => void } } }
type ServerEvent = {
  startsAt: string
  venue: string
  title: string
  guests: number
  writeLockAt: string
  products: { id: string; group: string }[]
}
type Server = {
  CONFIG: { EVENTS: Record<string, ServerEvent>; TAGS: Record<string, string[]>; RESULT_UNLOCK: string }
  HEADERS: Record<string, string[]>
  eventRows_: (events: Record<string, ServerEvent>) => unknown[][]
  samePhoneRows_: (rows: Row[], phone: string) => number[]
  visitNoOf_: (rows: Row[], phone: string, eventId: string) => number
  syncConsentByPhone_: (table: Table, indexes: number[], value: boolean) => void
  parseAdminPhones_: (text: unknown) => string[]
  startedParticipantCount_: (rows: Row[], events: Record<string, ServerEvent>, now: number) => number
  recsFromRows_: (rows: Row[], eventId: string) => Record<string, Record<string, unknown[]>>
  recRows_: (all: Record<string, string>, eventId: string) => Row[]
  checkPin_: (
    state: unknown,
    pin: unknown,
    expected: string,
    now: number,
  ) => { ok: boolean; state: { fails: number; until: number }; error?: string; remaining?: number; retryAfterSec?: number }
  buildAdminOverview_: (
    eventId: string,
    event: ServerEvent,
    pRows: Row[],
    rRows: Row[],
    cRows: Row[],
    reservations: { name: string; phone: string }[] | null,
    adminList: string[],
    refOf: (id: string) => string,
  ) => AdminBody
}
type AdminBody = {
  reservationsLoaded: boolean
  participants: Record<string, unknown>[]
  absent: { name: string; last4: string }[]
  clicks: { shop: Record<string, number>; share: Record<string, number>; cardSave: number; cardShare: number }
}

const server = new Function(
  `${codeGs}\nreturn { CONFIG, HEADERS, eventRows_, samePhoneRows_, visitNoOf_, syncConsentByPhone_, parseAdminPhones_, checkPin_, buildAdminOverview_, startedParticipantCount_, recsFromRows_, recRows_ }`,
)() as Server

/** participants 행 (HEADERS 순서). 테스트 데이터는 가짜 값만 */
function participant(values: Record<string, unknown>): Row {
  return server.HEADERS.participants!.map((h) => values[h] ?? '')
}

const PHONE = '01000000000'

describe('회차 JSON과 Code.gs CONFIG 일치', () => {
  it('JSON의 회차는 모두 CONFIG에 있고 그 반대도 같다', () => {
    expect(Object.keys(server.CONFIG.EVENTS).sort()).toEqual(listEventIds().sort())
  })

  it.each(listEventIds())('%s: 일시, 장소, 제목, 인원, 쓰기 잠금, 제품과 묶음, 결과 잠금', (eventId) => {
    const event = getEvent(eventId)!
    const config = server.CONFIG.EVENTS[eventId]!
    expect(config.startsAt).toBe(event.startsAt)
    expect(config.venue).toBe(event.venue.name)
    expect(config.title).toBe(event.title)
    expect(config.guests).toBe(event.guests)
    expect(config.writeLockAt).toBe(event.writeLockAt)
    expect(config.products).toEqual(
      event.groups.flatMap((g) => g.productIds.map((id) => ({ id, group: g.group }))),
    )
    expect(server.CONFIG.RESULT_UNLOCK).toBe(event.resultUnlock)
  })

  it('향미 태그 허용 목록', () => {
    expect(server.CONFIG.TAGS).toEqual({ oil: [...getFlavorTags('oil')], balsamic: [...getFlavorTags('balsamic')] })
  })
})

describe('events 시트 행', () => {
  const base = { title: '시험 회차', guests: 12, products: [{ id: 'a', group: 'oil' }, { id: 'b', group: 'oil' }] }

  it('시작 일시 순으로 한 회차 한 행, 같은 장소가 여러 행에 나와도 된다', () => {
    const rows = server.eventRows_({
      '20270112-picb': { ...base, startsAt: '2027-01-12T19:00:00+09:00', venue: 'PICB', writeLockAt: '2027-01-19T23:59:59+09:00' },
      '20261208-picb': { ...base, startsAt: '2026-12-08T19:00:00+09:00', venue: 'PICB', writeLockAt: '2026-12-15T23:59:59+09:00' },
    })
    expect(rows.map((r) => [r[0], r[2], r[6]])).toEqual([
      ['20261208-picb', 'PICB', 'a, b'],
      ['20270112-picb', 'PICB', 'a, b'],
    ])
    expect((rows[0]![1] as Date).toISOString()).toBe('2026-12-08T10:00:00.000Z')
  })
})

describe('전화번호 단위 참석 기록', () => {
  const rows = [
    participant({ id: 'p1', event_id: '20261208-picb', name: '홍길동', phone: PHONE, consent_sms: true }),
    participant({ id: '', event_id: '20261208-picb', phone: PHONE }), // 할당기 틈
    participant({ id: 'p2', event_id: '20261208-picb', name: '김철수', phone: '01000000001', consent_sms: true }),
    // 앞자리 0이 사라진 숫자 저장
    participant({ id: 'p3', event_id: '20270112-picb', name: '홍길동', phone: 1000000000, consent_sms: false }),
  ]

  it('같은 번호 행: 숫자로 저장된 번호도 찾고 1열이 빈 행은 건너뛴다', () => {
    expect(server.samePhoneRows_(rows, PHONE)).toEqual([0, 3])
  })

  it('visit_no: 같은 번호가 참석한 다른 회차 수 + 1', () => {
    expect(server.visitNoOf_(rows, PHONE, '20270209-picb')).toBe(3)
    expect(server.visitNoOf_(rows, PHONE, '20270112-picb')).toBe(2) // 같은 회차 행은 세지 않는다
    expect(server.visitNoOf_(rows, '01000000002', '20261208-picb')).toBe(1)
  })

  it('수신 동의 맞추기: 값이 다른 행만 고친다', () => {
    const writes: [number, number, unknown][] = []
    const table: Table = {
      rows,
      sheet: { getRange: (row, col) => ({ setValue: (v) => writes.push([row, col, v]) }) },
    }
    const consentCol = server.HEADERS.participants!.indexOf('consent_sms') + 1
    server.syncConsentByPhone_(table, server.samePhoneRows_(rows, PHONE), false)
    expect(writes).toEqual([[2, consentCol, false]])
  })
})

describe('관리자 (2026-12-04.1)', () => {
  const EVENT_ID = '20261208-picb'
  const event = server.CONFIG.EVENTS[EVENT_ID]!
  const row = (sheet: string, values: Record<string, unknown>): Row => server.HEADERS[sheet]!.map((h) => values[h] ?? '')
  const at = (hm: string) => new Date(`2026-12-08T${hm}:00+09:00`)

  it('ADMIN_PHONES: 쉼표와 공백으로 나누고 숫자만, 010 형식이 아니면 버린다', () => {
    expect(server.parseAdminPhones_('010-0000-0000, 01000000001  abc,0212345678')).toEqual(['01000000000', '01000000001'])
    expect(server.parseAdminPhones_(null)).toEqual([])
  })

  it('PIN: 맞으면 실패 횟수 초기화, 틀리면 남은 횟수, 5회째 10분 거부, 거부 중에는 맞는 PIN도 막는다', () => {
    const now = 1_000_000
    expect(server.checkPin_(null, '1234', '1234', now)).toEqual({ ok: true, state: { fails: 0, until: 0 } })
    expect(server.checkPin_({ fails: 3, until: 0 }, '1234', '1234', now).state).toEqual({ fails: 0, until: 0 })
    expect(server.checkPin_(null, '0000', '1234', now)).toMatchObject({ ok: false, error: 'pin_wrong', remaining: 4 })
    expect(server.checkPin_(null, 1234, '1234', now)).toMatchObject({ ok: false, error: 'pin_wrong' })
    const locked = server.checkPin_({ fails: 4, until: 0 }, '0000', '1234', now)
    expect(locked).toMatchObject({ ok: false, error: 'pin_locked', retryAfterSec: 600 })
    expect(server.checkPin_(locked.state, '1234', '1234', now + 1000)).toMatchObject({ ok: false, error: 'pin_locked', retryAfterSec: 599 })
    expect(server.checkPin_(locked.state, '1234', '1234', now + 600_001).ok).toBe(true)
  })

  it('PIN 설정이 형식에 맞지 않으면 어떤 입력도 통과하지 않는다', () => {
    expect(server.checkPin_(null, '', '', 0).ok).toBe(false)
  })

  describe('조회 응답 조립', () => {
    const pRows = [
      row('participants', { id: 'p1', event_id: EVENT_ID, name: '홍길동', phone: '01000000001', consent_sms: true, created_at: at('19:01'), visit_no: 2 }),
      row('participants', { id: 'p2', event_id: EVENT_ID, name: "'=김철수", phone: '01000000002', created_at: at('19:02'), home_pick: 'valeri-dark' }),
      row('participants', { id: 'p3', event_id: EVENT_ID, name: '문지원', phone: '01000000009', created_at: at('19:24') }), // 예약 외
      row('participants', { id: 'p9', event_id: '20270112-picb', name: '다른회차', phone: '01000000001', created_at: at('19:00') }),
    ]
    const rRows = [
      row('ratings', { participant_id: 'p1', event_id: EVENT_ID, product_id: 'trofico-4drops', rating: 3, tags: '과일향, 부드러움', memo: '좋아요', hidden: false, updated_at: at('19:10') }),
      row('ratings', { participant_id: 'p1', event_id: EVENT_ID, product_id: 'trofico-4drops', rating: 2, tags: '', memo: '옛 값', hidden: false, updated_at: at('19:05') }),
      row('ratings', { participant_id: 'p2', event_id: EVENT_ID, product_id: 'valeri-dark', rating: 1, memo: '숨길 메모', hidden: true, updated_at: at('19:30') }),
      row('ratings', { participant_id: 'p2', event_id: EVENT_ID, product_id: 'unknown', rating: 3, updated_at: at('19:59') }),
    ]
    const cRows = [
      row('clicks', { participant_id: 'p1', event_id: EVENT_ID, product_id: 'valeri-dark', type: 'shop', created_at: at('19:40') }),
      row('clicks', { participant_id: 'p2', event_id: EVENT_ID, product_id: '', type: 'card_save', created_at: at('19:20') }),
      row('clicks', { participant_id: 'p9', event_id: '20270112-picb', product_id: 'valeri-dark', type: 'shop', created_at: at('19:41') }),
    ]
    const resv = [
      { name: '홍길동', phone: '01000000001' },
      { name: '김철수', phone: '01000000002' },
      { name: '홍길동', phone: '01000000011' }, // 동명이인, 미입장
      { name: '번호없음', phone: '' },
    ]
    const body = server.buildAdminOverview_(EVENT_ID, event, pRows, rRows, cRows, resv, ['01000000001'], (id) => `ref-${id}`)

    it('이 회차 참석자만, 입장 순서, 참조값과 번호 뒤 4자리만(전체 번호와 토큰 없음)', () => {
      expect(body.participants.map((p) => [p.ref, p.name, p.last4])).toEqual([
        ['ref-p1', '홍길동', '0001'],
        ['ref-p2', '=김철수', '0002'],
        ['ref-p3', '문지원', '0009'],
      ])
      const text = JSON.stringify(body)
      expect(text).not.toContain('01000000001')
      expect(text).not.toMatch(/"p1"|"p2"/)
    })

    it('예약 대비 입장: 예약 외 입장, 미입장(동명이인 구분, 번호 없는 예약은 이름으로)', () => {
      expect(body.reservationsLoaded).toBe(true)
      expect(body.participants.map((p) => p.reserved)).toEqual([true, true, false])
      expect(body.absent).toEqual([
        { name: '홍길동', last4: '0011' },
        { name: '번호없음', last4: '' },
      ])
    })

    it('기록: 참석자 x 제품의 최신 행만, 모르는 제품 제외, 숨김 메모는 표시와 함께 포함', () => {
      expect(body.participants[0]!.ratings).toEqual([
        { productId: 'trofico-4drops', rating: 3, tags: ['과일향', '부드러움'], memo: '좋아요', hidden: false, updatedAt: at('19:10').toISOString() },
      ])
      expect(body.participants[1]!.ratings).toMatchObject([{ productId: 'valeri-dark', memo: '숨길 메모', hidden: true }])
    })

    it('마지막 활동은 입장, 기록, 클릭 중 가장 늦은 시각. 관리자 표시, 재방문, 한 병', () => {
      expect(body.participants.map((p) => p.lastActiveAt)).toEqual([
        at('19:40').toISOString(),
        at('19:30').toISOString(),
        at('19:24').toISOString(),
      ])
      expect(body.participants.map((p) => p.isAdmin)).toEqual([true, false, false])
      expect(body.participants.map((p) => p.visitNo)).toEqual([2, null, null])
      expect(body.participants[1]!.homePick).toBe('valeri-dark')
    })

    it('클릭: 이 회차만 제품별 구매, 카드 저장/공유 수', () => {
      expect(body.clicks).toEqual({ shop: { 'valeri-dark': 1 }, share: {}, cardSave: 1, cardShare: 0 })
    })

    it('예약 명단이 없으면 reserved는 null, 미입장 없음', () => {
      const none = server.buildAdminOverview_(EVENT_ID, event, pRows, rRows, cRows, null, [], (id) => id)
      expect(none.reservationsLoaded).toBe(false)
      expect(none.participants.every((p) => p.reserved === null)).toBe(true)
      expect(none.absent).toEqual([])
      expect(server.buildAdminOverview_(EVENT_ID, event, pRows, rRows, cRows, [], [], (id) => id).reservationsLoaded).toBe(false)
    })
  })
})

describe('deleteAllData 보호 (2026-12-04.2)', () => {
  const rows = [
    participant({ id: 'p1', event_id: '20261208-picb' }),
    participant({ id: '', event_id: '20261208-picb' }), // 할당기 틈
    participant({ id: 'p2', event_id: '20990101-x' }), // CONFIG에 없는 회차
  ]
  const start = Date.parse(server.CONFIG.EVENTS['20261208-picb']!.startsAt)

  it('시작 전이면 0(지워도 됨), 시작 뒤면 그 회차 참석자 수(멈춤)', () => {
    expect(server.startedParticipantCount_(rows, server.CONFIG.EVENTS, start - 1)).toBe(0)
    expect(server.startedParticipantCount_(rows, server.CONFIG.EVENTS, start)).toBe(1)
  })
})

describe('results 기록 상태 (2026-12-04.3)', () => {
  const EVENT = '20261208-picb'
  const rating = (values: Record<string, unknown>): Row => server.HEADERS.ratings!.map((h) => values[h] ?? '')
  const P1 = '11111111-1111-4111-8111-111111111111'
  const t1 = new Date('2026-12-08T19:40:00+09:00')
  const t2 = new Date('2026-12-08T19:45:00+09:00')

  it('시트 행 → 참석자 x 제품의 최신 값 → 시트 행 모양으로 되돌림. 다른 회차, 빈 행, 손상된 값은 빠진다', () => {
    const rows = [
      rating({ participant_id: P1, event_id: EVENT, product_id: 'trofico-4drops', rating: 3, tags: '풀향', memo: 'a', hidden: false, updated_at: t1 }),
      rating({ participant_id: P1, event_id: EVENT, product_id: 'trofico-4drops', rating: 2, tags: '풀향, 쓴맛', memo: "'=맛", hidden: false, updated_at: t2 }),
      rating({ participant_id: P1, event_id: EVENT, product_id: 'valeri-dark', rating: 1, hidden: true, updated_at: t1 }),
      rating({ participant_id: P1, event_id: `${EVENT}-2`, product_id: 'valeri-dark', rating: 3, updated_at: t1 }),
      rating({ event_id: EVENT, product_id: 'valeri-dark', rating: 3, updated_at: t1 }),
    ]
    const recs = server.recsFromRows_(rows, EVENT)
    expect(Object.keys(recs)).toEqual([P1])
    const all = {
      [`rec:${EVENT}:${P1}`]: JSON.stringify(recs[P1]),
      // 이름이 앞부분만 같은 다른 회차, 손상된 값, 다른 종류의 속성은 읽지 않는다
      [`rec:${EVENT}-2:${P1}`]: JSON.stringify({ 'valeri-dark': [3, '', '', false, t1.getTime()] }),
      [`rec:${EVENT}:broken`]: '{not json',
      [`ids:${EVENT}`]: JSON.stringify([P1]),
    }
    expect(server.recRows_(all, EVENT)).toEqual([
      [P1, EVENT, 'trofico-4drops', 2, '풀향, 쓴맛', "'=맛", false, t2],
      [P1, EVENT, 'valeri-dark', 1, '', '', true, t1],
    ])
  })
})
