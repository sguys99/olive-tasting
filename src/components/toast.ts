// 토스트 (DESIGN.md 5.11): 한 번에 하나. 새 토스트가 오면 이전 것을 바로 바꾼다
// 화면 어디서든 showToast(문구)를 부르고, 그리는 것은 PageFrame 안의 ToastRegion이 맡는다
import { useSyncExternalStore } from 'react'
import { readTimeToken } from '../lib/motion.ts'

/**
 * 토스트 끝의 텍스트 링크 하나 ("결과 보기 →", 12/2 결정). 앱 안 이동만
 * onSelect는 이동을 막지 않고 떠나기 전에 할 일(남은 기록 보내기 등)을 맡는다. 화면의 같은 링크와 같은 함수를 넘긴다
 */
export interface ToastAction {
  label: string
  /** 이동할 앱 안 경로 (eventPath 등). 지금 이 경로에 있으면 행동을 그리지 않는다 */
  to: string
  onSelect?: () => void
}

export interface ToastItem {
  /** 같은 문구를 다시 띄워도 다시 읽히고 다시 나타나도록 매번 바뀐다 */
  id: number
  message: string
  action?: ToastAction
  /** 사라지는 중 (불투명도만 t-fast) */
  leaving: boolean
}

let current: ToastItem | null = null
let nextId = 1
let holdTimer: ReturnType<typeof setTimeout> | undefined
let leaveTimer: ReturnType<typeof setTimeout> | undefined
/** 손가락이 올라가 있거나 포커스가 안에 있어 사라지기를 멈춘 토스트 id */
let pausedId: number | null = null
const listeners = new Set<() => void>()

function emit(next: ToastItem | null): void {
  current = next
  listeners.forEach((listener) => listener())
}

/** 표시 시간. 행동이 있으면 읽고 누를 시간을 더 준다 (--toast-hold-action, WCAG 2.2.1) */
export function toastHoldMs(item: Pick<ToastItem, 'action'>): number {
  return item.action ? readTimeToken('--toast-hold-action', 5000) : readTimeToken('--toast-hold', 2200)
}

function startHold(id: number, ms: number): void {
  clearTimeout(holdTimer)
  clearTimeout(leaveTimer)
  holdTimer = setTimeout(() => {
    if (current?.id !== id || pausedId === id) return
    emit({ ...current, leaving: true })
    leaveTimer = setTimeout(() => {
      if (current?.id === id) emit(null)
    }, readTimeToken('--t-fast', 180))
  }, ms)
}

/**
 * 토스트를 띄운다. 2.2초(--toast-hold) 뒤 사라진다
 * action이 있으면 끝에 텍스트 링크 하나를 두고 5초(--toast-hold-action) 보인다. 포커스는 옮기지 않는다
 */
export function showToast(message: string, action?: ToastAction): void {
  const id = nextId++
  pausedId = null
  const item: ToastItem = action ? { id, message, action, leaving: false } : { id, message, leaving: false }
  emit(item)
  startHold(id, toastHoldMs(item))
}

/** 손가락이 올라가거나 행동에 포커스가 가면 사라지기를 멈춘다. 사라지는 중이었으면 되돌린다 */
export function pauseToast(id: number): void {
  if (current?.id !== id) return
  pausedId = id
  clearTimeout(holdTimer)
  clearTimeout(leaveTimer)
  if (current.leaving) emit({ ...current, leaving: false })
}

/** 멈춘 토스트를 다시 흘려보낸다. 다 읽은 뒤이므로 짧은 표시 시간(--toast-hold)만 더 둔다 */
export function resumeToast(id: number): void {
  if (current?.id !== id || pausedId !== id) return
  pausedId = null
  startHold(id, readTimeToken('--toast-hold', 2200))
}

/** 토스트를 바로 닫는다 (행동을 눌러 다른 화면으로 갈 때) */
export function dismissToast(id: number): void {
  if (current?.id !== id) return
  clearTimeout(holdTimer)
  clearTimeout(leaveTimer)
  pausedId = null
  emit(null)
}

/** 지금 그릴 행동. 이미 그 화면(같은 경로)에 있으면 행동 없이 문구만 (결과 화면에서 "결과 보기"를 두지 않는다) */
export function visibleToastAction(action: ToastAction | undefined, pathname: string): ToastAction | null {
  if (!action) return null
  const target = action.to.split(/[?#]/)[0]
  return target === pathname ? null : action
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 지금 토스트 (테스트, 훅의 스냅샷) */
export function currentToast(): ToastItem | null {
  return current
}

/** 지금 보이는 토스트. 없으면 null */
export function useToast(): ToastItem | null {
  return useSyncExternalStore(subscribe, currentToast, () => null)
}
