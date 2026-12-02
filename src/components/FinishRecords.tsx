import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { getPendingProductIds, type FlushOutcome } from '../api/index.ts'
import { copy, fillCopy, type Product, type ProductId } from '../content/index.ts'
import { finishNotice, finishTone, sameIds, type FinishNotice } from '../lib/finish.ts'
import { eventPath } from '../lib/paths.ts'
import { scrollBehavior } from '../lib/motion.ts'
import { isCircledSymbol } from '../lib/symbol.ts'
import { RecordLink } from './Buttons.tsx'

/*
 * 기록 마치기 (12/2 저장 개선 결정): 마지막 병 기록 영역 끝, 다른 병의 "다음 ② →" 자리
 * - 시음 화면의 하단 고정 자리는 하단 탭이 쓰고, 주요 버튼은 화면당 하나라(5.11) 줄 안의 기록 이동 링크 모양으로 둔다
 *   다른 병에서 "다음"이 놓이는 자리라 흐름의 끝으로 읽히고, 선호 3단계(56px 면)보다 무겁지 않다
 * - 누르면 남은 기록을 모두 지금 보내고(flushAll) 결과를 버튼 아래 한 줄로 알린다. 보내는 중 점과 결과 글자색은 저장 상태(5.9)를 따른다
 * - 결과는 남은 기록이나 기록한 병 수가 바뀌면(새로 고치거나 자동 재전송이 끝나면) 지운다. 그때부터는 상단 저장 상태와 레일이 알린다
 */

type Result = {
  notice: FinishNotice
  /** 결과를 낸 때의 남은 기록과 기록한 병 수. 달라지면 결과를 지운다 */
  pending: ReadonlySet<ProductId>
  done: number
}

export interface FinishRecordsProps {
  eventId: string
  /** 시음 순서대로 */
  products: readonly Product[]
  checked: ReadonlySet<ProductId>
  pending: ReadonlySet<ProductId>
  registration: 'pending' | 'registered' | 'failed'
  flushAll: () => Promise<FlushOutcome>
  /** 아직 기록하지 않은 병으로 이동 (트랙 순서 번호) */
  onGoto: (index: number) => void
  /** 줄 왼쪽의 위치 표시 ("6/6") */
  position: ReactNode
}

export function FinishRecords({
  eventId,
  products,
  checked,
  pending,
  registration,
  flushAll,
  onGoto,
  position,
}: FinishRecordsProps) {
  const f = copy.tasting.finish
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const busy = useRef(false)
  // 보내기를 기다리는 동안 바뀐 기록 수와 등록 상태를 결과 판단에 쓴다
  const latest = useRef({ checked, registration })
  useLayoutEffect(() => {
    latest.current = { checked, registration }
  })

  // 결과 줄은 버튼 아래로 늘어난다. 페이지 끝에서 눌렀다면 하단 탭 뒤에 숨지 않게 보이는 곳까지만 (scroll-padding-bottom)
  const statusRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (result) statusRef.current?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() })
  }, [result])

  // 결과를 낸 뒤 남은 기록이나 기록 수가 바뀌면 결과를 내린다 (렌더 중 상태 맞추기)
  if (result && !sending && (!sameIds(result.pending, pending) || result.done !== checked.size)) setResult(null)

  const finish = async () => {
    if (busy.current) return
    busy.current = true
    setSending(true)
    setResult(null)
    const outcome = await flushAll()
    const { checked: nowChecked, registration: nowRegistration } = latest.current
    const notice = finishNotice(outcome, {
      order: products.map((p) => p.id),
      checked: nowChecked,
      registration: nowRegistration,
      online: navigator.onLine,
    })
    setResult({
      notice,
      pending: getPendingProductIds(eventId),
      done: nowChecked.size,
    })
    setSending(false)
    busy.current = false
  }

  return (
    <div className="mt-6">
      <div className="flex items-center justify-between gap-3 text-label text-muted">
        {position}
        <button
          type="button"
          onClick={() => void finish()}
          aria-disabled={sending || undefined}
          aria-busy={sending || undefined}
          className="group inline-flex min-h-touch items-center gap-2 text-body-sm text-text fx-state hover:text-ink aria-disabled:text-muted"
        >
          {sending ? (
            <>
              <span aria-hidden="true" className="size-dot-sm flex-none rounded-dot bg-text fx-breathe" />
              {f.sending}
            </>
          ) : (
            <span className="border-b border-line-2 fx-state group-hover:border-ink">{f.action}</span>
          )}
        </button>
      </div>
      <div ref={statusRef} role="status" aria-live="polite">
        {result ? <FinishMessage notice={result.notice} eventId={eventId} products={products} onGoto={onGoto} /> : null}
      </div>
    </div>
  )
}

