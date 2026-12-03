import type { Product, TastingEvent } from '../content/index.ts'

/*
 * 코스 페이지 목록 (DESIGN.md 5.17, decisions.md 2026-12-03)
 * - 순서는 회차 JSON course.items. 요리 이름은 pairing[제품 ID].course가 원천(상세의 "오늘 코스" 행과 같은 값)
 * - 회차에 없는 제품이나 요리 이름이 비어 있는 항목은 건너뛴다. 코스 번호는 화면에 남은 순서로 1부터
 */

export interface CourseEntry {
  /** 코스 번호 (1부터) */
  no: number
  dish: string
  /** 이 병을 요리에 어떻게 썼는지. 없으면 null */
  note: string | null
  product: Product
}

export function getCourseEntries(event: Pick<TastingEvent, 'course' | 'pairing'>, products: readonly Product[]): CourseEntry[] {
  if (!event.course) return []
  const byId = new Map(products.map((p) => [p.id, p]))
  const entries: CourseEntry[] = []
  for (const item of event.course.items) {
    const product = byId.get(item.productId)
    const dish = event.pairing?.[item.productId]?.course?.trim()
    if (!product || !dish) continue
    const note = item.note?.trim() || null
    entries.push({ no: entries.length + 1, dish, note, product })
  }
  return entries
}

/** 회차에 코스 페이지를 둘지 (하단 탭 칸, 메인 링크) */
export function hasCourse(event: Pick<TastingEvent, 'course' | 'pairing'>, products: readonly Product[]): boolean {
  return getCourseEntries(event, products).length > 0
}
