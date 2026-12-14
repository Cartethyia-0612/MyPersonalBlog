<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import BrandMark from '@/components/BrandMark.vue'
import MarkdownContent from '@/components/MarkdownContent.vue'
import { publicApi } from '@/lib/api'
import { useDialogA11y } from '@/lib/dialog'
import { formatDate, readingTime } from '@/lib/format'
import { useSeo } from '@/lib/seo'
import type { TocHeading } from '@/lib/toc'
import type { ArticleDetail, ArticleSummary } from '@/types/content'

const route = useRoute()
const article = ref<ArticleDetail | null>(null)
const previous = ref<ArticleSummary | null>(null)
const next = ref<ArticleSummary | null>(null)
const headings = ref<TocHeading[]>([])
const activeHeading = ref('')
const tocOpen = ref(false)
const tocPanel = ref<HTMLElement | null>(null)
const tocCloseButton = ref<HTMLButtonElement | null>(null)
const loading = ref(true)
const error = ref('')
const notFound = ref(false)
let requestId = 0
let scrollFrame = 0

const slug = computed(() => (typeof route.params.slug === 'string' ? route.params.slug : ''))

const reading = computed(() => (article.value ? readingTime(article.value.contentMd) : ''))
const showToc = computed(
  () => !loading.value && !error.value && !notFound.value && headings.value.length >= 2,
)

useDialogA11y({
  active: () => tocOpen.value,
  panel: tocPanel,
  initialFocus: tocCloseButton,
  onEscape: () => {
    tocOpen.value = false
  },
})

function updateActiveHeading(): void {
  if (headings.value.length === 0) {
    activeHeading.value = ''
    return
  }
  const header = document.querySelector<HTMLElement>('.site-header')
  const offset = (header?.getBoundingClientRect().height ?? 76) + 24
  let current = headings.value[0].id
  for (const heading of headings.value) {
    const element = document.getElementById(heading.id)
    if (!element) continue
    if (element.getBoundingClientRect().top <= offset) current = heading.id
    else break
  }
  activeHeading.value = current
}

function scheduleActiveHeading(): void {
  if (scrollFrame) return
  scrollFrame = window.requestAnimationFrame(() => {
    scrollFrame = 0
    updateActiveHeading()
  })
}

function scrollToHeading(id: string): void {
  tocOpen.value = false
  const element = document.getElementById(id)
  if (!element) return
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${window.location.search}#${encodeURIComponent(id)}`,
  )
}

async function loadArticle(): Promise<void> {
  const current = ++requestId
  loading.value = true
  error.value = ''
  notFound.value = false
  article.value = null
  previous.value = null
  next.value = null
  headings.value = []
  activeHeading.value = ''
  tocOpen.value = false
  try {
    if (!slug.value) throw new Error('文章地址不完整')
    const result = await publicApi.getArticle(slug.value)
    if (current !== requestId) return
    article.value = result.article
    previous.value = result.previous
    next.value = result.next
  } catch (err) {
    if (current !== requestId) return
    const status = (err as { status?: number }).status
    if (status === 404) {
      notFound.value = true
      error.value = '这篇文章不存在，或者还没有公开。'
    } else {
      error.value = err instanceof Error ? err.message : '文章加载失败'
    }
  } finally {
    if (current === requestId) loading.value = false
  }
}

watch(slug, () => void loadArticle(), { immediate: true })

watch(headings, () => {
  void nextTick(() => {
    updateActiveHeading()
    if (route.hash) {
      try {
        const target = decodeURIComponent(route.hash.slice(1))
        const heading = headings.value.find((item) => item.id === target)
        if (heading) scrollToHeading(heading.id)
      } catch {
        // Ignore a malformed fragment rather than breaking article rendering.
      }
    }
  })
})

