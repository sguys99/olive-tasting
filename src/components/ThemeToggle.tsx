import { copy } from '../content/index.ts'
import { setTheme, useTheme, type Theme } from './theme.ts'

/**
 * 모드 버튼 (DESIGN.md 5.3). 모든 화면 오른쪽 위 같은 자리
 * 누르면 될 모드를 보여 준다: 다크일 때 해 + "밝게", 라이트일 때 달 + "어둡게"
 * 두 면을 한 칸에 겹쳐 폭을 긴 쪽에 맞추고 오른쪽 정렬해, 바뀔 때 옆 요소가 흔들리지 않게 한다
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const theme = useTheme()
  const next: Theme = theme === 'light' ? 'dark' : 'light'
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className={`-mr-1 inline-grid min-h-touch min-w-touch flex-none items-center justify-items-end px-1 text-label text-muted transition-colors duration-(--t-fast) ease-light hover:text-ink active:text-ink ${className}`}
    >
      <ThemeFace target="light" active={next === 'light'} />
      <ThemeFace target="dark" active={next === 'dark'} />
    </button>
  )
}

/** 버튼의 한 면. 보이지 않는 면은 읽기 트리에서도 빠진다 */
function ThemeFace({ target, active }: { target: Theme; active: boolean }) {
  return (
    <span
      data-active={active || undefined}
      aria-hidden={active ? undefined : true}
      className={`theme-face col-start-1 row-start-1 inline-flex items-center gap-2 ${active ? '' : 'invisible opacity-0'}`}
    >
      {target === 'light' ? <SunIcon /> : <MoonIcon />}
      <span>
        {target === 'light' ? copy.theme.toLight : copy.theme.toDark}
        <span className="sr-only">{copy.theme.srSuffix}</span>
      </span>
    </span>
  )
}

function SunIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="icon-line size-(--icon-sun) flex-none">
      <circle cx="8" cy="8" r="2.9" />
      <path d="M8 1.2v1.9M8 12.9v1.9M1.2 8h1.9M12.9 8h1.9M3.2 3.2l1.35 1.35M11.45 11.45l1.35 1.35M3.2 12.8l1.35-1.35M11.45 4.55l1.35-1.35" />
    </svg>
  )
}

/** 초승달. 해와 같은 선 굵기, 크기, 둥근 끝 */
function MoonIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="icon-line size-(--icon-sun) flex-none">
      <path strokeLinejoin="round" d="M13.45 8.9A5.29 5.29 0 1 1 7.1 2.55a4.6 4.6 0 0 0 6.35 6.35z" />
    </svg>
  )
}
