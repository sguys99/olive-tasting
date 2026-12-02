// 결과 공개 연출 (DESIGN.md 7.4, 연출 포인트 3): 선호 막대가 왼쪽부터 빛이 번지듯 드러난다
// - 대상: 이번 열람에서 처음 공개된 묶음(view의 group.reveal)의 병. 그 밖의 막대는 처음부터 최종 상태
// - 시점: 병 블록이 화면에 절반(threshold .5) 들어올 때 그 병만. 같은 콜백 배치로 들어온 병끼리 문서 순서로 80ms 간격
// - 재생 전에는 막대만 숨긴다(wait). 재생 중(play)은 results.css의 mask + 밝기 keyframes
// - 묶음의 마지막 병이 끝나면 onRevealed(group)로 본 것을 기록한다. 끝까지 보지 않고 떠나면 다음 열람에 다시
// - 움직임 줄이기, ?static: 재생하지 않고 공개 묶음을 바로 본 것으로 기록한다
// - 20초 갱신은 이 연출과 무관하다 (막대 비율과 이름표 위치만 t-fast)

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProductGroup, ProductId } from '../content/index.ts'
import { completeReveal, type RevealPending } from '../lib/resultsLayout.ts'
import { isMotionReduced, readTimeToken } from '../lib/motion.ts'
import type { GroupResultView } from '../lib/resultsView.ts'

export type RevealPhase = 'wait' | 'play'

export interface BarReveal {
  /** 병 블록(article)에 붙이는 ref 콜백 */
  track: (productId: ProductId) => (el: HTMLElement | null) => void
  /** 막대의 공개 상태. null이면 연출 없이 최종 상태 */
  phase: (productId: ProductId) => { phase: RevealPhase; k: number } | null
  /** 막대의 animationend */
  finish: (productId: ProductId) => void
}

/** 화면 밖 등으로 animationend가 오지 않을 때의 여유 (ms) */
const END_SLACK_MS = 120

export function useBarReveal(
  groups: readonly GroupResultView[],
  onRevealed: (group: ProductGroup) => void,
): BarReveal {
  // 움직임 줄이기는 화면을 여는 순간 한 번 정한다 (도중에 바꿔도 연출 중인 막대가 사라지지 않게)
  const [reduced] = useState(() => isMotionReduced())
  const [playing, setPlaying] = useState<ReadonlyMap<ProductId, number>>(() => new Map())
  const [done, setDone] = useState<ReadonlySet<ProductId>>(() => new Set())

  // 연출 대상 병: 공개 묶음의 열린 병 (움직임 줄이기면 없음)
  const revealGroups = reduced ? [] : groups.filter((g) => g.reveal && g.phase === 'open' && g.products.length > 0)
  const waiting = revealGroups.flatMap((g) => g.products.map((p) => p.productId)).filter((id) => !playing.has(id) && !done.has(id))
  const waitingKey = waiting.join(',')
  const revealKey = revealGroups.map((g) => `${g.group}:${g.products.map((p) => p.productId).join('+')}`).join('|')
  const reducedKey = reduced ? groups.filter((g) => g.reveal && g.phase === 'open').map((g) => g.group).join(',') : ''

  const elements = useRef(new Map<ProductId, HTMLElement>())
  const armed = useRef(new Set<ProductId>())
  const waitingRef = useRef<ReadonlySet<ProductId>>(new Set())
  const pending = useRef<RevealPending>({})
  const registered = useRef(new Set<ProductGroup>())
  const finished = useRef(new Set<ProductId>())
  const observer = useRef<IntersectionObserver | null>(null)
  const onRevealedRef = useRef(onRevealed)

  useEffect(() => {
    onRevealedRef.current = onRevealed
  }, [onRevealed])

  const finish = useCallback((productId: ProductId) => {
    if (finished.current.has(productId)) return
    finished.current.add(productId)
    setDone((prev) => new Set(prev).add(productId))
    const result = completeReveal(pending.current, productId)
    pending.current = result.pending
    if (result.done) onRevealedRef.current(result.done)
  }, [])

  // 움직임 줄이기: 공개 묶음을 바로 본 것으로
  useEffect(() => {
    if (!reducedKey) return
    for (const group of reducedKey.split(',') as ProductGroup[]) {
      if (registered.current.has(group)) continue
      registered.current.add(group)
      onRevealedRef.current(group)
    }
  }, [reducedKey])

  // 새로 공개된 묶음의 병 목록을 기다림에 올린다
  useEffect(() => {
    if (!revealKey) return
    const next: RevealPending = { ...pending.current }
    for (const part of revealKey.split('|')) {
      const [group, ids] = part.split(':') as [ProductGroup, string]
      if (registered.current.has(group)) continue
      registered.current.add(group)
      next[group] = ids.split('+') as ProductId[]
    }
    pending.current = next
  }, [revealKey])

  // 관찰자: 병 블록이 절반 들어오면 기다리던 병만 재생
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const armedIds = armed.current
    const lamp = readTimeToken('--t-lamp', 620)
    const step = readTimeToken('--reveal-step', 80)
    const io = new IntersectionObserver(
      (entries) => {
        const started = entries
          .filter((e) => e.isIntersecting)
          .map((e) => e.target as HTMLElement)
          .filter((el) => waitingRef.current.has(el.dataset.productId as ProductId))
          .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
        if (started.length === 0) return
        const batch = new Map<ProductId, number>()
        started.forEach((el, k) => {
          io.unobserve(el)
          const id = el.dataset.productId as ProductId
          // 막대가 없는 병(기록 0명)은 재생 없이 끝난 것으로
          if (el.dataset.bar === 'none') {
            finish(id)
            return
          }
          batch.set(id, k)
          window.setTimeout(() => finish(id), lamp + k * step + END_SLACK_MS)
        })
        if (batch.size > 0) setPlaying((prev) => new Map([...prev, ...batch]))
      },
      { threshold: 0.5 },
    )
    observer.current = io
    return () => {
      io.disconnect()
      observer.current = null
      armedIds.clear()
    }
  }, [finish])

  // 기다리는 병의 블록을 관찰에 올린다 (관찰을 시작하면 이미 화면 안인 블록은 바로 콜백이 온다)
  useEffect(() => {
    const ids = waitingKey ? (waitingKey.split(',') as ProductId[]) : []
    waitingRef.current = new Set(ids)
    const io = observer.current
    if (!io) {
      // IntersectionObserver가 없는 브라우저: 연출 없이 끝낸다
      ids.forEach(finish)
      return
    }
    for (const id of ids) {
      const el = elements.current.get(id)
      if (!el || armed.current.has(id)) continue
      armed.current.add(id)
      io.observe(el)
    }
  }, [waitingKey, finish])

  const track = useCallback(
    (productId: ProductId) => (el: HTMLElement | null) => {
      if (el) elements.current.set(productId, el)
      else elements.current.delete(productId)
    },
    [],
  )

  const waitingSet = new Set(waiting)
  const phase = (productId: ProductId): { phase: RevealPhase; k: number } | null => {
    if (done.has(productId)) return null
    const k = playing.get(productId)
    if (k !== undefined) return { phase: 'play', k }
    return waitingSet.has(productId) ? { phase: 'wait', k: 0 } : null
  }

  return { track, phase, finish }
}
