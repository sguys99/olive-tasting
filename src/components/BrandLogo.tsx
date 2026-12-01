import { assetUrl, copy } from '../content/index.ts'
import { useTheme } from './theme.ts'

/**
 * 워드마크 로고 (DESIGN.md 6장). 다크는 밝은 로고, 라이트는 어두운 로고
 * 폭은 className으로 정하고 높이는 비율대로. width, height 속성으로 자리를 미리 잡는다
 */
export function BrandLogo({ className = '' }: { className?: string }) {
  const theme = useTheme()
  const { logo } = copy.brand
  return (
    <img
      src={assetUrl(theme === 'light' ? logo.onLight : logo.onDark)}
      width={logo.width}
      height={logo.height}
      alt={logo.alt}
      decoding="async"
      className={`h-auto ${className}`}
    />
  )
}
