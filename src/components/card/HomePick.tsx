import { useRef, useState, type KeyboardEvent } from 'react'
import { logClick, updateHomePick, type Session } from '../../api/index.ts'
import {
  assetUrl,
  copy,
  fillCopy,
  RATING_OPTIONS,
  type Product,
  type ProductId,
  type Rating,
  type TastingEvent,
} from '../../content/index.ts'
import { getShopLinks } from '../../lib/detail.ts'
import { getActiveHomePick, getHomePickState, isAllRated } from '../../lib/homePick.ts'
import { isSessionWriteLocked } from '../../lib/lock.ts'
import { isCircledSymbol } from '../../lib/symbol.ts'
import { getFirstUnratedId, getPickHintId, getShelfArrowTarget, getShelfFocusId, josaEulReul } from '../../lib/tasteCard.ts'
import { tastingPath } from '../../lib/paths.ts'
import { ExternalTextLink, RecordLink, SrLabel } from '../Buttons.tsx'
import { showToast } from '../toast.ts'
import { createPickMoment, TasteCard, type PickMoment } from './TasteCard.tsx'

/*
 * 집에서도 즐기고 싶은 한 병 (P2, 선택 4 A안 "한 병의 초상", DESIGN.md 5.16)
 * - 내 기록 머리 아래. 6병 선반에서 한 병을 누르면 그 병에만 빛이 오르고, 바로 아래에서 그 병이 주인공인 카드가 만들어진다
 * - 상태는 src/lib/homePick.ts getHomePickState(수신 동의 행과 같은 언어): 등록 실패면 없음, 쓰기 잠금이면 고른 병만 보이고
 *   바꿀 수 없음(카드 저장, 공유는 된다), 6종 기록 전이면 잠긴 선반 + 이어서 기록하기, 서버 거부면 안내 자리에 warn
 * - 고르면 updateHomePick이 기기에 바로 반영하고 서버에는 큐로 보낸다. 저장 상태는 상단 바(5.9)가 맡는다
 */

const RATING_LABEL = new Map<Rating, string>(RATING_OPTIONS.map((o) => [o.value, o.label]))

