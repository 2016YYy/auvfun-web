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

const CN_DIGIT: Record<string, string> = {
  一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9', 十: '10',
  Ⅰ: '1', Ⅱ: '2', Ⅲ: '3', Ⅳ: '4', Ⅴ: '5', Ⅵ: '6',
};

/**
 * 搜索合并用的键：把「第二季 / 第2期 / 2 / Season 2」统一成同一个后缀，
 * 否则同一部番会以「药屋少女的呢喃2」「药屋少女的呢喃第二季」三张卡并排出现。
 */
export function searchKey(input: string | undefined | null) {
  let k = nameKey(input);
  k = k.replace(/第([一二三四五六七八九十ⅠⅡⅢⅣⅤⅥ\d]+)[季期部]/g, (_, n: string) => (CN_DIGIT[n] ?? n) + '季');
  k = k.replace(/season(\d+)/g, '$1季');
  k = k.replace(/^(.+?)(\d)$/, (_, base: string, n: string) => base + n + '季');
  k = k.replace(/^(.+?)([ⅠⅡⅢⅣⅤⅥ])$/, (_, base: string, n: string) => base + CN_DIGIT[n] + '季');
  return k;
}

/** 搜索里常见的「解说 / 混剪 / 带你看」类条目：不是番剧本体，别占卡片位 */
export function isClipName(input: string | undefined | null) {
  const n = String(input ?? '');
  if (/带你看|解说|混剪|盘点|速看|一口气看完|剧情剪辑|预告片|花絮/.test(n)) return true;
  return /《.+》/.test(n);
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

/**
 * 源站爱在标题后面贴营销标签：「赛博朋克：边缘行者2💥上线」「仙逆🚀更新」。
 * 只去掉结尾的「表情 + 开播/更新」组合，中间的不动。
 */
export const cleanName = (input: string | undefined | null) => {
  const raw = String(input ?? '').trim();
  if (!raw) return raw;
  const pict = /[\p{Extended_Pictographic}\u2600-\u27BF\u2B00-\u2BFF\uFE0F]/u;
  const idx = raw.search(pict);
  // 标题里出现表情，基本都是源站在贴营销标签，表情之后一律丢掉
  if (idx > 0) {
    const head = raw.slice(0, idx).replace(/[\s:：·\-—]+$/u, '').trim();
    if (head) return head;
  }
  return raw.replace(/\s*(开播|更新|上线|热播|完结|大结局|全集)$/u, '').trim() || raw;
};

/** 卡片副标题：年份 · 类型 */
export const cardSubtitle = (item: { year?: string; type?: string }) =>
  [validYear(item.year), shortType(item.type)].filter(Boolean).join(' · ');

/**
 * 各源的 remarks 其实是「更新进度」，格式五花八门（都实测过）：
 *   9|周日22:00更       jcy
 *   第35集              jcy
 *   更新至3集/全24集     guazi
 *   全10集              guazi
 *   更新至654           mimo
 *   (3/24) (12全) (05集) jinpai
 *   8.3分 / 1080P / 4K   yzx、sd、剧场版
 * 拆成结构化信息，卡片和榜单才有东西可写。
 */
export interface RemarkInfo {
  /** 更新到第几集 */
  episode?: string;
  /** 共 N 集（完结） */
  total?: string;
  /** 更新日程，如 周日 22:00 */
  schedule?: string;
  /** 画质 1080P / 4K */
  quality?: string;
  /** 评分 7.7 */
  score?: string;
}

const WEEK = '一二三四五六日天';

export function parseRemarks(remarks?: string): RemarkInfo {
  const out: RemarkInfo = {};
  const text = String(remarks ?? '').trim();
  if (!text) return out;

  for (const raw of text.split('|')) {
    const part = raw.trim().replace(/^[（(]|[）)]$/g, '').trim();
    if (!part) continue;

    const range = /^(\d+)\s*\/\s*(\d+)$/.exec(part);
    if (range) {
      out.episode = range[1];
      out.total = range[2];
      continue;
    }
    const updating = /^(?:更新至|更新|更至|已更新至)\s*(\d+)\s*[集话話]?$/.exec(part);
    if (updating) {
      out.episode = updating[1];
      continue;
    }
    const full = /^(?:全|共)\s*(\d+)\s*[集话話]?$/.exec(part) ?? /^(\d+)\s*全$/.exec(part);
    if (full) {
      out.total = full[1];
      continue;
    }
    const ep = /^第?\s*(\d+)\s*[集话話]$/.exec(part) ?? /^第\s*(\d+)\s*[集话話]?$/.exec(part);
    if (ep) {
      out.episode = ep[1];
      continue;
    }
    const score = /^(\d+(?:\.\d+)?)\s*分$/.exec(part);
    if (score) {
      out.score = score[1];
      continue;
    }
    if (/^(4k|8k|\d{3,4}p)$/i.test(part)) {
      out.quality = part.toUpperCase();
      continue;
    }
    if (/更$/.test(part)) {
      const when = part.replace(/(后)?更$/, '').trim();
      const weekly = new RegExp(`^周?([${WEEK}])日?\\s*(\\d{1,2}:\\d{2})$`).exec(when);
      if (weekly) {
        out.schedule = `周${weekly[1] === '天' ? '日' : weekly[1]} ${weekly[2]}`;
      } else if (when) {
        out.schedule = when;
      }
      continue;
    }
    // 兜底：纯数字（jcy 的「9|周日22:00更」前半段）
    const bare = /^(\d+)$/.exec(part);
    if (bare) {
      out.episode = bare[1];
      continue;
    }
  }
  return out;
}

/** 详情页的标签位：更新进度 / 日程 / 画质 / 评分，只显示有的那个 */
export function remarkChips(item: { remarks?: string }): string[] {
  const r = parseRemarks(item.remarks);
  const out: string[] = [];
  if (r.episode && r.total) out.push(`更至 ${r.episode} · 全 ${r.total} 集`);
  else if (r.episode) out.push(`更至 ${r.episode} 集`);
  else if (r.total) out.push(`全 ${r.total} 集`);
  else if (r.quality) out.push(r.quality);
  else if (r.score) out.push(`${r.score} 分`);
  if (r.schedule) out.push(r.schedule);
  return out;
}

/** 榜单/详情里的一行「进度 + 日程」文字 */
export function progressText(item: { remarks?: string; type?: string }): string {
  const r = parseRemarks(item.remarks);
  if (r.total) return `全 ${r.total} 集`;
  if (r.episode) return `更至 ${r.episode} 集`;
  if (r.quality) return r.quality;
  if (r.score) return `${r.score} 分`;
  if (r.schedule) return r.schedule;
  return '';
}

/** 副标题：年份 · 类型，把「全 N 集 / 更至 N 集」这类进度让给单独的标签位 */
export const metaLine = (item: { year?: string; type?: string; remarks?: string }) => {
  const bits = [validYear(item.year), shortType(item.type)];
  const text = bits.filter(Boolean).join(' · ');
  if (text) return text;
  return String(item.remarks ?? '')
    .split('|')
    .join(' ')
    .trim();
};

/**
 * 源会在首页塞自己的推广位（「星空漫剧，邀请码 XXX」这种整屏广告）。
 * 它们是接口数据里的一部分，但放进「本周精选」会很脏，统一在这里识别掉。
 */
export function isPromoItem(item: { name?: string; desc?: string; remarks?: string }) {
  const name = String(item.name ?? '');
  const desc = String(item.desc ?? '');
  const blob = `${name}\n${desc}`;
  if (/邀请码|下载地址|https?:\/\/|公众号|加群|客服|扫码/.test(blob)) return true;
  if (/漫剧|送会员|领福利|红包|广告|推广位|APP 下载/i.test(name)) return true;
  if (/强力推荐[:：]/.test(desc)) return true;
  return false;
}

export const unique = <T,>(list: T[]) => Array.from(new Set(list));

export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait = 260) {
  let timer = 0;
  return (...args: A) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}
