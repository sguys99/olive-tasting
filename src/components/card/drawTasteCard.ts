// 취향 카드 이미지: Canvas 2D로 직접 그린다 (decisions.md 2026-12-02, DESIGN.md 5.16)
// 라이브러리, DOM 캡처, ctx.filter 없음. 1080x1350(4:5) PNG. 논리 360x450에 3배로 그려 DESIGN.md의 px 값을 그대로 쓴다
// 톤은 다크 고정: 색은 CSS의 --card-* 토큰에서 읽는다(라이트에서 덮어쓰지 않는 값)
// 배치 수치는 src/lib/tasteCard.ts computeCardLayout (a.html drawCard와 같은 값)

import type { Product, ProductId, Rating } from '../../content/index.ts'
import { isCircledSymbol } from '../../lib/symbol.ts'
import {
  CARD_GUTTER,
  CARD_H,
  CARD_INNER_W,
  CARD_NAME_SIZES,
  CARD_PREF_MARK,
  CARD_SCALE,
  CARD_W,
  computeCardLayout,
  fitTagSentence,
  type TagGroups,
  getCardBottleH,
} from '../../lib/tasteCard.ts'
import { ensureCardFonts, loadCardImage } from './cardFonts.ts'

export interface CardInput {
  pick: Product
  /** 시음 순서대로 6병 (바닥 줄 기호) */
  products: readonly Product[]
  /** 제품 ID → 내 선호 */
  ratings: Partial<Record<ProductId, Rating>>
  /** 문장 후보 태그, 병별 묶음 (getCardTagPool) */
  tagPool: TagGroups
  /** "집에서도 즐기고 싶은 한 병" */
  label: string
  /** 바닥 줄 오른쪽 첫 줄 "2026.12.8  PICB", 둘째 줄 "vanaplace.com" */
  footLine1: string
  footLine2: string
  /** 로고(어두운 바탕용) public 경로와 원본 크기 */
  logo: { src: string; width: number; height: number }
}

export interface CardOutput {
  blob: Blob
  /** 카드에 실제로 들어간 문장 (대체 텍스트용) */
  sentence: string
}

type CardColors = Record<'bg' | 'ink' | 'text' | 'muted' | 'brown' | 'line' | 'line2' | 'floor' | 'shade', string>

function readCardColors(): CardColors {
  const style = getComputedStyle(document.documentElement)
  const v = (name: string) => style.getPropertyValue(`--card-${name}`).trim()
  return {
    bg: v('bg'),
    ink: v('ink'),
    text: v('text'),
    muted: v('muted'),
    brown: v('brown'),
    line: v('line'),
    line2: v('line-2'),
    floor: v('floor'),
    shade: v('shade'),
  }
}

/** 서체 스택은 CSS 토큰 그대로 (--f-ko, --f-mark, --f-en) */
function readFontStacks(): { ko: string; mark: string; en: string } {
  const style = getComputedStyle(document.documentElement)
  return {
    ko: style.getPropertyValue('--f-ko').trim(),
    mark: style.getPropertyValue('--f-mark').trim(),
    en: style.getPropertyValue('--f-en').trim(),
  }
}

