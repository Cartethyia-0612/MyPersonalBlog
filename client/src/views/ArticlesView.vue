<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import ArticleCard from '@/components/ArticleCard.vue'
import Pagination from '@/components/Pagination.vue'
import { publicApi } from '@/lib/api'
import { useSeo } from '@/lib/seo'
import type { ArticleSummary, ArticleTagCount, Paginated } from '@/types/content'

const route = useRoute()
const router = useRouter()
const data = ref<Paginated<ArticleSummary> | null>(null)
const loading = ref(true)
const error = ref('')
let requestId = 0

const page = computed(() => {
  const parsed = Number(route.query.page)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1
})

const activeTag = computed(() =>
  typeof route.query.tag === 'string' ? route.query.tag.trim().slice(0, 24) : '',
)

const activeQuery = computed(() =>
  typeof route.query.q === 'string' ? route.query.q.trim().slice(0, 80) : '',
)

const searchInput = ref(activeQuery.value)
const tagPool = ref<ArticleTagCount[]>([])

const availableTags = computed(() => {
  const tags = new Map<string, number>()
  for (const item of tagPool.value) tags.set(item.tag, item.count)
  for (const article of data.value?.items ?? []) {
    for (const tag of article.tags) {
      if (!tags.has(tag)) tags.set(tag, 1)
    }
  }
  return [...tags.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((left, right) => right.count - left.count || left.tag.localeCompare(right.tag))
})

const total = computed(() => data.value?.pagination.total ?? 0)

async function loadArticles(): Promise<void> {
  const current = ++requestId
  loading.value = true
  error.value = ''
  try {
    const result = await publicApi.getArticles({
      page: page.value,
      pageSize: 9,
      ...(activeTag.value ? { tag: activeTag.value } : {}),
      ...(activeQuery.value ? { q: activeQuery.value } : {}),
    })
    if (current !== requestId) return
    data.value = result
  } catch (err) {
    if (current !== requestId) return
    error.value = err instanceof Error ? err.message : '文章加载失败'
  } finally {
    if (current === requestId) loading.value = false
  }
}

async function loadTags(): Promise<void> {
  try {
    const result = await publicApi.getArticleTags()
    tagPool.value = result.items
  } catch {
    // The article list already carries tags; the full pool is an enhancement.
  }
}

function goToPage(nextPage: number): void {
  void router.push({
    name: 'articles',
    query: {
      ...(activeTag.value ? { tag: activeTag.value } : {}),
      ...(activeQuery.value ? { q: activeQuery.value } : {}),
      ...(nextPage > 1 ? { page: String(nextPage) } : {}),
    },
  })
}

function filterByTag(tag: string): void {
  void router.push({
    name: 'articles',
    query: {
      ...(tag ? { tag } : {}),
      ...(activeQuery.value ? { q: activeQuery.value } : {}),
    },
  })
}

function submitSearch(): void {
  const query = searchInput.value.trim().slice(0, 80)
  void router.push({
    name: 'articles',
    query: {
      ...(activeTag.value ? { tag: activeTag.value } : {}),
      ...(query ? { q: query } : {}),
    },
  })
}

function clearSearch(): void {
  searchInput.value = ''
  submitSearch()
}

watch(
  [page, activeTag, activeQuery],
  () => {
    searchInput.value = activeQuery.value
    void loadArticles()
  },
  { immediate: true },
)

onMounted(() => {
  void loadTags()
})

useSeo(() => ({
  title: activeQuery.value
    ? `搜索：${activeQuery.value}`
    : activeTag.value
      ? `标签：${activeTag.value}`
      : '全部札记',
  description: activeQuery.value
    ? `搜索与「${activeQuery.value}」相关的技术札记。`
    : activeTag.value
      ? `浏览标签「${activeTag.value}」下的技术札记。`
      : '所有技术札记、工程实践与工具折腾记录。',
  noindex: Boolean(activeQuery.value),
}))
</script>

<template>
  <div class="articles-page page">
    <header class="archive-header container">
      <p class="eyebrow">ARCHIVE / ALL LOGS</p>
      <div class="archive-header__row">
        <div>
          <h1>全部札记</h1>
          <p class="archive-header__desc">把踩过的坑、写过的代码和想明白的事，按时间摆在这里。</p>
        </div>
        <div class="archive-header__count mono">
          <strong>{{ loading ? '--' : total }}</strong>
          <span>ENTRIES</span>
        </div>
      </div>

      <form class="archive-search" role="search" @submit.prevent="submitSearch">
        <svg
          class="archive-search__icon"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m16 16 5 5" />
        </svg>
        <input
          v-model="searchInput"
          class="archive-search__input"
          type="search"
          maxlength="80"
          placeholder="搜索标题或摘要…"
          aria-label="搜索札记"
        />
        <button
          v-if="activeQuery || searchInput"
          type="button"
          class="archive-search__clear"
          aria-label="清除搜索"
          @click="clearSearch"
        >
          ×
        </button>
        <button type="submit" class="btn btn--sm">搜索</button>
      </form>

      <div v-if="availableTags.length || activeTag" class="tag-filter" aria-label="标签筛选">
        <span class="tag-filter__label mono">FILTER_BY_TAG</span>
        <button
          v-if="activeTag"
          type="button"
          class="tag-filter__chip is-active"
          @click="filterByTag('')"
        >
          #{{ activeTag }}
          <span aria-hidden="true">×</span>
        </button>
        <button
          v-for="item in availableTags.filter((tag) => tag.tag !== activeTag)"
          :key="item.tag"
          type="button"
          class="tag-filter__chip"
          @click="filterByTag(item.tag)"
        >
          #{{ item.tag }}
          <span class="tag-filter__count mono">{{ item.count }}</span>
        </button>
      </div>
    </header>

    <div class="container">
      <div v-if="loading" class="article-grid" aria-label="文章加载中">
        <div v-for="item in 6" :key="item" class="skeleton-card card" aria-hidden="true">
          <div class="skeleton-card__cover skeleton" />
          <div class="skeleton-card__body">
            <span class="skeleton-line skeleton skeleton-line--short" />
            <span class="skeleton-line skeleton" />
            <span class="skeleton-line skeleton skeleton-line--medium" />
          </div>
        </div>
      </div>

      <div v-else-if="error" class="state-card card">
        <p class="mono">SIGNAL_ERROR</p>
        <h2>连接归档库失败</h2>
        <p>{{ error }}</p>
        <button type="button" class="btn btn--sm" @click="loadArticles">再试一次</button>
      </div>

      <div v-else-if="!data || data.items.length === 0" class="state-card card">
        <span class="mono state-card__glyph">[ NO_MATCHES ]</span>
        <h2>
          {{
            activeQuery
              ? `没有找到与「${activeQuery}」相关的札记`
              : activeTag
                ? `没有找到 #${activeTag} 的札记`
                : '这里还没有文章'
          }}
        </h2>
        <p v-if="activeQuery">换一个关键词，或者清除搜索查看全部归档。</p>
        <p v-else-if="activeTag">换一个标签，或者查看全部归档。</p>
        <p v-else>第一篇札记正在路上。你可以先去关于页认识一下这个站点。</p>
        <button v-if="activeQuery" type="button" class="btn btn--sm" @click="clearSearch">
          清除搜索
        </button>
        <button v-else-if="activeTag" type="button" class="btn btn--sm" @click="filterByTag('')">
          清除筛选
        </button>
        <RouterLink v-else class="btn btn--sm" to="/about">关于本站</RouterLink>
      </div>

      <template v-else>
        <div class="article-grid">
          <ArticleCard
            v-for="(article, index) in data.items"
            :key="article.id"
            :article="article"
            :index="(page - 1) * data.pagination.pageSize + index"
          />
        </div>
        <Pagination
          :page="data.pagination.page"
          :total-pages="data.pagination.totalPages"
          @change="goToPage"
        />
      </template>
    </div>
  </div>
</template>

<style scoped>
.articles-page {
  padding-top: 56px;
}

.archive-header {
  margin-bottom: 30px;
}

.archive-header__row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-top: 11px;
}

