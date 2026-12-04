import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import {
  adminOverview,
  adminSetHidden,
  isAdminDevice,
  showsAdminTab,
  warmUpServer,
  type ApiFailure,
  type Session,
} from '../api/index.ts'
import { Arrow } from '../components/Arrow.tsx'
import { BottomTab } from '../components/BottomTab.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { useSession } from '../components/session.ts'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { showToast } from '../components/toast.ts'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import { copy, fillCopy, getEvent, getProducts, RATING_OPTIONS, type Product } from '../content/index.ts'
import {
  ADMIN_POLL_MS,
  isLive,
  kstMonthDay,
  kstTime,
  minutesSince,
  personStatus,
  productStats,
  summarize,
  withMemoHidden,
  type AdminFilter,
  type AdminOverviewData,
  type AdminParticipant,
} from '../lib/admin.ts'
import { getUnlockedGroups } from '../lib/lock.ts'
import { eventPath } from '../lib/paths.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 운영 (관리자 페이지, plan.md 7-a, 선택 5 A "운영 일지", decisions.md 2026-12-03)
 * - 관리자 번호로 입장한 기기의 하단 탭 5번째 칸 "운영". 권한은 서버가 토큰 + PIN으로 매번 확인한다
 * - PIN은 sessionStorage(브라우저를 닫을 때까지). 서버가 PIN을 거부하면 지우고 다시 묻는다
 * - 명단은 입장 순서로 고정(30초 갱신에도 줄이 움직이지 않음). 멈춘 사람과 미입장은 머리 아래 예외 줄에 이름으로
 * - 데이터(이름, 번호 뒤 4자리)는 메모리에만. localStorage, 콘솔에 남기지 않는다
 */

const PIN_KEY = 'vp-admin-pin'
const RATING_LABEL = Object.fromEntries(RATING_OPTIONS.map((o) => [o.value, o.label])) as Record<number, string>

function readPin(): string | null {
  try {
    return sessionStorage.getItem(PIN_KEY)
  } catch {
    return null
  }
}

function writePin(pin: string | null): void {
  try {
    if (pin) sessionStorage.setItem(PIN_KEY, pin)
    else sessionStorage.removeItem(PIN_KEY)
  } catch {
    // 저장이 막힌 브라우저는 화면을 다시 열 때마다 묻는다
  }
}

export function Admin() {
  const { eventId = '' } = useParams()
  const session = useSession(eventId)
  if (!getEvent(eventId)) return <EventNotFound />
  if (!session) return <Navigate to={eventPath(eventId)} replace />
  if (!showsAdminTab(session, isAdminDevice())) return <Navigate to={eventPath(eventId, 'tasting')} replace />
  return <AdminScreen eventId={eventId} session={session} />
}

/** 회차별 마지막 조회 (이번 페이지 로드 안). 탭을 오가도 응답을 기다리지 않고 먼저 그린다 (decisions.md 2026-12-03 응답 지연) */
const lastOverview = new Map<string, AdminOverviewData>()

type PinError = { kind: 'wrong'; remaining: number } | { kind: 'locked'; minutes: number } | { kind: 'forbidden' } | { kind: 'network' }

