import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { backend } from '@/lib/endpoints';
import { enc, isClipName, nameKey, searchKey } from '@/lib/format';
import type { Card, SearchStreamEvent } from '@/lib/types';
import { healthRank, useApp } from '@/store/app';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { EmptyState, ErrorState, SkeletonGrid, Spinner } from '@/components/ui/Misc';
import { MediaCard } from '@/components/ui/MediaCard';
import { useSourceLabel } from '@/hooks/useSources';

interface Merged extends Card {
  sources: string[];
  best: string;
}

export function SearchPage() {
  const { q } = useParams();
  const navigate = useNavigate();
  const query = (q ?? '').trim();
  const label = useSourceLabel();

  const queries = useApp((s) => s.queries);
  const addQuery = useApp((s) => s.addQuery);
  const removeQuery = useApp((s) => s.removeQuery);
  const sources = useApp((s) => s.sources);
  const source = useApp((s) => s.source);

  const [input, setInput] = useState(query);
  const [phase, setPhase] = useState<'idle' | 'searching' | 'done' | 'error'>('idle');
  const [tally, setTally] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [results, setResults] = useState<Array<{ source: string; items: Card[]; error?: string }> | null>(null);
  const [version, setVersion] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setInput(query), [query]);

  useEffect(() => {
    if (!query) {
      setResults(null);
      setPhase('idle');
      return;
    }
    addQuery(query);
    const ac = new AbortController();
    setResults([]);
    setTally({ done: 0, total: 0 });
    setError('');
    setPhase('searching');

    // 每个源独立落地：谁先回来先显示谁，不等最慢的那个
    const land = (source: string, items: Card[], err?: string) => {
      if (ac.signal.aborted) return;
      setResults((prev) => {
        const next = (prev ?? []).filter((r) => r.source !== source);
        next.push({ source, items, error: err });
        return next;
      });
    };

    const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    const slowKeys: string[] = [];

    const onEvent = (ev: SearchStreamEvent) => {
      if (ev.type === 'start') setTally({ done: 0, total: ev.total ?? 0 });
      else if (ev.type === 'source' && ev.source) {
        if (ev.timeout) slowKeys.push(ev.source);
        land(ev.source, ev.items ?? [], ev.error);
        setTally((t) => ({ total: t.total, done: Math.min(t.total || 99, t.done + 1) }));
      }
    };

    const run = async () => {
      try {
        await backend.multiSearchStream(query, { limit: 10 }, onEvent, ac.signal);
      } catch {
        if (ac.signal.aborted) return;
        // 有些代理/网关会把流式响应缓冲掉：退回一次性请求（源结果已在服务端缓存，很快）
        try {
          const res = await backend.multiSearch(query, { limit: 10 }, ac.signal);
          if (ac.signal.aborted) return;
          setResults(res.results ?? []);
          setPhase('done');
        } catch (e2) {
          if (ac.signal.aborted) return;
          setError((e2 as Error).message);
          setPhase('error');
        }
        return;
      }
      if (ac.signal.aborted) return;
      setPhase('done');

      // 有几个源慢到被页面先放下：过一会儿只补搜它们，悄悄并进去，不打断已经看到的结果
      const pending = slowKeys.splice(0);
      if (!pending.length) return;
      await sleep(2500);
      if (ac.signal.aborted) return;
      try {
        await backend.multiSearchStream(
          query,
          { sources: pending.join(','), only: true, deadline: 5000 },
          onEvent,
          ac.signal
        );
      } catch {}
    };
    void run();

    return () => ac.abort();
    // addQuery 是稳定的 store action
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, version]);

  useEffect(() => {
    if (!query) inputRef.current?.focus();
  }, [query]);

  const { merged, dropped } = useMemo<{ merged: Merged[]; dropped: number }>(() => {
    if (!results) return { merged: [], dropped: 0 };
    const groups = new Map<string, { name: string; items: Array<Card & { source: string }> }>();
    for (const group of results) {
      for (const item of group.items ?? []) {
        // 「第二季」和「2」是同一部，别并排占两张卡
        const key = searchKey(item.name);
        if (!key) continue;
        if (!groups.has(key)) groups.set(key, { name: item.name, items: [] });
        groups.get(key)!.items.push({ ...item, source: group.source });
      }
    }

    const rank = (key: string) =>
      healthRank(sources.find((s) => s.key === key)?.health.state ?? 'unknown');

    const list: Merged[] = [];
    for (const g of groups.values()) {
      g.items.sort((a, b) => rank(a.source) - rank(b.source));
      const best = g.items[0];
      list.push({
        ...best,
        name: best.name,
        sources: g.items.map((x) => x.source),
        best: best.source,
      });
    }

    // 多个源都能搜到的更可能是「正主」，再按健康度和名字长度
    list.sort((a, b) => {
      if (b.sources.length !== a.sources.length) return b.sources.length - a.sources.length;
      const dr = rank(a.best) - rank(b.best);
      if (dr) return dr;
      return a.name.length - b.name.length;
    });

    // 源的模糊搜索经常塞一堆不相干的进来（搜「芙莉莲」给你「小马宝莉」）。
    // 名字里不含关键词、又只有一个源能搜到的，基本是噪音，直接扔掉。
    const qk = nameKey(query);
    let dropped = 0;
    const kept = list.filter((m) => {
      // 「带你看《X》」「一口气看完」这类剪辑/解说不是番剧本体
      if (isClipName(m.name)) {
        dropped += 1;
        return false;
      }
      const nk = nameKey(m.name);
      const ok = m.sources.length >= 2 || nk.includes(qk) || qk.includes(nk);
      if (!ok) dropped += 1;
      return ok;
    });
    return { merged: kept, dropped };
  }, [results, sources, query]);

  const loading = phase === 'searching';
  const answered = (results ?? []).length;
  const failed = (results ?? []).filter((r) => r.error).length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = input.trim();
    if (!next) return;
    navigate(`/search/${enc(next)}`);
  };

  if (!query) {
    return (
      <div className="mx-auto max-w-2xl pt-6 sm:pt-12">
        <h1 className="text-center text-[24px] font-bold tracking-tight text-fg sm:text-[28px]">想看什么？</h1>
        <p className="mt-2 text-center text-[13px] text-fg-dim">
          一次搜遍 {sources.filter((s) => s.enabled && !s.danmuOnly).length || '所有'} 个源，同名结果自动合并
        </p>

        <form onSubmit={submit} className="relative mt-7">
          <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-fg-faint" />
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="番剧名、剧场版、角色名…"
            enterKeyHint="search"
            className="h-12 w-full rounded-[3px] border border-line bg-surface py-3 pl-11 pr-28 text-[15px] text-fg outline-none transition-colors placeholder:text-fg-faint focus:border-fg-faint"
          />
          <Button type="submit" variant="primary" className="absolute right-2 top-2 h-10" disabled={!input.trim()}>
            搜索
          </Button>
        </form>

        {queries.length > 0 && (
          <div className="mt-8">
            <p className="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-faint">最近搜过</p>
            <div className="flex flex-wrap gap-2">
              {queries.map((item) => (
                <span
                  key={item}
                  className="group/q inline-flex items-center gap-1 rounded-[3px] border border-line py-1.5 pl-3 pr-1.5 text-[12.5px] text-fg-dim transition-colors hover:border-fg-faint hover:text-fg"
                >
                  <button type="button" onClick={() => navigate(`/search/${enc(item)}`)} className="max-w-[12rem] truncate">
                    {item}
                  </button>
                  <button
                    type="button"
                    aria-label={`删除 ${item}`}
                    onClick={() => removeQuery(item)}
                    className="grid size-5 place-items-center rounded-[2px] text-fg-faint opacity-0 transition-opacity hover:bg-surface-2 hover:text-fg group-hover/q:opacity-100"
                  >
                    <Icon name="close" size={11} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="pb-6">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h1 className="text-[20px] font-bold tracking-tight text-fg">
          搜索：<span className="font-semibold text-fg">{query}</span>
        </h1>
        {merged.length > 0 && (
          <span className="text-[12.5px] text-fg-faint">
            {merged.length} 部 · 来自 {new Set(merged.flatMap((m) => m.sources)).size} 个源
            {dropped > 0 && ` · 已过滤 ${dropped} 个不相关结果`}
          </span>
        )}
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {loading ? (
          <span className="flex items-center gap-2 text-[12.5px] text-fg-dim">
            <Spinner size={14} />
            {tally.done > 0 && tally.total > 0
              ? `${tally.done}/${tally.total} 个源已回应，先看这些…`
              : '正在多个源里同时找…'}
          </span>
        ) : phase === 'error' ? (
          <span className="text-[12.5px] text-bad">{error}</span>
        ) : failed > 0 ? (
          <span className="text-[12.5px] text-fg-faint">
            {failed} 个源没响应，结果可能不全
            {answered > 0 && ` · 已用上 ${answered - failed} 个源`}
          </span>
        ) : null}
        {!loading && (
          <button
            type="button"
            onClick={() => setVersion((v) => v + 1)}
            className="ml-auto flex items-center gap-1 text-[12px] text-fg-faint transition-colors hover:text-fg"
          >
            <Icon name="refresh" size={13} />
            重新搜一次
          </button>
        )}
      </div>

      {loading && merged.length === 0 && <SkeletonGrid count={12} />}

      {phase === 'error' && <ErrorState message={error} onRetry={() => setVersion((v) => v + 1)} />}

      {phase === 'done' && merged.length === 0 && (
        <EmptyState
          icon="search"
          title="没有搜到"
          sub={failed ? '有几个源没响应，可以换个关键词再试' : '换个关键词，或者换个数据源'}
        >
          <Button variant="primary" onClick={() => navigate('/search')}>
            换个关键词
          </Button>
          <Button variant="ghost" onClick={() => setVersion((v) => v + 1)}>
            再搜一次
          </Button>
        </EmptyState>
      )}

      {merged.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
          {merged.map((item) => (
            <MediaCard
              key={item.sources.join(',') + item.id + item.name}
              item={item}
              source={item.best}
              tag={item.sources.length > 1 ? `${item.sources.length} 个源` : label(item.best)}
            />
          ))}
        </div>
      )}

      {source !== 'auto' && !loading && merged.length > 0 && (
        <p className="mt-6 text-center text-[11.5px] text-fg-faint">
          当前固定了数据源「{label(source)}」，搜索会优先从它开始
        </p>
      )}
    </div>
  );
}
