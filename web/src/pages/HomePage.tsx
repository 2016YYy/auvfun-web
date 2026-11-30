import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { backend } from '@/lib/endpoints';
import { cardSubtitle, cn, enc, fmtTime, pct, validScore } from '@/lib/format';
import type { Card, HomeResponse, Section } from '@/lib/types';
import { useApp } from '@/store/app';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { HealthDot, EmptyState, ErrorState, SectionTitle, Skeleton } from '@/components/ui/Misc';
import { MediaCard } from '@/components/ui/MediaCard';
import { useSourceLabel } from '@/hooks/useSources';
import { useSourcePanel } from '@/components/layout/SourcePanel';
import { useToast } from '@/components/ui/Toaster';

export function HomePage() {
  const source = useApp((s) => s.source);
  const setBest = useApp((s) => s.setBest);
  const label = useSourceLabel();
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<HomeResponse | null>(null);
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

  const sections = data?.sections ?? [];
  const { hero, rest } = useMemo(() => {
    if (!sections.length) return { hero: null as Section | null, rest: [] as Section[] };
    const first =
      sections.find((s) => s.title && /推荐|热门|最新|banner|精选/i.test(s.title)) ?? sections[0];
    return { hero: first, rest: sections.filter((s) => s !== first) };
  }, [sections]);

  return (
    <div className="pb-6">
      <SourceNote data={data} label={label} />

      {loading && <HomeSkeleton />}

      {!loading && error && (
        <ErrorState message={error} onRetry={() => setVersion((v) => v + 1)}>
          <Button variant="ghost" onClick={() => window.location.reload()}>
            刷新页面
          </Button>
        </ErrorState>
      )}

      {!loading && !error && !sections.length && (
        <EmptyState
          title="这个源没有返回首页内容"
          sub="它可能只提供搜索。换个源，或者直接搜片名。"
        >
          <Button variant="primary" onClick={() => setVersion((v) => v + 1)}>
            <Icon name="refresh" size={16} />
            再试一次
          </Button>
        </EmptyState>
      )}

      {!loading && !error && sections.length > 0 && (
        <>
          <ContinueRow />
          {hero && <Hero items={hero.items.filter((i) => i.name)} source={data!.source} />}
          {rest.map((s) => (
            <SectionRow key={s.title + (s.key ?? '')} section={s} source={data!.source} />
          ))}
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
    <div className="mb-3.5 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-fg-dim">
      <HealthDot state={health} />
      <span>
        {data?.switched
          ? `「${label(data.requested || '')}」现在连不上，已自动切到「${label(shown)}」`
          : source === 'auto'
            ? shown
              ? `自动选用「${label(shown)}」`
              : '正在挑选可用的源…'
            : shown
              ? `当前数据源：${label(shown)}`
              : '加载中…'}
      </span>
      {data?.switched ? (
        <button
          type="button"
          className="font-medium text-brand-2 hover:underline"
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
          className="text-fg-faint transition-colors hover:text-fg"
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
      <Skeleton className="h-[clamp(320px,36vw,460px)] w-full rounded-[26px]" />
      {[0, 1].map((i) => (
        <div key={i} className="mt-8">
          <Skeleton className="mb-4 h-4 w-28 rounded-md" />
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 7 }).map((_, j) => (
              <div key={j} className="w-[132px] shrink-0 sm:w-[152px]">
                <Skeleton className="aspect-[2/3] w-full" />
                <Skeleton className="mt-2.5 h-3.5 w-4/5 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Hero({ items, source }: { items: Card[]; source: string }) {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const show = items.slice(0, 6);
  const item = show[Math.min(index, show.length - 1)];

  useEffect(() => {
    if (paused || show.length < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % show.length), 7000);
    return () => window.clearInterval(timer);
  }, [paused, show.length]);

  if (!item) return null;
  const openDetail = () =>
    navigate(`/detail/${enc(source)}/${enc(item.id)}?n=${enc(item.name)}&p=${enc(item.picRaw || '')}`);

  return (
    <section
      className="animate-rise relative isolate mt-1 overflow-hidden rounded-[26px] ring-1 ring-white/10"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="relative h-[clamp(288px,27vw,368px)] w-full">
        <div className="absolute inset-0 overflow-hidden">
          {item.pic && (
            <div
              key={item.id + '-bg'}
              className="absolute inset-0 scale-[1.7] bg-cover bg-center opacity-95 blur-2xl saturate-125 transition-opacity duration-700"
              style={{ backgroundImage: `url("${item.pic}")` }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#07080b] from-[16%] via-[#07080b]/80 via-[44%] to-[#07080b]/10" />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#07080b] to-transparent" />
          <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#07080b]/50 to-transparent" />
        </div>

        <div className="relative flex h-full items-center gap-6 px-5 py-6 sm:gap-8 sm:px-9">
          <button
            key={item.id + '-poster'}
            type="button"
            onClick={openDetail}
            className="animate-rise group hidden shrink-0 sm:block"
            aria-label={item.name}
          >
            <div className="relative aspect-[2/3] w-[136px] overflow-hidden rounded-2xl ring-1 ring-white/20 shadow-[0_26px_60px_-22px_rgba(0,0,0,1)] transition-transform duration-500 group-hover:scale-[1.03] lg:w-[156px]">
              {item.pic ? (
                <img src={item.pic} alt={item.name} className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full w-full place-items-center bg-surface-2 text-3xl text-white/20">
                  {item.name.slice(0, 1)}
                </div>
              )}
            </div>
          </button>

          <div key={item.id} className="animate-rise min-w-0 flex-1">
            <div className="mb-2.5 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-full bg-white/10 px-2 py-0.5 font-medium text-white/85 ring-1 ring-inset ring-white/15">
                本周推荐
              </span>
              {validScore(item.score) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-warn/15 px-2 py-0.5 font-semibold text-warn ring-1 ring-inset ring-warn/25">
                  <Icon name="star" size={11} />
                  {validScore(item.score)}
                </span>
              )}
              {item.remarks && <span className="text-white/55">{item.remarks}</span>}
            </div>

            <h1 className="text-gradient line-clamp-2 text-[clamp(22px,3.2vw,42px)] font-black leading-[1.08] tracking-tight">
              {item.name}
            </h1>

            <p className="mt-2 text-[12.5px] text-white/55">{cardSubtitle(item)}</p>

            {item.desc && item.desc !== 'null' && (
              <p className="mt-3 line-clamp-2 max-w-xl text-[13px] leading-relaxed text-white/55 sm:line-clamp-3">
                {item.desc}
              </p>
            )}

            <div className="mt-5 flex items-center gap-2.5">
              <Button
                variant="primary"
                size="lg"
                onClick={() => navigate(`/watch/${enc(source)}/${enc(item.id)}/0?n=${enc(item.name)}`)}
              >
                <Icon name="play" size={18} />
                立即播放
              </Button>
              <Button variant="ghost" size="lg" onClick={openDetail} className="text-white">
                详情
              </Button>
            </div>
          </div>
        </div>

        {show.length > 1 && (
          <div className="absolute bottom-4 right-5 flex items-center gap-1.5 sm:right-9">
            {show.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`第 ${i + 1} 个推荐`}
                onClick={() => setIndex(i)}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-300',
                  i === index ? 'w-6 brand-gradient' : 'w-1.5 bg-white/25 hover:bg-white/45'
                )}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function ContinueRow() {
  const history = useApp((s) => s.history);
  const navigate = useNavigate();
  const recent = history.filter((r) => r.name).slice(0, 12);
  if (!recent.length) return null;

  return (
    <section className="mb-7">
      <SectionTitle
        title="继续观看"
        extra={
          <Link to="/history" className="flex items-center gap-0.5 text-[12.5px] text-fg-dim hover:text-fg">
            全部
            <Icon name="chevron-right" size={14} />
          </Link>
        }
      />
      <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:gap-4 md:mx-0 md:px-0">
        {recent.map((rec) => (
          <button
            key={rec.source + rec.id + rec.name}
            type="button"
            onClick={() =>
              navigate(`/watch/${enc(rec.source)}/${enc(rec.id)}/${rec.epIndex}?n=${enc(rec.name)}`)
            }
            className="group/ct flex w-[232px] shrink-0 items-center gap-2.5 rounded-2xl bg-white/[0.035] p-2 text-left ring-1 ring-inset ring-white/[0.06] transition-all hover:bg-white/[0.07] hover:ring-white/15 sm:w-[268px]"
          >
            <div className="relative aspect-[2/3] w-[52px] shrink-0 overflow-hidden rounded-xl bg-surface-2">
              {rec.pic ? (
                <img src={rec.pic} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <div className="grid h-full place-items-center text-sm text-white/20">{rec.name.slice(0, 1)}</div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-fg">{rec.name}</p>
              <p className="mt-0.5 truncate text-[11px] text-fg-faint">
                {rec.epName || `第 ${rec.epIndex + 1} 集`} · {fmtTime(rec.position)}
              </p>
              <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full brand-gradient"
                  style={{ width: `${pct(rec.position, rec.duration)}%` }}
                />
              </div>
            </div>
            <span className="mr-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-white opacity-0 transition-opacity group-hover/ct:opacity-100">
              <Icon name="play" size={14} className="translate-x-[1px]" />
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function SectionRow({ section, source }: { section: Section; source: string }) {
  const moreTo = section.key && !section.key.startsWith('__') ? `/cat/${enc(section.key)}` : '/cat';
  return (
    <section className="mt-8 first:mt-0">
      <SectionTitle
        title={section.title}
        extra={
          <Link
            to={moreTo}
            className="flex items-center gap-0.5 text-[12.5px] text-fg-dim transition-colors hover:text-fg"
          >
            查看全部
            <Icon name="chevron-right" size={14} />
          </Link>
        }
      />
      <div className="no-scrollbar -mx-4 flex snap-x gap-3.5 overflow-x-auto px-4 pb-1 sm:gap-4 md:mx-0 md:px-0">
        {section.items.map((item, i) => (
          <MediaCard
            key={item.id + item.name}
            item={item}
            source={source}
            eager={i < 4}
            className="w-[132px] shrink-0 snap-start sm:w-[152px] md:w-[164px]"
          />
        ))}
      </div>
    </section>
  );
}
