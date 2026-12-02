import type { CSSProperties, Ref } from 'react'
import { assetUrl, type Product, type Rating } from '../content/index.ts'

/*
 * 제품 무대 (DESIGN.md 5.5, 6장, 7.3): 시음 순서 슬라이드의 위쪽
 * - 288px, 병 236px 아래 정렬, 큰 기호 mark-xl 왼쪽 위. 그림, 위치는 tasting.css(.stage)
 * - 빛은 병 뒤 후광이 아니라 바닥 타원. 세기는 선호(매우 좋음 1, 좋음 .8, 보통 .62, 미기록 .5)이고 현재 병에만 켜진다
 *   (현재 여부는 부모 슬라이드의 data-lit이 정한다)
 * - 병 플레어(7.3)는 lampRef 칸에 fx-flare를 다시 붙여 재생한다 (Tasting.tsx)
 * - 이미지는 width, height를 넣어 자리를 먼저 잡는다. 늦으면 기호와 바닥 빛만 먼저 보인다 (5.14)
 */

export interface ProductStageProps {
  product: Product
  /** 고른 선호. 없으면 미기록 세기 */
  rating: Rating | undefined
  /** 플레어를 거는 칸 */
  lampRef?: Ref<HTMLSpanElement>
  /** 처음 보이는 병과 이웃만 바로 받고, 나머지는 lazy */
  eager?: boolean
  /**
   * tasting: 시음 순서 슬라이드 (288px, 병 236px, 현재 병만 빛)
   * detail: 제품 상세 (272px, 병 200px, 늘 켜진 병 + 80ms 뒤 점등 fx-lamp). 병이 바뀌면 key로 다시 그려 점등을 다시 재생한다 (detail.css)
   * favorite: 오늘의 최애 (시음 순서 무대 치수, 늘 켜진 병, 바닥 빛 floor-o-favorite, 연출 없음. results.css)
   */
  variant?: 'tasting' | 'detail' | 'favorite'
}

export function ProductStage({ product, rating, lampRef, eager = false, variant = 'tasting' }: ProductStageProps) {
  const style = { '--floor-o': `var(--floor-o-${rating ?? 0})` } as CSSProperties
  const detail = variant === 'detail'
  const lead = variant !== 'tasting'
  return (
    <div className="stage" data-variant={variant === 'tasting' ? undefined : variant} style={style}>
      <span aria-hidden="true" className="stage-floor" />
      <span aria-hidden="true" className="stage-contact" />
      <span aria-hidden="true" className="stage-mark font-mark text-mark-xl text-ink tabular-nums">
        {product.symbol}
      </span>
      <span ref={lampRef} className={detail ? 'stage-lamp fx-lamp' : 'stage-lamp'}>
        <img
          className="stage-bottle"
          src={assetUrl(product.image.src)}
          width={product.image.width}
          height={product.image.height}
          alt={product.image.alt}
          loading={eager || variant === 'favorite' ? 'eager' : 'lazy'}
          fetchPriority={lead ? 'high' : undefined}
          decoding="async"
          draggable={false}
        />
      </span>
    </div>
  )
}
