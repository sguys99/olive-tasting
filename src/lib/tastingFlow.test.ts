import { describe, expect, it } from 'vitest'
import { getEvent, type TastingEvent } from '../content/index.ts'
import { completionNotice, groupResultsLink, isNearIndex, memoCounter, pickStartIndex, revealLimitTop, revealScrollDelta, visibleSaveState } from './tastingFlow.ts'

const ORDER = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

describe('pickStartIndex', () => {
  it('주소의 병이 회차 제품이면 그 병을 연다', () => {
    expect(pickStartIndex(ORDER, new Set(), 'valeri-dark')).toBe(3)
  })

  it('주소의 병이 없거나 회차 제품이 아니면 아직 기록하지 않은 첫 병', () => {
    const checked = new Set(['trofico-4drops', 'vassilakis-mg200'])
    expect(pickStartIndex(ORDER, checked)).toBe(2)
    expect(pickStartIndex(ORDER, checked, 'unknown')).toBe(2)
    expect(pickStartIndex(ORDER, checked, '')).toBe(2)
    expect(pickStartIndex(ORDER, new Set(['vassilakis-mg200']), null)).toBe(0)
  })

  it('모두 기록했으면 첫 병', () => {
    expect(pickStartIndex(ORDER, new Set(ORDER))).toBe(0)
  })
})

describe('completionNotice', () => {
  const p = (done: number, total = 6) => ({ done, total })

  it('새로 열린 묶음이 있으면 결과 열림 알림', () => {
    expect(completionNotice(['oil'], p(2), p(3))).toEqual({ kind: 'unlocked', group: 'oil' })
  })

  it('결과가 열리면서 모두 기록해도 결과 열림 알림을 먼저 고른다', () => {
    expect(completionNotice(['balsamic'], p(5), p(6))).toEqual({ kind: 'unlocked', group: 'balsamic' })
  })

  it('마지막 병을 기록해 모두 채웠을 때만 모두 기록 알림', () => {
    expect(completionNotice([], p(5), p(6))).toEqual({ kind: 'allDone' })
    expect(completionNotice([], p(6), p(6))).toBeNull()
    expect(completionNotice([], p(3), p(4))).toBeNull()
    expect(completionNotice([], p(0, 0), p(0, 0))).toBeNull()
  })
})

describe('revealScrollDelta', () => {
  it('안내가 하단 탭 위 16px 안에 들어오도록 넘친 만큼만 올린다', () => {
    // 화면 844, 하단 탭 위끝 780 → 안내 아래 끝은 764까지
    expect(revealScrollDelta(900.2, 780, 16)).toBe(137)
  })

  it('이미 보이면 움직이지 않는다', () => {
    expect(revealScrollDelta(764, 780, 16)).toBe(0)
    expect(revealScrollDelta(500, 780, 16)).toBe(0)
  })
})

describe('revealLimitTop', () => {
  it('토스트가 없으면 하단 탭 위끝', () => {
    expect(revealLimitTop(780, null)).toBe(780)
  })
  it('토스트가 떠 있으면 토스트 위끝 (메모 입력을 가리지 않게)', () => {
    expect(revealLimitTop(780, 712)).toBe(712)
  })
})

describe('isNearIndex', () => {
  it('현재 병과 바로 옆 병만', () => {
    expect(isNearIndex(2, 2)).toBe(true)
    expect(isNearIndex(1, 2)).toBe(true)
    expect(isNearIndex(3, 2)).toBe(true)
    expect(isNearIndex(4, 2)).toBe(false)
    expect(isNearIndex(0, 2)).toBe(false)
  })
})

describe('memoCounter', () => {
  it('60에서 멈춘다', () => {
    expect(memoCounter(12, 60)).toBe(12)
    expect(memoCounter(61, 60)).toBe(60)
    expect(memoCounter(0, 60)).toBe(0)
  })
})