function AdminScreen({ eventId, session }: { eventId: string; session: Session }) {
  const t = copy.admin
  useDocumentTitle(t.title)
  const event = getEvent(eventId)!
  const [pin, setPin] = useState<string | null>(readPin)
  const [pinError, setPinError] = useState<PinError | null>(null)
  const [target, setTarget] = useState(eventId)
  const [data, setData] = useState<AdminOverviewData | null>(() => (pin ? (lastOverview.get(eventId) ?? null) : null))
  const [failed, setFailed] = useState(false)
  const [checking, setChecking] = useState(false)

  const [refreshKey, setRefreshKey] = useState(0)
  // 새로 고침을 눌러 응답을 기다리는 중 (자동 갱신은 표시를 바꾸지 않는다)
  const [refreshing, setRefreshing] = useState(false)
  // PIN 확인 응답을 방금 받았으면 폴링 시작 때 같은 조회를 다시 보내지 않는다
  const justLoaded = useRef(false)
  // 관리자로 확인된 기기는 입장 응답 전에도 이 화면이 열린다. 서버 조회는 토큰이 등록된 뒤에
  const registered = session.registration === 'registered'

  // PIN 화면이 열리면 PIN을 입력하는 동안 서버를 미리 깨운다
  useEffect(() => {
    if (!readPin()) warmUpServer()
  }, [])

  // 보일 때만 30초마다, 화면이 다시 보이면 바로 한 번. 새로 고침은 refreshKey를 올려 다시 시작한다
  useEffect(() => {
    if (!pin || !registered) return
    let stopped = false
    const load = async () => {
      const out = await adminOverview(eventId, target, pin)
      if (stopped) return
      setRefreshing(false)
      if (out.ok) {
        setFailed(false)
        setData(out.data)
        lastOverview.set(target, out.data)
        return
      }
      const pinFail = pinErrorOf(out.error, out.info)
      if (pinFail) {
        lastOverview.clear()
        writePin(null)
        setPin(null)
        setData(null)
        setPinError(pinFail)
        return
      }
      setFailed(true)
    }
    const tick = () => {
      if (document.visibilityState === 'visible') void load()
    }
    if (justLoaded.current) justLoaded.current = false
    else tick()
    const timer = window.setInterval(tick, ADMIN_POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [eventId, target, pin, refreshKey, registered])

  const submitPin = async (value: string) => {
    setChecking(true)
    const out = await adminOverview(eventId, target, value)
    setChecking(false)
    if (out.ok) {
      writePin(value)
      justLoaded.current = true
      setPin(value)
      setPinError(null)
      setData(out.data)
      return
    }
    setPinError(pinErrorOf(out.error, out.info) ?? { kind: 'network' })
  }

  const toggleHidden = async (person: AdminParticipant, productId: string, hidden: boolean) => {
    if (!data || !pin) return
    const before = data
    setData(withMemoHidden(data, person.ref, productId, hidden))
    const out = await adminSetHidden(eventId, target, pin, { ref: person.ref, productId, hidden })
    if (out.ok) {
      showToast(hidden ? t.hiddenToast : t.shownToast)
      return
    }
    setData(before)
    showToast(t.hideFailed)
  }

  const tab = <BottomTab eventId={eventId} current="admin" resultsUnlocked={getUnlockedGroups(event, session.records)} />
  const top = (
    <header className="flex items-center justify-between gap-4 px-gutter pt-(--chrome-top)">
      <p className="flex min-h-touch items-center font-en text-meta-en text-brown wdth-en">
        {kstMonthDay((data?.event ?? event).startsAt)} {(data?.event.venue ?? event.venue.name)}
      </p>
      <ThemeToggle />
    </header>
  )

  if (!pin) {
    return (
      <PageFrame bottomSpace="tab" bottom={tab} topBar={top}>
        {/* 입장 응답 전에는 입력만 받고 확인 버튼은 "확인하는 중"으로 둔다 (등록된 토큰이 있어야 서버가 확인) */}
        <PinForm error={pinError} checking={checking || !registered} onSubmit={submitPin} />
      </PageFrame>
    )
  }

  return (
    <PageFrame bottomSpace="tab" bottom={tab} topBar={top}>
      {data ? (
        <AdminBody
          eventId={eventId}
          data={data}
          failed={failed}
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true)
            setRefreshKey((k) => k + 1)
          }}
          onToggle={toggleHidden}
          onTarget={(id) => {
            setTarget(id)
            setData(null)
          }}
        />
      ) : (
        <>
          <h1 className="sr-only">{t.title}</h1>
          <p role="status" className="mt-4 inline-flex min-h-touch items-center gap-2 text-caption text-muted">
            <span aria-hidden="true" className="size-dot-sm rounded-full bg-current fx-breathe" />
            {failed ? t.failed : t.loading}
          </p>
        </>
      )}
    </PageFrame>
  )
}

function pinErrorOf(error: ApiFailure, info?: { remaining?: number; retryAfterSec?: number }): PinError | null {
  if (error === 'pin_wrong') return { kind: 'wrong', remaining: info?.remaining ?? 0 }
  if (error === 'pin_locked') return { kind: 'locked', minutes: Math.max(1, Math.ceil((info?.retryAfterSec ?? 600) / 60)) }
  if (error === 'forbidden' || error === 'invalid_token') return { kind: 'forbidden' }
  return null
}

