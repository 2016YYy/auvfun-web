import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Card } from '@/lib/types';
import { cleanName, cn, enc, metaLine, parseRemarks, validScore } from '@/lib/format';
import { Poster } from './Poster';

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

/** 卡片底部的进度角标，短到能塞进 100px 宽的卡片 */
export function shortProgress(item: Card) {
  const r = parseRemarks(item.remarks);
  if (r.episode && r.total) return `${r.episode}/${r.total}`;
  if (r.episode) return `更 ${r.episode}`;
  if (r.total) return `全 ${r.total}`;
  if (r.quality) return r.quality;
  return '';
}

export function MediaCard({ item, source, tag, progress, onOpen, className, eager, children }: MediaCardProps) {
  const navigate = useNavigate();
  const src = source || item.source || '';
  const chip = shortProgress(item);
  const score = validScore(item.score) || parseRemarks(item.remarks).score || '';
  const meta = metaLine(item);

  const open = () => {
    if (onOpen) return onOpen();
    const q = item.name ? `?n=${enc(item.name)}&p=${enc(item.picRaw || '')}` : '';
    navigate(`/detail/${enc(src)}/${enc(item.id)}${q}`);
  };

  return (
    <div className={cn('group/card relative', className)}>
      <button type="button" onClick={open} aria-label={item.name} className="block w-full text-left">
        <div className="relative aspect-[2/3] overflow-hidden rounded-[3px] bg-surface ring-1 ring-line/90 transition-[box-shadow,transform] duration-200 group-hover/card:ring-brand">
          <Poster
            src={item.pic}
            name={item.name}
            eager={eager}
            className="h-full w-full"
            imgClassName="transition-transform duration-500 group-hover/card:scale-[1.035]"
          />

          {/* 进度角标：动画观众真正关心的信息 */}
          {chip && (
            <span className="absolute bottom-1.5 left-1.5 rounded-[2px] bg-black/72 px-1.5 py-[1px] text-[10.5px] font-semibold leading-4 tracking-wide text-white/95 backdrop-blur-[1px]">
              {chip}
            </span>
          )}

          {score && (
            <span className="absolute right-1.5 top-1.5 rounded-[2px] bg-black/72 px-1.5 py-[1px] text-[10.5px] font-semibold leading-4 text-warn backdrop-blur-[1px]">
              {score}
            </span>
          )}

          {tag && (
            <span className="absolute left-1.5 top-1.5 max-w-[calc(100%-3rem)] truncate rounded-[2px] bg-brand px-1.5 py-[1px] text-[10.5px] font-semibold leading-4 text-[#14181c]">
              {tag}
            </span>
          )}

          {typeof progress === 'number' && progress > 0.5 && (
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-black/50">
              <div className="h-full bg-brand" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
            </div>
          )}
        </div>

        <h3 className="mt-2 line-clamp-1 text-[13px] font-medium leading-snug text-fg/90 transition-colors group-hover/card:text-brand">
          {cleanName(item.name)}
        </h3>
        {meta && <p className="mt-0.5 truncate text-[11.5px] text-fg-faint">{meta}</p>}
      </button>
      {children}
    </div>
  );
}
