import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { logCardClick } from '../../api/index.ts'
import {
  buildNextEventUrl,
  copy,
  fillCopy,
  type Product,
  type ProductId,
  type Rating,
  type TastingEvent,
} from '../../content/index.ts'
import { isMotionReduced, scrollBehavior } from '../../lib/motion.ts'
import type { TastingRecords } from '../../lib/record.ts'
import {
  buildShareData,
  buildShareText,
  CARD_BUSY_DELAY_MS,
  cardFileName,
  chooseCardEntrance,
  DEVELOP_DELAY_MS,
  detectInAppBrowser,
  formatCardDate,
  formatCardHost,
  getCardScrollDelta,
  getCardTagPool,
  isCardDeveloped,
  isShareAvailable,
  kakaoOpenExternalUrl,
  markCardDeveloped,
  PICK_SCROLL_DELAY_MS,
  runShare,
  type CardEntrance,
  type DevelopedStorage,
} from '../../lib/tasteCard.ts'
import { Arrow } from '../Arrow.tsx'
import { ExternalTextLink, RecordLink } from '../Buttons.tsx'
import { drawTasteCard } from './drawTasteCard.ts'

/*
 * 취향 카드 영역 (P2, 선택 4 A안, DESIGN.md 5.16, 7.4 연출 포인트 4)
 * - 4:5 프레임 안에 Canvas로 만든 PNG 미리보기(<img alt>). 아직 안 고르면 빈 무대와 안내, 그리는 중 300ms가 넘으면 "만드는 중",
 *   실패하면 "카드를 만들지 못했어요." + "다시 만들기"(고른 병은 유지)
 * - 저장: a[download](blob 주소). 공유: navigator.share가 있으면 버튼, 파일 공유가 되면 PNG + 문구, 아니면 문구만. 취소는 조용히
 * - 카카오톡, 네이버 인앱: 다운로드가 막히는 경우가 많아 저장 버튼 대신 길게 눌러 저장 안내(미리보기를 data URL로)
 * - 처음 만들어지는 카드 한 번만 현상(vp-card-developed:<회차>). 움직임 줄이기, ?static이면 바로 최종 상태
 * - blob 주소는 새 카드로 바꿀 때와 화면을 떠날 때 돌려준다
 */

/** 고른 순간 (HomePick이 남긴다). 같은 병의 카드를 그릴 때만 쓴다 */
export interface PickMoment {
  productId: ProductId
  /** 처음 고름(이전에 고른 병 없음): 카드 쪽으로 내린다 */
  first: boolean
  /** performance.now() */
  at: number
}

/** 고른 순간 기록을 만든다 (HomePick의 클릭 처리에서) */
export function createPickMoment(productId: ProductId, first: boolean): PickMoment {
  return { productId, first, at: performance.now() }
}

/** 고른 순간으로 보는 시간. 이보다 오래된 기록은 쓰지 않는다 (StrictMode의 두 번 실행에도 같은 값을 쓰게 지우지 않는다) */
const MOMENT_TTL_MS = 2000

interface CardView {
  productId: ProductId
  /** blob 주소 (저장용, 돌려줄 대상) */
  url: string
  /** 미리보기 주소: 인앱은 data URL, 그 밖은 url */
  src: string
  blob: Blob
  alt: string
  entrance: CardEntrance
  /** 바뀔 때마다 새 img로 (연출 다시 시작) */
  key: number
}

/** 그리기 결과. key는 그린 내용(제품, 태그, 선호)과 다시 만들기 횟수. 지금 key와 같을 때만 준비 완료 또는 실패로 본다 */
interface DrawResult {
  key: string
  ok: boolean
}

interface ActStatus {
  /** 이 카드에 대한 안내만 보인다 (카드가 바뀌면 지운 것으로) */
  key: string
  text: string
  tone: 'muted' | 'warn'
}

function developedStorage(): DevelopedStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('card-data-url'))
    reader.readAsDataURL(blob)
  })
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)))
}

