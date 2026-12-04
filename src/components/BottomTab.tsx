import { Link } from 'react-router'
import { isAdminDevice, showsAdminTab } from '../api/index.ts'
import { copy, getEvent, getProducts, type ProductGroup } from '../content/index.ts'
import { hasCourse } from '../lib/course.ts'
import { getResultsTabState, type ResultsTabState } from '../lib/lock.ts'
import { eventPath } from '../lib/paths.ts'
import { useSession } from './session.ts'
import { showToast } from './toast.ts'

/*
 * 하단 탭 (DESIGN.md 5.10, 8장): 시음, 코스, 결과, 내 기록 4칸. 코스가 없는 회차는 코스 칸 없이 3칸. 아이콘 없이 글자만
 * - 현재 탭: ink + 위쪽 가운데 28x1 ink 선, aria-current="page"
 * - 결과 부제(5.10): 모두 잠김 "오일 3종 뒤", 오일만 "오일 열림", 발사믹만 "발사믹 열림", 모두 "열림". 이 기기 기록 기준(getResultsTabState)
 *   부제 색은 현재가 아닌 탭 dim, 현재 탭 muted (결과 화면에서 dim이면 잠긴 탭처럼 보인다)
 * - 결과 잠금: dim 글자 + caption dim 부제, aria-disabled. 포커스는 남기고 누르면 토스트로 이유를 알린다
 * - 상세 화면에는 두지 않는다. 높이 tab-h + safe-area
 * - 세 칸의 글자는 같은 기준선. 결과 부제는 글자 아래에 띄워(absolute) 글자를 밀어 올리지 않는다
 * - 화면 끝에 붙은 바라 포커스 링은 안쪽으로 (focus-inset)
 * - 키보드가 열린 동안 숨는다 (data-tabbar, components.css). 자동 스크롤도 이 바의 위끝을 기준으로 잰다
 */

export type TabKey = 'tasting' | 'course' | 'results' | 'records' | 'admin'

export interface BottomTabProps {
  eventId: string
  current: TabKey
  /** 이 기기 기준 묶음별 결과 열림 (getUnlockedGroups). 둘 다 닫혀 있으면 탭이 잠긴다 */
  resultsUnlocked: Readonly<Record<ProductGroup, boolean>>
}

const NOTE: Record<ResultsTabState, string> = {
  locked: copy.ui.tabs.resultsLocked,
  oil: copy.ui.tabs.resultsPartial,
  balsamic: copy.ui.tabs.resultsPartialBalsamic,
  open: copy.ui.tabs.resultsOpen,
}

const CELL =
  'relative flex flex-col items-center justify-center text-body-sm fx-state before:absolute before:-top-px before:left-1/2 before:h-px before:w-tab-line before:-translate-x-1/2 before:bg-ink before:opacity-0'

export function BottomTab({ eventId, current, resultsUnlocked }: BottomTabProps) {
  const t = copy.ui.tabs
  const state = getResultsTabState(resultsUnlocked)
  const resultsLocked = state === 'locked'
  const note = NOTE[state]
  const event = getEvent(eventId)
  const products = getProducts(eventId)
  const withCourse = event && products ? hasCourse(event, products) : false
  // 관리자 번호로 입장한 기기에만 5번째 칸 "운영" (decisions.md 2026-12-03 선택 5). 권한은 서버가 토큰 + PIN으로 확인한다
  const admin = showsAdminTab(useSession(eventId), isAdminDevice())
  const cols = (withCourse ? 4 : 3) + (admin ? 1 : 0)

  const cell = (key: TabKey, label: string, sub?: string) => {
    const isCurrent = key === current
    // 부제가 있으면 읽기 이름은 sr-only 한 덩어리("결과, 오일 3종 뒤"). absolute 부제를 그대로 읽으면 구분 없이 붙는다
    const content = sub ? (
      <>
        <span aria-hidden="true" className="relative">
          {label}
          <span
            className={`absolute top-full left-1/2 -translate-x-1/2 text-caption whitespace-nowrap ${
              isCurrent ? 'text-muted' : 'text-dim'
            }`}
          >
            {sub}
          </span>
        </span>
        <span className="sr-only">{`${label}, ${sub}`}</span>
      </>
    ) : (
      label
    )
    // 결과 화면 자신에서는 잠겨 있어도 현재 탭으로 그린다 (잠금 이유는 화면 안 부제가 맡는다)
    if (key === 'results' && resultsLocked && !isCurrent) {
      return (
        <button
          type="button"
          aria-disabled="true"
          onClick={() => showToast(t.resultsLockedToast)}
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
      <div className={`grid h-tab-h ${cols === 5 ? 'grid-cols-5' : cols === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
        {cell('tasting', t.tasting)}
        {withCourse ? cell('course', t.course) : null}
        {cell('results', t.results, note)}
        {cell('records', t.records)}
        {admin ? cell('admin', copy.admin.tab) : null}
      </div>
    </nav>
  )
}
