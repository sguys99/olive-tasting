// 메모 입력 (DESIGN.md 5.8, 입력 예외 처리): 한글 조합 중에는 자르지 않고 저장도 미룬다
// 조합이 끝나면 60자에 맞춰 자르고 onCommit으로 넘긴다. 전송 디바운스(1.5초)는 src/api 큐가 맡는다
// 판단은 src/lib/tastingInput.ts reduceImeText (브라우저별 이벤트 순서 주석 참고)
import {
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CompositionEvent,
  type FocusEvent,
} from 'react'
import { MEMO_MAX } from '../lib/validate.ts'
import { initImeText, memoLength, reduceImeText, type ImeTextEvent, type ImeTextState } from '../lib/tastingInput.ts'

export interface ImeTextOptions {
  /** 바깥 값 (세션의 메모). 조합 중이 아닐 때 바뀌면 입력란에 반영한다 (다른 기기 기록 복원 등) */
  value: string
  /** 조합이 끝난 값을 저장한다. 같은 값은 두 번 부르지 않는다 */
  onCommit: (value: string) => void
  max?: number
}

export interface ImeText {
  /** 입력란에 그릴 값 */
  value: string
  /** 표시 글자 수 (n/60). 사람이 보는 글자 기준 */
  length: number
  composing: boolean
  /**
   * <input>에 펼쳐 넣는다. 기본 maxLength는 넣지 않는다
   * (iOS Safari, 일부 안드로이드 키보드에서 maxlength가 조합 중 글자를 잘라 마지막 음절이 깨지거나 두 번 들어감.
   *  maxlength는 UTF-16 단위로 세어 이모지를 2자로 센다)
   */
  inputProps: {
    value: string
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void
    onCompositionStart: () => void
    onCompositionEnd: (e: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) => void
    onBlur: (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  }
}

export function useImeText({ value: external, onCommit, max = MEMO_MAX }: ImeTextOptions): ImeText {
  const [state, setState] = useState<ImeTextState>(() => initImeText(external))
  // 이벤트가 렌더 사이에 연달아 올 때(Safari compositionend → input) 최신 상태로 판단하기 위한 사본
  const latest = useRef(state)
  useLayoutEffect(() => {
    latest.current = state
  })

  // 바깥 값이 바뀌면 렌더 중에 맞춘다 (React의 "props 변화에 따라 state 조정" 방식)
  if (external !== state.source) {
    const synced = reduceImeText(state, { type: 'external', value: external }, max).state
    if (synced !== state) setState(synced)
  }

  const dispatch = (event: ImeTextEvent) => {
    const step = reduceImeText(latest.current, event, max)
    latest.current = step.state
    setState(step.state)
    if (step.commit !== undefined) onCommit(step.commit)
  }

  return {
    value: state.value,
    length: memoLength(state.value),
    composing: state.composing,
    inputProps: {
      value: state.value,
      onChange: (e) => {
        const native = e.nativeEvent as Partial<InputEvent>
        dispatch({ type: 'change', value: e.target.value, isComposing: native.isComposing === true })
      },
      onCompositionStart: () => dispatch({ type: 'compositionstart' }),
      onCompositionEnd: (e) => dispatch({ type: 'compositionend', value: e.currentTarget.value }),
      onBlur: (e) => dispatch({ type: 'blur', value: e.currentTarget.value }),
    },
  }
}
