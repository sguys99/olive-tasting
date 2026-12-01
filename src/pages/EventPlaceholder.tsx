import { useParams } from 'react-router'
import { BrandLogo } from '../components/BrandLogo.tsx'
import { useTheme } from '../components/theme.ts'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { assetUrl, copy, fillCopy, formatEventDay, getEvent } from '../content/index.ts'
import { EventNotFound } from './EventNotFound.tsx'

/**
 * 브랜드 대기 화면 (decisions.md 12/1). b.html 메인(입장) 구성에서 입장 폼 자리에 안내 한 줄
 * 4단계에서 실제 메인(입장) 화면으로 교체한다. 장면, 로고, 날짜 줄, 제목, 입장 연출은 그대로 옮겨 쓴다
 */
export function EventPlaceholder() {
  const { eventId = '' } = useParams()
  const theme = useTheme()
  const event = getEvent(eventId)
  if (!event) return <EventNotFound />

  const scene = copy.brand.scene[theme]
  const lastLine = event.titleLines.length - 1

  return (
    <div className="mx-auto flex min-h-svh max-w-page flex-col">
      <main className="flex flex-1 flex-col">
        <section className="relative" aria-labelledby="event-title">
          <div className="hero-photo relative h-(--hero-h) overflow-hidden">
            {/* 현재 모드의 장면만 받는다. 모드를 바꾸면 즉시 교체 (7.4) */}
            <img
              key={theme}
              className="photo"
              src={assetUrl(scene.src)}
              width={scene.width}
              height={scene.height}
              alt={scene.alt}
              fetchPriority="high"
            />
          </div>

          <header className="enter-chrome absolute inset-x-0 top-0 z-10 flex items-center justify-between px-gutter pt-(--chrome-top)">
            <BrandLogo className="w-(--logo-w-hero)" />
            <ThemeToggle />
          </header>

          <div className="relative z-10 -mt-16 px-gutter">
            <p className="enter-copy mb-4 flex items-baseline gap-4 font-en text-meta-en text-brown wdth-en">
              <time dateTime={event.startsAt} className="font-medium text-ink">
                {event.dateLabel}
              </time>
              <span aria-hidden="true" className="h-px w-(--when-rule-w) self-center bg-line-2" />
              {event.venue.name}
            </p>
            <h1 id="event-title" className="hero-title text-display text-ink">
              {event.titleLines.map((line, i) => (
                <span key={line} className={i === lastLine ? 'block font-medium' : 'block'}>
                  {line}
                </span>
              ))}
            </h1>
            <p className="enter-copy mt-5 max-w-lede text-body text-muted">{event.subtitle}</p>
          </div>
        </section>

        {/* 입장 폼과 시작 버튼이 들어올 자리. 엄지 영역(아래)에 안내 한 줄 */}
        <section className="enter-copy mt-auto px-gutter pt-12 pb-(--page-bottom)">
          <p className="border-t border-line pt-5 text-body text-balance text-text">
            {fillCopy(copy.waiting.note, { day: formatEventDay(event.startsAt) })}
          </p>
        </section>
      </main>
    </div>
  )
}
