import { useId, type ReactNode } from 'react'

/**
 * 섹션 (DESIGN.md 5.1, 5.13): 위 40px, 1px line 괘선, 안쪽 위 20px, 소제목 body-sm 500 muted(아래 16px)
 * 카드 박스 없이 괘선과 여백으로만 구획한다. 제품 상세와 내 기록이 같이 쓴다
 */
export function Section({
  title,
  children,
  rule = true,
}: {
  title: string
  children: ReactNode
  /** false: 위 괘선 없이 위 40px만 (바로 위 요소의 아래 괘선이 구획을 겸할 때) */
  rule?: boolean
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={rule ? 'mt-10 border-t border-line pt-5' : 'mt-10'}>
      <h2 id={id} className="mb-4 text-body-sm font-medium text-muted">
        {title}
      </h2>
      {children}
    </section>
  )
}
