import { describe, expect, it } from 'vitest'
import { formatEventDay, getEvent, listEventIds } from '../content/index.ts'
import css from './webfonts.css?raw'

// 웹폰트 서브셋 검사 (DESIGN.md 3.1). 회차 콘텐츠를 바꾸고 서브셋을 다시 만들지 않으면 실패한다
// 고치는 법: python3 scripts/fonts/build-fonts.py 를 실행하고 바뀐 public/fonts/와 src/styles/webfonts.css를 함께 커밋
const REBUILD = 'python3 scripts/fonts/build-fonts.py 로 서브셋을 다시 만드세요'

const contentFiles = import.meta.glob<string>('../content/**/*.json', { eager: true, query: '?raw', import: 'default' })

function collectStrings(value: unknown, out: string[], key = ''): void {
  if (typeof value === 'string') out.push(key === 'symbol' ? `\u0000${value}` : value)
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out))
  else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => collectStrings(v, out, k))
}

const strings: string[] = []
for (const raw of Object.values(contentFiles)) collectStrings(JSON.parse(raw), strings)
const symbols = strings.filter((s) => s.startsWith('\u0000')).map((s) => s.slice(1))
// 코드가 만드는 문구: 회차 날짜 "12월 8일"
for (const id of listEventIds()) {
  const event = getEvent(id)
  if (event) strings.push(formatEventDay(event.startsAt))
}
const contentChars = new Set([...strings.join('')].filter((c) => c.codePointAt(0)! >= 0x20))

type Face = { family: string; weight: string; range: Set<number> }

function parseRange(text: string): Set<number> {
  const set = new Set<number>()
  for (const part of text.split(',')) {
    const [lo, hi] = part.trim().slice(2).split('-')
    const start = parseInt(lo!, 16)
    const end = hi ? parseInt(hi, 16) : start
    for (let c = start; c <= end; c++) set.add(c)
  }
  return set
}

const faces: Face[] = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => ({
  family: /font-family:\s*"([^"]+)"/.exec(body!)![1]!,
  weight: /font-weight:\s*([^;]+);/.exec(body!)![1]!,
  range: parseRange(/unicode-range:\s*([^;]+);/.exec(body!)![1]!),
}))

function face(family: string, weight: string): Face {
  const found = faces.find((f) => f.family === family && f.weight === weight)
  if (!found) throw new Error(`webfonts.css에 ${family} ${weight}이 없습니다. ${REBUILD}`)
  return found
}

function missing(chars: Iterable<string>, f: Face): string {
  return [...chars].filter((c) => !f.range.has(c.codePointAt(0)!)).join('')
}

describe('웹폰트 서브셋', () => {
  it.each(['300', '400', '500'])('Tasting KR %s에 콘텐츠의 모든 글자가 있다', (weight) => {
    const lacking = missing(contentChars, face('Tasting KR', weight))
    expect(lacking, `서브셋에 없는 글자 "${lacking}". ${REBUILD}`).toBe('')
  })

  it('Tasting KR 300에 화살표가 있다 (Bricolage에 없는 ↗와 대체 서체용 ← →)', () => {
    expect(missing('←→↗', face('Tasting KR', '300'))).toBe('')
  })

  it('Tasting KR 200(mark-xl)에 제품 기호가 모두 있다', () => {
    expect(symbols.length).toBeGreaterThan(0)
    const lacking = missing(symbols.join(''), face('Tasting KR', '200'))
    expect(lacking, `기호 "${lacking}". ${REBUILD}`).toBe('')
  })

  it('Bricolage에 콘텐츠의 라틴 글자(ASCII, U+00A0~00FF)가 있다', () => {
    const latin = [...contentChars].filter((c) => c.codePointAt(0)! <= 0xff)
    const lacking = missing(latin, face('Bricolage Grotesque', '300 500'))
    expect(lacking, `"${lacking}". ${REBUILD}`).toBe('')
  })
})
