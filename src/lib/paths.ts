// 화면 경로 (해시 라우터). 모든 화면은 회차 코드 아래에 둔다 (#/e/<회차>/...)
// 하단 탭, 상단 바 링크와 router.tsx가 같은 함수를 쓴다

export type EventView = 'main' | 'tasting' | 'course' | 'results' | 'records' | 'places' | 'admin'

/** 시음 순서에서 지금 보는 병을 담는 쿼리 이름 (#/e/<회차>/tasting?p=<제품 ID>). 새로고침, 상세에서 돌아올 때 같은 병을 연다 */
export const TASTING_PRODUCT_PARAM = 'p'

/** 회차 화면 경로. main은 회차 첫 화면(입장) */
export function eventPath(eventId: string, view: EventView = 'main'): string {
  const base = `/e/${encodeURIComponent(eventId)}`
  return view === 'main' ? base : `${base}/${view}`
}

/** 시음 순서 경로. 제품 ID를 주면 그 병을 연다 */
export function tastingPath(eventId: string, productId?: string): string {
  const base = eventPath(eventId, 'tasting')
  return productId ? `${base}?${TASTING_PRODUCT_PARAM}=${encodeURIComponent(productId)}` : base
}

/** 제품 상세 경로 */
export function productPath(eventId: string, productId: string): string {
  return `${eventPath(eventId, 'tasting')}/${encodeURIComponent(productId)}`
}
