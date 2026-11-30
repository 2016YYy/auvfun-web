import { useEffect, useRef } from 'react';
import type { DanmuItem } from '@/lib/types';

const LANE_HEIGHT = 30;

/**
 * 弹幕层：不走 React 渲染（每秒几百条会卡），直接往 DOM 里塞元素，
 * 用 CSS 动画横向飞；暂停时不再补发新弹幕。
 */
export function DanmakuLayer({
  items,
  getTime,
  enabled,
  paused,
}: {
  items: DanmuItem[];
  getTime: () => number;
  enabled: boolean;
  paused: boolean;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const fired = useRef(new Set<number>());
  const lanes = useRef<number[]>([]);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  // 换集 / 关弹幕：清场
  useEffect(() => {
    fired.current.clear();
    lanes.current = [];
    if (layerRef.current) layerRef.current.innerHTML = '';
  }, [items, enabled]);

  useEffect(() => {
    if (!enabled || !items.length) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const layer = layerRef.current;
      if (!layer || pausedRef.current) return;
      const now = getTime();
      const width = layer.clientWidth || 800;

      for (let i = 0; i < items.length; i++) {
        if (fired.current.has(i)) continue;
        const dm = items[i];
        const at = Number(dm.time) || 0;
        if (at > now + 0.2) break; // 已经按时间排好序，后面更晚
        fired.current.add(i);
        if (now - at > 8) continue; // 补播窗口外的不再弹

        const laneCount = Math.max(4, Math.floor(layer.clientHeight / LANE_HEIGHT));
        const free = lanes.current.findIndex((until) => until <= Date.now());
        const lane = free >= 0 ? free : Math.floor(Math.random() * laneCount);
        lanes.current[lane] = Date.now() + 900;

        spawn(layer, dm, lane, width);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [items, enabled, getTime]);

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[60%] overflow-hidden"
    />
  );
}

function spawn(layer: HTMLDivElement, dm: DanmuItem, lane: number, width: number) {
  const el = document.createElement('div');
  el.className = 'dm-item';
  el.textContent = dm.text;
  const color = Number(dm.color);
  if (Number.isFinite(color) && color > 0) {
    el.style.color = '#' + color.toString(16).padStart(6, '0');
  }
  el.style.setProperty('--dm-w', `${width}px`);
  el.style.left = `${width}px`;
  el.style.top = `${8 + lane * LANE_HEIGHT}px`;
  el.style.animationDuration = `${Math.min(14, 6 + String(dm.text).length * 0.18)}s`;
  el.addEventListener('animationend', () => el.remove());
  layer.appendChild(el);
}
