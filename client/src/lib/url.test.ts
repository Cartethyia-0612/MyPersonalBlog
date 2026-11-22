import { describe, expect, it } from 'vitest'

import { parseHttpOrigin } from './url'

describe('parseHttpOrigin', () => {
  it('normalizes a valid origin and rejects non-origin URLs', () => {
    expect(parseHttpOrigin('https://blog.example.com/')).toBe('https://blog.example.com')
    expect(parseHttpOrigin('http://localhost:5173')).toBe('http://localhost:5173')
    expect(parseHttpOrigin('')).toBeNull()
    expect(parseHttpOrigin('https://blog.example.com/path')).toBeNull()
    expect(parseHttpOrigin('https://blog.example.com/?q=1')).toBeNull()
    expect(parseHttpOrigin('https://user:pass@blog.example.com')).toBeNull()
    expect(parseHttpOrigin('javascript:alert(1)')).toBeNull()
  })
})
