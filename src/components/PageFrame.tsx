import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { copy } from '../content/index.ts'
import { ToastRegion } from './Toast.tsx'

/*
 * 페이지 틀 (DESIGN.md 4.2, 4.3, 5.2, 7.4, 8장)
 * - 본문 최대 430px 가운데. 고정 바도 같은 폭
 * - 화면이 바뀌면 맨 위로. 화면 전환은 불투명도만(view-expose)
 *   경로 화면이 바뀌어 이 틀이 새로 그려질 때만 본문이 t-view로 드러나고, 나가는 화면은 즉시 사라진다 (목록 ↔ 상세 포함)
 *   상세 이전/다음은 같은 틀이 남아 페이드가 다시 돌지 않는다. 병 점등(fx-lamp)만 다시 재생된다 (DESIGN.md 7.4)
 * - 본문 건너뛰기 링크. 해시 라우터라 href="#content"로 이동하지 않고 본문에 포커스만 옮긴다
 * - 아래 고정 영역이 있으면 본문 아래 여백을 늘려 내용이 가리지 않게 한다
 */

/**
 * 아래 고정 영역의 종류. 본문 아래 여백과 토스트 위치(--toast-bottom)가 따라간다
 * none: 없음, tab: 하단 탭(본문 여백 tab-h + 32px), bar: 시작 버튼 바, pager: 상세 이전/다음 바(본문 여백 120px)
 */
export type BottomSpace = 'none' | 'tab' | 'bar' | 'pager'

const BOTTOM_PAD: Record<BottomSpace, string> = {
  none: 'pb-(--page-bottom)',
  tab: 'pb-track-bottom',
  bar: 'pb-body-bottom',
  pager: 'pb-body-bottom',
}

export interface PageFrameProps {
  /** 위에 붙는 바 (TastingTopBar, DetailTopBar). 본문 건너뛰기는 이 바를 건너뛴다 */
  topBar?: ReactNode
  /** 아래 고정 영역 (BottomTab, ActionBar, 이전/다음 바) */
  bottom?: ReactNode
  /** bottom의 종류. 본문 아래 여백과 토스트 위치를 정한다 */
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
    <div data-bottom={bottomSpace} className="relative mx-auto min-h-svh max-w-page">
      <a
        href="#content"
        onClick={(e) => {
          e.preventDefault()
          mainRef.current?.focus()
        }}
        className="absolute -top-16 left-3 z-50 bg-bg-2 px-4 py-3 text-label text-ink no-underline focus:top-(--skip-top)"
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
 * 안에 PrimaryButton 하나. PageFrame bottom에 넣고 bottomSpace="bar". 포커스 링은 안쪽(focus-inset)
 * 이전/다음 바를 만들 때도 같은 틀(fixed, max-w-page, focus-inset)에 bottomSpace="pager"
 */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-page border-t border-line bg-bg px-gutter pt-3 pb-(--safe-b) focus-inset">
      <div className="pb-4">{children}</div>
    </div>
  )
}
