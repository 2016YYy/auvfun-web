import type { ComponentProps } from 'react';
import { cn } from '@/lib/format';

type Variant = 'primary' | 'ghost' | 'soft' | 'text' | 'danger';
type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const VARIANT: Record<Variant, string> = {
  primary:
    'brand-gradient text-white shadow-[0_14px_34px_-14px_rgba(124,107,255,0.95)] hover:shadow-[0_16px_40px_-12px_rgba(124,107,255,1)] hover:brightness-[1.06]',
  ghost:
    'bg-white/[0.06] text-fg ring-1 ring-inset ring-white/10 hover:bg-white/[0.11] hover:ring-white/15',
  soft: 'bg-brand/15 text-[#cfc8ff] hover:bg-brand/25 ring-1 ring-inset ring-brand/25',
  text: 'text-fg-dim hover:text-fg hover:bg-white/5',
  danger: 'bg-bad/15 text-bad ring-1 ring-inset ring-bad/25 hover:bg-bad/25',
};

const SIZE: Record<Size, string> = {
  sm: 'h-8 gap-1.5 rounded-full px-3 text-xs',
  md: 'h-10 gap-2 rounded-full px-4 text-[13.5px]',
  lg: 'h-12 gap-2 rounded-full px-6 text-[15px]',
  icon: 'h-10 w-10 rounded-full',
  'icon-sm': 'h-8 w-8 rounded-full',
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
        'inline-flex select-none items-center justify-center font-medium transition-all duration-200 active:scale-[0.97]',
        'disabled:pointer-events-none disabled:opacity-40',
        VARIANT[variant],
        SIZE[size],
        className
      )}
      {...rest}
    />
  );
}
