import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  currentToast,
  dismissToast,
  pauseToast,
  resumeToast,
  showToast,
  toastHoldMs,
  visibleToastAction,
  type ToastAction,
} from './toast.ts'

// 테스트(node)에서는 시간 토큰을 읽지 못해 기본값을 쓴다: --toast-hold 2200, --toast-hold-action 5000, --t-fast 180
const results: ToastAction = { label: '결과 보기', to: '/e/test/results' }

describe('visibleToastAction', () => {
  it('행동이 없으면 null', () => {
    expect(visibleToastAction(undefined, '/e/test/tasting')).toBeNull()
  })

  it('다른 화면에서는 행동을 그린다', () => {
    expect(visibleToastAction(results, '/e/test/tasting')).toBe(results)
  })

  it('이미 결과 화면이면 행동을 그리지 않는다', () => {
    expect(visibleToastAction(results, '/e/test/results')).toBeNull()
  })

  it('경로 비교에서 쿼리와 해시는 뺀다', () => {
    expect(visibleToastAction({ ...results, to: '/e/test/results?x=1' }, '/e/test/results')).toBeNull()
  })
})

describe('toastHoldMs', () => {
  it('행동이 있으면 더 오래 보인다 (WCAG 2.2.1)', () => {
    expect(toastHoldMs({})).toBe(2200)
    expect(toastHoldMs({ action: results })).toBe(5000)
  })
})

describe('showToast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    const t = currentToast()
    if (t) dismissToast(t.id)
    vi.useRealTimers()
  })

  it('문구만 있는 토스트는 2.2초 뒤 사라지기 시작하고 t-fast 뒤 없어진다', () => {
    showToast('저장되었습니다')
    expect(currentToast()).toMatchObject({ message: '저장되었습니다', leaving: false })
    expect(currentToast()?.action).toBeUndefined()
    vi.advanceTimersByTime(2200)
    expect(currentToast()?.leaving).toBe(true)
    vi.advanceTimersByTime(180)
    expect(currentToast()).toBeNull()
  })

  it('행동이 있는 토스트는 5초 보인다', () => {
    showToast('오일 결과가 열렸습니다', results)
    expect(currentToast()?.action).toBe(results)
    vi.advanceTimersByTime(4999)
    expect(currentToast()?.leaving).toBe(false)
    vi.advanceTimersByTime(1)
    expect(currentToast()?.leaving).toBe(true)
  })

  it('새 토스트가 오면 이전 행동은 남지 않는다', () => {
    showToast('오일 결과가 열렸습니다', results)
    showToast('향미는 3개까지 고를 수 있습니다')
    expect(currentToast()?.action).toBeUndefined()
    vi.advanceTimersByTime(2200)
    expect(currentToast()?.leaving).toBe(true)
  })

  it('손가락이나 포커스가 올라가 있는 동안은 사라지지 않고, 떠나면 2.2초 더 보인다', () => {
    showToast('오일 결과가 열렸습니다', results)
    const id = currentToast()!.id
    vi.advanceTimersByTime(4000)
    pauseToast(id)
    vi.advanceTimersByTime(20000)
    expect(currentToast()).toMatchObject({ id, leaving: false })
    resumeToast(id)
    vi.advanceTimersByTime(2199)
    expect(currentToast()?.leaving).toBe(false)
    vi.advanceTimersByTime(1)
    expect(currentToast()?.leaving).toBe(true)
  })

  it('사라지는 중에 멈추면 다시 보인다', () => {
    showToast('오일 결과가 열렸습니다', results)
    const id = currentToast()!.id
    vi.advanceTimersByTime(5000)
    expect(currentToast()?.leaving).toBe(true)
    pauseToast(id)
    vi.advanceTimersByTime(1000)
    expect(currentToast()).toMatchObject({ id, leaving: false })
  })

  it('지난 토스트 id로는 지금 토스트를 멈추거나 닫지 않는다', () => {
    showToast('오일 결과가 열렸습니다', results)
    const old = currentToast()!.id
    showToast('다시 연결되었습니다')
    pauseToast(old)
    dismissToast(old)
    expect(currentToast()?.message).toBe('다시 연결되었습니다')
    vi.advanceTimersByTime(2200)
    expect(currentToast()?.leaving).toBe(true)
  })

  it('행동을 누르면 바로 닫는다', () => {
    showToast('오일 결과가 열렸습니다', results)
    dismissToast(currentToast()!.id)
    expect(currentToast()).toBeNull()
  })
})
