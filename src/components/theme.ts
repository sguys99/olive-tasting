// 화면 모드 (DESIGN.md 1장, 5.3, 7.4)
// 첫 모드는 index.html 인라인 스크립트가 <html data-theme>에 정한다. 여기서는 읽고 바꾸기만 한다
import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'

const STORAGE_KEY = 'vp-theme'
/** 모드 크로스페이드 클래스를 붙여 두는 시간 (t-theme 260ms + 여유) */
const FADE_MS = 320

const listeners = new Set<() => void>()

function readTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function prefersStill(): boolean {
  const root = document.documentElement
  return root.classList.contains('is-static') || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

let fadeTimer: number | undefined

/** 모드를 바꾸고 기기에 저장한다. color-scheme, theme-color 메타도 함께 갱신 */
export function setTheme(next: Theme): void {
  const root = document.documentElement
  if (!prefersStill()) {
    root.classList.add('theme-fade')
    window.clearTimeout(fadeTimer)
    fadeTimer = window.setTimeout(() => root.classList.remove('theme-fade'), FADE_MS)
  }
  root.dataset.theme = next
  // theme-color는 토큰(--bg)에서 읽어 hex를 코드에 두지 않는다
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', next)
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // 저장이 막힌 브라우저(사생활 보호 모드 등)에서는 이번 방문에만 적용
  }
  listeners.forEach((listener) => listener())
}

/** 현재 모드. 모드 버튼이나 다른 탭에서 바뀌면 다시 그린다 */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme, () => 'dark')
}
