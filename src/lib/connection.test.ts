import { describe, expect, it } from 'vitest'
import { connectionNotice, saveStatusNotice } from './connection.ts'

describe('연결 알림', () => {
  it('끊기면 offline, 돌아오면 online, 그대로면 없음', () => {
    expect(connectionNotice(true, false)).toBe('offline')
    expect(connectionNotice(false, true)).toBe('online')
    expect(connectionNotice(true, true)).toBeNull()
  })

  it('기기는 온라인인데 전송이 끊기거나 시간 초과로 재시도 대기에 들어간 순간만 unstable', () => {
    expect(saveStatusNotice({ state: 'saving' }, { state: 'offline', error: 'network' }, true)).toBe('unstable')
    expect(saveStatusNotice({ state: 'saving' }, { state: 'offline', error: 'timeout' }, true)).toBe('unstable')
    // 이미 재시도 대기 중이면 다시 알리지 않는다
    expect(saveStatusNotice({ state: 'offline', error: 'network' }, { state: 'offline', error: 'timeout' }, true)).toBeNull()
  })

  it('서버 혼잡(busy), 기기 오프라인, 다른 상태는 알리지 않는다', () => {
    expect(saveStatusNotice({ state: 'saving' }, { state: 'offline', error: 'busy' }, true)).toBeNull()
    expect(saveStatusNotice({ state: 'saving' }, { state: 'offline', error: 'network' }, false)).toBeNull()
    expect(saveStatusNotice({ state: 'saving' }, { state: 'saved' }, true)).toBeNull()
  })
})
