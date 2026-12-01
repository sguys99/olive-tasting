// 연결 끊김, 복구, 불안정을 토스트로 한 번씩 알린다 (입력 예외 처리)
// 계속 보이는 표시는 상단 바의 저장 상태(SaveStatus)가 맡는다. 재전송은 src/api 큐가 online, 화면 복귀 때 알아서 한다
import { useEffect, useRef } from 'react'
import { getSaveStatus, subscribeSaveStatus } from '../api/index.ts'
import { copy } from '../content/index.ts'
import { connectionNotice, saveStatusNotice, type ConnectionNotice } from '../lib/connection.ts'
import { showToast } from './toast.ts'

const MESSAGE: Record<ConnectionNotice, string> = {
  offline: copy.ui.toast.offline,
  online: copy.ui.toast.online,
  unstable: copy.ui.toast.network,
}

const isOnline = () => navigator.onLine !== false

/** 기록 화면(시음 순서, 상세)에서 한 번 부른다 */
export function useConnectionNotice(): void {
  const online = useRef(isOnline())
  useEffect(() => {
    const onChange = () => {
      const next = isOnline()
      const notice = connectionNotice(online.current, next)
      online.current = next
      if (notice) showToast(MESSAGE[notice])
    }
    let prev = getSaveStatus()
    const offStatus = subscribeSaveStatus((status) => {
      const notice = saveStatusNotice(prev, status, isOnline())
      prev = status
      if (notice) showToast(MESSAGE[notice])
    })
    // 화면을 연 사이 바뀐 연결 상태도 맞춘다
    onChange()
    window.addEventListener('online', onChange)
    window.addEventListener('offline', onChange)
    return () => {
      offStatus()
      window.removeEventListener('online', onChange)
      window.removeEventListener('offline', onChange)
    }
  }, [])
}
