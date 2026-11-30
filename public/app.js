/* AuvFun 网页版 —— 前端（无框架，hash 路由 + hls.js） */
(() => {
  'use strict';

  // ── 存储 ────────────────────────────────────────────
  const LS = {
    get(k, d) {
      try {
        const v = localStorage.getItem('auv.' + k);
        return v == null ? d : JSON.parse(v);
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('auv.' + k, JSON.stringify(v));
      } catch {}
    },
  };

  const state = {
    boot: null,
    /** 'auto' = 让程序自己挑最快的源；否则是具体的源 key */
    source: LS.get('source', 'auto') || 'auto',
    sources: [],
    bestKey: '',
    history: LS.get('history', []),
    favs: LS.get('favorites', []),
    queries: LS.get('queries', []),
    settings: LS.get('settings', { volume: 1, speed: 1, danmaku: true }),
    /** 番剧名 → 能播的源，下次直接用它 */
    srcMemo: LS.get('srcMemo', {}),
  };

  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const MOBILE = () => window.matchMedia('(max-width:900px)').matches;

  // ── 基础工具 ────────────────────────────────────────
  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of [].concat(children || [])) {
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }

  async function api(path, params, { timeout = 60000 } = {}) {
    const u = new URL(path, location.origin);
    for (const [k, v] of Object.entries(params || {})) {
      if (v != null && v !== '') u.searchParams.set(k, String(v));
    }
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeout);
    let res;
    try {
      res = await fetch(u, { headers: { accept: 'application/json' }, signal: ac.signal });
    } catch (e) {
      throw new Error(e && e.name === 'AbortError' ? '请求超时（源站太慢）' : '网络请求失败');
    } finally {
      clearTimeout(timer);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    return data;
  }

  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), ms || 2800);
  }

  function fmtTime(s) {
    s = Math.max(0, Math.floor(Number(s) || 0));
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    return hh > 0
      ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
      : `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  function fmtAgo(at) {
    const d = Date.now() - Number(at || 0);
    if (d < 60000) return '刚刚';
    if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
    if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前';
    if (d < 7 * 86400000) return Math.floor(d / 86400000) + ' 天前';
    return new Date(Number(at)).toLocaleDateString();
  }

  const enc = (s) => encodeURIComponent(String(s == null ? '' : s));
  const dec = (s) => {
    try {
      return decodeURIComponent(String(s || ''));
    } catch {
      return String(s || '');
    }
  };

  /** 标题归一化：判断「是不是同一部番」 */
  const nameKey = (s) =>
    String(s == null ? '' : s)
      .replace(/[\s\u3000]/g, '')
      .replace(/[·:：、,，。.!！?？'"“”‘’()（）\[\]【】《》<>~\-—–_/\\|+*&%$#@^]/g, '')
      .toLowerCase();

  const digitsOf = (s) => {
    const m = /(\d{1,5})/.exec(String(s || ''));
    return m ? Number(m[1]) : null;
  };

  function loadingBox() {
    return h('div', { class: 'loading' }, [h('div', { class: 'spinner' })]);
  }

  function skeletonGrid(n = 12) {
    const g = h('div', { class: 'grid' });
    for (let i = 0; i < n; i++) g.appendChild(h('div', { class: 'sk', style: 'aspect-ratio:2/3' }));
    return g;
  }

  function emptyBox(title, sub, actions) {
    const box = h('div', { class: 'empty' }, [h('b', { text: title })]);
    if (sub) box.appendChild(h('div', { class: 'tips', text: sub }));
    if (actions && actions.length) {
      const row = h('div', { class: 'actions', style: 'justify-content:center;margin-top:18px' });
      for (const a of actions) {
        row.appendChild(h('button', { class: 'btn' + (a.ghost ? ' ghost' : ''), onclick: a.onClick }, a.label));
      }
      box.appendChild(row);
    }
    return box;
  }

  function errBox(msg, retry) {
    return emptyBox('出错了', msg, [
      { label: '重试', onClick: retry || (() => route()) },
      { label: '换数据源', ghost: true, onClick: () => $('sourcemenu').classList.add('open') },
    ]);
  }

  // 懒加载图片
  const io =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          (entries) => {
            for (const en of entries) {
              if (!en.isIntersecting) continue;
              const img = en.target;
              io.unobserve(img);
              const src = img.dataset.src;
              if (src) img.src = src;
            }
          },
          { rootMargin: '400px' }
        )
      : null;

  function posterImg(src, name) {
    const wrap = h('div', { class: 'poster' }, [h('div', { class: 'ph', text: (name || '?').slice(0, 1) })]);
    if (src) {
      const img = h('img', { alt: name || '', loading: 'lazy' });
      img.addEventListener('load', () => {
        img.classList.add('loaded');
        wrap.classList.add('ready');
        const ph = wrap.querySelector('.ph');
        if (ph) ph.remove();
      });
      img.addEventListener('error', () => {
        img.remove();
        wrap.classList.add('failed');
      });
      img.dataset.src = src;
      wrap.appendChild(img);
      if (io) io.observe(img);
      else img.src = src;
    } else {
      wrap.classList.add('failed');
    }
    return wrap;
  }

  const PLAY_SVG = '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="#fff" d="M8 5v14l11-7z"/></svg>';

  /**
   * 卡片
   * @param {{source?:string, tag?:string, progress?:number}} opts
   */
  function card(item, opts = {}) {
    const source = opts.source || item.source;
    const el = h(
      'div',
      {
        class: 'card',
        onclick: () => {
          const q = item.name ? `?n=${enc(item.name)}&p=${enc(item.picRaw || '')}` : '';
          go(`#/detail/${enc(source)}/${enc(item.id)}${q}`);
        },
      },
      [posterImg(item.pic, item.name)]
    );
    const poster = el.querySelector('.poster');
    poster.appendChild(h('div', { class: 'playhint' }, [h('span', { html: PLAY_SVG })]));
    if (item.remarks) poster.appendChild(h('div', { class: 'rem', text: item.remarks }));
    if (opts.tag) poster.appendChild(h('div', { class: 'srctag', text: opts.tag }));
    if (opts.progress > 0.5) {
      poster.appendChild(h('div', { class: 'prog' }, [h('i', { style: `width:${Math.min(100, opts.progress)}%` })]));
    }
    el.appendChild(h('div', { class: 'name', text: item.name }));
    const sub = [item.year, item.type].filter(Boolean).join(' · ');
    if (sub) el.appendChild(h('div', { class: 'sub', text: sub }));
    return el;
  }

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  // ── 数据源：健康度 / 自动选源 ─────────────────────────
  function label(key) {
    const meta = state.sources.find((s) => s.key === key);
    if (!meta) return key || '未知源';
    return (state.labels && state.labels[key]) || meta.title;
  }

  /** 配置里存在同名源（两个都叫 Auv源1），加 key 区分 */
  function buildLabels() {
    const count = {};
    for (const s of state.sources) count[s.title] = (count[s.title] || 0) + 1;
    const map = {};
    for (const s of state.sources) map[s.key] = count[s.title] > 1 ? `${s.title}·${s.key}` : s.title;
    state.labels = map;
  }

  function healthOf(key) {
    const meta = state.sources.find((s) => s.key === key);
    return (meta && meta.health) || { state: 'unknown', ms: 0 };
  }

  function dotState(key) {
    const st = healthOf(key);
    if (st.state === 'fail') return 'fail';
    if (st.state === 'weak') return 'weak';
    if (st.state === 'slow') return 'slow';
    if (st.state === 'ok') return 'ok';
    return '';
  }

  function usableSources() {
    return state.sources.filter((s) => s.enabled && s.kind !== 'comic' && !s.danmuOnly);
  }

  /** 自动模式下真正用的源 */
  function activeSource() {
    if (state.source !== 'auto' && usableSources().some((s) => s.key === state.source)) return state.source;
    return state.bestKey || (usableSources()[0] && usableSources()[0].key) || '';
  }

  function applyBootstrap(data) {
    state.boot = data;
    state.sources = data.sources || [];
    state.bestKey = data.bestKey || data.defaultKey || '';
    buildLabels();
    const usable = usableSources();
    if (state.source !== 'auto' && !usable.some((s) => s.key === state.source)) {
      state.source = 'auto';
      LS.set('source', 'auto');
    }
    renderSourceMenu();
    updateSourceBtn();
  }

  async function bootstrap(force) {
    if (state.boot && !force) return state.boot;
    applyBootstrap(await api('/api/bootstrap', force ? { force: 1 } : {}, { timeout: 45000 }));
    return state.boot;
  }

  async function refreshHealth() {
    try {
      toast('正在检测各个源…', 1500);
      let data = await api('/api/sources', { probe: 1 }, { timeout: 45000 });
      applyBootstrap({ ...(state.boot || {}), ...data });
      // 探测在服务端后台跑，这里轮询进度，边探边把点变绿
      for (let i = 0; i < 40 && data.probing; i++) {
        await new Promise((r) => setTimeout(r, 2500));
        data = await api('/api/sources', {}, { timeout: 30000 });
        applyBootstrap({ ...(state.boot || {}), ...data });
      }
      const ok = usableSources().filter((s) => ['ok', 'slow'].includes(healthOf(s.key).state));
      toast(`检测完成：${ok.length}/${usableSources().length} 个源可用`, 2600);
    } catch (e) {
      toast('检测失败：' + e.message);
    }
  }

  function renderSourceMenu() {
    const menu = $('sourcemenu');
    menu.innerHTML = '';
    menu.appendChild(
      h('div', { class: 'm-head' }, [
        h('span', { text: '数据源' }),
        h('span', { class: 'refresh', text: '重新检测', onclick: refreshHealth }),
      ])
    );
    const autoItem = h(
      'div',
      {
        class: 'source-item' + (state.source === 'auto' ? ' active' : ''),
        onclick: () => {
          state.source = 'auto';
          LS.set('source', 'auto');
          updateSourceBtn();
          renderSourceMenu();
          menu.classList.remove('open');
          afterSourceChange();
        },
      },
      [
        h('span', { class: 'dot ' + dotState(state.bestKey) }),
        h('span', { text: '自动（推荐）' }),
        h('span', { class: 'k', text: state.bestKey ? '当前 ' + label(state.bestKey) : '' }),
      ]
    );
    menu.appendChild(autoItem);

    for (const s of state.sources) {
      if (s.kind === 'comic') continue;
      const st = healthOf(s.key);
      const right = [];
      if (s.danmuOnly) right.push(h('span', { class: 'badge', text: '仅弹幕' }));
      if (st.caps && st.caps.play === false) right.push(h('span', { class: 'badge', text: '只读' }));
      if (st.state === 'fail') right.push(h('span', { class: 'badge', text: '不可用' }));
      else if (st.state === 'weak') right.push(h('span', { class: 'badge', text: '内容少' }));
      else if (st.ms) right.push(h('span', { text: (st.ms / 1000).toFixed(1) + 's' }));
      menu.appendChild(
        h(
          'div',
          {
            class: 'source-item' + (s.key === activeSource() && state.source !== 'auto' ? ' active' : '') + (s.enabled ? '' : ' off'),
            onclick: () => {
              if (!s.enabled) return toast('该源当前被官方关闭');
              if (st.state === 'fail') toast(`「${label(s.key)}」现在连不上，可能还是会自动跳到别的源`, 2600);
              state.source = s.key;
              LS.set('source', s.key);
              updateSourceBtn();
              renderSourceMenu();
              menu.classList.remove('open');
              afterSourceChange();
            },
          },
          [h('span', { class: 'dot ' + dotState(s.key) }), h('span', { text: label(s.key) }), h('span', { class: 'k' }, right)]
        )
      );
    }
  }

  function afterSourceChange() {
    matchCache.clear();
    const r = parseHash();
    if (r.name === 'detail' || r.name === 'cat' || r.name === 'search') go('#/home');
    else route();
  }

  function updateSourceBtn() {
    const auto = state.source === 'auto';
    const key = activeSource();
    $('sourcename').textContent = auto ? (key ? `自动 · ${label(key)}` : '自动') : label(key);
    const d = $('sourcedot');
    d.className = 'dot ' + dotState(key);
  }

  $('sourcebtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('sourcemenu').classList.toggle('open');
  });
  document.addEventListener('click', () => $('sourcemenu').classList.remove('open'));
  $('sourcemenu').addEventListener('click', (e) => e.stopPropagation());

  // ── 搜索入口 ────────────────────────────────────────
  function doSearch(q) {
    q = String(q || '').trim();
    if (!q) return;
    $('q').value = q;
    $('mq').value = q;
    $('msearch').hidden = true;
    go('#/search/' + enc(q));
  }
  $('searchform').addEventListener('submit', (e) => {
    e.preventDefault();
    doSearch($('q').value);
  });
  $('msearchform').addEventListener('submit', (e) => {
    e.preventDefault();
    doSearch($('mq').value);
  });
  $('btnmsearch').addEventListener('click', () => {
    $('msearch').hidden = false;
    $('mq').value = $('q').value || '';
    setTimeout(() => $('mq').focus(), 30);
  });
  $('msearchclose').addEventListener('click', () => ($('msearch').hidden = true));

  // ── 路由 ────────────────────────────────────────────
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [pathPart, queryPart] = raw.split('?');
    const seg = pathPart.split('/').filter((x) => x !== '');
    const query = {};
    for (const [k, v] of new URLSearchParams(queryPart || '')) query[k] = v;
    const name = seg[0] || 'home';
    if (name === 'detail') return { name, source: dec(seg[1]), id: dec(seg.slice(2).join('/')), query };
    if (name === 'cat') return { name, cat: dec(seg[1] || ''), query };
    if (name === 'search') return { name, q: dec(seg[1] || ''), query };
    return { name, query };
  }

  let routeSeq = 0;
  async function route() {
    const seq = ++routeSeq;
    const r = parseHash();
    for (const a of document.querySelectorAll('.nav a, .tabbar a')) {
      a.classList.toggle('active', a.dataset.nav === r.name || (r.name === 'detail' && a.dataset.nav === 'home'));
    }
    closePlayer(false);
    $('msearch').hidden = true;
    app.innerHTML = '';
    app.appendChild(loadingBox());
    window.scrollTo({ top: 0 });
    try {
      await bootstrap();
      if (seq !== routeSeq) return;
      if (r.name === 'home') await viewHome(seq);
      else if (r.name === 'cat') await viewCat(r, seq);
      else if (r.name === 'search') await viewSearch(r, seq);
      else if (r.name === 'detail') await viewDetail(r, seq);
      else if (r.name === 'history') viewHistory(r);
      else go('#/home');
    } catch (e) {
      if (seq !== routeSeq) return;
      app.innerHTML = '';
      app.appendChild(errBox(e.message, () => route()));
    }
  }
  window.addEventListener('hashchange', route);

  // ── 首页 ────────────────────────────────────────────
  async function viewHome(seq) {
    // 骨架屏：不要让用户看着转圈
    app.innerHTML = '';
    app.appendChild(h('div', { class: 'sk sk-hero' }));
    app.appendChild(h('div', { class: 'sk-row' }, [0, 1, 2, 3, 4, 5].map(() => h('div', {}, [h('div', { class: 'sk' })]))));

    const data = await api('/api/home', { source: state.source === 'auto' ? 'auto' : state.source }, { timeout: 120000 });
    if (seq !== routeSeq) return;
    if (data.source) {
      state.bestKey = data.source;
      updateSourceBtn();
    }
    const sections = data.sections || [];
    app.innerHTML = '';

    // 顶部提示条：谁在供数据、有没有被自动切换
    const dotClass = dotState(data.source);
    const note = h('div', { class: 'notebar' }, [
      h('span', { class: 'sp ' + (dotClass === 'fail' ? 'warn' : '') }),
      h('span', {
        text: data.switched
          ? `「${label(data.requested)}」现在连不上，已自动切到「${label(data.source)}」`
          : state.source === 'auto'
            ? `自动选用「${label(data.source)}」`
            : `当前数据源：${label(data.source)}`,
      }),
    ]);
    if (data.switched) {
      note.appendChild(
        h('span', {
          class: 'act',
          text: '就用这个源',
          onclick: () => {
            state.source = data.source;
            LS.set('source', data.source);
            updateSourceBtn();
            renderSourceMenu();
            route();
          },
        })
      );
    } else if (state.source === 'auto') {
      note.appendChild(
        h('span', {
          class: 'act',
          text: '换个源',
          onclick: () => $('sourcemenu').classList.toggle('open'),
        })
      );
    } else {
      note.appendChild(h('span', { class: 'act', text: '改回自动', onclick: () => { state.source = 'auto'; LS.set('source', 'auto'); updateSourceBtn(); renderSourceMenu(); route(); } }));
    }
    app.appendChild(note);

    if (!sections.length) {
      app.appendChild(
        emptyBox('这个源没返回首页内容', '可以换一个数据源，或者直接搜片名', [
          { label: '换个源看看', onClick: () => $('sourcemenu').classList.toggle('open') },
          { label: '搜索', ghost: true, onClick: () => $('btnmsearch').click() },
        ])
      );
      return;
    }

    // 继续观看
    const recent = state.history.filter((r) => r.name).slice(0, 12);
    if (recent.length) {
      const row = h('section', { class: 'row' }, [
        h('div', { class: 'row-head' }, [
          h('h2', { class: 'row-title', text: '继续观看' }),
          h('span', { class: 'row-more', text: '全部 ›', onclick: () => go('#/history') }),
        ]),
      ]);
      const sc = h('div', { class: 'scroller' });
      for (const rec of recent) sc.appendChild(historyCard(rec, 'home'));
      row.appendChild(sc);
      app.appendChild(row);
    }

    // 轮播
    const heroSection = sections.find((s) => s.title && /推荐|热门|最新|banner/i.test(s.title)) || sections[0];
    const rest = sections.filter((s) => s !== heroSection);
    const withPic = (heroSection.items || []).filter((i) => i.pic);
    const heroItems = (withPic.length ? withPic : heroSection.items || []).slice(0, 6);
    if (heroItems.length) {
      const hero = h('section', { class: 'hero' });
      const bg = h('div', { class: 'hero-bg' });
      const body = h('div', { class: 'hero-body' });
      const dots = h('div', { class: 'hero-dots' });
      hero.append(bg, body, dots);
      app.appendChild(hero);
      let idx = 0;
      let timer = null;
      const paint = (i) => {
        idx = i;
        const it = heroItems[i];
        if (!it) return;
        bg.style.backgroundImage = it.pic ? `url("${it.pic}")` : '';
        body.innerHTML = '';
        // 注意：Element.append(null) 会渲染出字符串 "null"，必须先过滤
        body.append(
          ...[
            h('h1', { class: 'hero-title', text: it.name }),
            h('div', { class: 'hero-meta' }, [
              it.remarks ? h('span', { text: it.remarks }) : null,
              it.year ? h('span', { text: it.year }) : null,
              it.type ? h('span', { text: it.type }) : null,
              it.score ? h('span', { text: '★ ' + it.score }) : null,
            ]),
            it.desc && it.desc !== 'null' ? h('p', { class: 'hero-desc', text: it.desc }) : null,
            h('div', { class: 'actions' }, [
              h('button', { class: 'btn', onclick: () => playItem(data.source, it) }, '立即播放'),
              h('button', {
                class: 'btn ghost',
                onclick: () => go(`#/detail/${enc(data.source)}/${enc(it.id)}?n=${enc(it.name)}&p=${enc(it.picRaw || '')}`),
              }, '详情'),
            ]),
          ].filter(Boolean)
        );
        dots.innerHTML = '';
        heroItems.forEach((_, j) => dots.appendChild(h('i', { class: j === idx ? 'on' : '', onclick: () => paint(j) })));
      };
      paint(0);
      if (heroItems.length > 1) {
        const tick = () => {
          if (!document.body.contains(hero) || document.hidden) return;
          paint((idx + 1) % heroItems.length);
        };
        timer = setInterval(tick, 6500);
        hero.addEventListener('mouseenter', () => clearInterval(timer));
        hero.addEventListener('mouseleave', () => (timer = setInterval(tick, 6500)));
      }
    }

    for (const s of rest) {
      const row = h('section', { class: 'row' }, [
        h('div', { class: 'row-head' }, [
          h('h2', { class: 'row-title', text: s.title }),
          h('span', {
            class: 'row-more',
            text: '更多 ›',
            onclick: () => (s.key && !s.key.startsWith('__') ? go(`#/cat/${enc(s.key)}`) : go('#/cat')),
          }),
        ]),
      ]);
      const sc = h('div', { class: 'scroller' });
      for (const it of s.items) sc.appendChild(card(it, { source: data.source }));
      row.appendChild(sc);
      app.appendChild(row);
    }
  }

  function historyCard(rec, where) {
    const pct = rec.duration ? Math.min(100, (rec.position / rec.duration) * 100) : 0;
    const el = h(
      'div',
      {
        class: where === 'home' ? 'hist-card' : 'hist-row',
        onclick: () => resumeRecord(rec),
      },
      where === 'home'
        ? [
            rec.pic ? h('img', { src: rec.pic, alt: rec.name, loading: 'lazy' }) : h('img', {}),
            h('div', { class: 'hi' }, [
              h('b', { text: rec.name }),
              h('span', { text: `${rec.epName || '第' + (rec.epIndex + 1) + '集'} · ${fmtTime(rec.position)}` }),
              h('div', { class: 'bar' }, [h('i', { style: `width:${pct}%` })]),
            ]),
          ]
        : [
            rec.pic ? h('img', { src: rec.pic, alt: rec.name, loading: 'lazy' }) : h('img', {}),
            h('div', { class: 'hist-info' }, [
              h('b', { text: rec.name }),
              h('span', {
                text: `${rec.epName || '第' + (rec.epIndex + 1) + '集'} · 看到 ${fmtTime(rec.position)}${rec.duration ? ' / ' + fmtTime(rec.duration) : ''} · ${fmtAgo(rec.at)}`,
              }),
              h('div', { class: 'mini-progress' }, [h('i', { style: `width:${pct}%` })]),
            ]),
            h('div', { class: 'hist-act' }, [
              h('div', {
                class: 'icon',
                title: '继续播放',
                text: '▶',
                onclick: (e) => {
                  e.stopPropagation();
                  resumeRecord(rec);
                },
              }),
              h('div', {
                class: 'icon',
                title: '删除记录',
                text: '✕',
                onclick: (e) => {
                  e.stopPropagation();
                  state.history = state.history.filter((x) => x !== rec);
                  LS.set('history', state.history);
                  el.remove();
                  toast('已删除记录');
                },
              }),
            ]),
          ]
    );
    return el;
  }

  /** 从记录直接开播（回到那一集那一秒）；优先用上次真正能播的源 */
  async function resumeRecord(rec) {
    openPlayerShell();
    showOverlay(`正在打开「${rec.name}」…`, { spinner: true });
    const memo = state.srcMemo[nameKey(rec.name)];
    const tries = [];
    if (memo && memo.source && memo.id) tries.push({ source: memo.source, id: memo.id });
    if (!tries.some((t) => t.source === rec.source)) tries.push({ source: rec.source, id: rec.id });
    let opened = false;
    for (const t of tries) {
      try {
        const { detail } = await api('/api/detail', { source: t.source, id: t.id }, { timeout: 90000 });
        if (!detail || !detail.episodes.length) continue;
        // 换源后集数可能对不上，按集名找同一集
        let idx = Math.min(rec.epIndex || 0, detail.episodes.length - 1);
        const byName = detail.episodes.findIndex((e) => e.name === rec.epName);
        if (byName >= 0) idx = byName;
        player.source = t.source;
        player.detail = detail;
        player.epIndex = idx;
        player.open = true;
        setStageTitle(detail.name + ' · ' + (detail.episodes[idx] || {}).name);
        sourceTabLoaded = false;
        renderEpisodes();
        await playEpisode({ resumeAt: rec.position || 0 });
        opened = true;
        break;
      } catch {}
    }
    if (!opened) {
      showOverlay('这部番现在打不开了', {
        spinner: false,
        actions: [
          { label: '详情页', onClick: () => { closePlayer(); go(`#/detail/${enc(rec.source)}/${enc(rec.id)}?n=${enc(rec.name)}`); } },
          { label: '关闭', ghost: true, onClick: () => closePlayer() },
        ],
      });
    }
  }

  /** 卡片/轮播上的「立即播放」：有剧集直接播，没有就跳详情自动找源 */
  async function playItem(source, item) {
    try {
      toast('正在准备播放…', 1200);
      const { detail } = await api('/api/detail', { source, id: item.id }, { timeout: 90000 });
      if (!detail || !detail.episodes.length) {
        go(`#/detail/${enc(source)}/${enc(item.id)}?n=${enc(item.name)}&p=${enc(item.picRaw || '')}`);
        return;
      }
      const rec = findHistory(source, item.id, item.name);
      openPlayerShell();
      player.source = source;
      player.detail = detail;
      player.epIndex = rec && rec.epIndex < detail.episodes.length ? rec.epIndex : 0;
      player.open = true;
      setStageTitle(detail.name + ' · ' + (detail.episodes[player.epIndex] || {}).name);
      renderEpisodes();
      await playEpisode({ resumeAt: rec && rec.epIndex === player.epIndex ? rec.position : 0 });
    } catch (e) {
      toast('获取详情失败：' + e.message, 3200);
    }
  }

  // ── 分类 ────────────────────────────────────────────
  async function viewCat(r, seq) {
    app.innerHTML = '';
    app.appendChild(h('h1', { class: 'section-title', text: '分类' }));
    const holder = h('div', {});
    app.appendChild(holder);
    holder.appendChild(skeletonGrid(12));

    let data;
    try {
      data = await api('/api/categories', { source: state.source === 'auto' ? 'auto' : state.source }, { timeout: 120000 });
    } catch (e) {
      holder.innerHTML = '';
      holder.appendChild(
        errBox(e.message, () => route())
      );
      return;
    }
    if (seq !== routeSeq) return;
    const categories = data.categories || [];
    if (data.source) {
      state.bestKey = data.source;
      updateSourceBtn();
    }
    holder.innerHTML = '';
    if (!categories.length) {
      holder.appendChild(
        emptyBox('这个源没有分类页', '它只提供首页/搜索。换个源，或者直接搜片名', [
          { label: '换个源', onClick: () => $('sourcemenu').classList.toggle('open') },
          { label: '搜索', ghost: true, onClick: () => $('btnmsearch').click() },
        ])
      );
      return;
    }

    const tabs = h('div', { class: 'cat-tabs' });
    const filterBox = h('div', { class: 'filters' });
    const grid = h('div', { class: 'grid' });
    const sentinel = h('div', { style: 'height:1px' });
    const moreWrap = h('div', { style: 'text-align:center;margin-top:24px' });
    holder.append(tabs, filterBox, grid, sentinel, moreWrap);

    let activeCat = categories.find((c) => c.key === (r.cat || '')) || categories[0];
    const filters = {};
    let page = 1;
    let loading = false;
    let exhausted = false;
    let flatList = null;
    let cursor = 0;

    categories.forEach((c) => {
      tabs.appendChild(
        h('button', {
          class: 'chip' + (c === activeCat ? ' active' : ''),
          text: c.title || c.name || c.key || '推荐',
          onclick: () => {
            activeCat = c;
            [...tabs.children].forEach((b, i) => b.classList.toggle('active', categories[i] === c));
            page = 1;
            cursor = 0;
            renderFilters();
            load(true);
          },
        })
      );
    });

    function renderFilters() {
      filterBox.innerHTML = '';
      const fl = (activeCat && activeCat.filters) || [];
      for (const f of fl) {
        if (!f || !Array.isArray(f.value) || !f.value.length) continue;
        const cur = filters[f.key] != null ? filters[f.key] : f.value[0] && f.value[0].v;
        filters[f.key] = cur;
        const opts = h('div', { class: 'filter-opts' });
        for (const o of f.value) {
          opts.appendChild(
            h('button', {
              class: 'opt' + (String(o.v) === String(cur) ? ' active' : ''),
              text: o.n || String(o.v),
              onclick: (e) => {
                filters[f.key] = o.v;
                [...opts.children].forEach((b) => b.classList.remove('active'));
                e.currentTarget.classList.add('active');
                page = 1;
                load(true);
              },
            })
          );
        }
        filterBox.appendChild(
          h('div', { class: 'filter-row' }, [
            f.name === '' ? null : h('div', { class: 'filter-label', text: f.name || f.key }),
            opts,
          ])
        );
      }
    }

    async function load(reset) {
      if (loading) return;
      loading = true;
      if (reset) {
        grid.innerHTML = '';
        for (let i = 0; i < 12; i++) grid.appendChild(h('div', { class: 'sk', style: 'aspect-ratio:2/3' }));
        exhausted = false;
        page = 1;
        moreWrap.innerHTML = '';
      }
      try {
        let items = [];
        if (!activeCat.key) {
          if (!flatList) {
            const home = await api('/api/home', { source: data.source }, { timeout: 90000 });
            const seen = new Set();
            flatList = [];
            for (const s of home.sections || []) {
              for (const it of s.items) {
                if (seen.has(it.id + it.name)) continue;
                seen.add(it.id + it.name);
                flatList.push(it);
              }
            }
          }
          items = flatList.slice(cursor, cursor + 30);
          cursor += 30;
          if (flatList.length <= cursor) exhausted = true;
        } else {
          const d = await api('/api/search-filtered', {
            source: data.source,
            cat: activeCat.key,
            filters: JSON.stringify(filters),
            page,
          }, { timeout: 90000 });
          items = d.items || [];
          page += 1;
          if (!items.length) exhausted = true;
        }
        if (seq !== routeSeq) return;
        if (reset) grid.innerHTML = '';
        if (reset && !items.length) grid.appendChild(emptyBox('这个分类下还没有内容', '换个分类或筛选条件试试'));
        for (const it of items) grid.appendChild(card(it, { source: data.source }));
      } catch (e) {
        if (reset) grid.innerHTML = '';
        grid.appendChild(errBox(e.message, () => load(true)));
        exhausted = true;
      } finally {
        loading = false;
        moreWrap.innerHTML = '';
        if (!exhausted && grid.querySelector('.card')) {
          moreWrap.appendChild(h('button', { class: 'btn ghost', onclick: () => load(false) }, '加载更多'));
        } else if (exhausted && grid.querySelector('.card')) {
          moreWrap.appendChild(h('div', { style: 'color:var(--fg-dim);font-size:12px', text: '— 到底了 —' }));
        }
        // 内容不够高时不能干等 IntersectionObserver（不会再次触发），主动再要一页
        setTimeout(maybeMore, 260);
      }
    }

    function maybeMore() {
      if (loading || exhausted || !grid.querySelector('.card')) return;
      const rect = sentinel.getBoundingClientRect();
      if (rect.top < window.innerHeight + 400) load(false);
    }

    // 滚到底自动加载
    if ('IntersectionObserver' in window) {
      const so = new IntersectionObserver(
        (es) => {
          if (es.some((e) => e.isIntersecting) && !loading && !exhausted) load(false);
        },
        { rootMargin: '600px' }
      );
      so.observe(sentinel);
    }

    renderFilters();
    load(true);
  }

  // ── 搜索（跨源合并） ─────────────────────────────────
  async function viewSearch(r, seq) {
    const q = (r.q || '').trim();
    $('q').value = q;
    app.innerHTML = '';

    if (!q) {
      app.appendChild(h('h1', { class: 'section-title', text: '搜索' }));
      if (state.queries.length) {
        app.appendChild(h('div', { class: 'row-title', style: 'font-size:13px;color:var(--fg-dim);margin-bottom:4px', text: '最近搜过' }));
        const chips = h('div', { class: 'qchips' });
        for (const item of state.queries.slice(0, 12)) {
          chips.appendChild(
            h('span', { class: 'qchip', onclick: () => doSearch(item) }, [
              h('span', { text: item }),
              h('span', {
                class: 'x',
                text: '✕',
                onclick: (e) => {
                  e.stopPropagation();
                  state.queries = state.queries.filter((x) => x !== item);
                  LS.set('queries', state.queries);
                  route();
                },
              }),
            ])
          );
        }
        app.appendChild(chips);
      }
      app.appendChild(emptyBox('想看什么？', '输入番剧名，会同时搜所有可用的源'));
      return;
    }

    if (!state.queries.includes(q)) {
      state.queries.unshift(q);
      state.queries = state.queries.slice(0, 12);
      LS.set('queries', state.queries);
    }

    app.appendChild(h('h1', { class: 'section-title' }, [h('span', { text: `搜索：${q}` })]));
    app.appendChild(
      h('div', { class: 'searching' }, [h('div', { class: 'spinner', style: 'width:16px;height:16px;border-width:2px' }), h('span', { text: '正在所有源里找…' })])
    );
    app.appendChild(skeletonGrid(10));

    const data = await api('/api/multi-search', { q, sources: activeSource(), limit: 10 }, { timeout: 150000 });
    if (seq !== routeSeq) return;
    app.innerHTML = '';
    app.appendChild(h('h1', { class: 'section-title' }, [h('span', { text: `搜索：${q}` })]));

    // 合并同名条目：一个番剧一张卡，标「N 个源」
    const groups = new Map();
    for (const grp of data.results || []) {
      for (const it of grp.items || []) {
        const k = nameKey(it.name);
        if (!k) continue;
        if (!groups.has(k)) groups.set(k, { name: it.name, items: [] });
        groups.get(k).items.push({ ...it, source: grp.source });
      }
    }
    const rank = (key) => {
      const st = healthOf(key).state;
      return st === 'ok' ? 0 : st === 'slow' ? 1 : st === 'weak' ? 2 : st === 'unknown' ? 3 : 4;
    };
    const merged = [...groups.values()].map((g) => {
      g.items.sort((a, b) => rank(a.source) - rank(b.source));
      const best = g.items[0];
      return { ...best, sources: g.items.map((x) => x.source), name: best.name };
    });
    // 多个源都能搜到的更可能是「正主」，排前面；再看源健康度和名字长度
    merged.sort((a, b) => {
      if (b.sources.length !== a.sources.length) return b.sources.length - a.sources.length;
      const dr = rank(a.source) - rank(b.source);
      if (dr) return dr;
      return String(a.name).length - String(b.name).length;
    });

    if (!merged.length) {
      const failed = (data.results || []).filter((r2) => r2.error);
      app.appendChild(
        emptyBox('没有搜到', failed.length ? `有 ${failed.length} 个源没响应，可以换个关键词再试` : '换个关键词，或者换个数据源', [
          { label: '换个关键词', ghost: true, onClick: () => $('btnmsearch').click() },
        ])
      );
      return;
    }

    app.appendChild(h('div', { class: 'searching' }, [h('span', { text: `找到 ${merged.length} 部，来自 ${new Set(merged.flatMap((m) => m.sources)).size} 个源` })]));
    const grid = h('div', { class: 'grid' });
    for (const it of merged) {
      grid.appendChild(
        card(it, {
          source: it.source,
          tag: it.sources.length > 1 ? `${it.sources.length} 个源` : label(it.source),
        })
      );
    }
    app.appendChild(grid);
  }

  // ── 跨源匹配缓存 ────────────────────────────────────
  const matchCache = new Map();

  function matchKey(title, opts) {
    return nameKey(title) + '|' + (opts.exclude || '') + '|' + (opts.ep || '') + '|' + (opts.epIndex || 0);
  }

  async function getMatch(title, opts = {}) {
    if (!title) return { candidates: [], tried: [] };
    const ck = matchKey(title, opts);
    const hit = matchCache.get(ck);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.promise ? await hit.promise : hit.data;
    const promise = api(
      '/api/match',
      { title, exclude: opts.exclude || '', ep: opts.ep || '', epIndex: opts.epIndex || 0, limit: opts.limit || 6 },
      { timeout: 180000 }
    ).then((d) => {
      matchCache.set(ck, { at: Date.now(), data: d });
      return d;
    }).catch((e) => {
      matchCache.delete(ck);
      throw e;
    });
    matchCache.set(ck, { at: Date.now(), promise });
    return promise;
  }

  // ── 详情 ────────────────────────────────────────────
  async function viewDetail(r, seq) {
    const requested = r.source;
    const titleHint = dec(r.query.n || '');
    // 记住「这部番上次哪个源能播」，下次直接用
    const memoKey = nameKey(titleHint);
    let source = requested;
    const memo = state.srcMemo[memoKey];
    if (memo && memo.source && usableSources().some((s) => s.key === memo.source)) {
      if (!source || source === 'auto' || healthOf(source).state === 'fail') source = memo.source;
    }
    if (!source || source === 'auto') source = activeSource();

    app.innerHTML = '';
    app.appendChild(loadingBox());

    let detail;
    try {
      const res = await api('/api/detail', { source, id: r.id }, { timeout: 120000 });
      detail = res.detail;
    } catch (e) {
      if (seq !== routeSeq) return;
      app.innerHTML = '';
      app.appendChild(
        emptyBox('这个源打不开这部剧', e.message, [
          { label: '重试', onClick: () => route() },
          { label: '换个源', ghost: true, onClick: () => $('sourcemenu').classList.toggle('open') },
        ])
      );
      return;
    }
    if (seq !== routeSeq) return;

    if (!detail.name) detail.name = titleHint || '未知番剧';
    // 浏览型源（豆瓣）没有剧集：自动去别的源找能播的
    if (!detail.episodes.length) {
      app.innerHTML = '';
      app.appendChild(loadingBox());
      app.appendChild(h('div', { class: 'empty' }, [h('b', { text: '这个源只提供浏览信息，正在为你找可播放的源…' })]));
      const tried = new Set([source]);
      try {
        const m = await getMatch(detail.name, { exclude: source });
        const cand = (m.candidates || []).find((c) => !tried.has(c.source) && (c.score || 0) >= 0.75);
        if (cand && seq === routeSeq) {
          rememberSource(detail.name, cand.source, cand.item.id);
          toast(`已自动切换到「${label(cand.source)}」`, 2600);
          go(`#/detail/${enc(cand.source)}/${enc(cand.item.id)}?n=${enc(cand.item.name)}`);
          return;
        }
      } catch {}
      if (seq !== routeSeq) return;
      app.innerHTML = '';
      app.appendChild(h('h1', { class: 'section-title', text: detail.name }));
      app.appendChild(
        emptyBox('没找到能播这个番的源', '可能太新或太小众，换个关键词搜搜看', [
          { label: '搜索其它源', onClick: () => doSearch(detail.name) },
          { label: '返回', ghost: true, onClick: () => history.back() },
        ])
      );
      return;
    }

    rememberSource(detail.name, source, detail.id);
    renderDetail(detail, source);
  }

  function rememberSource(title, source, id) {
    const k = nameKey(title);
    if (!k || !source) return;
    state.srcMemo[k] = { source, id: id || ((state.srcMemo[k] || {}).id || '') };
    const keys = Object.keys(state.srcMemo);
    if (keys.length > 300) delete state.srcMemo[keys[0]];
    LS.set('srcMemo', state.srcMemo);
  }

  function renderDetail(d, source) {
    app.innerHTML = '';

    const cover = h('div', { class: 'cover' });
    if (d.pic) cover.appendChild(h('img', { src: d.pic, alt: d.name }));

    const info = h('div', {});
    info.append(
      h('h1', { text: d.name }),
      h('div', { class: 'meta-line' }, [
        d.score ? h('span', { class: 'tag hot', text: '★ ' + d.score }) : null,
        d.year && d.year !== '1970' ? h('span', { class: 'tag', text: d.year }) : null,
        d.type ? h('span', { class: 'tag', text: d.type }) : null,
        d.remarks ? h('span', { class: 'tag', text: d.remarks }) : null,
        h('span', { class: 'tag ok', text: label(source) }),
      ])
    );
    if (d.desc) {
      const p = h('p', { class: 'desc', text: d.desc });
      const t = h('span', { class: 'desc-toggle', text: '展开简介' });
      t.addEventListener('click', () => {
        p.classList.toggle('open');
        t.textContent = p.classList.contains('open') ? '收起简介' : '展开简介';
      });
      info.append(p, t);
    }

    const rec = findHistory(source, d.id, d.name);
    const startIdx = rec && rec.epIndex < d.episodes.length ? rec.epIndex : 0;

    // 片源条（后台匹配出来再填）
    const srcbar = h('div', { class: 'srcbar' });
    const actions = h('div', { class: 'actions' }, [
      h('button', {
        class: 'btn',
        onclick: () => openPlayer(source, d, startIdx),
      }, rec ? `继续观看 · ${d.episodes[startIdx].name}` : '开始观看'),
      h('button', { class: 'btn ghost', onclick: () => openPlayer(source, d, 0) }, '第一集'),
      h('button', {
        class: 'btn ghost',
        onclick: (e) => {
          toggleFavorite(source, d);
          e.currentTarget.textContent = isFavorite(d.name) ? '已追番 ✓' : '追番';
        },
      }, isFavorite(d.name) ? '已追番 ✓' : '追番'),
    ]);

    info.append(actions, srcbar);
    if (rec) {
      info.appendChild(
        h('div', { class: 'notebar', style: 'margin:0 0 18px' }, [
          h('span', { class: 'sp' }),
          h('span', { text: `上次看到 ${rec.epName || '第' + (rec.epIndex + 1) + '集'} ${fmtTime(rec.position)}` }),
        ])
      );
    }

    // 选集
    const epsWrap = h('div', { class: 'eps-wrap' });
    const PAGE = 120;
    let pageStart = Math.floor(startIdx / PAGE) * PAGE;
    const epsGrid = h('div', { class: 'eps' });
    const countEl = h('span', { class: 'count', text: '' });
    const pager = h('div', { class: 'pager' });
    const epsHead = h('div', { class: 'eps-head' }, [h('h3', { text: '选集' }), countEl, pager]);

    function renderEps() {
      epsGrid.innerHTML = '';
      const slice = d.episodes.slice(pageStart, pageStart + PAGE);
      for (const ep of slice) {
        // 已看过：比当前进度小的集
        const seen = rec && ep.index < rec.epIndex;
        const isCur = rec && rec.epIndex === ep.index;
        epsGrid.appendChild(
          h('div', {
            class: 'ep' + (isCur ? ' active' : ''),
            title: ep.name,
            onclick: () => openPlayer(source, d, ep.index),
          }, [seen ? h('span', { class: 'seen' }) : null, h('span', { text: ep.name })])
        );
      }
      const total = d.episodes.length;
      countEl.textContent = d.truncated ? `共 ${d.episodeCount} 集（显示前 ${total} 集）` : `共 ${total} 集`;
      pager.innerHTML = '';
      if (total > PAGE) {
        const pages = Math.ceil(total / PAGE);
        const sel = h('select', {
          onchange: (e) => {
            pageStart = Number(e.target.value) * PAGE;
            renderEps();
          },
        });
        for (let i = 0; i < pages; i++) {
          const opt = h('option', { value: String(i), text: `${i * PAGE + 1}-${Math.min(total, (i + 1) * PAGE)}` });
          if (i === Math.floor(pageStart / PAGE)) opt.selected = true;
          sel.appendChild(opt);
        }
        pager.append(
          h('button', {
            text: '‹',
            disabled: pageStart === 0,
            onclick: () => {
              pageStart = Math.max(0, pageStart - PAGE);
              renderEps();
            },
          }),
          sel,
          h('button', {
            text: '›',
            disabled: pageStart + PAGE >= total,
            onclick: () => {
              pageStart += PAGE;
              renderEps();
            },
          })
        );
      }
    }
    renderEps();
    epsWrap.append(epsHead, epsGrid);
    info.append(epsWrap);

    app.appendChild(h('div', { class: 'crumbs', onclick: () => history.back() }, [h('span', { text: '‹ 返回' })]));
    app.appendChild(h('div', { class: 'detail' + (d.pic ? '' : ' no-cover') }, d.pic ? [cover, info] : [info]));

    // 后台找其它片源，找到就显示成一行可选标签
    srcbar.appendChild(h('span', { class: 'srcbar-hint', text: '正在找其它片源…' }));
    getMatch(d.name, { exclude: source })
      .then((m) => {
        if (!m.candidates || !m.candidates.length) return;
        srcbar.innerHTML = '';
        srcbar.appendChild(h('span', { style: 'font-size:12px;color:var(--fg-dim);align-self:center', text: '其它片源：' }));
        for (const c of m.candidates.slice(0, 6)) {
          srcbar.appendChild(
            h('span', {
              class: 'srchip',
              title: `切换到「${label(c.source)}」`,
              onclick: () => {
                rememberSource(d.name, c.source, c.item.id);
                go(`#/detail/${enc(c.source)}/${enc(c.item.id)}?n=${enc(c.item.name)}`);
              },
            }, [
              h('span', { class: 'dot ' + dotState(c.source) }),
              h('span', { text: label(c.source) }),
              h('span', { class: 'n', text: `${c.episodeCount} 集` }),
            ])
          );
        }
      })
      .catch(() => {});

    // 相关推荐
    api('/api/related', { source, id: d.id }, { timeout: 60000 })
      .then((rel) => {
        if (!rel.items || !rel.items.length) return;
        const row = h('section', { class: 'row related' }, [
          h('div', { class: 'row-head' }, [h('h2', { class: 'row-title', text: '相关推荐' })]),
        ]);
        const sc = h('div', { class: 'scroller' });
        for (const it of rel.items) sc.appendChild(card(it, { source }));
        row.appendChild(sc);
        app.appendChild(row);
      })
      .catch(() => {});
  }

  // ── 追番 / 记录 ─────────────────────────────────────
  function favorites() {
    return state.favs || [];
  }
  function isFavorite(name) {
    return favorites().some((f) => nameKey(f.name) === nameKey(name));
  }
  function toggleFavorite(source, d) {
    const list = favorites().slice();
    const i = list.findIndex((f) => nameKey(f.name) === nameKey(d.name));
    if (i >= 0) {
      list.splice(i, 1);
      toast('已取消追番');
    } else {
      list.unshift({ source, id: d.id, name: d.name, pic: d.pic, at: Date.now() });
      toast('已加入追番');
    }
    state.favs = list.slice(0, 300);
    LS.set('favorites', state.favs);
  }

  function findHistory(source, id, name) {
    if (name) {
      const byName = state.history.find((x) => nameKey(x.name) === nameKey(name));
      if (byName) return byName;
    }
    return state.history.find((x) => x.source === source && x.id === id) || null;
  }

  function saveHistory(rec) {
    const i = state.history.findIndex((x) => nameKey(x.name) === nameKey(rec.name));
    if (i >= 0) state.history.splice(i, 1);
    state.history.unshift(rec);
    state.history = state.history.slice(0, 120);
    LS.set('history', state.history);
  }

  function viewHistory(r) {
    app.innerHTML = '';
    const tab = r.query.tab === 'fav' ? 'fav' : 'hist';
    const seg = h('div', { class: 'seg' }, [
      h('button', { class: tab === 'hist' ? 'on' : '', text: `观看记录 ${state.history.length ? '· ' + state.history.length : ''}`, onclick: () => go('#/history') }),
      h('button', { class: tab === 'fav' ? 'on' : '', text: `追番 ${state.favs.length ? '· ' + state.favs.length : ''}`, onclick: () => go('#/history?tab=fav') }),
    ]);
    app.appendChild(h('h1', { class: 'section-title', text: tab === 'fav' ? '我的追番' : '观看记录' }));
    app.appendChild(seg);

    if (tab === 'fav') {
      if (!state.favs.length) {
        app.appendChild(emptyBox('还没有追番', '在番剧详情页点「追番」就会出现在这里'));
        return;
      }
      const grid = h('div', { class: 'grid' });
      for (const f of state.favs) {
        const el = card({ id: f.id, name: f.name, pic: f.pic, picRaw: '' }, { source: f.source });
        const del = h('div', {
          class: 'icon',
          title: '取消追番',
          text: '✕',
          style: 'position:absolute;right:6px;top:6px;width:26px;height:26px;border-radius:50%;background:rgba(0,0,0,.6);display:grid;place-items:center;font-size:12px;cursor:pointer;z-index:2',
          onclick: (e) => {
            e.stopPropagation();
            state.favs = state.favs.filter((x) => x !== f);
            LS.set('favorites', state.favs);
            el.remove();
          },
        });
        el.appendChild(del);
        grid.appendChild(el);
      }
      app.appendChild(grid);
      return;
    }

    if (!state.history.length) {
      app.appendChild(emptyBox('还没有观看记录', '随便点开一集，进度会自动记下来'));
      return;
    }
    const list = h('div', {});
    for (const rec of state.history) list.appendChild(historyCard(rec, 'list'));
    app.appendChild(list);
    app.appendChild(
      h('div', { style: 'text-align:center;margin-top:22px' }, [
        h('button', {
          class: 'btn ghost sm',
          onclick: () => {
            if (!confirm('清空全部观看记录？')) return;
            state.history = [];
            LS.set('history', state.history);
            route();
          },
        }, '清空记录'),
      ])
    );
  }

  // ── 播放器：状态与外壳 ───────────────────────────────
  const player = {
    open: false,
    source: '',
    detail: null,
    epIndex: 0,
    hls: null,
    saveTimer: null,
    hideTimer: null,
    stallTimer: null,
    playSeq: 0,
    qualities: [],
    danmuTimer: null,
    tried: null,
    reasons: null,
  };

  const video = $('video');
  const stage = $('stage');
  const overlay = $('poverlay');
  const pmsg = $('pmsg');
  const pside = $('pside');

  function openPlayerShell() {
    $('playerpage').hidden = false;
    document.body.style.overflow = 'hidden';
    player.open = true;
  }

  function setStageTitle(t) {
    $('stitle').textContent = t;
    $('ptitle').textContent = t;
  }

  function showOverlay(msg, opts = {}) {
    overlay.hidden = false;
    $('pspin').hidden = opts.spinner === false;
    pmsg.innerHTML = '';
    if (msg) pmsg.appendChild(h('div', { text: msg }));
    if (opts.sub) pmsg.appendChild(h('div', { class: 'sub', text: opts.sub }));
    if (opts.actions && opts.actions.length) {
      const box = h('div', { class: 'actions' });
      for (const a of opts.actions) {
        box.appendChild(h('button', { class: 'btn' + (a.ghost ? ' ghost' : ''), onclick: a.onClick }, a.label));
      }
      pmsg.appendChild(box);
    }
  }
  function hideOverlay() {
    overlay.hidden = true;
    pmsg.innerHTML = '';
  }

  function openPlayer(source, detail, epIndex) {
    openPlayerShell();
    player.source = source;
    player.detail = detail;
    player.epIndex = Math.max(0, Math.min(Number(epIndex) || 0, detail.episodes.length - 1));
    setStageTitle(detail.name + ' · ' + (detail.episodes[player.epIndex] || {}).name);
    sourceTabLoaded = false;
    renderEpisodes();
    switchTab('eps');
    if (MOBILE()) pside.classList.remove('open');
    playEpisode({});
  }

  function closePlayer(back = true) {
    if (!player.open && $('playerpage').hidden) return;
    player.open = false;
    player.playSeq += 1;
    $('playerpage').hidden = true;
    document.body.style.overflow = '';
    pside.classList.remove('open');
    stopDanmaku();
    clearInterval(player.saveTimer);
    destroyHls();
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {}
    if (back && history.length > 1 && !location.hash.startsWith('#/detail')) history.back();
  }

  function destroyHls() {
    if (player.hls) {
      try {
        player.hls.destroy();
      } catch {}
      player.hls = null;
    }
    player.qualities = [];
  }

  function renderEpisodes() {
    const box = $('epslist');
    box.innerHTML = '';
    if (!player.detail) return;
    const eps = player.detail.episodes;
    const rec = findHistory(player.source, player.detail.id, player.detail.name);
    const PAGE = 120;
    let start = Math.floor(Math.max(0, player.epIndex) / PAGE) * PAGE;

    const pager = h('div', { class: 'eps-pager' });
    const grid = h('div', { class: 'eps' });
    box.append(pager, grid);

    const paint = () => {
      grid.innerHTML = '';
      for (const ep of eps.slice(start, start + PAGE)) {
        grid.appendChild(
          h('div', {
            class: 'ep' + (ep.index === player.epIndex ? ' active' : ''),
            title: ep.name,
            onclick: () => {
              player.epIndex = ep.index;
              renderEpisodes();
              playEpisode({});
              if (MOBILE()) pside.classList.remove('open');
            },
          }, [rec && ep.index < rec.epIndex ? h('span', { class: 'seen' }) : null, h('span', { text: ep.name })])
        );
      }
      pager.innerHTML = '';
      if (eps.length > PAGE) {
        const pages = Math.ceil(eps.length / PAGE);
        const sel = h('select', {
          onchange: (e) => {
            start = Number(e.target.value) * PAGE;
            paint();
          },
        });
        for (let i = 0; i < pages; i++) {
          const opt = h('option', { value: String(i), text: `${i * PAGE + 1}-${Math.min(eps.length, (i + 1) * PAGE)}` });
          if (i === Math.floor(start / PAGE)) opt.selected = true;
          sel.appendChild(opt);
        }
        pager.append(
          h('span', { class: 'sp', text: `共 ${eps.length} 集` }),
          h('button', { text: '‹', disabled: start === 0, onclick: () => { start = Math.max(0, start - PAGE); paint(); } }),
          sel,
          h('button', { text: '›', disabled: start + PAGE >= eps.length, onclick: () => { start += PAGE; paint(); } })
        );
      }
    };
    paint();
  }

  function switchTab(name) {
    for (const t of document.querySelectorAll('.side-tabs .tab')) t.classList.toggle('active', t.dataset.tab === name);
    $('epslist').hidden = name !== 'eps';
    $('srclist').hidden = name !== 'src';
    if (name === 'src') renderSourceTab();
    if (!MOBILE()) pside.classList.add('open');
  }
  for (const t of document.querySelectorAll('.side-tabs .tab')) {
    t.addEventListener('click', () => switchTab(t.dataset.tab));
  }

  // 移动端：面板抽屉
  function togglePanel(name) {
    const open = pside.classList.contains('open') && (name ? document.querySelector(`.side-tabs .tab[data-tab="${name}"]`).classList.contains('active') : true);
    if (open) {
      pside.classList.remove('open');
      $('sidescrim').hidden = true;
      return;
    }
    switchTab(name || 'eps');
    pside.classList.add('open');
    $('sidescrim').hidden = false;
  }
  $('btnpanelep').addEventListener('click', () => togglePanel('eps'));
  $('btnpanelsrc').addEventListener('click', () => togglePanel('src'));
  $('sidescrim').addEventListener('click', () => {
    pside.classList.remove('open');
    $('sidescrim').hidden = true;
  });
  $('btnback').addEventListener('click', () => closePlayer());

  let sourceTabLoaded = false;
  async function renderSourceTab() {
    const box = $('srclist');
    if (sourceTabLoaded) return;
    sourceTabLoaded = true;
    box.innerHTML = '';
    box.appendChild(h('div', { style: 'color:var(--fg-dim);font-size:12px;margin-bottom:10px', text: '同一部番在其它源：' }));
    box.appendChild(loadingBox());
    const d = player.detail;
    if (!d) return;
    const ep = d.episodes[player.epIndex];
    try {
      const m = await getMatch(d.name, { exclude: player.source, ep: ep && ep.name, epIndex: player.epIndex });
      box.innerHTML = '';
      if (!m.candidates.length) {
        box.appendChild(h('div', { class: 'empty', text: '没有找到其它源的同名番剧' }));
        return;
      }
      for (const c of m.candidates) {
        box.appendChild(
          h('div', {
            class: 'src-card' + (c.source === player.source ? ' active' : ''),
            onclick: () => switchPlaybackSource(c),
          }, [
            h('span', { class: 'dot ' + dotState(c.source) }),
            h('span', { text: label(c.source) }),
            (c.score || 1) < 0.85 ? h('span', { class: 's-note', text: '名字不完全一样' }) : null,
            h('span', { class: 's-count', text: `${c.episodeCount} 集` }),
          ])
        );
      }
    } catch (e) {
      box.innerHTML = '';
      box.appendChild(h('div', { class: 'empty', text: '找其它源失败：' + e.message }));
    }
  }

  /** 用户在面板里主动切源 */
  async function switchPlaybackSource(c) {
    const keepAt = video.currentTime || 0;
    const title = (player.detail && player.detail.name) || c.item.name;
    rememberSource(title, c.source, c.item.id);
    player.source = c.source;
    player.detail = { ...player.detail, id: c.item.id, name: c.item.name, pic: c.item.pic };
    player.epIndex = c.ep && c.ep.index != null ? c.ep.index : player.epIndex;
    setStageTitle(c.item.name + ' · ' + ((c.ep && c.ep.name) || ''));
    sourceTabLoaded = false;
    await playEpisode({ resumeAt: keepAt, exclude: null });
  }

  // ── 播放：一条链走到底（当前源 → 其它源） ──────────────
  function savedPosition(source, id, epIndex, name) {
    const rec = findHistory(source, id, name);
    if (rec && rec.epIndex === epIndex) return rec.position || 0;
    return 0;
  }

  async function playEpisode({ resumeAt, exclude = null } = {}) {
    const d = player.detail;
    if (!d) return;
    const ep = d.episodes[player.epIndex];
    if (!ep) {
      showOverlay('这部剧没有可播放的剧集', { spinner: false, actions: [{ label: '关闭', onClick: () => closePlayer() }] });
      return;
    }
    player.playSeq += 1;
    const seq = player.playSeq;
    player.tried = new Set();
    player.reasons = [];
    const startAt = resumeAt != null ? resumeAt : savedPosition(player.source, d.id, player.epIndex, d.name);

    setStageTitle(d.name + ' · ' + ep.name);
    showOverlay(`正在解析「${ep.name}」…`, { spinner: true });
    stopDanmaku();
    destroyHls();
    clearInterval(player.stallTimer);
    saveHistory({
      source: player.source,
      id: d.id,
      name: d.name,
      pic: d.pic,
      epIndex: player.epIndex,
      epName: ep.name,
      position: startAt,
      duration: video.duration || 0,
      at: Date.now(),
    });

    await chainPlay(startAt, seq);
  }

  /** 依次尝试：当前源 → 其它源。tried 记录本集已经试过的源，避免重复 */
  async function chainPlay(startAt, seq) {
    const d = player.detail;
    const ep = d.episodes[player.epIndex];
    const reasons = player.reasons || (player.reasons = []);
    player.reasons = reasons;

    if (!player.tried.has(player.source)) {
      const res = await attemptPlay(player.source, d.id, player.epIndex, startAt, seq);
      if (seq !== player.playSeq) return;
      if (res.ok) {
        afterPlay(startAt, seq);
        return;
      }
      reasons.push(`${label(player.source)}：${res.why}`);
      player.tried.add(player.source);
    }

    showOverlay('当前源播不了，正在自动换源…', { spinner: true, sub: reasons.slice(-1)[0] || '' });

    let candidates = [];
    try {
      const m = await getMatch(d.name, { exclude: player.source, ep: ep.name, epIndex: player.epIndex });
      candidates = m.candidates || [];
    } catch (e) {
      reasons.push('找其它源失败：' + e.message);
    }
    if (seq !== player.playSeq) return;

    const pool = candidates.filter((c) => c.ep && !player.tried.has(c.source) && (c.score || 0) >= 0.75);
    if (!pool.length) {
      const near = candidates.filter((c) => c.ep && !player.tried.has(c.source));
      showOverlay(near.length ? '没找到完全同名、又能播放的源' : '这一集暂时播不了', {
        spinner: false,
        sub: near.length
          ? '有相似但不完全一样的片源（' + near.map((c) => label(c.source)).slice(0, 3).join('、') + '），要不要手动看看？'
          : reasons.slice(0, 3).join('\n'),
        actions: [
          { label: '看看相近的结果', onClick: () => togglePanel('src') },
          { label: '重试', ghost: true, onClick: () => playEpisode({ resumeAt: startAt }) },
          { label: '关闭', ghost: true, onClick: () => closePlayer() },
        ],
      });
      return;
    }
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i];
      showOverlay(`正在换到「${label(c.source)}」（${i + 1}/${pool.length}）…`, {
        spinner: true,
        sub: reasons.slice(-1)[0] || '',
      });
      const r2 = await attemptPlay(c.source, c.item.id, c.ep.index, startAt, seq);
      if (seq !== player.playSeq) return;
      if (r2.ok) {
        adoptSource(c, startAt);
        afterPlay(startAt, seq);
        toast(`已自动切换到「${label(c.source)}」继续播放`, 3000);
        return;
      }
      reasons.push(`${label(c.source)}：${r2.why}`);
      player.tried.add(c.source);
    }

    showOverlay('这一集暂时播不了', {
      spinner: false,
      sub: reasons.slice(0, 3).join('\n'),
      actions: [
        { label: '重试', onClick: () => playEpisode({ resumeAt: startAt }) },
        { label: '换个源', ghost: true, onClick: () => togglePanel('src') },
        { label: '关闭', ghost: true, onClick: () => closePlayer() },
      ],
    });
  }

  /** 播放中途卡死（源站没速度）：静默跳到下一个源，从当前进度接着放 */
  function startStallWatch(seq) {
    clearInterval(player.stallTimer);
    let lastPos = video.currentTime;
    let lastAt = Date.now();
    player.stallTimer = setInterval(() => {
      if (!player.open || seq !== player.playSeq) {
        clearInterval(player.stallTimer);
        return;
      }
      if (video.paused || !isFinite(video.duration)) {
        lastPos = video.currentTime;
        lastAt = Date.now();
        return;
      }
      if (Math.abs(video.currentTime - lastPos) > 0.25) {
        lastPos = video.currentTime;
        lastAt = Date.now();
        return;
      }
      if (Date.now() - lastAt < 15000) return;
      clearInterval(player.stallTimer);
      const at = video.currentTime || lastPos || 0;
      player.reasons = [`${label(player.source)}：播放卡住了（15 秒没画面）`];
      player.tried = new Set([player.source]);
      showOverlay('这个源卡住了，正在换源…', { spinner: true });
      chainPlay(at, player.playSeq);
    }, 2000);
  }

  /** 尝试用某个源播放某一集；成功返回 {ok:true} */
  async function attemptPlay(source, id, index, resumeAt, seq) {
    let play;
    try {
      const data = await api('/api/play', { source, id, index, verify: 1 }, { timeout: 90000 });
      play = data.play || {};
    } catch (e) {
      return { ok: false, why: e.message };
    }
    if (seq !== player.playSeq) return { ok: false, why: '已取消' };
    if (!play.ok || !play.playUrl) {
      return { ok: false, why: play.error || (play.needLogin ? '需要登录/验证码' : '没有播放地址') };
    }
    const r = await startStream(play, resumeAt);
    return r.ok ? { ok: true } : { ok: false, why: r.why || '播放失败' };
  }

  /** 真正挂到 <video> 上，等到「有画面在走」才算成功 */
  function startStream(play, resumeAt) {
    return new Promise((resolve) => {
      let settled = false;
      let base = 0;
      const settle = (ok, why) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('timeupdate', onTime);
        video.removeEventListener('playing', onPlaying);
        video.removeEventListener('error', onError);
        resolve({ ok, why });
      };
      const timer = setTimeout(() => settle(false, '15 秒内没能起播'), 15000);
      const onMeta = () => {
        if (resumeAt > 3) {
          try {
            video.currentTime = resumeAt;
          } catch {}
        }
        base = video.currentTime || 0;
      };
      const onTime = () => {
        // 真正的判据：时间在往前走
        if (Math.abs(video.currentTime - base) > 0.2) settle(true);
      };
      const onPlaying = () => {
        if (video.readyState >= 2) settle(true);
      };
      const onError = () => settle(false, '视频加载失败');

      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('timeupdate', onTime);
      video.addEventListener('playing', onPlaying);
      video.addEventListener('error', onError);
      video.volume = state.settings.volume ?? 1;
      video.playbackRate = state.settings.speed || 1;
      updateSpeedBtn();
      $('btnquality').hidden = true;

      const isHls = play.type === 'm3u8' || play.type === 'mpd' || /\.m3u8|\.mpd/i.test(play.playUrl || '');
      const kick = () => {
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // 自动播放策略：先静音起播，用户点一下音量就有声
            video.muted = true;
            $('vol').value = '0';
            $('volicon').setAttribute('d', ICON_VOL_OFF);
            video.play().then(() => toast('已静音自动播放，点音量恢复声音', 2600)).catch(() => settle(false, '浏览器拦截了播放'));
          });
        }
      };

      if (isHls && window.Hls && Hls.isSupported()) {
        const hls = new Hls({ maxBufferLength: 60, maxMaxBufferLength: 180, enableWorker: true, lowLatencyMode: false });
        player.hls = hls;
        hls.loadSource(play.playUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          player.qualities = (hls.levels || []).map((l, i) => ({
            i,
            label: l.height ? l.height + 'P' : '线路' + (i + 1),
          }));
          renderQualityBtn();
          kick();
        });
        hls.on(Hls.Events.ERROR, (_e, info) => {
          if (!info || !info.fatal) return;
          if (info.type === Hls.ErrorTypes.MEDIA_ERROR) {
            try {
              hls.recoverMediaError();
              return;
            } catch {}
          }
          settle(false, '播放流中断（' + (info.details || info.type) + '）');
        });
      } else if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = play.playUrl;
        kick();
      } else if (!isHls) {
        video.src = play.playUrl;
        kick();
      } else {
        settle(false, '浏览器不支持 HLS');
      }
    });
  }

  /** 换源成功后补全这个源的剧集列表 */
  async function adoptSource(c, resumeAt) {
    const title = (player.detail && player.detail.name) || c.item.name;
    rememberSource(title, c.source, c.item.id);
    player.source = c.source;
    player.epIndex = c.ep.index;
    try {
      const { detail } = await api('/api/detail', { source: c.source, id: c.item.id }, { timeout: 90000 });
      if (!detail || !detail.episodes.length) return;
      player.detail = detail;
      setStageTitle(detail.name + ' · ' + ((detail.episodes[player.epIndex] || {}).name || ''));
      sourceTabLoaded = false;
      renderEpisodes();
    } catch {}
  }

  function afterPlay(resumeAt, seq) {
    hideOverlay();
    startAutoHide();
    startSaving();
    startStallWatch(seq);
    if (state.settings.danmaku) loadDanmaku();
    if (resumeAt > 5) toast(`已从 ${fmtTime(resumeAt)} 继续播放`, 2200);
  }

  function nextEpisode() {
    const d = player.detail;
    if (!d) return;
    if (player.epIndex + 1 < d.episodes.length) {
      player.epIndex += 1;
      renderEpisodes();
      playEpisode({});
    } else {
      toast('已经是最后一集了', 2200);
    }
  }
  function prevEpisode() {
    if (player.epIndex > 0) {
      player.epIndex -= 1;
      renderEpisodes();
      playEpisode({});
    } else {
      toast('已经是第一集了', 1800);
    }
  }

  // ── 播放器控件 ───────────────────────────────────────
  const playIcon = $('playicon');
  const ICON_PLAY = 'M8 5v14l11-7z';
  const ICON_PAUSE = 'M6 5h4v14H6zm8 0h4v14h-4z';
  const ICON_VOL_ON = 'M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 00-2.5-4v8a4.5 4.5 0 002.5-4z';
  const ICON_VOL_OFF = 'M4 9v6h4l5 4V5L8 9H4zm12.5 3l2.5 2.5-1 1L15.5 13 13 15.5l-1-1L14.5 12 12 9.5l1-1L15.5 11 18 8.5l1 1z';

  function syncPlayIcon() {
    playIcon.setAttribute('d', video.paused ? ICON_PLAY : ICON_PAUSE);
  }
  video.addEventListener('play', syncPlayIcon);
  video.addEventListener('pause', syncPlayIcon);

  $('btnplay').addEventListener('click', () => {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  });

  $('seek').addEventListener('input', (e) => {
    const d = video.duration;
    if (!isFinite(d) || d <= 0) return;
    video.currentTime = (Number(e.target.value) / 1000) * d;
    e.target.style.setProperty('--p', Number(e.target.value) / 10 + '%');
  });

  video.addEventListener('timeupdate', () => {
    const d = video.duration;
    if (isFinite(d) && d > 0) {
      const pct = (video.currentTime / d) * 100;
      $('seek').value = String(Math.round(pct * 10));
      $('seek').style.setProperty('--p', pct + '%');
      $('tcur').textContent = fmtTime(video.currentTime);
      $('tdur').textContent = fmtTime(d);
    }
  });
  video.addEventListener('durationchange', () => {
    if (isFinite(video.duration)) $('tdur').textContent = fmtTime(video.duration);
  });

  video.addEventListener('ended', () => {
    const d = player.detail;
    if (!d) return;
    if (player.epIndex + 1 < d.episodes.length) {
      player.epIndex += 1;
      renderEpisodes();
      playEpisode({});
      toast('自动播放下一集', 2000);
    } else {
      showOverlay('看完啦 🎉', { spinner: false, actions: [{ label: '关闭', onClick: () => closePlayer() }] });
    }
  });

  $('btnprev').addEventListener('click', prevEpisode);
  $('btnnext').addEventListener('click', nextEpisode);

  // 音量
  const volPop = $('volpop');
  $('btnvol').addEventListener('click', (e) => {
    e.stopPropagation();
    volPop.classList.toggle('open');
  });
  document.addEventListener('click', () => volPop.classList.remove('open'));
  volPop.addEventListener('click', (e) => e.stopPropagation());
  $('vol').addEventListener('input', (e) => {
    const v = Number(e.target.value) / 100;
    video.volume = v;
    video.muted = v === 0;
    state.settings.volume = v;
    LS.set('settings', state.settings);
    $('volicon').setAttribute('d', v === 0 ? ICON_VOL_OFF : ICON_VOL_ON);
  });

  // 倍速
  const speedMenu = $('speedmenu');
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  function updateSpeedBtn() {
    const s = state.settings.speed || 1;
    $('btnspeed').textContent = (s % 1 === 0 ? s + 'x' : s.toFixed(2).replace(/0$/, '') + 'x');
    speedMenu.innerHTML = '';
    for (const sp of SPEEDS) {
      speedMenu.appendChild(
        h('button', {
          class: Math.abs(s - sp) < 0.01 ? 'on' : '',
          text: sp + 'x',
          onclick: () => {
            state.settings.speed = sp;
            LS.set('settings', state.settings);
            video.playbackRate = sp;
            updateSpeedBtn();
            speedMenu.classList.remove('open');
          },
        })
      );
    }
  }
  $('btnspeed').addEventListener('click', (e) => {
    e.stopPropagation();
    speedMenu.classList.toggle('open');
  });
  document.addEventListener('click', () => speedMenu.classList.remove('open'));
  speedMenu.addEventListener('click', (e) => e.stopPropagation());

  // 清晰度
  function renderQualityBtn() {
    const btn = $('btnquality');
    if (!player.qualities.length) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    btn.textContent = '自动';
    btn.onclick = () => {
      const cur = player.hls ? player.hls.currentLevel : -1;
      const idx = player.qualities.findIndex((q) => q.i === cur);
      const next = idx + 1 >= player.qualities.length ? null : player.qualities[idx + 1];
      if (!next) {
        if (player.hls) player.hls.currentLevel = -1;
        btn.textContent = '自动';
      } else {
        if (player.hls) player.hls.currentLevel = next.i;
        btn.textContent = next.label;
      }
    };
  }

  // 全屏 / 画中画
  $('btnfs').addEventListener('click', () => {
    if (!document.fullscreenElement) stage.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  });
  $('btnpip').addEventListener('click', async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      toast('当前浏览器不支持画中画');
    }
  });

  // 控制条自动隐藏
  function armHide() {
    clearTimeout(player.hideTimer);
    if (video.paused) return;
    if (pside.classList.contains('open') && MOBILE()) return;
    player.hideTimer = setTimeout(() => stage.classList.add('idle'), 2800);
  }
  function startAutoHide() {
    stage.classList.remove('idle');
    stage.onmousemove = () => {
      stage.classList.remove('idle');
      armHide();
    };
    stage.ontouchstart = () => {
      stage.classList.remove('idle');
      armHide();
    };
    armHide();
  }

  // 单击画面：桌面切播放/暂停，手机切控制条；双击全屏
  video.addEventListener('click', () => {
    if (MOBILE()) {
      stage.classList.toggle('idle');
      armHide();
      return;
    }
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  });
  video.addEventListener('dblclick', () => $('btnfs').click());

  // 进度保存
  function startSaving() {
    clearInterval(player.saveTimer);
    player.saveTimer = setInterval(() => {
      if (!player.open || video.paused) return;
      if (!isFinite(video.duration) || video.duration <= 0) return;
      const d = player.detail;
      if (!d) return;
      const ep = d.episodes[player.epIndex];
      saveHistory({
        source: player.source,
        id: d.id,
        name: d.name,
        pic: d.pic,
        epIndex: player.epIndex,
        epName: ep ? ep.name : '',
        position: video.currentTime,
        duration: video.duration,
        at: Date.now(),
      });
    }, 5000);
  }

  // ── 弹幕 ─────────────────────────────────────────────
  const dmLayer = $('danmaku');
  let dmQueue = [];
  let dmTimer = null;

  function stopDanmaku() {
    dmQueue = [];
    dmLayer.innerHTML = '';
    clearInterval(dmTimer);
    dmTimer = null;
  }

  async function loadDanmaku() {
    if (!player.detail) return;
    stopDanmaku();
    const d = player.detail;
    const ep = d.episodes[player.epIndex];
    let list = [];
    try {
      const payload = JSON.stringify({ title: d.name, episode: player.epIndex, episodeLabel: ep ? ep.name : '' });
      const data = await api('/api/danmu', { source: player.source, payload }, { timeout: 40000 });
      list = data.list || [];
    } catch {
      return;
    }
    if (!list.length || !player.open) return;
    list.sort((a, b) => (a.time || 0) - (b.time || 0));
    dmQueue = list.map((x) => ({ ...x, fired: false }));
    const lanes = Math.max(4, Math.floor(dmLayer.clientHeight / 34));
    const laneFree = new Array(lanes).fill(0);
    dmTimer = setInterval(() => {
      if (!player.open || video.paused) return;
      const t = video.currentTime;
      for (const dm of dmQueue) {
        if (dm.fired || dm.time > t + 0.2) continue;
        dm.fired = true;
        if (t - dm.time > 8) continue;
        const lane = laneFree.findIndex((x) => x <= Date.now());
        const li = lane >= 0 ? lane : Math.floor(Math.random() * lanes);
        laneFree[li] = Date.now() + 900;
        fireDanmaku(dm, li);
      }
      dmQueue = dmQueue.filter((x) => !x.fired || x.time > t - 30);
    }, 250);
  }

  function fireDanmaku(dm, lane) {
    const el = h('div', { class: 'dm fly', text: dm.text });
    const color = Number(dm.color);
    if (isFinite(color) && color > 0) el.style.color = '#' + color.toString(16).padStart(6, '0');
    const width = dmLayer.clientWidth || 800;
    el.style.setProperty('--w', width + 'px');
    el.style.left = width + 'px';
    el.style.top = 8 + lane * 34 + 'px';
    const dur = Math.min(14, 6 + String(dm.text).length * 0.18);
    el.style.animationDuration = dur + 's';
    el.addEventListener('animationend', () => el.remove());
    dmLayer.appendChild(el);
  }

  $('btndanmu').addEventListener('click', () => {
    state.settings.danmaku = !state.settings.danmaku;
    LS.set('settings', state.settings);
    $('btndanmu').classList.toggle('off', !state.settings.danmaku);
    if (state.settings.danmaku && player.open) loadDanmaku();
    else stopDanmaku();
  });

  // ── 快捷键 ───────────────────────────────────────────
  document.addEventListener('keydown', (e) => {
    if (!player.open) return;
    if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
    switch (e.key) {
      case ' ':
        e.preventDefault();
        if (video.paused) video.play().catch(() => {});
        else video.pause();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 5);
        break;
      case 'ArrowRight':
        e.preventDefault();
        video.currentTime = Math.min(video.duration || 0, video.currentTime + 5);
        break;
      case 'ArrowUp':
        e.preventDefault();
        video.volume = Math.min(1, video.volume + 0.05);
        break;
      case 'ArrowDown':
        e.preventDefault();
        video.volume = Math.max(0, video.volume - 0.05);
        break;
      case 'f':
      case 'F':
        $('btnfs').click();
        break;
      case 'm':
      case 'M':
        video.muted = !video.muted;
        break;
      case 'n':
      case 'N':
        nextEpisode();
        break;
      case 'p':
      case 'P':
        prevEpisode();
        break;
      case 'Escape':
        if (document.fullscreenElement) document.exitFullscreen?.();
        else closePlayer();
        break;
    }
  });

  // ── 初始化 ───────────────────────────────────────────
  $('btndanmu').classList.toggle('off', !state.settings.danmaku);
  $('vol').value = String(Math.round((state.settings.volume ?? 1) * 100));
  updateSpeedBtn();
  if (MOBILE()) pside.classList.remove('open');

  bootstrap()
    .then(route)
    .catch((e) => {
      app.innerHTML = '';
      app.appendChild(
        emptyBox('后端没起来', e.message, [{ label: '重新加载', onClick: () => location.reload() }])
      );
    });
})();