onMounted(() => {
  window.addEventListener('scroll', scheduleActiveHeading, { passive: true })
  window.addEventListener('resize', scheduleActiveHeading, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', scheduleActiveHeading)
  window.removeEventListener('resize', scheduleActiveHeading)
  if (scrollFrame) window.cancelAnimationFrame(scrollFrame)
})

useSeo(() => ({
  title: article.value?.title || (notFound.value ? '文章不存在' : '正在读取'),
  description: article.value?.summary || '饿师傅的技术札记',
  image: article.value?.coverUrl,
  type: 'article',
  noindex: notFound.value,
  publishedTime: article.value?.publishedAt,
  modifiedTime: article.value?.updatedAt,
  tags: article.value?.tags,
}))
</script>

<template>
  <div class="article-page page">
    <div class="container article-page__container">
      <div class="article-layout">
        <div class="article-main">
          <RouterLink class="back-link mono" to="/articles">
            <span aria-hidden="true">←</span>
            BACK_TO_LOGS
          </RouterLink>

          <div v-if="loading" class="article-skeleton" aria-label="文章加载中">
            <span class="skeleton-line skeleton skeleton-line--short" />
            <h1 class="skeleton-title skeleton" />
            <span class="skeleton-line skeleton" />
            <span class="skeleton-line skeleton skeleton-line--medium" />
            <div class="skeleton-body skeleton" />
          </div>

          <div v-else-if="error || !article" class="article-error card">
            <BrandMark :size="48" />
            <p class="mono">LOG_NOT_FOUND</p>
            <h1>{{ notFound ? '这页札记没有被找到。' : '读取札记失败。' }}</h1>
            <p>{{ error }}</p>
            <div class="article-error__actions">
              <button v-if="!notFound" type="button" class="btn btn--primary" @click="loadArticle">
                重新读取
              </button>
              <RouterLink class="btn" to="/articles">回到归档</RouterLink>
            </div>
          </div>

          <template v-else>
            <header class="article-header">
              <p class="eyebrow">LOG_ENTRY / {{ article.slug }}</p>
              <h1>{{ article.title }}</h1>
              <p v-if="article.summary" class="article-header__summary">{{ article.summary }}</p>

              <div class="article-header__meta mono">
                <span>
                  <span class="article-header__meta-label">PUBLISHED</span>
                  <time :datetime="article.publishedAt ?? undefined">
                    {{ formatDate(article.publishedAt) }}
                  </time>
                </span>
                <span>
                  <span class="article-header__meta-label">READ_TIME</span>
                  {{ reading }}
                </span>
                <span v-if="article.updatedAt !== article.createdAt">
                  <span class="article-header__meta-label">UPDATED</span>
                  <time :datetime="article.updatedAt">{{ formatDate(article.updatedAt) }}</time>
                </span>
              </div>

              <div v-if="article.tags.length" class="article-header__tags">
                <RouterLink
                  v-for="tag in article.tags"
                  :key="tag"
                  class="tag"
                  :to="{ name: 'articles', query: { tag } }"
                >
                  #{{ tag }}
                </RouterLink>
              </div>
            </header>

            <figure v-if="article.coverUrl" class="article-cover">
              <img :src="article.coverUrl" :alt="article.title" />
            </figure>

            <article class="article-markdown">
              <MarkdownContent :source="article.contentMd" @toc="headings = $event" />
            </article>

            <div class="article-end">
              <span class="article-end__line" />
              <span class="mono">END_OF_LOG</span>
              <span class="article-end__line" />
            </div>

            <nav v-if="previous || next" class="article-nav" aria-label="上下篇">
              <RouterLink
                v-if="previous"
                class="article-nav__card"
                :to="`/articles/${previous.slug}`"
              >
                <span class="article-nav__label mono">PREV_LOG</span>
                <strong>{{ previous.title }}</strong>
                <span class="article-nav__arrow" aria-hidden="true">←</span>
              </RouterLink>
              <RouterLink
                v-if="next"
                class="article-nav__card article-nav__card--next"
                :to="`/articles/${next.slug}`"
              >
                <span class="article-nav__label mono">NEXT_LOG</span>
                <strong>{{ next.title }}</strong>
                <span class="article-nav__arrow" aria-hidden="true">→</span>
              </RouterLink>
            </nav>

            <div class="article-footer">
              <div class="article-footer__tags">
                <RouterLink
                  v-for="tag in article.tags"
                  :key="tag"
                  class="tag"
                  :to="{ name: 'articles', query: { tag } }"
                >
                  #{{ tag }}
                </RouterLink>
              </div>
              <RouterLink class="btn btn--sm" to="/articles">
                返回全部札记
                <span aria-hidden="true">→</span>
              </RouterLink>
            </div>
          </template>
        </div>

        <aside v-if="showToc" class="article-toc" aria-label="文章目录">
          <p class="article-toc__title mono">ON_THIS_PAGE</p>
          <nav class="article-toc__nav">
            <a
              v-for="heading in headings"
              :key="heading.id"
              class="article-toc__link"
              :class="{
                'is-active': activeHeading === heading.id,
                'is-sub': heading.level === 3,
              }"
              :href="`#${heading.id}`"
              :aria-current="activeHeading === heading.id ? 'location' : undefined"
              @click.prevent="scrollToHeading(heading.id)"
            >
              {{ heading.text }}
            </a>
          </nav>
        </aside>
      </div>
    </div>

    <button
      v-if="showToc"
      type="button"
      class="article-toc-fab"
      :aria-expanded="tocOpen"
      aria-controls="article-toc-drawer"
      aria-label="打开文章目录"
      @click="tocOpen = !tocOpen"
    >
      <span class="mono">TOC</span>
      <span>目录</span>
    </button>

    <Teleport to="body">
      <Transition name="toc-drawer">
        <div v-if="tocOpen" class="toc-drawer" @click.self="tocOpen = false">
          <section
            id="article-toc-drawer"
            ref="tocPanel"
            class="toc-drawer__panel"
            role="dialog"
            tabindex="-1"
            aria-modal="true"
            aria-labelledby="toc-drawer-title"
          >
            <header class="toc-drawer__head">
              <div>
                <p class="mono">ON_THIS_PAGE</p>
                <h2 id="toc-drawer-title">文章目录</h2>
              </div>
              <button
                ref="tocCloseButton"
                type="button"
                class="icon-btn"
                aria-label="关闭文章目录"
                @click="tocOpen = false"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </header>
            <nav class="toc-drawer__nav">
              <a
                v-for="heading in headings"
                :key="heading.id"
                class="toc-drawer__link"
                :class="{
                  'is-active': activeHeading === heading.id,
                  'is-sub': heading.level === 3,
                }"
                :href="`#${heading.id}`"
                :aria-current="activeHeading === heading.id ? 'location' : undefined"
                @click.prevent="scrollToHeading(heading.id)"
              >
                {{ heading.text }}
              </a>
            </nav>
          </section>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.article-page {
  --container: 1180px;
  padding-top: 44px;
}

