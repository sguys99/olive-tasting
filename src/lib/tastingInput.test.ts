import { afterEach, describe, expect, it } from 'vitest'
import type { FlavorTag } from '../content/index.ts'
import {
  clampMemo,
  diffRecordPatch,
  initImeText,
  isTagsFull,
  memoLength,
  pickRating,
  reduceImeText,
  setSegmenterForTest,
  toggleTag,
  type ImeTextEvent,
  type ImeTextState,
} from './tastingInput.ts'
import { validateMemo } from './validate.ts'

afterEach(() => setSegmenterForTest(undefined))

describe('선호 선택', () => {
  it('다른 값으로만 바뀌고, 같은 값을 다시 누르면 바뀐 것 없음 (해제하지 않음)', () => {
    expect(pickRating(undefined, 3)).toBe(3)
    expect(pickRating(3, 2)).toBe(2)
    expect(pickRating(2, 2)).toBeNull()
  })
})

describe('향미 태그 토글', () => {
  const three: FlavorTag[] = ['풀향', '과일향', '고소함']

  it('새 태그는 끝에 붙이고, 고른 태그는 뺀다', () => {
    expect(toggleTag([], '풀향')).toEqual({ ok: true, tags: ['풀향'] })
    expect(toggleTag(['풀향', '쓴맛'], '풀향')).toEqual({ ok: true, tags: ['쓴맛'] })
  })

  it('3개가 차면 새 태그는 거부하고 선택은 그대로', () => {
    expect(isTagsFull(three)).toBe(true)
    expect(toggleTag(three, '쓴맛')).toEqual({ ok: false, reason: 'tags_max' })
    expect(three).toEqual(['풀향', '과일향', '고소함'])
  })

  it('3개가 찬 상태에서도 고른 태그는 뺄 수 있다', () => {
    expect(toggleTag(three, '과일향')).toEqual({ ok: true, tags: ['풀향', '고소함'] })
  })
})

describe('바뀐 항목만 남기기', () => {
  const record = { rating: 3 as const, tags: ['풀향'] as FlavorTag[], memo: '향긋함' }

  it('같은 값이면 null (전송하지 않음)', () => {
    expect(diffRecordPatch(record, { rating: 3 })).toBeNull()
    expect(diffRecordPatch(record, { tags: ['풀향'] })).toBeNull()
    expect(diffRecordPatch(record, { memo: '향긋함' })).toBeNull()
  })

  it('바뀐 것만 남긴다. 태그는 순서까지 비교', () => {
    expect(diffRecordPatch(record, { rating: 3, memo: '고소함' })).toEqual({ memo: '고소함' })
    expect(diffRecordPatch({ ...record, tags: ['풀향', '쓴맛'] }, { tags: ['쓴맛', '풀향'] })).toEqual({ tags: ['쓴맛', '풀향'] })
  })

  it('기록이 없으면 빈 기록과 비교', () => {
    expect(diffRecordPatch(undefined, { tags: [], memo: '' })).toBeNull()
    expect(diffRecordPatch(undefined, { rating: 1 })).toEqual({ rating: 1 })
  })
})

describe('메모 글자 수와 자르기', () => {
  const han = (n: number) => '가'.repeat(n)

  it('사람이 보는 글자 기준으로 센다 (결합 이모지는 한 글자)', () => {
    expect(memoLength('올리브')).toBe(3)
    expect(memoLength('👨‍👩‍👧')).toBe(1)
    expect(memoLength('👍🏽')).toBe(1)
  })

  it('Intl.Segmenter가 없으면 코드 포인트로 센다', () => {
    setSegmenterForTest(null)
    expect(memoLength('👍🏽')).toBe(2)
    expect(memoLength('올리브')).toBe(3)
  })

  it('60자 이하는 그대로, 넘으면 60자로', () => {
    expect(clampMemo(han(60))).toBe(han(60))
    expect(clampMemo(han(61))).toBe(han(60))
    expect(clampMemo(`${han(59)}풀향`)).toBe(`${han(59)}풀`)
  })

  it('결합 이모지를 반쪽으로 자르지 않고, 서버 기준(코드 포인트 60)도 넘지 않는다', () => {
    const family = '👨‍👩‍👧' // 코드 포인트 5개
    const cut = clampMemo(`${han(57)}${family}`)
    expect(cut).toBe(han(57))
    expect(validateMemo(cut).ok).toBe(true)
  })

  it('조합형 자모(NFD)도 코드 포인트 60을 넘지 않는다', () => {
    const nfd = '가'.normalize('NFD').repeat(31) // 62 코드 포인트, 31글자
    const cut = clampMemo(nfd)
    expect(validateMemo(cut).ok).toBe(true)
    expect(memoLength(cut)).toBe(30)
  })
})

