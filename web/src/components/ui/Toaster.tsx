import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { Icon } from './Icon';

type Tone = 'default' | 'ok' | 'warn' | 'bad';
interface Toast {
  id: number;
  message: string;
  tone: Tone;
}

interface ToastApi {
  show: (message: string, opts?: { tone?: Tone; duration?: number }) => void;
}

const ToastContext = createContext<ToastApi>({ show: () => {} });

export const useToast = () => useContext(ToastContext);

const TONE_STYLE: Record<Tone, { ring: string; icon: 'check' | 'info' | 'wifi' | 'sparkle'; color: string }> = {
  default: { ring: 'ring-white/12', icon: 'info', color: 'text-fg' },
  ok: { ring: 'ring-ok/30', icon: 'check', color: 'text-ok' },
  warn: { ring: 'ring-warn/30', icon: 'info', color: 'text-warn' },
  bad: { ring: 'ring-bad/30', icon: 'wifi', color: 'text-bad' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const seq = useRef(0);

  const show = useCallback<ToastApi['show']>((message, opts) => {
    const id = ++seq.current;
    const tone = opts?.tone ?? 'default';
    setItems((list) => [...list.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), opts?.duration ?? 2800);
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-[120] flex flex-col items-center gap-2 px-4">
        {items.map((t) => {
          const style = TONE_STYLE[t.tone];
          return (
            <div
              key={t.id}
              role="status"
              className={cn(
                'animate-rise flex max-w-[92vw] items-center gap-2.5 rounded-full bg-[#12151d]/95 px-4 py-2.5 text-[13px] shadow-[0_18px_40px_-16px_rgba(0,0,0,0.9)] ring-1 backdrop-blur-xl',
                style.ring
              )}
            >
              <Icon name={style.icon} size={15} className={style.color} />
              <span className="text-fg/95">{t.message}</span>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
