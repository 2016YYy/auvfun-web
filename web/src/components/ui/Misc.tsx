import type { ReactNode } from 'react';
import { cn } from '@/lib/format';
import type { HealthState } from '@/lib/types';
import { Icon } from './Icon';
import { Button } from './Button';

const DOT: Record<HealthState, string> = {
  ok: 'bg-ok text-ok',
  slow: 'bg-warn text-warn',
  weak: 'bg-[#8b93a7] text-[#8b93a7]',
  fail: 'bg-bad text-bad',
  unknown: 'bg-white/25 text-white/25',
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
        'inline-block size-2 shrink-0 rounded-full',
        DOT[state] ?? DOT.unknown,
        pulse && 'animate-pulse-dot',
        className
      )}
    />
  );
}

export function Spinner({ className, size = 22 }: { className?: string; size?: number }) {
  return (
    <span
      className={cn(
        'inline-block animate-spin rounded-full border-2 border-white/15 border-t-white/80',
        className
      )}
      style={{ width: size, height: size }}
    />
  );
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cn('skeleton', className)} style={style} />;
}

export function SkeletonGrid({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i}>
          <Skeleton className="aspect-[2/3] w-full" />
          <Skeleton className="mt-2.5 h-3.5 w-4/5 rounded-md" />
          <Skeleton className="mt-2 h-3 w-1/2 rounded-md" />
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
    neutral: 'bg-white/[0.08] text-fg-dim ring-white/10',
    brand: 'bg-brand/15 text-[#cfc8ff] ring-brand/30',
    ok: 'bg-ok/12 text-ok ring-ok/25',
    warn: 'bg-warn/12 text-warn ring-warn/25',
    bad: 'bg-bad/12 text-bad ring-bad/25',
  } as const;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-5 ring-1 ring-inset',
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
    <div className="animate-rise flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-white/[0.04] ring-1 ring-white/10">
        <Icon name={icon} size={24} className="text-fg-faint" />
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
    <div className="animate-rise mx-auto max-w-lg px-6 py-16 text-center">
      <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-bad/10 ring-1 ring-bad/20">
        <Icon name="wifi" size={24} className="text-bad" />
      </div>
      <p className="text-[15px] font-medium text-fg">这一步没走通</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-fg-dim">{message}</p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        {onRetry && (
          <Button variant="primary" size="md" onClick={onRetry}>
            <Icon name="refresh" size={16} />
            重试
          </Button>
        )}
        {children}
      </div>
    </div>
  );
}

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
    <div className={cn('mb-3.5 flex items-end justify-between gap-4', className)}>
      <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-tight text-fg">{title}</h2>
      {extra}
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
    <div className={cn('inline-flex rounded-full bg-white/[0.05] p-1 ring-1 ring-inset ring-white/10', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all',
            value === o.value ? 'bg-white/[0.12] text-fg shadow-sm' : 'text-fg-dim hover:text-fg'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
