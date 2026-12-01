// 결과 갱신 폴링. 화면이 보일 때만 intervalMs 간격으로 부르고, 가려지면 멈췄다가 돌아오면 바로 갱신한다
// React와 무관한 start/stop. 화면에서는 effect에서 start, 정리 함수에서 stop

import { browserEnv, systemClock, type Clock, type PageEnv, type TimerHandle } from './env.ts'

export const RESULTS_POLL_MS = 20_000

export interface PollerOptions<T> {
  load: () => Promise<T>
  onResult: (result: T) => void
  intervalMs?: number
  clock?: Clock
  env?: PageEnv
}

export interface Poller {
  start(): void
  stop(): void
  /** 지금 다시 불러온다 (당겨서 새로고침 등) */
  refresh(): void
  isRunning(): boolean
}

export function createPoller<T>(options: PollerOptions<T>): Poller {
  const { load, onResult, intervalMs = RESULTS_POLL_MS, clock = systemClock, env = browserEnv } = options
  let running = false
  let loading = false
  /** 불러오는 중에 refresh가 오면 끝난 뒤 한 번 더 */
  let again = false
  let timer: TimerHandle | undefined
  let offs: (() => void)[] = []

  function clearTimer(): void {
    if (timer !== undefined) clock.clearTimeout(timer)
    timer = undefined
  }

  function schedule(): void {
    clearTimer()
    if (running && env.isVisible()) timer = clock.setTimeout(tick, intervalMs)
  }

  function tick(): void {
    timer = undefined
    if (!running) return
    if (loading) {
      again = true
      return
    }
    loading = true
    load()
      .then(
        (result) => {
          if (running) onResult(result)
        },
        () => {
          // load는 실패를 결과 값으로 돌려줘야 한다. 예외는 다음 주기에 다시 시도
        },
      )
      .finally(() => {
        loading = false
        if (again && running) {
          again = false
          tick()
        } else schedule()
      })
  }

  function refresh(): void {
    if (!running) return
    clearTimer()
    tick()
  }

  return {
    start() {
      if (running) return
      running = true
      offs = [env.onVisible(refresh), env.onHidden(clearTimer), env.onOnline(refresh)]
      if (env.isVisible()) tick()
    },
    stop() {
      running = false
      again = false
      clearTimer()
      offs.forEach((off) => off())
      offs = []
    },
    refresh,
    isRunning: () => running,
  }
}
