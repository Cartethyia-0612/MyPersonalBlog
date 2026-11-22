import { createHash } from 'node:crypto'

import type { AppConfig } from '../config'
import type { Db } from '../db'
import { AppError } from '../lib/errors'
import { getSeoSettings, resolveSiteUrl, updateSeoSettings, type SeoSettings } from './settings'

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow'
const BAIDU_ENDPOINT = 'https://data.zz.baidu.com/urls'
const PUSH_TIMEOUT_MS = 15_000
const MAX_BAIDU_URLS = 2000
const MAX_INDEXNOW_URLS = 10_000

export interface SitemapEntry {
  loc: string
  lastmod?: string
  changefreq?: string
  priority?: number
  kind: 'page' | 'article'
}

export interface SeoPushLog {
  id: number
  provider: 'indexnow' | 'baidu'
  urlCount: number
  success: boolean
  statusCode: number | null
  message: string
  createdAt: string
}

export interface SeoOverview {
  siteUrl: string
  canPush: boolean
  sitemapUrl: string
  robotsUrl: string
  urlCount: number
  articleCount: number
  indexNow: {
    configured: boolean
    keyPreview: string
    keyLocation: string
  }
  baidu: {
    configured: boolean
    tokenPreview: string
  }
  logs: SeoPushLog[]
}

interface ArticleSitemapRow {
  slug: string
  published_at: string
  updated_at: string
}

interface SeoLogRow {
  id: number
  provider: 'indexnow' | 'baidu'
  url_count: number
  success: number
  status_code: number | null
  message: string
  created_at: string
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function getBaseSiteUrl(db: Db, config: AppConfig): string {
  const raw = resolveSiteUrl(db, config.siteUrl)
  try {
    return new URL(raw).origin
  } catch {
    throw new AppError(500, 'SEO_SITE_URL_INVALID', '站点 URL 配置无效')
  }
}

function isPrivateHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) return true
  if (host === 'localhost' || host.endsWith('.local')) return true

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4) {
    const [first, second] = [Number(ipv4[1]), Number(ipv4[2])]
    return (
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      (first === 100 && second >= 64 && second <= 127)
    )
  }

  if (host === '::' || host === '::1' || host === '0:0:0:0:0:0:0:1') return true
  if (host.startsWith('::ffff:')) return true
  if (/^f[cd][0-9a-f]{2}:/.test(host)) return true
  if (/^fe[89ab][0-9a-f]:/.test(host)) return true

  return false
}

export function isPublicSiteUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol)) return false
    return !isPrivateHostname(parsed.hostname)
  } catch {
    return false
  }
}

export function buildSitemapEntries(db: Db, config: AppConfig): SitemapEntry[] {
  const base = getBaseSiteUrl(db, config)
  const entries: SitemapEntry[] = [
    { loc: `${base}/`, changefreq: 'daily', priority: 1, kind: 'page' },
    { loc: `${base}/articles`, changefreq: 'daily', priority: 0.9, kind: 'page' },
    { loc: `${base}/friends`, changefreq: 'weekly', priority: 0.6, kind: 'page' },
    { loc: `${base}/about`, changefreq: 'monthly', priority: 0.6, kind: 'page' },
  ]

  const rows = db
    .prepare(
      `SELECT slug, published_at, updated_at FROM articles
       WHERE status = 'published' AND published_at IS NOT NULL
       ORDER BY published_at DESC, id DESC`,
    )
    .all() as ArticleSitemapRow[]

  for (const row of rows) {
    entries.push({
      loc: `${base}/articles/${encodeURIComponent(row.slug)}`,
      lastmod: row.updated_at || row.published_at,
      changefreq: 'monthly',
      priority: 0.8,
      kind: 'article',
    })
  }

  return entries
}

export function generateSitemapXml(entries: SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const parts = [
        '    <url>',
        `      <loc>${escapeXml(entry.loc)}</loc>`,
        ...(entry.lastmod ? [`      <lastmod>${escapeXml(entry.lastmod)}</lastmod>`] : []),
        ...(entry.changefreq
          ? [`      <changefreq>${escapeXml(entry.changefreq)}</changefreq>`]
          : []),
        ...(entry.priority !== undefined
          ? [`      <priority>${entry.priority.toFixed(1)}</priority>`]
          : []),
        '    </url>',
      ]
      return parts.join('\n')
    })
    .join('\n')

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n')
}

