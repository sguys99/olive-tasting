import { createHashRouter, type RouteObject } from 'react-router'
import { EventNotFound } from './pages/EventNotFound.tsx'
import { EventMain } from './pages/EventMain.tsx'
import { RootRedirect } from './pages/RootRedirect.tsx'
import { Tasting } from './pages/Tasting.tsx'
import { MyRecords } from './pages/MyRecords.tsx'
import { ProductDetail } from './pages/ProductDetail.tsx'
import { Results } from './pages/Results.tsx'
import { Course } from './pages/Course.tsx'
import { Places } from './pages/Places.tsx'
import { Admin } from './pages/Admin.tsx'

// 해시 라우터. 모든 화면 경로는 회차 코드 아래에 둔다 (#/e/:eventId/...)
// 시음 순서의 지금 보는 병은 쿼리 ?p=<제품 ID> (lib/paths.ts tastingPath)

// 공용 컴포넌트 확인 페이지 #/kit: 개발 서버에서만 (decisions.md 12/1). 배포 빌드에서는 조건이 false로 바뀌어 import째 빠진다
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: '/kit', lazy: async () => ({ Component: (await import('./pages/Kit.tsx')).Kit }) }]
  : []

export const router = createHashRouter([
  { path: '/', Component: RootRedirect },
  { path: '/e/:eventId', Component: EventMain },
  { path: '/e/:eventId/tasting', Component: Tasting },
  { path: '/e/:eventId/tasting/:productId', Component: ProductDetail },
  { path: '/e/:eventId/course', Component: Course },
  { path: '/e/:eventId/results', Component: Results },
  { path: '/e/:eventId/records', Component: MyRecords },
  { path: '/e/:eventId/places', Component: Places },
  { path: '/e/:eventId/admin', Component: Admin },
  ...devRoutes,
  { path: '*', Component: EventNotFound },
])
