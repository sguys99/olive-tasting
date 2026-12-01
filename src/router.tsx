import { createHashRouter } from 'react-router'
import { EventNotFound } from './pages/EventNotFound.tsx'
import { EventPlaceholder } from './pages/EventPlaceholder.tsx'
import { RootRedirect } from './pages/RootRedirect.tsx'

// 해시 라우터. 모든 화면 경로는 회차 코드 아래에 둔다 (#/e/:eventId/...)
// TODO: 4단계에서 /e/:eventId를 메인(입장)으로 교체하고 children으로 시음, 상세, 결과, 내 기록을 추가
export const router = createHashRouter([
  { path: '/', Component: RootRedirect },
  { path: '/e/:eventId', Component: EventPlaceholder },
  { path: '*', Component: EventNotFound },
])
