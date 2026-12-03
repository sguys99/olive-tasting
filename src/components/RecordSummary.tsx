import type { MouseEventHandler } from 'react'
import { copy, RATING_OPTIONS } from '../content/index.ts'
import { isChecked, type TastingRecord } from '../lib/record.ts'
import { RecordLink, SrLabel } from './Buttons.tsx'

/*
 * 내 기록 요약 (DESIGN.md 5.13 "내 기록", 5.14 빈 상태): 제품 상세와 내 기록 화면이 같이 쓴다
 * - gold 점 + 선호(input-lg ink), 태그(body-sm, 쉼표), 메모(body text, 왼쪽 1px line-2 + 16px 들여쓰기), "기록 고치기"
 * - 기록 없음(선호 전): "아직 기록 전입니다" + "이 병 기록하기"
 * - 쓰기 잠금(기기 시계, 서버 거부)이면 기록으로 가는 링크를 두지 않는다 (editTo null, 5.14)
 * - 카드, 배지 없이 글자와 선 하나로만
 */

export interface RecordSummaryProps {
  /** 그 병의 기록. 선호가 없으면 기록 전으로 본다 */
  record: TastingRecord | null | undefined
  /** "기록 고치기", "이 병 기록하기"가 가는 곳 (시음 순서의 그 병). null이면 링크 없음 (쓰기 잠금) */
  editTo: string | null
  /** 이동 방식을 바꿀 때(상세: 뒤로 가기) preventDefault. 없으면 그대로 이동 */
  onEdit?: MouseEventHandler<HTMLElement>
  /** 반복되는 링크를 구분하는 읽기용 꼬리 (예: ", ① 트로피코 4Drops") */
  srSuffix?: string
}

export function RecordSummary({ record, editTo, onEdit, srSuffix }: RecordSummaryProps) {
  const t = copy.detail
  const name = (label: string) => (srSuffix ? <SrLabel sr={srSuffix}>{label}</SrLabel> : label)
  const link = (label: string) =>
    editTo === null ? null : onEdit ? (
      <RecordLink to={editTo} onClick={onEdit}>
        {name(label)}
      </RecordLink>
    ) : (
      <RecordLink to={editTo}>{name(label)}</RecordLink>
    )

  if (!record || !isChecked(record)) {
    return (
      <div className="grid gap-3">
        <p className="text-body-sm text-muted">{t.noRecord}</p>
        {link(t.recordAction)}
      </div>
    )
  }
  const label = RATING_OPTIONS.find((o) => o.value === record.rating)?.label
  const memo = record.memo.trim()
  return (
    <div className="grid gap-3">
      <p className="flex items-center gap-3 text-input-lg text-ink">
        <span aria-hidden="true" className="size-dot flex-none rounded-dot bg-gold" />
        {label}
      </p>
      {record.tags.length > 0 ? <p className="text-body-sm text-text">{record.tags.join(', ')}</p> : null}
      {memo ? <p className="border-l border-line-2 pl-4 text-body text-text">{memo}</p> : null}
      {record.tags.length === 0 && !memo ? <p className="text-body-sm text-muted">{t.noTagsMemo}</p> : null}
      {link(t.editAction)}
    </div>
  )
}
