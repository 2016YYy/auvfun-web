import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/format';
import type { PlayerEngine, PlayerSnapshot } from './engine';
import { Icon } from '@/components/ui/Icon';
import { Badge, HealthDot, Spinner } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { useSourceLabel, useHealthOf } from '@/hooks/useSources';
import { useApp } from '@/store/app';
import { nameKey } from '@/lib/format';

const PAGE = 120;

export function PlayerPanel({
  engine,
  snap,
  tab,
  onTab,
  onClose,
}: {
  engine: PlayerEngine;
  snap: PlayerSnapshot;
  tab: 'eps' | 'src';
  onTab: (t: 'eps' | 'src') => void;
  onClose: () => void;
}) {
  const detail = snap.detail;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0a0c11]">
      <div className="flex shrink-0 items-center gap-1 border-b border-white/[0.07] px-2.5 pb-2 pt-4 md:pt-2">
        <TabBtn active={tab === 'eps'} onClick={() => onTab('eps')} icon="list" label="选集" />
        <TabBtn active={tab === 'src'} onClick={() => onTab('src')} icon="layers" label="片源" />
        <div className="flex-1" />
        {detail && (
          <span className="mr-1 truncate text-[11px] text-fg-faint">
            {detail.truncated ? `前 ${detail.episodes.length} 集` : `${detail.episodes.length} 集`}
          </span>
        )}
        <Button variant="text" size="icon-sm" onClick={onClose} aria-label="收起面板" className="md:hidden">
          <Icon name="close" size={15} />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
        {tab === 'eps' ? <EpisodeList engine={engine} snap={snap} /> : <SourceList engine={engine} snap={snap} />}
      </div>
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: 'list' | 'layers';
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors',
        active ? 'bg-white/[0.1] text-fg' : 'text-fg-dim hover:text-fg'
      )}
    >
      <Icon name={icon} size={14} />
      {label}
    </button>
  );
}

function EpisodeList({ engine, snap }: { engine: PlayerEngine; snap: PlayerSnapshot }) {
  const detail = snap.detail;
  const history = useApp((s) => s.history);
  const recordIndex = useMemo(() => {
    const rec = history.find((x) => detail && nameKey(x.name) === nameKey(detail.name));
    return rec?.epIndex;
  }, [history, detail]);

  const total = detail?.episodes.length ?? 0;
  const [start, setStart] = useState(() => Math.floor(snap.epIndex / PAGE) * PAGE);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const next = Math.floor(snap.epIndex / PAGE) * PAGE;
    setStart((cur) => (snap.epIndex >= cur && snap.epIndex < cur + PAGE ? cur : next));
  }, [snap.epIndex]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [snap.epIndex, start]);

  if (!detail) return <Empty text="还没拿到剧集列表" />;
  const pages = Math.ceil(total / PAGE);
  const slice = detail.episodes.slice(start, start + PAGE);

  return (
    <div>
      {pages > 1 && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={start === 0}
            onClick={() => setStart(Math.max(0, start - PAGE))}
            className="grid size-6 place-items-center rounded-md bg-white/[0.05] text-fg-dim disabled:opacity-30"
            aria-label="上一批"
          >
            <Icon name="chevron-left" size={14} />
          </button>
          <select
            value={Math.floor(start / PAGE)}
            onChange={(e) => setStart(Number(e.target.value) * PAGE)}
            className="h-7 flex-1 rounded-md bg-white/[0.05] px-1 text-center text-[11.5px] text-fg-dim outline-none ring-1 ring-inset ring-white/10"
          >
            {Array.from({ length: pages }).map((_, i) => (
              <option key={i} value={i} className="bg-[#12151d]">
                {i * PAGE + 1}-{Math.min(total, (i + 1) * PAGE)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={start + PAGE >= total}
            onClick={() => setStart(start + PAGE)}
            className="grid size-6 place-items-center rounded-md bg-white/[0.05] text-fg-dim disabled:opacity-30"
            aria-label="下一批"
          >
            <Icon name="chevron-right" size={14} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        {slice.map((ep) => {
          const current = ep.index === snap.epIndex;
          const seen = recordIndex !== undefined && ep.index < recordIndex;
          return (
            <button
              key={ep.index}
              ref={current ? activeRef : undefined}
              type="button"
              title={ep.name}
              onClick={() => engine.selectEpisode(ep.index)}
              className={cn(
                'truncate rounded-lg px-1.5 py-2 text-[12px] transition-all',
                current
                  ? 'brand-gradient font-semibold text-white'
                  : seen
                    ? 'bg-white/[0.03] text-fg-faint hover:bg-white/[0.07] hover:text-fg-dim'
                    : 'bg-white/[0.05] text-fg-dim hover:bg-white/[0.1] hover:text-fg'
              )}
            >
              {ep.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SourceList({ engine, snap }: { engine: PlayerEngine; snap: PlayerSnapshot }) {
  const label = useSourceLabel();
  const healthOf = useHealthOf();

  useEffect(() => {
    void engine.loadCandidates();
    // 换了集/换了源，候选集可能不一样，按需重拉
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.epIndex, snap.detail?.id]);

  const cands = snap.candidates ?? [];

  return (
    <div className="space-y-1.5">
      <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/[0.04] px-2.5 py-2 ring-1 ring-inset ring-white/10">
        <HealthDot state={healthOf(snap.source).state} />
        <span className="flex-1 truncate text-[12.5px] text-fg">当前：{label(snap.source)}</span>
        <Badge tone="brand">正在用</Badge>
      </div>

      <p className="px-1 pb-1 text-[11px] text-fg-faint">
        同一部番在其它源上的版本，点一下就换过去（从当前位置接着放）
      </p>

      {snap.candidatesLoading && cands.length === 0 && (
        <div className="flex items-center gap-2 px-2 py-3 text-[12px] text-fg-dim">
          <Spinner size={13} /> 正在其它源里找同名番剧…
        </div>
      )}

      {!snap.candidatesLoading && cands.length === 0 && (
        <p className="px-2 py-6 text-center text-[12px] text-fg-faint">没有找到其它源的同名番剧</p>
      )}

      {cands.map((c) => {
        const same = c.source === snap.source;
        return (
          <button
            key={c.source + c.item.id}
            type="button"
            disabled={same}
            onClick={() => void engine.switchSource(c)}
            className={cn(
              'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors',
              same ? 'bg-white/[0.04] opacity-60' : 'hover:bg-white/[0.07]'
            )}
          >
            <HealthDot state={healthOf(c.source).state} />
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">{label(c.source)}</span>
            {(c.score ?? 1) < 0.85 && (
              <span className="shrink-0 text-[10px] text-warn" title={`相似度 ${Math.round((c.score ?? 0) * 100)}%`}>
                名字不完全一样
              </span>
            )}
            <span className="shrink-0 text-[11px] text-fg-faint">{c.episodeCount} 集</span>
            <Icon name="swap" size={14} className="shrink-0 text-fg-faint" />
          </button>
        );
      })}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-2 py-8 text-center text-[12px] text-fg-faint">{text}</p>;
}
