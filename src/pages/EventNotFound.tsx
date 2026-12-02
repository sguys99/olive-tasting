import { BrandLogo } from '../components/BrandLogo.tsx'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import { copy } from '../content/index.ts'

/** 없는 회차 코드, 없는 경로. 조용한 안내와 브랜드 사이트 링크 하나 (DESIGN.md 5.14) */
export function EventNotFound() {
  useDocumentTitle(copy.notFound.title)
  const t = copy.notFound
  return (
    <div className="mx-auto min-h-svh max-w-page">
      <header className="flex items-center justify-between px-gutter pt-(--chrome-top)">
        <BrandLogo className="w-(--logo-w)" />
        <ThemeToggle />
      </header>
      <main className="view-expose px-gutter pt-16 pb-(--page-bottom)">
        <h1 className="text-title text-ink">{t.title}</h1>
        <p className="mt-3 max-w-lede text-body text-muted">{t.body}</p>
        <a
          href={copy.site.brandUrl}
          target="_blank"
          rel="noopener"
          className="group mt-6 inline-flex min-h-touch items-center gap-2 text-label text-ink"
        >
          <span className="underline decoration-line-2 underline-offset-4 transition-colors duration-(--t-fast) ease-light group-hover:decoration-ink">
            {t.link}
          </span>
          <span aria-hidden="true" className="font-en wdth-en">
            ↗
          </span>
          <span className="sr-only">{t.linkSrSuffix}</span>
        </a>
      </main>
    </div>
  )
}
