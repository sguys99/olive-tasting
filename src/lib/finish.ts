// "기록 마치기" 결과 판단 (12/2 저장 개선 결정 D, 마치기)
// flushAll 결과와 기록 현황으로 버튼 아래 한 줄 안내의 종류를 정한다. 화면은 src/components/FinishRecords.tsx

import type { ProductId } from '../content/index.ts'

/** src/api FlushOutcome과 같은 모양 (lib는 api에 기대지 않는다) */
export type FinishOutcome = { ok: true } | { ok: false; error: string; pending: number }

export type FinishNotice =
  /** 모든 병을 기록했고 모두 서버에 반영됨 */
  | { kind: 'saved'; total: number }
  /** 기록한 병은 모두 반영됐지만 아직 기록하지 않은 병이 있음. missing은 시음 순서대로 */
  | { kind: 'missing'; done: number; missing: ProductId[] }
  /** 아직 남은 기록이 있고 자동으로 계속 보낸다. offline: 기기가 오프라인이거나 연결 실패 */
  | { kind: 'retrying'; offline: boolean; pending: number }
  /** 서버가 참석자를 모르거나 입장 정보가 없음. 다시 입장해야 저장된다 */
  | { kind: 'reenter' }
  /** 기록 기간(D+7)이 끝나 서버가 받지 않음 */
  | { kind: 'closed' }
  /** 서버가 입력을 거부함 (메모에 쓸 수 없는 글자 등) */
  | { kind: 'invalid' }
  /** 그 밖의 오류 */
  | { kind: 'generic' }

export interface FinishContext {
  /** 시음 순서 */
  order: readonly ProductId[]
  /** 선호를 고른 제품 */
  checked: ReadonlySet<ProductId>
  /** session.registration */
  registration: 'pending' | 'registered' | 'failed'
  online: boolean
}

/** 자동 재전송을 계속하는 실패 (src/api RETRYABLE_FAILURES) */
const RETRYING = new Set(['network', 'busy', 'timeout', 'server_error'])

/**
 * 기록 마치기 결과 → 안내 종류
 * - 실패가 먼저: 저장이 안 된 기록이 있으면 아직 기록하지 않은 병보다 그 사실을 먼저 알린다
 * - not_registered: 등록 실패면 다시 입장, 등록 대기(오프라인 입장 등)면 자동 재전송과 같다
 */
export function finishNotice(outcome: FinishOutcome, ctx: FinishContext): FinishNotice {
  if (!outcome.ok) {
    const { error, pending } = outcome
    if (RETRYING.has(error))
      return {
        kind: 'retrying',
        offline: error === 'network' || !ctx.online,
        pending,
      }
    switch (error) {
      case 'not_registered':
        return ctx.registration === 'failed' ? { kind: 'reenter' } : { kind: 'retrying', offline: !ctx.online, pending }
      case 'invalid_token':
      case 'no_session':
        return { kind: 'reenter' }
      case 'write_locked':
        return { kind: 'closed' }
      case 'invalid_input':
        return { kind: 'invalid' }
      default:
        return { kind: 'generic' }
    }
  }
  const missing = ctx.order.filter((id) => !ctx.checked.has(id))
  if (missing.length > 0)
    return {
      kind: 'missing',
      done: ctx.order.length - missing.length,
      missing,
    }
  return { kind: 'saved', total: ctx.order.length }
}

/** 안내 줄의 무게. quiet: muted, active: text(자동으로 계속 보냄), alert: warn(사용자가 할 일이 있음) */
export function finishTone(notice: FinishNotice): 'quiet' | 'active' | 'alert' {
  switch (notice.kind) {
    case 'saved':
    case 'missing':
      return 'quiet'
    case 'retrying':
      return 'active'
    default:
      return 'alert'
  }
}

/** 두 제품 집합이 같은 내용인지 (결과 안내를 지울지 판단: 결과를 낸 뒤 남은 기록이 바뀌면 지운다) */
export function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}
