import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Card } from '@/lib/types';
import { cardSubtitle, cn, enc } from '@/lib/format';
import { Poster } from './Poster';
import { Icon } from './Icon';

interface MediaCardProps {
  item: Card;
  source?: string;
  /** 右上角浮标：来源名 / 「N 个源」 */
  tag?: ReactNode;
  /** 0-100，用于「继续观看」 */
  progress?: number;
  onOpen?: () => void;
  className?: string;
  eager?: boolean;
  children?: ReactNode;
}

export function MediaCard({ item, source, tag, progress, onOpen, className, eager, children }: MediaCardProps) {
  const navigate = useNavigate();
  const src = source || item.source || '';

  const open = () => {
    if (onOpen) return onOpen();
    const q = item.name ? `?n=${enc(item.name)}&p=${enc(item.picRaw || '')}` : '';
    navigate(`/detail/${enc(src)}/${enc(item.id)}${q}`);
  };

  const subtitle = cardSubtitle(item);

  return (
    <div className={cn('group/card relative', className)}>
      <button
        type="button"
        onClick={open}
        aria-label={item.name}
        className="block w-full text-left focus-visible:outline-none"
      >
        <div
          className={cn(
            'relative aspect-[2/3] overflow-hidden rounded-2xl bg-surface-2 ring-1 ring-white/[0.07]',
            'transition-all duration-300 group-hover/card:-translate-y-1.5 group-hover/card:ring-white/20',
            'group-hover/card:shadow-[0_26px_50px_-24px_rgba(0,0,0,0.95)]'
          )}
        >
          <Poster
            src={item.pic}
            name={item.name}
            eager={eager}
            className="h-full w-full"
            imgClassName="transition-transform duration-[600ms] group-hover/card:scale-[1.06]"
          />

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/10 opacity-80" />

          {tag && (
            <div className="absolute left-2 top-2 flex max-w-[calc(100%-1rem)] items-center gap-1">
              <span className="truncate rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] font-medium text-white/90 backdrop-blur-sm ring-1 ring-inset ring-white/15">
                {tag}
              </span>
            </div>
          )}

          {item.remarks && (
            <div className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate text-[11px] font-medium text-white/85 drop-shadow">
              {item.remarks}
            </div>
          )}

          <div className="absolute inset-0 grid place-items-center opacity-0 transition-opacity duration-300 group-hover/card:opacity-100">
            <span className="grid size-11 place-items-center rounded-full bg-white/15 backdrop-blur-md ring-1 ring-white/25">
              <Icon name="play" size={20} className="translate-x-[1px] text-white" />
            </span>
          </div>

          {typeof progress === 'number' && progress > 0.5 && (
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
              <div
                className="h-full brand-gradient"
                style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
              />
            </div>
          )}
        </div>

        <h3 className="mt-2.5 line-clamp-2 text-[13px] font-medium leading-snug text-fg/85 transition-colors group-hover/card:text-fg">
          {item.name}
        </h3>
        {subtitle && <p className="mt-1 truncate text-[11.5px] text-fg-faint">{subtitle}</p>}
      </button>
      {children}
    </div>
  );
}
