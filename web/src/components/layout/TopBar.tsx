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
  { to: '/history', label: '我的', match: ['/history'] },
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
    <header className="sticky top-0 z-40 bg-bg">
      <div className="sticky-shade mx-auto flex h-[58px] max-w-[1500px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="group flex shrink-0 items-center gap-2">
          <span className="grid size-7 place-items-center rounded-[3px] bg-brand">
            <Icon name="play" size={14} className="translate-x-[1px] text-[#14181c]" />
          </span>
          <span className="text-[17px] font-bold tracking-tight text-fg">傲风</span>
          <span className="mt-1 hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-fg-faint sm:block">
            AuvFun
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => {
            const active = isActive(location.pathname, item.match);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'relative px-3 py-2 text-[13px] font-medium transition-colors',
                  active ? 'text-fg' : 'text-fg-dim hover:text-fg'
                )}
              >
                {item.label}
                {active && <span className="absolute inset-x-3 -bottom-[9px] h-[2px] bg-brand" />}
              </Link>
            );
          })}
        </nav>

        <div className="flex-1" />

        <form onSubmit={submit} className="hidden sm:block">
          <label className="flex h-9 w-[220px] items-center gap-2 rounded-[3px] border border-line bg-surface px-2.5 transition-colors focus-within:border-fg-faint lg:w-[300px]">
            <Icon name="search" size={15} className="shrink-0 text-fg-faint" />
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
          className="grid size-9 place-items-center rounded-[3px] border border-line text-fg-dim sm:hidden"
        >
          <Icon name="search" size={16} />
        </Link>

        <button
          type="button"
          onClick={open}
          title="切换数据源"
          className="flex h-9 items-center gap-2 rounded-[3px] border border-line px-2.5 text-fg-dim transition-colors hover:border-fg-faint hover:text-fg"
        >
          <HealthDot state={health.state} />
          <span className="max-w-[104px] truncate text-[12px] font-medium sm:max-w-[160px]">
            {source === 'auto' ? `自动 · ${label(bestKey)}` : label(source)}
          </span>
          <Icon name="chevron-down" size={14} className="hidden text-fg-faint sm:block" />
        </button>
      </div>
    </header>
  );
}
