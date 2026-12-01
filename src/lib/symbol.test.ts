import { describe, expect, it } from 'vitest'
import { isCircledSymbol } from './symbol.ts'

describe('isCircledSymbol', () => {
  it('원문자만 true', () => {
    expect(['①', '②', '③', '⑨'].map(isCircledSymbol)).toEqual([true, true, true, true])
    expect(['A', 'B', 'C', '1', '', '①②'].map(isCircledSymbol)).toEqual([false, false, false, false, false, false])
  })
})
