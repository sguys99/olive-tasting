// 회차 세션 구독과 등록 상태 알림 (낙관적 입장, decisions.md 12/1)
// 세션은 src/api가 localStorage와 함께 관리한다. 화면은 이 훅으로 읽고, 바뀌면 다시 그린다
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { getSession, subscribeSession, verifySession, type Session } from '../api/index.ts'
import { copy } from '../content/index.ts'
import { registrationNotice } from '../lib/entry.ts'
import { showToast } from './toast.ts'

/**
 * 회차 세션. 입장 전이면 null. 등록 상태(registration)가 바뀌면 다시 그린다
 * 처음 쓰는 화면에서 등록된 세션이 서버에 아직 있는지 한 번 확인한다 (지워졌으면 failed → 다시 입장 안내)
 */
export function useSession(eventId: string): Session | null {
  useEffect(() => {
    void verifySession(eventId)
  }, [eventId])
  return useSyncExternalStore(
    (listener) => subscribeSession(eventId, listener),
    () => getSession(eventId),
    () => null,
  )
}

/**
 * 백그라운드 등록 결과를 토스트로 알린다 (입장 뒤 화면에서)
 * 복원(다른 기기 기록을 불러옴), 쓰기 잠금으로 거절, 그 밖의 실패, 등록 뒤 서버 시계로만 잠긴 경계에서 저장 거부
 */
export function useRegistrationNotice(session: Session | null): void {
  const prev = useRef(session)
  useEffect(() => {
    const notice = registrationNotice(prev.current, session)
    prev.current = session
    if (notice === 'restored') showToast(copy.entry.restored)
    else if (notice === 'closed') showToast(copy.entry.closed)
    else if (notice === 'failed') showToast(copy.ui.session.expired)
    else if (notice === 'locked') showToast(copy.tasting.finish.closed)
  }, [session])
}

/** 이동하며 넘긴 한 번짜리 알림 (예: 메인에서 재방문 자동 이동 → "지난 기록을 이어서 열었습니다") */
export interface EntryNoticeState {
  notice?: 'resumed' | null
}

/**
 * 이동 상태의 알림을 한 번 띄우고 지운다. 기록(history.state)에 남으면 새로고침 때 다시 뜨므로 바로 비운다
 */
export function useEntryNotice(): void {
  const location = useLocation()
  const navigate = useNavigate()
  const notice = (location.state as EntryNoticeState | null)?.notice
  useEffect(() => {
    if (notice !== 'resumed') return
    showToast(copy.entry.resumed)
    // 쿼리(시음 순서의 지금 보는 병 ?p=)는 남긴다
    void navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
  }, [notice, navigate, location.pathname, location.search])
}