.article-page__container {
  max-width: 1180px;
}

.article-layout {
  display: grid;
  grid-template-columns: minmax(0, 840px) 220px;
  align-items: start;
  justify-content: center;
  gap: 48px;
}

.article-main {
  min-width: 0;
  max-width: 840px;
}

.article-toc {
  position: sticky;
  top: calc(var(--header-height) + 28px);
  max-height: calc(100vh - var(--header-height) - 56px);
  overflow-y: auto;
  padding-top: 4px;
}

.article-toc__title {
  margin-bottom: 13px;
  color: var(--brand-ink);
  font-size: var(--text-caption);
  letter-spacing: 0.12em;
}

.article-toc__nav {
  display: grid;
  gap: 2px;
  border-left: 1px solid var(--border);
}

.article-toc__link {
  display: block;
  margin-left: -1px;
  padding: 6px 0 6px 13px;
  border-left: 2px solid transparent;
  color: var(--muted);
  font-size: var(--text-meta);
  line-height: 1.55;
  transition:
    color var(--duration-fast) ease,
    border-color var(--duration-fast) ease;
}

.article-toc__link:hover {
  color: var(--text);
}

.article-toc__link.is-sub {
  padding-left: 25px;
  font-size: var(--text-caption);
}

.article-toc__link.is-active {
  border-color: var(--brand-strong);
  color: var(--brand-ink);
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 30px;
  color: var(--muted);
  font-size: var(--text-caption);
  letter-spacing: 0.07em;
}

.back-link span {
  color: var(--brand-ink);
  font-size: 1rem;
}

.article-header h1 {
  max-width: 760px;
  margin-top: 14px;
  font-size: clamp(2rem, 5vw, 3.35rem);
  line-height: 1.16;
  letter-spacing: -0.04em;
}

.article-header__summary {
  max-width: 690px;
  margin-top: 17px;
  color: var(--text-soft);
  font-size: 1rem;
  line-height: 1.85;
}

.article-header__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 16px 28px;
  margin-top: 25px;
  color: var(--muted);
  font-size: var(--text-caption);
}

.article-header__meta > span {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.article-header__meta-label {
  color: var(--meta-label);
  font-size: var(--text-caption);
  letter-spacing: 0.1em;
}

.article-header__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 18px;
}

.article-cover {
  margin: 35px 0 10px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
}

.article-cover img {
  width: 100%;
  max-height: 430px;
  object-fit: cover;
}

.article-markdown {
  margin-top: 38px;
}

.article-end {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 54px 0 28px;
  color: var(--muted);
  font-size: var(--text-caption);
  letter-spacing: 0.14em;
}

.article-end__line {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--border-strong));
}

.article-end__line:last-child {
  background: linear-gradient(90deg, var(--border-strong), transparent);
}

.article-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding-top: 6px;
}

.article-footer__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.article-nav {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
  margin-bottom: 22px;
}

.article-nav__card {
  position: relative;
  display: grid;
  gap: 7px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  transition:
    border-color var(--duration-fast) ease,
    transform var(--duration-fast) var(--ease-out);
}

.article-nav__card:hover {
  border-color: rgba(var(--brand-rgb), 0.44);
  color: var(--text);
  transform: translateY(-2px);
}

.article-nav__card--next {
  text-align: right;
}

.article-nav__label {
  color: var(--brand-ink);
  font-size: var(--text-caption);
  letter-spacing: 0.1em;
}

