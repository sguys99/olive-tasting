import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router'
import { Arrow } from '../components/Arrow.tsx'
import { BottomTab } from '../components/BottomTab.tsx'
import { RecordLink, SrLabel, TextLink } from '../components/Buttons.tsx'
import { FinishRecords } from '../components/FinishRecords.tsx'
import { PageFrame } from '../components/PageFrame.tsx'
import { ProductStage } from '../components/ProductStage.tsx'
import { ProgressCount, SymbolRail } from '../components/Progress.tsx'
import { FlavorTagPicker, MemoField, RatingPicker } from '../components/RecordInputs.tsx'
import { SaveStatusView } from '../components/SaveStatus.tsx'
import { useEntryNotice, useRegistrationNotice } from '../components/session.ts'
import { EmptyState } from '../components/States.tsx'
import { showToast } from '../components/toast.ts'
import { TastingTopBar } from '../components/TopBars.tsx'
import { useConnectionNotice } from '../components/useConnectionNotice.ts'
import { useImeText } from '../components/useImeText.ts'
import { useKeyboardInset } from '../components/useKeyboardInset.ts'
import { recordChangeMessage, useTastingRecords, type TastingRecordsState } from '../components/useTastingRecords.ts'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import { fetchResults, type Session } from '../api/index.ts'
import {
  copy,
  fillCopy,
  getFlavorTags,
  getProducts,
  tasting,
  type FlavorTag,
  type Product,
  type Rating,
  type TastingEvent,
} from '../content/index.ts'
import { getNewlyUnlocked, getUnlockedGroups } from '../lib/lock.ts'
import { clearDetailReturn, DETAIL_FROM_TASTING, peekDetailReturn } from '../lib/detail.ts'
import { isMotionReduced, readTimeToken, scrollBehavior } from '../lib/motion.ts'
import { eventPath, productPath, TASTING_PRODUCT_PARAM } from '../lib/paths.ts'
import { getProgress, type TastingRecord } from '../lib/record.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { isTagsFull } from '../lib/tastingInput.ts'
import {
  completionNotice,
  groupResultsLink,
  isNearIndex,
  memoCounter,
  pickStartIndex,
  revealLimitTop,
  revealScrollDelta,
  visibleSaveState,
} from '../lib/tastingFlow.ts'
import { MEMO_MAX, TAGS_MAX } from '../lib/validate.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 오늘의 시음 순서 (basic-plan 4.2, DESIGN.md 5.2~5.10, 7.3, 7.4, 선택 2 A안 design/mockups/record/a.html)
 * - 두 묶음(① ② ③ / A B C)을 한 줄 가로 트랙에 놓고 한 번에 한 병만 비춘다. 좌우로 넘기거나 레일, "다음"으로 이동
 * - 선호를 고르면 그 자리에서 향미와 메모 칸이 열리고(grid-rows), 첫 선호 뒤에는 메모 아래 안내까지 자동 스크롤
 * - 지금 보는 병은 주소 ?p=<제품 ID>에 남긴다(replace). 새로고침, 상세에서 돌아올 때 같은 병을 연다
 * - 입력은 useTastingRecords가 세션에 먼저 반영하고 큐가 보낸다. 화면을 떠나면(상세, 결과, 내 기록) 모아 둔 저장을 바로 보낸다
 * - 레일은 아직 서버에 가지 않은 병을 절반 밑선으로 보여 주고, 마지막 병 "다음" 자리에는 "기록 마치기"를 둔다 (12/2 저장 개선)
 * - 묶음 결과가 열리면 그 묶음 마지막 병(③)의 "다음 A" 줄 아래에 "오일 결과 보기 →" (12/2 결정, tastingFlow groupResultsLink)
 */

/** 병이 바뀔 때 이만큼 넘게 내려가 있으면 맨 위로 올린다 (7.4) */
const SCROLL_TOP_AFTER = 60
/** 자동 스크롤: 메모 아래 안내가 하단 탭 위 16px 안에 (5.6) */
const REVEAL_GAP = 16
/** 슬라이드가 이만큼 보이면 현재 병 (7.4) */
const CURRENT_RATIO = 0.6
/** 레일, "다음"으로 부드럽게 넘기는 동안 지나가는 병을 현재로 잡지 않는다. 스크롤이 끝나지 않을 때의 안전 시간 */
const PROGRAMMATIC_SCROLL_MS = 900

