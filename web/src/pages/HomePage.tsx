import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { backend } from '@/lib/endpoints';
import { cleanName, cn, enc, fmtTime, isPromoItem, metaLine, nameKey, parseRemarks, pct, shortType, validYear } from '@/lib/format';
import type { Card, Category, HomeResponse, Section } from '@/lib/types';
import { useApp } from '@/store/app';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { HealthDot, EmptyState, ErrorState, SectionHead, Skeleton } from '@/components/ui/Misc';
import { MediaCard, shortProgress } from '@/components/ui/MediaCard';
import { Poster } from '@/components/ui/Poster';
import { useSourceLabel } from '@/hooks/useSources';
import { useSourcePanel } from '@/components/layout/SourcePanel';
import { useToast } from '@/components/ui/Toaster';

export function HomePage() {
  const source = useApp((s) => s.source);
  const setBest = useApp((s) => s.setBest);
  const label = useSourceLabel();
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<HomeResponse | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setError('');
    backend
      .home(source, ac.signal)
      .then((res) => {
        if (ac.signal.aborted) return;
        setData(res);
        if (res.source) setBest(res.source);
      })
      .catch((e: Error) => {
        if (ac.signal.aborted) return;
        setError(e.message);
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [source, version, setBest]);

  // 分类入口是「发现」的关键，单独拉一次（失败就不显示，不阻塞首页）
  useEffect(() => {
    const ac = new AbortController();
    backend
      .categories(source, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted) setCats(res.categories ?? []);
      })
      .catch(() => {
        if (!ac.signal.aborted) setCats([]);
      });
    return () => ac.abort();
  }, [source, data?.source]);

  const groups = useMemo(() => {
    // 清掉源塞在首页的推广位（整屏广告海报会被当成「本周精选」）
    const clean = (items: Card[]) => (items ?? []).filter((i) => i.name && i.pic && !isPromoItem(i));
    const sections: Section[] = (data?.sections ?? [])
      .filter((s) => s.key !== '__hero__')
      .map((s) => ({ ...s, items: clean(s.items ?? []) }))
      .filter((s) => s.items.length > 0);

    if (!sections.length) return { hero: [] as Card[], hot: null as Section | null, rows: [] as Section[] };

    // 有的源把首页做成「轮播 + 推荐 + 若干分区」，轮播那栏拿来当大图，推荐那栏拿来当榜
    const carousel = sections.find((s) => /轮播|banner|精选/i.test(s.title) && s.items.length <= 8);
    const hotPool = sections.filter((s) => s !== carousel && /推荐|热门|最新/i.test(s.title));
    const hot = (hotPool.length ? hotPool : sections.filter((s) => s !== carousel)).sort(
      (a, b) => b.items.length - a.items.length
    )[0];

    const others = sections.filter((s) => s !== hot);
    const seen = new Set<string>();
    const dedupe = (list: Card[]) =>
      list.filter((i) => {
        const k = nameKey(i.name);
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      });

    const withDesc = (list: Card[]) => list.filter((i) => i.desc && i.desc !== 'null' && i.desc.length > 18);
    const heroPool = dedupe([
      ...withDesc(carousel?.items ?? []),
      ...withDesc(hot?.items ?? []),
      ...(carousel?.items ?? []),
      ...(hot?.items ?? []),
    ]).slice(0, 6);

    // 源的分区经常是同一批番换个标题重切一遍（guazi 的「动漫热播」「国漫热播」重了 10/12），
    // 所以每栏先去掉前面已经出现过的，剩不到三成的整栏丢掉，免得出现一排只有 2 张海报
    const shownKeys = new Set<string>();
    const kept: Section[] = [];
    const dropped: Card[] = [];
    for (const s of others) {
      const fresh = s.items.filter((i) => !shownKeys.has(nameKey(i.name)));
      if (fresh.length < Math.max(3, Math.ceil(s.items.length * 0.3))) {
        dropped.push(...fresh);
        continue;
      }
      fresh.forEach((i) => shownKeys.add(nameKey(i.name)));
      kept.push({ ...s, items: fresh });
    }

    const big = kept.filter((s) => s.items.length >= 4);
    const small = kept.filter((s) => s.items.length < 4).flatMap((s) => s.items);
    const seenPool = new Set<string>();
    const poolItems = [...small, ...dropped].filter((i) => {
      const k = nameKey(i.name);
      if (!k || seenPool.has(k) || shownKeys.has(k)) return false;
      seenPool.add(k);
      return true;
    });
    const rest = poolItems.length >= 3 ? [...big, { title: '更多推荐', key: '', items: poolItems }] : big;

    return { hero: heroPool, hot: hot ?? null, rows: rest.filter((s) => s.items.length > 0) };
  }, [data]);

  const allItems = useMemo(
    () =>
      (data?.sections ?? [])
        .flatMap((s) => s.items ?? [])
        .filter((i) => i.name && i.pic && !isPromoItem(i)),
    [data]
  );

  return (
    <div className="pb-16">
      <SourceNote data={data} label={label} />

      {loading && <HomeSkeleton />}

      {!loading && error && (
        <ErrorState message={error} onRetry={() => setVersion((v) => v + 1)}>
          <Button variant="ghost" onClick={() => window.location.reload()}>
            刷新页面
          </Button>
        </ErrorState>
      )}

      {!loading && !error && !data?.sections?.length && (
        <EmptyState title="这个源没有返回首页内容" sub="它可能只提供搜索。换个源，或者直接搜片名。">
          <Button variant="primary" onClick={() => setVersion((v) => v + 1)}>
            <Icon name="refresh" size={15} />
            再试一次
          </Button>
        </EmptyState>
      )}

      {!loading && !error && !!data?.sections?.length && (
        <>
          {groups.hero.length > 0 && <Hero items={groups.hero} source={data!.source} />}
          <ContinueRow />
          <div className="mt-10 grid gap-x-10 gap-y-10 lg:grid-cols-[1.55fr_1fr]">
            {groups.hot && <RankBoard section={groups.hot} source={data!.source} pool={allItems} />}
            <Discover cats={cats} pool={allItems} source={data!.source} />
          </div>
          {groups.rows.map((s) => (
            <PosterRow key={s.title + (s.key ?? '')} section={s} source={data!.source} />
          ))}
          <Footer sourcesLabel={label} />
        </>
      )}
    </div>
  );
}

