import { describe, expect, it } from 'vitest'
import { createFakeClock } from './test-helpers.ts'
import { createHttpTransport, DEFAULT_TIMEOUT_MS, getApiMode, toResult } from './transport.ts'

const URL = 'https://script.google.com/macros/s/TEST/exec'
const req = { action: 'results', token: '00000000-0000-4000-8000-000000000001', eventId: '20261208-picb' } as const

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}

describe('전송 계층', () => {
  it('VITE_API_URL 유무로 목/실제 판정', () => {
    expect(getApiMode('')).toBe('mock')
    expect(getApiMode(URL)).toBe('http')
  })

  it('toResult: ok 필드로 성공, 실패 판정. 모르는 오류 코드는 server_error', () => {
    expect(toResult({ ok: true, updatedAt: 'x' }, 5)).toEqual({ ok: true, data: { updatedAt: 'x' }, ms: 5 })
    expect(toResult({ ok: false, error: 'busy' }, 5)).toEqual({ ok: false, error: 'busy', ms: 5 })
    expect(toResult({ ok: false, error: 'weird' }, 5)).toEqual({ ok: false, error: 'server_error', ms: 5 })
    expect(toResult('html', 5)).toEqual({ ok: false, error: 'server_error', ms: 5 })
  })

  it('단순 요청 형식: POST, text/plain, 리다이렉트 따라감, 쿠키 없음, 다른 헤더 없음', async () => {
    let captured: RequestInit | undefined
    const api = createHttpTransport({
      url: URL,
      log: () => {},
      fetch: async (_url, init) => {
        captured = init
        return jsonResponse({ ok: true, participants: 1 })
      },
    })
    const result = await api(req)
    expect(result).toMatchObject({ ok: true, data: { participants: 1 } })
    expect(captured).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      credentials: 'omit',
    })
    expect(Object.keys(captured?.headers ?? {})).toEqual(['Content-Type'])
    expect(JSON.parse(String(captured?.body))).toEqual(req)
  })

  it('keepalive: 화면을 끌 때만 fetch에 keepalive를 넘긴다', async () => {
    const inits: (RequestInit | undefined)[] = []
    const api = createHttpTransport({
      url: URL,
      log: () => {},
      fetch: async (_url, init) => {
        inits.push(init)
        return jsonResponse({ ok: true })
      },
    })
    await api(req)
    await api(req, { keepalive: true })
    expect(inits[0]).not.toHaveProperty('keepalive')
    expect(inits[1]).toMatchObject({ keepalive: true, method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' } })
  })

  it('연결 실패는 network, HTTP 오류와 JSON 아닌 응답은 server_error', async () => {
    const offline = createHttpTransport({ url: URL, log: () => {}, fetch: () => Promise.reject(new TypeError('Failed to fetch')) })
    expect(await offline(req)).toMatchObject({ ok: false, error: 'network' })
    const http500 = createHttpTransport({ url: URL, log: () => {}, fetch: async () => jsonResponse('oops', 500) })
    expect(await http500(req)).toMatchObject({ ok: false, error: 'server_error' })
    const html = createHttpTransport({ url: URL, log: () => {}, fetch: async () => jsonResponse('<html>로그인</html>') })
    expect(await html(req)).toMatchObject({ ok: false, error: 'server_error' })
    const coded = createHttpTransport({ url: URL, log: () => {}, fetch: async () => jsonResponse({ ok: false, error: 'invalid_token' }) })
    expect(await coded(req)).toMatchObject({ ok: false, error: 'invalid_token' })
  })

  it('응답이 늦으면 timeout, 요청은 abort', async () => {
    const clock = createFakeClock()
    let signal: AbortSignal | undefined
    const api = createHttpTransport({
      url: URL,
      clock,
      log: () => {},
      fetch: (_url, init) => {
        signal = init?.signal ?? undefined
        return new Promise<Response>(() => {})
      },
    })
    let result: unknown
    void api(req).then((r) => (result = r))
    await clock.advance(DEFAULT_TIMEOUT_MS - 1)
    expect(result).toBeUndefined()
    await clock.advance(1)
    expect(result).toMatchObject({ ok: false, error: 'timeout', ms: 20_000 })
    expect(signal?.aborted).toBe(true)
  })

  it('개발 기록에는 동작, 결과, 시간만 남고 요청 본문은 남지 않는다', async () => {
    const lines: string[] = []
    const api = createHttpTransport({ url: URL, log: (l) => lines.push(l), fetch: async () => jsonResponse({ ok: true }) })
    await api({ action: 'join', eventId: '20261208-picb', name: '홍길동', phone: '01000000000', consentPrivacy: true, consentSms: false })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^join ok \d+ms$/)
  })
})
