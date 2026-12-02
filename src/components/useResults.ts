// 오늘의 결과 데이터 (basic-plan 4.4, DESIGN.md 7.4)
// 화면이 보일 때만 20초 간격으로 다시 불러오고(src/api/poller.ts), 화면을 떠나면 멈춘다
// 첫 조회와 매 갱신은 fetchResults 기본값대로 기다리는 기록을 먼저 보낸 뒤 부른다 (3종째 직후 열어도 서버가 열린 상태로)
import { useCallback, useEffect, useReducer, useRef } from 'react'
import { createResultsPoller, type Poller, type Session } from '../api/index.ts'
import type { ProductGroup, TastingEvent } from '../content/index.ts'
import {
  INITIAL_RESULTS_STATE,
  buildResultsView,
  getDeviceUnlocked,
  getOpenGroups,
  markRevealSeen,
  readFreshReveals,
  reduceResults,
  type ResultsViewModel,
  type SeenStorage,
} from '../lib/resultsView.ts'

/** 공개 기록 저장소. 접근이 막힌 브라우저면 null (매번 처음 공개로 본다) */
function seenStorage(): SeenStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export interface UseResults {
  view: ResultsViewModel
  /** 묶음의 마지막 병까지 공개 연출을 마쳤을 때(또는 움직임 줄이기로 건너뛸 때). 그 묶음을 본 것으로 기록한다 (DESIGN.md 7.4) */
  onRevealed: (group: ProductGroup) => void
}

export function useResults(eventId: string, event: TastingEvent, session: Session): UseResults {
  const [state, dispatch] = useReducer(reduceResults, INITIAL_RESULTS_STATE)
  const pollerRef = useRef<Poller | null>(null)
  // 응답이 올 때의 기기 기록으로 서버 반영 대기를 판단한다 (폴러 콜백은 처음 만든 것을 계속 쓴다)
  const recordsRef = useRef(session.records)
  useEffect(() => {
    recordsRef.current = session.records
  }, [session.records])

  useEffect(() => {
    const poller = createResultsPoller(eventId, (outcome) => {
      dispatch({
        outcome,
        deviceUnlocked: getDeviceUnlocked(event, recordsRef.current),
        // 공개 연출은 묶음이 이 기기에서 처음 열릴 때 한 번. 여기서는 읽기만 하고, 본 기록은 연출이 끝난 뒤 onRevealed
        // 같은 열람의 20초 갱신에는 reduceResults가 같은 묶음을 다시 넣지 않는다
        fresh: outcome.ok ? readFreshReveals(seenStorage(), eventId, getOpenGroups(outcome.data)) : [],
      })
    })
    pollerRef.current = poller
    poller.start()
    return () => {
      poller.stop()
      pollerRef.current = null
    }
  }, [eventId, event])

  // 기기에서는 묶음을 다 기록했는데 서버가 아직 잠김: 잠시 뒤 다시 (reduceResults가 횟수 상한까지 예약)
  useEffect(() => {
    if (state.retryInMs === null) return
    const timer = window.setTimeout(() => pollerRef.current?.refresh(), state.retryInMs)
    return () => window.clearTimeout(timer)
  }, [state.seq, state.retryInMs])

  // 백그라운드 등록이 끝나면 기다리지 않고 바로 다시 (등록 전 조회는 not_registered)
  const registration = session.registration
  const prevRegistration = useRef(registration)
  useEffect(() => {
    if (prevRegistration.current !== 'registered' && registration === 'registered') pollerRef.current?.refresh()
    prevRegistration.current = registration
  }, [registration])

  const onRevealed = useCallback((group: ProductGroup) => markRevealSeen(seenStorage(), eventId, group), [eventId])

  return { view: buildResultsView(event, session.records, state), onRevealed }
}
