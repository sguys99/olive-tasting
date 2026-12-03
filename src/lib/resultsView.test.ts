import { describe, expect, it } from 'vitest'
import { getEvent } from '../content/index.ts'
import type { ProductGroup, Rating, TastingEvent } from '../content/index.ts'
import type { TastingRecords } from './record.ts'
import { buildResults, type ResultRow, type ResultsData } from './results.ts'
import {
  INITIAL_RESULTS_STATE,
  SYNC_RETRY_MAX,
  SYNC_RETRY_MS,
  buildResultsView,
  formatKstTime,
  getContinueGroup,
  getDeviceUnlocked,
  getEarlyCount,
  getOpenGroups,
  markRevealSeen,
  readFreshReveals,
  reduceResults,
  resultsSeenKey,
  shouldShowResponses,
  type ResultsLoad,
  type ResultsState,
  type SeenStorage,
} from './resultsView.ts'

const event = getEvent('20261208-picb') as TastingEvent
const OIL = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200']
const BALSAMIC = ['valeri-dark', 'castelli-white', 'castelli-dark']
const ME = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const UPDATED_AT = '2026-12-08T11:05:00.000Z'

/** 이 기기 기록 (선호만) */
function records(entries: [string, Rating][]): TastingRecords {
  return Object.fromEntries(entries.map(([productId, rating]) => [productId, { productId, rating, tags: [], memo: '' }]))
}

function row(participantId: string, productId: string, rating: Rating): ResultRow {
  return { participantId, productId, rating, tags: [], memo: '', hidden: false, updatedAt: UPDATED_AT }
}

/** 서버 응답: rows의 내 행으로 잠금 판정 */
function serverData(rows: ResultRow[], participants = 2): ResultsData {
  const res = buildResults(event, rows, { viewerId: ME, participants, updatedAt: UPDATED_AT })
  return { participants: res.participants, updatedAt: res.updatedAt, groups: res.groups }
}

const ok = (data: ResultsData): ResultsLoad => ({ ok: true, data })
const fail = (error: string): ResultsLoad => ({ ok: false, error })

function apply(state: ResultsState, outcome: ResultsLoad, recs: TastingRecords, fresh?: ProductGroup[]): ResultsState {
  return reduceResults(state, { outcome, deviceUnlocked: getDeviceUnlocked(event, recs), ...(fresh ? { fresh } : {}) })
}

const oilDone = records(OIL.map((id, i) => [id, ((i % 3) + 1) as Rating]))
const allDone = records([...OIL, ...BALSAMIC].map((id) => [id, 3]))
const oilRowsMine = OIL.map((id, i) => row(ME, id, ((i % 3) + 1) as Rating))

