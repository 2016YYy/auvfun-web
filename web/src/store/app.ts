import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { backend } from '@/lib/endpoints';
import type { SourceHealth, SourceMeta } from '@/lib/types';
import { nameKey } from '@/lib/format';

export interface HistoryRecord {
  source: string;
  id: string;
  name: string;
  pic?: string;
  epIndex: number;
  epName?: string;
  position: number;
  duration: number;
  at: number;
}

export interface Favorite {
  source: string;
  id: string;
  name: string;
  pic?: string;
  at: number;
}

export interface Settings {
  volume: number;
  speed: number;
  danmaku: boolean;
}

interface AppState {
  /** 'auto' = 交给程序挑；否则是具体的源 key */
  source: string;
  sources: SourceMeta[];
  bestKey: string;
  defaultKey: string;
  booted: boolean;
  probing: boolean;

  history: HistoryRecord[];
  favs: Favorite[];
  queries: string[];
  settings: Settings;
  /** 番剧名 → 上次真正能播的源（换源/续播优先用它，别再去撞坏源） */
  srcMemo: Record<string, { source: string; id: string }>;

  applyBootstrap: (data: {
    sources?: SourceMeta[];
    bestKey?: string;
    defaultKey?: string;
    probing?: boolean;
  }) => void;
  /** 首次启动：拿源列表，服务端会顺手在后台探活 */
  boot: () => Promise<void>;
  /** 「重新检测」：踢一次探活并轮询到结束，返回可用源数量 */
  refreshHealth: (opts?: { alreadyKicked?: boolean }) => Promise<number>;
  setBest: (key: string) => void;
  setSource: (key: string) => void;
  setProbing: (v: boolean) => void;

  addHistory: (rec: HistoryRecord) => void;
  removeHistory: (rec: HistoryRecord) => void;
  clearHistory: () => void;

  toggleFavorite: (fav: Omit<Favorite, 'at'>) => boolean;
  removeFavorite: (name: string) => void;

  addQuery: (q: string) => void;
  removeQuery: (q: string) => void;

  patchSettings: (patch: Partial<Settings>) => void;
  rememberSource: (title: string, source: string, id: string) => void;
  memoFor: (title: string) => { source: string; id: string } | undefined;
}

const readLS = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem('auv.' + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};

const writeLS = (key: string, value: unknown) => {
  try {
    localStorage.setItem('auv.' + key, JSON.stringify(value));
  } catch {
    /* 隐私模式 / 配额满：不影响使用 */
  }
};

/**
 * 沿用旧版（无框架时期）的 localStorage 键，老用户的观看记录、追番、
 * 上次选的源都能无缝带过来；新加字段只在内存里有默认值。
 */
