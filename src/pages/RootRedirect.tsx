import { Navigate } from 'react-router'
import { getLatestEventId } from '../content/index.ts'
import { EventNotFound } from './EventNotFound.tsx'

/** 회차 코드 없이 루트(#/)로 들어오면 가장 최근 회차로 보낸다. 기록에 남지 않게 replace */
export function RootRedirect() {
  const eventId = getLatestEventId()
  return eventId ? <Navigate to={`/e/${eventId}`} replace /> : <EventNotFound />
}
