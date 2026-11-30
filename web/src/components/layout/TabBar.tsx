import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/format';
import { Icon, type IconName } from '@/components/ui/Icon';

const ITEMS: Array<{ to: string; label: string; icon: IconName; match: string[] }> = [
  { to: '/', label: '首页', icon: 'home', match: ['/'] },
  { to: '/cat', label: '分类', icon: 'grid', match: ['/cat'] },
  { to: '/search', label: '搜索', icon: 'search', match: ['/search'] },
  { to: '/history', label: '追番', icon: 'history', match: ['/history'] },
];

export function TabBar() {
  const { pathname } = useLocation();

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 md:hidden">
      <div className="glass safe-bottom border-t border-white/[0.07]">
        <div className="flex h-[58px] items-stretch">
          {ITEMS.map((item) => {
            const active =
              item.match[0] === '/' ? pathname === '/' : item.match.some((m) => pathname.startsWith(m));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'relative flex flex-1 flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors',
                  active ? 'text-fg' : 'text-fg-faint'
                )}
              >
                {active && (
                  <span className="absolute top-0 h-[2.5px] w-6 rounded-full brand-gradient" aria-hidden />
                )}
                <Icon name={item.icon} size={20} className={active ? 'text-brand-2' : undefined} />
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
