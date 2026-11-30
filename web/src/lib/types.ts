/** 后端契约（server/app.js + server/normalize.js 的镜像，改动请同步） */

export type HealthState = 'ok' | 'slow' | 'weak' | 'fail' | 'unknown';

export interface SourceHealth {
  state: HealthState;
  ms?: number;
  at?: number;
  err?: string;
  caps?: { play?: boolean; [k: string]: unknown };
}

export interface SourceMeta {
  key: string;
  title: string;
  desc?: string;
  kind?: string;
  danmuOnly?: boolean;
  enabled: boolean;
  health: SourceHealth;
}

export interface Card {
  id: string;
  name: string;
  pic: string;
  picRaw?: string;
  type?: string;
  year?: string;
  remarks?: string;
  desc?: string;
  score?: string;
  source?: string;
}

export interface Episode {
  index: number;
  name: string;
}

export interface Detail {
  id: string;
  name: string;
  pic: string;
  picRaw?: string;
  desc?: string;
  type?: string;
  year?: string;
  remarks?: string;
  score?: string;
  episodes: Episode[];
  episodeCount: number;
  truncated?: boolean;
  source?: string;
}

export interface Section {
  title: string;
  key?: string;
  items: Card[];
}

export interface PlayResult {
  ok: boolean;
  url?: string;
  playUrl?: string;
  type?: string;
  referer?: string;
  headers?: Record<string, string>;
  error?: string;
  needLogin?: boolean;
  loginMsg?: string;
  reachable?: boolean | null;
  note?: string;
  player?: string;
  resolutions?: Array<{ name: string; url: string }>;
}

/** /api/match 的候选：同一部番在别的源上的信息 */
export interface Candidate {
  source: string;
  score: number;
  item: Card & { id: string; name: string };
  episodeCount: number;
  ep?: Episode | null;
  sample?: string[];
}

export interface FilterDef {
  key: string;
  name: string;
  value: Array<{ v: string | number; n?: string }>;
}

export interface Category {
  key: string;
  title?: string;
  name?: string;
  filters?: FilterDef[];
}

export interface FailoverMeta {
  source: string;
  requested?: string;
  switched?: boolean;
  failures?: Array<{ source: string; error: string }>;
}

export interface BootstrapResponse {
  sources: SourceMeta[];
  defaultKey: string;
  bestKey: string;
  probing?: boolean;
  extras?: Record<string, unknown>;
}

export interface HomeResponse extends FailoverMeta {
  sections: Section[];
}

export interface CategoriesResponse extends FailoverMeta {
  categories: Category[];
}

export interface MultiSearchResponse {
  results: Array<{ source: string; items: Card[]; error?: string; health?: HealthState }>;
}

/** /api/multi-search?stream=1 的 NDJSON 事件 */
export interface SearchStreamEvent {
  type: 'start' | 'source' | 'done';
  q?: string;
  total?: number;
  done?: number;
  sources?: Array<{ key: string; health: HealthState }>;
  source?: string;
  items?: Card[];
  error?: string;
  ms?: number;
  cached?: boolean;
  tookMs?: number;
  /** 这个源慢到被页面先放下（结果稍后补齐） */
  timeout?: boolean;
  health?: HealthState;
}

export interface MatchResponse {
  title: string;
  candidates: Candidate[];
  tried: Array<{ source: string; error: string }>;
}

export interface DanmuItem {
  text: string;
  time: number;
  color?: number;
  mode?: number;
}
