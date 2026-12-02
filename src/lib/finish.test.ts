import { describe, expect, it } from 'vitest'
import { finishNotice, finishTone, sameIds, type FinishContext } from './finish.ts'

const ORDER = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

const ctx = (over: Partial<FinishContext> = {}): FinishContext => ({
  order: ORDER,
  checked: new Set(ORDER),
  registration: 'registered',
  online: true,
  ...over,
})

describe('finishNotice', () => {
  it('모두 기록하고 모두 저장되면 saved', () => {
    expect(finishNotice({ ok: true }, ctx())).toEqual({
      kind: 'saved',
      total: 6,
    })
  })

  it('저장은 끝났지만 기록하지 않은 병이 있으면 시음 순서대로 알린다', () => {
    const checked = new Set(['trofico-4drops', 'vassilakis-eg200', 'valeri-dark', 'castelli-dark'])
    expect(finishNotice({ ok: true }, ctx({ checked }))).toEqual({
      kind: 'missing',
      done: 4,
      missing: ['vassilakis-mg200', 'castelli-white'],
    })
    expect(finishNotice({ ok: true }, ctx({ checked: new Set() }))).toMatchObject({ kind: 'missing', done: 0 })
  })

  it('자동 재전송을 계속하는 실패는 retrying. 연결 실패와 오프라인은 offline', () => {
    expect(finishNotice({ ok: false, error: 'busy', pending: 2 }, ctx())).toEqual({
      kind: 'retrying',
      offline: false,
      pending: 2,
    })
    expect(finishNotice({ ok: false, error: 'timeout', pending: 1 }, ctx())).toMatchObject({ offline: false })
    expect(finishNotice({ ok: false, error: 'server_error', pending: 1 }, ctx())).toMatchObject({ kind: 'retrying' })
    expect(finishNotice({ ok: false, error: 'network', pending: 3 }, ctx())).toEqual({
      kind: 'retrying',
      offline: true,
      pending: 3,
    })
    expect(finishNotice({ ok: false, error: 'timeout', pending: 1 }, ctx({ online: false }))).toMatchObject({ offline: true })
  })

  it('저장 실패가 기록하지 않은 병보다 먼저', () => {
    expect(finishNotice({ ok: false, error: 'busy', pending: 1 }, ctx({ checked: new Set() }))).toMatchObject({
      kind: 'retrying',
    })
  })

  it('등록 전이면 자동 재전송, 등록 실패면 다시 입장', () => {
    expect(finishNotice({ ok: false, error: 'not_registered', pending: 4 }, ctx({ registration: 'pending' }))).toEqual({
      kind: 'retrying',
      offline: false,
      pending: 4,
    })
    expect(finishNotice({ ok: false, error: 'not_registered', pending: 4 }, ctx({ registration: 'failed' }))).toEqual({
      kind: 'reenter',
    })
  })

  it('버려진 기록은 사유별로', () => {
    expect(finishNotice({ ok: false, error: 'invalid_token', pending: 0 }, ctx())).toEqual({ kind: 'reenter' })
    expect(finishNotice({ ok: false, error: 'no_session', pending: 0 }, ctx())).toEqual({ kind: 'reenter' })
    expect(finishNotice({ ok: false, error: 'write_locked', pending: 0 }, ctx())).toEqual({ kind: 'closed' })
    expect(finishNotice({ ok: false, error: 'invalid_input', pending: 0 }, ctx())).toEqual({ kind: 'invalid' })
    expect(finishNotice({ ok: false, error: 'unknown_event', pending: 0 }, ctx())).toEqual({ kind: 'generic' })
  })
})

describe('finishTone', () => {
  it('저장 끝은 quiet, 자동 재전송은 active, 사용자가 할 일이 있으면 alert', () => {
    expect(finishTone({ kind: 'saved', total: 6 })).toBe('quiet')
    expect(finishTone({ kind: 'missing', done: 4, missing: [] })).toBe('quiet')
    expect(finishTone({ kind: 'retrying', offline: true, pending: 1 })).toBe('active')
    expect(finishTone({ kind: 'reenter' })).toBe('alert')
    expect(finishTone({ kind: 'closed' })).toBe('alert')
  })
})

describe('sameIds', () => {
  it('내용이 같으면 true', () => {
    expect(sameIds(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true)
    expect(sameIds(new Set(), new Set())).toBe(true)
    expect(sameIds(new Set(['a']), new Set())).toBe(false)
    expect(sameIds(new Set(['a']), new Set(['b']))).toBe(false)
  })
})
