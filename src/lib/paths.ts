// 화면 경로 (해시 라우터). 모든 화면은 회차 코드 아래에 둔다 (#/e/<회차>/...)
// 하단 탭, 상단 바 링크와 router.tsx가 같은 함수를 쓴다

export type EventView = 'main' | 'tasting' | 'results' | 'records'

/** 회차 화면 경로. main은 회차 첫 화면(입장) */
export function eventPath(eventId: string, view: EventView = 'main'): string {
  const base = `/e/${encodeURIComponent(eventId)}`
  return view === 'main' ? base : `${base}/${view}`
}

/** 제품 상세 경로 */
export function productPath(eventId: string, productId: string): string {
  return `${eventPath(eventId, 'tasting')}/${encodeURIComponent(productId)}`
}
