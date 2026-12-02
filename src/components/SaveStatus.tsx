import { useSyncExternalStore } from 'react'
import { getSaveStatus, subscribeSaveStatus, type SaveState } from '../api/index.ts'
import { copy } from '../content/index.ts'
import { visibleSaveState, type SavedSessionLike } from '../lib/tastingFlow.ts'

/*
 * 저장 상태 (DESIGN.md 5.9): 시음 순서 상단 바 오른쪽, 모드 버튼 왼쪽
 * - 색만으로 구분하지 않는다. 상태마다 문구가 바뀐다
 * - 저장 중 점의 숨쉬기(900ms)는 앱의 유일한 무한 반복. 움직임 줄이기에서는 멈추고 문구만
 */

/** 화면에 보이는 상태. API의 idle(아직 보낸 것 없음)은 아무것도 보이지 않는다 */
export type SaveStatusState = Exclude<SaveState, 'idle'>

const TONE: Record<SaveStatusState, { text: string; dot: string }> = {
  saved: { text: 'text-muted', dot: 'bg-muted' },
  saving: { text: 'text-text', dot: 'bg-text fx-breathe' },
  offline: { text: 'text-brown', dot: 'border border-brown' },
  error: { text: 'text-warn', dot: 'border border-warn' },
}

/** 상단 바에 보이는 짧은 글자. 긴 안내는 화면 읽기용으로 남긴다 (360px에서 상단 바가 넘치지 않게, 12/3) */
const SHORT: Record<SaveStatusState, string | undefined> = {
  saved: undefined,
  saving: undefined,
  offline: copy.ui.save.offlineShort,
  error: copy.ui.save.errorShort,
}

/** 모양만. 상태를 직접 넘긴다 (확인 페이지, 테스트) */
export function SaveStatusView({ state }: { state: SaveState }) {
  // role="status" 자리는 idle에도 남겨 첫 저장부터 읽히게 한다
  if (state === 'idle') return <span role="status" />
  const tone = TONE[state]
  const short = SHORT[state]
  return (
    <span role="status" className={`inline-flex items-center gap-2 text-caption whitespace-nowrap ${tone.text}`}>
      <span aria-hidden="true" className={`size-dot-sm flex-none rounded-dot ${tone.dot}`} />
      {short ? (
        <>
          <span aria-hidden="true">{short}</span>
          <span className="sr-only">{copy.ui.save[state]}</span>
        </>
      ) : (
        copy.ui.save[state]
      )}
    </span>
  )
}

function useQueueSaveState(): SaveState {
  return useSyncExternalStore(
    subscribeSaveStatus,
    () => getSaveStatus().state,
    (): SaveState => 'idle',
  )
}

/** 재전송 큐의 상태를 따라가는 저장 상태 (src/api subscribeSaveStatus) */
export function SaveStatus() {
  return <SaveStatusView state={useQueueSaveState()} />
}

/**
 * 세션 기준으로 거른 저장 상태. 시음 순서와 같은 규칙 (lib/tastingFlow.ts visibleSaveState)
 * 등록 실패면 숨기고, 서버 쓰기 잠금 거부는 "저장 실패"로 보이지 않는다
 */
export function SessionSaveStatus({ session }: { session: SavedSessionLike }) {
  return <SaveStatusView state={visibleSaveState(useQueueSaveState(), session)} />
}
