import type { Db } from '../db'
import { AppError } from '../lib/errors'
import { touchFeedRevision } from './settings'

export type ArticleStatus = 'draft' | 'published'

interface ArticleRow {
  id: number
  slug: string
  title: string
  summary: string
  content_md: string
  cover_url: string
  tags_json: string
  status: ArticleStatus
  revision: number
  published_at: string | null
  created_at: string
  updated_at: string
}

type ArticleSummaryRow = Omit<ArticleRow, 'content_md'>

const ARTICLE_SUMMARY_COLUMNS = `id, slug, title, summary, cover_url, tags_json,
  status, revision, published_at, created_at, updated_at`

export interface ArticleSummary {
  id: number
  slug: string
  title: string
  summary: string
  coverUrl: string
  tags: string[]
  status: ArticleStatus
  revision: number
  publishedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ArticleDetail extends ArticleSummary {
  contentMd: string
}

export interface ArticleInput {
  title: string
  slug?: string
  summary: string
  contentMd: string
  coverUrl: string
  tags: string[]
  status: ArticleStatus
  revision?: number
}

export interface Paginated<T> {
  items: T[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export interface ArticleTagCount {
  tag: string
  count: number
}

export interface AdjacentArticles {
  previous: ArticleSummary | null
  next: ArticleSummary | null
}

const SUMMARY_LENGTH = 150

function parseTags(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((tag): tag is string => typeof tag === 'string')
      : []
  } catch {
    return []
  }
}

function toSummary(row: ArticleSummaryRow): ArticleSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    coverUrl: row.cover_url,
    tags: parseTags(row.tags_json),
    status: row.status,
    revision: row.revision,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function toDetail(row: ArticleRow): ArticleDetail {
  return {
    ...toSummary(row),
    contentMd: row.content_md,
  }
}

function deriveSummary(contentMd: string): string {
  const plain = contentMd
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.slice(0, SUMMARY_LENGTH)
}

function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 8)
}

