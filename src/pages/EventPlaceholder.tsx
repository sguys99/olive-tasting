import { useParams } from 'react-router'

// 임시 화면 (스캐폴딩용). 회차 화면은 별도 작업에서 설계한다
export function EventPlaceholder() {
  const { eventId } = useParams()
  return <main>event: {eventId}</main>
}
