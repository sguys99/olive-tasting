import { describe, expect, it } from 'vitest'
import { createRatingBatcher, ratingBatchKey } from './batch.ts'
import type { ApiFailure, ApiRequest, ApiResult, SaveRatingRequest, SendOptions, Transport } from './types.ts'

const TOKEN = '00000000-0000-4000-8000-000000000001'
const EVENT = '20261208-picb'
const IDS = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

function rating(productId: string, value: 1 | 2 | 3 = 3): SaveRatingRequest {
  return { action: 'saveRating', token: TOKEN, eventId: EVENT, productId, rating: value, tags: [], memo: '' }
}

const OK: ApiResult<unknown> = { ok: true, data: { updatedAt: '2026-12-08T10:30:00.000Z' }, ms: 1 }
const failWith = (error: ApiFailure): ApiResult<unknown> => ({ ok: false, error, ms: 1 })

/** 요청을 기록하고 정해진 응답을 돌려주는 가짜 전송 */
function scripted(script: (req: ApiRequest) => ApiResult<unknown>) {
  const calls: { req: ApiRequest; options: SendOptions | undefined }[] = []
  const transport = ((req: ApiRequest, options?: SendOptions) => {
    calls.push({ req, options })
    return Promise.resolve(script(req))
  }) as Transport
  return { calls, transport }
}

describe('기록 묶어 보내기', () => {
  it('묶음 키: 같은 참석자, 같은 회차의 saveRating만', () => {
    expect(ratingBatchKey(rating('trofico-4drops'))).toBe(ratingBatchKey(rating('castelli-dark')))
    expect(ratingBatchKey({ ...rating('trofico-4drops'), token: '00000000-0000-4000-8000-000000000002' })).not.toBe(
      ratingBatchKey(rating('trofico-4drops')),
    )
    expect(ratingBatchKey({ action: 'updateProfile', token: TOKEN, eventId: EVENT, consentSms: true })).toBeNull()
  })

  it('6건을 saveRatings 요청 하나로 보내고 모든 항목에 같은 결과', async () => {
    const { calls, transport } = scripted(() => OK)
    const batcher = createRatingBatcher(transport)
    const reqs = IDS.map((id) => rating(id))
    const results = await batcher.send(reqs)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.req).toEqual({
      action: 'saveRatings',
      token: TOKEN,
      eventId: EVENT,
      items: IDS.map((productId) => ({ productId, rating: 3, tags: [], memo: '' })),
    })
    expect(results).toEqual(IDS.map(() => OK))
    expect(batcher.supported()).toBe(true)
    expect(batcher.max).toBe(6)
  })

  it('구버전 서버(saveRatings를 모름): 한 건씩 다시 보내고, 그 뒤로는 묶지 않는다', async () => {
    const { calls, transport } = scripted((req) => (req.action === 'saveRatings' ? failWith('invalid_input') : OK))
    const batcher = createRatingBatcher(transport)
    const results = await batcher.send([rating(IDS[0] ?? ''), rating(IDS[1] ?? '')])
    expect(calls.map((c) => c.req.action)).toEqual(['saveRatings', 'saveRating', 'saveRating'])
    expect(results).toEqual([OK, OK])
    expect(batcher.supported()).toBe(false)
    expect(batcher.key(rating(IDS[0] ?? ''))).toBeNull()
  })

  it('항목 하나가 잘못되면 한 건씩 보내 그 항목만 거부되고, 묶어 보내기는 계속', async () => {
    const { calls, transport } = scripted((req) =>
      req.action === 'saveRatings' || (req.action === 'saveRating' && req.productId === 'bad') ? failWith('invalid_input') : OK,
    )
    const batcher = createRatingBatcher(transport)
    const results = await batcher.send([rating(IDS[0] ?? ''), rating('bad'), rating(IDS[2] ?? '')])
    expect(calls).toHaveLength(4)
    expect(results.map((r) => r.ok)).toEqual([true, false, true])
    expect(batcher.supported()).toBeUndefined()
    expect(batcher.key(rating(IDS[0] ?? ''))).not.toBeNull()
  })

  it('묶음이 한 번 성공한 서버에서는 invalid_input이어도 묶어 보내기를 끄지 않는다', async () => {
    let batchOk = true
    const { transport } = scripted((req) => (req.action === 'saveRatings' ? (batchOk ? OK : failWith('invalid_input')) : OK))
    const batcher = createRatingBatcher(transport)
    await batcher.send([rating(IDS[0] ?? ''), rating(IDS[1] ?? '')])
    batchOk = false
    await batcher.send([rating(IDS[0] ?? ''), rating(IDS[1] ?? '')])
    expect(batcher.supported()).toBe(true)
  })

  it('재시도 가능 실패와 invalid_token은 한 건씩 보내지 않고 모든 항목에 같은 실패', async () => {
    for (const error of ['busy', 'timeout', 'network', 'invalid_token', 'write_locked'] as const) {
      const { calls, transport } = scripted(() => failWith(error))
      const batcher = createRatingBatcher(transport)
      const results = await batcher.send([rating(IDS[0] ?? ''), rating(IDS[1] ?? '')])
      expect(calls).toHaveLength(1)
      expect(results).toEqual([failWith(error), failWith(error)])
      expect(batcher.supported()).toBeUndefined()
    }
  })

  it('keepalive 옵션을 전송에 넘긴다 (한 건씩 다시 보낼 때도)', async () => {
    const { calls, transport } = scripted((req) => (req.action === 'saveRatings' ? failWith('invalid_input') : OK))
    const batcher = createRatingBatcher(transport)
    await batcher.send([rating(IDS[0] ?? ''), rating(IDS[1] ?? '')], { keepalive: true })
    expect(calls.map((c) => c.options)).toEqual([{ keepalive: true }, { keepalive: true }, { keepalive: true }])
  })
})