export function Tasting() {
  const { eventId = '' } = useParams()
  const records = useTastingRecords(eventId)
  useRegistrationNotice(records.session)
  useEntryNotice()
  const products = useMemo(() => getProducts(eventId), [eventId])

  if (!records.event || !products) return <EventNotFound />
  // 입장 전이면 메인(입장)으로
  if (!records.session) return <Navigate to={eventPath(eventId)} replace />

  return (
    <TastingScreen
      eventId={eventId}
      event={records.event}
      products={products}
      session={records.session}
      records={records}
    />
  )
}

interface TastingScreenProps {
  eventId: string
  event: TastingEvent
  products: Product[]
  session: Session
  records: TastingRecordsState
}

function TastingScreen({ eventId, event, products, session, records: r }: TastingScreenProps) {
  useDocumentTitle(copy.tasting.listLabel)
  useConnectionNotice()
  // 키보드가 열리면 <html data-keyboard="open">: 하단 탭을 숨기고 토스트를 키보드 위로 (components.css)
  const keyboard = useKeyboardInset()
  // 화면이 줄어드는 인앱 브라우저(WebView adjustResize)에서 메모 칸이 키보드 뒤에 남지 않게. 이미 보이면 움직이지 않는다
  useEffect(() => {
    if (!keyboard.open) return
    const active = document.activeElement
    if (active instanceof HTMLElement) active.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() })
  }, [keyboard.open])

  const [params, setParams] = useSearchParams()
  // 상세에서 돌아왔으면 상세에서 마지막으로 본 병(이전/다음으로 바꾼 병)을 ?p보다 먼저 연다 (lib/detail.ts)
  const [start] = useState(() =>
    pickStartIndex(event.order, r.checked, peekDetailReturn(eventId) ?? params.get(TASTING_PRODUCT_PARAM)),
  )
  useEffect(() => clearDetailReturn(eventId), [eventId])
  const [current, setCurrent] = useState(start)
  const currentRef = useRef(start)
  const trackRef = useRef<HTMLDivElement>(null)
  const slideRefs = useRef<(HTMLElement | null)[]>([])
  const lampRefs = useRef<(HTMLSpanElement | null)[]>([])
  const scrollTarget = useRef<number | null>(null)
  const scrollTargetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const currentProduct = products[current] ?? products[0]
  const currentId = currentProduct?.id

  // 처음 열 병으로 바로 (첫 페인트 전, 움직임 없이)
  useLayoutEffect(() => {
    const track = trackRef.current
    const slide = slideRefs.current[start]
    if (track && slide) track.scrollLeft = slide.offsetLeft
  }, [start])

  // 지금 보는 병을 주소에 남긴다. 기록이 쌓이지 않게 replace
  useEffect(() => {
    if (!currentId || params.get(TASTING_PRODUCT_PARAM) === currentId) return
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set(TASTING_PRODUCT_PARAM, currentId)
        return next
      },
      { replace: true },
    )
  }, [currentId, params, setParams])

  // 화면을 떠날 때(상세, 결과, 내 기록) 모아 보내기 창에서 기다리는 저장을 바로 보낸다
  const { flush } = r
  useEffect(() => () => flush(), [flush])

  const show = (index: number) => {
    if (index === currentRef.current) return
    // 넘기기 전 병의 기다리는 기록을 바로 보낸다 (모으기 대기 없이. 조합 중인 메모는 조합이 끝난 뒤 따로 간다)
    const leaving = products[currentRef.current]
    if (leaving) r.flushProduct(leaving.id)
    currentRef.current = index
    setCurrent(index)
    if (window.scrollY > SCROLL_TOP_AFTER) window.scrollTo({ top: 0, behavior: scrollBehavior() })
  }

  const onSlideVisible = useEffectEvent((index: number) => {
    const target = scrollTarget.current
    if (target !== null) {
      if (index !== target) return
      scrollTarget.current = null
    }
    show(index)
  })

  // 60% 이상 보이는 슬라이드가 현재 병 (7.4)
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio < CURRENT_RATIO) continue
          const index = Number((entry.target as HTMLElement).dataset.index)
          if (Number.isInteger(index)) onSlideVisible(index)
        }
      },
      { root: track, threshold: [CURRENT_RATIO] },
    )
    for (const slide of slideRefs.current) if (slide) io.observe(slide)
    return () => {
      io.disconnect()
      clearTimeout(scrollTargetTimer.current)
    }
  }, [])

  /** 레일 탭, "다음": 트랙을 그 병으로 넘긴다 (smooth, 움직임 줄이기는 즉시) */
  const goTo = (index: number) => {
    const track = trackRef.current
    const slide = slideRefs.current[index]
    if (!track || !slide) return
    const behavior = scrollBehavior()
    if (behavior === 'smooth') {
      scrollTarget.current = index
      clearTimeout(scrollTargetTimer.current)
      scrollTargetTimer.current = setTimeout(() => {
        scrollTarget.current = null
      }, PROGRAMMATIC_SCROLL_MS)
    }
    track.scrollTo({ left: slide.offsetLeft, behavior })
    show(index)
  }

  /** 병 플레어 (7.3): 고를 때마다 다시 재생. 움직임 줄이기에서는 최종 상태(원래 밝기)와 같으므로 건너뛴다 */
  const flare = (index: number) => {
    const el = lampRefs.current[index]
    if (!el || isMotionReduced()) return
    el.classList.remove('fx-flare')
    el.getBoundingClientRect()
    el.classList.add('fx-flare')
    el.addEventListener('animationend', () => el.classList.remove('fx-flare'), { once: true })
  }

  // 예약된 자동 스크롤 취소 (화면을 떠날 때)
  const revealCancel = useRef<(() => void) | null>(null)
  useEffect(() => () => revealCancel.current?.(), [])

  /**
   * 첫 선호 뒤 메모 아래 안내까지 보이게 (5.6). 향미, 메모 칸이 다 열린 뒤(t-open) 잰다. 토스트가 떠 있으면 토스트 위 16px까지
   * 기다리는 동안 화면을 만지면(다음 병으로 넘기기, 스크롤, 태그 등) 사용자의 손을 따르고 예약을 취소한다
   */
  const reveal = (index: number) => {
    revealCancel.current?.()
    const run = () => {
      const note = slideRefs.current[index]?.querySelector('[data-memo-note]')
      if (!note) return
      const tab = document.querySelector('[data-tabbar]')
      const toast = document.querySelector('[data-toast-region] > *')
      const limit = revealLimitTop(
        tab ? tab.getBoundingClientRect().top : window.innerHeight,
        toast ? toast.getBoundingClientRect().top : null,
      )
      const delta = revealScrollDelta(note.getBoundingClientRect().bottom, limit, REVEAL_GAP)
      if (delta > 0) window.scrollBy({ top: delta, behavior: scrollBehavior() })
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    let frame = 0
    const cancel = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener('pointerdown', cancel, true)
      if (revealCancel.current === cancel) revealCancel.current = null
    }
    const fire = () => {
      cancel()
      run()
    }
    // 선호를 고른 탭의 pointerdown은 이미 지났다 (click에서 부름). 이후의 터치만 잡는다
    window.addEventListener('pointerdown', cancel, true)
    revealCancel.current = cancel
    if (isMotionReduced()) frame = requestAnimationFrame(fire)
    else timer = setTimeout(fire, readTimeToken('--t-open', 320) + 20)
  }

  /** 결과로 가기 (12/2 결정): 남은 기록을 모두 보내고(flushAll, 기다리지 않음) 결과 화면으로. 묶음 결과 링크와 결과 열림 토스트가 같이 쓴다 */
  const resultsTarget = { to: eventPath(eventId, 'results'), onSelect: () => void r.flushAll() }

  const onRate = (product: Product, index: number, rating: Rating) => {
    if (r.writeLocked) {
      showToast(copy.tasting.writeLocked)
      return
    }
    const firstPick = r.getRecord(product.id).rating === undefined
    const out = r.setRating(product.id, rating)
    const message = recordChangeMessage(out)
    if (message) showToast(message)
    if (!out.ok || !out.changed) return
    flare(index)
    if (firstPick) reveal(index)
    // 이번 선택으로 결과가 열렸거나 모두 기록했으면 한 번 알린다
    const nextRecords = { ...session.records, [product.id]: out.record }
    const newlyUnlocked = getNewlyUnlocked(r.unlocked, getUnlockedGroups(event, nextRecords))
    // 결과가 새로 열리면 저장이 끝난 뒤 미리 받아 둔다 (결과 탭을 누르면 기다리지 않고 바로 그림)
    if (newlyUnlocked.length) void fetchResults(eventId)
    const notice = completionNotice(
      newlyUnlocked,
      r.progress,
      getProgress(event, nextRecords),
    )
    if (notice?.kind === 'unlocked') {
      showToast(copy.tasting.unlocked[notice.group], { label: copy.tasting.unlocked.action, ...resultsTarget })
    }
    else if (notice?.kind === 'allDone') showToast(fillCopy(copy.tasting.allDone, { total: String(r.progress.total) }))
  }

  const onTag = (product: Product, tag: FlavorTag) => {
    if (r.writeLocked) {
      showToast(copy.tasting.writeLocked)
      return
    }
    const message = recordChangeMessage(r.toggleTag(product.id, tag))
    if (message) showToast(message)
  }

  const onMemo = (product: Product, memo: string) => {
    const message = recordChangeMessage(r.setMemo(product.id, memo))
    if (message) showToast(message)
    // 조합 중에 병을 넘겼다면 조합이 끝난 지금 바로 보낸다 (이미 떠난 병은 더 입력하지 않는다)
    if (product.id !== products[currentRef.current]?.id) r.flushProduct(product.id)
  }

  /** "오일 결과 보기 →"와 결과 열림 토스트의 "결과 보기 →": 남은 기록을 백오프 없이 지금 보내고(기다리지 않음) 결과로 간다. 결과 조회가 전송이 끝나길 기다린 뒤 묻는다 */
  const resultsLink = (product: Product) => {
    const group = groupResultsLink(event, product.id, r.unlocked)
    if (!group) return undefined
    return (
      <div className="flex justify-end">
        <RecordLink to={resultsTarget.to} onClick={resultsTarget.onSelect} arrow>
          {copy.tasting.resultsLink[group]}
        </RecordLink>
      </div>
    )
  }

  const failed = session.registration === 'failed'
  const saveState = visibleSaveState(r.saveStatus.state, session)

  return (
    <PageFrame
      gutter={false}
      mainLabel={copy.tasting.listLabel}
      bottomSpace="tab"
      bottom={<BottomTab eventId={eventId} current="tasting" resultsUnlocked={r.unlocked} />}
      topBar={
        <TastingTopBar
          groupLabel={currentProduct ? tasting.groupLabelsEn[currentProduct.group] : ''}
          rail={
            <SymbolRail
              products={products}
              recorded={r.checked}
              currentId={currentId ?? ''}
              onSelect={(id) => goTo(event.order.indexOf(id))}
              pending={r.pendingProductIds}
              sending={saveState === 'saving'}
            />
          }
          progress={<ProgressCount done={r.progress.done} total={r.progress.total} />}
          status={<SaveStatusView state={saveState} />}
        />
      }
    >
      {/* 화면 제목(h1): 보이는 제목은 병마다 h2라 읽기 전용으로 둔다 */}
      <h1 className="sr-only">{copy.tasting.listLabel}</h1>
      {failed ? (
        <EmptyState
          className="border-b border-line px-gutter pt-4 pb-2"
          message={session.joinError === 'write_locked' ? copy.entry.closed : copy.ui.session.expired}
          action={<RecordLink to={eventPath(eventId)}>{copy.ui.session.reenter}</RecordLink>}
        />
      ) : null}
      <div ref={trackRef} className="tasting-track">
        {products.map((product, i) => (
          <TastingSlide
            key={product.id}
            eventId={eventId}
            product={product}
            index={i}
            next={products[i + 1]}
            record={r.getRecord(product.id)}
            lit={i === current}
            near={isNearIndex(i, current)}
            eager={isNearIndex(i, start)}
            locked={r.writeLocked}
            slideRef={(el) => {
              slideRefs.current[i] = el
            }}
            lampRef={(el) => {
              lampRefs.current[i] = el
            }}
            onRate={(rating) => onRate(product, i, rating)}
            onTag={(tag) => onTag(product, tag)}
            onMemo={(memo) => onMemo(product, memo)}
            onNext={() => goTo(i + 1)}
            resultsLink={resultsLink(product)}
            // 마지막 병: "다음" 자리에 기록 마치기. 기록 기간이 끝났으면 보낼 것이 없으므로 "마지막 병" 그대로
            renderFooter={
              i === products.length - 1 && !r.writeLocked
                ? () => (
                    <FinishRecords
                      eventId={eventId}
                      products={products}
                      checked={r.checked}
                      pending={r.pendingProductIds}
                      registration={session.registration}
                      flushAll={r.flushAll}
                      onGoto={goTo}
                    />
                  )
                : undefined
            }
          />
        ))}
      </div>
    </PageFrame>
  )
}

