import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { TopBar } from './TopBar';
import { TabBar } from './TabBar';
import { SourcePanelProvider } from './SourcePanel';

export function Shell() {
  const { pathname, search } = useLocation();

  // 换页面回到顶部（同页查询参数变化不算）
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);

  return (
    <SourcePanelProvider>
      <div className="flex min-h-dvh flex-col">
        <TopBar />
        <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-16 lg:px-8">
          <div key={pathname + search} className="animate-fade">
            <Outlet />
          </div>
        </main>
        <TabBar />
      </div>
    </SourcePanelProvider>
  );
}
