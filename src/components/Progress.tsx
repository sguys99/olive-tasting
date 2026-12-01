import { Fragment } from 'react'
import { copy, fillCopy, type Product, type ProductId } from '../content/index.ts'
import { isCircledSymbol } from '../lib/symbol.ts'

/*
 * 기호 레일과 진행률 (DESIGN.md 3.4, 5.4, 8장)
 * - 레일은 기록 여부만 보여 준다. 고른 선호는 표시하지 않는다
 * - 기호는 배지, 원, 색 구분 없이 글자만. 오일과 발사믹 사이는 1px x 18px line-2 세로선
 */

export interface SymbolRailProps {
  /** 시음 순서대로 (getProducts) */
  products: readonly Product[]
  /** 선호를 고른 제품 */
  recorded: ReadonlySet<ProductId>
  currentId: ProductId
  onSelect: (id: ProductId) => void
}

/** 기호 레일: 44x48 버튼, mark-md. 기본 dim, 기록됨 muted + 아래 8px에 12x1 밑선, 현재 ink(기록됨이면 밑선 유지) */
export function SymbolRail({ products, recorded, currentId, onSelect }: SymbolRailProps) {
  return (
    // 첫 기호의 글자가 gutter 선에 오도록 버튼 안 여백만큼 왼쪽으로
    <nav aria-label={copy.ui.rail.label} className="-ml-2 flex items-center">
      {products.map((p, i) => {
        const isCurrent = p.id === currentId
        const isRecorded = recorded.has(p.id)
        const groupStarts = i > 0 && products[i - 1]?.group !== p.group
        const color = isCurrent ? 'text-ink' : isRecorded ? 'text-muted' : 'text-dim'
        return (
          <Fragment key={p.id}>
            {groupStarts ? <span aria-hidden="true" className="mx-2 h-rail-sep w-px flex-none bg-line-2" /> : null}
            <button
              type="button"
              onClick={() => onSelect(p.id)}
              aria-label={`${p.symbol} ${p.nameKo}`}
              aria-current={isCurrent ? 'true' : undefined}
              data-recorded={isRecorded || undefined}
              className={`relative grid h-rail-h w-rail-w flex-none place-items-center font-mark font-normal tabular-nums fx-state after:absolute after:bottom-(--rail-mark-y) after:left-1/2 after:h-px after:w-rail-mark after:-translate-x-1/2 after:bg-current after:opacity-0 after:transition-opacity after:duration-(--t-fast) data-recorded:after:opacity-100 ${isCircledSymbol(p.symbol) ? 'text-mark-md-circled' : 'text-mark-md'} ${color}`}
            >
              <span aria-hidden="true">{p.symbol}</span>
            </button>
          </Fragment>
        )
      })}
    </nav>
  )
}

/**
 * 진행률 n/6: 분자 numeral ink, 분모 meta-en muted (Bricolage wdth 85). 카운트업 없이 값만 바뀐다
 * 읽기에서는 "6병 중 2병 기록"
 */
export function ProgressCount({ done, total }: { done: number; total: number }) {
  return (
    <p className="font-en whitespace-nowrap wdth-num">
      <span aria-hidden="true">
        <span className="text-numeral text-ink">{done}</span>
        <span className="text-meta-en text-muted">/{total}</span>
      </span>
      <span className="sr-only">{fillCopy(copy.ui.progress.sr, { done: String(done), total: String(total) })}</span>
    </p>
  )
}
