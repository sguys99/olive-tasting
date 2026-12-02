import { describe, expect, it } from 'vitest'
import {
  clearDetailReturn,
  closeDetailAction,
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

  it('회차 코스 페어링이 있으면 그것을 쓴다', () => {
    const pairing = { 'castelli-white': { course: '광어 세비체', recipe: '배 샐러드' } }
    expect(pickPairing(pairing, product)).toEqual({ text: '광어 세비체', source: 'course', recipe: '배 샐러드' })
  })

  it('회차 페어링이 없으면 소개서 추천으로 채운다', () => {
    expect(pickPairing(null, product)).toEqual({ text: '생선과 해산물', source: 'suggested', recipe: null })
    expect(pickPairing({ 'castelli-white': { course: ' ', recipe: null } }, product)).toEqual({
      text: '생선과 해산물',
      source: 'suggested',
      recipe: null,
    })
  })

  it('둘 다 없으면 text가 null (화면은 noPairing 문구)', () => {
    expect(pickPairing(null, { id: 'trofico-4drops', suggestedPairing: null })).toEqual({
      text: null,
      source: null,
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

  it('내 기록에서 왔거나 주소로 왔으면 시음 순서의 그 병으로 바꿔 간다', () => {
    for (const state of [DETAIL_FROM_RECORDS, null, {}]) {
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
