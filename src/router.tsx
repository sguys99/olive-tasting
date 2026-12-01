import { createHashRouter, type RouteObject } from 'react-router'
import { EventNotFound } from './pages/EventNotFound.tsx'
import { EventPlaceholder } from './pages/EventPlaceholder.tsx'
import { RootRedirect } from './pages/RootRedirect.tsx'

// 해시 라우터. 모든 화면 경로는 회차 코드 아래에 둔다 (#/e/:eventId/...)
// TODO: 4단계에서 /e/:eventId를 메인(입장)으로 교체하고 children으로 시음, 상세, 결과, 내 기록을 추가

// 공용 컴포넌트 확인 페이지 #/kit: 개발 서버에서만 (decisions.md 12/1). 배포 빌드에서는 조건이 false로 바뀌어 import째 빠진다
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: '/kit', lazy: async () => ({ Component: (await import('./pages/Kit.tsx')).Kit }) }]
  : []

export const router = createHashRouter([
  { path: '/', Component: RootRedirect },
  { path: '/e/:eventId', Component: EventPlaceholder },
  ...devRoutes,
  { path: '*', Component: EventNotFound },
])
