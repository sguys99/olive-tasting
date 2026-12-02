import { Navigate, useParams } from 'react-router'
import type { Session } from '../api/index.ts'
import { BottomTab } from '../components/BottomTab.tsx'
import { RecordLink } from '../components/Buttons.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { ResultsView } from '../components/ResultsView.tsx'
import { useEntryNotice, useRegistrationNotice, useSession } from '../components/session.ts'
import { EmptyState } from '../components/States.tsx'
import { PageTopBar } from '../components/TopBars.tsx'
import { useResults } from '../components/useResults.ts'
import { copy, getEvent, getProducts, type Product, type TastingEvent } from '../content/index.ts'
import { eventPath } from '../lib/paths.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 오늘의 결과 (basic-plan 4.4, DESIGN.md 5.10, 5.14, 7.4)
 * - 데이터와 상태: useResults (화면이 보일 때만 20초 갱신, 서버 반영 대기면 잠시 뒤 다시)
 * - 그리기: ResultsView (선택 3 뒤 시각화만 바꾼다)
 * - 잠긴 묶음도 화면은 연다. 하단 탭의 잠금(오일 3종 전)은 다른 화면과 같은 기기 기준
 */

export function Results() {
  const { eventId = '' } = useParams()
  const session = useSession(eventId)
  useRegistrationNotice(session)
  useEntryNotice()
  const event = getEvent(eventId)
  const products = getProducts(eventId)
  if (!event || !products) return <EventNotFound />
  // 입장 전이면 메인(입장)으로
  if (!session) return <Navigate to={eventPath(eventId)} replace />
  return <ResultsScreen eventId={eventId} event={event} products={products} session={session} />
}

interface ResultsScreenProps {
  eventId: string
  event: TastingEvent
  products: Product[]
  session: Session
}

function ResultsScreen({ eventId, event, products, session }: ResultsScreenProps) {
  const view = useResults(eventId, event, session)
  const oil = view.groups.find((g) => g.group === 'oil')
  const balsamic = view.groups.find((g) => g.group === 'balsamic')
  const failed = session.registration === 'failed'

  return (
    <PageFrame
      bottomSpace="tab"
      bottom={
        <BottomTab
          eventId={eventId}
          current="results"
          resultsLocked={!oil?.deviceUnlocked && !balsamic?.deviceUnlocked}
        />
      }
      topBar={<PageTopBar />}
    >
      <header className="pt-12">
        <p className="mb-4 flex items-baseline gap-4 font-en text-meta-en text-brown wdth-en">
          <time dateTime={event.startsAt} className="font-medium text-ink">
            {event.dateLabel}
          </time>
          <span aria-hidden="true" className="h-px w-(--when-rule-w) self-center bg-line-2" />
          {event.venue.name}
        </p>
        <h1 className="text-display font-normal text-ink">{copy.results.title}</h1>
      </header>

      {failed ? (
        <EmptyState
          className="mt-6"
          message={session.joinError === 'write_locked' ? copy.entry.closed : copy.ui.session.expired}
          action={<RecordLink to={eventPath(eventId)}>{copy.ui.session.reenter}</RecordLink>}
        />
      ) : null}

      <ResultsView eventId={eventId} products={products} view={view} />
    </PageFrame>
  )
}
