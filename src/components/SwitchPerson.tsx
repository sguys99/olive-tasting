import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { clearSession, flushAll, type Session } from '../api/index.ts'
import { copy, fillCopy, getEvent } from '../content/index.ts'
import { getSwitchNotice, summarizeRatings, SWITCH_FLUSH_TIMEOUT_MS, type SwitchNotice } from '../lib/myRecords.ts'
import { eventPath } from '../lib/paths.ts'
import { LineActionButton, TextLink } from './Buttons.tsx'
import { usePendingProductIds, useSaveStatus } from './useTastingRecords.ts'

const NOTICE_TONE: Record<Exclude<SwitchNotice, 'none'>, string> = {
  sending: 'text-text',
  offline: 'text-brown',
  unsaved: 'text-warn',
}

/**
 * 나가기 확인 영역 (decisions.md 2026-12-02, 12-03): 탭 화면 상단 바의 "나가기" 아래에 펼친다
 * - 브라우저 confirm 대신 화면 안의 확인 영역 (인앱 브라우저에서 confirm이 막히거나 모양이 제각각)
 * - 보내는 중인 기록이 있으면 마저 보낸 뒤(상한 10초) 지운다. 오프라인이면 기다리지 않는다 (큐가 연결되면 보냄)
 * - 등록 실패 세션이면 저장되지 않은 기록이 지워진다고 알린다
 * - 기존 기록은 서버에 남는다. 지우는 것은 이 휴대폰의 세션뿐. 지운 뒤 입장 화면으로 (코스 화면은 세션 없이도 열려 직접 보낸다)
 */
export function SwitchPersonPanel({ session, onCancel }: { session: Session; onCancel: () => void }) {
  const t = copy.records.switch
  const eventId = session.eventId
  const navigate = useNavigate()
  const pending = usePendingProductIds(eventId).size
  const saveState = useSaveStatus().state
  const online = saveState !== 'offline' && (typeof navigator === 'undefined' || navigator.onLine !== false)
  const event = getEvent(eventId)
  const done = event ? summarizeRatings(event, session.records).done : 0
  const notice = getSwitchNotice({ registration: session.registration, pending, done, online })

  const [busy, setBusy] = useState(false)
  const questionId = useId()
  const questionRef = useRef<HTMLParagraphElement>(null)

  // 열리면 질문으로 포커스
  useEffect(() => {
    questionRef.current?.focus()
  }, [])

  const cancel = () => {
    if (!busy) onCancel()
  }

  const confirm = async () => {
    if (busy) return
    if (notice === 'sending') {
      setBusy(true)
      try {
        await flushAll(eventId, { timeoutMs: SWITCH_FLUSH_TIMEOUT_MS })
      } catch {
        // 남은 기록은 큐가 계속 보낸다
      }
    }
    clearSession(eventId)
    void navigate(eventPath(eventId), { replace: true })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      cancel()
    }
  }

  const noticeText =
    notice === 'sending'
      ? fillCopy(t.sending, { pending: String(pending) })
      : notice === 'offline'
        ? fillCopy(t.offline, { pending: String(pending) })
        : notice === 'unsaved'
          ? t.unsaved
          : null

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      onKeyDown={onKeyDown}
      className="switch-panel mx-gutter mt-4 border-y border-line pt-5 pb-4"
    >
      <p id={questionId} ref={questionRef} tabIndex={-1} className="text-heading-sm text-ink outline-none">
        {t.question}
      </p>
      {/* 구절마다 한 줄 (문구의 \n). 균형 줄바꿈은 "같은 / 이름과"처럼 문장 중간에서 끊겨 쓰지 않는다 */}
      <p className="mt-2 whitespace-pre-line text-label text-muted">{t.note}</p>
      {noticeText !== null && notice !== 'none' ? (
        <p className={`mt-2 text-label ${NOTICE_TONE[notice]}`}>{noticeText}</p>
      ) : null}
      <div className="mt-6 flex flex-col items-start gap-2">
        <LineActionButton onClick={() => void confirm()} busy={busy} busyLabel={t.busy}>
          {t.confirm}
        </LineActionButton>
        <TextLink onClick={cancel}>{t.cancel}</TextLink>
      </div>
      <p role="status" className="sr-only">
        {busy ? t.busy : ''}
      </p>
    </div>
  )
}
