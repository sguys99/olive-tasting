import { copy, fillCopy, RATING_OPTIONS, tasting, type Product, type ProductId } from '../content/index.ts'
import { tastingPath } from '../lib/paths.ts'
import type { GroupResultView, ProductResultView, ResultsViewModel } from '../lib/resultsView.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { RecordLink } from './Buttons.tsx'
import { Section } from './Section.tsx'
import { LoadingState } from './States.tsx'

/*
 * 오늘의 결과 그리기 (basic-plan 4.4, DESIGN.md 5.14)
 * TODO(확정 필요): 선택 3(결과 시각화) 전 임시 표시. 토큰만 쓴 글자 목록이며, 선택 뒤 이 컴포넌트만 바꾼다
 * - 데이터와 상태는 모두 props 하나(view, lib/resultsView.ts buildResultsView)로 받는다. 조회, 갱신, 잠금 판단은 하지 않는다
 * - 처음 공개되는 묶음은 data-reveal로 표시만 한다 (공개 연출은 선택 3에서, DESIGN.md 7.4)
 */

export interface ResultsViewProps {
  eventId: string
  products: readonly Product[]
  view: ResultsViewModel
}

/** 상위 태그, 메모를 몇 개까지 보일지 (임시) */
const TOP_TAGS = 3
const TOP_MEMOS = 3

export function ResultsView({ eventId, products, view }: ResultsViewProps) {
  const t = copy.results
  const byId = new Map(products.map((p) => [p.id, p]))
  const meta = [
    view.participants !== null ? fillCopy(t.participants, { count: String(view.participants) }) : null,
    view.updatedAtLabel ? fillCopy(t.updatedAt, { time: view.updatedAtLabel }) : null,
  ].filter((s) => s !== null)

  return (
    <>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-body-sm text-muted">
        {meta.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
      {view.loading ? <LoadingState className="mt-4" /> : null}
      {/* 이전 값은 그대로 두고 한 줄로만 알린다 (5.14) */}
      <p role="status" className="mt-2 text-caption text-muted">
        {view.error ? t.error : ''}
      </p>

      {view.groups.map((group) => (
        <GroupBlock key={group.group} eventId={eventId} group={group} byId={byId} />
      ))}

      <Section title={t.favorite.title}>
        <Favorite eventId={eventId} view={view} byId={byId} />
      </Section>
    </>
  )
}

function GroupBlock({
  eventId,
  group,
  byId,
}: {
  eventId: string
  group: GroupResultView
  byId: ReadonlyMap<ProductId, Product>
}) {
  const t = copy.results
  return (
    <Section title={tasting.groupLabels[group.group]}>
      <div data-reveal={group.reveal ? '' : undefined}>
        {group.phase === 'locked' ? (
          <div className="flex flex-col items-start">
            <p className="text-body-sm text-dim">{t.locked[group.group]}</p>
            {group.nextProductId ? (
              <RecordLink to={tastingPath(eventId, group.nextProductId)}>{t.locked.action}</RecordLink>
            ) : null}
          </div>
        ) : group.phase === 'waiting' ? (
          <LoadingState label={t.syncing} />
        ) : group.phase === 'open' ? (
          <ul>
            {group.products.map((p) => {
              const product = byId.get(p.productId)
              return product ? <ProductBlock key={p.productId} product={product} result={p} /> : null
            })}
          </ul>
        ) : null}
      </div>
    </Section>
  )
}

function ProductBlock({ product, result }: { product: Product; result: ProductResultView }) {
  const t = copy.results
  const mineLabel = RATING_OPTIONS.find((o) => o.value === result.mine)?.label
  return (
    <li className="border-t border-line pt-6 pb-8 first:border-t-0 first:pt-0 last:pb-0">
      <h3 className="flex items-baseline gap-3 text-title text-ink">
        <span className={`flex-none font-mark ${isCircledSymbol(product.symbol) ? 'text-mark-md-circled' : 'text-mark-md'}`}>
          {product.symbol}
        </span>
        {product.nameKo}
      </h3>
      <p className="mt-1 text-caption text-muted">
        {fillCopy(t.responses, { count: String(result.responses) })}
        {mineLabel ? ` / ${t.mine} ${mineLabel}` : ''}
      </p>

      {result.responses === 0 ? (
        <p className="mt-3 text-body-sm text-muted">{t.noResponses}</p>
      ) : (
        <>
          <dl aria-label={t.distribution} className="mt-3 grid grid-cols-3 border-y border-line">
            {RATING_OPTIONS.map((option) => {
              const count = result.counts[String(option.value) as '3' | '2' | '1']
              const mine = result.mine === option.value
              return (
                <div key={option.value} className="flex min-h-touch items-baseline justify-center gap-2 py-3">
                  <dt className={`text-body-sm ${mine ? 'text-ink' : 'text-muted'}`}>{option.label}</dt>
                  <dd className={`m-0 font-en text-numeral wdth-num ${count > 0 ? 'text-ink' : 'text-muted'}`}>{count}</dd>
                </div>
              )
            })}
          </dl>

          <p className="mt-4 text-body-sm text-muted">{t.tags}</p>
          <p className="mt-1 text-body-sm text-text">
            {result.tags.length > 0
              ? result.tags
                  .slice(0, TOP_TAGS)
                  .map((tag) => `${tag.tag} ${tag.count}`)
                  .join(', ')
              : t.noTags}
          </p>

          <p className="mt-4 text-body-sm text-muted">{t.memos}</p>
          {result.memos.length > 0 ? (
            <ul className="mt-1">
              {result.memos.slice(0, TOP_MEMOS).map((memo, i) => (
                <li key={i} className="text-body-sm text-text">
                  {memo}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-body-sm text-muted">{t.noMemos}</p>
          )}
        </>
      )}
    </li>
  )
}

function Favorite({
  eventId,
  view,
  byId,
}: {
  eventId: string
  view: ResultsViewModel
  byId: ReadonlyMap<ProductId, Product>
}) {
  const t = copy.results
  const { favorite } = view
  if (favorite.kind === 'locked') {
    const next = view.groups.find((g) => g.nextProductId)?.nextProductId
    return (
      <div className="flex flex-col items-start">
        <p className="text-body-sm text-dim">{t.favorite.locked}</p>
        {next ? <RecordLink to={tastingPath(eventId, next)}>{t.locked.action}</RecordLink> : null}
      </div>
    )
  }
  if (favorite.kind === 'waiting') return <LoadingState label={t.syncing} />
  if (favorite.kind === 'loading') return null
  if (favorite.kind === 'none') return <p className="text-body-sm text-muted">{t.favorite.none}</p>
  const product = byId.get(favorite.productId)
  if (!product) return null
  return (
    <div>
      <p className="flex items-baseline gap-3 text-title text-ink">
        <span className={`flex-none font-mark ${isCircledSymbol(product.symbol) ? 'text-mark-md-circled' : 'text-mark-md'}`}>
          {product.symbol}
        </span>
        {product.nameKo}
      </p>
      <p className="mt-1 text-caption text-muted">{t.favorite.note}</p>
    </div>
  )
}