interface TastingSlideProps {
  eventId: string
  product: Product
  index: number
  next: Product | undefined
  record: TastingRecord
  /** 지금 비추는 병 */
  lit: boolean
  /** 현재 병과 이웃. 밝기 전환을 이 병들에만 둔다 */
  near: boolean
  eager: boolean
  /** 쓰기 잠금 (기록 기간 끝) */
  locked: boolean
  slideRef: (el: HTMLElement | null) => void
  lampRef: (el: HTMLSpanElement | null) => void
  onRate: (rating: Rating) => void
  onTag: (tag: FlavorTag) => void
  onMemo: (memo: string) => void
  onNext: () => void
  /** "다음" 줄을 대신 그린다 (마지막 병의 기록 마치기) */
  renderFooter?: () => ReactNode
  /** "다음" 줄 아래 한 줄 (묶음 결과 링크) */
  resultsLink?: ReactNode
}

/** 한 병의 기록 카드: 무대 → 제품명과 한 줄 소개, 제품 보기 → 선호 → (열림) 향미, 메모 → 위치와 다음 병 */
function TastingSlide({
  eventId,
  product,
  index,
  next,
  record,
  lit,
  near,
  eager,
  locked,
  slideRef,
  lampRef,
  onRate,
  onTag,
  onMemo,
  onNext,
  renderFooter,
  resultsLink,
}: TastingSlideProps) {
  const t = copy.tasting
  const rated = record.rating !== undefined
  const memo = useImeText({ value: record.memo, onCommit: onMemo })
  const headingId = `pn-${product.id}`
  const tagsId = `tags-${product.id}`
  const nav = copy.detail.nav

  return (
    <section
      ref={slideRef}
      data-index={index}
      data-lit={lit || undefined}
      data-near={near || undefined}
      aria-labelledby={headingId}
      className="tasting-slide"
    >
      <ProductStage product={product} rating={record.rating} lampRef={lampRef} eager={eager} />
      <div className="slide-copy">
        <div className="mt-2 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id={headingId} className="text-title text-ink">
              <span className="sr-only">{product.symbol} </span>
              {product.nameKo}
            </h2>
            <p className="mt-2 text-body-sm text-muted">{product.tagline}</p>
          </div>
          <TextLink to={productPath(eventId, product.id)} state={DETAIL_FROM_TASTING}>
            <SrLabel sr={fillCopy(t.viewProductSr, { symbol: product.symbol, name: product.nameKo })}>{t.viewProduct}</SrLabel>
          </TextLink>
        </div>

        <div className="mt-6">
          <RatingPicker
            label={fillCopy(t.ratingSr, { symbol: product.symbol })}
            value={record.rating}
            locked={locked}
            onPick={onRate}
          />
        </div>
        {rated ? null : <p className="mt-2 text-caption text-muted">{locked ? copy.ui.writeLocked : t.hint}</p>}

        <div className="fx-open" data-open={rated}>
          {/* 좌우 8px 여유: 닫힘용 overflow: hidden이 태그 포커스 링을 자르지 않게 */}
          <div inert={!rated} className="-mx-2 px-2">
            <div className="pt-5">
              <FlavorTagPicker
                id={tagsId}
                title={t.tags.title}
                count={fillCopy(t.tags.count, { count: String(record.tags.length) })}
                options={getFlavorTags(product.group)}
                selected={record.tags}
                full={isTagsFull(record.tags, TAGS_MAX)}
                locked={locked}
                onToggle={onTag}
              />
              <div className="mt-5">
                <MemoField
                  id={`memo-${product.id}`}
                  label={t.memo.label}
                  counter={fillCopy(t.memo.count, { count: String(memoCounter(memo.length, MEMO_MAX)) })}
                  placeholder={t.memo.placeholder}
                  note={t.memo.note}
                  inputProps={memo.inputProps}
                  readOnly={locked}
                />
              </div>
            </div>
          </div>
        </div>

        {renderFooter ? (
          renderFooter()
        ) : (
          // 위치 숫자는 두지 않는다: 위 진행률(기록 수)과 같은 n/6 모양이라 헷갈리고, 레일이 현재 병을 보인다 (12/3)
          <div className="mt-6 flex items-center justify-end gap-3 text-label text-muted">
            {next ? (
              <button
                type="button"
                onClick={onNext}
                aria-label={fillCopy(nav.nextSr, { symbol: next.symbol, name: next.nameKo })}
                className="group inline-flex min-h-touch items-center gap-2 text-body-sm text-text fx-state hover:text-ink"
              >
                {nav.next}
                <span
                  aria-hidden="true"
                  className={`font-mark text-ink ${isCircledSymbol(next.symbol) ? 'text-mark-sm-circled' : 'text-mark-sm'}`}
                >
                  {next.symbol}
                </span>
                <Arrow kind="next" />
              </button>
            ) : (
              <span className="text-body-sm">{nav.last}</span>
            )}
          </div>
        )}
        {/* 마지막 병에는 오지 않는다 (groupResultsLink) */}
        {resultsLink}
      </div>
    </section>
  )
}
