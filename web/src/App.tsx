import { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from '@/store/app';
import { Shell } from '@/components/layout/Shell';
import { ToastProvider } from '@/components/ui/Toaster';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Spinner } from '@/components/ui/Misc';
import { HomePage } from '@/pages/HomePage';
import { CategoryPage } from '@/pages/CategoryPage';
import { SearchPage } from '@/pages/SearchPage';
import { DetailPage } from '@/pages/DetailPage';
import { HistoryPage } from '@/pages/HistoryPage';
import { WatchPage } from '@/pages/WatchPage';

export default function App() {
  const booted = useApp((s) => s.booted);
  const boot = useApp((s) => s.boot);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    boot().catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [boot]);

  if (!booted && !error) return <Splash />;

  if (error && !booted) {
    return (
      <div className="grid min-h-dvh place-items-center px-6">
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-bad/10 ring-1 ring-bad/20">
            <Icon name="wifi" size={24} className="text-bad" />
          </div>
          <p className="text-[15px] font-medium text-fg">连不上后端</p>
          <p className="mt-2 text-[13px] leading-relaxed text-fg-dim">{error}</p>
          <Button variant="primary" className="mt-5" onClick={() => window.location.reload()}>
            重新加载
          </Button>
        </div>
      </div>
    );
  }

  return (
    <HashRouter>
      <ToastProvider>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<HomePage />} />
            <Route path="cat" element={<CategoryPage />} />
            <Route path="cat/:cat" element={<CategoryPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="search/:q" element={<SearchPage />} />
            <Route path="detail/:source/:id" element={<DetailPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
          <Route path="/watch/:source/:id/:index" element={<WatchPage />} />
        </Routes>
      </ToastProvider>
    </HashRouter>
  );
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="animate-fade flex flex-col items-center gap-4">
        <span className="grid size-12 place-items-center rounded-2xl brand-gradient shadow-[0_14px_40px_-12px_rgba(124,107,255,0.9)]">
          <Icon name="play" size={22} className="translate-x-[1px] text-white" />
        </span>
        <div className="flex items-center gap-2 text-[12.5px] text-fg-faint">
          <Spinner size={14} />
          正在挑选可用的源…
        </div>
      </div>
    </div>
  );
}
