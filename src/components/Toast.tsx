import { useLocation } from 'react-router'
import { TextLink } from './Buttons.tsx'
import { dismissToast, pauseToast, resumeToast, useToast, visibleToastAction, type ToastAction } from './toast.ts'

/**
 * 토스트 자리 (DESIGN.md 5.11): 하단 고정 영역 위 12px(PageFrame bottomSpace에 따라 --toast-bottom), 좌우 gutter, bg-2 면만(선 없음), label text
 * 읽기 프로그램이 알림을 놓치지 않게 role="status" 자리는 항상 두고 내용만 바꾼다
 * PageFrame이 한 번 그린다. 띄우기는 showToast()
 * 행동("결과 보기 →")은 이미 그 화면에 있으면 그리지 않는다. 포커스는 옮기지 않고, 손가락이나 포커스가 올라가 있는 동안은 사라지지 않는다
 */
export function ToastRegion() {
  const toast = useToast()
  const { pathname } = useLocation()
  const action = toast ? visibleToastAction(toast.action, pathname) : null
  return (
    <div
      role="status"
      data-toast-region
      className="pointer-events-none fixed inset-x-0 bottom-(--toast-bottom) z-30 mx-auto max-w-page px-gutter"
    >
      {toast ? (
        <ToastMessage
          key={toast.id}
          message={toast.message}
          leaving={toast.leaving}
          action={action}
          onHold={(held) => (held ? pauseToast(toast.id) : resumeToast(toast.id))}
          onSelect={() => dismissToast(toast.id)}
        />
      ) : null}
    </div>
  )
}

/**
 * 토스트 한 장의 모양. 확인 페이지에서 고정 위치 없이 보여 줄 때도 쓴다
 * 행동이 있으면 문구 오른쪽에 텍스트 링크 하나(label, line-2 밑줄, 이동 화살표, 44px). 버튼 면이나 선은 두지 않는다
 */
export function ToastMessage({
  message,
  leaving = false,
  action = null,
  onHold,
  onSelect,
}: {
  message: string
  leaving?: boolean
  action?: ToastAction | null
  /** 손가락이 올라가거나 포커스가 들어오면 true, 떠나면 false */
  onHold?: (held: boolean) => void
  onSelect?: () => void
}) {
  if (!action) {
    return (
      <p data-leaving={leaving || undefined} className="fx-toast bg-bg-2 p-4 text-label text-text">
        {message}
      </p>
    )
  }
  return (
    <div
      data-leaving={leaving || undefined}
      onPointerEnter={() => onHold?.(true)}
      onPointerLeave={() => onHold?.(false)}
      onFocus={() => onHold?.(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHold?.(false)
      }}
      className="fx-toast pointer-events-auto flex items-center justify-between gap-4 bg-bg-2 px-4 text-label text-text data-leaving:pointer-events-none"
    >
      <p className="py-4">{message}</p>
      <TextLink
        to={action.to}
        onClick={() => {
          action.onSelect?.()
          onSelect?.()
        }}
        arrow
      >
        {action.label}
      </TextLink>
    </div>
  )
}
