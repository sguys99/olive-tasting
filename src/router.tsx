import { createHashRouter, type RouteObject } from 'react-router'
import { EventNotFound } from './pages/EventNotFound.tsx'
import { EventMain } from './pages/EventMain.tsx'
import { RootRedirect } from './pages/RootRedirect.tsx'
import { ViewPending } from './pages/ViewPending.tsx'

// 해시 라우터. 모든 화면 경로는 회차 코드 아래에 둔다 (#/e/:eventId/...)
// TODO: 시음 순서(선택 2 뒤), 제품 상세, 결과(선택 3 뒤), 내 기록을 구현하면 ViewPending 자리를 실제 화면으로 바꾼다

// 공용 컴포넌트 확인 페이지 #/kit: 개발 서버에서만 (decisions.md 12/1). 배포 빌드에서는 조건이 false로 바뀌어 import째 빠진다
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: '/kit', lazy: async () => ({ Component: (await import('./pages/Kit.tsx')).Kit }) }]
  : []

export const router = createHashRouter([
  { path: '/', Component: RootRedirect },
  { path: '/e/:eventId', Component: EventMain },
  { path: '/e/:eventId/tasting', element: <ViewPending view="tasting" /> },
  { path: '/e/:eventId/results', element: <ViewPending view="results" /> },
  { path: '/e/:eventId/records', element: <ViewPending view="records" /> },
  ...devRoutes,
  { path: '*', Component: EventNotFound },
])
