import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Navigate, useParams } from 'react-router'
import { clearSession, flushAll, logClick, updateConsentSms, type Session } from '../api/index.ts'
import { BottomTab } from '../components/BottomTab.tsx'
import { HomePick } from '../components/card/HomePick.tsx'
import { ExternalTextLink, LineActionButton, RecordLink, SrLabel, TextLink } from '../components/Buttons.tsx'
import { ConsentCheck } from '../components/Fields.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { RecordSummary } from '../components/RecordSummary.tsx'
import { Section } from '../components/Section.tsx'
import { useEntryNotice, useRegistrationNotice, useSession } from '../components/session.ts'
import { EmptyState } from '../components/States.tsx'
import { showToast } from '../components/toast.ts'
import { PageTopBar } from '../components/TopBars.tsx'
import { usePendingProductIds, useSaveStatus } from '../components/useTastingRecords.ts'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import {
  assetUrl,
  copy,
  fillCopy,
  getEvent,
  getProducts,
  RATING_OPTIONS,
  type Product,
  type ProductId,
  type TastingEvent,
} from '../content/index.ts'
import { getConsentRowState, getKstMonthDay, type ConsentRowState } from '../lib/consent.ts'
import { DETAIL_FROM_RECORDS, getShopLinks, takeRecordsReturn } from '../lib/detail.ts'
import { consentDetailLines } from '../lib/entry.ts'
import { getUnlockedGroups, isSessionWriteLocked } from '../lib/lock.ts'
import {
  getFavoriteIds,
  getRecordEntries,
  getSwitchNotice,
  summarizeRatings,
  SWITCH_FLUSH_TIMEOUT_MS,
  type RatingSummary,
  type SwitchNotice,
} from '../lib/myRecords.ts'
import { eventPath, productPath, tastingPath } from '../lib/paths.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 내 기록 (basic-plan 4.5, DESIGN.md 5.6, 5.11, 5.13, 5.14, decisions.md 2026-12-02)
 * - 순서: 회차 줄 → 제목 → n/6 → 집에서도 즐기고 싶은 한 병(선반) → 취향 카드 → 선호 분포 → 매우 좋음을 고른 병(병마다 자사몰 링크)
 *   → 전체 기록(시음 순서) → 문자 수신 동의 → 다른 사람으로 입장. 아래 둘은 기록이 아니라 이 휴대폰의 입장 정보라 맨 아래에 모은다
 * - 한 병 고르기와 취향 카드(P2, 선택 4 A안 a.html 순서)는 components/card/. 기록 0병이면 두지 않는다(빈 상태가 맡음)
 * - 카드, 배지, 아이콘 없이 위쪽 1px 괘선, 여백, 글자 크기로만 구획한다. 기호 ①②③ A B C가 목록의 왼쪽 리듬
 * - 상세로 갈 때 출처(records)를 넘겨, 상세의 닫기와 뒤로 가기가 여기로 돌아온다. 돌아오면 보던 병의 기록 제목에 포커스
 */

export function MyRecords() {
  const { eventId = '' } = useParams()
  const session = useSession(eventId)
  useRegistrationNotice(session)
  useEntryNotice()
  const event = getEvent(eventId)
  const products = getProducts(eventId)
  if (!event || !products) return <EventNotFound />
  // 입장 전이면(다른 사람으로 입장을 마친 뒤 포함) 메인(입장)으로
  if (!session) return <Navigate to={eventPath(eventId)} replace />
  return <RecordsScreen eventId={eventId} event={event} products={products} session={session} />
}

interface RecordsScreenProps {
  eventId: string
  event: TastingEvent
  products: Product[]
  session: Session
}

