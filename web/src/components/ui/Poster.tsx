import { useState } from 'react';
import { cn } from '@/lib/format';

interface PosterProps {
  src?: string;
  name: string;
  className?: string;
  imgClassName?: string;
  /** 首帧不淡入，用于首屏主视觉 */
  eager?: boolean;
}

/** 海报：加载中 / 失败都有兜底 —— 纯色底 + 首字，不做花哨渐变 */
export function Poster({ src, name, className, imgClassName, eager }: PosterProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <div className={cn('relative overflow-hidden bg-surface', className)}>
      {(!loaded || failed) && (
        <div className="absolute inset-0 grid place-items-center bg-surface">
          <span className="select-none text-[clamp(16px,20%,38px)] font-bold text-fg-faint/70">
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
            'relative h-full w-full object-cover transition-opacity duration-300',
            loaded ? 'opacity-100' : 'opacity-0',
            imgClassName
          )}
        />
      )}
    </div>
  );
}
