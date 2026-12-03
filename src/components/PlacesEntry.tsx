import { Link } from 'react-router'
import { copy, fillCopy, places } from '../content/index.ts'
import type { PlacesEntryState, PlacesOrigin } from '../lib/places.ts'
import { eventPath } from '../lib/paths.ts'
import { Arrow } from './Arrow.tsx'
import { PlacesMiniMap } from './PlacesMap.tsx'
import { useTodayPlaceId } from './usePlaces.ts'

/** 결과, 내 기록 맨 아래의 협업 레스토랑 진입 블록 (DESIGN.md 5.18). 블록 전체가 링크 */
export function PlacesEntry({ eventId, from }: { eventId: string; from: PlacesOrigin }) {
  const t = copy.places
  const todayId = useTodayPlaceId()
  const state: PlacesEntryState = { placesFrom: from }
  return (
    <Link to={eventPath(eventId, 'places')} state={state} className="places-entry group no-underline">
      <div>
        <h2 className="text-title text-ink">{t.entryTitle}</h2>
        <p className="mt-1 text-body-sm text-muted">{fillCopy(t.entryBody, { count: String(places.length) })}</p>
        <span className="mt-2 inline-flex min-h-touch items-center gap-2 text-label text-text link-rule">
          {t.entryGo}
          <Arrow kind="next" />
        </span>
      </div>
      <div className="places-entry-map">
        <PlacesMiniMap places={places} todayId={todayId} />
      </div>
    </Link>
  )
}