/** PIN: 밑줄 입력 하나 + 바로 아래 확인 버튼 (키패드가 열려도 입력 옆, decisions.md 2026-12-03) */
function PinForm({ error, checking, onSubmit }: { error: PinError | null; checking: boolean; onSubmit: (pin: string) => void }) {
  const t = copy.admin.pin
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const locked = error?.kind === 'locked'
  // 틀리면 다시 입력칸으로 (보낼 때 비워 두어 다음 네 자리를 바로 누르게)
  useEffect(() => {
    if (error) inputRef.current?.focus()
  }, [error])
  const message =
    error?.kind === 'wrong'
      ? fillCopy(t.wrong, { remaining: String(error.remaining) })
      : error?.kind === 'locked'
        ? fillCopy(t.locked, { minutes: String(error.minutes) })
        : error?.kind === 'forbidden'
          ? t.forbidden
          : error?.kind === 'network'
            ? t.network
            : ''
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (checking || locked || !/^\d{4,8}$/.test(value)) return
    onSubmit(value)
    setValue('')
  }
  return (
    <form className="pt-8" onSubmit={submit} noValidate>
      <h1 className="text-display text-ink">{t.title}</h1>
      <p className="mt-2 text-body text-muted">{t.lead}</p>
      <div className="mt-8">
        <label htmlFor="admin-pin" className="block text-label text-muted">
          {t.label}
        </label>
        <input
          ref={inputRef}
          id="admin-pin"
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={8}
          autoComplete="off"
          value={value}
          disabled={locked}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
          aria-invalid={error && error.kind !== 'network' ? true : undefined}
          aria-describedby="admin-pin-msg"
          className="admin-pin-input"
        />
        <p id="admin-pin-msg" role="status" className="mt-2 min-h-6 text-label text-warn">
          {message}
        </p>
      </div>
      <button type="submit" disabled={locked || checking} aria-busy={checking || undefined} className="admin-pin-submit fx-press">
        {checking ? (
          <>
            <span aria-hidden="true" className="size-dot-sm rounded-full bg-current fx-breathe" />
            {t.checking}
          </>
        ) : (
          t.submit
        )}
      </button>
      <p className="mt-8 text-caption text-muted">{t.note}</p>
    </form>
  )
}

interface AdminBodyProps {
  eventId: string
  data: AdminOverviewData
  failed: boolean
  refreshing: boolean
  onRefresh: () => void
  onToggle: (person: AdminParticipant, productId: string, hidden: boolean) => void
  onTarget: (eventId: string) => void
}

