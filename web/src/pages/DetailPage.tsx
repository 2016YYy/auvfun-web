import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '@/lib/endpoints';
import { cn, dec, enc, fmtTime, nameKey, shortType, validScore, validYear } from '@/lib/format';
import type { Candidate, Card, Detail } from '@/lib/types';
import { activeKey, healthRank, useApp } from '@/store/app';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Badge, ErrorState, HealthDot, SectionTitle, Skeleton } from '@/components/ui/Misc';
import { MediaCard } from '@/components/ui/MediaCard';
import { useSourceLabel, useHealthOf } from '@/hooks/useSources';
import { useToast } from '@/components/ui/Toaster';
import { findCandidates } from '@/lib/match';

const EPS_PER_PAGE = 120;

export function DetailPage() {
  const { source: sourceParam, id } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const label = useSourceLabel();
  const toast = useToast();

  const stateSource = useApp((s) => s.source);
  const sources = useApp((s) => s.sources);
  const bestKey = useApp((s) => s.bestKey);
  const rememberSource = useApp((s) => s.rememberSource);
  const memoFor = useApp((s) => s.memoFor);
  const toggleFavorite = useApp((s) => s.toggleFavorite);
  const favs = useApp((s) => s.favs);
  const history = useApp((s) => s.history);

  const titleHint = dec(search.get('n') ?? '');
  const picHint = dec(search.get('p') ?? '');

  // 上次这部番在哪个源能播，就优先去那儿，别再撞一遍坏源
  const effectiveSource = useMemo(() => {
    const requested = dec(sourceParam ?? '');
    const memo = titleHint ? memoFor(titleHint) : undefined;
    const usable = (key: string) => sources.some((s) => s.key === key && s.enabled && !s.danmuOnly);
    if (memo && usable(memo.source) && (!requested || requested === 'auto')) return memo.source;
    if (requested && requested !== 'auto') return requested;
    return activeKey(stateSource, sources, bestKey);
  }, [sourceParam, titleHint, memoFor, sources, stateSource, bestKey]);

  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const redirected = useRef(false);

  // 拉详情
  useEffect(() => {
    if (!effectiveSource || !id) return;
    const ac = new AbortController();
    setLoading(true);
    setError('');
    backend
      .detail(effectiveSource, id, ac.signal)
      .then((d) => {
        if (ac.signal.aborted) return;
        setDetail({ ...d, name: d.name || titleHint || '未知番剧', pic: d.pic || picHint });
      })
      .catch((e: Error) => !ac.signal.aborted && setError(e.message))
      .finally(() => !ac.signal.aborted && setLoading(false));
    return () => ac.abort();
  }, [effectiveSource, id, version, titleHint, picHint]);

  // 只读源（豆瓣那类）没有剧集：自动找能播的源并跳过去
  useEffect(() => {
    if (!detail || detail.episodes.length > 0 || redirected.current) return;
    redirected.current = true;
    let alive = true;
    toast.show('这个源只提供浏览信息，正在找能播的源…', { duration: 2600 });
    findCandidates(detail.name, { exclude: effectiveSource, limit: 6 })
      .then((res) => {
        if (!alive) return;
        const cand = (res.candidates ?? [])
          .filter((c) => (c.score ?? 0) >= 0.75)
          .sort((a, b) => healthRank(sources.find((s) => s.key === a.source)?.health.state ?? 'unknown') - healthRank(sources.find((s) => s.key === b.source)?.health.state ?? 'unknown'))[0];
        if (cand) {
          rememberSource(detail.name, cand.source, cand.item.id);
          navigate(`/detail/${enc(cand.source)}/${enc(cand.item.id)}?n=${enc(detail.name)}`, { replace: true });
          toast.show(`已自动切到「${label(cand.source)}」`, { tone: 'ok' });
        } else {
          redirected.current = false;
        }
      })
      .catch(() => {
        redirected.current = false;
      });
    return () => {
      alive = false;
    };
  }, [detail, effectiveSource, navigate, rememberSource, toast, label, sources]);

  const record = useMemo(() => {
    if (!detail) return undefined;
    return history.find((x) => nameKey(x.name) === nameKey(detail.name));
  }, [history, detail]);

  if (loading) {
    return (
      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <Skeleton className="aspect-[2/3] w-[150px] md:w-full" />
        <div className="space-y-3">
          <Skeleton className="h-8 w-2/3 rounded-lg" />
          <Skeleton className="h-5 w-1/3 rounded-md" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-11 w-56 rounded-full" />
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <ErrorState message={error || '没拿到详情'} onRetry={() => setVersion((v) => v + 1)}>
        <Button variant="ghost" onClick={() => navigate(-1)}>
          返回
        </Button>
      </ErrorState>
    );
  }

  const startIndex = record && record.epIndex < detail.episodes.length ? record.epIndex : 0;
  const faved = favs.some((f) => nameKey(f.name) === nameKey(detail.name));
  const watch = (index: number) =>
    navigate(
      `/watch/${enc(effectiveSource)}/${enc(detail.id)}/${index}?n=${enc(detail.name)}`
    );

  return (
    <article className="relative pb-6">
      <Backdrop pic={detail.pic} />

      <div className="relative flex flex-col gap-6 md:flex-row md:gap-8">
        <div className="shrink-0">
          <div className="aspect-[2/3] w-[132px] overflow-hidden rounded-2xl bg-surface-2 ring-1 ring-white/15 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.95)] sm:w-[168px] md:w-[228px]">
            {detail.pic ? (
              <img src={detail.pic} alt={detail.name} className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full place-items-center text-3xl text-white/20">{detail.name.slice(0, 1)}</div>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-[clamp(22px,3vw,34px)] font-black leading-tight tracking-tight text-fg">{detail.name}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {validScore(detail.score) && (
              <Badge tone="warn">
                <Icon name="star" size={11} />
                {validScore(detail.score)}
              </Badge>
            )}
            {validYear(detail.year) && <Badge>{validYear(detail.year)}</Badge>}
            {shortType(detail.type) && <Badge>{shortType(detail.type)}</Badge>}
            {detail.remarks && <Badge>{detail.remarks}</Badge>}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ok/10 px-2 py-0.5 text-[11px] font-medium text-ok ring-1 ring-inset ring-ok/25">
              <HealthDot state={sources.find((s) => s.key === effectiveSource)?.health.state ?? 'unknown'} />
              {label(effectiveSource)}
            </span>
          </div>

          {detail.desc && detail.desc !== 'null' && <Description text={detail.desc} />}

          {record && (
            <p className="mt-4 flex items-center gap-2 text-[12.5px] text-fg-dim">
              <span className="size-1.5 rounded-full bg-brand-2" />
              上次看到 {record.epName || `第 ${record.epIndex + 1} 集`} {fmtTime(record.position)}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Button variant="primary" size="lg" onClick={() => watch(startIndex)}>
              <Icon name="play" size={18} />
              {record ? `继续观看 · ${detail.episodes[startIndex]?.name ?? ''}` : '开始观看'}
            </Button>
            {startIndex > 0 && (
              <Button variant="ghost" size="lg" onClick={() => watch(0)}>
                第一集
              </Button>
            )}
            <Button
              variant="ghost"
              size="lg"
              onClick={() => {
                const added = toggleFavorite({
                  source: effectiveSource,
                  id: detail.id,
                  name: detail.name,
                  pic: detail.pic,
                });
                toast.show(added ? '已加入追番' : '已取消追番', { tone: added ? 'ok' : 'default' });
              }}
              className={cn(faved && 'text-brand-2')}
            >
              <Icon name={faved ? 'check' : 'bookmark'} size={17} />
              {faved ? '已追番' : '追番'}
            </Button>
          </div>

          <SourceStrip
            title={detail.name}
            exclude={effectiveSource}
            current={effectiveSource}
            onPick={(cand) => {
              rememberSource(detail.name, cand.source, cand.item.id);
              navigate(`/detail/${enc(cand.source)}/${enc(cand.item.id)}?n=${enc(cand.item.name)}`);
            }}
          />
        </div>
      </div>

      {detail.episodes.length > 0 ? (
        <EpisodeGrid
          detail={detail}
          startIndex={startIndex}
          recordIndex={record?.epIndex}
          onPlay={watch}
        />
      ) : (
        <p className="mt-10 text-center text-[13px] text-fg-faint">这个源暂时没有提供可播放的剧集</p>
      )}

      <RelatedRow source={effectiveSource} id={detail.id} />
    </article>
  );
}

function Backdrop({ pic }: { pic?: string }) {
  if (!pic) return null;
  return (
    <div className="pointer-events-none absolute -inset-x-4 -top-5 -z-10 h-[360px] overflow-hidden md:h-[420px]">
      <div
        className="absolute inset-0 scale-[1.7] bg-cover bg-center opacity-90 blur-2xl saturate-125"
        style={{ backgroundImage: `url("${pic}")` }}
      />
      <div className="absolute inset-0 bg-gradient-to-r from-bg from-[22%] via-bg/85 via-[42%] to-transparent to-[88%]" />
      <div className="absolute inset-0 bg-gradient-to-b from-bg/25 via-bg/60 to-bg" />
    </div>
  );
}

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 90;
  return (
    <div className="mt-4 max-w-3xl">
      <p
        className={cn(
          'whitespace-pre-line text-[13px] leading-relaxed text-fg-dim',
          !open && long && 'line-clamp-3'
        )}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-1 text-[12px] font-medium text-brand-2 hover:underline"
        >
          {open ? '收起' : '展开简介'}
        </button>
      )}
    </div>
  );
}

/** 「其它片源」：换了源就等于换了一条线路，卡住的时候很有用 */
function SourceStrip({
  title,
  exclude,
  current,
  onPick,
}: {
  title: string;
  exclude: string;
  current: string;
  onPick: (c: Candidate) => void;
}) {
  const label = useSourceLabel();
  const healthOf = useHealthOf();
  const [cands, setCands] = useState<Candidate[] | null>(null);

  useEffect(() => {
    let alive = true;
    setCands(null);
    findCandidates(title, { exclude, limit: 6 })
      .then((res) => alive && setCands(res.candidates ?? []))
      .catch(() => alive && setCands([]));
    return () => {
      alive = false;
    };
  }, [title, exclude]);

  const others = (cands ?? []).filter((c) => c.source !== current);
  if (cands !== null && others.length === 0) return null;

  return (
    <div className="mt-5">
      <p className="mb-2 flex items-center gap-1.5 text-[11.5px] text-fg-faint">
        <Icon name="layers" size={13} />
        其它片源
      </p>
      <div className="flex flex-wrap gap-2">
        {cands === null && (
          <>
            <Skeleton className="h-7 w-24 rounded-full" />
            <Skeleton className="h-7 w-20 rounded-full" />
          </>
        )}
        {others.map((c) => (
          <button
            key={c.source}
            type="button"
            onClick={() => onPick(c)}
            title={`换到「${label(c.source)}」`}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] px-2.5 py-1 text-[12px] text-fg-dim ring-1 ring-inset ring-white/[0.08] transition-all hover:bg-white/[0.1] hover:text-fg"
          >
            <HealthDot state={healthOf(c.source).state} />
            <span className="max-w-[9rem] truncate">{label(c.source)}</span>
            <span className="text-[10.5px] text-fg-faint">{c.episodeCount} 集</span>
            {(c.score ?? 1) < 0.85 && <span className="text-[10.5px] text-warn">名字不完全一样</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function EpisodeGrid({
  detail,
  startIndex,
  recordIndex,
  onPlay,
}: {
  detail: Detail;
  startIndex: number;
  recordIndex?: number;
  onPlay: (index: number) => void;
}) {
  const total = detail.episodes.length;
  const [pageStart, setPageStart] = useState(() => Math.floor(startIndex / EPS_PER_PAGE) * EPS_PER_PAGE);
  useEffect(() => setPageStart(Math.floor(startIndex / EPS_PER_PAGE) * EPS_PER_PAGE), [startIndex]);

  const page = Math.floor(pageStart / EPS_PER_PAGE);
  const pages = Math.ceil(total / EPS_PER_PAGE);
  const slice = detail.episodes.slice(pageStart, pageStart + EPS_PER_PAGE);

  return (
    <section className="mt-9">
      <SectionTitle
        title={
          <>
            选集
            <span className="text-[12px] font-normal text-fg-faint">
              {detail.truncated
                ? `共 ${detail.episodeCount} 集（显示前 ${total} 集）`
                : `共 ${total} 集`}
            </span>
          </>
        }
        extra={
          pages > 1 ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="上一批"
                disabled={page === 0}
                onClick={() => setPageStart(Math.max(0, pageStart - EPS_PER_PAGE))}
                className="grid size-7 place-items-center rounded-lg bg-white/[0.05] text-fg-dim ring-1 ring-inset ring-white/10 transition-colors hover:text-fg disabled:opacity-30"
              >
                <Icon name="chevron-left" size={15} />
              </button>
              <select
                value={page}
                onChange={(e) => setPageStart(Number(e.target.value) * EPS_PER_PAGE)}
                className="h-7 rounded-lg bg-white/[0.05] px-1.5 text-[12px] text-fg-dim outline-none ring-1 ring-inset ring-white/10"
              >
                {Array.from({ length: pages }).map((_, i) => (
                  <option key={i} value={i} className="bg-[#12151d]">
                    {i * EPS_PER_PAGE + 1}-{Math.min(total, (i + 1) * EPS_PER_PAGE)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="下一批"
                disabled={pageStart + EPS_PER_PAGE >= total}
                onClick={() => setPageStart(pageStart + EPS_PER_PAGE)}
                className="grid size-7 place-items-center rounded-lg bg-white/[0.05] text-fg-dim ring-1 ring-inset ring-white/10 transition-colors hover:text-fg disabled:opacity-30"
              >
                <Icon name="chevron-right" size={15} />
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="grid grid-cols-[repeat(auto-fill,minmax(86px,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(96px,1fr))]">
        {slice.map((ep) => {
          const seen = recordIndex !== undefined && ep.index < recordIndex;
          const current = recordIndex === ep.index;
          return (
            <button
              key={ep.index}
              type="button"
              title={ep.name}
              onClick={() => onPlay(ep.index)}
              className={cn(
                'relative truncate rounded-xl px-2 py-2 text-[12.5px] transition-all',
                current
                  ? 'brand-gradient font-semibold text-white shadow-[0_8px_20px_-10px_rgba(124,107,255,0.9)]'
                  : seen
                    ? 'bg-white/[0.04] text-fg-faint ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.08] hover:text-fg-dim'
                    : 'bg-white/[0.05] text-fg-dim ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.1] hover:text-fg'
              )}
            >
              {ep.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function RelatedRow({ source, id }: { source: string; id: string }) {
  const [items, setItems] = useState<Card[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    backend
      .related(source, id, ac.signal)
      .then((list) => !ac.signal.aborted && setItems(dedupeCards(list)))
      .catch(() => undefined);
    return () => ac.abort();
  }, [source, id]);

  if (!items.length) return null;
  return (
    <section className="mt-10">
      <SectionTitle title="相关推荐" />
      <div className="no-scrollbar -mx-4 flex gap-3.5 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {items.slice(0, 14).map((item) => (
          <MediaCard
            key={item.id + item.name}
            item={item}
            source={source}
            className="w-[124px] shrink-0 sm:w-[140px]"
          />
        ))}
      </div>
    </section>
  );
}

function dedupeCards(list: Card[]) {
  const seen = new Set<string>();
  return list.filter((it) => {
    if (!it?.id || seen.has(it.id)) return false;
    seen.add(it.id);
    return true;
  });
}