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
