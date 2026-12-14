import { describe, it, expect } from 'vitest'
import { heartCountShort } from '@/lib/map/heartLabel'

describe('heartCountShort', () => {
  it('returns empty below 1', () => {
    expect(heartCountShort(0)).toBe('')
    expect(heartCountShort(NaN)).toBe('')
    expect(heartCountShort(-5)).toBe('')
  })

  it('shows exact integers up to 999', () => {
    expect(heartCountShort(1)).toBe('1')
    expect(heartCountShort(142)).toBe('142')
    expect(heartCountShort(999)).toBe('999')
    expect(heartCountShort(7.8)).toBe('7') // floors
  })

  it('abbreviates thousands with a locale decimal', () => {
    expect(heartCountShort(1200, 'en')).toBe('1.2k')
    expect(heartCountShort(1200, 'de')).toBe('1,2k')
    expect(heartCountShort(1000, 'de')).toBe('1k') // trims .0
    expect(heartCountShort(15400, 'en')).toBe('15k') // no decimal ≥ 10k
  })
})
