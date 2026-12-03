import { Fragment, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  assetUrl,
  copy,
  fillCopy,
  RATING_OPTIONS,
  tasting,
  type Product,
  type ProductId,
} from '../content/index.ts'
import { tastingPath } from '../lib/paths.ts'
import type { RatingKey } from '../lib/results.ts'
import { placeLegend } from '../lib/resultsLayout.ts'
import {
  getContinueGroup,
  getEarlyCount,
  shouldShowResponses,
  type GroupResultView,
  type ProductResultView,
  type ResultsViewModel,
} from '../lib/resultsView.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { RecordLink } from './Buttons.tsx'
import { ProductStage } from './ProductStage.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'
import { useBarReveal, type BarReveal } from './useBarReveal.ts'

/*
 * 오늘의 결과 그리기 (DESIGN.md 5.14, 5.15, 7.4): 선택 3 A안 "한 장 목록" (design/mockups/results/a.html)
 * - 순서: 머리 → 오늘의 최애(6종 열림) → 올리브오일 → 발사믹 → 최애 잠김 줄(6종 미완). 한 번의 세로 스크롤로 열린 병을 비교한다
 * - 병 블록: 왼쪽 작은 병 96px + 기호와 이름, "n명 기록"(참여 인원보다 적을 때만), 선호 막대 한 줄과 칸 아래 이름표, 향미 상위 3개, 메모 2개 + 펼치기
 * - 데이터와 상태는 props 하나(view, lib/resultsView.ts buildResultsView)로 받는다. 조회, 갱신, 잠금 판단은 하지 않는다
 * - 결과 공개 연출은 useBarReveal (병 블록이 화면에 들어올 때 그 병의 막대만)
 */

export interface ResultsViewProps {
  eventId: string
  products: readonly Product[]
  view: ResultsViewModel
  /** 묶음의 공개 연출을 마쳤을 때 (useResults의 onRevealed) */
  onRevealed: (group: GroupResultView['group']) => void
  /** 머리 아래 안내 (등록 실패 등) */
  notice?: ReactNode
  /** 쓰기 잠금 (lib/lock.ts isSessionWriteLocked). 기록으로 가는 "이어서 기록하기"를 두지 않는다 */
  writeLocked: boolean
}

/** 막대 순서: 매우 좋음, 좋음, 보통 (5.6과 같음) */
const RATING_KEYS: readonly RatingKey[] = ['3', '2', '1']
const RATING_LABEL = Object.fromEntries(RATING_OPTIONS.map((o) => [String(o.value), o.label])) as Record<RatingKey, string>
/** 많이 고른 향미 몇 개까지 */
const TOP_TAGS = 3
/** 처음 보이는 메모 수. 나머지는 펼친다 */
const FIRST_MEMOS = 2

/** 문구 틀의 {key}를 React 노드로 채운다 (숫자만 영문 서체로 감쌀 때) */
function fillNodes(template: string, values: Record<string, ReactNode>): ReactNode {
  return template.split(/(\{\w+\})/).map((part, i) => {
    const m = /^\{(\w+)\}$/.exec(part)
    return <Fragment key={i}>{m && m[1] !== undefined && m[1] in values ? values[m[1]] : part}</Fragment>
  })
}

/** 숫자 (meta-en 15px, wdth 85) */
function Num({ value, className = '' }: { value: number; className?: string }) {
  return <span className={`font-en text-meta-en tabular-nums wdth-num ${className}`}>{value}</span>
}

function Mark({ symbol, className = '' }: { symbol: string; className?: string }) {
  return (
    <span className={`flex-none font-mark ${isCircledSymbol(symbol) ? 'text-mark-md-circled' : 'text-mark-md'} ${className}`}>
      {symbol}
    </span>
  )
}

/** 5px 점 숨쉬기 + 글자 (불러오는 중, 서버 반영 대기). 움직임 줄이기에서는 점이 멈춘다 */
function Breathing({ children }: { children: ReactNode }) {
  return (
    <>
      <span aria-hidden="true" className="size-dot-sm flex-none rounded-dot bg-text fx-breathe" />
      {children}
    </>
  )
}

