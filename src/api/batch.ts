// 기록 묶어 보내기: 같은 참석자, 같은 회차의 saveRating 여러 건을 saveRatings 요청 하나로 보낸다 (decisions.md 2026-12-02 저장 개선 A)
// 서버 쓰기는 잠금으로 직렬화되어 건당 약 2.5초. 6건을 따로 보내면 15초 이상 걸려 그 사이 화면 전환에 끊긴다
//
// 하위 호환: 구버전 서버(Code.gs 2026-12-02.1 이하)는 saveRatings를 몰라 invalid_input으로 답한다
// - 묶음이 invalid_input이면 한 건씩 saveRating으로 다시 보낸다 (항목 중 잘못된 값이 있을 때도 같은 방법으로 가려낸다)
// - 그렇게 보낸 것이 모두 통과하면 서버가 묶음을 모른다고 보고, 이 페이지가 열려 있는 동안 묶지 않는다 (새로고침하면 다시 시도)
// - 묶음이 한 번이라도 성공하면 그 뒤 invalid_input은 항목 문제로 본다 (한 건씩 가려내기는 그대로)

import type { QueueBatch } from './queue.ts'
import { SAVE_RATINGS_MAX, type ApiResult, type QueuedRequest, type SaveRatingRequest, type SendOptions, type Transport } from './types.ts'

/** saveRating 묶음 키. 다른 요청은 묶지 않는다 */
export function ratingBatchKey(req: QueuedRequest): string | null {
  return req.action === 'saveRating' ? `saveRatings|${req.eventId}|${req.token}` : null
}

export interface RatingBatcher extends QueueBatch {
  /** 서버가 saveRatings를 아는지. undefined: 아직 모름 */
  supported(): boolean | undefined
}

export function createRatingBatcher(transport: Transport): RatingBatcher {
  let supported: boolean | undefined

  async function sendOneByOne(reqs: SaveRatingRequest[], options: SendOptions | undefined): Promise<ApiResult<unknown>[]> {
    // 서버가 직렬화하므로 차례로 보낸다 (동시에 보내도 빨라지지 않고 잠금 대기만 늘어난다)
    const results: ApiResult<unknown>[] = []
    for (const req of reqs) results.push(await transport(req, options))
    return results
  }

  return {
    key: (req) => (supported === false ? null : ratingBatchKey(req)),
    max: SAVE_RATINGS_MAX,
    supported: () => supported,
    async send(reqs, options) {
      const items = reqs.filter((r): r is SaveRatingRequest => r.action === 'saveRating')
      const [first] = items
      // 묶음 키가 같으므로 모두 saveRating이다. 아니면 묶지 않고 보낸다
      if (!first || items.length !== reqs.length) return Promise.all(reqs.map((r) => transport(r, options)))
      const result = await transport(
        {
          action: 'saveRatings',
          token: first.token,
          eventId: first.eventId,
          items: items.map(({ productId, rating, tags, memo }) => ({ productId, rating, tags, memo })),
        },
        options,
      )
      if (result.ok) {
        supported = true
        return items.map(() => result)
      }
      if (result.error !== 'invalid_input') return items.map(() => result)
      const each = await sendOneByOne(items, options)
      if (supported === undefined && each.every((r) => r.ok)) supported = false
      return each
    },
  }
}
