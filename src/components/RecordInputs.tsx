import type { ReactNode } from 'react'
import { RATING_OPTIONS, type FlavorTag, type Rating } from '../content/index.ts'
import type { ImeText } from './useImeText.ts'

/*
 * 기록 카드 입력 (DESIGN.md 5.6~5.8, 8장, 선택 2 A안)
 * - 선호 3칸, 향미 태그 3열 x 2행, 한 줄 메모. 모서리 0, 카드 박스 없이 1px 괘선
 * - 쓰기 잠금(기록 기간 끝)이면 locked: aria-disabled, 고르지 않은 칸은 dim 글자(5.14). 고른 값은 그대로 읽힌다. 누르면 부모가 이유를 토스트로 알린다
 * - 값 판단(같은 값 재전송 방지, 3개 제한, 60자)은 useTastingRecords와 src/lib가 맡는다. 여기는 그리기만
 */

export interface RatingPickerProps {
  /** 읽기 이름 "① 선호" */
  label: string
  value: Rating | undefined
  locked?: boolean
  onPick: (rating: Rating) => void
}

/** 선호 3단계: 3칸 균등 56px, 위아래와 칸 사이 1px line. 선택 칸은 bg-2 면, ink 글자, 글자 앞 gold 점(fx-dot) */
export function RatingPicker({ label, value, locked = false, onPick }: RatingPickerProps) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 border-y border-line">
      {RATING_OPTIONS.map((option, i) => {
        const on = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            aria-disabled={locked || undefined}
            onClick={() => onPick(option.value)}
            className={`flex min-h-touch-lg items-center justify-center text-body-sm fx-state ${i > 0 ? 'border-l border-line' : ''} ${on ? 'bg-bg-2 text-ink' : locked ? 'text-dim' : 'text-muted active:bg-wash-1'}`}
          >
            {/* 글자만 칸 가운데. 점은 글자 앞 8px에 띄워 비선택 칸의 빈 점 자리가 글자를 밀지 않게 한다 (12/3) */}
            <span className="relative">
              <span
                aria-hidden="true"
                data-on={on}
                className="absolute inset-y-0 right-full my-auto mr-2 size-dot rounded-dot bg-gold fx-dot"
              />
              {option.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export interface FlavorTagPickerProps {
  /** 머리줄 id. 태그 묶음의 aria-labelledby */
  id: string
  title: string
  /** "n/3" */
  count: string
  options: readonly FlavorTag[]
  selected: readonly FlavorTag[]
  /** 3개가 찼으면 비선택 태그를 dim으로 */
  full: boolean
  locked?: boolean
  onToggle: (tag: FlavorTag) => void
}

/** 향미 태그: 머리줄(label muted + n/3) 아래 8px, 3열 간격 8px, 44px, 1px line 테두리. 선택은 ink 테두리, bg-2 면 */
export function FlavorTagPicker({ id, title, count, options, selected, full, locked = false, onToggle }: FlavorTagPickerProps) {
  return (
    <div>
      <p id={id} className="mb-2 flex items-baseline justify-between gap-3 text-label text-muted">
        <span>{title}</span>
        <span className="font-en text-meta-en wdth-num text-text">{count}</span>
      </p>
      <div role="group" aria-labelledby={id} className="grid grid-cols-3 gap-2">
        {options.map((tag) => {
          const on = selected.includes(tag)
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={on}
              aria-disabled={locked || undefined}
              onClick={() => onToggle(tag)}
              className={`min-h-touch border text-body-sm fx-press-tag ${on ? 'border-ink bg-bg-2 text-ink' : `border-line ${full || locked ? 'text-dim' : 'text-text'}`}`}
            >
              {tag}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export interface MemoFieldProps {
  id: string
  label: string
  /** "n/60". 60에서 멈춘다 */
  counter: string
  placeholder: string
  /** 아래 안내 "익명으로 결과에 공유됩니다". 생략 금지 (5.8) */
  note: ReactNode
  /** useImeText의 inputProps (한글 조합 중에는 자르지 않는다. 네이티브 maxlength 없음) */
  inputProps: ImeText['inputProps']
  readOnly?: boolean
}

/** 한 줄 메모: 라벨 줄(label muted + n/60) 바로 아래 52px 밑줄 입력(16px), 아래 8px 안내 caption muted */
export function MemoField({ id, label, counter, placeholder, note, inputProps, readOnly = false }: MemoFieldProps) {
  const noteId = `${id}-note`
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-label text-muted">
        <label htmlFor={id}>{label}</label>
        <span className="font-en text-meta-en wdth-num">{counter}</span>
      </div>
      <input
        id={id}
        type="text"
        enterKeyHint="done"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        readOnly={readOnly}
        aria-describedby={noteId}
        {...inputProps}
        onKeyDown={(e) => {
          // 한 줄 메모: 완료(Enter)는 키보드를 닫는다. 조합 중 Enter는 조합 확정이라 넘긴다
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
        }}
        className="field-line text-body"
      />
      <p id={noteId} data-memo-note className="mt-2 text-caption text-muted">
        {note}
      </p>
    </div>
  )
}
