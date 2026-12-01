// 토스트 (DESIGN.md 5.11): 한 번에 하나. 새 토스트가 오면 이전 것을 바로 바꾼다
// 화면 어디서든 showToast(문구)를 부르고, 그리는 것은 PageFrame 안의 ToastRegion이 맡는다
import { useSyncExternalStore } from 'react'
import { readTimeToken } from '../lib/motion.ts'

export interface ToastItem {
  /** 같은 문구를 다시 띄워도 다시 읽히고 다시 나타나도록 매번 바뀐다 */
  id: number
  message: string
  /** 사라지는 중 (불투명도만 t-fast) */
  leaving: boolean
}

let current: ToastItem | null = null
let nextId = 1
let holdTimer: ReturnType<typeof setTimeout> | undefined
let leaveTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function emit(next: ToastItem | null): void {
  current = next
  listeners.forEach((listener) => listener())
}

/** 토스트를 띄운다. 2.2초(--toast-hold) 뒤 사라진다 */
export function showToast(message: string): void {
  clearTimeout(holdTimer)
  clearTimeout(leaveTimer)
  const id = nextId++
  emit({ id, message, leaving: false })
  holdTimer = setTimeout(() => {
    if (current?.id !== id) return
    emit({ ...current, leaving: true })
    leaveTimer = setTimeout(() => {
      if (current?.id === id) emit(null)
    }, readTimeToken('--t-fast', 180))
  }, readTimeToken('--toast-hold', 2200))
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 지금 보이는 토스트. 없으면 null */
export function useToast(): ToastItem | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  )
}