.archive-header h1 {
  font-size: clamp(2.1rem, 4.6vw, 3.5rem);
  letter-spacing: -0.045em;
}

.archive-header__desc {
  max-width: 540px;
  margin-top: 10px;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1.85;
}

.archive-header__count {
  display: grid;
  gap: 0;
  padding: 12px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  text-align: right;
}

.archive-header__count strong {
  color: var(--text);
  font-size: 1.6rem;
  line-height: 1.2;
}

.archive-header__count span {
  color: var(--muted);
  font-size: var(--text-caption);
  letter-spacing: 0.14em;
}

.archive-search {
  display: flex;
  max-width: 560px;
  align-items: center;
  gap: 8px;
  margin-top: 24px;
  padding: 5px 5px 5px 13px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--surface);
  transition:
    border-color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease;
}

.archive-search:focus-within {
  border-color: var(--brand-strong);
  box-shadow: 0 0 0 3px rgba(var(--brand-rgb), 0.14);
}

.archive-search__icon {
  flex: none;
  color: var(--muted);
}

.archive-search__input {
  min-width: 0;
  flex: 1;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text);
  font-size: 0.86rem;
}

.archive-search__input::placeholder {
  color: var(--muted);
}

.archive-search__input::-webkit-search-cancel-button {
  display: none;
}

.archive-search__clear {
  display: grid;
  width: 24px;
  height: 24px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  font-size: 1rem;
  line-height: 1;
}

.archive-search__clear:hover {
  background: rgba(var(--brand-rgb), 0.1);
  color: var(--text);
}

.tag-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin-top: 24px;
}

.tag-filter__label {
  margin-right: 4px;
  color: var(--muted);
  font-size: var(--text-caption);
  letter-spacing: 0.1em;
}

.tag-filter__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--surface);
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  transition:
    color var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    background-color var(--duration-fast) ease;
}

.tag-filter__chip:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

.tag-filter__count {
  padding-left: 5px;
  border-left: 1px solid var(--border);
  opacity: 0.72;
  font-size: var(--text-caption);
}

.tag-filter__chip.is-active {
  border-color: rgba(var(--brand-rgb), 0.4);
  background: rgba(var(--brand-rgb), 0.13);
  color: var(--brand-ink);
}

.article-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 17px;
}

.state-card h2 {
  margin: 0;
  font-size: 1.35rem;
}

@media (max-width: 960px) {
  .article-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .articles-page {
    padding-top: 38px;
  }

  .archive-header__row {
    align-items: flex-start;
    flex-direction: column;
  }

  .archive-header__count {
    align-self: flex-start;
    text-align: left;
  }

  .article-grid {
    grid-template-columns: 1fr;
  }

  .archive-search {
    max-width: none;
  }
}
</style>
