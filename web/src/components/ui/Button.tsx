import type { ComponentProps } from 'react';
import { cn } from '@/lib/format';

type Variant = 'primary' | 'ghost' | 'soft' | 'text' | 'danger';
type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-brand text-[#14181c] font-semibold hover:bg-brand-2',
  ghost: 'border border-line text-fg hover:border-fg-faint hover:bg-surface',
  soft: 'bg-surface-2 text-fg hover:bg-surface-3',
  text: 'text-fg-dim hover:text-fg',
  danger: 'border border-bad/40 text-bad hover:bg-bad/10',
};

const SIZE: Record<Size, string> = {
  sm: 'h-7 gap-1.5 px-2.5 text-[11.5px]',
  md: 'h-9 gap-1.5 px-3.5 text-[13px]',
  lg: 'h-11 gap-2 px-5 text-[14px]',
  icon: 'h-9 w-9',
  'icon-sm': 'h-8 w-8',
};

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: Variant;
  size?: Size;
}

export function Button({ variant = 'ghost', size = 'md', className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex select-none items-center justify-center rounded-[3px] font-medium transition-colors duration-150',
        'disabled:pointer-events-none disabled:opacity-40',
        VARIANT[variant],
        SIZE[size],
        className
      )}
      {...rest}
    />
  );
}
