import { Link, Navigate, useParams } from 'react-router'
import type { Session } from '../api/index.ts'
import { Arrow } from '../components/Arrow.tsx'
import { BottomTab } from '../components/BottomTab.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { useRegistrationNotice, useSession } from '../components/session.ts'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { PageTopBar } from '../components/TopBars.tsx'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import { assetUrl, copy, fillCopy, getEvent, getProducts, type TastingEvent } from '../content/index.ts'
import { getCourseEntries, type CourseEntry } from '../lib/course.ts'
import { DETAIL_FROM_COURSE } from '../lib/detail.ts'
import { getUnlockedGroups } from '../lib/lock.ts'
import { eventPath, productPath } from '../lib/paths.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 오늘 코스 (DESIGN.md 5.17, decisions.md 2026-12-03, 시안 design/mockups/course/a.html 수정본)
 * - 화면 제목, 리드 없이 대표 사진(마르게리타 피자) → 코스 목록. 화면 이름은 sr-only h1
 * - 입장 전후 같은 화면. 입장 후에는 하단 탭(코스 칸)과 탭 화면 상단 줄, 병 줄은 상세로(출처 course, 닫기 "코스로")
 *   입장 전(메인의 "오늘 코스 보기")에는 탭 없이 왼쪽 위 "입장 화면으로". 상세는 세션이 있어야 열려 병 줄은 입장 화면으로 간다
 * - 코스가 없는 회차면 회차 첫 화면으로 (메인이 입장 여부에 따라 다시 보낸다)
 */

export function Course() {
  const { eventId = '' } = useParams()
  const session = useSession(eventId)
  useRegistrationNotice(session)
  const event = getEvent(eventId)
  const products = getProducts(eventId)
  if (!event || !products) return <EventNotFound />
  const entries = getCourseEntries(event, products)
  if (entries.length === 0) return <Navigate to={eventPath(eventId)} replace />
  return <CourseScreen eventId={eventId} event={event} entries={entries} session={session} />
}

interface CourseScreenProps {
  eventId: string
  event: TastingEvent
  entries: CourseEntry[]
  session: Session | null
}

function CourseScreen({ eventId, event, entries, session }: CourseScreenProps) {
  useDocumentTitle(copy.course.title)
  const t = copy.course
  const image = event.course?.image

  return (
    <PageFrame
      bottomSpace={session ? 'tab' : 'none'}
      bottom={
        session ? (
          <BottomTab eventId={eventId} current="course" resultsUnlocked={getUnlockedGroups(event, session.records)} />
        ) : undefined
      }
      topBar={<div className="course-top">{session ? <PageTopBar session={session} /> : <GuestTopBar eventId={eventId} />}</div>}
    >
      <h1 className="sr-only">{t.title}</h1>
      {image ? (
        <figure className="course-hero m-0">
          <img src={assetUrl(image.src)} width={image.width} height={image.height} alt={image.alt} fetchPriority="high" />
        </figure>
      ) : null}

      <ol className={`m-0 list-none p-0 ${image ? 'mt-6' : 'mt-12'}`} aria-label={t.title}>
        {entries.map((entry) => (
          <li key={entry.product.id} className="course-item [&+&]:mt-8">
            <span aria-hidden="true" className="course-no font-en text-numeral text-muted wdth-num tabular-nums">
              {entry.no}
            </span>
            <div>
              <h2 className="text-title text-ink">{entry.dish}</h2>
              <BottleLine eventId={eventId} entry={entry} guest={!session} />
              {entry.note ? <p className="mt-1 max-w-lede text-body-sm text-muted">{entry.note}</p> : null}
            </div>
          </li>
        ))}
      </ol>
    </PageFrame>
  )
}

/** 병 줄: 기호 + 제품명 ······ → (메뉴판 점선 리더). 줄 전체가 링크, 44px */
function BottleLine({ eventId, entry, guest }: { eventId: string; entry: CourseEntry; guest: boolean }) {
  const { product } = entry
  const sr = fillCopy(guest ? copy.course.guestProductSr : copy.course.productSr, {
    symbol: product.symbol,
    name: product.nameKo,
  })
  return (
    <Link
      to={guest ? eventPath(eventId) : productPath(eventId, product.id)}
      state={guest ? undefined : DETAIL_FROM_COURSE}
      className="course-bottle group mt-1 flex min-h-touch items-center gap-2 text-body-sm text-text no-underline"
    >
      <span aria-hidden="true" className="contents">
        <span
          className={`min-w-6 flex-none font-mark text-ink ${isCircledSymbol(product.symbol) ? 'text-mark-sm-circled' : 'text-mark-sm'}`}
        >
          {product.symbol}
        </span>
        <span className="flex-none">{product.nameKo}</span>
        <span className="course-leader fx-state" />
        <Arrow kind="next" className="course-arrow text-muted fx-state" />
      </span>
      <span className="sr-only">{sr}</span>
    </Link>
  )
}

/** 입장 전 상단 줄: 왼쪽 "입장 화면으로"(상세 닫기와 같은 X), 오른쪽 모드 버튼. 탭 화면 상단 줄과 같은 높이 */
function GuestTopBar({ eventId }: { eventId: string }) {
  return (
    <header className="flex items-center justify-between gap-4 px-gutter pt-(--chrome-top)">
      <Link
        to={eventPath(eventId)}
        className="-ml-1 inline-flex min-h-touch min-w-touch items-center gap-3 px-1 text-body-sm text-text no-underline fx-state hover:text-ink"
      >
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="icon-line size-icon-x flex-none"
          style={{ strokeWidth: 'var(--icon-x-stroke)' }}
        >
          <path d="M2 2l12 12M14 2L2 14" />
        </svg>
        {copy.course.close}
      </Link>
      <ThemeToggle />
    </header>
  )
}
