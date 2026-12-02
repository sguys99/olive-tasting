import { Link } from 'react-router'
import { copy } from '../content/index.ts'
import { eventPath } from '../lib/paths.ts'
import { showToast } from './toast.ts'

/*
 * 하단 탭 (DESIGN.md 5.10, 8장): 시음, 결과, 내 기록 3칸. 아이콘 없이 글자만
 * - 현재 탭: ink + 위쪽 가운데 28x1 ink 선, aria-current="page"
 * - 결과 잠금: dim 글자 + caption dim 부제, aria-disabled. 포커스는 남기고 누르면 토스트로 이유를 알린다
 * - 상세 화면에는 두지 않는다. 높이 tab-h + safe-area
 * - 세 칸의 글자는 같은 기준선. 결과 부제는 글자 아래에 띄워(absolute) 글자를 밀어 올리지 않는다
 * - 화면 끝에 붙은 바라 포커스 링은 안쪽으로 (focus-inset)
 * - 키보드가 열린 동안 숨는다 (data-tabbar, components.css). 자동 스크롤도 이 바의 위끝을 기준으로 잰다
 */

export type TabKey = 'tasting' | 'results' | 'records'

export interface BottomTabProps {
  eventId: string
  current: TabKey
  /** 결과가 잠겨 있으면 true */
  resultsLocked: boolean
  /** 결과 부제를 바꿀 때 (기본: 잠김 "오일 3종 뒤", 열림 "열림"). TODO(확정 필요): 오일만 열린 상태의 부제 */
  resultsNote?: string
  /** 잠긴 결과 탭을 눌렀을 때 토스트 (기본: copy.ui.tabs.resultsLockedToast) */
  lockedMessage?: string
}

const CELL =
  'relative flex flex-col items-center justify-center text-body-sm fx-state before:absolute before:-top-px before:left-1/2 before:h-px before:w-tab-line before:-translate-x-1/2 before:bg-ink before:opacity-0'

export function BottomTab({ eventId, current, resultsLocked, resultsNote, lockedMessage }: BottomTabProps) {
  const t = copy.ui.tabs
  const note = resultsNote ?? (resultsLocked ? t.resultsLocked : t.resultsOpen)

  const cell = (key: TabKey, label: string, sub?: string) => {
    const isCurrent = key === current
    const content = (
      <>
        <span className="relative">
          {label}
          {sub ? (
            <span className="absolute top-full left-1/2 -translate-x-1/2 text-caption whitespace-nowrap text-dim">
              {sub}
            </span>
          ) : null}
        </span>
      </>
    )
    if (key === 'results' && resultsLocked) {
      return (
        <button
          type="button"
          aria-disabled="true"
          onClick={() => showToast(lockedMessage ?? t.resultsLockedToast)}
          className={`${CELL} text-dim`}
        >
          {content}
        </button>
      )
    }
    return (
      <Link
        to={eventPath(eventId, key)}
        aria-current={isCurrent ? 'page' : undefined}
        className={`${CELL} no-underline ${isCurrent ? 'text-ink before:opacity-100' : 'text-muted hover:text-ink'}`}
      >
        {content}
      </Link>
    )
  }

  return (
    <nav
      aria-label={t.label}
      data-tabbar
      className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-page border-t border-line bg-bg pb-(--safe-b) focus-inset"
    >
      <div className="grid h-tab-h grid-cols-3">
        {cell('tasting', t.tasting)}
        {cell('results', t.results, note)}
        {cell('records', t.records)}
      </div>
    </nav>
  )
}
