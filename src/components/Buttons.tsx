import type { ButtonHTMLAttributes, MouseEventHandler, ReactNode } from 'react'
import { Link } from 'react-router'
import { copy } from '../content/index.ts'
import { Arrow } from './Arrow.tsx'

/*
 * 버튼과 링크 (DESIGN.md 5.11, 7.1)
 * - 모서리 0, 그림자 없음. 면은 bg-2 하나, 경계는 1px 선
 * - 눌림은 fx-press(scale .985, t-press), 색 변화는 t-fast
 * - 글자는 왼쪽 정렬. 화살표는 이동과 새 탭에만
 */

/**
 * 보이는 글자 + 읽기용 꼬리를 한 문장으로 읽힌다 (예: "제품 보기, ① 트로피코 4Drops")
 * sr-only(position: absolute)는 블록처럼 다뤄져 앞뒤에 공백이 끼므로("제품 보기 , ①") 읽기 이름 전체를 sr-only 하나에 담고 보이는 글자는 aria-hidden
 */
export function SrLabel({ children, sr }: { children: ReactNode; sr: ReactNode }) {
  return (
    <>
      <span aria-hidden="true">{children}</span>
      <span className="sr-only">
        {children}
        {sr}
      </span>
    </>
  )
}

type PrimaryButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children' | 'disabled'> & {
  children: ReactNode
}

/**
 * 주요 버튼: bg-2 면 + 1px muted 선, 56px. 화면당 하나, ActionBar 안에 두어 하단에 고정한다
 * 기본 type="button". 폼 제출은 type="submit"과 form을 넘긴다
 * 비활성 상태는 두지 않는다. 시작 버튼도 늘 누를 수 있고, 누르면 검사해 첫 오류로 포커스를 옮긴다 (5.12)
 */
export function PrimaryButton({ children, type = 'button', ...rest }: PrimaryButtonProps) {
  return (
    <button
      type={type}
      {...rest}
      className="group flex min-h-touch-lg w-full items-center justify-between gap-3 border border-muted bg-bg-2 px-5 text-left text-body font-medium tracking-button text-ink fx-press hover:border-text"
    >
      {children}
    </button>
  )
}

/**
 * 선 버튼: 투명 + 1px line-2 선. 상세의 구매 버튼처럼 바깥 사이트를 새 탭으로 연다 (rel="noopener")
 * 글자 오른쪽 끝에 ↗. 읽기 이름에는 "새 탭에서 열림"을 덧붙인다
 * meta: ↗ 앞의 보조 정보(예: 기본 링크 용량 "500ml"), body-sm muted. 읽기 이름에도 "구매하기, 500ml"로 들어간다
 * onClick은 이동을 막지 않는다 (클릭 기록용)
 */
export function LineButton({
  href,
  children,
  onClick,
  meta,
}: {
  href: string
  children: ReactNode
  onClick?: MouseEventHandler<HTMLAnchorElement>
  meta?: string
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      onClick={onClick}
      className="group flex min-h-touch-lg w-full items-center justify-between gap-3 border border-line-2 px-5 text-body font-medium tracking-button text-ink no-underline fx-press hover:border-text hover:bg-wash-1 active:bg-wash-2"
    >
      <span>
        <SrLabel sr={`${meta ? `, ${meta}` : ''}${copy.ui.newTabSr}`}>{children}</SrLabel>
      </span>
      {meta ? (
        <span className="flex flex-none items-center gap-3">
          <span aria-hidden="true" className="font-en text-body-sm font-normal text-muted wdth-en">
            {meta}
          </span>
          <Arrow kind="external" />
        </span>
      ) : (
        <Arrow kind="external" />
      )}
    </a>
  )
}

/**
 * 앱 안 이동(to) 또는 같은 화면의 동작(onClick). to와 함께 준 onClick은 이동을 막지 않는다 (떠나기 전 남은 기록 보내기 등)
 * 이동 방식을 바꿀 때만(상세 닫기를 뒤로 가기로) onClick에서 event.preventDefault()를 부른다. state는 이동 상태
 */
type LinkTarget =
  | { to: string; state?: unknown; onClick?: MouseEventHandler<HTMLElement> }
  | { to?: never; state?: never; onClick: MouseEventHandler<HTMLElement> }

