// 전송 계층. VITE_API_URL 판정, 실제 호출(fetch), 응답 → 결과 변환
// 실제 호출은 사전 요청(preflight)이 없는 단순 요청: POST + text/plain, 커스텀 헤더 없음

import { devLog, systemClock, type Clock } from './env.ts'
import { isObject } from './storage.ts'
import { isApiErrorCode, type ApiResult, type FailureInfo, type SendOptions, type Transport } from './types.ts'

export type ApiMode = 'mock' | 'http'

/** Apps Script 실행 주소. 비어 있으면 '' */
export function getApiUrl(): string {
  return (import.meta.env.VITE_API_URL ?? '').trim()
}

/** 목 API 사용 여부 판정은 여기 한 곳에서만 한다 */
export function getApiMode(url: string = getApiUrl()): ApiMode {
  return url ? 'http' : 'mock'
}

/**
 * 서버 미리 깨우기: 상태 확인(doGet)을 응답 없이 한 번 보낸다. 쉬던 Apps Script의 첫 실행 지연을
 * 사용자가 PIN을 입력하는 동안 미리 치르게 한다. 목 API면 아무것도 하지 않는다
 * no-cors: 응답을 읽지 않으므로 CORS 확인이 필요 없다
 */
export function warmUpServer(url: string = getApiUrl()): void {
  if (!url || typeof fetch === 'undefined') return
  fetch(url, { mode: 'no-cors', credentials: 'omit' }).catch(() => {})
}

/**
 * 서버 응답(JSON 객체) → 결과. 형식이 어긋나면 server_error
 * 성공 응답은 ok 필드를 뺀 나머지를 data로 둔다
 */
export function toResult(raw: unknown, ms: number): ApiResult<unknown> {
  if (!isObject(raw)) return { ok: false, error: 'server_error', ms }
  if (raw.ok === true) {
    const data: Record<string, unknown> = { ...raw }
    delete data.ok
    return { ok: true, data, ms }
  }
  const error = isApiErrorCode(raw.error) ? raw.error : 'server_error'
  const info: FailureInfo = {}
  if (typeof raw.remaining === 'number') info.remaining = raw.remaining
  if (typeof raw.retryAfterSec === 'number') info.retryAfterSec = raw.retryAfterSec
  return Object.keys(info).length ? { ok: false, error, ms, info } : { ok: false, error, ms }
}

export interface HttpTransportOptions {
  url: string
  /** 응답 대기 상한. 기본 DEFAULT_TIMEOUT_MS */
  timeoutMs?: number
  fetch?: typeof globalThis.fetch
  clock?: Clock
  /** 개발 기록. 동작 이름, 결과, 시간만 받는다 */
  log?: (line: string) => void
}

/**
 * 응답 대기 상한 20초. 서버 잠금 대기(Code.gs LOCK_WAIT_MS 13초) + 잠금 안 실행(약 1초) + 302 리다이렉트 왕복보다 길게
 * 이보다 짧으면 서버는 처리했는데 휴대폰은 timeout으로 보고 다시 보내는 일이 늘어난다
 */
export const DEFAULT_TIMEOUT_MS = 20_000

export function createHttpTransport(options: HttpTransportOptions): Transport {
  const { url, timeoutMs = DEFAULT_TIMEOUT_MS, clock = systemClock, log = devLog } = options
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args))

  const send = async (req: { action: string }, sendOptions: SendOptions = {}): Promise<ApiResult<unknown>> => {
    const started = clock.now()
    const elapsed = () => clock.now() - started
    const controller = typeof AbortController === 'undefined' ? undefined : new AbortController()
    let timedOut = false
    let timer: unknown
    // abort 신호가 무시되는 환경에서도 시간 초과를 보장한다
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = clock.setTimeout(() => {
        timedOut = true
        controller?.abort()
        resolve('timeout')
      }, timeoutMs)
    })

    const finish = (result: ApiResult<unknown>, note = ''): ApiResult<unknown> => {
      clock.clearTimeout(timer)
      log(`${req.action} ${result.ok ? 'ok' : result.error} ${result.ms}ms${sendOptions.keepalive ? ' keepalive' : ''}${note}`)
      return result
    }

    try {
      const request = doFetch(url, {
        method: 'POST',
        // CORS 단순 요청 형식. 다른 헤더를 더하면 preflight가 생겨 Apps Script가 응답하지 못한다
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(req),
        // Apps Script는 googleusercontent.com으로 302 리다이렉트한 뒤 JSON을 준다
        redirect: 'follow',
        // 구글 쿠키를 보낼 이유가 없다 (익명 웹 앱)
        credentials: 'omit',
        signal: controller?.signal,
        // 화면을 끌 때 보내는 요청은 페이지가 멈추거나 닫혀도 끝까지 간다 (응답은 못 받을 수 있음)
        ...(sendOptions.keepalive ? { keepalive: true } : {}),
      })
      // 시간 초과로 버린 요청이 나중에 실패해도 처리되지 않은 거부로 남지 않게
      request.catch(() => {})
      const res = await Promise.race([request, timeout])
      if (res === 'timeout') return finish({ ok: false, error: 'timeout', ms: elapsed() })
      if (!res.ok) return finish({ ok: false, error: 'server_error', ms: elapsed() }, ` http ${res.status}`)
      let body: unknown
      try {
        body = JSON.parse(await res.text())
      } catch {
        if (timedOut) return finish({ ok: false, error: 'timeout', ms: elapsed() })
        // 배포 권한 설정이 잘못되면 로그인 HTML이 온다
        return finish({ ok: false, error: 'server_error', ms: elapsed() }, ' (JSON 아님)')
      }
      return finish(toResult(body, elapsed()))
    } catch {
      return finish({ ok: false, error: timedOut ? 'timeout' : 'network', ms: elapsed() })
    }
  }

  return send as Transport
}