/** 顶部一行「现在用的是哪个源」，被自动切换时给出明确解释 */
function SourceNote({ data, label }: { data: HomeResponse | null; label: (k: string) => string }) {
  const source = useApp((s) => s.source);
  const sources = useApp((s) => s.sources);
  const setSource = useApp((s) => s.setSource);
  const { open } = useSourcePanel();
  const toast = useToast();

  const shown = data?.source ?? '';
  const health = sources.find((s) => s.key === shown)?.health?.state ?? 'unknown';

  return (
    <div className="mb-4 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-faint">
      <HealthDot state={health} />
      <span>
        {data?.switched
          ? `「${label(data.requested || '')}」连不上，已自动切到「${label(shown)}」`
          : source === 'auto'
            ? shown
              ? `数据源 自动选择 ${label(shown)}`
              : '正在挑选可用的源…'
            : `数据源 ${label(shown) || '加载中'}`}
      </span>
      <span className="text-line">/</span>
      {data?.switched ? (
        <button
          type="button"
          className="font-medium text-brand hover:underline"
          onClick={() => {
            setSource(shown);
            toast.show(`以后固定用「${label(shown)}」`, { tone: 'ok' });
          }}
        >
          就用这个源
        </button>
      ) : (
        <button
          type="button"
          className="transition-colors hover:text-fg"
          onClick={() => {
            if (source === 'auto') return open();
            setSource('auto');
            toast.show('已改回自动选源', { tone: 'ok' });
          }}
        >
          {source === 'auto' ? '换个源' : '改回自动'}
        </button>
      )}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div>
      <Skeleton className="h-[clamp(260px,30vw,400px)] w-full rounded-[4px]" />
      <div className="mt-10 grid gap-x-10 gap-y-10 lg:grid-cols-[1.55fr_1fr]">
        <div>
          <Skeleton className="mb-4 h-4 w-24 rounded-[2px]" />
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="mb-2 h-14 w-full rounded-[2px]" />
          ))}
        </div>
        <div>
          <Skeleton className="mb-4 h-4 w-20 rounded-[2px]" />
          <Skeleton className="h-32 w-full rounded-[2px]" />
        </div>
      </div>
      <div className="mt-10 grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i}>
            <Skeleton className="aspect-[2/3] w-full rounded-[3px]" />
            <Skeleton className="mt-2 h-3.5 w-4/5 rounded-[2px]" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── 主视觉：今天的头图 ───────────────────────────── */
