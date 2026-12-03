import { useRef, useState, type FormEvent } from 'react'
import { Navigate, useParams } from 'react-router'
import { join } from '../api/index.ts'
import { BrandLogo } from '../components/BrandLogo.tsx'
import { PrimaryButton, TextLink } from '../components/Buttons.tsx'
import { ConsentCheck, PhoneField, TextField } from '../components/Fields.tsx'
import { ActionBar, PageFrame } from '../components/PageFrame.tsx'
import { useSession, type EntryNoticeState } from '../components/session.ts'
import { InlineError } from '../components/States.tsx'
import { useTheme } from '../components/theme.ts'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { showToast } from '../components/toast.ts'
import { useDocumentTitle } from '../components/useDocumentTitle.ts'
import { assetUrl, copy, fillCopy, getEvent, getProducts, type TastingEvent } from '../content/index.ts'
import {
  consentDetailLines,
  decideEntry,
  entryErrorMessages,
  firstInvalidField,
  lineupCounts,
  type EntryField,
} from '../lib/entry.ts'
import { hasCourse } from '../lib/course.ts'
import { isWriteLocked } from '../lib/lock.ts'
import { scrollBehavior } from '../lib/motion.ts'
import { eventPath } from '../lib/paths.ts'
import { NAME_MAX } from '../lib/validate.ts'
import { EventNotFound } from './EventNotFound.tsx'

/*
 * 메인(입장) (basic-plan 4.1, DESIGN.md 5.2, 5.12, 7.2)
 * - 위 440px 장면 사진, 로고와 모드 버튼, 날짜 줄, 제목 3줄, 한 줄 안내. 본문은 사진 위로 64px 겹친다
 * - 이름, 번호, 동의(필수 1, 선택 1)와 하단 고정 시작 버튼 하나
 * - 즉시 입장: join이 바로 세션을 열면 시음 순서로 이동하고, 서버 등록은 큐가 백그라운드로 보낸다
 * - 재방문: 이 기기에 세션이 있으면(등록 실패 제외) 폼 없이 시음 순서로
 * - 입장 연출(7.2)은 index.html이 <html class="m-enter">를 붙이고 entrance.css가 그린다. 여기서는 클래스만 단다
 */
export function EventMain() {
  const { eventId = '' } = useParams()
  const session = useSession(eventId)
  const event = getEvent(eventId)
  if (!event) return <EventNotFound />

  const decision = decideEntry(session)
  if (decision.kind === 'resume') {
    const state: EntryNoticeState = { notice: decision.notice }
    return <Navigate to={eventPath(eventId, 'tasting')} replace state={state} />
  }

  // 등록 실패로 돌아온 경우의 안내. 쓰기 잠금이면 새로 시작할 수 없다는 안내
  const failedNote = session?.registration === 'failed'
    ? session.joinError === 'write_locked'
      ? copy.entry.closed
      : copy.ui.session.expired
    : undefined
  return <EntryScreen event={event} failedNote={failedNote} />
}