describe('결과 응답 반영 (reduceResults)', () => {
  it('성공하면 값과 집계 시각을 바꾸고, 실패하면 이전 값을 그대로 두고 오류만 남긴다', () => {
    const data = serverData(oilRowsMine)
    const first = apply(INITIAL_RESULTS_STATE, ok(data), oilDone)
    expect(first).toMatchObject({ data, settled: true, error: null, seq: 1 })

    for (const error of ['network', 'timeout', 'busy', 'server_error']) {
      const next = apply(first, fail(error), oilDone)
      expect(next.data).toBe(data)
      expect(next.error).toBe(error)
      // 연결 오류는 빠른 재시도를 예약하지 않는다 (폴러가 연결 복귀, 20초 주기로 다시 부른다)
      expect(next.retryInMs).toBeNull()
      const view = buildResultsView(event, oilDone, next)
      expect(view.error).toBe(true)
      expect(view.groups[0]?.phase).toBe('open')
    }
  })

  it('기기는 오일 3종을 기록했는데 서버는 잠김이면 서버 반영 대기로 보고 잠시 뒤 다시 불러온다 (상한까지)', () => {
    // 서버에는 아직 2종만 닿음
    const data = serverData(oilRowsMine.slice(0, 2))
    let state = INITIAL_RESULTS_STATE
    for (let i = 1; i <= SYNC_RETRY_MAX; i++) {
      state = apply(state, ok(data), oilDone)
      expect(state.retryInMs).toBe(SYNC_RETRY_MS)
      expect(state.syncChecks).toBe(i)
    }
    state = apply(state, ok(data), oilDone)
    expect(state.retryInMs).toBeNull()

    const view = buildResultsView(event, oilDone, state)
    expect(view.groups[0]).toMatchObject({ group: 'oil', phase: 'waiting', deviceUnlocked: true, serverUnlocked: false })
    // 잠금 문구가 아니라 대기. 오류로 알리지 않는다
    expect(view.error).toBe(false)

    // 반영되면 열리고 대기 횟수를 지운다
    state = apply(state, ok(serverData(oilRowsMine)), oilDone)
    expect(state).toMatchObject({ syncChecks: 0, retryInMs: null })
    expect(buildResultsView(event, oilDone, state).groups[0]?.phase).toBe('open')
  })

  it('result_locked도 서버 반영 대기로 본다 (조용한 실패, 이전 값 유지)', () => {
    const state = apply(INITIAL_RESULTS_STATE, fail('result_locked'), oilDone)
    expect(state.retryInMs).toBe(SYNC_RETRY_MS)
    const view = buildResultsView(event, oilDone, state)
    expect(view.error).toBe(false)
    expect(view.groups[0]?.phase).toBe('waiting')
  })

  it('기기에서도 잠겼으면 서버 잠금은 대기가 아니다 (재시도 예약 없음)', () => {
    const recs = records([[OIL[0] ?? '', 3]])
    const state = apply(INITIAL_RESULTS_STATE, ok(serverData([row(ME, OIL[0] ?? '', 3)])), recs)
    expect(state.retryInMs).toBeNull()
    expect(buildResultsView(event, recs, state).groups.map((g) => g.phase)).toEqual(['locked', 'locked'])
  })

  it('등록 중(not_registered), 세션 없음, invalid_token은 오류로 알리지 않는다', () => {
    for (const error of ['not_registered', 'no_session', 'invalid_token']) {
      const state = apply(INITIAL_RESULTS_STATE, fail(error), oilDone)
      expect(state.retryInMs).toBeNull()
      const view = buildResultsView(event, oilDone, state)
      expect(view.error).toBe(false)
      expect(view.loading).toBe(false)
      expect(view.groups[0]?.phase).toBe('waiting')
    }
  })

  it('받은 값 없이 조회가 실패하면 서버 반영 대기("저장 중")로 단정하지 않는다: 오류 줄만 (묶음, 최애는 불러오는 중 자리)', () => {
    for (const recs of [oilDone, allDone]) {
      const state = apply(INITIAL_RESULTS_STATE, fail('network'), recs)
      const view = buildResultsView(event, recs, state)
      expect(view.error).toBe(true)
      expect(view.loading).toBe(false)
      expect(view.groups.some((g) => g.phase === 'waiting')).toBe(false)
      expect(view.favorite.kind).not.toBe('waiting')
    }
    // 6종 기록: 묶음 둘 다, 최애도 불러오는 중 (묶음은 제목과 불러오는 중으로 자리를 남긴다, 5.14)
    const view = buildResultsView(event, allDone, apply(INITIAL_RESULTS_STATE, fail('server_error'), allDone))
    expect(view.groups.map((g) => g.phase)).toEqual(['loading', 'loading'])
    expect(view.favorite).toEqual({ kind: 'loading' })
  })

  it('첫 응답 실패: 기기 기준 열린 오일은 불러오는 중 자리로 남고, 응답이 오면 같은 묶음이 열린다', () => {
    let state = apply(INITIAL_RESULTS_STATE, fail('network'), oilDone)
    let view = buildResultsView(event, oilDone, state)
    // 첫 응답 전(loading)이 아니라 본문을 그린다. 오일은 자리(loading), 발사믹은 잠금 + 이어서 기록하기
    expect(view.loading).toBe(false)
    expect(view.error).toBe(true)
    expect(view.groups.map((g) => [g.group, g.phase, g.deviceUnlocked])).toEqual([
      ['oil', 'loading', true],
      ['balsamic', 'locked', false],
    ])
    expect(view.groups[0]?.products).toEqual([])
    expect(getContinueGroup(view.groups, false)).toBe('balsamic')
    // 다시 실패해도 그대로
    state = apply(state, fail('network'), oilDone)
    expect(buildResultsView(event, oilDone, state).groups[0]?.phase).toBe('loading')
    // 응답 회복: 같은 자리에 막대 (오류 줄은 지운다)
    state = apply(state, ok(serverData(oilRowsMine)), oilDone, ['oil'])
    view = buildResultsView(event, oilDone, state)
    expect(view.error).toBe(false)
    expect(view.groups[0]).toMatchObject({ group: 'oil', phase: 'open', reveal: true })
    expect(view.groups[0]?.products.map((p) => p.productId)).toEqual(OIL)
  })

  it('이전 값이 있으면 실패해도 이전 값 기준 (서버 잠김이면 대기 그대로)', () => {
    let state = apply(INITIAL_RESULTS_STATE, ok(serverData(oilRowsMine.slice(0, 2))), oilDone)
    state = apply(state, fail('network'), oilDone)
    const view = buildResultsView(event, oilDone, state)
    expect(view.error).toBe(true)
    expect(view.groups[0]?.phase).toBe('waiting')
  })

  it('처음 공개된 묶음은 이번 열람 동안 남고, 같은 묶음을 다시 넣지 않는다', () => {
    const data = serverData(oilRowsMine)
    let state = apply(INITIAL_RESULTS_STATE, ok(data), oilDone, ['oil'])
    expect(state.revealed).toEqual(['oil'])
    // 20초 갱신: 이미 본 묶음이라 fresh가 비어 있다
    state = apply(state, ok(data), oilDone, [])
    expect(state.revealed).toEqual(['oil'])
    state = apply(state, ok(data), oilDone, ['oil'])
    expect(state.revealed).toEqual(['oil'])
    expect(buildResultsView(event, oilDone, state).groups[0]?.reveal).toBe(true)
  })
})

