import { useMemo } from 'react';
import { activeKey, buildLabels, playableSources, sourceHealth, useApp } from '@/store/app';

/** 源 key → 展示名（同名源带 key 区分） */
export function useSourceLabel() {
  const sources = useApp((s) => s.sources);
  return useMemo(() => {
    const labels = buildLabels(sources);
    return (key: string) => labels[key] ?? sources.find((s) => s.key === key)?.title ?? key ?? '未知源';
  }, [sources]);
}

/** 自动模式下真正在用的源 key */
export function useActiveSourceKey() {
  const source = useApp((s) => s.source);
  const sources = useApp((s) => s.sources);
  const bestKey = useApp((s) => s.bestKey);
  return useMemo(() => activeKey(source, sources, bestKey), [source, sources, bestKey]);
}

export function useHealthOf() {
  const sources = useApp((s) => s.sources);
  return useMemo(() => (key: string) => sourceHealth(sources, key), [sources]);
}

export function useUsableSources() {
  const sources = useApp((s) => s.sources);
  return useMemo(() => playableSources(sources), [sources]);
}