.article-nav__card strong {
  overflow: hidden;
  font-size: 0.92rem;
  font-weight: 600;
  line-height: 1.55;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.article-nav__arrow {
  color: var(--muted);
  font-size: 1rem;
}

.article-toc-fab {
  position: fixed;
  right: 22px;
  bottom: calc(var(--backtop-bottom, 26px) + 64px);
  z-index: 63;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--surface);
  color: var(--text-soft);
  font-size: var(--text-caption);
  box-shadow: var(--shadow-sm);
  backdrop-filter: blur(calc(18px * var(--blur-factor))) saturate(1.2);
}

.article-toc-fab .mono {
  color: var(--brand-ink);
  letter-spacing: 0.08em;
}

.toc-drawer {
  position: fixed;
  inset: 0;
  z-index: 320;
  display: grid;
  align-items: end;
  padding: 14px;
  background: rgba(3, 12, 20, 0.6);
  backdrop-filter: blur(calc(8px * var(--blur-factor)));
}

.toc-drawer__panel {
  display: flex;
  flex-direction: column;
  max-height: 72vh;
  gap: 12px;
  overflow: hidden;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface-solid);
  box-shadow: var(--shadow-md);
}

.toc-drawer__head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
}

.toc-drawer__head p {
  color: var(--brand-ink);
  font-size: var(--text-caption);
  letter-spacing: 0.12em;
}

.toc-drawer__head h2 {
  margin-top: 3px;
  font-size: 1.15rem;
}

.toc-drawer__nav {
  display: grid;
  flex: 1 1 auto;
  min-height: 0;
  align-content: start;
  gap: 3px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.toc-drawer__link {
  padding: 9px 10px;
  border-radius: 7px;
  color: var(--text-soft);
  font-size: 0.88rem;
}

.toc-drawer__link.is-sub {
  padding-left: 24px;
  color: var(--muted);
  font-size: 0.82rem;
}

.toc-drawer__link.is-active {
  background: rgba(var(--brand-rgb), 0.13);
  color: var(--brand-ink);
}

.toc-drawer-enter-active,
.toc-drawer-leave-active {
  transition: opacity 180ms ease;
}

.toc-drawer-enter-active .toc-drawer__panel,
.toc-drawer-leave-active .toc-drawer__panel {
  transition: transform 220ms var(--ease-out);
}

.toc-drawer-enter-from,
.toc-drawer-leave-to {
  opacity: 0;
}

.toc-drawer-enter-from .toc-drawer__panel,
.toc-drawer-leave-to .toc-drawer__panel {
  transform: translateY(18px);
}

.article-error {
  display: grid;
  max-width: 600px;
  justify-items: start;
  gap: 12px;
  margin: 50px auto;
  padding: 40px;
}

.article-error h1 {
  font-size: 1.65rem;
}

.article-error p:not(.mono) {
  color: var(--muted);
  font-size: 0.88rem;
}

.article-error > .mono {
  color: var(--brand-ink);
  font-size: var(--text-caption);
  letter-spacing: 0.12em;
}

.article-error__actions {
  display: flex;
  gap: 9px;
  margin-top: 8px;
}

.article-skeleton {
  display: grid;
  gap: 17px;
  padding-top: 10px;
}

.skeleton-title {
  width: min(100%, 620px);
  height: 46px;
  margin: 8px 0 4px;
  border-radius: 10px;
}

.skeleton-line--short {
  width: 28%;
}

.skeleton-line--medium {
  width: 74%;
}

.skeleton-body {
  height: 330px;
  margin-top: 15px;
  border-radius: var(--radius-md);
}

@media (min-width: 1161px) {
  .article-toc-fab {
    display: none;
  }
}

@media (max-width: 1160px) {
  .article-layout {
    grid-template-columns: minmax(0, 840px);
    justify-content: center;
  }

  .article-toc {
    display: none;
  }
}

@media (max-width: 640px) {
  .article-page {
    padding-top: 28px;
  }

  .article-header__meta {
    flex-direction: column;
    gap: 9px;
  }

  .article-footer {
    align-items: flex-start;
    flex-direction: column;
  }

  .article-toc-fab {
    right: 14px;
    bottom: calc(var(--backtop-bottom, 26px) + 58px);
  }

  .article-nav {
    grid-template-columns: 1fr;
  }

  .toc-drawer {
    padding: 8px;
  }

  .toc-drawer__panel {
    max-height: 78vh;
  }
}

@media (prefers-reduced-motion: reduce) {
  .toc-drawer-enter-active,
  .toc-drawer-leave-active,
  .toc-drawer-enter-active .toc-drawer__panel,
  .toc-drawer-leave-active .toc-drawer__panel {
    transition: none;
  }
}
</style>
