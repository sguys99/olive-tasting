import { describe, expect, it } from 'vitest'
import {
  clearDetailReturn,
  closeDetailAction,
  DETAIL_FROM_COURSE,
  DETAIL_FROM_RECORDS,
  DETAIL_FROM_TASTING,
  getDetailNeighbors,
  getDetailOrigin,
  getShopLinks,
  isFromTasting,
  peekDetailReturn,
  pickPairing,
  recordLinkAction,
  rememberDetailReturn,
  rememberRecordsReturn,
  takeRecordsReturn,
} from './detail.ts'

const ORDER = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

describe('getDetailNeighbors', () => {
  it('시음 순서 기준으로 이전, 다음 병을 찾는다', () => {
    expect(getDetailNeighbors(ORDER, 'vassilakis-eg200')).toEqual({
      index: 2,
      prev: 'vassilakis-mg200',
      next: 'valeri-dark',
    })
  })

  it('처음 병은 이전이, 마지막 병은 다음이 없다', () => {
    expect(getDetailNeighbors(ORDER, 'trofico-4drops')).toEqual({ index: 0, prev: undefined, next: 'vassilakis-mg200' })
    expect(getDetailNeighbors(ORDER, 'castelli-dark')).toEqual({ index: 5, prev: 'castelli-white', next: undefined })
  })

  it('순서에 없는 제품이면 null', () => {
    expect(getDetailNeighbors(ORDER, 'unknown')).toBeNull()
  })
})

describe('pickPairing', () => {
  const product = { id: 'castelli-white', suggestedPairing: '생선과 해산물' }
  const noSuggested = { id: 'trofico-4drops', suggestedPairing: null }

  it('코스와 추천이 모두 있으면 오늘 코스와 집에서를 함께 돌려준다', () => {
    const pairing = { 'castelli-white': { course: '닭다리살 콩피', recipe: '배 샐러드' } }
    expect(pickPairing(pairing, product)).toEqual({ course: '닭다리살 콩피', home: '생선과 해산물', recipe: '배 샐러드' })
  })

  it('코스가 없으면 집에서만 (pairing null, 제품 항목 없음, 빈 문자열)', () => {
    const expected = { course: null, home: '생선과 해산물', recipe: null }
    expect(pickPairing(null, product)).toEqual(expected)
    expect(pickPairing({ 'vassilakis-mg200': { course: '마르게리타 피자', recipe: null } }, product)).toEqual(expected)
    expect(pickPairing({ 'castelli-white': { course: ' ', recipe: null } }, product)).toEqual(expected)
  })

  it('추천이 없으면 오늘 코스만', () => {
    const pairing = { 'trofico-4drops': { course: '바닐라 아이스크림과 곶감, 늙은호박', recipe: null } }
    expect(pickPairing(pairing, noSuggested)).toEqual({
      course: '바닐라 아이스크림과 곶감, 늙은호박',
      home: null,
      recipe: null,
    })
  })

  it('집에서 해볼 요리는 값이 있을 때만 돌려준다 (null, 빈 문자열, 공백이면 null이고 섹션을 숨긴다)', () => {
    for (const recipe of [null, '', '   ']) {
      expect(pickPairing({ 'castelli-white': { course: '닭다리살 콩피', recipe } }, product).recipe).toBeNull()
    }
    expect(pickPairing({ 'castelli-white': { course: '닭다리살 콩피', recipe: '  배 샐러드 ' } }, product).recipe).toBe(
      '배 샐러드',
    )
  })

  it('코스 없이 요리만 있어도 요리를 돌려준다 (코스 페어링이 없는 병에 요리만 들어온 경우)', () => {
    const darkProduct = { id: 'valeri-dark', suggestedPairing: '숙성 치즈' }
    expect(pickPairing({ 'valeri-dark': { course: null, recipe: '딸기 발사믹 절임' } }, darkProduct)).toEqual({
      course: null,
      home: '숙성 치즈',
      recipe: '딸기 발사믹 절임',
    })
  })

  it('둘 다 없으면 모두 null (화면은 noPairing 문구)', () => {
    expect(pickPairing(null, noSuggested)).toEqual({ course: null, home: null, recipe: null })
    expect(pickPairing({ 'trofico-4drops': { course: null, recipe: null } }, noSuggested)).toEqual({
      course: null,
      home: null,
      recipe: null,
    })
  })
})

