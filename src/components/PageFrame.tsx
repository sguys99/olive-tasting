import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { copy } from '../content/index.ts'
import { ToastRegion } from './Toast.tsx'

/*
 * 페이지 틀 (DESIGN.md 4.2, 4.3, 5.2, 7.4, 8장)
 * - 본문 최대 430px 가운데. 고정 바도 같은 폭
 * - 화면이 바뀌면 맨 위로. 화면 전환은 불투명도만(view-expose)
 * - 본문 건너뛰기 링크. 해시 라우터라 href="#content"로 이동하지 않고 본문에 포커스만 옮긴다
 * - 아래 고정 영역이 있으면 본문 아래 여백을 늘려 내용이 가리지 않게 한다
 */

/** 본문 아래 여백: none은 고정 바 없음, tab은 하단 탭(tab-h + 32px), bar는 시작 버튼 바, 이전/다음 바(120px) */
export type BottomSpace = 'none' | 'tab' | 'bar'

const BOTTOM_PAD: Record<BottomSpace, string> = {
  none: 'pb-(--page-bottom)',
  tab: 'pb-track-bottom',
  bar: 'pb-body-bottom',
}

export interface PageFrameProps {
  /** 위에 붙는 바 (TastingTopBar, DetailTopBar). 본문 건너뛰기는 이 바를 건너뛴다 */
  topBar?: ReactNode
  /** 아래 고정 영역 (BottomTab, ActionBar, 이전/다음 바) */
  bottom?: ReactNode
  /** bottom에 맞춘 본문 아래 여백 */
  bottomSpace?: BottomSpace
  /** 본문 좌우 gutter. 시음 트랙처럼 슬라이드가 직접 여백을 갖는 화면은 false */
  gutter?: boolean
  /** main의 읽기 이름 (예: 시음 트랙 "좌우로 넘겨 다음 제품") */
  mainLabel?: string
  children: ReactNode
}

export function PageFrame({
  topBar,
  bottom,
  bottomSpace = bottom ? 'bar' : 'none',
  gutter = true,
  mainLabel,
  children,
}: PageFrameProps) {
  const mainRef = useRef<HTMLElement>(null)
  const { pathname } = useLocation()

  // 화면이 바뀌면 맨 위로 (5.2). 같은 화면 안의 상태 변화(쿼리 등)에는 움직이지 않는다
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname])

  return (
    <div className="relative mx-auto min-h-svh max-w-page">
      <a
        href="#content"
        onClick={(e) => {
          e.preventDefault()
          mainRef.current?.focus()
        }}
        className="absolute -top-16 left-3 z-50 bg-bg-2 px-4 py-3 text-label text-ink no-underline focus:top-3"
      >
        {copy.ui.skipToContent}
      </a>
      {topBar}
      <main
        ref={mainRef}
        id="content"
        tabIndex={-1}
        aria-label={mainLabel}
        className={`view-expose outline-none ${gutter ? 'px-gutter' : ''} ${BOTTOM_PAD[bottomSpace]}`}
      >
        {children}
      </main>
      {bottom}
      <ToastRegion />
    </div>
  )
}

/**
 * 하단 고정 행동 바 (4.3): 위 12px + 버튼 56px + 아래 16px + safe-area, 위 1px line
 * 안에 PrimaryButton 하나. PageFrame bottom에 넣고 bottomSpace="bar"
 */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-page border-t border-line bg-bg px-gutter pt-3 pb-(--safe-b)">
      <div className="pb-4">{children}</div>
    </div>
  )
}
