import { afterEach, describe, expect, it } from 'vitest'

import { lockBodyScroll, unlockBodyScroll } from './dialog'

describe('body scroll lock', () => {
  afterEach(() => {
    document.body.style.overflow = ''
  })

  it('keeps the page locked until the last owner releases it', () => {
    document.body.style.overflow = 'auto'

    lockBodyScroll()
    lockBodyScroll()
    expect(document.body.style.overflow).toBe('hidden')

    unlockBodyScroll()
    expect(document.body.style.overflow).toBe('hidden')

    unlockBodyScroll()
    expect(document.body.style.overflow).toBe('auto')
  })

  it('ignores an unlock without a matching lock', () => {
    document.body.style.overflow = 'scroll'
    unlockBodyScroll()
    expect(document.body.style.overflow).toBe('scroll')
  })
})
