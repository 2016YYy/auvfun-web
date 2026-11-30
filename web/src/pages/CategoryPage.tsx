import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { backend } from '@/lib/endpoints';
import { cn, enc } from '@/lib/format';
import type { Card, Category, FilterDef } from '@/lib/types';
import { useApp } from '@/store/app';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, SkeletonGrid, Spinner } from '@/components/ui/Misc';
import { MediaCard } from '@/components/ui/MediaCard';
import { useSourcePanel } from '@/components/layout/SourcePanel';

const PAGE_HINT = 30;

export function CategoryPage() {
  const { cat } = useParams();
  const navigate = useNavigate();
  const source = useApp((s) => s.source);
  const setBest = useApp((s) => s.setBest);
  const { open } = useSourcePanel();

  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cats, setCats] = useState<Category[]>([]);
  const [dataSource, setDataSource] = useState('');

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setError('');
    backend
      .categories(source, ac.signal)
      .then((res) => {
        if (ac.signal.aborted) return;
        setCats(res.categories ?? []);
        setDataSource(res.source);
        setBest(res.source);
      })
      .catch((e: Error) => !ac.signal.aborted && setError(e.message))
      .finally(() => !ac.signal.aborted && setLoading(false));
    return () => ac.abort();
  }, [source, version, setBest]);

  return (
    <div className="pb-6">
      <header className="mb-5">
        <h1 className="text-[22px] font-bold tracking-tight text-fg">分类</h1>
        <p className="mt-1 text-[12.5px] text-fg-faint">按类型、地区、年份找番，选完立刻加载</p>
      </header>

      {loading && <SkeletonGrid count={18} />}

      {!loading && error && (
        <ErrorState message={error} onRetry={() => setVersion((v) => v + 1)}>
          <Button variant="ghost" onClick={open}>
            换个源
          </Button>
        </ErrorState>
      )}

      {!loading && !error && !cats.length && (
        <EmptyState title="这个源没有分类页" sub="它只提供首页和搜索。换个源，或者直接搜片名。">
          <Button variant="primary" onClick={open}>
            换个源
          </Button>
          <Button variant="ghost" onClick={() => navigate('/search')}>
            搜索
          </Button>
        </EmptyState>
      )}

      {!loading && !error && cats.length > 0 && (
        <CategoryBrowser key={dataSource + version} cats={cats} source={dataSource} initialCat={cat ?? ''} />
      )}
    </div>
  );
}

