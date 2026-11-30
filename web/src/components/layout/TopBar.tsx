import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn, enc } from '@/lib/format';
import { useApp } from '@/store/app';
import { Icon } from '@/components/ui/Icon';
import { HealthDot } from '@/components/ui/Misc';
import { useSourceLabel } from '@/hooks/useSources';
import { useSourcePanel } from './SourcePanel';

const NAV = [
  { to: '/', label: '首页', match: ['/'] },
  { to: '/cat', label: '分类', match: ['/cat'] },
  { to: '/history', label: '追番', match: ['/history'] },
] as const;

const isActive = (pathname: string, match: readonly string[]) =>
  match.length === 1 && match[0] === '/' ? pathname === '/' : match.some((m) => pathname.startsWith(m));

export function TopBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const label = useSourceLabel();
  const source = useApp((s) => s.source);
  const sources = useApp((s) => s.sources);
  const bestKey = useApp((s) => s.bestKey);
  const { open } = useSourcePanel();

  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const m = /^\/search\/(.*)$/.exec(location.pathname);
    setQuery(m ? decodeURIComponent(m[1]) : '');
  }, [location.pathname]);

  const activeKeyNow = source === 'auto' ? bestKey : source;
  const health = sources.find((s) => s.key === activeKeyNow)?.health ?? { state: 'unknown' as const };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    navigate(`/search/${enc(q)}`);
    inputRef.current?.blur();
  };

  return (
    <header className="sticky top-0 z-40">
      <div className="glass border-b border-white/[0.06]">
        <div className="mx-auto flex h-[60px] max-w-[1480px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="group flex shrink-0 items-center gap-2.5">
            <span className="relative grid size-8 place-items-center overflow-hidden rounded-[10px] brand-gradient shadow-[0_6px_18px_-6px_rgba(124,107,255,0.9)]">
              <Icon name="play" size={16} className="translate-x-[1px] text-white" />
            </span>
            <span className="flex items-baseline gap-1.5">
              <span className="text-[16.5px] font-bold tracking-tight text-fg">AuvFun</span>
              <span className="hidden text-[10.5px] font-medium text-fg-faint sm:inline">网页版</span>
            </span>
          </Link>

          <nav className="ml-4 hidden items-center gap-0.5 md:flex">
            {NAV.map((item) => {
              const active = isActive(location.pathname, item.match);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-[13.5px] font-medium transition-colors',
                    active ? 'bg-white/[0.09] text-fg' : 'text-fg-dim hover:bg-white/5 hover:text-fg'
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex-1" />

          <form onSubmit={submit} className="hidden sm:block">
            <label className="group flex h-9 w-[230px] items-center gap-2 rounded-full bg-white/[0.05] px-3 ring-1 ring-inset ring-white/[0.08] transition-all focus-within:w-[290px] focus-within:bg-white/[0.08] focus-within:ring-brand/40 lg:w-[280px] lg:focus-within:w-[340px]">
              <Icon name="search" size={16} className="shrink-0 text-fg-faint group-focus-within:text-fg-dim" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜番剧、剧场版…"
                enterKeyHint="search"
                className="h-full w-full bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-faint"
              />
            </label>
          </form>

          <Link
            to="/search"
            aria-label="搜索"
            className="grid size-9 place-items-center rounded-full bg-white/[0.05] text-fg-dim ring-1 ring-inset ring-white/[0.08] sm:hidden"
          >
            <Icon name="search" size={17} />
          </Link>

          <button
            type="button"
            onClick={open}
            title="切换数据源"
            className="flex h-9 items-center gap-2 rounded-full bg-white/[0.05] px-2.5 ring-1 ring-inset ring-white/[0.08] transition-colors hover:bg-white/[0.09]"
          >
            <HealthDot state={health.state} />
            <span className="max-w-[118px] truncate text-[12.5px] font-medium text-fg-dim sm:max-w-[170px]">
              {source === 'auto' ? `自动 · ${label(bestKey)}` : label(source)}
            </span>
            <Icon name="chevron-down" size={15} className="hidden text-fg-faint sm:block" />
          </button>
        </div>
      </div>
    </header>
  );
}
