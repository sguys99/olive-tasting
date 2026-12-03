import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Session } from '../api/index.ts'
import { copy, fillCopy } from '../content/index.ts'
import { BrandLogo } from './BrandLogo.tsx'
import { TextLink } from './Buttons.tsx'
import { SaveStatus, SessionSaveStatus } from './SaveStatus.tsx'
import { SwitchPersonPanel } from './SwitchPerson.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'

/*
 * 상단 바 (DESIGN.md 4.3, 5.2, 5.3)
 * - 모드 버튼은 모든 화면 오른쪽 위 같은 자리 (gutter 안쪽 끝)
 * - 영문 대문자 라벨(label-en)은 화면당 한 곳: 그룹명
 * - sticky. 기기 위쪽 안전 영역만큼 내려 둔다
 */

/** 영문 그룹명 (label-en muted). 바뀌면 읽어 준다 */
function GroupLabel({ children, live = false }: { children: ReactNode; live?: boolean }) {
  return (
    <span
      lang="en"
      aria-live={live ? 'polite' : undefined}
      className="font-en text-label-en whitespace-nowrap text-muted uppercase wdth-en"
    >
      {children}
    </span>
  )
}

export interface TastingTopBarProps {
  /** 영문 그룹명 (tasting.groupLabelsEn) */
  groupLabel: string
  /** 레일 (SymbolRail) */
  rail: ReactNode
  /** 진행률 (ProgressCount) */
  progress: ReactNode
  /** 저장 상태. 기본은 재전송 큐를 따르는 SaveStatus */
  status?: ReactNode
}

/** 시음 순서 상단 바: 1행 그룹명 + 저장 상태, 모드 버튼(간격 16px) / 2행 기호 레일 + 진행률. 아래 1px line */
export function TastingTopBar({ groupLabel, rail, progress, status = <SaveStatus /> }: TastingTopBarProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg px-gutter pt-(--safe-t)">
      <div className="flex h-bar-1 items-center justify-between gap-4 pt-1">
        <GroupLabel live>{groupLabel}</GroupLabel>
        <div className="flex items-center gap-4">
          {status}
          <ThemeToggle />
        </div>
      </div>
      <div className="flex h-bar-2 items-center justify-between gap-4">
        {rail}
        {progress}
      </div>
    </header>
  )
}

export interface DetailTopBarProps {
  /** 닫기가 돌아갈 경로 (시음 순서). 링크 주소이자 onClose가 없을 때의 이동 */
  closeTo: string
  /** 닫기 동작. 주면 링크 이동 대신 이것을 부른다 (시음 순서에서 왔으면 뒤로 가기). 새 탭 열기(보조 키)는 막지 않는다 */
  onClose?: () => void
  /** 닫기 글자. 기본 "시음 순서로", 내 기록에서 왔으면 "내 기록으로" */
  closeLabel?: string
  /** 영문 그룹명 */
  groupLabel: string
  /** 1부터 */
  index: number
  total: number
}

/** 상세 상단 바 56px: 왼쪽 닫기("시음 순서로", X 16px), 오른쪽 그룹명 + "4 / 6" + 모드 버튼 */
export function DetailTopBar({ closeTo, onClose, closeLabel, groupLabel, index, total }: DetailTopBarProps) {
  const t = copy.ui.detailBar
  const onClick = onClose
    ? (e: MouseEvent<HTMLAnchorElement>) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        onClose()
      }
    : undefined
  return (
    <header className="sticky top-0 z-20 bg-bg px-gutter pt-(--safe-t)">
      <div className="flex h-bar-h items-center justify-between gap-4">
        <Link
          to={closeTo}
          onClick={onClick}
          className="-ml-1 inline-flex min-h-touch min-w-touch items-center gap-3 px-1 text-body-sm text-text no-underline fx-state hover:text-ink"
        >
          <svg
            viewBox="0 0 16 16"
            aria-hidden="true"
            className="icon-line size-icon-x flex-none"
            style={{ strokeWidth: 'var(--icon-x-stroke)' }}
          >
            <path d="M2 2l12 12M14 2L2 14" />
          </svg>
          {closeLabel ?? t.close}
        </Link>
        <div className="flex items-center gap-4">
          <p className="flex items-baseline gap-4 font-en text-meta-en whitespace-nowrap text-muted">
            <GroupLabel>{groupLabel}</GroupLabel>
            <span aria-hidden="true" className="wdth-num">
              {index} / {total}
            </span>
            <span className="sr-only">
              {fillCopy(t.positionSr, { index: String(index), total: String(total) })}
            </span>
          </p>
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}

/**
 * 탭 화면(코스, 내 기록) 상단: 왼쪽 로고, 오른쪽 저장 상태, 나가기, 모드 버튼(간격 16px). 고정하지 않는다
 * 메인과 같은 로고 자리(위 chrome-top), 모드 버튼은 모든 화면 오른쪽 위 같은 자리 (5.3)
 * 저장 상태는 시음 순서와 같은 규칙으로 거른다 (등록 실패 세션에는 "저장 실패"를 보이지 않음)
 * 나가기(decisions.md 2026-12-03): 누르면 바로 아래에 확인 영역을 펼친다. 취소하면 포커스를 나가기로 되돌린다
 */
export function PageTopBar({ session }: { session: Session }) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const cancel = () => {
    setOpen(false)
    // 닫힌 뒤 렌더된 버튼으로
    requestAnimationFrame(() => triggerRef.current?.querySelector('button')?.focus())
  }
  return (
    <>
      <header className="flex items-center justify-between gap-4 px-gutter pt-(--chrome-top)">
        <BrandLogo className="w-(--logo-w)" />
        <div className="flex items-center gap-4">
          <SessionSaveStatus session={session} />
          <span ref={triggerRef} className="contents">
            <TextLink onClick={() => setOpen((v) => !v)}>{copy.records.switch.action}</TextLink>
          </span>
          <ThemeToggle />
        </div>
      </header>
      {open ? <SwitchPersonPanel session={session} onCancel={cancel} /> : null}
    </>
  )
}
