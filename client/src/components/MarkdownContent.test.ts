import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import MarkdownContent from './MarkdownContent.vue'

describe('MarkdownContent', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('wraps standalone images in a figure with a caption and opens a lightbox', async () => {
    const wrapper = mount(MarkdownContent, {
      props: { source: '![架构示意图](/uploads/architecture.png)' },
      attachTo: document.body,
    })

    const figure = wrapper.find('figure.markdown-figure')
    expect(figure.exists()).toBe(true)
    expect(figure.find('figcaption').text()).toBe('架构示意图')
    expect(wrapper.find('img.markdown-image').attributes('tabindex')).toBe('0')

    await wrapper.find('img.markdown-image').trigger('click')
    await nextTick()
    expect(document.querySelector('.image-lightbox')).not.toBeNull()
    expect(document.querySelector('.image-lightbox__caption')?.textContent).toContain('架构示意图')

    const close = document.querySelector<HTMLButtonElement>('.image-lightbox__close')
    close?.click()
    await nextTick()
    expect(document.querySelector('.image-lightbox')).toBeNull()

    wrapper.unmount()
  })
})
