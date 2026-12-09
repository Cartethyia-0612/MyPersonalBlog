import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import MarkdownEditor from './MarkdownEditor.vue'

describe('MarkdownEditor', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('switches to split mode on a wide viewport and shows live counts', async () => {
    const wrapper = mount(MarkdownEditor, {
      props: { modelValue: '## 标题\n\n正文文字' },
    })

    expect(wrapper.text()).toContain('字 ·')
    const split = wrapper
      .findAll('.md-editor__tab')
      .find((button) => button.text().trim() === '分栏')
    expect(split).toBeDefined()
    await split?.trigger('click')
    await nextTick()

    expect(wrapper.find('.md-editor__panes').classes()).toContain('is-split')
    expect(wrapper.find('.md-editor__preview .markdown-body').exists()).toBe(true)
    wrapper.unmount()
  })
})