export function ResultsView({ eventId, products, view, onRevealed, notice, writeLocked }: ResultsViewProps) {
  const byId = new Map(products.map((p) => [p.id, p]))
  const reveal = useBarReveal(view.groups, onRevealed)
  const { favorite } = view
  const continueGroup = getContinueGroup(view.groups, writeLocked)

  return (
    <>
      <ResultsHead view={view} />
      {notice}
      {view.loading ? null : (
        <>
          {favorite.kind === 'ready' ? <FavoriteStage view={view} byId={byId} /> : null}
          {favorite.kind === 'none' ? <FavoriteLine text={copy.results.favorite.none} /> : null}
          {view.groups.map((group) =>
            group.phase === 'open' ? (
              <OpenGroup key={group.group} group={group} participants={view.participants} byId={byId} reveal={reveal} />
            ) : group.phase === 'locked' || group.phase === 'waiting' ? (
              <LockedGroup
                key={group.group}
                eventId={eventId}
                group={group}
                byId={byId}
                withLink={group.group === continueGroup}
              />
            ) : (
              <PendingGroup key={group.group} group={group} />
            ),
          )}
          {favorite.kind === 'locked' ? <FavoriteLine text={copy.results.favorite.locked} /> : null}
          {favorite.kind === 'waiting' ? <FavoriteLine text={copy.results.syncing} waiting /> : null}
        </>
      )}
    </>
  )
}

/**
 * 머리 (5.15): 제목 "오늘의 결과"(display 300) + 오른쪽 모드 버튼, 아래 날짜 줄 모양 "12명 참여 ── 20:14 기준"(brown)
 * 집계 시각 자리가 상태 표시를 겸한다: 첫 응답 전 점 숨쉬기 + "불러오는 중", 오류는 이전 값을 두고 아래 줄에 warn (5.14)
 */
function ResultsHead({ view }: { view: ResultsViewModel }) {
  const t = copy.results
  return (
    <header className="results-head">
      <div className="flex items-start justify-between gap-4">
        <h1 className="mt-1 text-display text-ink">{t.title}</h1>
        <ThemeToggle />
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-brown">
        {view.participants !== null ? (
          <>
            <span>{fillNodes(t.participants, { count: <Num value={view.participants} /> })}</span>
            <span aria-hidden="true" className="h-px w-when-rule bg-line-2" />
          </>
        ) : null}
        {/* 불러오는 중만 읽어 준다. 집계 시각은 20초마다 바뀌어 live region에 두지 않는다 */}
        <span role="status" className={view.loading ? 'inline-flex items-center gap-2 text-text' : 'contents'}>
          {view.loading ? <Breathing>{copy.ui.loading}</Breathing> : null}
        </span>
        {!view.loading && view.updatedAtLabel ? (
          <span>
            {fillNodes(t.updatedAt, {
              time: <span className="font-en text-meta-en tabular-nums wdth-num">{view.updatedAtLabel}</span>,
            })}
          </span>
        ) : null}
        {view.error ? (
          <span role="status" className="results-warn inline-flex items-center gap-2 text-warn">
            <span aria-hidden="true" className="size-dot-sm flex-none rounded-dot border border-warn" />
            {t.error}
          </span>
        ) : null}
      </p>
    </header>
  )
}

/** 열린 묶음: 제목(title) + early 안내 + 병 블록 */
function OpenGroup({
  group,
  participants,
  byId,
  reveal,
}: {
  group: GroupResultView
  participants: number | null
  byId: ReadonlyMap<ProductId, Product>
  reveal: BarReveal
}) {
  const headingId = useId()
  const early = getEarlyCount(group.products, participants)
  return (
    <section aria-labelledby={headingId} className="mt-16">
      <h2 id={headingId} className="text-title text-ink">
        {tasting.groupLabels[group.group]}
      </h2>
      {early !== null ? (
        <p className="mt-2 text-label text-muted">{fillNodes(copy.results.early, { count: <Num value={early} /> })}</p>
      ) : null}
      <div className={early !== null ? 'mt-4' : 'mt-5'}>
        {group.products.map((result, i) => {
          const product = byId.get(result.productId)
          return product ? (
            <ProductBlock
              key={result.productId}
              product={product}
              result={result}
              participants={participants}
              reveal={reveal}
              first={i === 0}
            />
          ) : null
        })}
      </div>
    </section>
  )
}