describe('getShopLinks', () => {
  it('기본, 보조 링크에 UTM 주소를 붙인다', () => {
    const links = getShopLinks({ idx: 1, label: '500ml', extra: [{ idx: 2, label: '100ml' }] }, '20261208_picb')
    expect(links.primary).toEqual({
      idx: 1,
      label: '500ml',
      url: 'https://vanaplace.com/shop_view/?idx=1&utm_source=tasting&utm_medium=qr&utm_campaign=20261208_picb',
    })
    expect(links.extra).toEqual([
      {
        idx: 2,
        label: '100ml',
        url: 'https://vanaplace.com/shop_view/?idx=2&utm_source=tasting&utm_medium=qr&utm_campaign=20261208_picb',
      },
    ])
  })

  it('보조 링크가 없으면 빈 목록', () => {
    expect(getShopLinks({ idx: 27, label: null, extra: [] }, '20261208_picb').extra).toEqual([])
  })
})

describe('closeDetailAction', () => {
  it('시음 순서에서 왔으면 뒤로 간다', () => {
    expect(isFromTasting(DETAIL_FROM_TASTING)).toBe(true)
    expect(closeDetailAction(DETAIL_FROM_TASTING, '/e/x/tasting?p=a')).toEqual({ kind: 'back' })
  })

  it('내 기록에서 왔으면 뒤로 간다 (내 기록으로 돌아감)', () => {
    expect(getDetailOrigin(DETAIL_FROM_RECORDS)).toBe('records')
    expect(isFromTasting(DETAIL_FROM_RECORDS)).toBe(false)
    expect(closeDetailAction(DETAIL_FROM_RECORDS, '/e/x/tasting?p=a')).toEqual({ kind: 'back' })
  })

  it('코스에서 왔으면 뒤로 간다 (코스로 돌아감)', () => {
    expect(getDetailOrigin(DETAIL_FROM_COURSE)).toBe('course')
    expect(isFromTasting(DETAIL_FROM_COURSE)).toBe(false)
    expect(closeDetailAction(DETAIL_FROM_COURSE, '/e/x/tasting?p=a')).toEqual({ kind: 'back' })
  })

  it('주소로 바로 들어왔으면 그 병의 시음 순서로 바꿔 간다', () => {
    for (const state of [null, undefined, {}, 'tasting', { detailFrom: 'results' }, { detailFrom: 1 }]) {
      expect(getDetailOrigin(state)).toBeNull()
      expect(isFromTasting(state)).toBe(false)
      expect(closeDetailAction(state, '/e/x/tasting?p=a')).toEqual({ kind: 'navigate', to: '/e/x/tasting?p=a', replace: true })
    }
  })
})

describe('recordLinkAction', () => {
  const to = '/e/x/tasting?p=a'

  it('시음 순서에서 왔으면 뒤로 간다 (닫기와 같음)', () => {
    expect(recordLinkAction(DETAIL_FROM_TASTING, to)).toEqual({ kind: 'back' })
  })

  it('내 기록, 코스에서 왔거나 주소로 왔으면 시음 순서의 그 병으로 바꿔 간다', () => {
    for (const state of [DETAIL_FROM_RECORDS, DETAIL_FROM_COURSE, null, {}]) {
      expect(recordLinkAction(state, to)).toEqual({ kind: 'navigate', to, replace: true })
    }
  })
})

describe('내 기록으로 돌아갈 병', () => {
  it('회차별로 남기고, 꺼내면 지운다', () => {
    rememberRecordsReturn('e1', 'valeri-dark')
    rememberRecordsReturn('e2', 'castelli-dark')
    rememberRecordsReturn('e1', 'castelli-white')
    expect(takeRecordsReturn('e1')).toBe('castelli-white')
    expect(takeRecordsReturn('e1')).toBeUndefined()
    expect(takeRecordsReturn('e2')).toBe('castelli-dark')
  })
})

describe('돌아갈 병 표시', () => {
  it('회차별로 남기고 읽고 지운다', () => {
    rememberDetailReturn('e1', 'valeri-dark')
    rememberDetailReturn('e2', 'castelli-dark')
    rememberDetailReturn('e1', 'castelli-white')
    expect(peekDetailReturn('e1')).toBe('castelli-white')
    expect(peekDetailReturn('e2')).toBe('castelli-dark')
    clearDetailReturn('e1')
    expect(peekDetailReturn('e1')).toBeUndefined()
    expect(peekDetailReturn('e2')).toBe('castelli-dark')
    clearDetailReturn('e2')
  })
})