describe('결과 화면 값 (buildResultsView)', () => {
  it('첫 응답 전: 기기에서 잠긴 묶음은 바로 잠김, 열린 묶음은 불러오는 중', () => {
    const view = buildResultsView(event, oilDone, INITIAL_RESULTS_STATE)
    expect(view.loading).toBe(true)
    expect(view.groups.map((g) => g.phase)).toEqual(['loading', 'locked'])
    expect(view.participants).toBeNull()
    expect(view.updatedAtLabel).toBeNull()
    expect(view.favorite).toEqual({ kind: 'locked' })
  })

  it('잠긴 묶음: 남은 병 수와 이어서 기록할 첫 병', () => {
    const recs = records([
      [OIL[0] ?? '', 3],
      [OIL[2] ?? '', 2],
    ])
    const view = buildResultsView(event, recs, INITIAL_RESULTS_STATE)
    expect(view.groups[0]).toMatchObject({ phase: 'locked', remaining: 1, nextProductId: OIL[1] })
    // 불 꺼진 병 줄: 묶음 순서대로 이 기기의 기록 여부
    expect(view.groups[0]?.bottles).toEqual([
      { productId: OIL[0], recorded: true },
      { productId: OIL[1], recorded: false },
      { productId: OIL[2], recorded: true },
    ])
    expect(view.groups[1]).toMatchObject({ phase: 'locked', remaining: 3, nextProductId: BALSAMIC[0] })
  })

  it('열린 묶음: 제품 결과에 내 선택을 붙이고, 잠긴 묶음은 제품이 없다', () => {
    const rows = [...oilRowsMine, row(OTHER, OIL[0] ?? '', 3), row(OTHER, OIL[1] ?? '', 1)]
    const state = apply(INITIAL_RESULTS_STATE, ok(serverData(rows, 2)), oilDone)
    const view = buildResultsView(event, oilDone, state)
    const oil = view.groups[0]
    expect(oil?.phase).toBe('open')
    expect(oil?.remaining).toBe(0)
    expect(oil?.products.map((p) => [p.productId, p.mine, p.counts['3']])).toEqual([
      // 매우 좋음: ① 다른 참석자 1, ③ 나 1
      [OIL[0], 1, 1],
      [OIL[1], 2, 0],
      [OIL[2], 3, 1],
    ])
    expect(view.groups[1]).toMatchObject({ phase: 'locked', products: [] })
    expect(view.participants).toBe(2)
    expect(view.updatedAtLabel).toBe('20:05')
    expect(view.allDone).toBe(false)
  })

  it('오늘의 최애: 기기 6종 완료이고 서버 두 묶음이 열렸을 때만', () => {
    const mine = [...OIL, ...BALSAMIC].map((id) => row(ME, id, 3))
    const others = [row(OTHER, BALSAMIC[1] ?? '', 3)]
    // 서버에 발사믹이 아직 닿지 않음
    const partial = apply(INITIAL_RESULTS_STATE, ok(serverData([...mine.slice(0, 3), ...others])), allDone)
    expect(buildResultsView(event, allDone, partial).favorite).toEqual({ kind: 'waiting' })
    expect(buildResultsView(event, allDone, INITIAL_RESULTS_STATE).favorite).toEqual({ kind: 'loading' })

    const full = apply(partial, ok(serverData([...mine, ...others])), allDone)
    const view = buildResultsView(event, allDone, full)
    expect(view.allDone).toBe(true)
    expect(view.favorite).toEqual({ kind: 'ready', productId: BALSAMIC[1], count: 2, responses: 2 })
  })

  it('오늘의 최애: 매우 좋음이 하나도 없으면 none', () => {
    const recs = records([...OIL, ...BALSAMIC].map((id) => [id, 1]))
    const state = apply(INITIAL_RESULTS_STATE, ok(serverData([...OIL, ...BALSAMIC].map((id) => row(ME, id, 1)))), recs)
    expect(buildResultsView(event, recs, state).favorite).toEqual({ kind: 'none' })
  })

  it('전체 모드(resultUnlock: all): 오일만 기록하면 두 묶음 모두 잠기고 남은 병은 회차 전체 기준', () => {
    const allMode: TastingEvent = { ...event, resultUnlock: 'all' }
    const view = buildResultsView(allMode, oilDone, INITIAL_RESULTS_STATE)
    expect(view.groups.map((g) => [g.phase, g.remaining, g.nextProductId])).toEqual([
      ['locked', 3, BALSAMIC[0]],
      ['locked', 3, BALSAMIC[0]],
    ])
  })
})