/** 병 블록 (5.15): 위 1px line + 안쪽 위 24px, 블록 사이 24px */
function ProductBlock({
  product,
  result,
  participants,
  reveal,
  first,
}: {
  product: Product
  result: ProductResultView
  participants: number | null
  reveal: BarReveal
  first: boolean
}) {
  const t = copy.results
  const headingId = useId()
  const empty = result.responses === 0
  return (
    <article
      ref={reveal.track(result.productId)}
      data-product-id={result.productId}
      data-bar={empty ? 'none' : undefined}
      aria-labelledby={headingId}
      className={`border-t border-line pt-6 pb-2 ${first ? '' : 'mt-6'}`}
    >
      <div className="grid grid-cols-result items-end gap-x-4">
        <ResultThumb product={product} />
        <div className="min-w-0">
          <h3 id={headingId} className="flex items-baseline gap-2 text-input-lg text-ink">
            <Mark symbol={product.symbol} />
            <span>{product.nameKo}</span>
          </h3>
          {shouldShowResponses(result.responses, participants) ? (
            <p className="mt-1 text-caption text-muted">
              {fillNodes(t.responses, { count: <Num value={result.responses} className="text-text" /> })}
            </p>
          ) : null}
          <div className="mt-4">
            {empty ? (
              <>
                <div aria-hidden="true" className="dist-bar" data-empty="" />
                <p className="mt-2 text-body-sm text-muted">{t.noResponses}</p>
              </>
            ) : (
              <>
                <DistBar result={result} reveal={reveal} />
                <DistLegend product={product} result={result} />
              </>
            )}
          </div>
        </div>
      </div>
      <Facts result={result} />
    </article>
  )
}

/** 작은 병 (6장): 이름이 옆에 있어 장식. off는 잠긴 묶음의 불 꺼진 병 72px */
function ResultThumb({ product, off = false }: { product: Product; off?: boolean }) {
  return (
    <span aria-hidden="true" className="result-thumb" data-off={off ? '' : undefined}>
      <img
        src={assetUrl(product.image.src)}
        width={product.image.width}
        height={product.image.height}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    </span>
  )
}

/** 선호 막대 (5.15): 한 줄, 칸 폭 = 인원 비율. 읽기는 이름표 목록이 맡는다 */
function DistBar({ result, reveal }: { result: ProductResultView; reveal: BarReveal }) {
  const state = reveal.phase(result.productId)
  return (
    <div
      aria-hidden="true"
      className="dist-bar"
      data-reveal={state?.phase}
      style={state?.phase === 'play' ? ({ '--k': state.k } as CSSProperties) : undefined}
      onAnimationEnd={state?.phase === 'play' ? () => reveal.finish(result.productId) : undefined}
    >
      {RATING_KEYS.map((key) => (
        <span
          key={key}
          data-r={key}
          data-zero={result.counts[key] === 0 ? '' : undefined}
          style={{ '--n': result.counts[key] } as CSSProperties}
        />
      ))}
    </div>
  )
}

/**
 * 칸 아래 이름표 (5.15): 이름 + 숫자, 각 칸 시작점에. 겹치면 밀고, 그래도 안 되면 왼쪽부터 차례로(data-flow)
 * 위치는 DOM을 재서 transform으로 (React가 관리하지 않는 style, data 속성만 바꾼다). 첫 배치는 바로, 그 뒤 변화만 t-fast
 * 내 선택: 이 기기에서 기록한 병만, 고른 칸 이름 앞 gold 점 하나
 */
