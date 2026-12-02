import { useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'
import { copy } from '../content/index.ts'
import { caretAfterDigits, editPhone } from '../lib/validate.ts'
import { InlineError } from './States.tsx'

/*
 * 입력 (DESIGN.md 5.8, 5.12, 8장)
 * - 밑줄 입력: 라벨(label muted) 아래 4px, 52px, 1px line-2 밑줄. 포커스는 ink 밑줄, 오류는 warn 밑줄 + 아래 8px 오류 한 줄
 * - 안내(caption muted)와 오류는 aria-describedby로 입력에 연결. 오류가 있으면 aria-invalid
 * - 입력 글자는 16px 이상: 이름, 번호 19px(input-lg), 메모 16px(body)
 */

type NativeInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'className' | 'value' | 'onChange' | 'size' | 'aria-invalid' | 'aria-describedby' | 'id'
>

export interface TextFieldProps extends NativeInputProps {
  label: ReactNode
  value: string
  onValueChange: (value: string) => void
  /** 오류 문구. 있으면 밑줄이 warn이 되고 아래에 한 줄 */
  error?: string
  /** 안내 문구 (caption muted). 오류가 있어도 남긴다 */
  helper?: ReactNode
  /** 라벨 줄 오른쪽 끝 (예: 메모 "n/60") */
  aside?: ReactNode
  /** 글자 크기: 이름, 번호는 lg(19px), 메모는 body(16px) */
  textSize?: 'lg' | 'body'
  id?: string
  ref?: Ref<HTMLInputElement>
}

export function TextField({
  label,
  value,
  onValueChange,
  error,
  helper,
  aside,
  textSize = 'lg',
  id,
  ref,
  ...rest
}: TextFieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const helperId = `${inputId}-help`
  const errorId = `${inputId}-error`
  const describedBy = [helper ? helperId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3 text-label text-muted">
        <label htmlFor={inputId}>{label}</label>
        {aside}
      </div>
      <input
        ref={ref}
        id={inputId}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
        className={`field-line ${textSize === 'lg' ? 'text-input-lg' : 'text-body'}`}
      />
      {error ? (
        <InlineError id={errorId} className="mt-2">
          {error}
        </InlineError>
      ) : null}
      {helper ? (
        <p id={helperId} className="mt-2 text-caption text-muted">
          {helper}
        </p>
      ) : null}
    </div>
  )
}

/**
 * 번호 입력: 숫자만 받아 010-0000-0000으로 자동 하이픈 (5.12)
 * 값은 표시 형식 그대로 넘긴다. 저장, 검증은 validatePhone이 숫자만 꺼내 쓴다
 * 하이픈이 끼어들어도 커서가 끝으로 튀지 않게 숫자 기준으로 되돌린다
 */
export function PhoneField(props: Omit<TextFieldProps, 'type' | 'inputMode' | 'autoComplete' | 'textSize'>) {
  const { value, onValueChange, ref, ...rest } = props
  const inputRef = useRef<HTMLInputElement | null>(null)
  const caretDigits = useRef<number | null>(null)

  useLayoutEffect(() => {
    const el = inputRef.current
    const n = caretDigits.current
    if (!el || n === null || document.activeElement !== el) return
    caretDigits.current = null
    const pos = caretAfterDigits(value, n)
    el.setSelectionRange(pos, pos)
  }, [value])

  return (
    <TextField
      {...rest}
      ref={(el) => {
        inputRef.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) ref.current = el
      }}
      type="tel"
      inputMode="numeric"
      autoComplete="tel"
      maxLength={13}
      value={value}
      onValueChange={(raw) => {
        const el = inputRef.current
        const next = editPhone(value, raw, el?.selectionStart ?? raw.length)
        caretDigits.current = next.digitsBeforeCaret
        onValueChange(next.value)
      }}
    />
  )
}

export interface ConsentCheckProps {
  label: ReactNode
  /** true면 라벨 뒤에 "(필수)", false면 "(선택)". 없으면 표시하지 않는다 (내 기록의 수신 동의처럼 이미 동의를 받은 뒤) */
  required?: boolean
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** 보조 문구 (caption muted) */
  helper?: ReactNode
  /** 오류 문구 (label warn). 상자 테두리가 warn이 되고 보조 문구 아래에 한 줄 */
  error?: string
  /** 동의 상세 줄 (수집 항목, 이용 목적, 보유 기간). 있으면 행 오른쪽에 "내용 보기"를 두고 행 아래에 펼친다 */
  details?: readonly string[]
  /** 행 아래 한 줄 (caption, 동의 글자와 같은 시작선). 입력에 aria-describedby로 연결. 색은 넘기는 쪽이 정한다 */
  note?: ReactNode
  /** 바꿀 수 없음 (쓰기 잠금): 값은 보이고 상자와 글자를 흐리게 */
  disabled?: boolean
  name?: string
  id?: string
  ref?: Ref<HTMLInputElement>
}

