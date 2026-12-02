import { Navigate, useParams } from 'react-router'
import { BottomTab, type TabKey } from '../components/BottomTab.tsx'
import { BrandLogo } from '../components/BrandLogo.tsx'
import { RecordLink } from '../components/Buttons.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { SaveStatus } from '../components/SaveStatus.tsx'
import { useEntryNotice, useRegistrationNotice, useSession } from '../components/session.ts'
import { EmptyState } from '../components/States.tsx'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { DetailTopBar } from '../components/TopBars.tsx'
import { copy, fillCopy, getEvent, getProducts, tasting } from '../content/index.ts'
import { getUnlockedGroups } from '../lib/lock.ts'
import { eventPath, tastingPath } from '../lib/paths.ts'
import { getProgress } from '../lib/record.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 결과, 내 기록, 제품 상세의 임시 자리 (4단계)
 * TODO: 결과는 선택 3 뒤(6단계), 내 기록과 제품 상세는 5단계에서 실제 화면으로 바꾼다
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

/**
 * 제품 상세 임시 자리 (#/e/:eventId/tasting/:productId). 시음 순서의 "제품 보기"가 여기로 온다
 * 상세 상단 바(닫기 → 같은 병의 시음 순서)만 실제 모양으로 두고, 본문은 제품명과 준비 중 안내
 * TODO: 5단계 제품 상세 구현 때 이 컴포넌트를 바꾼다
 */
export function ProductPending() {
  const { eventId = '', productId = '' } = useParams()
  const session = useSession(eventId)
  const products = getProducts(eventId)
  const index = products?.findIndex((p) => p.id === productId) ?? -1
  const product = products?.[index]
  if (!products || !product) return <EventNotFound />
  if (!session) return <Navigate to={eventPath(eventId)} replace />

  return (
    <PageFrame
      topBar={
        <DetailTopBar
          closeTo={tastingPath(eventId, product.id)}
          groupLabel={tasting.groupLabelsEn[product.group]}
          index={index + 1}
          total={products.length}
        />
      }
    >
      <h1 className="pt-16 text-display text-ink">
        <span className="sr-only">{product.symbol} </span>
        {product.nameKo}
      </h1>
      <p className="mt-3 max-w-lede text-body text-muted">{copy.ui.viewPending}</p>
    </PageFrame>
  )
}