function AdminBody({ eventId, data, failed, refreshing, onRefresh, onToggle, onTarget }: AdminBodyProps) {
  const t = copy.admin
  const products = getProducts(data.event.eventId) ?? []
  const total = products.length || 6
  const nowMs = Date.parse(data.now)
  const live = isLive(data.event.startsAt, nowMs)
  const s = summarize(data, total, nowMs)
  const statusOf = (p: AdminParticipant) => personStatus(p, total, nowMs, live)
  const stalled = data.participants.filter((p) => statusOf(p) === 'stalled')
  const [filter, setFilter] = useState<AdminFilter>('all')
  const [open, setOpen] = useState<string | null>(null)
  const day = kstMonthDay(data.now) !== kstMonthDay(data.event.startsAt) ? `${kstMonthDay(data.now)} ` : ''
  const who = (list: { name: string; last4: string }[]) =>
    list.map((p, i) => (
      <span key={i}>
        {i ? ', ' : ''}
        {p.name} <span className="font-en text-muted wdth-num">{p.last4}</span>
      </span>
    ))

  const counts: Record<AdminFilter, number> = {
    all: data.participants.length + data.absent.length,
    active: s.active,
    stalled: s.stalled,
    done: s.done,
    absent: data.absent.length,
  }
  const current = counts[filter] ? filter : 'all'
  const shows = (st: AdminFilter) => current === 'all' || current === st

  return (
    <>
      <header>
        <h1 className="text-display text-ink">
          <span className="sr-only">{t.title}, </span>
          {fillCopy(t.joined, { count: String(s.joined) })}
        </h1>
        <p className="mt-1 text-label text-muted">
          {s.reserved !== null
            ? `${fillCopy(t.reservedLine, { reserved: String(s.reserved), joined: String(s.reservedJoined) })}${
                s.walkIn ? fillCopy(t.walkInPart, { count: String(s.walkIn) }) : ''
              }`
            : t.noReservations}
        </p>
        {stalled.length || data.absent.length ? (
          <dl className="admin-exc" aria-label={t.excLabel}>
            {stalled.length ? (
              <div>
                <dt className="text-warn">{t.filters.stalled}</dt>
                <dd>{who(stalled)}</dd>
              </div>
            ) : null}
            {data.absent.length ? (
              <div>
                <dt>{t.filters.absent}</dt>
                <dd>{data.absent.length > 4 ? fillCopy(t.manyAbsent, { count: String(data.absent.length) }) : who(data.absent)}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <div className="mt-2 flex min-h-touch items-center justify-between gap-3">
          {/* 30초마다 바뀌므로 알림 영역(role=status)으로 두지 않는다. 실패만 알린다 */}
          {/* 새로 고침을 누르면 응답까지 시각 자리에 숨쉬기 점 + "불러오는 중" (선택 6 A, DESIGN.md 5.14) */}
          {refreshing ? (
            <p className="inline-flex items-center gap-2 text-caption text-muted">
              <span aria-hidden="true" className="size-dot-sm rounded-full bg-current fx-breathe" />
              {t.loading}
            </p>
          ) : (
            <p className="text-caption text-muted">{fillCopy(t.freshAt, { time: `${day}${kstTime(data.now)}` })}</p>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex min-h-touch items-center text-label text-text link-rule disabled:text-dim"
          >
            {t.refresh}
          </button>
        </div>
        {failed ? (
          <p role="status" className="mt-1 flex items-center gap-2 text-body-sm text-warn">
            <span aria-hidden="true" className="size-dot-sm rounded-full border border-current" />
            {t.failed}
          </p>
        ) : null}
      </header>

      <section aria-labelledby="admin-log-h">
        <h2 id="admin-log-h" className="sr-only">
          {t.rosterTitle}
        </h2>
        <div className="admin-filters" role="group" aria-label={t.filtersLabel}>
          {(['all', 'active', 'stalled', 'done', 'absent'] as const)
            .filter((k) => counts[k] > 0)
            .map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={current === k}
                className={k === 'stalled' ? 'is-stall' : ''}
                onClick={() => setFilter(current === k ? 'all' : k)}
              >
                {t.filters[k]} <span className="font-en wdth-num">{counts[k]}</span>
                <span className="sr-only">{t.peopleUnit}</span>
              </button>
            ))}
        </div>
        <div className="admin-cols" aria-hidden="true">
          <span>{t.cols.time}</span>
          <span>{t.cols.name}</span>
          <span>{t.cols.progress}</span>
        </div>
        <ol className="admin-log">
          {data.participants.map((p) => {
            const st = statusOf(p)
            if (!shows(st)) return null
            return (
              <PersonRow
                key={p.ref}
                person={p}
                status={st}
                total={total}
                nowMs={nowMs}
                products={products}
                open={open === p.ref}
                onOpen={() => setOpen(open === p.ref ? null : p.ref)}
                onToggle={onToggle}
              />
            )
          })}
          {shows('absent')
            ? data.absent.map((p, i) => (
                <li key={`absent-${i}`}>
                  <div className="admin-row is-absent">
                    <span aria-hidden="true" />
                    <span>
                      <span aria-hidden="true" className="admin-name">
                        <span>{p.name}</span>
                        <span className="font-en wdth-num admin-l4">{p.last4}</span>
                      </span>
                      <span className="sr-only">{fillCopy(t.absentSr, { name: p.name, last4: p.last4 })}</span>
                    </span>
                    <span aria-hidden="true" className="justify-self-end text-body-sm text-text">
                      {t.filters.absent}
                    </span>
                  </div>
                </li>
              ))
            : null}
        </ol>
      </section>

      <Distribution eventId={eventId} data={data} products={products} />
      <Memos data={data} products={products} onToggle={onToggle} />
      <Clicks data={data} products={products} />
      <Meta data={data} joined={s.joined} consent={s.consentSms} returning={s.returning} onTarget={onTarget} />
    </>
  )
}

function Mark({ symbol }: { symbol: string }) {
  return (
    <span aria-hidden="true" className={`font-mark text-ink ${isCircledSymbol(symbol) ? 'text-mark-sm-circled' : 'text-mark-sm'}`}>
      {symbol}
    </span>
  )
}

interface PersonRowProps {
  person: AdminParticipant
  status: 'done' | 'stalled' | 'active'
  total: number
  nowMs: number
  products: Product[]
  open: boolean
  onOpen: () => void
  onToggle: AdminBodyProps['onToggle']
}

function PersonRow({ person: p, status, total, nowMs, products, open, onOpen, onToggle }: PersonRowProps) {
  const t = copy.admin
  const id = `admin-rec-${p.ref}`
  const walk = p.reserved === false ? t.walkIn : ''
  const line =
    status === 'stalled'
      ? `${walk}${fillCopy(t.stalledLine, { minutes: String(minutesSince(p.lastActiveAt, nowMs)), time: kstTime(p.lastActiveAt) })}`
      : `${walk}${fillCopy(t.activeAt, { time: kstTime(p.lastActiveAt) })}`
  const sr = fillCopy(t.rowSr, {
    name: p.name,
    last4: p.last4,
    me: p.isAdmin ? t.meSr : '',
    time: kstTime(p.joinedAt),
    progress: status === 'done' ? t.doneSr : fillCopy(t.progressSr, { total: String(total), done: String(p.ratings.length) }),
  })
  const pick = p.homePick ? products.find((x) => x.id === p.homePick) : undefined
  return (
    <li>
      <button type="button" className="admin-row" aria-expanded={open} aria-controls={id} onClick={onOpen}>
        <span aria-hidden="true" className="admin-time font-en wdth-num">
          {kstTime(p.joinedAt)}
        </span>
        <span className="min-w-0">
          <span aria-hidden="true" className="admin-name">
            <span>{p.name}</span>
            <span className="font-en wdth-num admin-l4">{p.last4}</span>
            {p.isAdmin ? <span className="text-caption text-muted">{t.me}</span> : null}
          </span>
          <span className="sr-only">{sr}, </span>
          <span className={`admin-line ${status === 'stalled' ? 'is-stall' : ''}`}>{line}</span>
        </span>
        <span aria-hidden="true" className="justify-self-end">
          {status === 'done' ? (
            <span className="text-body-sm text-muted">{t.done}</span>
          ) : (
            <span className="inline-flex items-baseline gap-0.5">
              <span className="font-en text-numeral text-ink wdth-num">{p.ratings.length}</span>
              <span className="font-en text-body-sm text-muted wdth-num">/{total}</span>
            </span>
          )}
        </span>
      </button>
      <div id={id} className={`admin-more ${open ? 'is-open' : ''}`}>
        <div>
          <div className="admin-rec">
            <ul aria-label={p.name}>
              {products.map((pr) => {
                const r = p.ratings.find((x) => x.productId === pr.id)
                return (
                  <li key={pr.id}>
                    <Mark symbol={pr.symbol} />
                    <span className="text-body-sm text-text">{pr.nameKo}</span>
                    <span className={`text-body-sm whitespace-nowrap ${r ? 'text-ink' : 'text-dim'}`}>
                      {r ? RATING_LABEL[r.rating] : t.notRated}
                    </span>
                    {r?.tags.length ? <span className="admin-span text-caption text-muted">{r.tags.join(', ')}</span> : null}
                    {r?.memo ? (
                      <div className="admin-span">
                        <Memo person={p} productName={pr.nameKo} productId={pr.id} text={r.memo} hidden={r.hidden} withBy={false} onToggle={onToggle} />
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <p className="flex flex-wrap gap-x-3 pt-3 text-caption text-muted">
              <span>{p.consentSms ? t.consentOn : t.consentOff}</span>
              <span>{(p.visitNo ?? 1) >= 2 ? fillCopy(t.visitNo, { n: String(p.visitNo) }) : t.firstVisit}</span>
              {pick ? <span>{fillCopy(t.homePick, { symbol: pick.symbol, name: pick.nameKo })}</span> : null}
            </p>
          </div>
        </div>
      </div>
    </li>
  )
}

interface MemoProps {
  person: AdminParticipant
  productId: string
  productName: string
  text: string
  hidden: boolean
  withBy: boolean
  onToggle: AdminBodyProps['onToggle']
}

/** 메모 한 줄 (내 기록 메모 모양). 숨긴 메모는 dim + 점선 왼쪽 선 + "결과에서 숨김". 되돌릴 수 있어 확인 단계 없음 */
function Memo({ person, productId, productName, text, hidden, withBy, onToggle }: MemoProps) {
  const t = copy.admin
  return (
    <div className={`admin-memo ${hidden ? 'is-hidden' : ''}`}>
      <q>{text}</q>
      {withBy || hidden ? (
        <span className="admin-memo-by text-caption text-muted">
          {withBy ? (
            <>
              {person.name} <span className="font-en wdth-num">{person.last4}</span>
              {hidden ? ', ' : ''}
            </>
          ) : null}
          {hidden ? <span className="text-text">{t.hiddenMark}</span> : null}
        </span>
      ) : null}
      {/* 글자가 상태를 바꿔 말하므로(숨기기 ↔ 다시 보이기) aria-pressed를 함께 두지 않는다 */}
      <button
        type="button"
        onClick={() => onToggle(person, productId, !hidden)}
        className="admin-memo-btn inline-flex min-h-touch items-center text-label text-text link-rule"
      >
        {hidden ? t.show : t.hide}
        <span className="sr-only">{fillCopy(t.memoSr, { name: person.name, last4: person.last4, product: productName })}</span>
      </button>
    </div>
  )
}

function Section({ id, title, note, action, children }: { id: string; title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-12" aria-labelledby={id}>
      <div className="flex items-baseline justify-between gap-4 border-t border-line pt-5">
        <h2 id={id} className="text-heading-sm text-ink">
          {title}
        </h2>
        {action}
      </div>
      {note ? <p className="mt-1 text-caption text-muted">{note}</p> : null}
      {children}
    </section>
  )
}

function Distribution({ eventId, data, products }: { eventId: string; data: AdminOverviewData; products: Product[] }) {
  const t = copy.admin
  const stats = productStats(data, products.map((p) => p.id))
  return (
    <Section
      id="admin-dist"
      title={t.distTitle}
      note={t.distNote}
      action={
        <Link to={eventPath(eventId, 'results')} className="-my-3 inline-flex min-h-touch items-center gap-2 text-label text-text link-rule group">
          {t.toResults}
          <Arrow kind="next" />
        </Link>
      }
    >
      <ul className="admin-dist">
        {stats.map((st) => {
          const pr = products.find((p) => p.id === st.productId)!
          const top = Math.max(st.counts[1], st.counts[2], st.counts[3])
          return (
            <li key={st.productId}>
              <div className="admin-dist-hd">
                <Mark symbol={pr.symbol} />
                <h3 className="text-body-sm text-text">{pr.nameKo}</h3>
                <span className="text-caption text-muted">{fillCopy(t.responses, { count: String(st.responses) })}</span>
              </div>
              {st.responses ? (
                <>
                  <div className="admin-bar" aria-hidden="true">
                    {([3, 2, 1] as const).map((r) => (
                      <span key={r} data-r={r} style={{ flexGrow: st.counts[r] }} className={st.counts[r] ? '' : 'is-zero'} />
                    ))}
                  </div>
                  <ol className="admin-legend" aria-label={pr.nameKo}>
                    {([3, 2, 1] as const).map((r) => (
                      <li key={r} className={st.counts[r] === top ? 'is-top' : ''}>
                        {RATING_LABEL[r]}
                        <span className="font-en wdth-num">{st.counts[r]}</span>
                        <span className="sr-only">{t.peopleUnit}</span>
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <>
                  <div className="admin-bar is-empty" aria-hidden="true" />
                  <p className="admin-legend">{t.noResponses}</p>
                </>
              )}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function Memos({ data, products, onToggle }: { data: AdminOverviewData; products: Product[]; onToggle: AdminBodyProps['onToggle'] }) {
  const t = copy.admin
  const rows = products.flatMap((pr) =>
    data.participants.flatMap((p) => {
      const r = p.ratings.find((x) => x.productId === pr.id)
      return r?.memo ? [{ pr, p, r }] : []
    }),
  )
  const hiddenCount = rows.filter((x) => x.r.hidden).length
  return (
    <Section
      id="admin-memo"
      title={`${t.memoTitle} ${rows.length}`}
      note={hiddenCount ? fillCopy(t.memoNoteHidden, { count: String(hiddenCount) }) : t.memoNote}
    >
      {rows.length ? (
        <ul className="admin-memos">
          {rows.map(({ pr, p, r }) => (
            <li key={`${p.ref}-${pr.id}`}>
              <Mark symbol={pr.symbol} />
              <Memo person={p} productId={pr.id} productName={pr.nameKo} text={r.memo} hidden={r.hidden} withBy onToggle={onToggle} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-caption text-muted">{t.noMemos}</p>
      )}
    </Section>
  )
}

function Clicks({ data, products }: { data: AdminOverviewData; products: Product[] }) {
  const t = copy.admin
  const stats = productStats(data, products.map((p) => p.id))
  const picks = stats.filter((s) => s.homePicks > 0).sort((a, b) => b.homePicks - a.homePicks)
  const name = (id: string) => products.find((p) => p.id === id)!
  return (
    <Section id="admin-click" title={t.clickTitle}>
      <dl className="admin-dl">
        <div>
          <dt>{t.shop}</dt>
          <dd className="grid gap-1">
            {stats.map((s) => (
              <span key={s.productId} className={`admin-row2 ${s.shop ? '' : 'is-zero'}`}>
                <Mark symbol={name(s.productId).symbol} />
                <span>{name(s.productId).nameKo}</span>
                <span className="font-en wdth-num">{s.shop}</span>
              </span>
            ))}
          </dd>
        </div>
        <div>
          <dt>{t.card}</dt>
          <dd>{fillCopy(t.cardLine, { save: String(data.clicks.cardSave), share: String(data.clicks.cardShare) })}</dd>
        </div>
        <div>
          <dt>{t.picks}</dt>
          <dd className="grid gap-1">
            {picks.length ? (
              picks.map((s) => (
                <span key={s.productId} className="admin-row2">
                  <Mark symbol={name(s.productId).symbol} />
                  <span>{name(s.productId).nameKo}</span>
                  <span className="font-en wdth-num">{s.homePicks}</span>
                </span>
              ))
            ) : (
              <span className="text-caption text-muted">{t.noPicks}</span>
            )}
          </dd>
        </div>
      </dl>
    </Section>
  )
}

function Meta({
  data,
  joined,
  consent,
  returning,
  onTarget,
}: {
  data: AdminOverviewData
  joined: number
  consent: number
  returning: number
  onTarget: (id: string) => void
}) {
  const t = copy.admin
  return (
    <Section id="admin-meta" title={t.metaTitle}>
      <dl className="admin-dl">
        <div>
          <dt>{t.consent}</dt>
          <dd>
            {consent}
            {t.peopleUnit} <span className="text-caption text-muted">{fillCopy(t.consentOf, { count: String(joined) })}</span>
          </dd>
        </div>
        <div>
          <dt>{t.returning}</dt>
          <dd>
            {returning}
            {t.peopleUnit} <span className="text-caption text-muted">{t.returningNote}</span>
          </dd>
        </div>
        <div>
          <dt>{t.writeLock}</dt>
          <dd className="font-en wdth-num">
            {kstMonthDay(data.event.writeLockAt)} {kstTime(data.event.writeLockAt)}
          </dd>
        </div>
        <div>
          <dt>{t.server}</dt>
          <dd className="font-en wdth-num">{data.serverVersion}</dd>
        </div>
        <div>
          <dt>
            <label htmlFor="admin-event">{t.event}</label>
          </dt>
          <dd>
            <select id="admin-event" className="admin-select" value={data.event.eventId} onChange={(e) => onTarget(e.target.value)}>
              {data.events.map((e) => (
                <option key={e.eventId} value={e.eventId}>
                  {kstMonthDay(e.startsAt)} {e.venue}
                </option>
              ))}
            </select>
          </dd>
        </div>
      </dl>
    </Section>
  )
}