describe('한글 조합 입력', () => {
  const han = (n: number) => '가'.repeat(n)

  function run(events: ImeTextEvent[], start: ImeTextState = initImeText('')) {
    let state = start
    const commits: string[] = []
    for (const event of events) {
      const step = reduceImeText(state, event)
      state = step.state
      if (step.commit !== undefined) commits.push(step.commit)
    }
    return { state, commits }
  }

  it('조합이 아니면 입력마다 저장 (영문, 숫자, 붙여넣기)', () => {
    const { state, commits } = run([
      { type: 'change', value: 'a', isComposing: false },
      { type: 'change', value: 'ab', isComposing: false },
    ])
    expect(state.value).toBe('ab')
    expect(commits).toEqual(['a', 'ab'])
  })

  it('Chrome 순서: 조합 중에는 저장하지 않고 compositionend에 한 번 저장', () => {
    const { state, commits } = run([
      { type: 'compositionstart' },
      { type: 'change', value: 'ㅎ', isComposing: true },
      { type: 'change', value: '호', isComposing: true },
      { type: 'change', value: '혼', isComposing: true },
      { type: 'compositionend', value: '혼' },
    ])
    expect(state).toMatchObject({ value: '혼', composing: false, committed: '혼' })
    expect(commits).toEqual(['혼'])
  })

  it('Safari 순서: compositionend 뒤 같은 값의 input은 다시 저장하지 않는다', () => {
    const { commits } = run([
      { type: 'compositionstart' },
      { type: 'change', value: '향', isComposing: true },
      { type: 'compositionend', value: '향' },
      { type: 'change', value: '향', isComposing: false },
    ])
    expect(commits).toEqual(['향'])
  })

  it('조합 중에는 60자를 넘어도 자르지 않고, 조합이 끝나면 60자로 자른다', () => {
    const { state, commits } = run(
      [
        { type: 'compositionstart' },
        { type: 'change', value: `${han(60)}ㄱ`, isComposing: true },
        { type: 'change', value: `${han(60)}각`, isComposing: true },
      ],
      initImeText(''),
    )
    expect(state.value).toBe(`${han(60)}각`)
    expect(commits).toEqual([])
    const end = reduceImeText(state, { type: 'compositionend', value: `${han(60)}각` })
    expect(end.state.value).toBe(han(60))
    expect(end.commit).toBe(han(60))
  })

  it('isComposing 표시만 있고 compositionstart가 없는 경우에도 조합 중으로 본다', () => {
    const { commits } = run([{ type: 'change', value: 'ㄱ', isComposing: true }])
    expect(commits).toEqual([])
  })

  it('조합 중 포커스를 잃으면 그 값으로 끝낸다. 조합이 아니면 blur는 아무것도 안 한다', () => {
    const composing = run([
      { type: 'compositionstart' },
      { type: 'change', value: '고소', isComposing: true },
      { type: 'blur', value: '고소' },
    ])
    expect(composing.commits).toEqual(['고소'])
    expect(run([{ type: 'blur', value: '' }]).commits).toEqual([])
  })

  it('붙여넣기로 60자를 넘으면 바로 잘라 저장', () => {
    const { state, commits } = run([{ type: 'change', value: han(70), isComposing: false }])
    expect(state.value).toBe(han(60))
    expect(commits).toEqual([han(60)])
  })

  it('바깥 값(복원)이 바뀌면 반영하고, 조합 중이면 끝날 때까지 미룬다', () => {
    const idle = reduceImeText(initImeText('a'), { type: 'external', value: '복원된 메모' })
    expect(idle.state).toEqual(initImeText('복원된 메모'))
    expect(idle.commit).toBeUndefined()

    const composing = run([{ type: 'compositionstart' }, { type: 'change', value: '향', isComposing: true }])
    const held = reduceImeText(composing.state, { type: 'external', value: '복원된 메모' })
    expect(held.state).toBe(composing.state)
  })

  it('내가 저장한 값이 세션을 거쳐 돌아오면 입력란을 건드리지 않는다', () => {
    const typed = run([{ type: 'change', value: '산미', isComposing: false }])
    const back = reduceImeText(typed.state, { type: 'external', value: '산미' })
    expect(back.state).toMatchObject({ value: '산미', source: '산미' })
    // 다음 비교부터는 같은 값이라 그대로
    expect(reduceImeText(back.state, { type: 'external', value: '산미' }).state).toBe(back.state)
  })
})