function Hero({ items, source }: { items: Card[]; source: string }) {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const show = items.slice(0, 6);

  useEffect(() => {
    if (paused || show.length < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % show.length), 8000);
    return () => window.clearInterval(timer);
  }, [paused, show.length]);

  const item = show[Math.min(index, show.length - 1)];
  if (!item) return null;

  const r = parseRemarks(item.remarks);
  const state = r.episode
    ? `更至 ${r.episode} 集`
    : r.total
      ? `全 ${r.total} 集`
      : r.quality || '';
  const facts = [validYear(item.year), shortType(item.type), state, r.schedule].filter(Boolean);

  const openDetail = () =>
    navigate(`/detail/${enc(source)}/${enc(item.id)}?n=${enc(item.name)}&p=${enc(item.picRaw || '')}`);

  return (
    <section className="animate-fade relative isolate overflow-hidden rounded-[4px] bg-surface">
      <div className="relative h-[clamp(268px,29vw,392px)] w-full">
        <div className="absolute inset-0 z-0 overflow-hidden">
          {item.pic && (
            <div
              key={`${item.id}-bg`}
              className="absolute inset-0 scale-[1.15] bg-cover bg-center blur-[10px]"
              style={{ backgroundImage: `url("${item.pic}")` }}
            />
          )}
          <div className="absolute inset-0 bg-bg/35" />
          <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/85 to-bg/25" />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-bg to-transparent" />
        </div>

        <div className="relative z-10 flex h-full items-center gap-7 px-5 py-6 sm:px-8">
          <button
            key={`${item.id}-poster`}
            type="button"
            onClick={openDetail}
            className="hidden w-[112px] shrink-0 sm:block lg:w-[132px]"
            aria-label={item.name}
          >
            <div className="aspect-[2/3] overflow-hidden rounded-[3px] ring-1 ring-white/15">
              <Poster src={item.pic} name={item.name} eager className="h-full w-full" />
            </div>
          </button>

          <div key={item.id} className="animate-fade min-w-0 flex-1">
            <div className="mb-2 flex items-center gap-2">
              <span className="eyebrow text-brand">本周精选</span>
              <span className="h-px w-8 bg-brand/50" />
            </div>

            <h1 className="line-clamp-2 text-[clamp(22px,2.9vw,38px)] font-bold leading-[1.12] tracking-tight text-fg">
              {cleanName(item.name)}
            </h1>

            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-fg-dim">
              {facts.map((f, i) => (
                <span key={f} className="flex items-center gap-2">
                  {i > 0 && <span className="text-fg-faint/50">·</span>}
                  {f}
                </span>
              ))}
            </p>

            {item.desc && item.desc !== 'null' && (
              <p className="mt-2.5 line-clamp-2 max-w-[46rem] text-[13px] leading-[1.7] text-fg-dim/85 sm:line-clamp-3">
                {item.desc}
              </p>
            )}

            <div className="mt-5 flex items-center gap-2">
              <Button
                variant="primary"
                size="lg"
                onClick={() => navigate(`/watch/${enc(source)}/${enc(item.id)}/0?n=${enc(item.name)}`)}
              >
                <Icon name="play" size={16} />
                立即播放
              </Button>
              <Button variant="ghost" size="lg" onClick={openDetail}>
                详情
              </Button>
            </div>
          </div>
        </div>

        {show.length > 1 && (
          <>
            <div className="absolute bottom-4 left-5 z-10 font-mono text-[11px] tracking-widest text-fg-faint sm:left-8">
              {String(index + 1).padStart(2, '0')} / {String(show.length).padStart(2, '0')}
            </div>
            <div className="absolute bottom-4 right-5 z-10 flex items-center gap-1.5 sm:right-8">
              {show.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`第 ${i + 1} 个推荐`}
                  onClick={() => setIndex(i)}
                  onMouseEnter={() => setPaused(true)}
                  onMouseLeave={() => setPaused(false)}
                  className={cn(
                    'h-[3px] transition-all duration-300',
                    i === index ? 'w-7 bg-brand' : 'w-3.5 bg-fg-faint/40 hover:bg-fg-faint'
                  )}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ── 继续观看 ─────────────────────────────────────── */
function ContinueRow() {
  const history = useApp((s) => s.history);
  const navigate = useNavigate();
  const recent = history.filter((r) => r.name).slice(0, 12);
  if (!recent.length) return null;

  return (
    <section className="mt-8">
      <SectionHead
        eyebrow="继续观看"
        title="上次看到这里"
        extra={
          <Link to="/history" className="text-fg-dim transition-colors hover:text-brand">
            全部记录 →
          </Link>
        }
      />
      <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {recent.map((rec) => (
          <button
            key={rec.source + rec.id + rec.name}
            type="button"
            onClick={() =>
              navigate(`/watch/${enc(rec.source)}/${enc(rec.id)}/${rec.epIndex}?n=${enc(rec.name)}`)
            }
            className="group/ct flex w-[248px] shrink-0 gap-2.5 border border-line bg-surface p-2 text-left transition-colors hover:border-fg-faint sm:w-[272px]"
          >
            <div className="aspect-[2/3] w-[46px] shrink-0 overflow-hidden rounded-[2px]">
              <Poster src={rec.pic} name={rec.name} className="h-full w-full" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-fg group-hover/ct:text-brand">{rec.name}</p>
              <p className="mt-0.5 truncate text-[11px] text-fg-faint">
                {rec.epName || `第 ${rec.epIndex + 1} 集`} · {fmtTime(rec.position)}
              </p>
              <div className="mt-1.5 h-[2px] overflow-hidden bg-line">
                <div className="h-full bg-brand" style={{ width: `${pct(rec.position, rec.duration)}%` }} />
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ── 热播榜：序号 + 小封面 + 进度 ────────────────────── */
function RankBoard({ section, source, pool }: { section: Section; source: string; pool: Card[] }) {
  const navigate = useNavigate();
  const items = section.items.filter((i) => i.name).slice(0, 10);
  const moreTo = section.key && !section.key.startsWith('__') ? `/cat/${enc(section.key)}` : '/cat';

  const random = () => {
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    navigate(`/detail/${enc(source)}/${enc(pick.id)}?n=${enc(pick.name)}&p=${enc(pick.picRaw || '')}`);
  };

  return (
    <section className="min-w-0">
      <SectionHead
        eyebrow="Trending"
        title={section.title || '热播榜'}
        extra={
          <div className="flex items-center gap-3">
            <button type="button" onClick={random} className="text-fg-dim transition-colors hover:text-brand">
              随便看看
            </button>
            <Link to={moreTo} className="text-fg-dim transition-colors hover:text-brand">
              查看全部 →
            </Link>
          </div>
        }
      />
      <ol className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {items.map((item, i) => (
          <li key={item.id + item.name}>
            <Link
              to={`/detail/${enc(source)}/${enc(item.id)}?n=${enc(item.name)}&p=${enc(item.picRaw || '')}`}
              className="group/rk flex items-center gap-3 border-b border-line-soft py-2.5"
            >
              <span
                className={cn(
                  'w-5 shrink-0 text-right font-mono text-[13px] tabular-nums',
                  i < 3 ? 'text-brand' : 'text-fg-faint'
                )}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <div className="aspect-[2/3] w-[34px] shrink-0 overflow-hidden rounded-[2px]">
                <Poster src={item.pic} name={item.name} className="h-full w-full" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-fg transition-colors group-hover/rk:text-brand">
                  {cleanName(item.name)}
                </p>
                <p className="mt-0.5 truncate text-[11.5px] text-fg-faint">{metaLine(item)}</p>
              </div>
              <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-fg-dim">
                {shortProgress(item) || parseRemarks(item.remarks).schedule || ''}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ── 发现：分类入口 + 源信息 ────────────────────────── */
function Discover({ cats, pool, source }: { cats: Category[]; pool: Card[]; source: string }) {
  const navigate = useNavigate();
  const list = cats.filter((c) => c.key);
  if (!list.length) return null;

  const random = () => {
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    navigate(`/detail/${enc(source)}/${enc(pick.id)}?n=${enc(pick.name)}&p=${enc(pick.picRaw || '')}`);
  };

  return (
    <section className="min-w-0">
      <SectionHead eyebrow="Browse" title="按分类找" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
        {list.map((c) => (
          <Link
            key={c.key}
            to={`/cat/${enc(c.key)}`}
            className="group/dc flex h-[54px] items-center justify-between border border-line px-3 transition-colors hover:border-brand hover:bg-surface"
          >
            <span className="truncate text-[13px] font-medium text-fg group-hover/dc:text-brand">
              {c.title || c.name || c.key}
            </span>
            <Icon
              name="chevron-right"
              size={15}
              className="shrink-0 text-fg-faint transition-colors group-hover/dc:text-brand"
            />
          </Link>
        ))}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <Button variant="ghost" size="md" onClick={random} className="flex-1 justify-between">
          <span className="flex items-center gap-1.5">
            <Icon name="sparkle" size={14} />
            随便来一部
          </span>
          <span className="font-mono text-[11px] text-fg-faint">{pool.length}</span>
        </Button>
      </div>

      <p className="mt-3 text-[11.5px] leading-relaxed text-fg-faint">
        剧集来自多个公开接口，播放不通时会自动换源；想看某部番的其它片源，进详情页点「其它片源」。
      </p>
    </section>
  );
}

/* ── 分区网格 ─────────────────────────────────────── */
function PosterRow({ section, source }: { section: Section; source: string }) {
  const moreTo = section.key && !section.key.startsWith('__') ? `/cat/${enc(section.key)}` : '/cat';
  return (
    <section className="mt-11">
      <SectionHead
        title={
          <span className="flex items-baseline gap-2">
            {section.title}
            <span className="font-mono text-[11px] font-normal text-fg-faint">{section.items.length}</span>
          </span>
        }
        extra={
          <Link to={moreTo} className="text-fg-dim transition-colors hover:text-brand">
            查看全部 →
          </Link>
        }
      />
      <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
        {section.items.map((item, i) => (
          <MediaCard key={item.id + item.name} item={item} source={source} eager={i < 6} />
        ))}
      </div>
    </section>
  );
}

function Footer({ sourcesLabel }: { sourcesLabel: (k: string) => string }) {
  const sources = useApp((s) => s.sources);
  const alive = sources.filter((s) => s.enabled !== false);
  return (
    <footer className="mt-16 border-t border-line pt-6 text-[11.5px] leading-relaxed text-fg-faint">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-fg-dim">数据源</span>
        {alive.map((s) => (
          <span key={s.key} className="flex items-center gap-1">
            <HealthDot state={s.health?.state ?? 'unknown'} />
            {sourcesLabel(s.key)}
          </span>
        ))}
      </div>
      <p className="mt-2 max-w-2xl">
        本站不存储任何视频文件，内容均来自第三方公开接口，仅供个人学习与技术研究使用。若你是版权方，请与相应内容提供者联系。
      </p>
    </footer>
  );
}

