import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '@/lib/endpoints';
import { dec, enc } from '@/lib/format';
import type { Detail } from '@/lib/types';
import { useApp } from '@/store/app';
import { PlayerEngine } from '@/player/engine';
import { VideoStage } from '@/player/VideoStage';
import { PlayerPanel } from '@/player/PlayerPanel';
import { Button } from '@/components/ui/Button';
import { useSourceLabel } from '@/hooks/useSources';
import { useToast } from '@/components/ui/Toaster';

export function WatchPage() {
  const { source: sourceParam, id, index } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const label = useSourceLabel();
  const toast = useToast();
  const memoFor = useApp((s) => s.memoFor);
  const rememberSource = useApp((s) => s.rememberSource);

  const engineRef = useRef<PlayerEngine | null>(null);
  if (!engineRef.current) engineRef.current = new PlayerEngine();
  const engine = engineRef.current;

  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);

  const [resolved, setResolved] = useState<{ source: string; detail: Detail } | null>(null);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<'eps' | 'src' | null>(() =>
    window.matchMedia('(min-width: 1024px)').matches ? 'eps' : null
  );

  const hint = dec(search.get('n') ?? '');
  const epIndex = Math.max(0, Number(index) || 0);

  // 打开哪部番：优先上次能播的源，其次路由里的源
  useEffect(() => {
    let alive = true;
    setError('');
    const tries: Array<{ source: string; id: string }> = [];
    const memo = hint ? memoFor(hint) : undefined;
    if (memo?.source && memo.id) tries.push({ source: memo.source, id: memo.id });
    if (sourceParam && id) tries.push({ source: dec(sourceParam), id: dec(id) });

    (async () => {
      for (const t of tries) {
        try {
          const detail = await backend.detail(t.source, t.id);
          if (!alive) return;
          if (!detail.episodes.length) continue;
          setResolved({ source: t.source, detail });
          rememberSource(detail.name, t.source, detail.id);
          return;
        } catch {
          /* 试下一个 */
        }
      }
      if (alive) setError('这部剧现在打不开，可能是源站的问题');
    })();

    return () => {
      alive = false;
    };
  }, [sourceParam, id, hint, memoFor, rememberSource]);

  // 拿到详情就开播
  useEffect(() => {
    if (!resolved) return;
    engine.open(resolved.source, resolved.detail, epIndex);
  }, [engine, resolved, epIndex]);

  // 引擎 → 路由 / 面板
  useEffect(() => {
    engine.panelHandler = (tab) => setPanel(tab);
    engine.exitHandler = () => {
      const d = engine.current.detail;
      if (d) navigate(`/detail/${enc(engine.current.source)}/${enc(d.id)}?n=${enc(d.name)}`, { replace: true });
      else navigate(-1);
    };
    return () => {
      engine.panelHandler = null;
      engine.exitHandler = null;
    };
  }, [engine, navigate]);

  // 引擎的一次性提示 → toast
  const notice = snap.notice;
  useEffect(() => {
    if (!notice) return;
    toast.show(notice.text, { tone: notice.tone });
    engine.clearNotice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice?.id]);

  // 退出时停流
  useEffect(() => () => engine.destroy(), [engine]);

  // 快捷键
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /input|textarea|select/i.test(target.tagName)) return;
      switch (e.key) {
        case ' ':
          e.preventDefault();
          engine.togglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          engine.seekBy(-5);
          break;
        case 'ArrowRight':
          e.preventDefault();
          engine.seekBy(5);
          break;
        case 'ArrowUp':
          e.preventDefault();
          engine.setVolume(Math.min(1, (engine.current.volume || 0) + 0.05));
          break;
        case 'ArrowDown':
          e.preventDefault();
          engine.setVolume(Math.max(0, (engine.current.volume || 0) - 0.05));
          break;
        case 'f':
        case 'F':
          void engine.toggleFullscreen();
          break;
        case 'm':
        case 'M':
          engine.toggleMute();
          break;
        case 'n':
        case 'N':
          engine.next();
          break;
        case 'p':
        case 'P':
          engine.prev();
          break;
        case 'Escape':
          if (document.fullscreenElement) void document.exitFullscreen();
          else if (panel) setPanel(null);
          else engine.exitHandler?.();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, panel]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  const detail = snap.detail;
  const epName = detail?.episodes[snap.epIndex]?.name ?? '';
  const title = detail ? detail.name : '正在打开…';
  const subtitle = detail ? `${label(snap.source)} · ${epName}` : hint;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black md:flex-row">
      <VideoStage
        engine={engine}
        snap={snap}
        title={title}
        subtitle={subtitle}
        panel={panel}
        onExit={() => engine.exitHandler?.()}
        onTogglePanel={(tab) => setPanel((cur) => (cur === tab ? null : tab))}
      />

      {panel && (
        <>
          <aside className="hidden w-[336px] shrink-0 border-l border-white/[0.07] md:block">
            <PlayerPanel engine={engine} snap={snap} tab={panel} onTab={setPanel} onClose={() => setPanel(null)} />
          </aside>

          <div className="fixed inset-0 z-40 md:hidden">
            <button
              type="button"
              aria-label="关闭面板"
              className="absolute inset-0 bg-black/55 animate-fade"
              onClick={() => setPanel(null)}
            />
            <div className="animate-[sheetUp_.26s_cubic-bezier(.22,1,.36,1)] absolute inset-x-0 bottom-0 h-[68vh] overflow-hidden rounded-t-[22px] border-t border-white/12 bg-[#0c0f16] shadow-[0_-24px_70px_-16px_rgba(0,0,0,0.95)]">
              <div className="pointer-events-none absolute left-1/2 top-2 z-10 h-1 w-9 -translate-x-1/2 rounded-full bg-white/25" />
              <PlayerPanel engine={engine} snap={snap} tab={panel} onTab={setPanel} onClose={() => setPanel(null)} />
            </div>
          </div>
        </>
      )}

      {error && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/80 px-6 backdrop-blur">
          <div className="max-w-sm text-center">
            <p className="text-[15px] font-medium text-white">{error}</p>
            <p className="mt-2 text-[12.5px] text-white/50">可以回到详情页换个源，或者再试一次</p>
            <div className="mt-5 flex justify-center gap-2">
              <Button
                variant="primary"
                onClick={() =>
                  navigate(
                    sourceParam && id ? `/detail/${enc(sourceParam)}/${enc(id)}${hint ? `?n=${enc(hint)}` : ''}` : '/'
                  )
                }
              >
                回到详情
              </Button>
              <Button variant="ghost" className="text-white" onClick={() => window.location.reload()}>
                重试
              </Button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
}