function CategoryBrowser({
  cats,
  source,
  initialCat,
}: {
  cats: Category[];
  source: string;
  initialCat: string;
}) {
  const navigate = useNavigate();
  const [active, setActive] = useState<Category>(() => cats.find((c) => c.key === initialCat) ?? cats[0]);
  /** 每个分类各自记住选过的筛选（切回来不会重置） */
  const [picked, setPicked] = useState<Record<string, Record<string, unknown>>>({});

  const filters = useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const f of active?.filters ?? []) {
      if (!Array.isArray(f.value) || !f.value.length) continue;
      out[f.key] = picked[active.key]?.[f.key] ?? f.value[0]?.v;
    }
    return out;
  }, [active, picked]);

  const [items, setItems] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [exhausted, setExhausted] = useState(false);
  const [error, setError] = useState('');

  const page = useRef(1);
  const cursor = useRef(0);
  const flatList = useRef<Card[] | null>(null);
  const reqId = useRef(0);
  const busy = useRef(false);
  const exhaustedRef = useRef(false);
  const sentinel = useRef<HTMLDivElement | null>(null);
  exhaustedRef.current = exhausted;

  const filterDefs = useMemo<FilterDef[]>(
    () => (active?.filters ?? []).filter((f) => f && Array.isArray(f.value) && f.value.length > 0),
    [active]
  );

  const load = useCallback(
    async (reset: boolean) => {
      if (busy.current && !reset) return;
      busy.current = true;
      const id = ++reqId.current;
      setLoading(true);
      setError('');
      if (reset) {
        setItems([]);
        setExhausted(false);
        page.current = 1;
        cursor.current = 0;
      }

      try {
        let batch: Card[] = [];
        if (!active.key) {
          // 没有真分类（源把首页区块当分类）：摊平首页来分页
          if (!flatList.current) {
            const home = await backend.home(source);
            const seen = new Set<string>();
            const flat: Card[] = [];
            for (const sec of home.sections ?? []) {
              for (const it of sec.items) {
                const k = it.id + it.name;
                if (seen.has(k)) continue;
                seen.add(k);
                flat.push(it);
              }
            }
            flatList.current = flat;
          }
          batch = flatList.current.slice(cursor.current, cursor.current + PAGE_HINT);
          cursor.current += PAGE_HINT;
          if (cursor.current >= flatList.current.length) setExhausted(true);
        } else {
          batch = await backend.searchFiltered(source, active.key, filters, page.current);
          page.current += 1;
          if (!batch.length) setExhausted(true);
        }
        if (id !== reqId.current) return;
        setItems((prev) => {
          const next = reset ? batch : [...prev, ...batch];
          const seen = new Set<string>();
          return next.filter((it) => {
            const k = it.id + it.name;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        });
      } catch (e) {
        if (id === reqId.current) {
          setError((e as Error).message);
          setExhausted(true);
        }
      } finally {
        if (id === reqId.current) {
          busy.current = false;
          setLoading(false);
        }
      }
    },
    [active, filters, source]
  );

  // 分类 / 筛选变化就重来一遍
  useEffect(() => {
    void load(true);
  }, [load]);

  // 滚到底自动加载
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !busy.current && !exhaustedRef.current) void load(false);
      },
      { rootMargin: '600px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [load]);

  // 内容不够高时 IO 不会再触发，加载完主动再要一页
  useEffect(() => {
    if (loading || exhausted) return;
    const timer = window.setTimeout(() => {
      const el = sentinel.current;
      if (el && el.getBoundingClientRect().top < window.innerHeight + 400) void load(false);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [loading, exhausted, items, load]);

  const pickCat = (c: Category) => {
    setActive(c);
    navigate(c.key ? `/cat/${enc(c.key)}` : '/cat', { replace: true });
  };

  const setFilter = (key: string, value: unknown) =>
    setPicked((prev) => ({ ...prev, [active.key]: { ...(prev[active.key] ?? {}), [key]: value } }));

  return (
    <div>
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {cats.map((c) => (
          <button
            key={c.key || c.title || c.name}
            type="button"
            onClick={() => pickCat(c)}
            className={cn(
              'shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all',
              c === active
                ? 'brand-gradient text-white shadow-[0_8px_22px_-10px_rgba(124,107,255,0.9)]'
                : 'bg-white/[0.05] text-fg-dim ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.09] hover:text-fg'
            )}
          >
            {c.title || c.name || c.key || '推荐'}
          </button>
        ))}
      </div>

      {filterDefs.length > 0 && (
        <div className="mb-5 space-y-2 rounded-2xl bg-white/[0.025] p-3 ring-1 ring-inset ring-white/[0.06]">
          {filterDefs.map((f) => (
            <div key={f.key} className="flex items-start gap-3">
              <div className="w-11 shrink-0 pt-1 text-[11.5px] text-fg-faint">{f.name || f.key}</div>
              <div className="flex flex-wrap gap-1.5">
                {f.value.map((o) => {
                  const on = String(filters[f.key]) === String(o.v);
                  return (
                    <button
                      key={String(o.v)}
                      type="button"
                      onClick={() => setFilter(f.key, o.v)}
                      className={cn(
                        'rounded-lg px-2.5 py-1 text-[12px] transition-colors',
                        on
                          ? 'bg-brand/20 text-[#d5cfff] ring-1 ring-inset ring-brand/35'
                          : 'text-fg-dim hover:bg-white/[0.06] hover:text-fg'
                      )}
                    >
                      {o.n || String(o.v)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {error && items.length === 0 && <ErrorState message={error} onRetry={() => void load(true)} />}

      {items.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
          {items.map((item) => (
            <MediaCard key={item.id + item.name} item={item} source={source} />
          ))}
        </div>
      )}

      {loading && (
        <div className={items.length ? 'mt-6 flex justify-center py-6' : ''}>
          {items.length ? <Spinner /> : <SkeletonGrid count={12} />}
        </div>
      )}

      <div ref={sentinel} className="h-px" />

      {!loading && !error && items.length > 0 && (
        <div className="mt-8 text-center">
          {exhausted ? (
            <p className="text-[12px] text-fg-faint">— 到底了 —</p>
          ) : (
            <Button variant="ghost" onClick={() => void load(false)}>
              加载更多
            </Button>
          )}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <EmptyState title="这个分类下还没有内容" sub="换个分类或筛选条件试试" />
      )}
    </div>
  );
}
