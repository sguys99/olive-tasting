// 화면 키보드 감지 (입력 예외 처리, plan 4단계). 하단 고정 바(하단 탭, 행동 바)를 키보드 위로 올리거나 숨길지 판단한다
// 브라우저 차이
// - iOS Safari: 키보드가 올라와도 layout viewport(innerHeight)는 그대로, visualViewport만 줄어든다
//   position: fixed; bottom: 0 요소는 키보드 뒤에 가려지거나, 스크롤하면 화면 가운데로 떠오른다
//   → visualViewport 높이와 offsetTop으로 가려진 높이(inset)를 계산한다
// - 안드로이드 Chrome 108+: 기본값(resizes-visual)은 iOS와 같다. viewport meta에 interactive-widget=resizes-content를
//   주면 layout viewport가 줄어 inset은 0이 되고 고정 바가 키보드 바로 위에 붙는다 (지금 index.html은 기본값)
// - 삼성 인터넷, 카카오톡과 네이버 인앱(WebView adjustResize): 대개 innerHeight 자체가 줄어 inset은 0
//   → 입력란에 포커스가 있고 innerHeight가 평소보다 크게 줄었으면 키보드가 열린 것으로 본다

/** 이보다 작게 줄면 키보드가 아니라 주소창이 접히거나 펴진 것으로 본다 (키보드는 보통 250~350px) */
export const KEYBOARD_MIN_PX = 120

export interface ViewportSample {
  /** window.innerHeight */
  layoutHeight: number
  /** window.innerWidth. 바뀌면(회전) 기준 높이를 다시 잡는다 */
  layoutWidth: number
  /** visualViewport.height. 지원하지 않으면 없음 */
  visualHeight?: number
  visualOffsetTop?: number
  /** visualViewport.scale. 확대 중이면 inset 계산을 믿을 수 없다 */
  visualScale?: number
  /** 지금 포커스가 글자 입력란(input text, textarea 등)에 있는지 */
  editableFocused: boolean
}

/** 같은 폭(방향)에서 본 가장 큰 innerHeight. 키보드가 없을 때의 높이로 쓴다 */
export interface ViewportBaseline {
  width: number
  height: number
}

export interface KeyboardState {
  /** 아래 고정 요소를 이만큼 올리면 키보드 바로 위에 붙는다 (px, 정수). --kb-inset */
  inset: number
  /** 키보드가 열려 있다. 하단 탭처럼 입력 중 필요 없는 고정 바는 숨긴다 */
  open: boolean
}

export const KEYBOARD_CLOSED: KeyboardState = { inset: 0, open: false }

export function nextBaseline(prev: ViewportBaseline | null, sample: ViewportSample): ViewportBaseline {
  if (!prev || prev.width !== sample.layoutWidth) return { width: sample.layoutWidth, height: sample.layoutHeight }
  // 키보드가 열린 채 들어온 경우를 대비해 큰 값만 받는다
  return sample.layoutHeight > prev.height ? { width: prev.width, height: sample.layoutHeight } : prev
}

export function measureKeyboard(sample: ViewportSample, baseline: ViewportBaseline | null): KeyboardState {
  const { layoutHeight, visualHeight, visualOffsetTop = 0, visualScale = 1, editableFocused } = sample
  let inset = 0
  // 확대(핀치 줌) 중에는 visualViewport가 줄어든 것처럼 보이므로 계산하지 않는다
  if (visualHeight !== undefined && Math.abs(visualScale - 1) < 0.01) {
    inset = Math.max(0, Math.round(layoutHeight - visualHeight - visualOffsetTop))
  }
  const shrunk = baseline !== null && baseline.width === sample.layoutWidth ? baseline.height - layoutHeight : 0
  // 입력란 포커스를 함께 본다: 주소창 변화나 확대만으로 고정 바가 숨지 않게
  const open = editableFocused && (inset >= KEYBOARD_MIN_PX || shrunk >= KEYBOARD_MIN_PX)
  // 키보드가 아닌 작은 변화(iOS 주소창)는 0으로 둔다
  return { inset: open ? inset : 0, open }
}

/** 키보드를 띄우는 입력란인지 (체크박스, 버튼, 라디오는 아님) */
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'tel', 'email', 'url', 'number', 'password'])

export function isEditableElement(el: { tagName: string; type?: string; isContentEditable?: boolean; readOnly?: boolean } | null): boolean {
  if (!el) return false
  if (el.isContentEditable) return true
  const tag = el.tagName.toUpperCase()
  if (tag === 'TEXTAREA') return !el.readOnly
  if (tag === 'INPUT') return TEXT_INPUT_TYPES.has((el.type ?? 'text').toLowerCase()) && !el.readOnly
  return false
}

export function sameKeyboard(a: KeyboardState, b: KeyboardState): boolean {
  return a.inset === b.inset && a.open === b.open
}
