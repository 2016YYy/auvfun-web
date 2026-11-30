import { useEffect, useRef, useState } from 'react';
import { cn, fmtTime } from '@/lib/format';
import type { PlayerEngine, PlayerSnapshot } from './engine';
import { DanmakuLayer } from './DanmakuLayer';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Misc';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface VideoStageProps {
  engine: PlayerEngine;
  snap: PlayerSnapshot;
  title: string;
  subtitle: string;
  onExit: () => void;
  panel: 'eps' | 'src' | null;
  onTogglePanel: (tab: 'eps' | 'src') => void;
}

export function VideoStage({ engine, snap, title, subtitle, onExit, panel, onTogglePanel }: VideoStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [idle, setIdle] = useState(false);
  const [menu, setMenu] = useState<'volume' | 'speed' | null>(null);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 768px)').matches);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // 挂 <video>：只挂一次
  useEffect(() => {
    const video = videoRef.current;
    const stage = stageRef.current;
    if (!video || !stage) return;
    engine.attach(video, stage);
  }, [engine]);

  // 控制条自动隐藏
  useEffect(() => {
    if (snap.paused || menu) {
      setIdle(false);
      return;
    }
    let timer = window.setTimeout(() => setIdle(true), 2800);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 2800);
    };
    const stage = stageRef.current;
    stage?.addEventListener('mousemove', wake);
    stage?.addEventListener('touchstart', wake, { passive: true });
    stage?.addEventListener('click', wake);
    return () => {
      window.clearTimeout(timer);
      stage?.removeEventListener('mousemove', wake);
      stage?.removeEventListener('touchstart', wake);
      stage?.removeEventListener('click', wake);
    };
  }, [snap.paused, menu]);

  const onStageClick = () => {
    if (mobile) {
      setIdle((v) => !v);
      return;
    }
    engine.togglePlay();
  };

  const message = snap.message ?? (snap.status === 'idle' ? { title: '正在打开…', spinner: true } : null);
  const showChrome = !idle || snap.paused || menu !== null;

  return (
    <div
      ref={stageRef}
      className={cn(
        'relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black',
        idle && !snap.paused && !menu && 'stage-idle'
      )}
    >
      <video
        ref={videoRef}
        playsInline
        preload="metadata"
        className="h-full w-full object-contain"
        onClick={onStageClick}
        onDoubleClick={() => void engine.toggleFullscreen()}
      />

      <DanmakuLayer items={snap.danmaku} getTime={() => engine.getTime()} enabled={snap.danmakuOn} paused={snap.paused} />

      {/* 顶部：标题 + 面板入口 */}
      <div
        className={cn(
          'stage-chrome absolute inset-x-0 top-0 z-20 flex items-center gap-2 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-2.5 pb-10 pt-2.5 transition-opacity duration-300 sm:px-4',
          !showChrome && 'opacity-0'
        )}
      >
        <Button variant="text" size="icon" onClick={onExit} aria-label="返回" className="text-white/85 hover:text-white">
          <Icon name="back" size={19} />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-medium text-white/95">{title}</p>
          <p className="truncate text-[11px] text-white/50">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => onTogglePanel('src')}
          className={cn(
            'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors',
            panel === 'src' ? 'bg-white/20 text-white' : 'bg-white/10 text-white/80 hover:bg-white/20 hover:text-white'
          )}
        >
          <Icon name="layers" size={14} />
          片源
        </button>
        <button
          type="button"
          onClick={() => onTogglePanel('eps')}
          className={cn(
            'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors',
            panel === 'eps' ? 'bg-white/20 text-white' : 'bg-white/10 text-white/80 hover:bg-white/20 hover:text-white'
          )}
        >
          <Icon name="list" size={14} />
          选集
        </button>
      </div>

      {/* 中间：加载 / 失败 / 提示 */}
      {message && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/55 px-6 backdrop-blur-[2px]">
          <div className="animate-rise max-w-md text-center">
            {message.spinner && (
              <div className="mb-4 flex justify-center">
                <Spinner size={30} className="border-white/20 border-t-white" />
              </div>
            )}
            <p className="text-[14.5px] font-medium text-white">{message.title}</p>
            {message.sub && (
              <p className="mt-2 whitespace-pre-line text-[12px] leading-relaxed text-white/55">{message.sub}</p>
            )}
            {message.actions && message.actions.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {message.actions.map((a) => (
                  <Button
                    key={a.label}
                    size="md"
                    variant={a.variant === 'ghost' ? 'ghost' : 'primary'}
                    onClick={a.onClick}
                    className={a.variant === 'ghost' ? 'text-white' : undefined}
                  >
                    {a.label}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 底部控制条 */}
      <div
        className={cn(
          'stage-chrome absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pb-2.5 pt-12 transition-opacity duration-300 sm:px-4 sm:pb-3',
          !showChrome && 'opacity-0'
        )}
      >
        <div className="flex items-center gap-3">
          <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-white/70">{fmtTime(snap.currentTime)}</span>
          <input
            type="range"
            aria-label="播放进度"
            min={0}
            max={snap.duration || 0}
            step={0.1}
            value={Math.min(snap.currentTime, snap.duration || 0)}
            onChange={(e) => engine.seekTo(Number(e.target.value))}
            className="seek-range h-1.5 flex-1 cursor-pointer"
            style={{ '--seek-p': `${snap.duration ? (snap.currentTime / snap.duration) * 100 : 0}%` } as React.CSSProperties}
          />
          <span className="w-10 shrink-0 text-[11px] tabular-nums text-white/45">{fmtTime(snap.duration)}</span>
        </div>

        <div className="mt-1.5 flex items-center gap-0.5 text-white/85">
          <CtrlBtn label={snap.paused ? '播放 (空格)' : '暂停 (空格)'} onClick={() => engine.togglePlay()}>
            <Icon name={snap.paused ? 'play' : 'pause'} size={20} className={snap.paused ? 'translate-x-[1px]' : ''} />
          </CtrlBtn>
          <CtrlBtn label="上一集 (P)" onClick={() => engine.prev()}>
            <Icon name="prev" size={18} />
          </CtrlBtn>
          <CtrlBtn label="下一集 (N)" onClick={() => engine.next()}>
            <Icon name="next" size={18} />
          </CtrlBtn>

          <div className="relative">
            <CtrlBtn
              label="音量 (M)"
              onClick={() => {
                if (mobile) engine.toggleMute();
                else setMenu((m) => (m === 'volume' ? null : 'volume'));
              }}
            >
              <Icon name={snap.muted || snap.volume === 0 ? 'volume-off' : 'volume'} size={19} />
            </CtrlBtn>
            {menu === 'volume' && (
              <div className="absolute bottom-full left-1/2 mb-2 w-40 -translate-x-1/2 rounded-xl bg-[#12151d]/95 p-3 ring-1 ring-white/10 backdrop-blur-xl">
                <input
                  type="range"
                  aria-label="音量"
                  min={0}
                  max={100}
                  value={Math.round((snap.muted ? 0 : snap.volume) * 100)}
                  onChange={(e) => engine.setVolume(Number(e.target.value) / 100)}
                  className="seek-range h-1.5 w-full cursor-pointer"
                  style={{ '--seek-p': `${(snap.muted ? 0 : snap.volume) * 100}%` } as React.CSSProperties}
                />
              </div>
            )}
          </div>

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => engine.toggleDanmaku()}
            className={cn(
              'rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors',
              snap.danmakuOn ? 'bg-white/15 text-white' : 'text-white/45 hover:text-white/80'
            )}
          >
            弹幕
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenu((m) => (m === 'speed' ? null : 'speed'))}
              className="rounded-full px-2 py-1 text-[11.5px] font-medium text-white/75 transition-colors hover:text-white"
            >
              {snap.speed}x
            </button>
            {menu === 'speed' && (
              <div className="absolute bottom-full right-0 mb-2 w-24 overflow-hidden rounded-xl bg-[#12151d]/95 py-1 ring-1 ring-white/10 backdrop-blur-xl">
                {SPEEDS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => {
                      engine.setSpeed(sp);
                      setMenu(null);
                    }}
                    className={cn(
                      'block w-full px-3 py-1.5 text-left text-[12px] transition-colors hover:bg-white/10',
                      Math.abs(snap.speed - sp) < 0.01 ? 'text-brand-2' : 'text-white/75'
                    )}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            )}
          </div>

          {snap.qualities.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const cur = snap.level;
                const idx = snap.qualities.findIndex((q) => q.i === cur);
                const next = snap.qualities[idx + 1];
                engine.setLevel(next ? next.i : -1);
              }}
              className="rounded-full px-2 py-1 text-[11.5px] font-medium text-white/75 transition-colors hover:text-white"
            >
              {snap.level < 0 ? '自动' : (snap.qualities.find((q) => q.i === snap.level)?.label ?? '自动')}
            </button>
          )}

          <CtrlBtn label="画中画" onClick={() => void engine.togglePip()}>
            <Icon name="pip" size={18} />
          </CtrlBtn>
          <CtrlBtn label="全屏 (F)" onClick={() => void engine.toggleFullscreen()}>
            <Icon name={snap.fullscreen ? 'exitfs' : 'fullscreen'} size={19} />
          </CtrlBtn>
        </div>
      </div>

      {menu && <button type="button" aria-label="关闭菜单" className="absolute inset-0 z-10" onClick={() => setMenu(null)} />}
    </div>
  );
}

function CtrlBtn({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="grid size-9 place-items-center rounded-full transition-colors hover:bg-white/15"
    >
      {children}
    </button>
  );
}