/** #rrggbb → 같은 색의 투명 (그라데이션 끝이 회색으로 끼지 않게) */
function transparentOf(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return 'rgba(0, 0, 0, 0)'
  return `rgba(${parseInt(m[1] ?? '0', 16)}, ${parseInt(m[2] ?? '0', 16)}, ${parseInt(m[3] ?? '0', 16)}, 0)`
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number, family: string, tracking = 0): void {
  ctx.font = `${weight} ${size}px ${family}`
  // 자간(em). 지원하지 않는 브라우저는 자간 없이
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking * size}px`
}

/** 바닥 빛: 원형 그라데이션을 세로로 눌러 납작한 타원 (5.5 radial-gradient(closest-side, floor 0, floor 38%, transparent)) */
function ellipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  stops: readonly (readonly [number, string])[],
): void {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(w / 2, h / 2)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  for (const [offset, color] of stops) g.addColorStop(offset, color)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('card-blob'))), 'image/png')
  })
}

export async function drawTasteCard(input: CardInput): Promise<CardOutput> {
  const { pick, products, ratings, label, footLine1, footLine2 } = input
  const symbols = products.map((p) => p.symbol).join('')
  const [bottle, logo] = await Promise.all([
    loadCardImage(pick.image.src),
    loadCardImage(input.logo.src),
    ensureCardFonts({
      koText: [pick.nameKo, label, ...input.tagPool.flat(), '와과, '].join(''),
      symbols,
      enText: `${footLine1}${footLine2}`,
    }),
  ])

  const K = readCardColors()
  const F = readFontStacks()
  const canvas = document.createElement('canvas')
  canvas.width = CARD_W * CARD_SCALE
  canvas.height = CARD_H * CARD_SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('card-canvas')
  ctx.scale(CARD_SCALE, CARD_SCALE)
  ctx.fillStyle = K.bg
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.textBaseline = 'alphabetic'

  // 문장 맞춤과 제품명 크기는 글꼴을 정한 뒤 잰다
  setFont(ctx, 400, 21, F.ko, -0.02)
  const { sentence } = fitTagSentence(input.tagPool, CARD_INNER_W, (s) => ctx.measureText(s).width)
  let nameSize: number = CARD_NAME_SIZES[0]
  setFont(ctx, 400, nameSize, F.ko, -0.03)
  if (ctx.measureText(pick.nameKo).width > CARD_INNER_W) nameSize = CARD_NAME_SIZES[1]
  const L = computeCardLayout(nameSize, sentence !== '')

  // 바닥 줄 오른쪽: 회차(brown)와 주소(muted), Bricolage 13
  ctx.textAlign = 'right'
  setFont(ctx, 400, 13, F.en, 0.02)
  ctx.fillStyle = K.brown
  ctx.fillText(footLine1, CARD_W - CARD_GUTTER, L.footBase1)
  ctx.fillStyle = K.muted
  ctx.fillText(footLine2, CARD_W - CARD_GUTTER, L.footBase2)

  // 바닥 줄 왼쪽: 6개 기호 + 선호 밑선(5.4 기록됨 밑선 언어, 길이 = 선호). 고른 병만 ink. 오일과 발사믹 사이 세로선
  ctx.textAlign = 'left'
  let x = CARD_GUTTER
  products.forEach((p, i) => {
    if (i > 0 && products[i - 1]?.group !== p.group) {
      ctx.fillStyle = K.line2
      ctx.fillRect(x + 1, L.symbolBase - 15, 1, 18)
      x += 2 + 14
    }
    const circled = isCircledSymbol(p.symbol)
    setFont(ctx, 400, circled ? 22 : 18, F.mark)
    const w = ctx.measureText(p.symbol).width
    ctx.fillStyle = p.id === pick.id ? K.ink : K.muted
    ctx.fillText(p.symbol, x, L.symbolBase + (circled ? 1 : 0))
    const rating = ratings[p.id]
    if (rating !== undefined) {
      const pw = CARD_PREF_MARK[rating]
      ctx.fillRect(Math.round(x + w / 2 - pw / 2), L.prefMarkY, pw, 1)
    }
    x += w + 14
  })

  // 괘선
  ctx.fillStyle = K.line
  ctx.fillRect(CARD_GUTTER, L.ruleY, CARD_INNER_W, 1)

  // 문장: lead 21 text
  if (L.sentenceBase !== null) {
    setFont(ctx, 400, 21, F.ko, -0.02)
    ctx.fillStyle = K.text
    ctx.fillText(sentence, CARD_GUTTER, L.sentenceBase)
  }
  // 한 병 문구: label 14 muted
  setFont(ctx, 400, 14, F.ko)
  ctx.fillStyle = K.muted
  ctx.fillText(label, CARD_GUTTER, L.labelBase)
  // 제품명: display 30(넘치면 title 25) ink
  setFont(ctx, 400, nameSize, F.ko, nameSize === CARD_NAME_SIZES[0] ? -0.03 : -0.025)
  ctx.fillStyle = K.ink
  ctx.fillText(pick.nameKo, CARD_GUTTER, L.nameBase)

  // 무대 (5.5): 바닥 빛 타원 300x52, 접지 120x12, 병은 가운데 아래 정렬
  ellipse(ctx, CARD_W / 2, L.floorCy, 300, 52, [
    [0, K.floor],
    [0.38, K.floor],
    [1, transparentOf(K.floor)],
  ])
  ellipse(ctx, CARD_W / 2, L.contactCy, 120, 12, [
    [0, K.shade],
    [1, transparentOf(K.shade)],
  ])
  const bh = getCardBottleH(L.bottleH, bottle.naturalHeight)
  const bw = (bh * bottle.naturalWidth) / bottle.naturalHeight
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bottle, CARD_W / 2 - bw / 2, L.bottleBottom - bh, bw, bh)

  // 큰 기호: mark-xl 200, 92px, 위 24
  setFont(ctx, 200, 92, F.mark, -0.04)
  ctx.textBaseline = 'top'
  ctx.fillStyle = K.ink
  ctx.fillText(pick.symbol, CARD_GUTTER - 4, CARD_GUTTER)
  // 로고: 오른쪽 위, 폭 96 (6장 로고 폭 96px 이상)
  const lw = 96
  const lh = (lw * logo.naturalHeight) / logo.naturalWidth
  ctx.drawImage(logo, CARD_W - CARD_GUTTER - lw, CARD_GUTTER + 8, lw, lh)

  const blob = await toBlob(canvas)
  // 캔버스 메모리를 바로 돌려준다 (iOS는 캔버스 총량 제한이 있다)
  canvas.width = 0
  canvas.height = 0
  return { blob, sentence }
}