export function generateRobotsTxt(baseUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n')
}

export function maskSecret(value: string): string {
  if (!value) return ''
  return value.length <= 8 ? '••••••••' : `••••••••${value.slice(-4)}`
}

function recordPushLog(
  db: Db,
  provider: 'indexnow' | 'baidu',
  urlCount: number,
  success: boolean,
  statusCode: number | null,
  message: string,
): SeoPushLog {
  const now = new Date().toISOString()
  const result = db
    .prepare(
      `INSERT INTO seo_push_logs
       (provider, url_count, success, status_code, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(provider, urlCount, success ? 1 : 0, statusCode, message.slice(0, 500), now)

  return {
    id: Number(result.lastInsertRowid),
    provider,
    urlCount,
    success,
    statusCode,
    message: message.slice(0, 500),
    createdAt: now,
  }
}

export function listPushLogs(db: Db, limit = 12): SeoPushLog[] {
  const rows = db
    .prepare(
      `SELECT id, provider, url_count, success, status_code, message, created_at
       FROM seo_push_logs
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(limit) as SeoLogRow[]

  return rows.map((row) => ({
    id: row.id,
    provider: row.provider,
    urlCount: row.url_count,
    success: Boolean(row.success),
    statusCode: row.status_code,
    message: row.message,
    createdAt: row.created_at,
  }))
}

export function getSeoOverview(db: Db, config: AppConfig): SeoOverview {
  const base = getBaseSiteUrl(db, config)
  const entries = buildSitemapEntries(db, config)
  const seo = getSeoSettings(db)
  const articleCount = entries.filter((entry) => entry.kind === 'article').length

  return {
    siteUrl: base,
    canPush: isPublicSiteUrl(base),
    sitemapUrl: `${base}/sitemap.xml`,
    robotsUrl: `${base}/robots.txt`,
    urlCount: entries.length,
    articleCount,
    indexNow: {
      configured: Boolean(seo.indexNowKey),
      keyPreview: maskSecret(seo.indexNowKey),
      keyLocation: seo.indexNowKey ? `${base}/${seo.indexNowKey}.txt` : '',
    },
    baidu: {
      configured: Boolean(seo.baiduToken),
      tokenPreview: maskSecret(seo.baiduToken),
    },
    logs: listPushLogs(db),
  }
}

export interface SeoKeyPatch {
  indexNowKey?: string
  baiduToken?: string
  clearIndexNowKey?: boolean
  clearBaiduToken?: boolean
}

const INDEXNOW_KEY_PATTERN = /^[A-Za-z0-9-]{8,128}$/
const BAIDU_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,128}$/

export function updateSeoKeys(db: Db, patch: SeoKeyPatch): SeoSettings {
  const current = getSeoSettings(db)
  const next: SeoSettings = { ...current }

  if (patch.clearIndexNowKey) {
    next.indexNowKey = ''
  } else if (patch.indexNowKey !== undefined && patch.indexNowKey !== '') {
    const value = patch.indexNowKey.trim()
    if (!INDEXNOW_KEY_PATTERN.test(value)) {
      throw new AppError(
        400,
        'INVALID_INDEXNOW_KEY',
        'IndexNow Key 需为 8-128 位字母、数字或短横线',
      )
    }
    next.indexNowKey = value
  }

  if (patch.clearBaiduToken) {
    next.baiduToken = ''
  } else if (patch.baiduToken !== undefined && patch.baiduToken !== '') {
    const value = patch.baiduToken.trim()
    if (!BAIDU_TOKEN_PATTERN.test(value)) {
      throw new AppError(400, 'INVALID_BAIDU_TOKEN', '百度推送 Token 格式不正确')
    }
    next.baiduToken = value
  }

  updateSeoSettings(db, next)
  return next
}

