import { Navigate, useParams } from 'react-router'
import { BottomTab, type TabKey } from '../components/BottomTab.tsx'
import { BrandLogo } from '../components/BrandLogo.tsx'
import { RecordLink } from '../components/Buttons.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { SaveStatus } from '../components/SaveStatus.tsx'
import { useEntryNotice, useRegistrationNotice, useSession } from '../components/session.ts'
import { EmptyState } from '../components/States.tsx'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { copy, fillCopy, getEvent } from '../content/index.ts'
import { getUnlockedGroups } from '../lib/lock.ts'
import { eventPath } from '../lib/paths.ts'
import { getProgress } from '../lib/record.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 시음 순서, 결과, 내 기록의 임시 자리 (4단계)
 * TODO: 시음 순서는 선택 2 뒤(4단계), 결과는 선택 3 뒤(6단계), 내 기록은 5단계에서 실제 화면으로 바꾼다
 * 입장 흐름을 끝까지 확인할 수 있게 세션 확인, 등록 상태 알림, 기록 수, 하단 탭만 연결해 둔다
 */

const TITLES: Record<TabKey, string> = {
  tasting: copy.tasting.listLabel,
  results: copy.results.title,
  records: copy.records.title,
}

export function ViewPending({ view }: { view: TabKey }) {
  const { eventId = '' } = useParams()
  const session = useSession(eventId)
  useRegistrationNotice(session)
  useEntryNotice()
  const event = getEvent(eventId)
  if (!event) return <EventNotFound />
  // 입장 전이면 메인(입장)으로
  if (!session) return <Navigate to={eventPath(eventId)} replace />

  const progress = getProgress(event, session.records)
  const unlocked = getUnlockedGroups(event, session.records)
  const failed = session.registration === 'failed'

  return (
    <PageFrame
      bottomSpace="tab"
      bottom={
        <BottomTab
          eventId={eventId}
          current={view}
          resultsLocked={!unlocked.oil && !unlocked.balsamic}
        />
      }
      topBar={
        <header className="flex items-center justify-between gap-4 px-gutter pt-(--chrome-top)">
          <BrandLogo className="w-(--logo-w)" />
          <div className="flex items-center gap-4">
            <SaveStatus />
            <ThemeToggle />
          </div>
        </header>
      }
    >
      <h1 className="pt-16 text-title text-ink">{TITLES[view]}</h1>
      <p className="mt-3 max-w-lede text-body text-muted">{copy.ui.viewPending}</p>
      <p className="mt-6 border-t border-line pt-5 text-body-sm text-text">
        {fillCopy(copy.records.summary, { total: String(progress.total), done: String(progress.done) })}
      </p>
      {failed ? (
        <EmptyState
          className="mt-4"
          message={session.joinError === 'write_locked' ? copy.entry.closed : copy.ui.session.expired}
          action={<RecordLink to={eventPath(eventId)}>{copy.ui.session.reenter}</RecordLink>}
        />
      ) : null}
    </PageFrame>
  )
}
