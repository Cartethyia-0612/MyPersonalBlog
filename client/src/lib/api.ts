import { request, queryString } from '@/lib/http'
import type {
  ArticleDetailPayload,
  ArticleSummary,
  ArticleTagCount,
  Friend,
  Paginated,
  SitePayload,
} from '@/types/content'
import type { MusicPlaylistResponse, MusicPlaylistSummary } from '@/types/music'

export { ApiError } from '@/lib/http'

export const publicApi = {
  getSite(): Promise<SitePayload> {
    return request<SitePayload>('/api/site')
  },
  getArticles(
    params: { page?: number; pageSize?: number; tag?: string; q?: string } = {},
  ): Promise<Paginated<ArticleSummary>> {
    return request<Paginated<ArticleSummary>>(`/api/articles${queryString(params)}`)
  },
  getArticleTags(): Promise<{ items: ArticleTagCount[] }> {
    return request<{ items: ArticleTagCount[] }>('/api/articles/tags')
  },
  getArticle(slug: string): Promise<ArticleDetailPayload> {
    return request<ArticleDetailPayload>(`/api/articles/${encodeURIComponent(slug)}`)
  },
  getFriends(): Promise<{ items: Friend[] }> {
    return request<{ items: Friend[] }>('/api/friends')
  },
  getAbout(): Promise<{ contentMd: string }> {
    return request<{ contentMd: string }>('/api/about')
  },
  getMusicPlaylists(): Promise<{ items: MusicPlaylistSummary[] }> {
    return request<{ items: MusicPlaylistSummary[] }>('/api/music/playlists')
  },
  getMusicPlaylist(id: number): Promise<MusicPlaylistResponse> {
    return request<MusicPlaylistResponse>(`/api/music/playlists/${id}`)
  },
}
