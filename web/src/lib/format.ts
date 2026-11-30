/** 纯函数工具：格式化、标题归一化、className 合并 */

export const cn = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

export const enc = (s: unknown) => encodeURIComponent(String(s ?? ''));

export const dec = (s: string | undefined | null) => {
  try {
    return decodeURIComponent(String(s ?? ''));
  } catch {
    return String(s ?? '');
  }
};

export function fmtTime(input: number | undefined | null) {
  const total = Math.max(0, Math.floor(Number(input) || 0));
  const hh = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hh > 0 ? `${hh}:${pad(mm)}:${pad(ss)}` : `${pad(mm)}:${pad(ss)}`;
}

export function fmtAgo(at: number | undefined | null) {
  const delta = Date.now() - Number(at || 0);
  if (delta < 60_000) return '刚刚';
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} 分钟前`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} 小时前`;
  if (delta < 7 * 86_400_000) return `${Math.floor(delta / 86_400_000)} 天前`;
  return new Date(Number(at)).toLocaleDateString('zh-CN');
}

/** 判断「是不是同一部番」：只留文字与数字（去空白、标点、大小写） */
export function nameKey(input: string | undefined | null) {
  return String(input ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export const pct = (current: number, total: number) => (total > 0 ? clamp((current / total) * 100, 0, 100) : 0);

/** 源的 type 常是「玄幻,玄幻修真,动漫」这种长串，只留前两项 */
export const shortType = (type?: string) =>
  String(type ?? '')
    .split(/[,，、/]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' · ');

/** 0 分当没有分（不少源用 0 占位） */
export const validScore = (score?: string) => {
  const n = Number(score);
  return score && Number.isFinite(n) && n > 0 ? score : '';
};

/** 年份：源的占位值 0 / 1970 都不显示 */
export const validYear = (year?: string) => {
  const n = Number(year);
  return year && Number.isFinite(n) && n > 1900 ? year : '';
};

/** 卡片副标题：年份 · 类型 */
export const cardSubtitle = (item: { year?: string; type?: string }) =>
  [validYear(item.year), shortType(item.type)].filter(Boolean).join(' · ');

export const unique = <T,>(list: T[]) => Array.from(new Set(list));

export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait = 260) {
  let timer = 0;
  return (...args: A) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}
