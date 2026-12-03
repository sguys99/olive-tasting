import { useState } from 'react'
import { getEvent, places } from '../content/index.ts'
import { isTodayRound } from '../lib/places.ts'

/** 오늘(KST) 회차가 열리는 장소 ID. 화면을 여는 순간 기준 (행사 밤 자정을 넘겨도 열린 화면은 그대로) */
export function useTodayPlaceId(): string | null {
  const [now] = useState(() => Date.now())
  return (
    places.find((p) => p.rounds.some((r) => isTodayRound(r, r.eventId ? getEvent(r.eventId)?.startsAt : undefined, now)))?.id ?? null
  )
}
