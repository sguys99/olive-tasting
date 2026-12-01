// 화면 키보드와 하단 고정 바 (입력 예외 처리, DESIGN.md 4.3)
// visualViewport로 키보드가 가린 높이를 재서 <html>에 남긴다. CSS만으로도 쓸 수 있다
// - --kb-inset: 가린 높이(px). 고정 바를 키보드 위로 올릴 때 transform: translateY(calc(-1 * var(--kb-inset, 0px)))
// - data-keyboard="open": 키보드가 열림. 하단 탭처럼 입력 중 필요 없는 고정 바를 숨길 때
// 브라우저별 차이와 판단 기준은 src/lib/keyboard.ts
import { useSyncExternalStore } from 'react'
import {
  KEYBOARD_CLOSED,
  isEditableElement,
  measureKeyboard,
  nextBaseline,
  sameKeyboard,
  type KeyboardState,
  type ViewportBaseline,
} from '../lib/keyboard.ts'

let state: KeyboardState = KEYBOARD_CLOSED
let baseline: ViewportBaseline | null = null
let frame = 0
let detach: (() => void) | null = null
const listeners = new Set<() => void>()

function sample() {
  const vv = window.visualViewport
  const active = document.activeElement as (HTMLElement & { type?: string; readOnly?: boolean }) | null
  return {
    layoutHeight: window.innerHeight,
    layoutWidth: window.innerWidth,
    ...(vv ? { visualHeight: vv.height, visualOffsetTop: vv.offsetTop, visualScale: vv.scale } : {}),
    editableFocused: isEditableElement(active),
  }
}

function writeRoot(next: KeyboardState): void {
  const root = document.documentElement
  root.style.setProperty('--kb-inset', `${next.inset}px`)
  if (next.open) root.dataset.keyboard = 'open'
  else delete root.dataset.keyboard
}

function update(): void {
  frame = 0
  const s = sample()
  // 키보드가 닫힌 상태의 높이만 기준으로 삼는다
  if (!s.editableFocused) baseline = nextBaseline(baseline, s)
  else if (!baseline || baseline.width !== s.layoutWidth) baseline = nextBaseline(null, s)
  const next = measureKeyboard(s, baseline)
  if (sameKeyboard(next, state)) return
  state = next
  writeRoot(next)
  listeners.forEach((listener) => listener())
}

/**
 * 스크롤과 resize가 몰려도 한 프레임에 한 번만 잰다
 * focusout 직후에는 다른 입력란으로 포커스가 옮겨 가는 중일 수 있어(activeElement가 잠깐 body) 한 프레임 뒤에 잰다
 */
function schedule(): void {
  if (frame) return
  frame = requestAnimationFrame(update)
}

function attach(): () => void {
  const vv = window.visualViewport
  vv?.addEventListener('resize', schedule)
  // iOS: 키보드가 열린 채 스크롤하면 offsetTop만 바뀐다
  vv?.addEventListener('scroll', schedule)
  window.addEventListener('resize', schedule)
  document.addEventListener('focusin', schedule)
  document.addEventListener('focusout', schedule)
  baseline = nextBaseline(null, sample())
  update()
  return () => {
    vv?.removeEventListener('resize', schedule)
    vv?.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    document.removeEventListener('focusin', schedule)
    document.removeEventListener('focusout', schedule)
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    state = KEYBOARD_CLOSED
    writeRoot(state)
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!detach) detach = attach()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && detach) {
      detach()
      detach = null
    }
  }
}

/**
 * 키보드 상태 { inset, open }. 쓰는 화면이 하나라도 있는 동안만 감지한다
 * 메모 입력이 있는 화면(시음 순서)에서 부르고, 고정 바는 open이면 숨기거나 inset만큼 올린다
 */
export function useKeyboardInset(): KeyboardState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => KEYBOARD_CLOSED,
  )
}