/**
 * 동의 행: 최소 56px, 위아래 16px, 아래 1px line. 22px 정사각 상자, 체크 시 ink 면 + bg 색 체크 (5.12)
 * 체크 영역(label)을 누르면 바뀐다. 여러 행을 쌓으면 첫 행 위에 괘선을 두는 것은 부모가 맡는다
 * 필수 동의는 aria-required만 둔다. 브라우저 기본 검증 말풍선 대신 5.12 흐름(오류 한 줄, 첫 오류로 포커스)을 쓰려면
 * 폼에 noValidate를 붙이고 제출 때 직접 검사한다
 * 동의 상세(12/1 사용자 선택): 오른쪽 "내용 보기"(aria-expanded)가 행 아래 caption muted 목록을 펼친다.
 * 체크 영역과 링크의 터치 영역을 나누고, 펼침은 grid-template-rows 0fr → 1fr(t-open). 닫힌 목록은 inert
 */
export function ConsentCheck({
  label,
  required,
  checked,
  onCheckedChange,
  helper,
  error,
  details,
  note,
  disabled = false,
  name,
  id,
  ref,
}: ConsentCheckProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const helperId = `${inputId}-help`
  const errorId = `${inputId}-error`
  const detailsId = `${inputId}-details`
  const noteId = `${inputId}-note`
  const hasNote = note !== undefined && note !== null && note !== ''
  const describedBy =
    [helper ? helperId : '', error ? errorId : '', hasNote ? noteId : ''].filter(Boolean).join(' ') || undefined
  const mark = required === undefined ? null : required ? copy.ui.consent.required : copy.ui.consent.optional
  const [open, setOpen] = useState(false)
  const hasDetails = details !== undefined && details.length > 0

  return (
    <div className="border-b border-line">
      <div className="flex items-start gap-3">
        <label
          htmlFor={inputId}
          className={`flex min-h-touch-lg flex-1 items-start gap-4 py-4 ${disabled ? 'cursor-default' : 'cursor-pointer'} ${hasNote ? 'pb-2' : ''}`}
        >
          <span className="relative flex-none">
            <input
              ref={ref}
              id={inputId}
              name={name}
              type="checkbox"
              checked={checked}
              onChange={(e) => onCheckedChange(e.target.checked)}
              disabled={disabled}
              aria-required={required || undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              className="peer check-box block"
            />
            <svg
              viewBox="0 0 14 14"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 m-auto size-icon-check fill-none stroke-bg opacity-0 fx-state peer-checked:opacity-100"
              style={{ strokeWidth: 'var(--icon-check-stroke)' }}
            >
              <path d="M2.5 7.5l3 3 6-7" />
            </svg>
          </span>
          <span className={`min-w-0 text-body-sm ${disabled ? 'text-muted' : 'text-text'}`}>
            {label}
            {mark ? <> {mark}</> : null}
            {helper ? (
              <span id={helperId} className="block text-caption text-muted">
                {helper}
              </span>
            ) : null}
            {error ? (
              <span id={errorId} className="mt-1 block text-label text-warn">
                {error}
              </span>
            ) : null}
          </span>
        </label>
        {hasDetails ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((v) => !v)}
            className="mt-1 inline-flex min-h-touch flex-none items-center text-label whitespace-nowrap text-text link-rule fx-state hover:text-ink"
          >
            {copy.entry.consent.detailsToggle}
          </button>
        ) : null}
      </div>
      {hasNote ? (
        <p id={noteId} className="m-0 pb-4 pl-consent-indent text-caption">
          {note}
        </p>
      ) : null}
      {hasDetails ? (
        <div id={detailsId} className="fx-open" data-open={open}>
          <div inert={!open}>
            <ul className="m-0 grid list-none gap-1 p-0 pb-4 pl-consent-indent text-caption text-muted">
              {details.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  )
}
