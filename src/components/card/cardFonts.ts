// 취향 카드 Canvas의 서체와 이미지 준비 (DESIGN.md 3.1, 5.16)
// Canvas는 글꼴이 아직 없으면 대체 서체로 그려 버리고 다시 그리지 않는다. 그리기 전에 실제 문자열로 확실히 받는다
// - Tasting KR: 화면 문구 서브셋. 카드 글자(제품명, 문구, 태그, 기호)는 모두 콘텐츠 JSON에 있어 여기서 그린다
// - IBM Plex Sans KR 조각: 서브셋 밖 글자의 대비. index.html은 첫 화면을 막지 않으려고 조각 목록 CSS를 load 뒤에 붙이므로
//   카드를 load 전에 만들면 아직 없을 수 있다. 없으면 여기서 같은 주소로 붙이고 onload까지 기다린다(index.html은 고치지 않는다)
// - Bricolage Grotesque: 바닥 줄 날짜, 장소, 주소

import { assetUrl } from '../../content/index.ts'

const PLEX_CSS = 'fonts/plex-kr/plex-kr.css'
/** 조각 목록 CSS를 기다리는 상한. 넘기면 Tasting KR만으로 그린다 */
const SHEET_TIMEOUT_MS = 3000
/** 글꼴 파일을 기다리는 상한. 넘기면 그리기를 실패로 보고 "다시 만들기"를 보인다 */
const FONT_TIMEOUT_MS = 8000

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms)
    promise.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      () => {
        clearTimeout(timer)
        resolve(fallback)
      },
    )
  })
}

let sheetReady: Promise<void> | null = null

/** Plex 조각 목록 CSS가 붙어 읽혔는지 확인하고, 없으면 붙인다 (한 번만) */
function ensurePlexSheet(): Promise<void> {
  if (sheetReady) return sheetReady
  const href = assetUrl(PLEX_CSS)
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
  let link = links.find((l) => l.href.endsWith(PLEX_CSS))
  if (link?.sheet) {
    sheetReady = Promise.resolve()
    return sheetReady
  }
  if (!link) {
    link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    document.head.appendChild(link)
  }
  const target = link
  sheetReady = withTimeout(
    new Promise<void>((resolve) => {
      target.addEventListener('load', () => resolve(), { once: true })
      target.addEventListener('error', () => resolve(), { once: true })
    }),
    SHEET_TIMEOUT_MS,
    undefined,
  )
  return sheetReady
}

export interface CardFontSpec {
  /** 한글 스택으로 그리는 글자 (제품명, 문구, 문장) */
  koText: string
  /** mark-xl(200)과 바닥 줄 기호(400)로 그리는 기호 */
  symbols: string
  /** Bricolage로 그리는 바닥 줄 영문, 숫자 */
  enText: string
}

/**
 * 카드에 쓰는 글꼴을 실제 문자열로 받는다. document.fonts.load는 unicode-range에 걸리는 파일만 받는다
 * 글꼴 API가 없으면(아주 오래된 브라우저) 그대로 진행
 */
export async function ensureCardFonts(spec: CardFontSpec): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return
  await ensurePlexSheet()
  const fonts = document.fonts
  const jobs: Promise<unknown>[] = []
  for (const family of ['Tasting KR', 'IBM Plex Sans KR']) {
    jobs.push(fonts.load(`400 21px "${family}"`, spec.koText))
  }
  jobs.push(fonts.load('200 92px "Tasting KR"', spec.symbols), fonts.load('400 18px "Tasting KR"', spec.symbols))
  jobs.push(fonts.load('400 13px "Bricolage Grotesque"', spec.enText))
  const done = await withTimeout(
    Promise.all(jobs).then(() => true),
    FONT_TIMEOUT_MS,
    false,
  )
  if (!done) throw new Error('card-fonts-timeout')
}

const imageCache = new Map<string, Promise<HTMLImageElement>>()

/** 같은 출처 이미지 (public/). 같은 주소는 한 번만 받는다. 실패하면 캐시에서 지워 다시 만들기에서 다시 받는다 */
export function loadCardImage(path: string): Promise<HTMLImageElement> {
  const src = assetUrl(path)
  let job = imageCache.get(src)
  if (!job) {
    job = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error(`card-image: ${path}`))
      img.src = src
    })
    job.catch(() => imageCache.delete(src))
    imageCache.set(src, job)
  }
  return job
}