function DistLegend({ product, result }: { product: Product; result: ProductResultView }) {
  const t = copy.results
  const ref = useRef<HTMLOListElement>(null)
  const countsKey = RATING_KEYS.map((k) => result.counts[k]).join(',')

  useLayoutEffect(() => {
    const ol = ref.current
    if (!ol) return
    const counts = countsKey.split(',').map(Number)
    const place = () => {
      if (!ol.isConnected) return
      const items = Array.from(ol.children) as HTMLElement[]
      const xs = placeLegend(
        counts,
        items.map((li) => li.offsetWidth),
        ol.clientWidth,
      )
      if (!xs) {
        ol.setAttribute('data-flow', '')
        items.forEach((li) => (li.style.transform = ''))
        return
      }
      ol.removeAttribute('data-flow')
      items.forEach((li, i) => (li.style.transform = `translateX(${xs[i] ?? 0}px)`))
    }
    place()
    const raf = requestAnimationFrame(() => ol.setAttribute('data-placed', ''))
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    ro?.observe(ol)
    void document.fonts?.ready.then(place)
    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
    }
  }, [countsKey])

  return (
    <ol ref={ref} aria-label={fillCopy(t.distributionOf, { name: product.nameKo })} className="dist-legend text-caption text-muted">
      {RATING_KEYS.map((key) => {
        const mine = result.mine !== null && String(result.mine) === key
        const count = result.counts[key]
        return (
          <li key={key}>
            {/* 점은 이름에 4px로 붙인다. 이름과 숫자 사이는 li gap 8px */}
            <span aria-hidden="true" className="inline-flex items-center gap-(--dist-mine-gap)">
              {mine ? <span className="size-dot flex-none rounded-dot bg-gold" /> : null}
              {RATING_LABEL[key]}
            </span>
            <Num value={count} className={key === '3' ? 'text-ink' : 'text-text'} />
            <span className="sr-only">
              {mine ? `${t.mine}, ` : ''}
              {fillCopy(t.distributionSr, { label: RATING_LABEL[key], count: String(count) })}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** 향미 상위 3개와 메모 (5.15): 병 칸과 같은 두 열. 라벨은 짧은 이름, 읽기 이름은 sr-only */
function Facts({ result }: { result: ProductResultView }) {
  const t = copy.results
  const tags = result.tags.slice(0, TOP_TAGS)
  const memos = result.memos
  if (tags.length === 0 && memos.length === 0) {
    return (
      <dl className="mt-5">
        <div className="grid grid-cols-result gap-x-4">
          <dt className="sr-only">
            {t.tags}, {t.memos}
          </dt>
          <dd className="col-start-2 m-0 text-body-sm leading-fact text-muted">{t.noTagsMemos}</dd>
        </div>
      </dl>
    )
  }
  return (
    <dl className="mt-5">
      <FactRow short={t.tagsShort} label={t.tags}>
        {tags.length > 0 ? (
          <ul className="flex flex-wrap gap-x-4 text-body-sm leading-fact text-text">
            {tags.map((tag) => (
              <li key={tag.tag}>
                <span aria-hidden="true">
                  {tag.tag}
                  <Num value={tag.count} className="ml-1 text-muted" />
                </span>
                <span className="sr-only">{fillCopy(t.tagSr, { tag: tag.tag, count: String(tag.count) })}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm leading-fact text-muted">{t.noTags}</p>
        )}
      </FactRow>
      <FactRow short={t.memosShort} label={t.memos} className="mt-3">
        {memos.length > 0 ? <Memos memos={memos} /> : <p className="text-body-sm leading-fact text-muted">{t.noMemos}</p>}
      </FactRow>
    </dl>
  )
}

function FactRow({
  short,
  label,
  className = '',
  children,
}: {
  short: string
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`grid grid-cols-result gap-x-4 ${className}`}>
      <dt className="text-label leading-fact text-muted">
        <span aria-hidden="true">{short}</span>
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </div>
  )
}

/** 메모: 최신 2개 + 나머지는 "n개 더 보기"로 펼친다 (grid-template-rows, t-open). 닫힌 동안 inert */
function Memos({ memos }: { memos: readonly string[] }) {
  const t = copy.results
  const [open, setOpen] = useState(false)
  const moreId = useId()
  const first = memos.slice(0, FIRST_MEMOS)
  const rest = memos.slice(FIRST_MEMOS)
  return (
    <>
      <ul className="text-body-sm leading-fact text-text">
        {first.map((memo, i) => (
          <li key={i} className={i > 0 ? 'mt-2' : ''}>
            {memo}
          </li>
        ))}
      </ul>
      {rest.length > 0 ? (
        <>
          <div id={moreId} className="fx-open" data-open={open ? '' : 'false'} inert={!open}>
            <div>
              <ul className="text-body-sm leading-fact text-text">
                {rest.map((memo, i) => (
                  <li key={i} className="mt-2">
                    {memo}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={moreId}
            onClick={() => setOpen((v) => !v)}
            className="-mt-1 -mb-3 inline-flex min-h-touch items-center text-label text-text link-rule"
          >
            {open ? t.memoLess : fillCopy(t.memoMore, { count: String(rest.length) })}
          </button>
        </>
      ) : null}
    </>
  )
}

/**
 * 서버 답을 모르는 묶음 (5.14): 이 기기 기준 열렸는데(하단 탭 "오일 열림"과 같은 기준) 받은 값 없이 조회가 실패함
 * 제목은 열린 묶음과 같게 두고, 첫 병 블록 자리(위 1px line + 안쪽 위 24px + 작은 병 높이)에 점 숨쉬기 + "불러오는 중"
 * 응답이 오면 같은 자리에 병 블록과 막대가 들어온다(제목과 첫 괘선은 움직이지 않음). 알림은 머리 오류 줄이 맡아 live region을 두지 않는다
 */
function PendingGroup({ group }: { group: GroupResultView }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="mt-16">
      <h2 id={headingId} className="text-title text-ink">
        {tasting.groupLabels[group.group]}
      </h2>
      <div className="result-pending mt-5 border-t border-line pt-6">
        <p className="inline-flex items-center gap-2 text-label text-text">
          <Breathing>{copy.ui.loading}</Breathing>
        </p>
      </div>
    </section>
  )
}

/**
 * 잠긴 묶음 (5.15): 제목 dim + 조건 부제, 그 묶음 3병을 불 꺼진 무대 값으로, 기호 아래 기록됨 밑선
 * 서버 반영 대기(waiting)는 같은 모양에 부제 자리만 저장 중 표시, 링크 없음 (5.14)
 * "이어서 기록하기 →"는 처음 잠긴 묶음에만, 그 묶음에서 기록하지 않은 첫 병의 시음 순서로. 쓰기 잠금이면 없음 (getContinueGroup)
 */
function LockedGroup({
  eventId,
  group,
  byId,
  withLink,
}: {
  eventId: string
  group: GroupResultView
  byId: ReadonlyMap<ProductId, Product>
  withLink: boolean
}) {
  const t = copy.results
  const headingId = useId()
  const next = group.nextProductId ? byId.get(group.nextProductId) : undefined
  return (
    <section aria-labelledby={headingId} className="mt-16">
      <h2 id={headingId} className="text-title text-dim">
        {tasting.groupLabels[group.group]}
      </h2>
      {group.phase === 'waiting' ? (
        <p role="status" className="mt-2 inline-flex items-center gap-2 text-label text-text">
          <Breathing>{t.syncing}</Breathing>
        </p>
      ) : (
        <p className="mt-2 text-label text-muted">{t.locked[group.group]}</p>
      )}
      <ul className="mt-6 flex gap-8">
        {group.bottles.map(({ productId, recorded }) => {
          const product = byId.get(productId)
          if (!product) return null
          return (
            <li key={productId} className="grid justify-items-center gap-3">
              <ResultThumb product={product} off />
              <Mark
                symbol={product.symbol}
                className={`result-off-mark ${recorded ? 'text-muted' : 'text-dim'}`}
              />
              <span className="sr-only">
                {product.symbol} {product.nameKo}, {recorded ? t.locked.recorded : t.locked.notRecorded}
              </span>
            </li>
          )
        })}
      </ul>
      {withLink && group.phase === 'locked' && next ? (
        <RecordLink to={tastingPath(eventId, next.id)} arrow className="mt-4">
          {t.locked.action}
          <span className="sr-only">
            , {fillCopy(t.locked.actionFrom, { symbol: next.symbol, name: next.nameKo })}
          </span>
        </RecordLink>
      ) : null}
    </section>
  )
}

/**
 * 오늘의 최애 (5.15): 두 묶음이 모두 열렸을 때 맨 위. 시음 순서 무대(288px, 바닥 빛) + "오늘의 최애는 / 제품명" 두 줄
 * 결과 화면에서 빛이 고이는 병은 이 하나뿐. 연출 없음
 */
function FavoriteStage({ view, byId }: { view: ResultsViewModel; byId: ReadonlyMap<ProductId, Product> }) {
  const t = copy.results.favorite
  const headingId = useId()
  if (view.favorite.kind !== 'ready') return null
  const { productId, count, responses } = view.favorite
  const product = byId.get(productId)
  if (!product) return null
  return (
    <section aria-labelledby={headingId} className="mt-8">
      <ProductStage product={product} rating={undefined} variant="favorite" />
      <h2 id={headingId} className="mt-6 text-display text-ink">
        <span className="block">{t.lead}</span>
        <span className="block font-medium">
          <span className="sr-only">{product.symbol} </span>
          {product.nameKo}
        </span>
      </h2>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-2 text-label text-muted">
        <span>{t.note},</span>
        <span>
          {fillNodes(t.count, {
            total: <Num value={responses} />,
            count: <Num value={count} className="text-ink" />,
          })}
        </span>
      </p>
    </section>
  )
}

/** 최애 잠김 줄 (5.15): 위 48px, 1px line + 안쪽 위 24px. "오늘의 최애"(heading-sm dim) + 아래 한 줄 */
function FavoriteLine({ text, waiting = false }: { text: string; waiting?: boolean }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="mt-12 border-t border-line pt-6">
      <h2 id={headingId} className="text-heading-sm text-dim">
        {copy.results.favorite.title}
      </h2>
      {waiting ? (
        <p role="status" className="mt-1 inline-flex items-center gap-2 text-label text-text">
          <Breathing>{text}</Breathing>
        </p>
      ) : (
        <p className="mt-1 text-label text-muted">{text}</p>
      )}
    </section>
  )
}
