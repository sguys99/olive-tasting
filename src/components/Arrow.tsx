/**
 * 화살표 (DESIGN.md 5.11). 이동(← →)과 새 탭(↗)에만 쓴다
 * 아이콘이 아니라 IBM Plex Sans KR 300 글자(Tasting KR 300 서브셋). 읽기에서는 빠지고(aria-hidden), 뜻은 옆 글자가 전한다
 * Bricolage에는 ↗가 없고, 영문 스택이면 기기마다 Arial, Roboto 화살표로 달라지므로 한글 스택(font-ko)으로 모든 기기에서 같은 모양을 쓴다
 * → 와 ↗ 는 부모(.group)에 hover하면 3px 오른쪽으로 (fx-nudge). ←는 움직이지 않는다
 */
// U+FE0E(텍스트 표시 선택자): 삼성 인터넷, 카카오톡 인앱에서 ↗ 등이 이모지로 바뀌지 않게
const GLYPH = { next: '→\uFE0E', prev: '←\uFE0E', external: '↗\uFE0E' } as const

export type ArrowKind = keyof typeof GLYPH

export function Arrow({ kind, className = '' }: { kind: ArrowKind; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex-none font-ko font-light ${kind === 'prev' ? '' : 'fx-nudge'} ${className}`}
    >
      {GLYPH[kind]}
    </span>
  )
}
