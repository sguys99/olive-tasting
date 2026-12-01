import { describe, expect, it } from 'vitest'
import { eventPath, productPath } from './paths.ts'

describe('eventPath, productPath', () => {
  it('회차 코드 아래 화면 경로를 만든다', () => {
    expect(eventPath('20261208-picb')).toBe('/e/20261208-picb')
    expect(eventPath('20261208-picb', 'tasting')).toBe('/e/20261208-picb/tasting')
    expect(eventPath('20261208-picb', 'results')).toBe('/e/20261208-picb/results')
    expect(productPath('20261208-picb', 'trofico-4drops')).toBe('/e/20261208-picb/tasting/trofico-4drops')
  })
})
