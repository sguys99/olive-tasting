import type { CSSProperties } from 'react'
import { copy, fillCopy, seoulMap, type Place } from '../content/index.ts'
import { GU_LABELS, LABEL_SIDE, latestRound, MAP_CROP, revealDelay, routePath, toMapPercent } from '../lib/places.ts'

/*
 * 협업 레스토랑 지도 (DESIGN.md 5.18, 시안 design/mockups/places/a.html, 이름표 ① 위계 decisions.md 2026-12-03)
 * - 실제 구 경계와 한강을 옅게 그린 도심 지도 위에 장소 점. 회차가 있는 곳은 채운 점, 오늘 장소는 고리 하나 더
 * - 확인된 회차를 날짜순으로 잇는 선이 그림의 중심. 처음 볼 때 한 번 점이 회차 순으로 켜지고 선이 그어진다(7.4 예외)
 * - 이름표는 누르는 자리(44px). 목록과 같은 행동이라 보조 기술에서는 숨기고 탭 순서에서 뺀다
 */

const VIEW = `${MAP_CROP.x} ${MAP_CROP.y} ${MAP_CROP.w} ${MAP_CROP.h}`

function MapLines({ route }: { route: string }) {
  return (
    <>
      <path className="places-river" d={seoulMap.river} vectorEffect="non-scaling-stroke" />
      <path className="places-gu-lines" d={seoulMap.districts} vectorEffect="non-scaling-stroke" />
      <path className="places-gu-lines" d={seoulMap.outline} vectorEffect="non-scaling-stroke" />
      {route ? <path className="places-route" d={route} pathLength={1} vectorEffect="non-scaling-stroke" /> : null}
    </>
  )
}

export interface PlacesMapProps {
  places: readonly Place[]
  /** 오늘 열리는 장소 ID (없으면 null) */
  todayId: string | null
  selected: string | null
  onSelect: (id: string) => void
  /** 등장 연출 (처음 볼 때 한 번) */
  play: boolean
}

export function PlacesMap({ places, todayId, selected, onSelect, play }: PlacesMapProps) {
  const t = copy.places
  const route = routePath(places, seoulMap.points)
  const [vx, vy, vw, vh] = seoulMap.viewBox
  return (
    <figure className={`places-map m-0 ${play ? 'is-play' : ''}`}>
      <div className="places-map-box" role="img" aria-label={fillCopy(t.mapAlt, { count: String(places.length) })}>
        <svg viewBox={VIEW} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
          <MapLines route={route} />
        </svg>
        <div aria-hidden="true">
          {Object.entries(GU_LABELS).map(([name, pt]) => (
            <span key={name} className="places-gu" style={toMapPercent(pt)}>
              {name}
            </span>
          ))}
          {places.map((p) => {
            const pt = seoulMap.points[p.id]
            if (!pt) return null
            const pos = toMapPercent(pt)
            const delay = { '--d': `${revealDelay(places, p)}ms` } as CSSProperties
            const on = selected === p.id
            const round = latestRound(p)
            return (
              <span key={p.id} className="contents">
                <span
                  className={`places-dot ${round ? 'has-round' : ''} ${todayId === p.id ? 'is-today' : ''} ${on ? 'is-on' : ''}`}
                  style={{ ...pos, ...delay }}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  data-side={LABEL_SIDE[p.id] ?? 'r'}
                  className={`places-mark ${todayId === p.id ? 'is-today' : ''} ${on ? 'is-on' : ''}`}
                  style={{ '--x': pos.left, '--y': pos.top, ...delay } as CSSProperties}
                  onClick={() => onSelect(p.id)}
                >
                  <span className={`places-mark-name ${/^[A-Za-z]/.test(p.name) ? 'font-en' : ''}`}>{p.name}</span>
                  {round ? (
                    <span className="places-mark-sub">{todayId === p.id ? t.today : round.label.replace(/ 시음회$/, '').replace(/ \d+일$/, '')}</span>
                  ) : null}
                </button>
              </span>
            )
          })}
          <div className="places-inset">
            <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} focusable="false">
              <path d={seoulMap.outline} vectorEffect="non-scaling-stroke" />
              <path d={seoulMap.river} vectorEffect="non-scaling-stroke" />
              <rect className="frame" x={MAP_CROP.x} y={MAP_CROP.y} width={MAP_CROP.w} height={MAP_CROP.h} vectorEffect="non-scaling-stroke" />
            </svg>
            <p>{t.inset}</p>
          </div>
        </div>
      </div>
    </figure>
  )
}

/** 진입 블록의 작은 지도: 같은 그림을 이름표 없이 줄인 것 */
export function PlacesMiniMap({ places, todayId }: { places: readonly Place[]; todayId: string | null }) {
  const route = routePath(places, seoulMap.points)
  return (
    <svg className="places-mini" viewBox={VIEW} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <MapLines route={route} />
      {places.map((p) => {
        const pt = seoulMap.points[p.id]
        if (!pt) return null
        return (
          <g key={p.id}>
            <circle className={`d ${p.rounds.length ? 'has-round' : ''}`} cx={pt[0]} cy={pt[1]} r={7} vectorEffect="non-scaling-stroke" />
            {todayId === p.id ? <circle className="ring" cx={pt[0]} cy={pt[1]} r={16} vectorEffect="non-scaling-stroke" /> : null}
          </g>
        )
      })}
    </svg>
  )
}