export function TasteCard({
  eventId,
  event,
  products,
  records,
  pick,
  moment,
}: {
  eventId: string
  event: TastingEvent
  products: Product[]
  records: TastingRecords
  /** 카드 주인공 (getActiveHomePick). 없으면 빈 무대 */
  pick: ProductId | null
  moment: MutableRefObject<PickMoment | null>
}) {
  const t = copy.records.card
  const [view, setView] = useState<CardView | null>(null)
  const [result, setResult] = useState<DrawResult | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [status, setStatus] = useState<ActStatus | null>(null)
  const [attempt, setAttempt] = useState(0)
  const viewRef = useRef<CardView | null>(null)
  const keyRef = useRef(0)
  const frameRef = useRef<HTMLElement>(null)
  const actsRef = useRef<HTMLDivElement>(null)
  // 기기 환경은 처음 한 번만 본다
  const [inApp] = useState(() => (typeof navigator === 'undefined' ? null : detectInAppBrowser(navigator.userAgent)))
  const [canShare] = useState(() => (typeof navigator === 'undefined' ? false : isShareAvailable(navigator)))

  const product = pick ? products.find((p) => p.id === pick) : undefined
  const tagPool = product ? getCardTagPool(event.groups, records, product.id) : []
  const ratings: Partial<Record<ProductId, Rating>> = {}
  for (const id of event.order) {
    const r = records[id]?.rating
    if (r !== undefined) ratings[id] = r
  }
  // 카드 내용이 바뀌는 값만 묶어 다시 그릴지 정한다
  const contentKey = product ? `${product.id}|${tagPool.map((g) => g.join('+')).join(',')}|${event.order.map((id) => ratings[id] ?? '').join('')}` : ''
  const nextUrl = buildNextEventUrl(event)
  const drawKey = `${contentKey}#${attempt}`

  const replaceView = (next: CardView | null) => {
    const prev = viewRef.current
    viewRef.current = next
    setView(next)
    // 이미 디코드된 이미지는 주소를 돌려줘도 화면에 남는다. 새 img가 들어간 뒤라 안전
    if (prev && prev.url !== next?.url) URL.revokeObjectURL(prev.url)
  }

  // 화면을 떠나면 blob 주소를 돌려준다
  useEffect(
    () => () => {
      if (viewRef.current) URL.revokeObjectURL(viewRef.current.url)
      viewRef.current = null
    },
    [],
  )

  useEffect(() => {
    // 고른 병이 없으면 빈 무대 (화면은 pick으로 판단해 이전 카드를 보이지 않는다)
    if (!product) return
    let cancelled = false
    const reduced = isMotionReduced()
    const m = moment.current
    const fresh = m && m.productId === product.id && performance.now() - m.at < MOMENT_TTL_MS ? m : null
    const hadImage = viewRef.current !== null
    // 그리기가 300ms를 넘을 때만 "카드를 만드는 중" (서체를 처음 받을 때). 그 전에는 빈 무대만. 바꾸는 중에는 이전 카드를 둔다
    const busyTimer = hadImage ? undefined : setTimeout(() => setBusyKey(drawKey), CARD_BUSY_DELAY_MS)

    // 처음 고를 때: 병에 빛이 오르는 것을 잠깐 보인 뒤 카드와 버튼이 하단 탭 위 16px에 들어오게 내린다 (5.6과 같은 방식)
    let scrollTimer: ReturnType<typeof setTimeout> | undefined
    if (fresh?.first) {
      scrollTimer = setTimeout(
        () => {
          const frame = frameRef.current
          if (!frame) return
          const tabH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tab-h')) || 64
          const below = (actsRef.current?.getBoundingClientRect().bottom ?? frame.getBoundingClientRect().bottom + 72) -
            frame.getBoundingClientRect().bottom
          const delta = getCardScrollDelta(frame.getBoundingClientRect().bottom, below, window.innerHeight, tabH)
          if (delta > 0) window.scrollBy({ top: delta, behavior: scrollBehavior() })
        },
        reduced ? 0 : PICK_SCROLL_DELAY_MS,
      )
    }

    const name = product.nameKo
    const run = async () => {
      const out = await drawTasteCard({
        pick: product,
        products,
        ratings,
        tagPool,
        label: copy.records.pick.title,
        footLine1: `${formatCardDate(event.startsAt)}  ${event.venue.name}`,
        footLine2: formatCardHost(event.nextEvent.url),
        logo: { src: copy.brand.logo.onDark, width: copy.brand.logo.width, height: copy.brand.logo.height },
      })
      if (cancelled) return
      clearTimeout(busyTimer)
      const url = URL.createObjectURL(out.blob)
      let src = url
      try {
        if (inApp) src = await blobToDataUrl(out.blob)
        const storage = developedStorage()
        const entrance = chooseCardEntrance({ developed: isCardDeveloped(storage, eventId), hadImage, reduced })
        // 미리 디코드해 두면 img를 넣는 순간 바로 보인다 (현상 첫 프레임에 빈 칸 없음)
        const probe = new Image()
        probe.src = src
        await probe.decode().catch(() => undefined)
        // 현상: 고른 병의 빛(t-lamp)이 오르는 동안 기다린다. 만드는 중 표시는 내린다(일부러 기다리는 시간)
        if (entrance === 'develop' && fresh) {
          if (!cancelled) setBusyKey(null)
          await wait(DEVELOP_DELAY_MS - (performance.now() - fresh.at))
        }
        if (cancelled) {
          URL.revokeObjectURL(url)
          return
        }
        markCardDeveloped(storage, eventId)
        keyRef.current += 1
        replaceView({
          productId: product.id,
          url,
          src,
          blob: out.blob,
          alt: fillCopy(t.alt, { symbol: product.symbol, name, sentence: out.sentence }).trim(),
          entrance,
          key: keyRef.current,
        })
        setBusyKey(null)
        setResult({ key: drawKey, ok: true })
      } catch (error) {
        URL.revokeObjectURL(url)
        throw error
      }
    }
    run().catch(() => {
      if (cancelled) return
      clearTimeout(busyTimer)
      // 이미지나 서체를 받지 못했거나 Canvas를 쓸 수 없을 때: 고른 병은 그대로 두고 다시 만들기
      replaceView(null)
      setBusyKey(null)
      setResult({ key: drawKey, ok: false })
    })
    return () => {
      cancelled = true
      clearTimeout(busyTimer)
      clearTimeout(scrollTimer)
    }
    // drawKey가 product, tagPool, ratings, 다시 만들기를 대신한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawKey, eventId])

  const done = result?.key === drawKey
  const failed = done && !result.ok
  const ready = done && result.ok && view !== null
  const busy = !done && busyKey === drawKey
  const shownStatus = status?.key === drawKey ? status : null

  const onSave = () => {
    if (!ready) return
    const a = document.createElement('a')
    a.href = view.url
    a.download = cardFileName(eventId, view.productId)
    document.body.appendChild(a)
    a.click()
    a.remove()
    try {
      logCardClick(eventId, 'card_save')
    } catch {
      // 기록 실패는 무시
    }
    setStatus({ key: drawKey, text: t.saved, tone: 'muted' })
  }

  const onShare = async () => {
    if (!ready || !product) return
    const file = new File([view.blob], cardFileName(eventId, view.productId), { type: 'image/png' })
    const text = buildShareText(fillCopy(t.shareText, { name: product.nameKo }), event.nextEvent.label, nextUrl)
    const outcome = await runShare(() => navigator.share(buildShareData(navigator, file, text)))
    if (outcome === 'shared') {
      // 공유 성공만 기록한다 (취소, 실패는 기록하지 않음. decisions.md 2026-12-03)
      try {
        logCardClick(eventId, 'card_share')
      } catch {
        // 기록 실패는 무시
      }
      setStatus(null)
      return
    }
    setStatus(
      outcome === 'cancelled'
        ? { key: drawKey, text: t.shareCancel, tone: 'muted' }
        : { key: drawKey, text: t.shareFail, tone: 'warn' },
    )
  }

  const showSave = !inApp
  const showShare = canShare
  const cols = Number(showSave) + Number(showShare)

  return (
    <section aria-labelledby="card-title" className="mt-8">
      <h2 id="card-title" className="sr-only">
        {t.title}
      </h2>
      <figure ref={frameRef} className="card-frame m-0">
        {pick && view ? (
          <img
            key={view.key}
            src={view.src}
            alt={view.alt}
            width={1080}
            height={1350}
            draggable={false}
            className={view.entrance === 'develop' ? 'card-develop' : view.entrance === 'swap' ? 'card-swap' : undefined}
            onAnimationEnd={() => {
              if (viewRef.current && viewRef.current.entrance !== 'none') {
                const settled = { ...viewRef.current, entrance: 'none' as const }
                viewRef.current = settled
                setView(settled)
              }
            }}
          />
        ) : null}
        {!pick ? (
          <div className="card-msg" data-stage="">
            <p className="m-0">{t.empty}</p>
          </div>
        ) : failed ? (
          <div className="card-msg" data-stage="" data-tone="text">
            <p role="status" className="m-0">
              {t.error}
            </p>
            <RecordLink onClick={() => setAttempt((n) => n + 1)} className="card-retry mt-2">
              {t.retry}
            </RecordLink>
          </div>
        ) : !view ? (
          <div className="card-msg" data-stage="">
            {busy ? (
              <p role="status" className="card-busy m-0 flex items-center gap-2 text-caption">
                <span aria-hidden="true" className="card-busy-dot size-dot-sm flex-none rounded-dot fx-breathe" />
                {t.busy}
              </p>
            ) : null}
          </div>
        ) : null}
      </figure>

      {pick ? (
        <>
          {inApp ? (
            <div className="mt-4">
              <p className="text-body-sm text-text">{t.hold}</p>
              {inApp === 'kakao' ? (
                <a
                  href={kakaoOpenExternalUrl(typeof location === 'undefined' ? '' : location.href)}
                  className="group inline-flex min-h-touch items-center gap-2 text-label text-text no-underline link-rule"
                >
                  <span>{t.openExternal}</span>
                  <Arrow kind="external" />
                </a>
              ) : null}
            </div>
          ) : null}
          {cols > 0 ? (
            <div ref={actsRef} className={`mt-4 grid gap-2 ${cols === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {showSave ? (
                <CardButton onClick={onSave} disabled={!ready}>
                  {t.save}
                </CardButton>
              ) : null}
              {showShare ? (
                <CardButton onClick={() => void onShare()} disabled={!ready}>
                  {t.share}
                </CardButton>
              ) : null}
            </div>
          ) : null}
          <p role="status" className={`card-status mt-2 text-label ${shownStatus?.tone === 'warn' ? 'text-warn' : 'text-muted'}`}>
            {shownStatus?.text ?? ''}
          </p>
        </>
      ) : null}

      <div className="mt-2">
        <ExternalTextLink href={nextUrl}>{event.nextEvent.label}</ExternalTextLink>
      </div>
      {pick ? <p className="text-caption text-muted">{t.note}</p> : null}
    </section>
  )
}

/**
 * 저장, 공유: 선 버튼(button-line) 56px, 다른 선 버튼과 같은 왼쪽 정렬(12/3). 준비 전에는 aria-disabled dim 글자 (포커스는 남는다)
 * 비활성에도 선은 line-2 그대로 (line은 장식 괘선 전용, 2.3). 비활성은 글자로 보인다
 */
function CardButton({ children, onClick, disabled }: { children: string; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      aria-disabled={disabled || undefined}
      onClick={onClick}
      className="flex min-h-touch-lg items-center justify-start border border-line-2 px-5 text-left text-body font-medium tracking-button text-ink fx-press hover:border-text hover:bg-wash-1 active:bg-wash-2 aria-disabled:cursor-default aria-disabled:border-line-2 aria-disabled:bg-transparent aria-disabled:text-dim"
    >
      {children}
    </button>
  )
}
