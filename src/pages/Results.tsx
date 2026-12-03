import { Navigate, useParams } from 'react-router'
import type { Session } from '../api/index.ts'
import { BottomTab } from '../components/BottomTab.tsx'
import { RecordLink } from '../components/Buttons.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { PlacesEntry } from '../components/PlacesEntry.tsx'
import { ResultsView } from '../components/ResultsView.tsx'
import { useEntryNotice, useRegistrationNotice, useSession } from '../components/session.ts'
import { EmptyState } from '../components/States.tsx'
import { useResults } from '../components/useResults.ts'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import { copy, getEvent, getProducts, type Product, type TastingEvent } from '../content/index.ts'
import { getUnlockedGroups, isSessionWriteLocked } from '../lib/lock.ts'
import { eventPath } from '../lib/paths.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 오늘의 결과 (basic-plan 4.4, DESIGN.md 5.10, 5.14, 5.15, 7.4)
 * - 데이터와 상태: useResults (화면이 보일 때만 20초 갱신, 서버 반영 대기면 잠시 뒤 다시)
 * - 그리기: ResultsView (선택 3 A안 "한 장 목록"). 상단 바 없이 제목 줄 오른쪽에 모드 버튼
 * - 잠긴 묶음도 화면은 연다. 하단 탭의 잠금과 부제는 다른 화면과 같은 기기 기준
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
  useDocumentTitle(copy.results.title)
  const { view, onRevealed } = useResults(eventId, event, session)
  const unlocked = getUnlockedGroups(event, session.records)
  const failed = session.registration === 'failed'

  return (
    <PageFrame bottomSpace="tab" bottom={<BottomTab eventId={eventId} current="results" resultsUnlocked={unlocked} />}>
      <ResultsView
        eventId={eventId}
        products={products}
        view={view}
        onRevealed={onRevealed}
        writeLocked={isSessionWriteLocked(event, session)}
        notice={
          failed ? (
            <EmptyState
              className="mt-6"
              message={session.joinError === 'write_locked' ? copy.entry.closed : copy.ui.session.expired}
              action={<RecordLink to={eventPath(eventId)}>{copy.ui.session.reenter}</RecordLink>}
            />
          ) : null
        }
      />
      <PlacesEntry eventId={eventId} from="results" />
    </PageFrame>
  )
}