function EntryScreen({ event, failedNote }: { event: TastingEvent; failedNote: string | undefined }) {
  useDocumentTitle()
  const theme = useTheme()
  const t = copy.entry
  const scene = copy.brand.scene[theme]
  const lastLine = event.titleLines.length - 1
  const [leadBefore = '', leadAfter = ''] = t.lead.split('{lineup}')
  const closed = isWriteLocked(event)
  const products = getProducts(event.eventId)
  const withCourse = products ? hasCourse(event, products) : false

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [privacy, setPrivacy] = useState(false)
  const [sms, setSms] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<EntryField, string>>>({})
  const [status, setStatus] = useState('')

  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const consentRef = useRef<HTMLInputElement>(null)
  const fieldRefs = { name: nameRef, phone: phoneRef, consent: consentRef }

  const errorText = { ...t.errors, nameTooLong: fillCopy(t.errors.nameTooLong, { max: String(NAME_MAX) }) }
  const detailValues = { retention: t.consent.retention, contact: t.consent.contactInfo }
  const contactLine = consentDetailLines([t.consent.contact], detailValues)
  const privacyDetails = [...consentDetailLines(t.consent.privacy.details, detailValues), ...contactLine]
  const smsDetails = consentDetailLines(t.consent.sms.details, detailValues)

  const clearError = (field: EntryField) => {
    if (!errors[field]) return
    setErrors((prev) => {
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const outcome = join(event.eventId, { name, phone, consentPrivacy: privacy, consentSms: sms })
    if (outcome.ok) return // 세션이 열리면 EventMain이 시음 순서로 보낸다
    if (outcome.error !== 'invalid_input' || !outcome.fields) {
      showToast(copy.ui.toast.generic)
      return
    }
    setErrors(entryErrorMessages(outcome.fields, errorText))
    // 같은 문구를 다시 넣어도 읽히도록 한 번 비운 뒤 채운다
    setStatus('')
    requestAnimationFrame(() => setStatus(t.errors.invalidSr))
    const first = firstInvalidField(outcome.fields)
    const el = first ? fieldRefs[first].current : null
    if (el) {
      el.focus({ preventScroll: true })
      el.closest('[data-field]')?.scrollIntoView({ block: 'center', behavior: scrollBehavior() })
    }
  }

  return (
    <PageFrame
      gutter={false}
      bottomSpace="bar"
      bottom={
        <div className="enter-chrome">
          <ActionBar>
            <PrimaryButton type="submit" form="entry-form">
              <span>{t.submit}</span>
            </PrimaryButton>
          </ActionBar>
        </div>
      }
    >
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

        <div className="enter-chrome absolute inset-x-0 top-0 z-10 flex items-center justify-between px-gutter pt-(--chrome-top)">
          <BrandLogo className="w-(--logo-w-hero)" />
          <ThemeToggle />
        </div>

        <div className="relative z-10 -mt-16 px-gutter">
          <div className="enter-copy mb-4 flex items-baseline justify-between gap-4">
            <p className="flex items-baseline gap-4 font-en text-meta-en text-brown wdth-en">
              <time dateTime={event.startsAt} className="font-medium text-ink">
                {event.dateLabel}
              </time>
              <span aria-hidden="true" className="h-px w-(--when-rule-w) self-center bg-line-2" />
              {event.venue.name}
            </p>
            {/* 입장 전에도 오늘 코스를 볼 수 있게 (decisions.md 12/3). 날짜 줄 오른쪽 끝: 터치 44px은 위아래로 겹쳐 잡아
                폼 위치(첫 화면 끝, 5.12)를 움직이지 않는다. 코스가 없는 회차는 두지 않는다 */}
            {withCourse ? (
              <TextLink to={eventPath(event.eventId, 'course')} arrow className="-my-3">
                {t.courseLink}
              </TextLink>
            ) : null}
          </div>
          <h1 id="event-title" className="hero-title text-display text-ink">
            {event.titleLines.map((line, i) => (
              <span key={line} className={i === lastLine ? 'block font-medium' : 'block'}>
                {line}
              </span>
            ))}
          </h1>
          {/* 줄바꿈은 문구 JSON의 \n이 정한다. 강조 구절("오일 3종, 발사믹 3종")은 띄어쓰기를 모두 붙여 쪼개지지 않게 (12/3) */}
          <p className="enter-copy mt-5 max-w-lede whitespace-pre-line text-body text-muted">
            {leadBefore}
            <span className="text-text">{fillCopy(t.lineup, lineupCounts(event)).replace(/ /g, '\u00A0')}</span>
            {leadAfter}
          </p>
        </div>
      </section>

      <section className="enter-copy px-gutter pt-12" aria-labelledby="entry-title">
        {/* 괘선 뒤 24px, 제목 줄 아래 16px + 칸 위 16px: 390x844 첫 화면 끝이 "이름" 라벨을 반쯤 자르지 않게 라벨을 시작 바 뒤로 (12/3) */}
        <div className="mb-4 flex items-baseline justify-between gap-4 border-t border-line pt-6">
          <h2 id="entry-title" className="text-heading-sm text-ink">
            {t.formTitle}
          </h2>
          <p className="text-label text-muted">{fillCopy(t.formNote, { guests: String(event.guests) })}</p>
        </div>
        {failedNote ? <InlineError>{failedNote}</InlineError> : null}
        {closed && !failedNote ? <p className="text-label text-muted">{t.closed}</p> : null}

        <form id="entry-form" noValidate onSubmit={onSubmit}>
          <div data-field="name" className="pt-4">
            <TextField
              ref={nameRef}
              label={t.name.label}
              value={name}
              onValueChange={(v) => {
                setName(v)
                clearError('name')
              }}
              error={errors.name}
              name="name"
              type="text"
              autoComplete="name"
              enterKeyHint="next"
              onKeyDown={(e) => {
                // 이름에서 Enter(키보드의 "다음")는 제출 대신 번호 칸으로. 한글 조합 중 Enter는 조합 확정이라 건드리지 않는다
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                e.preventDefault()
                phoneRef.current?.focus()
              }}
              placeholder={t.name.placeholder}
            />
          </div>
          <div data-field="phone" className="pt-4">
            <PhoneField
              ref={phoneRef}
              label={t.phone.label}
              value={phone}
              onValueChange={(v) => {
                setPhone(v)
                clearError('phone')
              }}
              error={errors.phone}
              helper={t.phone.helper}
              name="phone"
              enterKeyHint="done"
              placeholder={t.phone.placeholder}
            />
          </div>

          <div className="mt-6 border-t border-line">
            <div data-field="consent">
              <ConsentCheck
                ref={consentRef}
                label={t.consent.privacy.label}
                required
                checked={privacy}
                onCheckedChange={(v) => {
                  setPrivacy(v)
                  clearError('consent')
                }}
                helper={t.consent.privacy.helper}
                error={errors.consent}
                details={privacyDetails}
              />
            </div>
            <ConsentCheck
              label={t.consent.sms.label}
              required={false}
              checked={sms}
              onCheckedChange={setSms}
              helper={t.consent.sms.helper}
              details={smsDetails}
            />
          </div>
          <p role="status" className="sr-only">
            {status}
          </p>
        </form>
      </section>
    </PageFrame>
  )
}