describe('visibleSaveState', () => {
  const at = '2026-12-08T10:40:00.000Z'
  const confirmed = { registration: 'registered' as const, records: { a: { rating: 3, updatedAt: at }, b: { rating: 1, updatedAt: at } } }

  it('보낸 것이 없는 idle은 서버 확인을 받은 기록만 있으면 저장됨, 기록이 없으면 그대로', () => {
    expect(visibleSaveState('idle', confirmed)).toBe('saved')
    expect(visibleSaveState('idle', { registration: 'registered', records: {} })).toBe('idle')
    // 선호 없는 초안은 서버에 보내지 않는 기록이라 판단에서 뺀다
    expect(visibleSaveState('idle', { registration: 'registered', records: { ...confirmed.records, c: {} } })).toBe('saved')
  })

  it('선호가 있는데 서버 확인(updatedAt)이 없는 기록이 있으면 저장됨으로 보이지 않는다', () => {
    const records = { ...confirmed.records, c: { rating: 2 } }
    expect(visibleSaveState('idle', { registration: 'registered', records })).not.toBe('saved')
  })

  it('등록이 끝나지 않은 세션(참석자 행이 지워져 실패 포함)은 저장됨으로 보이지 않는다', () => {
    expect(visibleSaveState('idle', { ...confirmed, registration: 'failed' })).not.toBe('saved')
    expect(visibleSaveState('idle', { ...confirmed, registration: 'pending' })).not.toBe('saved')
  })

  it('등록 실패 세션은 큐 상태와 상관없이 숨긴다 (다시 입장 전에는 보내지 않으므로 "다시 보내는 중"이 아님)', () => {
    expect(visibleSaveState('error', { ...confirmed, registration: 'failed' })).toBe('idle')
    expect(visibleSaveState('saving', { ...confirmed, registration: 'failed' })).toBe('idle')
  })

  it('서버 쓰기 잠금 거부(serverLocked)면 "저장 실패" 대신 기기 시계 잠금과 같게: 확인된 기록만 있으면 저장됨, 아니면 숨김', () => {
    expect(visibleSaveState('error', { ...confirmed, serverLocked: true })).toBe('saved')
    const unconfirmed = { ...confirmed, serverLocked: true, records: { ...confirmed.records, c: { rating: 2 } } }
    expect(visibleSaveState('error', unconfirmed)).toBe('idle')
    // 잠금 뒤에도 보낼 수 있는 클릭 기록 등은 평소대로
    expect(visibleSaveState('saving', { ...confirmed, serverLocked: true })).toBe('saving')
  })

  it('그 밖의 상태는 그대로', () => {
    expect(visibleSaveState('saving', confirmed)).toBe('saving')
    expect(visibleSaveState('offline', confirmed)).toBe('offline')
    expect(visibleSaveState('error', { registration: 'registered', records: {} })).toBe('error')
  })
})

describe('groupResultsLink', () => {
  const event = getEvent('20261208-picb') as TastingEvent
  const [o1, o2, o3, b1, b2, b3] = event.order as [string, string, string, string, string, string]
  const open = { oil: true, balsamic: true }

  it('묶음 마지막 병이고 다음 묶음이 있으면, 그 묶음이 열렸을 때만', () => {
    expect(groupResultsLink(event, o3, open)).toBe('oil')
    expect(groupResultsLink(event, o3, { oil: false, balsamic: false })).toBeNull()
    expect(groupResultsLink(event, o3, { oil: false, balsamic: true })).toBeNull()
  })

  it('묶음 중간 병과 회차 마지막 병(기록 마치기 자리)에는 두지 않는다', () => {
    for (const id of [o1, o2, b1, b2, b3]) expect(groupResultsLink(event, id, open)).toBeNull()
  })

  it('묶음 순서가 바뀐 회차는 앞 묶음의 마지막 병에', () => {
    const swapped: TastingEvent = {
      ...event,
      groups: [...event.groups].reverse(),
      order: [b1, b2, b3, o1, o2, o3],
    }
    expect(groupResultsLink(swapped, b3, open)).toBe('balsamic')
    expect(groupResultsLink(swapped, o3, open)).toBeNull()
  })

  it('회차에 없는 제품, 묶음이 하나인 회차는 null', () => {
    expect(groupResultsLink(event, 'unknown', open)).toBeNull()
    const single: TastingEvent = { ...event, groups: event.groups.slice(0, 1), order: [o1, o2, o3] }
    expect(groupResultsLink(single, o3, open)).toBeNull()
  })
})
