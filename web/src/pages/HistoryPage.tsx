import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { enc, fmtAgo, fmtTime, nameKey, pct } from '@/lib/format';
import { useApp } from '@/store/app';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { EmptyState, Segmented } from '@/components/ui/Misc';
import { MediaCard } from '@/components/ui/MediaCard';
import { useToast } from '@/components/ui/Toaster';

export function HistoryPage() {
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const tab = search.get('tab') === 'fav' ? 'fav' : 'hist';

  const history = useApp((s) => s.history);
  const favs = useApp((s) => s.favs);
  const removeHistory = useApp((s) => s.removeHistory);
  const clearHistory = useApp((s) => s.clearHistory);
  const removeFavorite = useApp((s) => s.removeFavorite);

  const items = useMemo(() => history.filter((r) => r.name), [history]);

  return (
    <div className="mx-auto max-w-4xl pb-6">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-fg">{tab === 'fav' ? '我的追番' : '观看记录'}</h1>
          <p className="mt-1 text-[12.5px] text-fg-faint">
            {tab === 'fav' ? '追的番都会出现在这里，有新集也能从这里进' : '进度自动保存，换设备不同步（都在本机）'}
          </p>
        </div>
        <Segmented
          value={tab}
          onChange={(v) => setSearch(v === 'fav' ? { tab: 'fav' } : {}, { replace: true })}
          options={[
            { value: 'hist', label: `观看记录${items.length ? ` · ${items.length}` : ''}` },
            { value: 'fav', label: `追番${favs.length ? ` · ${favs.length}` : ''}` },
          ]}
        />
      </header>

      {tab === 'fav' &&
        (favs.length === 0 ? (
          <EmptyState icon="info" title="还没有追番" sub="在番剧详情页点「追番」，就会出现在这里" />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
            {favs.map((f) => (
              <MediaCard key={nameKey(f.name)} item={{ id: f.id, name: f.name, pic: f.pic ?? '' }} source={f.source}>
                <button
                  type="button"
                  aria-label={`取消追番 ${f.name}`}
                  onClick={() => {
                    removeFavorite(f.name);
                    toast.show('已取消追番');
                  }}
                  className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white/80 opacity-100 backdrop-blur transition-opacity hover:text-white sm:opacity-0 sm:group-hover/card:opacity-100"
                >
                  <Icon name="close" size={13} />
                </button>
              </MediaCard>
            ))}
          </div>
        ))}

      {tab === 'hist' &&
        (items.length === 0 ? (
          <EmptyState icon="history" title="还没有观看记录" sub="随便点开一集，进度会自动记下来" />
        ) : (
          <>
            <div className="space-y-1.5">
              {items.map((rec) => {
                const progress = pct(rec.position, rec.duration);
                return (
                  <div
                    key={rec.source + rec.id + rec.name}
                    className="group/row flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-white/[0.04]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/watch/${enc(rec.source)}/${enc(rec.id)}/${rec.epIndex}?n=${enc(rec.name)}`)
                      }
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div className="relative aspect-[2/3] w-[46px] shrink-0 overflow-hidden rounded-lg bg-surface-2 ring-1 ring-white/10">
                        {rec.pic ? (
                          <img src={rec.pic} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <div className="grid h-full place-items-center text-xs text-white/20">
                            {rec.name.slice(0, 1)}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium text-fg">{rec.name}</p>
                        <p className="mt-0.5 truncate text-[11.5px] text-fg-faint">
                          {rec.epName || `第 ${rec.epIndex + 1} 集`} · 看到 {fmtTime(rec.position)}
                          {rec.duration ? ` / ${fmtTime(rec.duration)}` : ''} · {fmtAgo(rec.at)}
                        </p>
                        <div className="mt-1.5 h-[3px] w-full max-w-[420px] overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full brand-gradient" style={{ width: `${progress}%` }} />
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="icon-sm"
                        variant="soft"
                        aria-label="继续播放"
                        onClick={() =>
                          navigate(`/watch/${enc(rec.source)}/${enc(rec.id)}/${rec.epIndex}?n=${enc(rec.name)}`)
                        }
                      >
                        <Icon name="play" size={14} className="translate-x-[1px]" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="text"
                        aria-label="删除记录"
                        onClick={() => {
                          removeHistory(rec);
                          toast.show('已删除这条记录');
                        }}
                      >
                        <Icon name="trash" size={14} />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-8 text-center">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (!window.confirm('清空全部观看记录？')) return;
                  clearHistory();
                  toast.show('已清空记录');
                }}
              >
                清空记录
              </Button>
            </div>
          </>
        ))}
    </div>
  );
}
