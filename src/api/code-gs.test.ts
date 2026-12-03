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
}

const server = new Function(
  `${codeGs}\nreturn { CONFIG, HEADERS, eventRows_, samePhoneRows_, visitNoOf_, syncConsentByPhone_ }`,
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