type LinkProps = LinkTarget & { children: ReactNode; className?: string }

function LinkOrButton({ to, state, onClick, className, children }: LinkProps & { className: string }) {
  if (to !== undefined) {
    return (
      <Link to={to} state={state} onClick={onClick} className={className}>
        {children}
      </Link>
    )
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {children}
    </button>
  )
}

/**
 * 텍스트 링크 ("제품 보기"): label text, 영역 아래 9px 위에 1px line-2 밑줄, hover 시 ink 밑줄
 * 글자가 작아도 영역은 44px
 * arrow: 다른 화면으로 가는 링크(토스트의 "결과 보기 →"). 화살표는 글자 뒤 8px, 밑줄은 바깥 구매 링크처럼 화살표까지
 */
export function TextLink({ className = '', children, arrow = false, ...props }: LinkProps & { arrow?: boolean }) {
  return (
    <LinkOrButton
      {...props}
      className={`inline-flex min-h-touch flex-none items-center text-label text-text no-underline link-rule ${arrow ? 'group gap-2' : ''} ${className}`}
    >
      {children}
      {arrow ? <Arrow kind="next" /> : null}
    </LinkOrButton>
  )
}

/**
 * 기록 이동 링크 ("기록 고치기", "이 병 기록하기"): body-sm text, 글자 바로 아래 1px line-2
 * 텍스트 링크보다 한 단계 크다. 기록 영역의 끝에 하나만 둔다
 * arrow: 다른 화면으로 가는 링크("오일 결과 보기 →"). 화살표는 밑줄 밖, "다음 A →"와 같은 8px 간격
 */
export function RecordLink({ className = '', children, arrow = false, ...props }: LinkProps & { arrow?: boolean }) {
  return (
    <LinkOrButton
      {...props}
      className={`group inline-flex min-h-touch items-center gap-2 self-start text-body-sm text-text no-underline ${className}`}
    >
      <span className="border-b border-line-2 fx-state group-hover:border-ink">{children}</span>
      {arrow ? <Arrow kind="next" /> : null}
    </LinkOrButton>
  )
}

/**
 * 바깥 사이트 텍스트 링크 ("100ml 구매하기 ↗"): 텍스트 링크 크기(label text, 44px 영역), 새 탭, rel="noopener"
 * 상세의 보조 구매 링크와 내 기록의 구매 링크. srSuffix는 반복되는 링크를 구분하는 읽기용 꼬리(예: ", ① 트로피코 4Drops")
 * onClick은 이동을 막지 않는다 (클릭 기록용)
 */
export function ExternalTextLink({
  href,
  children,
  srSuffix = '',
  onClick,
}: {
  href: string
  children: ReactNode
  srSuffix?: string
  onClick?: MouseEventHandler<HTMLAnchorElement>
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      onClick={onClick}
      className="group inline-flex min-h-touch items-center gap-2 text-label text-text no-underline link-rule"
    >
      <span>
        <SrLabel sr={`${srSuffix}${copy.ui.newTabSr}`}>{children}</SrLabel>
      </span>
      <Arrow kind="external" />
    </a>
  )
}

/**
 * 선 버튼 모양의 같은 화면 동작 (예: "닫고 입장 화면으로"). LineButton과 같은 면과 선, 화살표 없음
 * busy면 aria-busy + 5px 점 숨쉬기와 busyLabel (기록 마치기의 "보내는 중"과 같은 표현)
 */
export function LineActionButton({
  children,
  onClick,
  busy = false,
  busyLabel,
}: {
  children: ReactNode
  onClick: MouseEventHandler<HTMLButtonElement>
  busy?: boolean
  busyLabel?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-busy={busy || undefined}
      className="flex min-h-touch-lg w-full items-center gap-3 border border-line-2 px-5 text-left text-body font-medium tracking-button text-ink fx-press hover:border-text hover:bg-wash-1 active:bg-wash-2"
    >
      {busy ? (
        <>
          <span aria-hidden="true" className="size-dot-sm flex-none rounded-dot bg-text fx-breathe" />
          {busyLabel ?? children}
        </>
      ) : (
        children
      )}
    </button>
  )
}
