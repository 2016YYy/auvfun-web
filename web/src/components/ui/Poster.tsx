import { useMemo, useState } from 'react';
import { cn } from '@/lib/format';

const hashHue = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
};

interface PosterProps {
  src?: string;
  name: string;
  className?: string;
  imgClassName?: string;
  /** 首帧不淡入，用于首屏主视觉 */
  eager?: boolean;
}

/** 海报：加载中 / 失败都有体面兜底，不留白块 */
export function Poster({ src, name, className, imgClassName, eager }: PosterProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const hue = useMemo(() => hashHue(name || '?'), [name]);

  return (
    <div className={cn('relative overflow-hidden bg-surface-2', className)}>
      {(!loaded || failed) && (
        <div
          className="absolute inset-0 grid place-items-center"
          style={{
            background: `radial-gradient(120% 90% at 20% 0%, hsl(${hue} 46% 26%) 0%, hsl(${(hue + 40) % 360} 34% 14%) 55%, #101219 100%)`,
          }}
        >
          <span className="select-none text-[clamp(18px,22%,44px)] font-black text-white/25">
            {(name || '?').slice(0, 1)}
          </span>
        </div>
      )}
      {src && !failed && (
        <img
          src={src}
          alt={name}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn(
            'relative h-full w-full object-cover transition-opacity duration-500',
            loaded ? 'opacity-100' : 'opacity-0',
            imgClassName
          )}
        />
      )}
    </div>
  );
}
