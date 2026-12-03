import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import './index.css'
import { router } from './router.tsx'
import { kakaoOpenExternalUrl, shouldOpenExternal } from './lib/tasteCard.ts'

// 카카오톡 인앱이면 기본 브라우저로 넘긴다. 실패해도 아래 화면은 그대로 뜬다
try {
  if (shouldOpenExternal(navigator.userAgent, Object.keys(localStorage))) {
    location.href = kakaoOpenExternalUrl(location.href)
  }
} catch {
  // localStorage 접근이 막힌 경우: 그대로 진행
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('#root 요소가 없습니다')

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
