import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { activeKey, healthRank, playableSources, sourceHealth, useApp } from '@/store/app';
import { cn } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Badge, HealthDot, Spinner } from '@/components/ui/Misc';
import { useToast } from '@/components/ui/Toaster';
import { useSourceLabel } from '@/hooks/useSources';

const SourcePanelCtx = createContext<{ open: () => void }>({ open: () => {} });
export const useSourcePanel = () => useContext(SourcePanelCtx);

export function SourcePanelProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const open = useCallback(() => setVisible(true), []);
  const api = useMemo(() => ({ open }), [open]);
  return (
    <SourcePanelCtx.Provider value={api}>
      {children}
      <SourcePanel open={visible} onClose={() => setVisible(false)} />
    </SourcePanelCtx.Provider>
  );
}

function SourcePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { source, setSource, probing, refreshHealth } = useApp();
  const sources = useApp((s) => s.sources);
  const bestKey = useApp((s) => s.bestKey);
  const label = useSourceLabel();
  const toast = useToast();

  const current = activeKey(source, sources, bestKey);
  const usable = playableSources(sources);
  const others = useMemo(
    () => usable.slice().sort((a, b) => healthRank(a.health.state) - healthRank(b.health.state)),
    [usable]
  );
  const okCount = usable.filter((s) => ['ok', 'slow'].includes(s.health.state)).length;

  if (!open) return null;

  const detect = async () => {
    toast.show('正在检测各个源…', { duration: 1600 });
    try {
      const n = await refreshHealth();
      toast.show(`检测完成：${n}/${usable.length} 个源可用`, { tone: n ? 'ok' : 'warn' });
    } catch (e) {
      toast.show('检测失败：' + (e as Error).message, { tone: 'bad' });
    }
  };

  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-label="选择数据源">
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[3px] animate-fade"
      />

      <div
        className={cn(
          'absolute bottom-0 left-0 right-0 max-h-[82vh] overflow-hidden rounded-t-3xl border border-white/10 bg-[#0b0e15]/97 shadow-[0_-30px_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-2xl',
          'sm:bottom-auto sm:left-auto sm:right-4 sm:top-[4.6rem] sm:w-[392px] sm:max-h-[76vh] sm:rounded-2xl',
          'animate-[sheetUp_.26s_cubic-bezier(.22,1,.36,1)] sm:animate-rise'
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-4 py-3.5">
          <div>
            <p className="text-[14.5px] font-semibold text-fg">数据源</p>
            <p className="mt-0.5 text-[11.5px] text-fg-faint">
              {probing ? '正在后台探活，结果会实时更新' : `${okCount}/${usable.length} 个源当前可用`}
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={detect} disabled={probing}>
            {probing ? <Spinner size={13} /> : <Icon name="refresh" size={14} />}
            {probing ? '检测中' : '重新检测'}
          </Button>
        </div>

        <div className="max-h-[calc(82vh-7.5rem)] space-y-0.5 overflow-y-auto px-2 py-2 sm:max-h-[calc(76vh-7.5rem)]">
          <button
            type="button"
            onClick={() => {
              setSource('auto');
              onClose();
              toast.show('已切回自动选源', { tone: 'ok' });
            }}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-colors',
              source === 'auto' ? 'bg-brand/12 ring-1 ring-inset ring-brand/25' : 'hover:bg-white/[0.05]'
            )}
          >
            <Icon name="sparkle" size={15} className="text-brand-2" />
            <span className="flex-1 text-[13.5px] font-medium text-fg">自动选择</span>
            <span className="max-w-[46%] truncate text-[11px] text-fg-faint">当前 {label(current)}</span>
            {source === 'auto' && <Icon name="check" size={15} className="text-brand-2" />}
          </button>

          <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-fg-faint/80">
            全部片源
          </div>

          {others.map((s) => {
            const health = sourceHealth(sources, s.key);
            const active = source === s.key;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => {
                  setSource(s.key);
                  onClose();
                  if (health.state === 'fail') {
                    toast.show(`「${label(s.key)}」现在连不上，播的时候可能还会自动跳走`, { tone: 'warn' });
                  } else {
                    toast.show(`已切到「${label(s.key)}」`, { tone: 'ok' });
                  }
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-colors',
                  active ? 'bg-white/[0.08] ring-1 ring-inset ring-white/15' : 'hover:bg-white/[0.05]'
                )}
              >
                <HealthDot state={health.state} pulse={probing && health.state === 'unknown'} />
                <span className="flex-1 truncate text-[13.5px] text-fg">{label(s.key)}</span>
                {health.caps?.play === false && <Badge>只读</Badge>}
                {health.state === 'fail' && <Badge tone="bad">不可用</Badge>}
                {health.state === 'weak' && <Badge tone="warn">内容少</Badge>}
                {health.state === 'unknown' && <Badge>未检测</Badge>}
                {health.ms ? (
                  <span className="w-9 text-right text-[11px] tabular-nums text-fg-faint">
                    {(health.ms / 1000).toFixed(1)}s
                  </span>
                ) : null}
                {active && <Icon name="check" size={15} className="text-fg" />}
              </button>
            );
          })}

          {!others.length && (
            <p className="px-3 py-8 text-center text-[12.5px] text-fg-faint">还没有拿到源列表，稍等一会儿</p>
          )}
        </div>

        <div className="border-t border-white/[0.07] px-4 py-2.5 text-[11px] leading-relaxed text-fg-faint">
          播放时会自己按健康度换源；这里手动选只是「优先用哪个」。
        </div>
      </div>
    </div>
  );
}
