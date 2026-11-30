import { apiGet, apiStream } from './api';
import type {
  BootstrapResponse,
  Candidate,
  Card,
  CategoriesResponse,
  Category,
  DanmuItem,
  Detail,
  HomeResponse,
  MatchResponse,
  MultiSearchResponse,
  PlayResult,
  SearchStreamEvent,
} from './types';

/** 后端端点一对一封装：页面里不再出现裸 URL */
export const backend = {
  bootstrap: () => apiGet<BootstrapResponse>('/api/bootstrap', {}, { timeout: 45_000 }),

  /** probe=1 让服务端把探活丢到后台跑，前端轮询 probing */
  sources: (probe = false) =>
    apiGet<BootstrapResponse & { probing: boolean }>('/api/sources', probe ? { probe: 1 } : {}, { timeout: 30_000 }),

  home: (source: string, signal?: AbortSignal) =>
    apiGet<HomeResponse>('/api/home', { source }, { timeout: 120_000, signal }),

  categories: (source: string, signal?: AbortSignal) =>
    apiGet<CategoriesResponse>('/api/categories', { source }, { timeout: 120_000, signal }),

  detail: (source: string, id: string, signal?: AbortSignal) =>
    apiGet<{ detail: Detail }>('/api/detail', { source, id }, { timeout: 120_000, signal }).then((r) => r.detail),

  /** flag 由服务端从缓存详情里取；verify=1 会顺手探一下地址活不活 */
  play: (source: string, id: string, index: number) =>
    apiGet<{ play: PlayResult }>('/api/play', { source, id, index, verify: 1 }, { timeout: 90_000 }).then((r) => r.play),

  /** 跨源同名匹配（自动换源 / 片源面板都用它） */
  match: (
    title: string,
    opts: { exclude?: string; ep?: string; epIndex?: number; limit?: number } = {},
    signal?: AbortSignal
  ) =>
    apiGet<MatchResponse>(
      '/api/match',
      {
        title,
        exclude: opts.exclude ?? '',
        ep: opts.ep ?? '',
        epIndex: opts.epIndex ?? 0,
        limit: opts.limit ?? 6,
      },
      { timeout: 180_000, signal }
    ),

  multiSearch: (q: string, opts: { sources?: string; limit?: number } = {}, signal?: AbortSignal) =>
    apiGet<MultiSearchResponse>(
      '/api/multi-search',
      { q, sources: opts.sources ?? '', limit: opts.limit ?? 10 },
      { timeout: 150_000, signal }
    ),

  /** 流式跨源搜索：每个源一回来就回调一次，先到的先显示 */
  multiSearchStream: (
    q: string,
    opts: { sources?: string; limit?: number; only?: boolean; deadline?: number } = {},
    onEvent: (ev: SearchStreamEvent) => void,
    signal?: AbortSignal
  ) =>
    apiStream<SearchStreamEvent>(
      '/api/multi-search',
      {
        q,
        sources: opts.sources ?? '',
        limit: opts.limit ?? 10,
        only: opts.only ? 1 : '',
        deadline: opts.deadline ?? '',
        stream: 1,
      },
      onEvent,
      { timeout: 120_000, signal }
    ),

  searchFiltered: (source: string, cat: string, filters: Record<string, unknown>, page: number, signal?: AbortSignal) =>
    apiGet<{ items: Card[] }>(
      '/api/search-filtered',
      { source, cat, filters: JSON.stringify(filters), page },
      { timeout: 90_000, signal }
    ).then((r) => r.items),

  related: (source: string, id: string, signal?: AbortSignal) =>
    apiGet<{ items: Card[] }>('/api/related', { source, id }, { timeout: 60_000, signal }).then((r) => r.items),

  danmu: (source: string, payload: { title: string; episode: number; episodeLabel: string }) =>
    apiGet<{ ok: boolean; list: DanmuItem[]; from: string }>(
      '/api/danmu',
      { source, payload: JSON.stringify(payload) },
      { timeout: 40_000 }
    ),

  refresh: () => apiGet<{ ok: boolean }>('/api/refresh', {}, { timeout: 30_000 }),
};

export type { Candidate, Category, Detail, Card };