export function HomePick({
  eventId,
  event,
  products,
  session,
}: {
  eventId: string
  event: TastingEvent
  products: Product[]
  session: Session
}) {
  const t = copy.records.pick
  const order = event.order
  const state = getHomePickState(order, session, isSessionWriteLocked(event, session))
  const shelfRef = useRef<HTMLDivElement>(null)
  // 고른 순간 (카드가 처음 현상될 때 빛이 오르는 시간을 맞추고, 처음 고를 때만 카드 쪽으로 내린다)
  const moment = useRef<PickMoment | null>(null)
  // 이 화면에서 방금 고른 병: 고른 순간 status가 짧은 문장 하나만 읽게 한다 (들어올 때 이미 고른 병은 읽지 않는다)
  const [chosen, setChosen] = useState<ProductId | null>(null)

  if (state.kind === 'hidden') return null

  const records = session.records
  const allRated = isAllRated(order, records)
  const interactive = state.kind === 'open'
  // 빛이 고이는 병: 고를 수 있거나, 잠겼어도 6종을 모두 기록한 경우의 고른 병. 6종 기록 전에는 모두 불 꺼짐
  const lit = state.kind === 'open' || (state.kind === 'locked' && allRated) ? state.pick : null
  const hint = interactive && !state.pick ? getPickHintId(order, records) : null
  const active = getActiveHomePick(order, session)
  const byId = new Map(products.map((p) => [p.id, p]))
  const dim = !allRated

  const choose = (id: ProductId) => {
    if (!interactive || id === state.pick) return
    const first = state.pick === null
    const out = updateHomePick(eventId, id)
    if (!out.ok) {
      showToast(out.error === 'write_locked' ? t.closed : copy.ui.toast.generic)
      return
    }
    moment.current = createPickMoment(id, first)
    setChosen(id)
  }

  const focusSlot = (id: ProductId) => {
    shelfRef.current?.querySelector<HTMLButtonElement>(`[data-id="${CSS.escape(id)}"]`)?.focus()
  }

  // 라디오 그룹 (8장): 화살표로 옮기며 고른다. 로빙 tabindex
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id
    if (!id) return
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      choose(id)
      return
    }
    const next = getShelfArrowTarget(order, id, e.key)
    if (!next) return
    e.preventDefault()
    choose(next)
    focusSlot(next)
  }

  let note = <p className="mt-2 text-label text-muted">{t.note}</p>
  if (state.kind === 'waiting') note = <p className="mt-2 text-label text-muted">{t.locked}</p>
  else if (state.kind === 'locked') note = <p className="mt-2 text-label text-muted">{t.closed}</p>
  else if (state.rejected) note = <p className="mt-2 text-label text-warn">{t.rejected}</p>

  const focusId = getShelfFocusId(order, state.pick, hint)
  const next = state.kind === 'waiting' ? getFirstUnratedId(order, records) : null
  const nextProduct = next ? byId.get(next) : undefined
  const chosenProduct = chosen !== null && chosen === lit ? byId.get(chosen) : undefined
  let status = ''
  if (state.kind === 'open' && state.rejected) status = t.rejected
  else if (chosenProduct) {
    status = fillCopy(t.picked, {
      symbol: chosenProduct.symbol,
      name: chosenProduct.nameKo,
      josa: josaEulReul(chosenProduct.nameKo),
    })
  }

  return (
    <>
      <section aria-labelledby="pick-title" className="mt-10 border-t border-line pt-5">
        <h2 id="pick-title" className={`text-title font-normal ${dim ? 'text-dim' : 'text-ink'}`}>
          {t.title}
        </h2>
        {note}
        {/* 고른 병과 서버가 되돌린 이유를 짧게 읽어 준다 (선반 상태 변화만으로는 알 수 없다). 아래 고른 병 줄은 읽기 영역이 아니다 */}
        <p role="status" className="sr-only">
          {status}
        </p>

        {interactive ? (
          <div
            ref={shelfRef}
            role="radiogroup"
            aria-labelledby="pick-title"
            onKeyDown={onKeyDown}
            className="pick-shelf mt-6"
          >
            {products.map((p, i) => (
              <ShelfSlot
                key={p.id}
                product={p}
                rating={records[p.id]?.rating}
                sep={i > 0 && products[i - 1]?.group !== p.group}
                lit={p.id === lit}
                hint={p.id === hint}
                interactive
                focusable={p.id === focusId}
                onSelect={() => choose(p.id)}
              />
            ))}
          </div>
        ) : (
          <ul className="pick-shelf mt-6" data-off="">
            {products.map((p, i) => (
              <ShelfSlot
                key={p.id}
                product={p}
                rating={records[p.id]?.rating}
                sep={i > 0 && products[i - 1]?.group !== p.group}
                lit={p.id === lit}
                hint={false}
                interactive={false}
              />
            ))}
          </ul>
        )}

        {allRated ? <Legend /> : null}

        {state.kind === 'waiting' && nextProduct ? (
          <RecordLink to={tastingPath(eventId, nextProduct.id)} arrow className="mt-4">
            <SrLabel sr={`, ${fillCopy(copy.results.locked.actionFrom, { symbol: nextProduct.symbol, name: nextProduct.nameKo })}`}>
              {copy.results.locked.action}
            </SrLabel>
          </RecordLink>
        ) : null}

        {allRated && (interactive || lit) ? (
          <div className="pick-picked mt-4">
            {lit && byId.get(lit) ? (
              <PickedRow eventId={eventId} event={event} product={byId.get(lit) as Product} />
            ) : (
              <PickPrompt
                hint={hint ? byId.get(hint) : undefined}
                onChoose={(id) => {
                  choose(id)
                  focusSlot(id)
                }}
              />
            )}
          </div>
        ) : null}
      </section>

      {allRated && (interactive || active) ? (
        <TasteCard eventId={eventId} event={event} products={products} records={records} pick={active} moment={moment} />
      ) : null}
    </>
  )
}

