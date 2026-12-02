import type { ReactNode } from 'react'
import { copy } from '../content/index.ts'

/*
 * 로딩, 빈 상태, 오류 (DESIGN.md 5.14)
 * - 스피너, 스켈레톤, shimmer 없음. 기다림은 저장 상태 자리와 같은 5px 점 숨쉬기 + 짧은 글자
 * - 빈 상태는 한 줄 muted 평서문 + 할 수 있는 행동 하나
 * - 오류는 warn 한 줄. 경고 아이콘, 빨간 면 없음
 */

/** 데이터 대기: 5px muted 점이 900ms 숨쉬기 + caption muted "불러오는 중". 움직임 줄이기에서는 점이 멈춘다 */
export function LoadingState({ label = copy.ui.loading, className = '' }: { label?: string; className?: string }) {
  return (
    <p role="status" className={`inline-flex items-center gap-2 text-caption text-muted ${className}`}>
      <span aria-hidden="true" className="size-dot-sm flex-none rounded-dot bg-muted fx-breathe" />
      {label}
    </p>
  )
}

/**
 * 빈 상태: 한 줄 평서문(body-sm muted) + 행동 링크 하나(보통 RecordLink)
 * 예: "아직 기록 전입니다" + "이 병 기록하기"
 */
export function EmptyState({
  message,
  action,
  className = '',
}: {
  message: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={`flex flex-col items-start ${className}`}>
      <p className="text-body-sm text-muted">{message}</p>
      {action}
    </div>
  )
}

/** 오류 한 줄 (label warn). 입력 아래에 두고 id를 aria-describedby로 연결한다 */
export function InlineError({ id, children, className = '' }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <p id={id} className={`text-label text-warn ${className}`}>
      {children}
    </p>
  )
}