describe('이어서 기록하기 (getContinueGroup)', () => {
  it('처음 잠긴 묶음에만, 쓰기 잠금(기기 시계, 서버 거부)이면 두지 않는다', () => {
    const none = buildResultsView(event, records([]), INITIAL_RESULTS_STATE)
    expect(getContinueGroup(none.groups, false)).toBe('oil')
    expect(getContinueGroup(none.groups, true)).toBeNull()
    const oil = buildResultsView(event, oilDone, apply(INITIAL_RESULTS_STATE, ok(serverData(oilRowsMine)), oilDone))
    expect(getContinueGroup(oil.groups, false)).toBe('balsamic')
    expect(getContinueGroup(oil.groups, true)).toBeNull()
    // 6종 모두 기록: 잠긴 묶음이 없다 (서버 반영 대기도 링크 없음)
    const all = buildResultsView(event, allDone, apply(INITIAL_RESULTS_STATE, ok(serverData(oilRowsMine)), allDone))
    expect(all.groups.map((g) => g.phase)).toEqual(['open', 'waiting'])
    expect(getContinueGroup(all.groups, false)).toBeNull()
  })
})

describe('집계 시각 (formatKstTime)', () => {
  it('KST HH:MM, 형식 오류면 null', () => {
    expect(formatKstTime('2026-12-08T10:00:00.000Z')).toBe('19:00')
    expect(formatKstTime('2026-12-08T15:09:00.000Z')).toBe('00:09')
    expect(formatKstTime('2026-12-08T21:30:00+09:00')).toBe('21:30')
    expect(formatKstTime('어제')).toBeNull()
  })
})