/** 선반 한 칸: 병(80px) + 기호 칸. 고른 병만 원래 밝기와 바닥 빛, 기호 아래 선호 밑선 */
function ShelfSlot({
  product,
  rating,
  sep,
  lit,
  hint,
  interactive,
  focusable = false,
  onSelect,
}: {
  product: Product
  rating: Rating | undefined
  sep: boolean
  lit: boolean
  hint: boolean
  interactive: boolean
  focusable?: boolean
  onSelect?: () => void
}) {
  const label = `${product.symbol} ${product.nameKo}, ${
    rating !== undefined ? (RATING_LABEL.get(rating) ?? '') : copy.results.locked.notRecorded
  }`
  const inner = (
    <>
      <span className="pick-stand">
        <img
          src={assetUrl(product.image.src)}
          width={product.image.width}
          height={product.image.height}
          alt=""
          decoding="async"
          draggable={false}
        />
      </span>
      <span aria-hidden="true" className={`pick-mark font-mark ${isCircledSymbol(product.symbol) ? 'text-mark-sm-circled' : 'text-mark-sm'}`}>
        {product.symbol}
      </span>
    </>
  )
  const common = {
    className: 'pick-slot',
    'data-pref': rating ?? '',
    'data-lit': lit ? '' : undefined,
    'data-hint': hint ? '' : undefined,
  }
  return (
    <>
      {sep ? interactive ? <span aria-hidden="true" className="pick-sep" /> : <li aria-hidden="true" className="pick-sep" /> : null}
      {interactive ? (
        <button
          type="button"
          role="radio"
          aria-checked={lit}
          aria-label={label}
          tabIndex={focusable ? 0 : -1}
          data-id={product.id}
          onClick={onSelect}
          {...common}
        >
          {inner}
        </button>
      ) : (
        <li {...common}>
          {inner}
          <span className="sr-only">{label}</span>
        </li>
      )}
    </>
  )
}

/** 밑선 범례: 선반 아래 오른쪽 (선호는 병마다 읽기 이름이 맡아 읽지 않는다) */
function Legend() {
  return (
    <ul aria-hidden="true" className="pick-legend mt-3 flex justify-end gap-4 text-caption text-muted">
      {RATING_OPTIONS.map((o) => (
        <li key={o.value} className="flex items-center gap-2">
          <i className="pick-legend-mark" data-pref={o.value} />
          {o.label}
        </li>
      ))}
    </ul>
  )
}

/** 고른 병 줄: 기호 + 제품명, 오른쪽 자사몰 링크(새 탭, 클릭 기록 shop). 좁으면 두 줄 */
function PickedRow({ eventId, event, product }: { eventId: string; event: TastingEvent; product: Product }) {
  const shop = getShopLinks(product.shop, event.utmCampaign)
  const links = [shop.primary, ...shop.extra]
  const srSuffix = fillCopy(copy.records.itemSr, { symbol: product.symbol, name: product.nameKo })
  const onShop = () => {
    try {
      logClick(eventId, product.id, 'shop')
    } catch {
      // 기록 실패는 무시. 새 탭 이동은 그대로
    }
  }
  return (
    <div className="flex min-h-touch flex-wrap items-center justify-between gap-x-4">
      <p className="flex items-baseline gap-3 text-input-lg text-ink">
        <span aria-hidden="true" className={`flex-none font-mark ${isCircledSymbol(product.symbol) ? 'text-mark-sm-circled' : 'text-mark-sm'}`}>
          {product.symbol}
        </span>
        <span className="sr-only">{product.symbol} </span>
        {product.nameKo}
      </p>
      <div className="flex flex-wrap gap-x-6">
        {links.map((link) => (
          <ExternalTextLink key={link.idx} href={link.url} srSuffix={srSuffix} onClick={onShop}>
            {link.label ? fillCopy(copy.detail.buyOption, { label: link.label }) : copy.detail.buy}
          </ExternalTextLink>
        ))}
      </div>
    </div>
  )
}

/** 아직 고르지 않음: 매우 좋음 첫 병을 권하는 한 줄 + "이 병으로 고르기". 권할 병이 없으면 "한 병을 골라 주세요." */
function PickPrompt({ hint, onChoose }: { hint: Product | undefined; onChoose: (id: ProductId) => void }) {
  const t = copy.records.pick
  if (!hint) return <p className="flex min-h-touch items-center text-label text-muted">{t.none}</p>
  return (
    <div>
      <p className="text-label text-muted">{fillCopy(t.hint, { symbol: hint.symbol, name: hint.nameKo })}</p>
      <RecordLink onClick={() => onChoose(hint.id)} className="mt-2">
        <SrLabel sr={fillCopy(copy.records.itemSr, { symbol: hint.symbol, name: hint.nameKo })}>{t.choose}</SrLabel>
      </RecordLink>
    </div>
  )
}