function assertCanPush(base: string): void {
  if (!isPublicSiteUrl(base)) {
    throw new AppError(400, 'SEO_LOCAL_URL', '请先在站点设置中填写公网域名，再执行搜索引擎推送')
  }
}

type PushProvider = 'indexnow' | 'baidu'

interface PushBatchResult {
  accepted: number
  success: boolean
  statusCode: number | null
  message: string
}

interface PushProgress {
  fingerprint: string
  cursorUrl: string | null
}

interface PushPlan {
  fingerprint: string
  total: number
  urls: string[]
  remaining: number
}

interface PushRunResult {
  submitted: number
  total: number
  remaining: number
  success: boolean
  statusCode: number | null
  message: string
}

function getPushProgress(db: Db, provider: PushProvider): PushProgress | undefined {
  const row = db
    .prepare('SELECT fingerprint, cursor_url FROM seo_push_progress WHERE provider = ?')
    .get(provider) as { fingerprint: string; cursor_url: string | null } | undefined
  return row ? { fingerprint: row.fingerprint, cursorUrl: row.cursor_url } : undefined
}

function savePushProgress(
  db: Db,
  provider: PushProvider,
  fingerprint: string,
  cursorUrl: string,
): void {
  db.prepare(
    `INSERT INTO seo_push_progress (provider, fingerprint, cursor_url, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(provider) DO UPDATE SET
       fingerprint = excluded.fingerprint,
       cursor_url = excluded.cursor_url,
       updated_at = excluded.updated_at`,
  ).run(provider, fingerprint, cursorUrl, new Date().toISOString())
}

function planPush(db: Db, config: AppConfig, provider: PushProvider, limit: number): PushPlan {
  const entries = buildSitemapEntries(db, config)
  const fingerprint = createHash('sha256')
    .update(entries.map((entry) => entry.loc).join('\n'))
    .digest('hex')
  const progress = getPushProgress(db, provider)
  let start = 0
  if (progress?.fingerprint === fingerprint && progress.cursorUrl) {
    const cursorIndex = entries.findIndex((entry) => entry.loc === progress.cursorUrl)
    if (cursorIndex >= 0) start = cursorIndex + 1
  }

  const batch = entries.slice(start, start + limit)
  return {
    fingerprint,
    total: entries.length,
    urls: batch.map((entry) => entry.loc),
    remaining: Math.max(0, entries.length - start - batch.length),
  }
}

async function runPush(
  db: Db,
  config: AppConfig,
  provider: PushProvider,
  limit: number,
  send: (urls: string[]) => Promise<PushBatchResult>,
): Promise<PushRunResult> {
  let submitted = 0
  let statusCode: number | null = null

  while (true) {
    const plan = planPush(db, config, provider, limit)
    if (plan.urls.length === 0) {
      return {
        submitted,
        total: plan.total,
        remaining: 0,
        success: true,
        statusCode,
        message:
          submitted > 0
            ? `已推送全部 ${submitted} 个 URL`
            : `全部 ${plan.total} 个 URL 均已推送，无需重复提交`,
      }
    }

    const result = await send(plan.urls)
    statusCode = result.statusCode
    if (!result.success) {
      const remaining = plan.remaining + plan.urls.length
      return {
        submitted,
        total: plan.total,
        remaining,
        success: false,
        statusCode,
        message: `已提交 ${submitted}/${plan.total} 个 URL，剩余 ${remaining} 个：${result.message}`,
      }
    }

    const accepted = Math.max(0, Math.min(plan.urls.length, Math.floor(result.accepted)))
    if (accepted > 0) {
      savePushProgress(db, provider, plan.fingerprint, plan.urls[accepted - 1])
      submitted += accepted
    }

    if (accepted < plan.urls.length) {
      const remaining = plan.remaining + (plan.urls.length - accepted)
      return {
        submitted,
        total: plan.total,
        remaining,
        success: true,
        statusCode,
        message: `已提交 ${submitted}/${plan.total} 个 URL，剩余 ${remaining} 个：${result.message}`,
      }
    }

    if (plan.remaining === 0) {
      return {
        submitted,
        total: plan.total,
        remaining: 0,
        success: true,
        statusCode,
        message: `已推送全部 ${submitted} 个 URL`,
      }
    }
  }
}