export function generateSlug(title: string): string {
  const transliterated = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')

  if (transliterated) return transliterated
  return `post-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function slugExists(db: Db, slug: string, excludeId?: number): boolean {
  const row =
    excludeId === undefined
      ? db.prepare('SELECT id FROM articles WHERE slug = ?').get(slug)
      : db.prepare('SELECT id FROM articles WHERE slug = ? AND id <> ?').get(slug, excludeId)
  return Boolean(row)
}

function uniqueGeneratedSlug(db: Db, base: string, excludeId?: number): string {
  let candidate = base
  let counter = 2
  while (slugExists(db, candidate, excludeId)) {
    candidate = `${base}-${counter}`
    counter += 1
  }
  return candidate
}

export function createArticle(db: Db, input: ArticleInput): ArticleDetail {
  const now = new Date().toISOString()
  const title = input.title.trim()
  if (!title) throw new AppError(400, 'INVALID_ARTICLE', '文章标题不能为空')

  const requestedSlug = input.slug?.trim() ?? ''
  const slug = requestedSlug ? requestedSlug : uniqueGeneratedSlug(db, generateSlug(title))

  if (requestedSlug && slugExists(db, requestedSlug)) {
    throw new AppError(409, 'SLUG_EXISTS', '该 Slug 已被其他文章使用')
  }

  const status = input.status
  const publishedAt = status === 'published' ? now : null
  const summary = input.summary.trim() || deriveSummary(input.contentMd)

  const result = db
    .prepare(
      `INSERT INTO articles
       (slug, title, summary, content_md, cover_url, tags_json, status, published_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      slug,
      title,
      summary,
      input.contentMd,
      input.coverUrl.trim(),
      JSON.stringify(normalizeTags(input.tags)),
      status,
      publishedAt,
      now,
      now,
    )

  const row = db
    .prepare('SELECT * FROM articles WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as ArticleRow
  touchFeedRevision(db)
  return toDetail(row)
}

export function updateArticle(db: Db, id: number, input: ArticleInput): ArticleDetail {
  const existing = db.prepare('SELECT * FROM articles WHERE id = ?').get(id) as
    ArticleRow | undefined
  if (!existing) throw new AppError(404, 'ARTICLE_NOT_FOUND', '文章不存在')

  if (!Number.isInteger(input.revision) || (input.revision ?? 0) < 1) {
    throw new AppError(400, 'REVISION_REQUIRED', '保存请求缺少文章版本，请刷新后重试')
  }
  const expectedRevision = input.revision as number

  const title = input.title.trim()
  if (!title) throw new AppError(400, 'INVALID_ARTICLE', '文章标题不能为空')

  const requestedSlug = input.slug?.trim() ?? ''
  let slug = existing.slug
  if (requestedSlug && requestedSlug !== existing.slug) {
    if (slugExists(db, requestedSlug, id)) {
      throw new AppError(409, 'SLUG_EXISTS', '该 Slug 已被其他文章使用')
    }
    slug = requestedSlug
  }

  const status = input.status
  const publishedAt =
    status === 'published' ? (existing.published_at ?? new Date().toISOString()) : null
  const summary = input.summary.trim() || deriveSummary(input.contentMd)
  const now = new Date().toISOString()

  const result = db
    .prepare(
      `UPDATE articles
       SET slug = ?, title = ?, summary = ?, content_md = ?, cover_url = ?,
           tags_json = ?, status = ?, revision = revision + 1,
           published_at = ?, updated_at = ?
       WHERE id = ? AND revision = ?`,
    )
    .run(
      slug,
      title,
      summary,
      input.contentMd,
      input.coverUrl.trim(),
      JSON.stringify(normalizeTags(input.tags)),
      status,
      publishedAt,
      now,
      id,
      expectedRevision,
    )

  if (result.changes === 0) {
    const current = db.prepare('SELECT revision FROM articles WHERE id = ?').get(id) as
      { revision: number } | undefined
    if (!current) throw new AppError(404, 'ARTICLE_NOT_FOUND', '文章不存在')
    throw new AppError(409, 'ARTICLE_CONFLICT', '文章已在另一个标签页更新，请刷新后重试', {
      currentRevision: current.revision,
    })
  }

  const row = db.prepare('SELECT * FROM articles WHERE id = ?').get(id) as ArticleRow
  touchFeedRevision(db)
  return toDetail(row)
}

export function deleteArticle(db: Db, id: number): void {
  const result = db.prepare('DELETE FROM articles WHERE id = ?').run(id)
  if (result.changes === 0) throw new AppError(404, 'ARTICLE_NOT_FOUND', '文章不存在')
  touchFeedRevision(db)
}

export function getArticleById(db: Db, id: number): ArticleDetail | undefined {
  const row = db.prepare('SELECT * FROM articles WHERE id = ?').get(id) as ArticleRow | undefined
  return row ? toDetail(row) : undefined
}

export function getPublishedArticleBySlug(db: Db, slug: string): ArticleDetail | undefined {
  const row = db
    .prepare(
      `SELECT * FROM articles
       WHERE slug = ? AND status = 'published' AND published_at IS NOT NULL`,
    )
    .get(slug) as ArticleRow | undefined
  return row ? toDetail(row) : undefined
}

function pagination(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export function listPublishedArticles(
  db: Db,
  options: { page: number; pageSize: number; tag?: string; query?: string },
): Paginated<ArticleSummary> {
  const { page, pageSize } = options
  const where = ["status = 'published'", 'published_at IS NOT NULL']
  const params: unknown[] = []

  if (options.tag) {
    where.push('EXISTS (SELECT 1 FROM json_each(articles.tags_json) AS tag WHERE tag.value = ?)')
    params.push(options.tag)
  }

  if (options.query) {
    const escaped = escapeLike(options.query)
    where.push("(title LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\')")
    params.push(`%${escaped}%`, `%${escaped}%`)
  }

  const whereSql = where.join(' AND ')
  const total = (
    db.prepare(`SELECT COUNT(*) AS count FROM articles WHERE ${whereSql}`).get(...params) as {
      count: number
    }
  ).count

  const rows = db
    .prepare(
      `SELECT ${ARTICLE_SUMMARY_COLUMNS} FROM articles
       WHERE ${whereSql}
       ORDER BY published_at DESC, id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pageSize, (page - 1) * pageSize) as ArticleSummaryRow[]

  return {
    items: rows.map(toSummary),
    pagination: pagination(page, pageSize, total),
  }
}

export function listPublishedArticleTags(db: Db): ArticleTagCount[] {
  const rows = db
    .prepare(
      `SELECT tag.value AS tag, COUNT(*) AS count
       FROM articles, json_each(articles.tags_json) AS tag
       WHERE articles.status = 'published' AND articles.published_at IS NOT NULL
       GROUP BY tag.value
       ORDER BY count DESC, tag.value COLLATE NOCASE ASC`,
    )
    .all() as Array<{ tag: unknown; count: number }>

  return rows
    .filter((row): row is { tag: string; count: number } => typeof row.tag === 'string')
    .map((row) => ({ tag: row.tag, count: row.count }))
}

export function getAdjacentPublishedArticles(
  db: Db,
  article: Pick<ArticleSummary, 'id' | 'publishedAt'>,
): AdjacentArticles {
  if (!article.publishedAt) return { previous: null, next: null }

  const previous = db
    .prepare(
      `SELECT ${ARTICLE_SUMMARY_COLUMNS} FROM articles
       WHERE status = 'published' AND published_at IS NOT NULL
         AND (published_at < ? OR (published_at = ? AND id < ?))
       ORDER BY published_at DESC, id DESC
       LIMIT 1`,
    )
    .get(article.publishedAt, article.publishedAt, article.id) as ArticleSummaryRow | undefined

  const next = db
    .prepare(
      `SELECT ${ARTICLE_SUMMARY_COLUMNS} FROM articles
       WHERE status = 'published' AND published_at IS NOT NULL
         AND (published_at > ? OR (published_at = ? AND id > ?))
       ORDER BY published_at ASC, id ASC
       LIMIT 1`,
    )
    .get(article.publishedAt, article.publishedAt, article.id) as ArticleSummaryRow | undefined

  return {
    previous: previous ? toSummary(previous) : null,
    next: next ? toSummary(next) : null,
  }
}

export function listAllArticles(
  db: Db,
  options: { page: number; pageSize: number; status?: ArticleStatus; query?: string },
): Paginated<ArticleSummary> {
  const { page, pageSize } = options
  const where: string[] = []
  const params: unknown[] = []

  if (options.status) {
    where.push('status = ?')
    params.push(options.status)
  }

  if (options.query) {
    const escaped = options.query.replace(/[\\%_]/g, (char) => `\\${char}`)
    where.push("(title LIKE ? ESCAPE '\\' OR slug LIKE ? ESCAPE '\\')")
    params.push(`%${escaped}%`, `%${escaped}%`)
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
  const total = (
    db.prepare(`SELECT COUNT(*) AS count FROM articles ${whereSql}`).get(...params) as {
      count: number
    }
  ).count

  const rows = db
    .prepare(
      `SELECT ${ARTICLE_SUMMARY_COLUMNS} FROM articles ${whereSql}
       ORDER BY updated_at DESC, id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pageSize, (page - 1) * pageSize) as ArticleSummaryRow[]

  return {
    items: rows.map(toSummary),
    pagination: pagination(page, pageSize, total),
  }
}

export function getArticleStats(db: Db): {
  total: number
  published: number
  drafts: number
} {
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
         SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts
       FROM articles`,
    )
    .get() as { total: number; published: number | null; drafts: number | null }
  return {
    total: row.total,
    published: row.published ?? 0,
    drafts: row.drafts ?? 0,
  }
}