describe('결과 공개 기록 (readFreshReveals, markRevealSeen)', () => {
  function memory(initial: Record<string, string> = {}): SeenStorage & { map: Map<string, string> } {
    const map = new Map(Object.entries(initial))
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) }
  }
  const EVENT = event.eventId

  it('읽기만 하고 기록하지 않는다. 연출을 마친 묶음만 본 것으로 (회차별)', () => {
    const storage = memory()
    expect(readFreshReveals(storage, EVENT, ['oil'])).toEqual(['oil'])
    // 응답을 다시 받아도(20초 갱신, 끝까지 보지 않고 다시 열기) 아직 처음 공개
    expect(readFreshReveals(storage, EVENT, ['oil'])).toEqual(['oil'])
    expect(storage.map.size).toBe(0)
    markRevealSeen(storage, EVENT, 'oil')
    expect(readFreshReveals(storage, EVENT, ['oil'])).toEqual([])
    // 오일을 본 뒤 발사믹이 열리면 발사믹만
    expect(readFreshReveals(storage, EVENT, ['oil', 'balsamic'])).toEqual(['balsamic'])
    markRevealSeen(storage, EVENT, 'balsamic')
    markRevealSeen(storage, EVENT, 'balsamic')
    expect(JSON.parse(storage.map.get(resultsSeenKey(EVENT)) ?? '')).toEqual(['oil', 'balsamic'])
    // 다른 회차는 따로
    expect(readFreshReveals(storage, 'other-event', ['oil'])).toEqual(['oil'])
  })

  it('손상된 값은 본 적 없음으로, 저장소가 없거나 막혀도 예외 없이 처음으로 본다', () => {
    expect(readFreshReveals(memory({ [resultsSeenKey(EVENT)]: '{' }), EVENT, ['oil'])).toEqual(['oil'])
    expect(readFreshReveals(null, EVENT, ['oil', 'balsamic'])).toEqual(['oil', 'balsamic'])
    const blocked: SeenStorage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(readFreshReveals(blocked, EVENT, ['oil'])).toEqual(['oil'])
    expect(() => markRevealSeen(blocked, EVENT, 'oil')).not.toThrow()
    expect(() => markRevealSeen(null, EVENT, 'oil')).not.toThrow()
  })

  it('열린 묶음은 제품이 있는 묶음만', () => {
    expect(getOpenGroups(serverData(oilRowsMine))).toEqual(['oil'])
    expect(getOpenGroups(serverData([]))).toEqual([])
  })
})

describe('결과 블록 조건 (getEarlyCount, shouldShowResponses)', () => {
  const p = (...responses: number[]) => responses.map((n) => ({ responses: n }))

  it('early: 묶음 안 기록 인원 최댓값이 참여 인원의 절반 미만이면 그 값', () => {
    expect(getEarlyCount(p(1, 3, 2), 12)).toBe(3)
    expect(getEarlyCount(p(5, 6, 2), 12)).toBeNull()
    expect(getEarlyCount(p(5), 12)).toBe(5)
    expect(getEarlyCount(p(6), 13)).toBe(6)
    expect(getEarlyCount(p(7), 13)).toBeNull()
    expect(getEarlyCount([], 12)).toBeNull()
    expect(getEarlyCount(p(1), null)).toBeNull()
  })

  it('"n명 기록"은 0 < 기록 인원 < 참여 인원일 때만', () => {
    expect(shouldShowResponses(10, 12)).toBe(true)
    expect(shouldShowResponses(12, 12)).toBe(false)
    expect(shouldShowResponses(0, 12)).toBe(false)
    expect(shouldShowResponses(3, null)).toBe(false)
  })
})