async function sendIndexNowBatch(
  seo: { indexNowKey: string },
  base: string,
  urls: string[],
): Promise<PushBatchResult> {
  try {
    const response = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'EsrsBlog/1.0 (+IndexNow)',
      },
      body: JSON.stringify({
        host: new URL(base).host,
        key: seo.indexNowKey,
        keyLocation: `${base}/${seo.indexNowKey}.txt`,
        urlList: urls,
      }),
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
    })
    const text = (await response.text()).trim()
    const success = response.status === 200 || response.status === 202
    return {
      accepted: success ? urls.length : 0,
      success,
      statusCode: response.status,
      message: success
        ? `IndexNow 已接受 ${urls.length} 个 URL（HTTP ${response.status}）`
        : text.slice(0, 300) || `IndexNow 返回 HTTP ${response.status}`,
    }
  } catch (error) {
    return {
      accepted: 0,
      success: false,
      statusCode: null,
      message: error instanceof Error ? `IndexNow 推送失败：${error.message}` : 'IndexNow 推送失败',
    }
  }
}

async function sendBaiduBatch(
  token: string,
  base: string,
  urls: string[],
): Promise<PushBatchResult> {
  const endpoint = `${BAIDU_ENDPOINT}?site=${encodeURIComponent(base)}&token=${encodeURIComponent(token)}`
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'text/plain',
        'user-agent': 'EsrsBlog/1.0 (+Baidu Ziyuan)',
      },
      body: urls.join('\n'),
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
    })
    const text = await response.text()
    let payload: Record<string, unknown> | null = null
    try {
      payload = JSON.parse(text) as Record<string, unknown>
    } catch {
      payload = null
    }

    if (response.status === 200 && payload && !payload.error) {
      const rawAccepted = payload.success
      const accepted =
        typeof rawAccepted === 'number' && Number.isFinite(rawAccepted)
          ? Math.max(0, Math.min(urls.length, rawAccepted))
          : urls.length
      const remain = payload.remain ?? '?'
      return {
        accepted,
        success: true,
        statusCode: response.status,
        message: `百度已接受 ${accepted} 个 URL，剩余配额 ${String(remain)}`,
      }
    }

    return {
      accepted: 0,
      success: false,
      statusCode: response.status,
      message: payload?.error
        ? `百度推送失败：${String(payload.error)}`
        : text.slice(0, 300) || `百度推送返回 HTTP ${response.status}`,
    }
  } catch (error) {
    return {
      accepted: 0,
      success: false,
      statusCode: null,
      message: error instanceof Error ? `百度推送失败：${error.message}` : '百度推送失败',
    }
  }
}

export async function pushToIndexNow(db: Db, config: AppConfig): Promise<SeoPushLog> {
  const seo = getSeoSettings(db)
  if (!seo.indexNowKey) {
    throw new AppError(400, 'SEO_KEY_MISSING', '请先配置 IndexNow Key')
  }
  const base = getBaseSiteUrl(db, config)
  assertCanPush(base)
  const result = await runPush(db, config, 'indexnow', MAX_INDEXNOW_URLS, (urls) =>
    sendIndexNowBatch(seo, base, urls),
  )
  return recordPushLog(
    db,
    'indexnow',
    result.submitted,
    result.success,
    result.statusCode,
    result.message,
  )
}

export async function pushToBaidu(db: Db, config: AppConfig): Promise<SeoPushLog> {
  const seo = getSeoSettings(db)
  if (!seo.baiduToken) {
    throw new AppError(400, 'SEO_KEY_MISSING', '请先配置百度推送 Token')
  }
  const base = getBaseSiteUrl(db, config)
  assertCanPush(base)
  const result = await runPush(db, config, 'baidu', MAX_BAIDU_URLS, (urls) =>
    sendBaiduBatch(seo.baiduToken, base, urls),
  )
  return recordPushLog(
    db,
    'baidu',
    result.submitted,
    result.success,
    result.statusCode,
    result.message,
  )
}
