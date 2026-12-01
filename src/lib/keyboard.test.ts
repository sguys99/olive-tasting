import { describe, expect, it } from 'vitest'
import { isEditableElement, measureKeyboard, nextBaseline, type ViewportSample } from './keyboard.ts'

// 390x844 기기 (iPhone 14 크기)
const base: ViewportSample = { layoutHeight: 844, layoutWidth: 390, visualHeight: 844, visualOffsetTop: 0, visualScale: 1, editableFocused: false }
const baseline = { width: 390, height: 844 }

describe('키보드 감지', () => {
  it('iOS Safari: innerHeight는 그대로, visualViewport가 줄면 가린 높이만큼 inset', () => {
    const s = { ...base, visualHeight: 508, editableFocused: true }
    expect(measureKeyboard(s, baseline)).toEqual({ inset: 336, open: true })
  })

  it('iOS: 키보드가 열린 채 스크롤해 offsetTop이 생기면 그만큼 뺀다', () => {
    const s = { ...base, visualHeight: 508, visualOffsetTop: 120, editableFocused: true }
    expect(measureKeyboard(s, baseline)).toEqual({ inset: 216, open: true })
  })

  it('안드로이드 WebView(adjustResize), resizes-content: innerHeight가 줄면 inset 0으로 열림', () => {
    const s = { ...base, layoutHeight: 520, visualHeight: 520, editableFocused: true }
    expect(measureKeyboard(s, baseline)).toEqual({ inset: 0, open: true })
  })

  it('주소창이 접히고 펴지는 작은 변화는 키보드로 보지 않는다', () => {
    const s = { ...base, visualHeight: 770, editableFocused: true }
    expect(measureKeyboard(s, baseline)).toEqual({ inset: 0, open: false })
  })

  it('입력란 포커스가 없으면 열림으로 보지 않는다 (안드로이드 뒤로 가기로 키보드만 닫은 경우 포함)', () => {
    expect(measureKeyboard({ ...base, visualHeight: 508 }, baseline)).toEqual({ inset: 0, open: false })
    expect(measureKeyboard({ ...base, editableFocused: true }, baseline)).toEqual({ inset: 0, open: false })
  })

  it('확대 중에는 visualViewport 높이를 믿지 않는다', () => {
    const s = { ...base, visualHeight: 422, visualScale: 2, editableFocused: true }
    expect(measureKeyboard(s, baseline)).toEqual({ inset: 0, open: false })
  })

  it('visualViewport가 없는 브라우저는 innerHeight 변화만 본다', () => {
    const s: ViewportSample = { layoutHeight: 500, layoutWidth: 390, editableFocused: true }
    expect(measureKeyboard(s, baseline)).toEqual({ inset: 0, open: true })
  })
})

describe('기준 높이', () => {
  it('같은 폭에서는 큰 값만 받고, 폭이 바뀌면(회전) 새로 잡는다', () => {
    const b1 = nextBaseline(null, { ...base, layoutHeight: 780 })
    expect(b1).toEqual({ width: 390, height: 780 })
    expect(nextBaseline(b1, { ...base, layoutHeight: 844 })).toEqual({ width: 390, height: 844 })
    expect(nextBaseline({ width: 390, height: 844 }, { ...base, layoutHeight: 700 })).toEqual({ width: 390, height: 844 })
    expect(nextBaseline({ width: 390, height: 844 }, { ...base, layoutWidth: 844, layoutHeight: 390 })).toEqual({ width: 844, height: 390 })
  })

  it('폭이 다른 기준과는 비교하지 않는다', () => {
    const s = { ...base, layoutWidth: 844, layoutHeight: 300, visualHeight: 300, editableFocused: true }
    expect(measureKeyboard(s, baseline).open).toBe(false)
  })
})

describe('입력란 판정', () => {
  it('글자 입력란만 키보드를 띄운다', () => {
    expect(isEditableElement({ tagName: 'INPUT', type: 'text' })).toBe(true)
    expect(isEditableElement({ tagName: 'INPUT', type: 'tel' })).toBe(true)
    expect(isEditableElement({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isEditableElement({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(isEditableElement({ tagName: 'INPUT', type: 'checkbox' })).toBe(false)
    expect(isEditableElement({ tagName: 'INPUT', type: 'text', readOnly: true })).toBe(false)
    expect(isEditableElement({ tagName: 'BUTTON' })).toBe(false)
    expect(isEditableElement(null)).toBe(false)
  })
})
