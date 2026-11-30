/**
 * 极薄的 fetch 封装：统一超时、错误文案（后端约定 { ok, error }）
 * 所有请求都过这里，方便以后加鉴权 / 重试 / 埋点。
 */

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type Params = Record<string, string | number | boolean | null | undefined>;

interface RequestOptions {
  timeout?: number;
  signal?: AbortSignal;
}

export async function apiGet<T>(path: string, params?: Params, options: RequestOptions = {}): Promise<T> {
  const url = new URL(path, window.location.origin);
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v === null || v === undefined || v === '') continue;
    url.searchParams.set(k, String(v));
  }

  const timeout = options.timeout ?? 60_000;
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), timeout);
  const onOuterAbort = () => abort.abort();
  options.signal?.addEventListener('abort', onOuterAbort);

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: abort.signal,
    });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') {
      throw new ApiError(options.signal?.aborted ? '已取消' : '请求超时（源站太慢）');
    }
    throw new ApiError('网络请求失败，检查一下网络或服务端');
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener('abort', onOuterAbort);
  }

  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || data.ok === false) {
    throw new ApiError(data.error || `HTTP ${res.status}`, res.status);
  }
  return data as T;
}

/** 已经发出去的请求旧结果不要覆盖新界面 */
export const isAbort = (e: unknown) => e instanceof ApiError && /取消|abort/i.test(e.message);

/**
 * 流式 NDJSON：服务端每算完一个源就写一行，这里拆行回调。
 * 搜索这类「多源并行、先到先显示」的接口用它，免得等最慢的源。
 */
export async function apiStream<T>(
  path: string,
  params: Params | undefined,
  onLine: (msg: T) => void,
  options: RequestOptions = {}
): Promise<void> {
  const url = new URL(path, window.location.origin);
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v === null || v === undefined || v === '') continue;
    url.searchParams.set(k, String(v));
  }

  const timeout = options.timeout ?? 120_000;
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), timeout);
  const onOuterAbort = () => abort.abort();
  if (options.signal?.aborted) abort.abort();
  options.signal?.addEventListener('abort', onOuterAbort);

  try {
    const res = await fetch(url, { headers: { accept: 'application/x-ndjson' }, signal: abort.signal });
    if (!res.ok || !res.body) throw new ApiError(`HTTP ${res.status}`, res.status);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    const flush = (line: string) => {
      const text = line.trim();
      if (!text) return;
      let msg: T & { ok?: boolean; error?: string };
      try {
        msg = JSON.parse(text);
      } catch {
        return;
      }
      if (msg && msg.ok === false) throw new ApiError(msg.error || '请求失败');
      onLine(msg as T);
    };

    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl = buf.indexOf('\n');
      while (nl >= 0) {
        flush(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
        nl = buf.indexOf('\n');
      }
    }
    buf += decoder.decode();
    flush(buf);
  } catch (e) {
    if ((e as Error)?.name === 'AbortError' || isAbort(e)) {
      throw new ApiError(options.signal?.aborted ? '已取消' : '请求超时（源站太慢）');
    }
    throw e instanceof ApiError ? e : new ApiError('网络请求失败，检查一下网络或服务端');
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener('abort', onOuterAbort);
  }
}
