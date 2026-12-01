// 테스트 전용 도구 (앱 코드에서 가져오지 않는다): 가짜 시계, 가짜 페이지 상태, 수동 응답

import type { Clock, PageEnv } from './env.ts'

/** 모든 대기 중인 마이크로태스크를 비운다 */
export function flushPromises(): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, 0))
}

export interface FakeClock extends Clock {
  /** ms만큼 시간을 보내며 그 사이 타이머를 순서대로 실행 */
  advance(ms: number): Promise<void>
  pending(): number
}

export function createFakeClock(start = Date.parse('2026-12-08T19:30:00+09:00')): FakeClock {
  let now = start
  let seq = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  return {
    now: () => now,
    setTimeout(fn, ms) {
      const id = ++seq
      timers.set(id, { at: now + Math.max(0, ms), fn })
      return id
    },
    clearTimeout(handle) {
      timers.delete(handle as number)
    },
    async advance(ms) {
      const end = now + ms
      await flushPromises()
      for (;;) {
        let nextId: number | undefined
        let nextAt = Infinity
        for (const [id, t] of timers) {
          if (t.at <= end && t.at < nextAt) {
            nextAt = t.at
            nextId = id
          }
        }
        if (nextId === undefined) break
        const timer = timers.get(nextId)
        timers.delete(nextId)
        now = nextAt
        timer?.fn()
        await flushPromises()
      }
      now = end
      await flushPromises()
    },
    pending: () => timers.size,
  }
}

export interface FakeEnv extends PageEnv {
  online: boolean
  visible: boolean
  goOnline(): void
  show(): void
  hide(): void
}

export function createFakeEnv(): FakeEnv {
  const online = new Set<() => void>()
  const visible = new Set<() => void>()
  const hidden = new Set<() => void>()
  const sub = (set: Set<() => void>, fn: () => void) => {
    set.add(fn)
    return () => void set.delete(fn)
  }
  const env: FakeEnv = {
    online: true,
    visible: true,
    isOnline: () => env.online,
    isVisible: () => env.visible,
    onOnline: (fn) => sub(online, fn),
    onVisible: (fn) => sub(visible, fn),
    onHidden: (fn) => sub(hidden, fn),
    goOnline() {
      env.online = true
      online.forEach((fn) => fn())
    },
    show() {
      env.visible = true
      visible.forEach((fn) => fn())
    },
    hide() {
      env.visible = false
      hidden.forEach((fn) => fn())
    },
  }
  return env
}

export interface Deferred<T> {
  promise: Promise<T>
  resolve(value: T): void
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}
