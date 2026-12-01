import { useToast } from './toast.ts'

/**
 * 토스트 자리 (DESIGN.md 5.11): 하단 고정 영역 위 12px(PageFrame bottomSpace에 따라 --toast-bottom), 좌우 gutter, bg-2 면 + 1px line-2 선, label text
 * 읽기 프로그램이 알림을 놓치지 않게 role="status" 자리는 항상 두고 내용만 바꾼다
 * PageFrame이 한 번 그린다. 띄우기는 showToast()
 */
export function ToastRegion() {
  const toast = useToast()
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-(--toast-bottom) z-30 mx-auto max-w-page px-gutter"
    >
      {toast ? <ToastMessage key={toast.id} message={toast.message} leaving={toast.leaving} /> : null}
    </div>
  )
}

/** 토스트 한 장의 모양. 확인 페이지에서 고정 위치 없이 보여 줄 때도 쓴다 */
export function ToastMessage({ message, leaving = false }: { message: string; leaving?: boolean }) {
  return (
    <p data-leaving={leaving || undefined} className="fx-toast border border-line-2 bg-bg-2 p-4 text-label text-text">
      {message}
    </p>
  )
}
