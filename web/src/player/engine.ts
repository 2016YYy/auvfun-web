import type { Candidate, DanmuItem, Detail, Episode, PlayResult } from '@/lib/types';
import { backend } from '@/lib/endpoints';
import { nameKey } from '@/lib/format';
import { findCandidates } from '@/lib/match';
import { useApp } from '@/store/app';

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'error';

export interface StageAction {
  label: string;
  variant?: 'primary' | 'ghost';
  onClick: () => void;
}

export interface StageMessage {
  title: string;
  sub?: string;
  spinner: boolean;
  actions?: StageAction[];
}

export interface PlayerSnapshot {
  status: PlayerStatus;
  message: StageMessage | null;
  source: string;
  detail: Detail | null;
  epIndex: number;
  paused: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  speed: number;
  qualities: Array<{ i: number; label: string }>;
  level: number;
  fullscreen: boolean;
  pip: boolean;
  danmakuOn: boolean;
  danmaku: DanmuItem[];
  candidates: Candidate[] | null;
  candidatesLoading: boolean;
  notice: { id: number; text: string; tone?: 'ok' | 'warn' | 'bad' } | null;
}

const INITIAL: PlayerSnapshot = {
  status: 'idle',
  message: null,
  source: '',
  detail: null,
  epIndex: 0,
  paused: true,
  currentTime: 0,
  duration: 0,
  buffered: 0,
  volume: 1,
  muted: false,
  speed: 1,
  qualities: [],
  level: -1,
  fullscreen: false,
  pip: false,
  danmakuOn: true,
  danmaku: [],
  candidates: null,
  candidatesLoading: false,
  notice: null,
};

const START_TIMEOUT = 15_000;
const STALL_TIMEOUT = 15_000;
const QUALITY_LABEL = (h: number | undefined, i: number) => (h ? `${h}P` : `线路${i + 1}`);

type HlsModule = typeof import('hls.js');
let hlsLoader: Promise<HlsModule['default'] | null> | null = null;

/** 只在真的要播 HLS 时才把 hls.js 拉下来 */
function loadHls(): Promise<HlsModule['default'] | null> {
  if (!hlsLoader) {
    hlsLoader = import('hls.js')
      .then((m) => m.default)
      .catch(() => null);
  }
  return hlsLoader;
}

/**
 * 播放引擎：把「选哪个源、能不能播、播到哪了」这些逻辑从 React 里剥出来，
 * 组件只负责画。核心是 chainPlay —— 当前源不行就顺着候选源一个个试，
 * 成功的那一刻把播放进度接上，用户只看到画面继续。
 */
export class PlayerEngine {
  private snapshot: PlayerSnapshot = { ...INITIAL };
  private listeners = new Set<() => void>();

  private video: HTMLVideoElement | null = null;
  private stage: HTMLElement | null = null;
  private hls: { destroy: () => void; levels: Array<{ height?: number }>; currentLevel: number } | null = null;

  private playSeq = 0;
  private tried = new Set<string>();
  private reasons: string[] = [];
  private stallTimer = 0;
  private saveTimer = 0;
  private noticeSeq = 0;
  private destroyed = false;

  /** 由播放页注入：面板切换 / 退出播放（引擎不懂路由） */
  panelHandler: ((tab: 'eps' | 'src') => void) | null = null;
  exitHandler: (() => void) | null = null;

