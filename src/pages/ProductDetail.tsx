import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type Ref } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { logClick, type Session } from '../api/index.ts'
import { Arrow } from '../components/Arrow.tsx'
import { LineButton, RecordLink } from '../components/Buttons.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { ProductStage } from '../components/ProductStage.tsx'
import { useRegistrationNotice, useSession } from '../components/session.ts'
import { DetailTopBar } from '../components/TopBars.tsx'
import {
  copy,
  fillCopy,
  getEvent,
  getProducts,
  RATING_OPTIONS,
  tasting,
  type Product,
  type ProductId,
  type TastingEvent,
} from '../content/index.ts'
import {
  closeDetailAction,
  getDetailNeighbors,
  getShopLinks,
  isFromTasting,
  pickPairing,
  rememberDetailReturn,
  type ShopLinkUrl,
} from '../lib/detail.ts'
import { eventPath, productPath, tastingPath } from '../lib/paths.ts'
import { isChecked } from '../lib/record.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 제품 상세 (basic-plan 4.3, DESIGN.md 5.2, 5.5, 5.11, 5.13, 7.4, 확정 시안 b.html #v-detail)
 * - 순서: 무대 → 제품명 → 영문명 → 산지 → 특징 한 줄 → 생산자와 산지, 핵심 수치, 어울리는 음식, 내 기록 → 구매 버튼
 * - 카드, 배지, 아이콘 없이 위쪽 1px 괘선과 여백으로만 구획한다
 * - 닫기, "기록 고치기"는 시음 순서의 그 병으로. 시음 순서에서 왔으면 뒤로 가기(기록이 쌓이지 않음), 아니면 replace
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

  if (!event || !products || !product) return <EventNotFound />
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

function DetailScreen({ eventId, event, products, product, session }: DetailScreenProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const fromTasting = isFromTasting(location.state)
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

  // 닫기 대신 기기 뒤로 가기를 눌러도 지금 병의 시음 순서가 열리게 남겨 둔다
  useEffect(() => {
    if (fromTasting) rememberDetailReturn(eventId, product.id)
  }, [fromTasting, eventId, product.id])

  const close = () => {
    const action = closeDetailAction(location.state, backTo)
    if (action.kind === 'back') void navigate(-1)
    else void navigate(action.to, { replace: action.replace })
  }

  const onRecordLink = (e: MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    close()
  }

  return (
    <PageFrame
      bottomSpace="pager"
      bottom={<DetailPager eventId={eventId} prev={prev} next={next} state={location.state} />}
      topBar={
        <DetailTopBar
          closeTo={backTo}
          onClose={close}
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

      <Section title={t.sections.pairing}>
        {pairing.text ? (
          <p className="text-heading-sm font-normal leading-pairing text-text">{pairing.text}</p>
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
        <MyRecord session={session} productId={product.id} backTo={backTo} onRecordLink={onRecordLink} />
      </Section>

      <div className="mt-8">
        <LineButton href={shop.primary.url} onClick={onShop}>
          {t.buy}
        </LineButton>
        {shop.extra.length > 0 ? (
          <div className="mt-1 flex flex-wrap gap-x-6">
            {shop.extra.map((link) => (
              <ShopOptionLink key={link.idx} link={link} onClick={onShop} />
            ))}
          </div>
        ) : null}
      </div>
    </article>
  )
}

/** 섹션: 위 40px, 1px line 괘선, 안쪽 위 20px, 소제목 body-sm 500 muted(아래 16px) */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="mt-10 border-t border-line pt-5">
      <h2 id={id} className="mb-4 text-body-sm font-medium text-muted">
        {title}
      </h2>
      {children}
    </section>
  )
}

interface MyRecordProps {
  session: Session
  productId: ProductId
  backTo: string
  onRecordLink: (e: MouseEvent<HTMLElement>) => void
}

/** 내 기록 요약: gold 점 + 선호, 태그(쉼표), 메모(왼쪽 선 들여쓰기), "기록 고치기". 기록 없음은 한 줄 + "이 병 기록하기" */
function MyRecord({ session, productId, backTo, onRecordLink }: MyRecordProps) {
  const t = copy.detail
  const record = session.records[productId]
  if (!record || !isChecked(record)) {
    return (
      <div className="grid gap-3">
        <p className="text-body-sm text-muted">{t.noRecord}</p>
        <RecordLink to={backTo} onClick={onRecordLink}>
          {t.recordAction}
        </RecordLink>
      </div>
    )
  }
  const label = RATING_OPTIONS.find((o) => o.value === record.rating)?.label
  const memo = record.memo.trim()
  return (
    <div className="grid gap-3">
      <p className="flex items-center gap-3 text-input-lg text-ink">
        <span aria-hidden="true" className="size-dot flex-none rounded-dot bg-gold" />
        {label}
      </p>
      {record.tags.length > 0 ? <p className="text-body-sm text-text">{record.tags.join(', ')}</p> : null}
      {memo ? <p className="border-l border-line-2 pl-4 text-body text-text">{memo}</p> : null}
      {record.tags.length === 0 && !memo ? <p className="text-body-sm text-muted">{t.noTagsMemo}</p> : null}
      <RecordLink to={backTo} onClick={onRecordLink}>
        {t.editAction}
      </RecordLink>
    </div>
  )
}

/** 보조 구매 링크 (예: 트로피코 100ml): 텍스트 링크 크기, 새 탭 ↗ */
function ShopOptionLink({ link, onClick }: { link: ShopLinkUrl; onClick: () => void }) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener"
      onClick={onClick}
      className="group inline-flex min-h-touch items-center gap-2 text-label text-text no-underline link-rule"
    >
      <span>
        {fillCopy(copy.detail.buyOption, { label: link.label ?? '' })}
        <span className="sr-only">{copy.ui.newTabSr}</span>
      </span>
      <Arrow kind="external" />
    </a>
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
 * 끝에서는 "처음 병", "마지막 병" + 비활성(dim). 이동은 replace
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
        <button type="button" disabled aria-label={nav.prevNoneSr} className={`${PAGER_CELL} cursor-default text-dim`}>
          <Arrow kind="prev" />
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
          <Arrow kind="next" />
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
