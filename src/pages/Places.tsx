import { useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { BrandLogo } from '../components/BrandLogo.tsx'
import { ExternalTextLink } from '../components/Buttons.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { PlacesMap } from '../components/PlacesMap.tsx'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import { useTodayPlaceId } from '../components/usePlaces.ts'
import { copy, fillCopy, getEvent, places, type Place } from '../content/index.ts'
import { isMotionReduced, scrollBehavior } from '../lib/motion.ts'
import { getPlacesOrigin, groupPlaces, latestRound, type PlacesOrigin } from '../lib/places.ts'
import { eventPath } from '../lib/paths.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 함께하는 레스토랑 (DESIGN.md 5.18, plan.md 7-a, 선택 6 A "서울 지도와 목록")
 * - 위에 붙는 도심 지도 + 목록 두 묶음(지금까지의 시음회, 다른 레스토랑). 지도 이름표와 목록 행이 서로 강조를 주고받는다
 * - 결과, 내 기록 아래 진입 블록에서 오면 왼쪽 위 X("결과로", "내 기록으로")로 뒤로 가기. 하단 탭은 두지 않는다(상세와 같은 하위 페이지)
 * - 주소로 바로 들어오면(취향 카드 공유 링크) 로고와 끝줄 "VANAPLACE 둘러보기". 입장하지 않아도 열린다
 * - 등장 연출은 페이지를 처음 열 때 한 번 (이 화면 안에서 다시 열면 정지 그림)
 */

const played = new Set<string>()

export function Places() {
  const { eventId = '' } = useParams()
  const event = getEvent(eventId)
  if (!event) return <EventNotFound />
  return <PlacesScreen eventId={eventId} />
}

function PlacesScreen({ eventId }: { eventId: string }) {
  const t = copy.places
  useDocumentTitle(t.title)
  const location = useLocation()
  const navigate = useNavigate()
  const from = getPlacesOrigin(location.state)
  const todayId = useTodayPlaceId()
  const [selected, setSelected] = useState<string | null>(null)
  const [play] = useState(() => {
    if (played.has(eventId) || isMotionReduced()) return false
    played.add(eventId)
    return true
  })
  const { withRounds, others } = groupPlaces(places)
  const today = todayId ? getEvent(places.find((p) => p.id === todayId)?.rounds.find((r) => r.eventId)?.eventId ?? '') : undefined

  const select = (id: string, fromMap: boolean) => {
    const next = selected === id ? null : id
    setSelected(next)
    if (next && fromMap) document.getElementById(`place-${next}`)?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() })
  }

  return (
    <PageFrame bottomSpace="none" topBar={<PlacesTopBar eventId={eventId} from={from} onClose={() => void navigate(-1)} />}>
      <header className="pt-4">
        <h1 className="text-display text-ink">{t.title}</h1>
        {today ? (
          <p className="mt-3 flex items-baseline gap-3 font-en text-meta-en text-brown wdth-en">
            <time dateTime={today.startsAt} className="font-medium text-ink">
              {today.dateLabel}
            </time>
            <span aria-hidden="true" className="h-px w-(--when-rule-w) self-center bg-line-2" />
            {today.venue.name}
          </p>
        ) : null}
      </header>

      <PlacesMap places={places} todayId={todayId} selected={selected} onSelect={(id) => select(id, true)} play={play} />

      <PlaceGroup title={t.withRounds} filled list={withRounds} todayId={todayId} selected={selected} onSelect={(id) => select(id, false)} />
      <PlaceGroup title={t.others} filled={false} list={others} todayId={todayId} selected={selected} onSelect={(id) => select(id, false)} />

      <p className="mt-4 text-caption text-dim">{t.source}</p>
      {from ? null : (
        <p className="mt-12">
          <ExternalTextLink href={t.outroUrl}>{t.outro}</ExternalTextLink>
        </p>
      )}
    </PageFrame>
  )
}

interface PlaceGroupProps {
  title: string
  filled: boolean
  list: Place[]
  todayId: string | null
  selected: string | null
  onSelect: (id: string) => void
}

function PlaceGroup({ title, filled, list, todayId, selected, onSelect }: PlaceGroupProps) {
  const t = copy.places
  if (list.length === 0) return null
  const ListTag = filled ? 'ol' : 'ul'
  return (
    <section className="mt-10">
      <h2 className="flex items-center gap-2 text-label font-medium text-muted">
        <span aria-hidden="true" className={`places-key ${filled ? 'has-round' : ''}`} />
        {title}
      </h2>
      <ListTag className="mt-3 list-none p-0">
        {list.map((p) => {
          const round = latestRound(p)
          const on = selected === p.id
          return (
            <li key={p.id} id={`place-${p.id}`} className={`places-row ${on ? 'is-on' : ''}`}>
              <button type="button" aria-pressed={on} className="places-pick" onClick={() => onSelect(p.id)}>
                <span className={`block text-lead text-ink ${/^[A-Za-z]/.test(p.name) ? 'font-en' : ''}`}>{p.name}</span>
                <span className="mt-1 flex flex-wrap gap-x-3 text-body-sm text-muted">
                  <span>{p.gu}</span>
                  {round ? (
                    <span className="text-brown">{todayId === p.id ? `${t.today}, ${round.label}` : round.label}</span>
                  ) : null}
                </span>
                <span className="sr-only">{t.pickSr}</span>
              </button>
              <ExternalTextLink href={p.naverUrl} srSuffix={fillCopy(t.naverSr, { name: p.name })}>
                {t.naver}
              </ExternalTextLink>
            </li>
          )
        })}
      </ListTag>
    </section>
  )
}

/** 상단 줄: 결과, 내 기록에서 왔으면 X + "결과로"(뒤로 가기), 주소로 바로 왔으면 로고(회차 첫 화면으로). 오른쪽 모드 버튼 */
function PlacesTopBar({ eventId, from, onClose }: { eventId: string; from: PlacesOrigin | null; onClose: () => void }) {
  const t = copy.places
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onClose()
  }
  return (
    <header className="flex items-center justify-between gap-4 px-gutter pt-(--chrome-top)">
      {from ? (
        <Link
          to={eventPath(eventId, from)}
          onClick={onClick}
          className="-ml-1 inline-flex min-h-touch min-w-touch items-center gap-3 px-1 text-body-sm text-text no-underline fx-state hover:text-ink"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="icon-line size-icon-x flex-none" style={{ strokeWidth: 'var(--icon-x-stroke)' }}>
            <path d="M2 2l12 12M14 2L2 14" />
          </svg>
          {from === 'records' ? t.closeRecords : t.closeResults}
        </Link>
      ) : (
        <Link to={eventPath(eventId)} className="inline-flex min-h-touch items-center">
          <BrandLogo className="w-(--logo-w)" />
        </Link>
      )}
      <ThemeToggle />
    </header>
  )
}

