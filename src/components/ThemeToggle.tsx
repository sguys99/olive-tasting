import { copy } from '../content/index.ts'
import { setTheme, useTheme } from './theme.ts'

/**
 * 밝게 버튼 (DESIGN.md 5.3). 모든 화면 오른쪽 위 같은 자리
 * 전등 스위치처럼 누르면 켜지고(라이트) 다시 누르면 꺼진다. 글자는 상태와 무관하게 "밝게"
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const theme = useTheme()
  const on = theme === 'light'
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => setTheme(on ? 'dark' : 'light')}
      className={`group -mr-1 inline-flex min-h-touch min-w-touch flex-none items-center justify-center gap-2 px-1 text-label text-muted transition-colors duration-(--t-fast) ease-light hover:text-ink active:text-ink aria-pressed:text-ink ${className}`}
    >
      <svg
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="icon-line size-(--icon-sun)"
      >
        <circle
          cx="8"
          cy="8"
          r="2.9"
          className="fill-transparent transition-colors duration-(--t-fast) ease-light group-aria-pressed:fill-current"
        />
        <path d="M8 1.2v1.9M8 12.9v1.9M1.2 8h1.9M12.9 8h1.9M3.2 3.2l1.35 1.35M11.45 11.45l1.35 1.35M3.2 12.8l1.35-1.35M11.45 4.55l1.35-1.35" />
      </svg>
      <span>{copy.theme.toggle}</span>
      <span className="sr-only">{copy.theme.toggleSrSuffix}</span>
    </button>
  )
}