  // ── 订阅 ────────────────────────────────────────────
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  private set(patch: Partial<PlayerSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const fn of this.listeners) fn();
  }

  get current() {
    return this.snapshot;
  }

  /** 弹幕层要用高频读取，不走 React state */
  getTime() {
    return this.video?.currentTime ?? 0;
  }

  get episode(): Episode | null {
    const { detail, epIndex } = this.snapshot;
    return detail?.episodes[epIndex] ?? null;
  }

  // ── 挂载 ────────────────────────────────────────────
  attach(video: HTMLVideoElement, stage: HTMLElement) {
    this.destroyed = false;
    this.video = video;
    this.stage = stage;
    const settings = useApp.getState().settings;
    video.volume = settings.volume;
    video.playbackRate = settings.speed;
    this.set({ volume: settings.volume, speed: settings.speed, danmakuOn: settings.danmaku });

    video.addEventListener('timeupdate', this.onTimeUpdate);
    video.addEventListener('durationchange', this.onTimeUpdate);
    video.addEventListener('progress', this.onProgress);
    video.addEventListener('play', this.onPlayState);
    video.addEventListener('pause', this.onPlayState);
    video.addEventListener('volumechange', this.onVolumeChange);
    video.addEventListener('ratechange', this.onRateChange);
    video.addEventListener('ended', this.onEnded);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    document.addEventListener('enterpictureinpicture', this.onPipChange);
    document.addEventListener('leavepictureinpicture', this.onPipChange);
  }

  destroy() {
    this.saveNow();
    this.destroyed = true;
    this.playSeq += 1;
    const video = this.video;
    if (video) {
      video.removeEventListener('timeupdate', this.onTimeUpdate);
      video.removeEventListener('durationchange', this.onTimeUpdate);
      video.removeEventListener('progress', this.onProgress);
      video.removeEventListener('play', this.onPlayState);
      video.removeEventListener('pause', this.onPlayState);
      video.removeEventListener('volumechange', this.onVolumeChange);
      video.removeEventListener('ratechange', this.onRateChange);
      video.removeEventListener('ended', this.onEnded);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        /* ignore */
      }
    }
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    document.removeEventListener('enterpictureinpicture', this.onPipChange);
    document.removeEventListener('leavepictureinpicture', this.onPipChange);
    this.destroyHls();
    this.stopStallWatch();
    window.clearInterval(this.saveTimer);
    this.listeners.clear();
    this.video = null;
    this.stage = null;
  }

  // ── 媒体事件 ────────────────────────────────────────
  private onTimeUpdate = () => {
    const v = this.video;
    if (!v) return;
    this.set({
      currentTime: v.currentTime || 0,
      duration: Number.isFinite(v.duration) ? v.duration : 0,
    });
  };

  private onProgress = () => {
    const v = this.video;
    if (!v || !v.buffered.length) return;
    try {
      this.set({ buffered: v.buffered.end(v.buffered.length - 1) });
    } catch {
      /* ignore */
    }
  };

  private onPlayState = () => this.set({ paused: this.video?.paused ?? true });
  private onVolumeChange = () =>
    this.set({ volume: this.video?.volume ?? 1, muted: this.video?.muted ?? false });
  private onRateChange = () => this.set({ speed: this.video?.playbackRate ?? 1 });
  private onFullscreenChange = () => this.set({ fullscreen: !!document.fullscreenElement });
  private onPipChange = () => this.set({ pip: !!document.pictureInPictureElement });

  private onEnded = () => {
    const { detail, epIndex } = this.snapshot;
    if (!detail) return;
    if (epIndex + 1 < detail.episodes.length) {
      this.selectEpisode(epIndex + 1, { autoNext: true });
    } else {
      this.set({
        status: 'playing',
        message: {
          title: '看完啦',
          sub: '这一集已经是最后一集',
          spinner: false,
          actions: [{ label: '回到详情', variant: 'primary', onClick: () => this.exit() }],
        },
      });
    }
  };

  /** 离开播放页（交给路由处理，这里只负责停流 + 存进度） */
  private exit() {
    this.saveNow();
    this.destroyHls();
    this.stopStallWatch();
    window.clearInterval(this.saveTimer);
    const v = this.video;
    if (v) {
      try {
        v.pause();
      } catch {
        /* ignore */
      }
    }
    this.exitHandler?.();
  }

  // ── 打开 ────────────────────────────────────────────
  open(source: string, detail: Detail, epIndex: number, opts: { resumeAt?: number } = {}) {
    const index = Math.max(0, Math.min(Number(epIndex) || 0, detail.episodes.length - 1));
    this.set({ source, detail, epIndex: index, candidates: null, status: 'loading' });
    void this.playEpisode({ resumeAt: opts.resumeAt });
  }

  /** 换了源 / 换了集，都从这里进 */
  async playEpisode(opts: { resumeAt?: number; exclude?: string | null } = {}) {
    const { detail, epIndex, source } = this.snapshot;
    const ep = detail?.episodes[epIndex];
    if (!detail || !ep) {
      this.set({
        status: 'error',
        message: {
          title: '这部剧没有可播放的剧集',
          spinner: false,
          actions: [{ label: '返回', onClick: () => this.exit() }],
        },
      });
      return;
    }

    const seq = ++this.playSeq;
    this.tried = new Set();
    this.reasons = [];
    const startAt = opts.resumeAt ?? this.savedPosition(source, detail.id, epIndex, detail.name);

    this.set({ status: 'loading', message: { title: `正在解析「${ep.name}」…`, spinner: true } });
    this.stopStallWatch();
    this.destroyHls();

    useApp.getState().addHistory({
      source,
      id: detail.id,
      name: detail.name,
      pic: detail.pic,
      epIndex,
      epName: ep.name,
      position: startAt,
      duration: this.snapshot.duration,
      at: Date.now(),
    });

    await this.chainPlay(startAt, seq, opts.exclude ?? null);
  }

  /**
   * 依次尝试：当前源 → 其它源里标题足够像的。
   * 任何一步成功就停，并把当前进度接上去。
   */
  private async chainPlay(startAt: number, seq: number, exclude: string | null) {
    const { detail, source } = this.snapshot;
    const ep = this.episode;
    if (!detail || !ep) return;

    if (!this.tried.has(source)) {
      const result = await this.attemptPlay(source, detail.id, this.snapshot.epIndex, startAt, seq);
      if (seq !== this.playSeq || this.destroyed) return;
      if (result.ok) {
        this.afterPlay(startAt, seq);
        return;
      }
      this.reasons.push(`${this.label(source)}：${result.why}`);
      this.tried.add(source);
    }

    this.set({
      status: 'loading',
      message: {
        title: '当前源播不了，正在自动换源…',
        sub: this.reasons.at(-1),
        spinner: true,
      },
    });

    let candidates: Candidate[] = [];
    try {
      const match = await findCandidates(detail.name, {
        exclude: exclude ?? source,
        ep: ep.name,
        epIndex: this.snapshot.epIndex,
      });
      candidates = match.candidates ?? [];
    } catch (e) {
      this.reasons.push('找其它源失败：' + (e as Error).message);
    }
    if (seq !== this.playSeq || this.destroyed) return;

    this.set({ candidates });

    const pool = candidates.filter(
      (c) => c.ep && !this.tried.has(c.source) && (c.score ?? 0) >= 0.75
    );

    if (!pool.length) {
      const near = candidates.filter((c) => c.ep && !this.tried.has(c.source));
      const actions: StageAction[] = near.length
        ? [
            { label: '看看相近的片源', variant: 'primary', onClick: () => this.openPanel('src') },
            { label: '重试', variant: 'ghost', onClick: () => void this.playEpisode({ resumeAt: startAt }) },
          ]
        : [{ label: '重试', variant: 'primary', onClick: () => void this.playEpisode({ resumeAt: startAt }) }];
      this.set({
        status: 'error',
        message: {
          title: near.length ? '没找到完全同名、又能播的源' : '这一集暂时播不了',
          sub: near.length
            ? `有 ${near.map((c) => this.label(c.source)).slice(0, 3).join('、')} 等相似片源，要不要手动挑一个？`
            : this.reasons.slice(0, 3).join('\n'),
          spinner: false,
          actions,
        },
      });
      return;
    }

    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      this.set({
        status: 'loading',
        message: {
          title: `正在换到「${this.label(cand.source)}」（${i + 1}/${pool.length}）…`,
          sub: this.reasons.at(-1),
          spinner: true,
        },
      });
      const result = await this.attemptPlay(cand.source, cand.item.id, cand.ep!.index, startAt, seq);
      if (seq !== this.playSeq || this.destroyed) return;
      if (result.ok) {
        this.adoptSource(cand, startAt);
        this.afterPlay(startAt, seq);
        this.notify(`已自动切换到「${this.label(cand.source)}」继续播放`, 'ok');
        return;
      }
      this.reasons.push(`${this.label(cand.source)}：${result.why}`);
      this.tried.add(cand.source);
    }

    this.set({
      status: 'error',
      message: {
        title: '这一集暂时播不了',
        sub: this.reasons.slice(0, 3).join('\n'),
        spinner: false,
        actions: [
          { label: '重试', variant: 'primary', onClick: () => void this.playEpisode({ resumeAt: startAt }) },
          { label: '换个源', variant: 'ghost', onClick: () => this.openPanel('src') },
        ],
      },
    });
  }

  private async attemptPlay(source: string, id: string, index: number, resumeAt: number, seq: number) {
    let play: PlayResult;
    try {
      play = await backend.play(source, id, index);
    } catch (e) {
      return { ok: false, why: (e as Error).message };
    }
    if (seq !== this.playSeq || this.destroyed) return { ok: false, why: '已取消' };
    if (!play.ok || !play.playUrl) {
      return {
        ok: false,
        why: play.error || (play.needLogin ? '需要登录 / 验证码' : '没有播放地址'),
      };
    }
    const stream = await this.startStream(play, resumeAt);
    return stream.ok ? { ok: true } : { ok: false, why: stream.why || '播放失败' };
  }

  /** 挂到 <video> 上，等到「画面真的在动」才算成功 */
  private startStream(play: PlayResult, resumeAt: number) {
    return new Promise<{ ok: boolean; why?: string }>((resolve) => {
      const video = this.video;
      if (!video) return resolve({ ok: false, why: '播放器未就绪' });

      let settled = false;
      let base = 0;
      const finish = (ok: boolean, why?: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('timeupdate', onTime);
        video.removeEventListener('playing', onPlaying);
        video.removeEventListener('error', onError);
        resolve({ ok, why });
      };

      const timer = window.setTimeout(() => finish(false, '15 秒内没能起播'), START_TIMEOUT);

      const onMeta = () => {
        if (resumeAt > 3) {
          try {
            video.currentTime = resumeAt;
          } catch {
            /* ignore */
          }
        }
        base = video.currentTime || 0;
      };
      const onTime = () => {
        if (Math.abs(video.currentTime - base) > 0.2) finish(true);
      };
      const onPlaying = () => {
        if (video.readyState >= 2) finish(true);
      };
      const onError = () => finish(false, '视频加载失败');

      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('timeupdate', onTime);
      video.addEventListener('playing', onPlaying);
      video.addEventListener('error', onError);

      const settings = useApp.getState().settings;
      video.volume = settings.volume;
      video.playbackRate = settings.speed;

      const url = play.playUrl || '';
      const isHls = play.type === 'm3u8' || play.type === 'mpd' || /\.m3u8|\.mpd/i.test(play.url || '');

      const kick = () => {
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // 自动播放策略：先静音起播
            video.muted = true;
            video.play().catch(() => finish(false, '浏览器拦截了播放'));
          });
        }
      };

      if (!isHls) {
        video.src = url;
        kick();
        return;
      }

      void loadHls().then((Hls) => {
        if (settled) return;
        if (Hls && Hls.isSupported()) {
          const instance = new Hls({
            maxBufferLength: 60,
            maxMaxBufferLength: 180,
            enableWorker: true,
            lowLatencyMode: false,
          });
          this.hls = instance;
          instance.loadSource(url);
          instance.attachMedia(video);
          instance.on(Hls.Events.MANIFEST_PARSED, () => {
            this.set({
              qualities: (instance.levels || []).map((l, i) => ({ i, label: QUALITY_LABEL(l.height, i) })),
              level: -1,
            });
            kick();
          });
          instance.on(Hls.Events.ERROR, (_evt, data) => {
            if (!data?.fatal) return;
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              try {
                instance.recoverMediaError();
                return;
              } catch {
                /* ignore */
              }
            }
            finish(false, '播放流中断（' + (data.details || data.type) + '）');
          });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = url;
          kick();
        } else {
          finish(false, '浏览器不支持 HLS');
        }
      });
    });
  }

  /** 换源成功：把剧集列表也换成新源的，选集/下一集才对得上 */
  private async adoptSource(cand: Candidate, resumeAt: number) {
    const title = this.snapshot.detail?.name ?? cand.item.name;
    useApp.getState().rememberSource(title, cand.source, cand.item.id);
    this.set({ source: cand.source, epIndex: cand.ep?.index ?? this.snapshot.epIndex });
    try {
      const detail = await backend.detail(cand.source, cand.item.id);
      if (this.destroyed || !detail?.episodes?.length) return;
      this.set({ detail, epIndex: Math.min(this.snapshot.epIndex, detail.episodes.length - 1) });
      if (this.snapshot.danmakuOn) void this.loadDanmaku();
    } catch {
      /* 拿不到详情不影响播放 */
    }
    void resumeAt;
  }

  private afterPlay(resumeAt: number, seq: number) {
    this.set({ status: 'playing', message: null });
    this.startSaving();
    this.startStallWatch(seq);
    if (this.snapshot.danmakuOn) void this.loadDanmaku();
    if (resumeAt > 5) this.notify(`已从 ${formatClock(resumeAt)} 继续播放`, 'ok');
  }

  /** 播放中途没速度：静默换源，接着放 */
  private startStallWatch(seq: number) {
    this.stopStallWatch();
    let lastPos = this.video?.currentTime ?? 0;
    let lastAt = Date.now();
    this.stallTimer = window.setInterval(() => {
      const video = this.video;
      if (this.destroyed || seq !== this.playSeq || !video) {
        this.stopStallWatch();
        return;
      }
      if (video.paused || !Number.isFinite(video.duration)) {
        lastPos = video.currentTime;
        lastAt = Date.now();
        return;
      }
      if (Math.abs(video.currentTime - lastPos) > 0.25) {
        lastPos = video.currentTime;
        lastAt = Date.now();
        return;
      }
      if (Date.now() - lastAt < STALL_TIMEOUT) return;

      this.stopStallWatch();
      const at = video.currentTime || lastPos || 0;
      const { detail } = this.snapshot;
      if (!detail) return;
      this.reasons = [`${this.label(this.snapshot.source)}：播放卡住了（15 秒没有画面）`];
      this.tried = new Set([this.snapshot.source]);
      this.set({ status: 'loading', message: { title: '这个源卡住了，正在换源…', spinner: true } });
      this.notify('画面卡住了，正在自动换源', 'warn');
      void this.chainPlay(at, this.playSeq, null);
    }, 2000);
  }

  private stopStallWatch() {
    window.clearInterval(this.stallTimer);
    this.stallTimer = 0;
  }

  private startSaving() {
    window.clearInterval(this.saveTimer);
    this.saveTimer = window.setInterval(() => this.saveNow(), 5000);
  }

  private saveNow() {
    const video = this.video;
    const { detail, epIndex, source } = this.snapshot;
    if (!video || !detail) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    useApp.getState().addHistory({
      source,
      id: detail.id,
      name: detail.name,
      pic: detail.pic,
      epIndex,
      epName: detail.episodes[epIndex]?.name ?? '',
      position: video.currentTime,
      duration: video.duration,
      at: Date.now(),
    });
  }

  setVolume(volume: number) {
    const v = Math.min(1, Math.max(0, volume));
    if (this.video) {
      this.video.volume = v;
      this.video.muted = v === 0;
    }
    useApp.getState().patchSettings({ volume: v });
    this.set({ volume: v, muted: v === 0 });
  }

  toggleMute() {
    if (!this.video) return;
    this.video.muted = !this.video.muted;
    this.set({ muted: this.video.muted });
  }

  setSpeed(speed: number) {
    if (this.video) this.video.playbackRate = speed;
    useApp.getState().patchSettings({ speed });
    this.set({ speed });
  }

  setLevel(level: number) {
    if (this.hls) this.hls.currentLevel = level;
    this.set({ level });
  }

  togglePlay() {
    const video = this.video;
    if (!video) return;
    if (video.paused) video.play().catch(() => undefined);
    else video.pause();
  }

  seekTo(time: number) {
    const video = this.video;
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.min(Math.max(0, time), video.duration);
    this.set({ currentTime: video.currentTime });
  }

  seekBy(delta: number) {
    this.seekTo((this.video?.currentTime ?? 0) + delta);
  }

  async toggleFullscreen() {
    try {
      if (!document.fullscreenElement) await this.stage?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      /* 用户手势之外调用会失败，忽略 */
    }
  }

  async togglePip() {
    const video = this.video as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }) | null;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video?.requestPictureInPicture?.();
    } catch {
      this.notify('当前浏览器不支持画中画', 'warn');
    }
  }

  toggleDanmaku() {
    const on = !this.snapshot.danmakuOn;
    useApp.getState().patchSettings({ danmaku: on });
    this.set({ danmakuOn: on, danmaku: on ? this.snapshot.danmaku : [] });
    if (on) void this.loadDanmaku();
  }

  // ── 选集 ────────────────────────────────────────────
  selectEpisode(index: number, opts: { autoNext?: boolean } = {}) {
    const { detail } = this.snapshot;
    if (!detail) return;
    const next = Math.max(0, Math.min(index, detail.episodes.length - 1));
    this.set({ epIndex: next });
    if (opts.autoNext) this.notify(`自动播放 ${detail.episodes[next]?.name ?? ''}`, 'ok');
    void this.playEpisode({});
  }

  next() {
    const { detail, epIndex } = this.snapshot;
    if (!detail) return;
    if (epIndex + 1 < detail.episodes.length) this.selectEpisode(epIndex + 1);
    else this.notify('已经是最后一集了', 'warn');
  }

  prev() {
    const { epIndex } = this.snapshot;
    if (epIndex > 0) this.selectEpisode(epIndex - 1);
    else this.notify('已经是第一集了', 'warn');
  }

  retry() {
    void this.playEpisode({});
  }

  // ── 片源 ────────────────────────────────────────────
  async loadCandidates(force = false) {
    const { detail, source, epIndex } = this.snapshot;
    if (!detail) return;
    if (this.snapshot.candidates && !force) return;
    this.set({ candidatesLoading: true });
    try {
      const ep = detail.episodes[epIndex];
      const res = await findCandidates(detail.name, { exclude: source, ep: ep?.name, epIndex });
      this.set({ candidates: res.candidates ?? [], candidatesLoading: false });
    } catch {
      this.set({ candidates: [], candidatesLoading: false });
    }
  }

  /** 用户在面板里主动换源：从当前进度接着放 */
  async switchSource(cand: Candidate) {
    const keepAt = this.video?.currentTime ?? 0;
    const title = this.snapshot.detail?.name ?? cand.item.name;
    useApp.getState().rememberSource(title, cand.source, cand.item.id);
    this.destroyHls();
    this.set({
      source: cand.source,
      detail: this.snapshot.detail
        ? { ...this.snapshot.detail, id: cand.item.id, name: cand.item.name, pic: cand.item.pic }
        : null,
      epIndex: cand.ep?.index ?? this.snapshot.epIndex,
    });
    await this.playEpisode({ resumeAt: keepAt, exclude: null });
  }

  // ── 弹幕 ────────────────────────────────────────────
  private async loadDanmaku() {
    const { detail, epIndex, source } = this.snapshot;
    if (!detail) return;
    const ep = detail.episodes[epIndex];
    this.set({ danmaku: [] });
    try {
      const res = await backend.danmu(source, {
        title: detail.name,
        episode: epIndex,
        episodeLabel: ep?.name ?? '',
      });
      if (this.destroyed) return;
      const list = (res.list ?? []).filter((d) => d && d.text).sort((a, b) => (a.time || 0) - (b.time || 0));
      this.set({ danmaku: list });
    } catch {
      /* 没弹幕也能看 */
    }
  }

  // ── 工具 ────────────────────────────────────────────
  private savedPosition(source: string, id: string, epIndex: number, name: string) {
    const history = useApp.getState().history;
    const rec = history.find((x) => nameKey(x.name) === nameKey(name)) ?? history.find((x) => x.source === source && x.id === id);
    return rec && rec.epIndex === epIndex ? rec.position || 0 : 0;
  }

  private label(key: string) {
    const { sources } = useApp.getState();
    const meta = sources.find((s) => s.key === key);
    if (!meta) return key || '未知源';
    return meta.title;
  }

  notify(text: string, tone: 'ok' | 'warn' | 'bad' = 'ok') {
    const id = ++this.noticeSeq;
    this.set({ notice: { id, text, tone } });
  }

  clearNotice() {
    this.set({ notice: null });
  }

  openPanel(tab: 'eps' | 'src') {
    this.panelHandler?.(tab);
  }

  private destroyHls() {
    if (this.hls) {
      try {
        this.hls.destroy();
      } catch {
        /* ignore */
      }
      this.hls = null;
    }
    this.set({ qualities: [], level: -1 });
  }
}

const formatClock = (s: number) => {
  const total = Math.max(0, Math.floor(s));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};
