import { backend } from '@/lib/endpoints';
import { nameKey } from '@/lib/format';
import type { Candidate, MatchResponse } from '@/lib/types';

interface Entry {
  at: number;
  promise: Promise<MatchResponse>;
}

const TTL = 5 * 60 * 1000;
const cache = new Map<string, Entry>();

/**
 * 同一部番 + 同一集在同一会话里可能被问好几次（自动换源、片源面板、详情页），
 * 这里做 5 分钟缓存，但失败不缓存，免得一次抖动就一直拿不到候选。
 */
export function findCandidates(
  title: string,
  opts: { exclude?: string; ep?: string; epIndex?: number; limit?: number } = {}
): Promise<MatchResponse> {
  const key = [nameKey(title), opts.exclude ?? '', opts.ep ?? '', opts.epIndex ?? 0, opts.limit ?? 6].join('|');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.promise;

  const promise = backend.match(title, opts).catch((e) => {
    cache.delete(key);
    throw e;
  });
  cache.set(key, { at: Date.now(), promise });
  if (cache.size > 120) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  return promise;
}

/** 只在标题足够像的时候才自动切（避免「八仙！」跳到「八仙与跳蚤」） */
export const AUTO_SWITCH_SCORE = 0.75;

export function autoPool(candidates: Candidate[] | undefined, tried: Set<string>) {
  return (candidates ?? []).filter((c) => c.ep && !tried.has(c.source) && (c.score ?? 0) >= AUTO_SWITCH_SCORE);
}

export function clearMatchCache() {
  cache.clear();
}
