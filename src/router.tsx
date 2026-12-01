import { createHashRouter } from 'react-router'
import { EventPlaceholder } from './pages/EventPlaceholder.tsx'
import { RootPlaceholder } from './pages/RootPlaceholder.tsx'

// 해시 라우터. 모든 화면 경로는 회차 코드 아래에 둔다 (#/e/:eventId/...)
// TODO: 화면 구현 시 /e/:eventId 아래 children으로 메인, 시음, 상세, 결과, 내 기록을 추가
export const router = createHashRouter([
  { path: '/', Component: RootPlaceholder },
  { path: '/e/:eventId', Component: EventPlaceholder },
])
