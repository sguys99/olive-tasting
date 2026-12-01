import { describe, expect, it } from 'vitest'
import { createClientToken, createUuid } from './uuid.ts'

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('입장 토큰', () => {
  it('randomUUID가 있으면 그 값(소문자)', () => {
    expect(createClientToken({ randomUUID: () => 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE' })).toBe('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee')
  })

  it('randomUUID가 없으면(http 개발 주소) getRandomValues로 v4 형식', () => {
    const token = createClientToken({ getRandomValues: (a) => a.fill(0xff) })
    expect(token).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
    expect(token).toMatch(V4)
  })

  it('crypto가 없거나 예외를 던져도 v4 형식', () => {
    expect(createClientToken(undefined)).toMatch(V4)
    expect(
      createClientToken({
        randomUUID: () => {
          throw new Error('SecurityError')
        },
      }),
    ).toMatch(V4)
    expect(createUuid(() => 0.5)).toMatch(V4)
  })

  it('기본값(브라우저, Node의 crypto)은 매번 다른 v4', () => {
    const a = createClientToken()
    expect(a).toMatch(V4)
    expect(createClientToken()).not.toBe(a)
  })
})
