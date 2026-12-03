import { describe, expect, it } from 'vitest'
import { getEvent, getProducts, type EventCourse, type EventProductPairing, type Product } from '../content/index.ts'
import { getCourseEntries, hasCourse } from './course.ts'

const products = getProducts('20261208-picb') ?? []

function event(course: EventCourse | null, pairing: Record<string, EventProductPairing> | null) {
  return { course, pairing }
}

describe('getCourseEntries', () => {
  it('12/8 PICB: 코스 순서대로 요리와 쓴 병 4개', () => {
    const picb = getEvent('20261208-picb')
    expect(picb).toBeDefined()
    const entries = getCourseEntries(picb!, products)
    expect(entries.map((e) => [e.no, e.dish, e.product.id])).toEqual([
      [1, '구운 단감과 비트 샐러드', 'vassilakis-eg200'],
      [2, '닭다리살 콩피', 'castelli-white'],
      [3, '마르게리타 피자', 'vassilakis-mg200'],
      [4, '바닐라 아이스크림과 곶감, 늙은호박', 'trofico-4drops'],
    ])
  })

  it('요리 이름은 pairing.course에서 가져오고 note는 앞뒤 공백을 지운다. 빈 note는 null', () => {
    const e = event(
      {
        image: null,
        items: [
          { productId: 'castelli-white', note: '  마지막에 몇 방울  ' },
          { productId: 'trofico-4drops', note: '   ' },
        ],
      },
      {
        'castelli-white': { course: '닭다리살 콩피', recipe: null },
        'trofico-4drops': { course: '바닐라 아이스크림', recipe: null },
      },
    )
    expect(getCourseEntries(e, products).map((x) => [x.dish, x.note])).toEqual([
      ['닭다리살 콩피', '마지막에 몇 방울'],
      ['바닐라 아이스크림', null],
    ])
  })

  it('없는 제품, 요리 이름이 없거나 빈 항목은 건너뛰고 번호를 다시 붙인다', () => {
    const e = event(
      {
        image: null,
        items: [
          { productId: 'no-such', note: null },
          { productId: 'valeri-dark', note: null },
          { productId: 'castelli-dark', note: null },
          { productId: 'castelli-white', note: null },
        ],
      },
      {
        'no-such': { course: '없는 병', recipe: null },
        'castelli-dark': { course: ' ', recipe: null },
        'castelli-white': { course: '닭다리살 콩피', recipe: null },
      },
    )
    expect(getCourseEntries(e, products).map((x) => [x.no, x.product.id])).toEqual([[1, 'castelli-white']])
  })

  it('코스나 pairing이 없으면 빈 목록, hasCourse false', () => {
    const items = [{ productId: 'castelli-white', note: null }]
    for (const e of [event(null, { 'castelli-white': { course: '콩피', recipe: null } }), event({ image: null, items }, null)]) {
      expect(getCourseEntries(e, products)).toEqual([])
      expect(hasCourse(e, products)).toBe(false)
    }
  })

  it('제품 목록이 비어 있으면 빈 목록', () => {
    expect(getCourseEntries(getEvent('20261208-picb')!, [] as Product[])).toEqual([])
  })
})