/** 결과 글자색: 저장 상태(5.9)와 같은 말. 저장됨 muted, 다시 보내는 중 text, 오프라인 brown, 사용자가 할 일 warn. 점은 두지 않는다(목록 기호처럼 보임) */
const TONE = {
  quiet: 'text-muted',
  active: 'text-text',
  offline: 'text-brown',
  alert: 'text-warn',
} as const

function FinishMessage({
  notice,
  eventId,
  products,
  onGoto,
}: {
  notice: FinishNotice
  eventId: string
  products: readonly Product[]
  onGoto: (index: number) => void
}) {
  const f = copy.tasting.finish
  const tone = TONE[notice.kind === 'retrying' && notice.offline ? 'offline' : finishTone(notice)]

  let message: string
  let after: ReactNode = null
  switch (notice.kind) {
    case 'saved':
      message = fillCopy(f.saved, { total: String(notice.total) })
      break
    case 'missing': {
      const missing = notice.missing.map((id) => products.find((p) => p.id === id)).filter((p) => p !== undefined)
      const first = missing[0]
      message = notice.done > 0 ? fillCopy(f.savedSome, { done: String(notice.done) }) : f.none
      after = (
        <>
          {notice.done > 0 ? (
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-label text-muted">
              {f.missing}
              {missing.map((p) => (
                <Mark key={p.id} symbol={p.symbol} />
              ))}
            </p>
          ) : null}
          {first ? (
            <RecordLink onClick={() => onGoto(products.indexOf(first))}>
              <SymbolCopy template={f.goto} symbol={first.symbol} />
            </RecordLink>
          ) : null}
        </>
      )
      break
    }
    case 'retrying': {
      const key = notice.offline ? 'offline' : 'retrying'
      message = notice.pending > 0 ? fillCopy(f[key], { pending: String(notice.pending) }) : f[`${key}Any`]
      break
    }
    case 'reenter':
      message = f.reenter
      after = <RecordLink to={eventPath(eventId)}>{copy.ui.session.reenter}</RecordLink>
      break
    case 'closed':
      message = f.closed
      break
    case 'invalid':
      message = f.invalid
      break
    case 'generic':
      message = copy.ui.toast.generic
      break
  }

  return (
    <div className="flex flex-col items-start">
      <p className={`text-label ${tone}`}>{message}</p>
      {after}
    </div>
  )
}

/** 기호는 늘 Plex(--f-mark), 작은 기호 크기 mark-sm. 원문자는 보정 크기 (3.4) */
function Mark({ symbol }: { symbol: string }) {
  return (
    <span className={`font-mark text-text ${isCircledSymbol(symbol) ? 'text-mark-sm-circled' : 'text-mark-sm'}`}>{symbol}</span>
  )
}

/** "{symbol} 기록하기"의 기호만 Mark로 */
function SymbolCopy({ template, symbol }: { template: string; symbol: string }) {
  const [before = '', rest = ''] = template.split('{symbol}')
  return (
    <>
      {before}
      <Mark symbol={symbol} />
      {rest}
    </>
  )
}
