import { describe, expect, it } from 'vitest'
import type { FlavorTag, Rating } from '../content/index.ts'
import type { TastingRecords } from './record.ts'
import {
  buildShareData,
  buildShareText,
  CARD_BOTTLE_MAX,
  CARD_H,
  CARD_SCALE,
  cardDevelopedKey,
  cardFileName,
  chooseCardEntrance,
  classifyShareError,
  computeCardLayout,
  detectInAppBrowser,
  fitTagSentence,
  formatCardDate,
  formatCardHost,
  getCardBottleH,
  getCardScrollDelta,
  getCardTagPool,
  getFirstUnratedId,
  getPickHintId,
  getShelfArrowTarget,
  getShelfFocusId,
  isCardDeveloped,
  isShareAvailable,
  runShare,
  joinTagSentence,
  josaEulReul,
  josaWaGwa,
  kakaoOpenExternalUrl,
  markCardDeveloped,
  shouldOpenExternal,
} from './tasteCard.ts'

const GROUPS = [
  { productIds: ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200'] },
  { productIds: ['valeri-dark', 'castelli-white', 'castelli-dark'] },
]
const ORDER = GROUPS.flatMap((g) => g.productIds)

function rec(rating: Rating | undefined, tags: string[]): { rating?: Rating; tags: FlavorTag[]; memo: string } {
  const t = tags as FlavorTag[]
  return rating === undefined ? { tags: t, memo: '' } : { rating, tags: t, memo: '' }
}

function records(map: Record<string, ReturnType<typeof rec>>): TastingRecords {
  return Object.fromEntries(Object.entries(map).map(([id, r]) => [id, { productId: id, ...r }]))
}

// 시안 data.js의 all 시나리오 (가짜 기록)
const ALL = records({
  'trofico-4drops': rec(2, ['과일향', '부드러움']),
  'vassilakis-mg200': rec(2, ['고소함', '부드러움']),
  'vassilakis-eg200': rec(3, ['풀향', '매운맛', '쓴맛']),
  'valeri-dark': rec(3, ['단맛', '숙성향', '진한 점도']),
  'castelli-white': rec(1, ['산뜻함']),
  'castelli-dark': rec(2, ['숙성향', '산미']),
})

describe('josaWaGwa', () => {
  it('받침이 있으면 과, 없으면 와', () => {
    expect(josaWaGwa('단맛')).toBe('과')
    expect(josaWaGwa('숙성향')).toBe('과')
    expect(josaWaGwa('고소함')).toBe('과')
    expect(josaWaGwa('진한 점도')).toBe('와')
    expect(josaWaGwa('산미')).toBe('와')
  })
  it('한글로 끝나지 않으면 와', () => {
    expect(josaWaGwa('EG200')).toBe('와')
    expect(josaWaGwa('')).toBe('와')
  })
})

describe('josaEulReul', () => {
  it('받침이 있으면 을, 없으면 를', () => {
    expect(josaEulReul('발레리 다크')).toBe('를')
    expect(josaEulReul('카스텔리 이오티 화이트')).toBe('를')
    expect(josaEulReul('단맛')).toBe('을')
  })
  it('숫자는 읽는 소리로: EG200(이백)은 을, 4(사)는 를', () => {
    expect(josaEulReul('바실라키스 EG200')).toBe('을')
    expect(josaEulReul('No.4')).toBe('를')
  })
  it('영문으로 끝나거나 빈 문자열이면 를', () => {
    expect(josaEulReul('트로피코 4Drops')).toBe('를')
    expect(josaEulReul('')).toBe('를')
  })
})

describe('getCardTagPool', () => {
  it('고른 병 먼저, 이어서 같은 종류 병을 선호가 높은 순(같으면 시음 순서)으로, 병마다 2개씩 묶음, 앞 병과 겹치는 태그는 뺀다', () => {
    expect(getCardTagPool(GROUPS, ALL, 'valeri-dark')).toEqual([['단맛', '숙성향'], ['산미'], ['산뜻함']])
    expect(getCardTagPool(GROUPS, ALL, 'trofico-4drops')).toEqual([['과일향', '부드러움'], ['풀향', '매운맛'], ['고소함']])
  })
  it('다른 종류 병의 태그로는 채우지 않는다 (발사믹을 골랐는데 오일 향미가 문장에 오지 않게)', () => {
    const r = records({
      'trofico-4drops': rec(3, ['풀향', '과일향']),
      'vassilakis-mg200': rec(2, ['고소함']),
      'vassilakis-eg200': rec(2, ['매운맛']),
      'valeri-dark': rec(3, []),
      'castelli-white': rec(1, []),
      'castelli-dark': rec(2, []),
    })
    expect(getCardTagPool(GROUPS, r, 'valeri-dark')).toEqual([])
  })
  it('고른 병에 태그가 없으면 같은 종류의 다음 병부터', () => {
    const r = records({ ...Object.fromEntries(ORDER.map((id) => [id, rec(2, [])])), 'castelli-dark': rec(1, ['산미']) })
    expect(getCardTagPool(GROUPS, r, 'castelli-white')).toEqual([['산미']])
    expect(getCardTagPool(GROUPS, r, 'trofico-4drops')).toEqual([])
  })
  it('고른 병이 어느 묶음에도 없으면 고른 병의 태그만', () => {
    expect(getCardTagPool([], ALL, 'valeri-dark')).toEqual([['단맛', '숙성향']])
  })
})

describe('joinTagSentence, fitTagSentence', () => {
  it('병 묶음 안에서만 과/와로 잇고 묶음 사이는 쉼표', () => {
    expect(joinTagSentence([['단맛', '숙성향'], ['풀향', '매운맛']])).toBe('단맛과 숙성향, 풀향과 매운맛')
    expect(joinTagSentence([['진한 점도', '산미'], ['풀향']])).toBe('진한 점도와 산미, 풀향')
    expect(joinTagSentence([['산뜻함'], ['풀향', '매운맛']])).toBe('산뜻함, 풀향과 매운맛')
    expect(joinTagSentence([['산미']])).toBe('산미')
    expect(joinTagSentence([])).toBe('')
  })
  it('4개까지, 넘치면 뒤에서부터 줄인다', () => {
    const pool = getCardTagPool(GROUPS, ALL, 'trofico-4drops')
    const wide = fitTagSentence(pool, 1000, (s) => s.length * 10)
    expect(wide.sentence).toBe('과일향과 부드러움, 풀향과 매운맛')
    const narrow = fitTagSentence(pool, 150, (s) => s.length * 10)
    expect(narrow.tags).toEqual(['과일향', '부드러움', '풀향'])
    expect(narrow.sentence).toBe('과일향과 부드러움, 풀향')
    expect(fitTagSentence(pool, 1, (s) => s.length).tags).toEqual(['과일향'])
    expect(fitTagSentence([], 100, () => 0)).toEqual({ tags: [], sentence: '' })
  })
  it('고른 병의 태그가 하나면 다음 병 태그와 짝짓지 않는다', () => {
    const pool = [['산뜻함'], ['풀향', '매운맛'], ['단맛']]
    expect(fitTagSentence(pool, 1000, (s) => s.length).sentence).toBe('산뜻함, 풀향과 매운맛, 단맛')
  })
})

describe('선반', () => {
  it('권하는 병은 매우 좋음 첫 병, 없으면 null', () => {
    expect(getPickHintId(ORDER, ALL)).toBe('vassilakis-eg200')
    expect(getPickHintId(ORDER, records({ 'trofico-4drops': rec(2, []) }))).toBeNull()
  })
  it('이어서 기록할 첫 병', () => {
    expect(getFirstUnratedId(ORDER, ALL)).toBeNull()
    const partial = records({ 'trofico-4drops': rec(2, []), 'vassilakis-mg200': rec(undefined, ['고소함']) })
    expect(getFirstUnratedId(ORDER, partial)).toBe('vassilakis-mg200')
  })
  it('로빙 tabindex: 고른 병 > 권하는 병 > 첫 병', () => {
    expect(getShelfFocusId(ORDER, 'castelli-dark', 'valeri-dark')).toBe('castelli-dark')
    expect(getShelfFocusId(ORDER, null, 'valeri-dark')).toBe('valeri-dark')
    expect(getShelfFocusId(ORDER, null, null)).toBe('trofico-4drops')
  })
  it('화살표는 끝에서 처음으로 돈다', () => {
    expect(getShelfArrowTarget(ORDER, 'castelli-dark', 'ArrowRight')).toBe('trofico-4drops')
    expect(getShelfArrowTarget(ORDER, 'trofico-4drops', 'ArrowLeft')).toBe('castelli-dark')
    expect(getShelfArrowTarget(ORDER, 'valeri-dark', 'ArrowDown')).toBe('castelli-white')
    expect(getShelfArrowTarget(ORDER, 'valeri-dark', 'End')).toBe('castelli-dark')
    expect(getShelfArrowTarget(ORDER, 'valeri-dark', 'Enter')).toBeNull()
  })
})

describe('computeCardLayout', () => {
  it('아래에서 위로 쌓고 병은 157(471px)을 넘지 않는다', () => {
    const l = computeCardLayout(30, true)
    expect(l.footBase2).toBe(CARD_H - 26)
    expect(l.ruleY).toBe(371.5)
    expect(l.sentenceBase).toBe(338.5)
    expect(l.labelBase).toBe(295)
    expect(l.nameBase).toBeCloseTo(275 - 30 * 0.39 + 2)
    expect(l.bottleH).toBeLessThanOrEqual(CARD_BOTTLE_MAX)
    expect(l.bottleH).toBeGreaterThan(100)
    expect(l.floorCy).toBeLessThan(l.stageBottom)
  })
  it('문장이 없으면 문장 줄 없이 위로 당긴다', () => {
    const a = computeCardLayout(30, true)
    const b = computeCardLayout(30, false)
    expect(b.sentenceBase).toBeNull()
    expect(b.labelBase - a.labelBase).toBe(47.5)
  })
  it('제품명이 작으면 무대가 커진다', () => {
    expect(computeCardLayout(25, true).stageBottom).toBeGreaterThan(computeCardLayout(30, true).stageBottom)
  })
  it('병 최대 높이는 public 누끼(472px)를 3배 배율로 키우지 않는 값이다', () => {
    expect(CARD_BOTTLE_MAX * CARD_SCALE).toBeLessThanOrEqual(472)
    for (const [size, sentence] of [[30, true], [30, false], [25, true], [25, false]] as const) {
      expect(computeCardLayout(size, sentence).bottleH).toBeLessThanOrEqual(CARD_BOTTLE_MAX)
    }
  })
})

describe('getCardBottleH', () => {
  it('배치 높이와 원본 높이/배율 중 작은 값 (확대 없음)', () => {
    expect(getCardBottleH(157, 472)).toBe(157)
    expect(getCardBottleH(157, 300)).toBe(100)
    expect(getCardBottleH(157, 300) * CARD_SCALE).toBe(300)
    expect(getCardBottleH(120, 472)).toBe(120)
    expect(getCardBottleH(157, 600, 3)).toBe(157)
  })
  it('원본 높이를 모르면(0) 배치 높이 그대로', () => {
    expect(getCardBottleH(157, 0)).toBe(157)
  })
})

describe('카드 글자, 파일 이름', () => {
  it('회차 날짜는 한국 시간', () => {
    expect(formatCardDate('2026-12-08T19:00:00+09:00')).toBe('2026.12.8')
    expect(formatCardDate('2026-12-31T23:30:00+09:00')).toBe('2026.12.31')
    expect(formatCardDate('nope')).toBe('')
  })
  it('주소 글자는 호스트만', () => {
    expect(formatCardHost('https://vanaplace.com/?utm_source=tasting')).toBe('vanaplace.com')
    expect(formatCardHost('https://www.vanaplace.com/')).toBe('vanaplace.com')
    expect(formatCardHost('::')).toBe('')
  })
  it('파일 이름에는 회차와 제품 ID만', () => {
    expect(cardFileName('20261208-picb', 'valeri-dark')).toBe('vanaplace-20261208-picb-valeri-dark.png')
    expect(cardFileName('a/b', 'c d')).toBe('vanaplace-ab-cd.png')
  })
})

describe('인앱, 공유', () => {
  it('카카오톡, 네이버 인앱 판별', () => {
    expect(detectInAppBrowser('Mozilla/5.0 (iPhone) KAKAOTALK 10.4.5')).toBe('kakao')
    expect(detectInAppBrowser('Mozilla/5.0 (Linux; Android 14) NAVER(inapp; search; 1000; 12.1.0)')).toBe('naver')
    expect(detectInAppBrowser('Mozilla/5.0 (iPhone) Safari/604.1')).toBeNull()
    expect(kakaoOpenExternalUrl('https://x.test/#/e/a?b=1')).toBe(
      'kakaotalk://web/openExternal?url=https%3A%2F%2Fx.test%2F%23%2Fe%2Fa%3Fb%3D1',
    )
  })
  it('카카오톡 인앱이고 vp- 기록이 없을 때만 기본 브라우저로', () => {
    const kakao = 'Mozilla/5.0 (iPhone) KAKAOTALK 10.4.5'
    expect(shouldOpenExternal(kakao, [])).toBe(true)
    expect(shouldOpenExternal(kakao, ['other-site'])).toBe(true)
    expect(shouldOpenExternal(kakao, ['vp-session:20261208-picb'])).toBe(false)
    expect(shouldOpenExternal(kakao, ['vp-queue'])).toBe(false)
    expect(shouldOpenExternal('Mozilla/5.0 (Linux; Android 14) NAVER(inapp; search; 1000; 12.1.0)', [])).toBe(false)
    expect(shouldOpenExternal('Mozilla/5.0 (iPhone) Safari/604.1', [])).toBe(false)
  })
  it('공유 API가 있을 때만 공유 버튼', () => {
    expect(isShareAvailable(undefined)).toBe(false)
    expect(isShareAvailable({})).toBe(false)
    expect(isShareAvailable({ share: () => Promise.resolve() })).toBe(true)
  })
  it('파일 공유가 되면 파일 + 문구, 아니면 문구만', () => {
    const file = new File(['x'], 'card.png', { type: 'image/png' })
    const text = buildShareText('VANAPLACE 시음회에서 고른 한 병, 발레리 다크', '다음 시음회 안내 보기', 'https://vanaplace.com/')
    expect(text).toBe('VANAPLACE 시음회에서 고른 한 병, 발레리 다크\n다음 시음회 안내 보기 https://vanaplace.com/')
    expect(buildShareData({ canShare: () => true }, file, text)).toEqual({ files: [file], text })
    expect(buildShareData({ canShare: () => false }, file, text)).toEqual({ text })
    expect(buildShareData({}, file, text)).toEqual({ text })
    expect(
      buildShareData(
        {
          canShare: () => {
            throw new TypeError('x')
          },
        },
        file,
        text,
      ),
    ).toEqual({ text })
  })
  it('공유 취소(AbortError)와 실패를 나눈다', () => {
    const abort = new Error('cancel')
    abort.name = 'AbortError'
    expect(classifyShareError(abort)).toBe('cancelled')
    expect(classifyShareError(new Error('NotAllowedError'))).toBe('failed')
    expect(classifyShareError('x')).toBe('failed')
  })
  it('runShare: 성공만 shared, 취소는 cancelled, 그 밖의 실패(동기 예외 포함)는 failed', async () => {
    expect(await runShare(() => Promise.resolve())).toBe('shared')
    const abort = new Error('cancel')
    abort.name = 'AbortError'
    expect(await runShare(() => Promise.reject(abort))).toBe('cancelled')
    expect(await runShare(() => Promise.reject(new Error('NotAllowedError')))).toBe('failed')
    expect(
      await runShare(() => {
        throw new TypeError('x')
      }),
    ).toBe('failed')
  })
})

describe('현상 기록', () => {
  function mem(): { getItem(k: string): string | null; setItem(k: string, v: string): void; map: Map<string, string> } {
    const map = new Map<string, string>()
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) }
  }
  it('회차별로 한 번', () => {
    const s = mem()
    expect(isCardDeveloped(s, 'e1')).toBe(false)
    markCardDeveloped(s, 'e1')
    expect(s.map.get(cardDevelopedKey('e1'))).toBe('1')
    expect(isCardDeveloped(s, 'e1')).toBe(true)
    expect(isCardDeveloped(s, 'e2')).toBe(false)
  })
  it('저장소가 없거나 막혀도 예외 없이', () => {
    expect(isCardDeveloped(null, 'e1')).toBe(false)
    expect(() => markCardDeveloped(null, 'e1')).not.toThrow()
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(isCardDeveloped(broken, 'e1')).toBe(false)
    expect(() => markCardDeveloped(broken, 'e1')).not.toThrow()
  })
  it('연출: 처음 현상, 이후 바뀌면 교체, 움직임 줄이기면 없음', () => {
    expect(chooseCardEntrance({ developed: false, hadImage: false, reduced: false })).toBe('develop')
    expect(chooseCardEntrance({ developed: true, hadImage: true, reduced: false })).toBe('swap')
    expect(chooseCardEntrance({ developed: true, hadImage: false, reduced: false })).toBe('none')
    expect(chooseCardEntrance({ developed: false, hadImage: false, reduced: true })).toBe('none')
  })
  it('카드와 버튼이 하단 탭 위 16px에 들어오게 내릴 거리', () => {
    expect(getCardScrollDelta(500, 72, 844, 64)).toBe(0)
    expect(getCardScrollDelta(900, 72, 844, 64)).toBe(900 + 72 - (844 - 64 - 16))
  })
})
