import type { ReactNode } from 'react';
import { cn } from '@/lib/format';
import type { HealthState } from '@/lib/types';
import { Icon } from './Icon';
import { Button } from './Button';

const DOT: Record<HealthState, string> = {
  ok: 'bg-ok text-ok',
  slow: 'bg-warn text-warn',
  weak: 'bg-fg-faint text-fg-faint',
  fail: 'bg-bad text-bad',
  unknown: 'bg-fg-faint/50 text-fg-faint/50',
};

export const HEALTH_TEXT: Record<HealthState, string> = {
  ok: '正常',
  slow: '偏慢',
  weak: '内容少',
  fail: '连不上',
  unknown: '未检测',
};

export function HealthDot({
  state,
  pulse,
  className,
}: {
  state: HealthState;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-block size-[7px] shrink-0 rounded-full',
        DOT[state] ?? DOT.unknown,
        pulse && 'animate-pulse-dot',
        className
      )}
    />
  );
}

export function Spinner({ className, size = 20 }: { className?: string; size?: number }) {
  return (
    <span
      className={cn('inline-block animate-spin rounded-full border-2 border-fg-faint/30 border-t-fg', className)}
      style={{ width: size, height: size }}
    />
  );
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cn('skeleton', className)} style={style} />;
}

export function SkeletonGrid({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i}>
          <Skeleton className="aspect-[2/3] w-full" />
          <Skeleton className="mt-2 h-3.5 w-4/5 rounded-[2px]" />
          <Skeleton className="mt-1.5 h-3 w-1/2 rounded-[2px]" />
        </div>
      ))}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'brand' | 'ok' | 'warn' | 'bad';
  className?: string;
}) {
  const tones = {
    neutral: 'border-line text-fg-dim',
    brand: 'border-brand/50 text-brand',
    ok: 'border-ok/40 text-ok',
    warn: 'border-warn/40 text-warn',
    bad: 'border-bad/40 text-bad',
  } as const;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[11px] font-medium leading-4',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  icon = 'info',
  title,
  sub,
  children,
}: {
  icon?: 'info' | 'search' | 'history' | 'wifi';
  title: string;
  sub?: string;
  children?: ReactNode;
}) {
  return (
    <div className="animate-fade flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-4 grid size-12 place-items-center rounded-[3px] border border-line">
        <Icon name={icon} size={22} className="text-fg-faint" />
      </div>
      <p className="text-[15px] font-medium text-fg">{title}</p>
      {sub && <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-fg-dim">{sub}</p>}
      {children && <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{children}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  children,
}: {
  message: string;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="animate-fade mx-auto max-w-lg px-6 py-20 text-center">
      <div className="mx-auto mb-4 grid size-12 place-items-center rounded-[3px] border border-bad/40">
        <Icon name="wifi" size={22} className="text-bad" />
      </div>
      <p className="text-[15px] font-medium text-fg">这一步没走通</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-fg-dim">{message}</p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        {onRetry && (
          <Button variant="primary" size="md" onClick={onRetry}>
            <Icon name="refresh" size={15} />
            重试
          </Button>
        )}
        {children}
      </div>
    </div>
  );
}

/** 栏目头：小字眉标 + 标题 + 右侧动作，底下一条发丝线（Letterboxd 版式） */
export function SectionHead({
  eyebrow,
  title,
  extra,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  extra?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-3 flex items-end justify-between gap-4 border-b border-line pb-2', className)}>
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
        <h2 className="text-[16px] font-semibold leading-tight tracking-tight text-fg">{title}</h2>
      </div>
      {extra && <div className="shrink-0 pb-0.5 text-[12px]">{extra}</div>}
    </div>
  );
}

/** 兼容旧名字 */
export function SectionTitle({
  title,
  extra,
  className,
}: {
  title: ReactNode;
  extra?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-3 flex items-end justify-between gap-4 border-b border-line pb-2', className)}>
      <h2 className="text-[16px] font-semibold leading-tight tracking-tight text-fg">{title}</h2>
      {extra && <div className="shrink-0 pb-0.5 text-[12px]">{extra}</div>}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex rounded-[3px] border border-line p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-[2px] px-3 py-1 text-[12.5px] font-medium transition-colors',
            value === o.value ? 'bg-surface-2 text-fg' : 'text-fg-dim hover:text-fg'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
