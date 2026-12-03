import { useEffect, useRef, type MouseEvent, type Ref } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { logClick, type Session } from '../api/index.ts'
import { Arrow } from '../components/Arrow.tsx'
import { ExternalTextLink, LineButton } from '../components/Buttons.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { ProductStage } from '../components/ProductStage.tsx'
import { RecordSummary } from '../components/RecordSummary.tsx'
import { Section } from '../components/Section.tsx'
import { useRegistrationNotice, useSession } from '../components/session.ts'
import { DetailTopBar } from '../components/TopBars.tsx'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import {
  copy,
  fillCopy,
  getEvent,
  getProducts,
  tasting,
  type Product,
  type ProductId,
  type TastingEvent,
} from '../content/index.ts'
import {
  closeDetailAction,
  getDetailNeighbors,
  getDetailOrigin,
  getShopLinks,
  pickPairing,
  recordLinkAction,
  rememberDetailReturn,
  rememberRecordsReturn,
  type DetailMove,
  type DetailOrigin,
} from '../lib/detail.ts'
import { isSessionWriteLocked } from '../lib/lock.ts'
import { eventPath, productPath, tastingPath } from '../lib/paths.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 제품 상세 (basic-plan 4.3, DESIGN.md 5.2, 5.5, 5.11, 5.13, 7.4, 확정 시안 b.html #v-detail)
 * - 순서: 무대 → 제품명 → 영문명 → 산지 → 특징 한 줄 → 생산자와 산지, 핵심 수치, 어울리는 음식, 내 기록 → 구매 버튼
 * - 카드, 배지, 아이콘 없이 위쪽 1px 괘선과 여백으로만 구획한다
 * - 닫기: 시음 순서나 내 기록에서 왔으면 뒤로 가기(기록이 쌓이지 않음), 주소로 바로 왔으면 시음 순서의 그 병으로 replace
 * - "기록 고치기": 시음 순서의 그 병으로. 시음 순서에서 왔으면 뒤로 가기, 아니면 replace (내 기록 → 상세 → 고치기 → 뒤로 = 내 기록)
 * - 이전/다음은 replace: 뒤로 가기가 병마다 쌓이지 않고, 닫거나 뒤로 가면 지금 보던 병의 시음 순서가 열린다
 *   (상세가 돌아갈 병을 남기고 시음 순서가 처음 열 때 읽는다, lib/detail.ts)
 * - 구매는 새 탭 + 클릭 기록(logClick). 기록이 실패해도 이동은 막지 않는다
 */

export function ProductDetail() {
  const { eventId = '', productId = '' } = useParams()
  const session = useSession(eventId)
  useRegistrationNotice(session)
  const event = getEvent(eventId)
  const products = getProducts(eventId)
  const product = products?.find((p) => p.id === productId)

  if (!event || !products) return <EventNotFound />
  // 회차는 맞고 제품만 없는 주소(오타, 회차 교체 전 링크): 시음 순서로 (입장 전이면 시음 순서가 메인으로 보낸다)
  if (!product) return <Navigate to={tastingPath(eventId)} replace />
  // 입장 전이면 메인(입장)으로
  if (!session) return <Navigate to={eventPath(eventId)} replace />

  return <DetailScreen eventId={eventId} event={event} products={products} product={product} session={session} />
}

interface DetailScreenProps {
  eventId: string
  event: TastingEvent
  products: Product[]
  product: Product
  session: Session
}

// 닫기 글자: 어디서 왔는지 (주소로 바로 왔으면 시음 순서로 간다)
const CLOSE_LABEL: Record<DetailOrigin, string> = {
  tasting: copy.ui.detailBar.close,
  records: copy.ui.detailBar.closeRecords,
  course: copy.ui.detailBar.closeCourse,
}

