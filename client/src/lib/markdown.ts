import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/common'
import MarkdownIt from 'markdown-it'
import type { Token } from 'markdown-it'

import { slugifyHeading } from '@/lib/toc'

interface MarkdownEnv {
  headingIds?: Map<string, number>
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inlineText(token: Token | undefined): string {
  if (!token) return ''
  if (token.type === 'inline' && token.children) {
    return token.children
      .filter((child) => child.type === 'text' || child.type === 'code_inline')
      .map((child) => child.content)
      .join('')
  }
  return token.content
}

const markdown: MarkdownIt = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
  typographer: true,
  highlight(code, language) {
    const rawLanguage = (language ?? '').trim().toLowerCase()
    const safeLanguage = rawLanguage.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
    const languageAttribute = rawLanguage ? ` data-language="${escapeHtml(rawLanguage)}"` : ''
    const classAttribute = safeLanguage ? ` class="language-${safeLanguage}"` : ''

    if (rawLanguage && hljs.getLanguage(rawLanguage)) {
      try {
        return `<pre class="hljs"${languageAttribute}><code${classAttribute}>${hljs.highlight(code, { language: rawLanguage }).value}</code></pre>`
      } catch {
        // fall through to escaped output
      }
    }
    return `<pre class="hljs"${languageAttribute}><code${classAttribute}>${escapeHtml(code)}</code></pre>`
  },
})

markdown.renderer.rules.heading_open = (tokens, index, options, env, self) => {
  const token = tokens[index]
  const level = Number(token.tag.slice(1))
  if (level === 2 || level === 3) {
    const text = inlineText(tokens[index + 1])
    if (text.trim()) {
      const state = env as MarkdownEnv
      const used = state.headingIds ?? new Map<string, number>()
      state.headingIds = used
      const base = slugifyHeading(text, used.size)
      let id = base
      let suffix = 2
      while (used.has(id)) {
        id = `${base}-${suffix}`
        suffix += 1
      }
      used.set(id, 1)
      token.attrSet('id', id)
    }
  }
  return self.renderToken(tokens, index, options)
}

const existingLinkOpen = markdown.renderer.rules.link_open

markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  const token = tokens[index]
  const href = token.attrGet('href') ?? ''
  if (/^https?:\/\//i.test(href)) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  }
  if (existingLinkOpen) return existingLinkOpen(tokens, index, options, env, self)
  return self.renderToken(tokens, index, options)
}

export function renderMarkdown(source: string): string {
  const raw = markdown.render(source, {})
  return DOMPurify.sanitize(raw, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel'],
  })
}

export function stripMarkdown(source: string): string {
  return source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
