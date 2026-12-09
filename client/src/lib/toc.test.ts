import { describe, expect, it } from 'vitest'

import { renderMarkdown } from './markdown'
import { collectHeadings, slugifyHeading } from './toc'

describe('table of contents', () => {
  it('collects rendered h2/h3 headings in document order', () => {
    const root = document.createElement('div')
    root.innerHTML = renderMarkdown('## 第一节\n\n正文\n\n### 小节\n\n## 第二节')

    expect(collectHeadings(root)).toEqual([
      { id: '第一节', text: '第一节', level: 2 },
      { id: '小节', text: '小节', level: 3 },
      { id: '第二节', text: '第二节', level: 2 },
    ])
  })

  it('deduplicates repeated heading ids and ignores h1', () => {
    const root = document.createElement('div')
    root.innerHTML = renderMarkdown('# 页面标题\n\n## 重复\n\n## 重复')

    expect(collectHeadings(root)).toEqual([
      { id: '重复', text: '重复', level: 2 },
      { id: '重复-2', text: '重复', level: 2 },
    ])
  })

  it('keeps CJK text in slugs and falls back for empty heading text', () => {
    expect(slugifyHeading('Vue 组合式 API')).toBe('vue-组合式-api')
    expect(slugifyHeading('!!!', 2)).toBe('section-3')
  })
})