function DetailScreen({ eventId, event, products, product, session }: DetailScreenProps) {
  useDocumentTitle(product.nameKo)
  const location = useLocation()
  const navigate = useNavigate()
  const origin = getDetailOrigin(location.state)
  const neighbors = getDetailNeighbors(event.order, product.id)
  const index = neighbors?.index ?? 0
  const byId = (id: ProductId | undefined) => (id ? products.find((p) => p.id === id) : undefined)
  const prev = byId(neighbors?.prev)
  const next = byId(neighbors?.next)
  const backTo = tastingPath(eventId, product.id)

  // 이전/다음으로 병이 바뀌었는데 포커스가 사라졌으면(끝 병에서 누른 칸이 비활성으로 바뀜) 제품명으로 옮긴다
  const headingRef = useRef<HTMLHeadingElement>(null)
  const shownId = useRef(product.id)
  useEffect(() => {
    if (shownId.current === product.id) return
    shownId.current = product.id
    const active = document.activeElement
    if (!active || active === document.body) headingRef.current?.focus({ preventScroll: true })
  }, [product.id])

  // 닫기 대신 기기 뒤로 가기를 눌러도 지금 병이 열리게 남겨 둔다 (시음 순서는 그 병 슬라이드, 내 기록은 그 병의 기록으로 스크롤)
  useEffect(() => {
    if (origin === 'tasting') rememberDetailReturn(eventId, product.id)
    else if (origin === 'records') rememberRecordsReturn(eventId, product.id)
  }, [origin, eventId, product.id])

  const move = (action: DetailMove) => {
    if (action.kind === 'back') void navigate(-1)
    else void navigate(action.to, { replace: action.replace })
  }
  const close = () => move(closeDetailAction(location.state, backTo))

  const onRecordLink = (e: MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    move(recordLinkAction(location.state, backTo))
  }

  return (
    <PageFrame
      bottomSpace="pager"
      bottom={<DetailPager eventId={eventId} prev={prev} next={next} state={location.state} />}
      topBar={
        <DetailTopBar
          closeTo={backTo}
          onClose={close}
          closeLabel={CLOSE_LABEL[origin ?? 'tasting']}
          groupLabel={tasting.groupLabelsEn[product.group]}
          index={index + 1}
          total={products.length}
        />
      }
    >
      {/* 병이 바뀌면 다시 그려 점등(7.4)을 다시 재생한다 */}
      <ProductStage key={product.id} product={product} rating={session.records[product.id]?.rating} variant="detail" eager />
      <ProductBody
        eventId={eventId}
        event={event}
        product={product}
        session={session}
        backTo={backTo}
        onRecordLink={onRecordLink}
        headingRef={headingRef}
      />
    </PageFrame>
  )
}

interface ProductBodyProps {
  eventId: string
  event: TastingEvent
  product: Product
  session: Session
  backTo: string
  onRecordLink: (e: MouseEvent<HTMLElement>) => void
  headingRef: Ref<HTMLHeadingElement>
}