const legacyStorage = createJSONStorage(() => ({
  getItem: () =>
    JSON.stringify({
      state: {
        source: readLS('source', 'auto') || 'auto',
        history: readLS<HistoryRecord[]>('history', []),
        favs: readLS<Favorite[]>('favorites', []),
        queries: readLS<string[]>('queries', []),
        settings: readLS<Settings>('settings', { volume: 1, speed: 1, danmaku: true }),
        srcMemo: readLS<Record<string, { source: string; id: string }>>('srcMemo', {}),
      },
      version: 1,
    }),
  setItem: (_name, value) => {
    try {
      const { state } = JSON.parse(value) as { state: Partial<AppState> };
      if (!state) return;
      if (state.source !== undefined) writeLS('source', state.source);
      if (state.history !== undefined) writeLS('history', state.history);
      if (state.favs !== undefined) writeLS('favorites', state.favs);
      if (state.queries !== undefined) writeLS('queries', state.queries);
      if (state.settings !== undefined) writeLS('settings', state.settings);
      if (state.srcMemo !== undefined) writeLS('srcMemo', state.srcMemo);
    } catch {
      /* ignore */
    }
  },
  removeItem: () => {},
}));

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      source: 'auto',
      sources: [],
      bestKey: '',
      defaultKey: '',
      booted: false,
      probing: false,

      history: [],
      favs: [],
      queries: [],
      settings: { volume: 1, speed: 1, danmaku: true },
      srcMemo: {},

      applyBootstrap: (data) =>
        set((s) => {
          const sources = data.sources ?? s.sources;
          const usableKeys = sources.filter(isPlayableSource).map((x) => x.key);
          const source =
            s.source !== 'auto' && !usableKeys.includes(s.source) ? 'auto' : s.source;
          return {
            sources,
            bestKey: data.bestKey || s.bestKey || data.defaultKey || '',
            defaultKey: data.defaultKey || s.defaultKey,
            probing: data.probing ?? s.probing,
            booted: true,
            source,
          };
        }),

      boot: async () => {
        const data = await backend.sources(false);
        get().applyBootstrap(data);
        if (data.probing) await get().refreshHealth({ alreadyKicked: true });
      },

      refreshHealth: async ({ alreadyKicked = false } = {}) => {
        set({ probing: true });
        try {
          let data = await backend.sources(!alreadyKicked);
          get().applyBootstrap(data);
          // 探活在服务端后台跑，这里轮询：边探边把点和耗时刷出来
          for (let i = 0; i < 40 && data.probing; i++) {
            await new Promise((r) => setTimeout(r, 2500));
            data = await backend.sources(false);
            get().applyBootstrap(data);
          }
          const usable = playableSources(get().sources);
          return usable.filter((s) => s.health.state === 'ok' || s.health.state === 'slow').length;
        } finally {
          set({ probing: false });
        }
      },

      setBest: (key) => set((s) => (key && key !== s.bestKey ? { bestKey: key } : {})),
      setSource: (key) => set({ source: key || 'auto' }),
      setProbing: (v) => set({ probing: v }),

      addHistory: (rec) =>
        set((s) => {
          const key = nameKey(rec.name);
          const rest = s.history.filter((x) => nameKey(x.name) !== key);
          return { history: [rec, ...rest].slice(0, 120) };
        }),

      removeHistory: (rec) =>
        set((s) => ({
          history: s.history.filter((x) => !(x.source === rec.source && x.id === rec.id && x.name === rec.name)),
        })),

      clearHistory: () => set({ history: [] }),

      toggleFavorite: (fav) => {
        const key = nameKey(fav.name);
        const exists = get().favs.find((f) => nameKey(f.name) === key);
        if (exists) {
          set((s) => ({ favs: s.favs.filter((f) => nameKey(f.name) !== key) }));
          return false;
        }
        set((s) => ({ favs: [{ ...fav, at: Date.now() }, ...s.favs].slice(0, 300) }));
        return true;
      },

      removeFavorite: (name) =>
        set((s) => ({ favs: s.favs.filter((f) => nameKey(f.name) !== nameKey(name)) })),

      addQuery: (q) =>
        set((s) => {
          const query = q.trim();
          if (!query) return {};
          return { queries: [query, ...s.queries.filter((x) => x !== query)].slice(0, 12) };
        }),

      removeQuery: (q) => set((s) => ({ queries: s.queries.filter((x) => x !== q) })),

      patchSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      rememberSource: (title, source, id) =>
        set((s) => {
          const key = nameKey(title);
          if (!key || !source) return {};
          const next = { ...s.srcMemo, [key]: { source, id: id || s.srcMemo[key]?.id || '' } };
          const keys = Object.keys(next);
          if (keys.length > 300) delete next[keys[0]];
          return { srcMemo: next };
        }),

      memoFor: (title) => get().srcMemo[nameKey(title)],
    }),
    {
      name: 'auv',
      version: 1,
      storage: legacyStorage,
      partialize: (s) => ({
        source: s.source,
        history: s.history,
        favs: s.favs,
        queries: s.queries,
        settings: s.settings,
        srcMemo: s.srcMemo,
      }),
    }
  )
);

// ── 派生查询（纯函数，组件里配 useMemo 用） ─────────────
export const isPlayableSource = (s: SourceMeta) => s.enabled && s.kind !== 'comic' && !s.danmuOnly;

export const playableSources = (sources: SourceMeta[]) => sources.filter(isPlayableSource);

export function sourceHealth(sources: SourceMeta[], key: string): SourceHealth {
  return sources.find((s) => s.key === key)?.health ?? { state: 'unknown' };
}

/** 同名源（配置里两个都叫「Auv源1」）按出现顺序编号区分 */
export function buildLabels(sources: SourceMeta[]): Record<string, string> {
  const groups = new Map<string, SourceMeta[]>();
  for (const s of sources) {
    const list = groups.get(s.title) ?? [];
    list.push(s);
    groups.set(s.title, list);
  }
  const out: Record<string, string> = {};
  for (const [title, list] of groups) {
    list.forEach((s, i) => {
      out[s.key] = list.length > 1 ? `${title}·${i + 1}` : title;
    });
  }
  return out;
}

/** 自动模式下真正干活的那个源 */
export function activeKey(source: string, sources: SourceMeta[], bestKey: string) {
  const usable = playableSources(sources);
  if (source !== 'auto' && usable.some((s) => s.key === source)) return source;
  if (bestKey && usable.some((s) => s.key === bestKey)) return bestKey;
  return usable.find((s) => s.health.state === 'ok')?.key ?? usable[0]?.key ?? '';
}

/** 排序权重：越能播越靠前 */
export function healthRank(state: SourceHealth['state']) {
  switch (state) {
    case 'ok':
      return 0;
    case 'slow':
      return 1;
    case 'weak':
      return 2;
    case 'unknown':
      return 3;
    default:
      return 4;
  }
}