function RecordsScreen({ eventId, event, products, session }: RecordsScreenProps) {
  useDocumentTitle(copy.records.title)
  const t = copy.records
  const byId = new Map(products.map((p) => [p.id, p]))
  const summary = summarizeRatings(event, session.records)
  const favorites = getFavoriteIds(event, session.records)
  const entries = getRecordEntries(event, session.records)
  const unlocked = getUnlockedGroups(event, session.records)
  const failed = session.registration === 'failed'
  const writeLocked = isSessionWriteLocked(event, session)
  const consent = getConsentRowState(session, writeLocked)

  // 상세에서 닫기나 뒤로 가기로 돌아오면 보던 병의 기록 제목에 포커스
  // 실측(12/2): 뒤로 가기에서는 브라우저가 떠나기 전 스크롤 위치를 다시 되살려 아래 scrollIntoView가 덮인다.
  // 떠나기 전 위치라 그 병 기록이 화면 안에 보이므로 그대로 둔다
  useEffect(() => {
    const id = takeRecordsReturn(eventId)
    if (!id) return
    const heading = document.getElementById(recordHeadingId(id))
    if (!heading) return
    heading.scrollIntoView({ block: 'start', behavior: 'instant' })
    heading.focus({ preventScroll: true })
  }, [eventId])

  return (
    <PageFrame
      bottomSpace="tab"
      bottom={<BottomTab eventId={eventId} current="records" resultsUnlocked={unlocked} />}
      topBar={<PageTopBar session={session} />}
    >
      <header className="pt-12">
        <p className="mb-4 flex items-baseline gap-4 font-en text-meta-en text-brown wdth-en">
          <time dateTime={event.startsAt} className="font-medium text-ink">
            {event.dateLabel}
          </time>
          <span aria-hidden="true" className="h-px w-(--when-rule-w) self-center bg-line-2" />
          {event.venue.name}
        </p>
        <h1 className="text-display text-ink">{t.title}</h1>
        <p className="mt-3 text-body text-muted">
          {fillCopy(summary.done === summary.total ? t.summaryDone : t.summary, {
            total: String(summary.total),
            done: String(summary.done),
          })}
        </p>
      </header>

      {failed ? (
        <EmptyState
          className="mt-6"
          message={session.joinError === 'write_locked' ? copy.entry.closed : copy.ui.session.expired}
          action={<RecordLink to={eventPath(eventId)}>{copy.ui.session.reenter}</RecordLink>}
        />
      ) : null}

      {summary.done === 0 ? (
        // 등록 실패면 주 행동은 위의 "이름과 번호 다시 적기" 하나, 쓰기 잠금이면 기록할 수 없어 행동 링크를 두지 않는다 (5.14)
        <EmptyState
          className="mt-10 border-t border-line pt-5"
          message={t.empty}
          action={failed || writeLocked ? undefined : <RecordLink to={tastingPath(eventId)}>{t.emptyAction}</RecordLink>}
        />
      ) : (
        <>
          <HomePick eventId={eventId} event={event} products={products} session={session} />

          {/* 한 병 고르기가 있으면 카드(또는 선반) 아래 48px, 없으면(등록 실패) 머리 아래 32px */}
          <RatingDistribution summary={summary} spacing={failed ? 'mt-8' : 'mt-12'} />

          {/* 분포의 아래 괘선이 이 묶음의 위 괘선을 겸한다 (괘선 두 줄이 겹쳐 보이지 않게) */}
          <Section title={t.favorites} rule={false}>
            {favorites.length > 0 ? (
              <ul>
                {favorites.map((id) => {
                  const product = byId.get(id)
                  return product ? <FavoriteItem key={id} eventId={eventId} event={event} product={product} /> : null
                })}
              </ul>
            ) : (
              <p className="text-body-sm text-muted">{t.noFavorites}</p>
            )}
          </Section>

          <Section title={t.all}>
            <ul>
              {entries.map(({ productId, record }) => {
                const product = byId.get(productId)
                if (!product) return null
                const srSuffix = fillCopy(t.itemSr, { symbol: product.symbol, name: product.nameKo })
                return (
                  <li key={productId} className="border-t border-line pt-6 pb-8 first:border-t-0 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3
                        id={recordHeadingId(productId)}
                        tabIndex={-1}
                        className="flex min-w-0 items-baseline gap-3 text-title text-ink outline-none"
                      >
                        <SymbolMark symbol={product.symbol} recorded={record !== null} />
                        {product.nameKo}
                      </h3>
                      <TextLink to={productPath(eventId, productId)} state={DETAIL_FROM_RECORDS}>
                        <SrLabel sr={srSuffix}>{copy.tasting.viewProduct}</SrLabel>
                      </TextLink>
                    </div>
                    <div className="mt-4">
                      <RecordSummary
                        record={record}
                        editTo={writeLocked ? null : tastingPath(eventId, productId)}
                        srSuffix={srSuffix}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          </Section>
        </>
      )}

      {consent.kind !== 'hidden' ? <SmsConsent eventId={eventId} event={event} session={session} state={consent} /> : null}
      {/* 수신 동의가 있으면 둘을 "이 휴대폰의 입장 정보" 한 묶음으로 가깝게 둔다 */}
      <SwitchPerson eventId={eventId} session={session} done={summary.done} spacing={consent.kind !== 'hidden' ? 'mt-8' : 'mt-16'} />
    </PageFrame>
  )
}

function recordHeadingId(productId: ProductId): string {
  return `record-${productId}`
}

/**
 * 선호 분포: 선호 3칸(5.6)과 같은 틀(3칸 균등, 위아래와 칸 사이 1px line, 56px)에 단계별 병 수
 * 차트, 카운트업 없이 숫자와 글자만. 0인 칸은 숫자를 muted로
 */
function RatingDistribution({ summary, spacing }: { summary: RatingSummary; spacing: 'mt-8' | 'mt-12' }) {
  return (
    <dl aria-label={copy.results.distribution} className={`records-dist ${spacing} grid grid-cols-3 border-y border-line`}>
      {RATING_OPTIONS.map((option) => {
        const count = summary.counts[option.value]
        return (
          <div key={option.value} className="flex min-h-touch-lg items-baseline justify-center gap-2 py-4">
            <dt className="text-body-sm text-muted">{option.label}</dt>
            <dd className={`m-0 font-en text-numeral wdth-num ${count > 0 ? 'text-ink' : 'text-muted'}`}>{count}</dd>
          </div>
        )
      })}
    </dl>
  )
}

/** 매우 좋음을 고른 병 하나: 왼쪽 작은 병, 기호 + 제품명, 아래 자사몰 링크(새 탭, 클릭 기록). 용량이 둘이면 링크 둘 */
function FavoriteItem({ eventId, event, product }: { eventId: string; event: TastingEvent; product: Product }) {
  const shop = getShopLinks(product.shop, event.utmCampaign)
  const links = [shop.primary, ...shop.extra]
  const srSuffix = fillCopy(copy.records.itemSr, { symbol: product.symbol, name: product.nameKo })
  const onShop = () => {
    // 클릭 기록은 큐에 넣기만 한다. 실패해도 새 탭 이동은 그대로
    try {
      logClick(eventId, product.id, 'shop')
    } catch {
      // 기록 실패는 무시
    }
  }
  return (
    <li className="flex items-center gap-4 border-t border-line pt-4 pb-2 first:border-t-0 first:pt-0 last:pb-0">
      {/* 작은 병 (decisions.md 2026-12-02): 제품명이 바로 옆에 있어 장식으로 두고 읽지 않는다 */}
      <span aria-hidden="true" className="records-bottle">
        <img
          src={assetUrl(product.image.src)}
          width={product.image.width}
          height={product.image.height}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="h-bottle-row w-auto max-w-none"
        />
      </span>
      <div className="min-w-0">
        <p className="flex items-baseline gap-3 text-input-lg text-ink">
          <SymbolMark symbol={product.symbol} recorded size="sm" />
          {product.nameKo}
        </p>
        <div className="flex flex-wrap gap-x-6">
          {links.map((link) => (
            <ExternalTextLink key={link.idx} href={link.url} srSuffix={srSuffix} onClick={onShop}>
              {/* 용량 구분이 있으면 "500ml 구매하기", 없으면 "바나플레이스에서 구매하기" */}
              {link.label ? fillCopy(copy.detail.buyOption, { label: link.label }) : copy.detail.buy}
            </ExternalTextLink>
          ))}
        </div>
      </div>
    </li>
  )
}

const MARK_SIZE = {
  md: { plain: 'text-mark-md', circled: 'text-mark-md-circled' },
  sm: { plain: 'text-mark-sm', circled: 'text-mark-sm-circled' },
} as const

/**
 * 기호 (3.4): 전체 기록은 mark-md(제품명 title 옆), 매우 좋음 묶음은 mark-sm(제품명 input-lg 옆). 원문자는 1.25배
 * 기록한 병 ink, 기록 전 dim
 */
function SymbolMark({ symbol, recorded, size = 'md' }: { symbol: string; recorded: boolean; size?: 'md' | 'sm' }) {
  const scale = MARK_SIZE[size]
  return (
    <span
      className={`flex-none font-mark ${isCircledSymbol(symbol) ? scale.circled : scale.plain} ${
        recorded ? 'text-ink' : 'text-dim'
      }`}
    >
      {symbol}
    </span>
  )
}

/**
 * 문자 수신 동의 (P1, basic-plan 4.5, decisions.md 2026-12-01 다음 회차 알림 = consent_sms, 2026-12-02)
 * - 입장 폼의 동의 행(5.12)을 그대로: 22px 상자, 위아래 1px 괘선. 스위치 모양을 따로 만들지 않는다
 * - 누르면 이 휴대폰에 바로 반영하고 updateProfile은 큐로 보낸다. 저장 상태는 상단 바의 저장 상태(5.9)가 맡는다
 * - 쓰기 잠금 이후: 현재 값을 보이게 두고 상자를 막는다(disabled). 문자를 받는 사람이 끄려고 왔을 때 지금 값과
 *   바꿀 수 없는 이유를 알 수 있어야 해서 숨기지 않는다. 문의처가 정해지면 아래에 한 줄
 * - 서버가 거부하면 api가 기기 값을 서버 값으로 되돌린다. write_locked면 잠금 모양, 그 밖은 warn 한 줄
 * - 등록 실패 세션에는 두지 않는다 (위에 다시 입장 안내. 다시 입장할 때 폼에서 다시 고른다)
 */
function SmsConsent({
  eventId,
  event,
  session,
  state,
}: {
  eventId: string
  event: TastingEvent
  session: Session
  state: Exclude<ConsentRowState, { kind: 'hidden' }>
}) {
  const t = copy.records.sms

  const onChange = (checked: boolean) => {
    const out = updateConsentSms(eventId, checked)
    // 화면을 연 채 잠금 시각이 지난 경우 등. 값은 바뀌지 않는다
    if (!out.ok) showToast(out.error === 'write_locked' ? t.locked : copy.ui.toast.generic)
  }

  let note: ReactNode = null
  if (state.kind === 'locked') {
    const contact = consentDetailLines([copy.entry.consent.contact], { contact: copy.entry.consent.contactInfo })
    note = (
      <span className="text-muted">
        {t.locked}
        {contact.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </span>
    )
  } else if (state.rejected) {
    note = <span className="text-warn">{t.rejected}</span>
  } else {
    const until = getKstMonthDay(event.writeLockAt)
    if (until) {
      note = <span className="text-muted">{fillCopy(t.note, { month: String(until.month), day: String(until.day) })}</span>
    }
  }

  return (
    <div className="mt-16 border-t border-line">
      <ConsentCheck
        label={t.label}
        helper={t.helper}
        checked={session.consentSms}
        onCheckedChange={onChange}
        disabled={state.kind === 'locked'}
        note={note}
      />
      {/* 누른 뒤 서버 거부로 되돌아가면 읽어 준다 (상자 상태 변화만으로는 이유를 알 수 없다) */}
      <p role="status" className="sr-only">
        {session.consentError ? (state.kind === 'locked' ? t.locked : t.rejected) : ''}
      </p>
    </div>
  )
}

const NOTICE_TONE: Record<Exclude<SwitchNotice, 'none'>, string> = {
  sending: 'text-text',
  offline: 'text-brown',
  unsaved: 'text-warn',
}

/**
 * 다른 사람으로 입장 (decisions.md 2026-12-02): 맨 아래 작은 텍스트 링크 → 같은 자리에 확인 한 번 → 세션을 지우고 입장 화면
 * - 브라우저 confirm 대신 화면 안의 확인 영역 (인앱 브라우저에서 confirm이 막히거나 모양이 제각각)
 * - 보내는 중인 기록이 있으면 마저 보낸 뒤(상한 10초) 지운다. 오프라인이면 기다리지 않는다 (큐가 연결되면 보냄)
 * - 등록 실패 세션이면 저장되지 않은 기록이 지워진다고 알린다
 * - 기존 기록은 서버에 남는다. 지우는 것은 이 휴대폰의 세션뿐
 */
function SwitchPerson({
  eventId,
  session,
  done,
  spacing,
}: {
  eventId: string
  session: Session
  done: number
  /** 위 여백. 바로 위가 수신 동의면 가깝게 */
  spacing: 'mt-8' | 'mt-16'
}) {
  const t = copy.records.switch
  const pending = usePendingProductIds(eventId).size
  const saveState = useSaveStatus().state
  const online = saveState !== 'offline' && (typeof navigator === 'undefined' || navigator.onLine !== false)
  const notice = getSwitchNotice({ registration: session.registration, pending, done, online })

  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const questionId = useId()
  const questionRef = useRef<HTMLParagraphElement>(null)
  const triggerRef = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)

  // 열면 질문으로 포커스(스크롤은 브라우저가 scroll-padding 안으로), 취소하면 링크로 되돌린다
  useEffect(() => {
    if (open) {
      questionRef.current?.focus()
      return
    }
    if (restoreFocus.current) {
      restoreFocus.current = false
      triggerRef.current?.querySelector('button')?.focus()
    }
  }, [open])

  const cancel = () => {
    if (busy) return
    restoreFocus.current = true
    setOpen(false)
  }

  const confirm = async () => {
    if (busy) return
    if (notice === 'sending') {
      setBusy(true)
      try {
        await flushAll(eventId, { timeoutMs: SWITCH_FLUSH_TIMEOUT_MS })
      } catch {
        // 남은 기록은 큐가 계속 보낸다
      }
    }
    // 세션이 사라지면 이 화면이 입장 화면으로 보낸다 (MyRecords의 Navigate)
    clearSession(eventId)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      cancel()
    }
  }

  if (!open) {
    return (
      <div ref={triggerRef} className={spacing}>
        {/* 누르면 이 링크 자리가 확인 영역으로 바뀌고 포커스가 질문으로 간다 */}
        <TextLink onClick={() => setOpen(true)}>{t.action}</TextLink>
      </div>
    )
  }

  const noticeText =
    notice === 'sending'
      ? fillCopy(t.sending, { pending: String(pending) })
      : notice === 'offline'
        ? fillCopy(t.offline, { pending: String(pending) })
        : notice === 'unsaved'
          ? t.unsaved
          : null

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      onKeyDown={onKeyDown}
      className={`${spacing} border-t border-line pt-5`}
    >
      <p id={questionId} ref={questionRef} tabIndex={-1} className="text-heading-sm text-ink outline-none">
        {t.question}
      </p>
      {/* 구절마다 한 줄 (문구의 \n). 균형 줄바꿈은 "같은 / 이름과"처럼 문장 중간에서 끊겨 쓰지 않는다 */}
      <p className="mt-2 whitespace-pre-line text-label text-muted">{t.note}</p>
      {noticeText !== null && notice !== 'none' ? (
        <p className={`mt-2 text-label ${NOTICE_TONE[notice]}`}>{noticeText}</p>
      ) : null}
      <div className="mt-6 flex flex-col items-start gap-2">
        <LineActionButton onClick={() => void confirm()} busy={busy} busyLabel={t.busy}>
          {t.confirm}
        </LineActionButton>
        <TextLink onClick={cancel}>{t.cancel}</TextLink>
      </div>
      <p role="status" className="sr-only">
        {busy ? t.busy : ''}
      </p>
    </div>
  )
}