function ProductBody({ eventId, event, product, session, backTo, onRecordLink, headingRef }: ProductBodyProps) {
  const t = copy.detail
  const pairing = pickPairing(event.pairing, product)
  const shop = getShopLinks(product.shop, event.utmCampaign)
  const onShop = () => {
    // 클릭 기록은 큐에 넣기만 한다. 실패해도 새 탭 이동은 그대로
    try {
      logClick(eventId, product.id, 'shop')
    } catch {
      // 기록 실패는 무시
    }
  }

  return (
    <article>
      <header className="detail-head">
        <h1 ref={headingRef} tabIndex={-1} className="text-display font-normal text-ink outline-none">
          <span className="sr-only">{product.symbol} </span>
          {product.nameKo}
        </h1>
        <p lang="en" className="mt-2 font-en text-meta-en font-light text-muted wdth-en">
          {product.nameEn}
        </p>
        <p className="mt-4 flex items-baseline gap-3 text-body-sm text-brown">
          <span aria-hidden="true" className="h-px w-origin-rule flex-none self-center bg-line-2" />
          {product.origin}
        </p>
        <p className="mt-8 text-lead text-ink">{product.tagline}</p>
      </header>

      <Section title={t.sections.producer}>
        <p className="text-body leading-story text-text">{product.story}</p>
        <p className="mt-4 text-label text-muted">{product.producer}</p>
      </Section>

      {product.metrics.length > 0 ? (
        <Section title={t.sections.metrics}>
          <dl>
            {product.metrics.map((m) => (
              <div key={m.label} className="grid grid-cols-metric gap-3 border-b border-line py-4 first:pt-1">
                <dt className="pt-1 text-label text-muted">{m.label}</dt>
                <dd className="m-0 min-w-0 font-en text-metric text-ink wdth-en">
                  {m.value}
                  {m.note ? <small className="mt-1 block font-ko text-caption text-muted">{m.note}</small> : null}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      ) : null}

      {/* 어울리는 음식 (확정 시안 pairing/b.html): 핵심 수치와 같은 2열. 오늘 코스 → 괘선 → 집에서(한 단계 낮춤) */}
      <Section title={t.sections.pairing}>
        {pairing.course || pairing.home ? (
          <dl>
            {pairing.course ? (
              <div className="grid grid-cols-metric items-baseline gap-3">
                <dt className="text-label text-muted">{t.pairingRows.course}</dt>
                <dd className="m-0 min-w-0 text-heading-sm font-normal leading-pairing text-text">{pairing.course}</dd>
              </div>
            ) : null}
            {pairing.home ? (
              <div
                className={`grid grid-cols-metric items-baseline gap-3 ${pairing.course ? 'mt-4 border-t border-line pt-4' : ''}`}
              >
                <dt className="text-label text-muted">{t.pairingRows.home}</dt>
                <dd className="m-0 min-w-0 text-body-sm text-muted">{pairing.home}</dd>
              </div>
            ) : null}
          </dl>
        ) : (
          <p className="text-body text-muted">{t.noPairing}</p>
        )}
      </Section>

      {/* 집에서 해볼 요리 (P1): 회차 JSON에 있을 때만 */}
      {pairing.recipe ? (
        <Section title={t.sections.recipe}>
          <p className="text-heading-sm font-normal leading-pairing text-text">{pairing.recipe}</p>
        </Section>
      ) : null}

      <Section title={t.sections.myRecord}>
        {/* 쓰기 잠금이면 "기록 고치기", "이 병 기록하기"를 두지 않는다 (5.14). 닫기는 그대로 시음 순서로 */}
        <RecordSummary
          record={session.records[product.id]}
          editTo={isSessionWriteLocked(event, session) ? null : backTo}
          onEdit={onRecordLink}
        />
      </Section>

      <div className="mt-8">
        {/* 기본 링크 용량이 있으면(트로피코 500ml) 버튼 오른쪽 ↗ 앞에 muted로 (decisions.md 2026-12-02) */}
        <LineButton href={shop.primary.url} onClick={onShop} meta={shop.primary.label ?? undefined}>
          {t.buy}
        </LineButton>
        {shop.extra.length > 0 ? (
          <div className="mt-1 flex flex-wrap gap-x-6">
            {shop.extra.map((link) => (
              <ExternalTextLink key={link.idx} href={link.url} onClick={onShop}>
                {fillCopy(t.buyOption, { label: link.label ?? '' })}
              </ExternalTextLink>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  )
}

interface DetailPagerProps {
  eventId: string
  prev: Product | undefined
  next: Product | undefined
  /** 시음 순서에서 온 표시를 이어 붙인다 (닫기가 뒤로 가기로 동작하도록) */
  state: unknown
}

const PAGER_CELL =
  'flex min-h-pager-h min-w-0 items-center gap-2 px-gutter text-body-sm no-underline fx-state'

/**
 * 이전/다음 바 (5.13): 하단 고정 2칸 64px + safe-area, 칸 사이 1px line. "← ② 이전" / "다음 ④ →"
 * 끝에서는 "처음 병", "마지막 병" + 비활성(dim), 화살표 없음. 이동은 replace
 */
function DetailPager({ eventId, prev, next, state }: DetailPagerProps) {
  const nav = copy.detail.nav
  return (
    <nav
      aria-label={nav.label}
      className="detail-pager fixed inset-x-0 bottom-0 z-20 mx-auto grid max-w-page grid-cols-2 border-t border-line bg-bg pb-(--safe-b) focus-inset"
    >
      {prev ? (
        <Link
          to={productPath(eventId, prev.id)}
          replace
          state={state}
          aria-label={fillCopy(nav.prevSr, { symbol: prev.symbol, name: prev.nameKo })}
          className={`group ${PAGER_CELL} text-text hover:text-ink active:bg-bg-2`}
        >
          <Arrow kind="prev" className="text-muted" />
          <PagerMark symbol={prev.symbol} />
          {nav.prev}
        </Link>
      ) : (
        // 끝 칸은 이동이 아니라 화살표를 두지 않는다 (화살표는 이동에만, 5.11)
        <button type="button" disabled aria-label={nav.prevNoneSr} className={`${PAGER_CELL} cursor-default text-dim`}>
          {nav.first}
        </button>
      )}
      {next ? (
        <Link
          to={productPath(eventId, next.id)}
          replace
          state={state}
          aria-label={fillCopy(nav.nextSr, { symbol: next.symbol, name: next.nameKo })}
          className={`group ${PAGER_CELL} justify-end text-text hover:text-ink active:bg-bg-2`}
        >
          {nav.next}
          <PagerMark symbol={next.symbol} />
          <Arrow kind="next" className="text-muted" />
        </Link>
      ) : (
        <button
          type="button"
          disabled
          aria-label={nav.nextNoneSr}
          className={`${PAGER_CELL} cursor-default justify-end text-dim`}
        >
          {nav.last}
        </button>
      )}
    </nav>
  )
}

/** 이동 바의 기호: mark-md(원문자는 1.25배) ink */
function PagerMark({ symbol }: { symbol: string }) {
  return (
    <span
      aria-hidden="true"
      className={`font-mark text-ink ${isCircledSymbol(symbol) ? 'text-mark-md-circled' : 'text-mark-md'}`}
    >
      {symbol}
    </span>
  )
}
