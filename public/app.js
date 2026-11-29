/* AuvFun 网页版 —— 前端（无框架，hash 路由 + hls.js） */
(() => {
  'use strict';

  // ── 状态 ─────────────────────────────────────────────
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
    source: LS.get('source', ''),
    sources: [],
    history: LS.get('history', []),
    settings: LS.get('settings', { volume: 1, speed: 1, danmaku: true }),
  };

  const $ = (id) => document.getElementById(id);
  const app = $('app');

  // ── 基础工具 ─────────────────────────────────────────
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

  async function api(path, params) {
    const u = new URL(path, location.origin);
    for (const [k, v] of Object.entries(params || {})) {
      if (v != null) u.searchParams.set(k, String(v));
    }
    const res = await fetch(u, { headers: { accept: 'application/json' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || 'HTTP ' + res.status);
    return data;
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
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

  function loadingBox() {
    return h('div', { class: 'loading' }, [h('div', { class: 'spinner' })]);
  }

  function emptyBox(title, sub) {
    return h('div', { class: 'empty' }, [h('b', { text: title }), h('div', { text: sub || '' })]);
  }

  function errBox(msg, retry) {
    const box = h('div', { class: 'empty' }, [
      h('b', { class: 'err', text: '出错了' }),
      h('div', { text: msg }),
    ]);
    if (retry) box.appendChild(h('div', { style: 'margin-top:16px' }, [h('button', { class: 'btn', onclick: retry }, '重试')]));
    return box;
  }

  // 懒加载图片
  const io = 'IntersectionObserver' in window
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
        { rootMargin: '300px' }
      )
    : null;

  function posterImg(src, name) {
    const wrap = h('div', { class: 'poster' }, [h('div', { class: 'ph', text: (name || '?').slice(0, 1) })]);
    if (src) {
      const img = h('img', { alt: name || '', loading: 'lazy' });
      img.addEventListener('load', () => {
        img.classList.add('loaded');
        const ph = wrap.querySelector('.ph');
        if (ph) ph.remove();
      });
      img.addEventListener('error', () => {
        img.remove();
      });
      img.dataset.src = src;
      wrap.appendChild(img);
      if (io) io.observe(img);
      else img.src = src;
    }
    return wrap;
  }

  function card(item, source) {
    const el = h('div', {
      class: 'card',
      onclick: () =>
        go(`#/detail/${enc(source || item.source)}/${enc(item.id)}?n=${enc(item.name)}&p=${enc(item.picRaw || '')}`),
    }, [
      posterImg(item.pic, item.name),
    ]);
    const poster = el.querySelector('.poster');
    poster.appendChild(
      h('div', { class: 'playhint' }, [
        h('span', {}, [
          h('div', {
            class: 'html',
            html: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="#fff" d="M8 5v14l11-7z"/></svg>',
          }),
        ]),
      ])
    );
    if (item.remarks) poster.appendChild(h('div', { class: 'rem', text: item.remarks }));
    el.appendChild(h('div', { class: 'name', text: item.name }));
    const sub = [item.year, item.type].filter(Boolean).join(' · ');
    if (sub) el.appendChild(h('div', { class: 'sub', text: sub }));
    return el;
  }

  const enc = (s) => encodeURIComponent(String(s == null ? '' : s));
  const dec = (s) => {
    try {
      return decodeURIComponent(String(s || ''));
    } catch {
      return String(s || '');
    }
  };

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  // ── 数据引导（源列表） ────────────────────────────────
  async function bootstrap(force) {
    if (state.boot && !force) return state.boot;
    const data = await api('/api/bootstrap', force ? { force: 1 } : {});
    state.boot = data;
    state.sources = data.sources || [];
    const usable = state.sources.filter((s) => s.enabled && s.kind !== 'comic' && !s.danmuOnly);
    if (!state.source || !usable.some((s) => s.key === state.source)) {
      state.source = usable.some((s) => s.key === data.defaultKey) ? data.defaultKey : usable[0]?.key || '';
      LS.set('source', state.source);
    }
    renderSourceMenu();
    updateSourceBtn();
    return data;
  }

  function currentSourceMeta() {
    return state.sources.find((s) => s.key === state.source) || null;
  }

  function renderSourceMenu() {
    const menu = $('sourcemenu');
    menu.innerHTML = '';
    for (const s of state.sources) {
      if (s.kind === 'comic') continue;
      const el = h(
        'div',
        {
          class: 'source-item' + (s.key === state.source ? ' active' : '') + (s.enabled ? '' : ' off'),
          onclick: () => {
            if (!s.enabled) return toast('该源当前被官方关闭');
            state.source = s.key;
            LS.set('source', s.key);
            updateSourceBtn();
            renderSourceMenu();
            menu.classList.remove('open');
            const r = parseHash();
            if (r.name === 'detail' || r.name === 'cat') go('#/home');
            else route();
          },
        },
        [h('span', { text: s.title }), s.danmuOnly ? h('span', { class: 'badge', text: '仅弹幕' }) : null, h('span', { class: 'k', text: s.key })]
      );
      menu.appendChild(el);
    }
  }

  function updateSourceBtn() {
    const meta = currentSourceMeta();
    $('sourcename').textContent = meta ? meta.title : '选择数据源';
  }

  $('sourcebtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('sourcemenu').classList.toggle('open');
  });
  document.addEventListener('click', () => $('sourcemenu').classList.remove('open'));

  $('searchform').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('q').value.trim();
    if (q) go('#/search/' + enc(q));
  });

  // ── 路由 ─────────────────────────────────────────────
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
    for (const a of document.querySelectorAll('.nav a')) {
      a.classList.toggle('active', a.dataset.nav === r.name || (r.name === 'detail' && a.dataset.nav === 'home'));
    }
    closePlayer(false);
    app.innerHTML = '';
    app.appendChild(loadingBox());
    try {
      await bootstrap();
      if (seq !== routeSeq) return;
      if (r.name === 'home') await viewHome(seq);
      else if (r.name === 'cat') await viewCat(r, seq);
      else if (r.name === 'search') await viewSearch(r, seq);
      else if (r.name === 'detail') await viewDetail(r, seq);
      else if (r.name === 'history') viewHistory();
      else go('#/home');
    } catch (e) {
      if (seq !== routeSeq) return;
      app.innerHTML = '';
      app.appendChild(errBox(e.message, () => route()));
    }
    window.scrollTo({ top: 0 });
  }

  window.addEventListener('hashchange', route);

  // ── 首页 ─────────────────────────────────────────────
  async function viewHome(seq) {
    let source = state.source;
    let data;
    try {
      data = await api('/api/home', { source });
    } catch (e) {
      // 当前源不可达（跨境源站连接超时等）：自动退到另一个可用源，别让首页空着
      const alt = state.sources.find(
        (s) => s.enabled && s.kind !== 'comic' && !s.danmuOnly && s.key !== source
      );
      if (!alt) throw e;
      toast(`${(currentSourceMeta() || {}).title || source} 不可达，已切到「${alt.title}」`);
      state.source = alt.key;
      source = alt.key;
      LS.set('source', alt.key);
      updateSourceBtn();
      renderSourceMenu();
      data = await api('/api/home', { source });
    }
    const sections = data.sections;
    if (seq !== routeSeq) return;
    app.innerHTML = '';
    if (!sections || !sections.length) {
      app.appendChild(emptyBox('这个源没有返回首页内容', '换一个数据源，或用顶部搜索'));
      return;
    }
    const heroSection = sections.find((s) => s.key === '__hero__') || sections[0];
    const rest = sections.filter((s) => s !== heroSection);

    // 轮播
    const hero = h('section', { class: 'hero' });
    const bg = h('div', { class: 'hero-bg' });
    const body = h('div', { class: 'hero-body' });
    const dots = h('div', { class: 'hero-dots' });
    hero.append(bg, body, dots);
    app.appendChild(hero);

    let idx = 0;
    const withPic = heroSection.items.filter((i) => i.pic);
    const heroItems = (withPic.length ? withPic : heroSection.items).slice(0, 6);
    const paint = (i) => {
      idx = i;
      const it = heroItems[i];
      if (!it) return;
      bg.style.backgroundImage = it.pic ? `url("${it.pic}")` : '';
      body.innerHTML = '';
      body.append(
        h('h1', { class: 'hero-title', text: it.name }),
        h('div', { class: 'hero-meta' }, [
          it.remarks ? h('span', { text: it.remarks }) : null,
          it.year ? h('span', { text: it.year }) : null,
          it.type ? h('span', { text: it.type }) : null,
          h('span', { text: heroSection.title }),
        ]),
        it.desc ? h('p', { class: 'hero-desc', text: it.desc }) : null,
        h('div', { class: 'actions' }, [
          h(
            'button',
            { class: 'btn', onclick: () => go(`#/detail/${enc(source)}/${enc(it.id)}`) },
            '查看详情'
          ),
          h(
            'button',
            { class: 'btn ghost', onclick: () => playFromCard(source, it) },
            '立即播放'
          ),
        ])
      );
      dots.innerHTML = '';
      heroItems.forEach((_, j) =>
        dots.appendChild(h('i', { class: j === idx ? 'on' : '', onclick: () => paint(j) }))
      );
    };
    paint(0);
    if (heroItems.length > 1) {
      setInterval(() => {
        if (!document.body.contains(hero) || document.hidden) return;
        paint((idx + 1) % heroItems.length);
      }, 6500);
    }

    for (const s of rest) {
      const row = h('section', { class: 'row' }, [
        h('div', { class: 'row-head' }, [
          h('h2', { class: 'row-title', text: s.title }),
          h('span', {
            class: 'row-more',
            text: '更多 ›',
            onclick: () => {
              if (s.key && !s.key.startsWith('__')) go(`#/cat/${enc(s.key)}`);
              else go('#/cat');
            },
          }),
        ]),
      ]);
      const scroller = h('div', { class: 'scroller' });
      for (const it of s.items) scroller.appendChild(card(it, source));
      row.appendChild(scroller);
      app.appendChild(row);
    }
  }

  // ── 分类 ─────────────────────────────────────────────
  async function viewCat(r, seq) {
    const source = state.source;
    const [{ categories }, home] = await Promise.all([
      api('/api/categories', { source }),
      api('/api/home', { source }).catch(() => ({ sections: [] })),
    ]);
    if (seq !== routeSeq) return;
    app.innerHTML = '';
    app.appendChild(h('h1', { class: 'section-title', text: '分类' }));

    if (!categories.length) {
      app.appendChild(emptyBox('这个源没有分类接口', '用搜索找番剧吧'));
      return;
    }

    const tabs = h('div', { class: 'cat-tabs' });
    const filterBox = h('div', { class: 'filters' });
    const grid = h('div', { class: 'grid' });
    const moreWrap = h('div', { style: 'text-align:center;margin-top:26px' });
    const container = h('div', {}, [tabs, filterBox]);
    app.append(container, grid, moreWrap);

    let activeCat = categories.find((c) => c.key === (r.cat || '')) || categories[0];
    const filters = {};

    for (const c of categories) {
      tabs.appendChild(
        h('button', {
          class: 'chip' + (c === activeCat ? ' active' : ''),
          text: c.title || c.name || c.key || '推荐',
          onclick: () => {
            activeCat = c;
            syncTabs();
            page = 1;
            x = 0;
            renderFilters();
            load(true);
          },
        })
      );
    }
    function syncTabs() {
      [...tabs.children].forEach((b, i) =>
        b.classList.toggle('active', categories[i] === activeCat)
      );
    }

    let page = 1;
    let x = 0;
    let loadingMore = false;
    let exhausted = false;

    function renderFilters() {
      filterBox.innerHTML = '';
      const fl = activeCat.filters || [];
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
                x = 0;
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
      if (loadingMore) return;
      loadingMore = true;
      if (reset) {
        grid.innerHTML = '';
        exhausted = false;
        page = 1;
        for (let i = 0; i < 6; i++) {
          grid.appendChild(h('div', { class: 'skeleton', style: 'aspect-ratio:2/3' }));
        }
      }
      moreWrap.innerHTML = '';
      try {
        let items = [];
        if (!activeCat.key) {
          const flat = [];
          const seen = new Set();
          for (const s of home.sections || []) {
            for (const it of s.items) {
              if (seen.has(it.id)) continue;
              seen.add(it.id);
              flat.push(it);
            }
          }
          items = flat.slice(x, x + 30);
          x += 30;
          if (flat.length <= x) exhausted = true;
        } else {
          const data = await api('/api/search-filtered', {
            source,
            cat: activeCat.key,
            filters: JSON.stringify(filters),
            page,
          });
          items = data.items || [];
          page += 1;
          if (items.length === 0) exhausted = true;
        }
        if (seq !== routeSeq) return;
        if (reset) grid.innerHTML = '';
        if (reset && !items.length) {
          grid.appendChild(emptyBox('这里还没有内容', '换个分类或筛选条件'));
        }
        for (const it of items) grid.appendChild(card(it, source));
      } catch (e) {
        if (reset) grid.innerHTML = '';
        grid.appendChild(errBox(e.message));
      } finally {
        loadingMore = false;
        if (!exhausted && grid.querySelector('.card')) {
          moreWrap.appendChild(
            h('button', { class: 'btn ghost', onclick: () => load(false) }, '加载更多')
          );
        }
      }
    }

    renderFilters();
    load(true);
  }

  // ── 搜索 ─────────────────────────────────────────────
  async function viewSearch(r, seq) {
    const q = r.q;
    $('q').value = q;
    app.innerHTML = '';
    app.appendChild(h('h1', { class: 'section-title', text: `搜索：${q}` }));
    const wrap = h('div', {});
    app.appendChild(wrap);
    wrap.appendChild(loadingBox());

    // 先把当前源结果放到最前，再过一遍其它源
    const data = await api('/api/multi-search', { q, sources: state.source });
    if (seq !== routeSeq) return;
    wrap.innerHTML = '';
    // 保证当前源排最前
    const order = [state.source, ...data.results.map((r2) => r2.source).filter((s) => s !== state.source)];
    const results = data.results.sort((a, b) => order.indexOf(a.source) - order.indexOf(b.source));
    let total = 0;
    for (const grp of results) {
      if (!grp.items || !grp.items.length) continue;
      total += grp.items.length;
      const meta = state.sources.find((s) => s.key === grp.source);
      const g = h('section', { class: 'src-group' }, [
        h('h3', {}, [
          h('span', { text: (meta && meta.title) || grp.source }),
          h('span', { class: 'cnt', text: grp.items.length + ' 个结果' }),
        ]),
      ]);
      const grid = h('div', { class: 'grid' });
      for (const it of grp.items) grid.appendChild(card(it, grp.source));
      g.appendChild(grid);
      wrap.appendChild(g);
    }
    if (!total) wrap.appendChild(emptyBox('没有搜到', '换个关键词，或者换一个数据源'));
  }

  // ── 详情 ─────────────────────────────────────────────
  async function viewDetail(r, seq) {
    const source = r.source || state.source;
    const { detail } = await api('/api/detail', { source, id: r.id });
    if (seq !== routeSeq) return;
    app.innerHTML = '';
    const d = detail;
    // 浏览型源（豆瓣）detail 是空的：用列表带过来的名字/封面兜底
    if (!d.name && r.query.n) d.name = dec(r.query.n);
    if (!d.pic && r.query.p) d.pic = dec(r.query.p);
    if (!d.name) d.name = '未知番剧';

    const cover = h('div', { class: 'cover' });
    if (d.pic) cover.appendChild(h('img', { src: d.pic.startsWith('/api/') ? d.pic : `/api/img?u=${encodeURIComponent(d.pic)}`, alt: d.name }));
    const info = h('div', {});
    info.append(
      h('h1', { text: d.name }),
      h('div', { class: 'meta-line' }, [
        d.score ? h('span', { class: 'tag hot', text: '★ ' + d.score }) : null,
        d.year && d.year !== '1970' ? h('span', { class: 'tag', text: d.year }) : null,
        d.type ? h('span', { class: 'tag', text: d.type }) : null,
        d.remarks ? h('span', { class: 'tag', text: d.remarks }) : null,
        h('span', { class: 'tag', text: (state.sources.find((s) => s.key === source) || {}).title || source }),
      ])
    );
    if (d.desc) {
      const p = h('p', { class: 'desc', text: d.desc });
      info.append(p, h('span', { class: 'desc-toggle', text: '展开简介', onclick: (e) => {
        p.classList.toggle('open');
        e.currentTarget.textContent = p.classList.contains('open') ? '收起简介' : '展开简介';
      }}));
    }

    const epsWrap = h('div', { class: 'eps-wrap' });
    const epsHead = h('div', { class: 'eps-head' }, [
      h('h3', { text: '选集' }),
      h('span', { class: 'count', text: `${d.episodes.length} 集` }),
    ]);
    const eps = h('div', { class: 'eps' });

    const lastRec = findHistory(source, d.id);
    d.episodes.forEach((ep) => {
      const seen = lastRec && ep.index < lastRec.epIndex;
      eps.appendChild(
        h(
          'div',
          {
            class: 'ep' + (lastRec && ep.index === lastRec.epIndex ? ' active' : ''),
            title: ep.name,
            onclick: () => openPlayer(source, d, ep.index),
          },
          [seen ? h('span', { class: 'seen' }) : null, h('span', { text: ep.name })]
        )
      );
    });
    epsWrap.append(epsHead, eps);

    const startEp = lastRec ? Math.min(lastRec.epIndex, d.episodes.length - 1) : 0;
    const actions = h('div', { class: 'actions' }, [
      h(
        'button',
        {
          class: 'btn',
          onclick: () => openPlayer(source, d, startEp),
          disabled: d.episodes.length === 0,
        },
        lastRec ? `继续观看 · ${d.episodes[startEp]?.name || ''}` : '开始观看'
      ),
      h('button', {
        class: 'btn ghost',
        onclick: (e) => switchSource(d, e.currentTarget),
      }, '换源'),
      h('button', {
        class: 'btn ghost',
        onclick: (e) => {
          toggleFavorite(source, d);
          e.currentTarget.textContent = isFavorite(source, d.id) ? '已收藏 ✓' : '收藏';
        },
      }, isFavorite(source, d.id) ? '已收藏 ✓' : '收藏'),
    ]);
    if (!d.episodes.length) {
      epsWrap.innerHTML = '';
      const findBtn = h('button', { class: 'btn', onclick: () => switchSource(d, findBtn) }, '去其他源找播放地址');
      epsWrap.append(
        h('div', { class: 'empty' }, [
          h('b', { text: '这个源只提供浏览/索引' }),
          h('div', { text: '它本身没有播放地址，可以让它去别的源找同一部番剧' }),
          h('div', { style: 'margin-top:16px' }, [findBtn]),
        ])
      );
      actions.querySelector('.btn').disabled = true;
    }
    info.append(actions, epsWrap);
    app.appendChild(h('div', { class: 'detail' + (d.pic ? '' : ' no-cover') }, d.pic ? [cover, info] : [info]));

    // 相关推荐
    api('/api/related', { source, id: d.id })
      .then((rel) => {
        if (seq !== routeSeq || !rel.items || !rel.items.length) return;
        const row = h('section', { class: 'row related' }, [h('div', { class: 'row-head' }, [h('h2', { class: 'row-title', text: '相关推荐' })])]);
        const sc = h('div', { class: 'scroller' });
        for (const it of rel.items) sc.appendChild(card(it, source));
        row.appendChild(sc);
        app.appendChild(row);
      })
      .catch(() => {});
  }

  async function switchSource(detail, btn) {
    btn.disabled = true;
    btn.textContent = '换源中…';
    try {
      const data = await api('/api/multi-search', { q: detail.name });
      const groups = (data.results || []).filter(
        (g) => g.items && g.items.length && g.source !== detail.source
      );
      if (!groups.length) return toast('没有找到别的源');
      // 精确/包含匹配优先
      const norm = (s) => String(s || '').replace(/[\s·:：\-—()（）]/g, '').toLowerCase();
      const target = norm(detail.name);
      const picks = [];
      for (const g of groups) {
        const exact = g.items.find((it) => norm(it.name) === target);
        const near = g.items.find((it) => norm(it.name).includes(target) || target.includes(norm(it.name)));
        const it = exact || near;
        if (it) picks.push({ source: g.source, item: it });
      }
      if (!picks.length) return toast('其他源没有同名番剧');
      const meta = (k) => (state.sources.find((s) => s.key === k) || {}).title || k;
      const modal = h('div', { class: 'modal' }, [
        h('h4', { text: `「${detail.name}」可用的播放源` }),
      ]);
      const mask = h('div', {
        class: 'modal-mask',
        onclick: (e) => {
          if (e.target === mask) mask.remove();
        },
      }, [modal]);
      for (const p of picks) {
        modal.appendChild(
          h('div', {
            class: 'source-item',
            onclick: () => {
              mask.remove();
              go(`#/detail/${enc(p.source)}/${enc(p.item.id)}`);
            },
          }, [h('span', { text: meta(p.source) }), h('span', { class: 'k', text: p.item.name })])
        );
      }
      modal.appendChild(
        h('div', { class: 'source-item', onclick: () => mask.remove() }, [h('span', { text: '取消' })])
      );
      document.body.appendChild(mask);
    } catch (e) {
      toast('换源失败：' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '换源';
    }
  }

  // ── 收藏 / 记录 ───────────────────────────────────────
  function favorites() {
    return LS.get('favorites', []);
  }
  function isFavorite(source, id) {
    return favorites().some((f) => f.source === source && f.id === id);
  }
  function toggleFavorite(source, d) {
    const list = favorites();
    const i = list.findIndex((f) => f.source === source && f.id === d.id);
    if (i >= 0) {
      list.splice(i, 1);
      toast('已取消收藏');
    } else {
      list.unshift({ source, id: d.id, name: d.name, pic: d.pic, at: Date.now() });
      toast('已收藏');
    }
    LS.set('favorites', list.slice(0, 300));
  }

  function findHistory(source, id) {
    return state.history.find((x) => x.source === source && x.id === id) || null;
  }

  function saveHistory(rec) {
    const i = state.history.findIndex((x) => x.source === rec.source && x.id === rec.id);
    if (i >= 0) state.history.splice(i, 1);
    state.history.unshift(rec);
    state.history = state.history.slice(0, 200);
    LS.set('history', state.history);
  }

  function viewHistory() {
    app.innerHTML = '';
    app.appendChild(h('h1', { class: 'section-title', text: '追番记录' }));
    if (!state.history.length) {
      app.appendChild(emptyBox('还没有观看记录', '去看点什么吧'));
      return;
    }
    const list = h('div', {});
    for (const rec of state.history) {
      const pct = rec.duration ? Math.min(100, (rec.position / rec.duration) * 100) : 0;
      list.appendChild(
        h(
          'div',
          {
            class: 'hist-row',
            onclick: () => go(`#/detail/${enc(rec.source)}/${enc(rec.id)}`),
          },
          [
            rec.pic ? h('img', { src: rec.pic, alt: rec.name }) : h('img', {}),
            h('div', { class: 'hist-info' }, [
              h('b', { text: rec.name }),
              h('span', {
                text: `${rec.epName || '第' + (rec.epIndex + 1) + '集'} · ${fmtTime(rec.position)}${rec.duration ? ' / ' + fmtTime(rec.duration) : ''} · ${new Date(rec.at).toLocaleString()}`,
              }),
              h('div', { class: 'mini-progress' }, [h('i', { style: `width:${pct}%` })]),
            ]),
          ]
        )
      );
    }
    app.appendChild(list);
  }

  // ── 播放器 ───────────────────────────────────────────
  const player = {
    open: false,
    source: '',
    detail: null,
    epIndex: 0,
    hls: null,
    danmuTimer: null,
    hideTimer: null,
    saveTimer: null,
    qualities: [],
  };

  const video = $('video');
  const stage = $('stage');
  const overlay = $('poverlay');
  const pmsg = $('pmsg');

  function showOverlay(msg, actions) {
    overlay.hidden = false;
    pmsg.innerHTML = '';
    if (msg) pmsg.appendChild(h('div', { text: msg }));
    if (actions) {
      const box = h('div', { class: 'actions' });
      for (const a of actions) box.appendChild(h('button', { class: 'btn' + (a.ghost ? ' ghost' : ''), onclick: a.onClick }, a.label));
      pmsg.appendChild(box);
    }
  }
  function hideOverlay() {
    overlay.hidden = true;
    pmsg.innerHTML = '';
  }

  async function playFromCard(source, item) {
    try {
      const { detail } = await api('/api/detail', { source, id: item.id });
      if (!detail.episodes.length) {
        // 浏览型源没有播放地址，跳到详情页让用户换源
        go(`#/detail/${enc(source)}/${enc(item.id)}?n=${enc(item.name)}&p=${enc(item.picRaw || '')}`);
        return;
      }
      openPlayer(source, detail, 0);
    } catch (e) {
      toast('获取详情失败：' + e.message);
    }
  }

  async function openPlayer(source, detail, epIndex) {
    player.open = true;
    player.source = source;
    player.detail = detail;
    player.epIndex = Math.max(0, Math.min(epIndex, detail.episodes.length - 1));
    $('playerpage').hidden = false;
    document.body.style.overflow = 'hidden';
    $('ptitle').textContent = detail.name;
    renderEpisodes();
    renderSourceTab();
    switchTab('eps');
    await playCurrent();
  }

  function closePlayer(back = true) {
    if (!player.open && $('playerpage').hidden) return;
    player.open = false;
    $('playerpage').hidden = true;
    document.body.style.overflow = '';
    stopDanmaku();
    clearInterval(player.saveTimer);
    if (player.hls) {
      try {
        player.hls.destroy();
      } catch {}
      player.hls = null;
    }
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (back && location.hash.startsWith('#/play')) history.back();
  }

  $('btnclose').addEventListener('click', () => closePlayer());

  function renderEpisodes() {
    const box = $('epslist');
    box.innerHTML = '';
    const grid = h('div', { class: 'eps' });
    const rec = findHistory(player.source, player.detail.id);
    player.detail.episodes.forEach((ep) => {
      grid.appendChild(
        h(
          'div',
          {
            class: 'ep' + (ep.index === player.epIndex ? ' active' : ''),
            title: ep.name,
            onclick: () => {
              player.epIndex = ep.index;
              renderEpisodes();
              playCurrent();
            },
          },
          [rec && ep.index < rec.epIndex ? h('span', { class: 'seen' }) : null, h('span', { text: ep.name })]
        )
      );
    });
    box.appendChild(grid);
  }

  function switchTab(name) {
    for (const t of document.querySelectorAll('.side-tabs .tab')) t.classList.toggle('active', t.dataset.tab === name);
    $('epslist').hidden = name !== 'eps';
    $('srclist').hidden = name !== 'src';
    if (name === 'src') renderSourceTab();
    if (name === 'eps') renderEpisodes();
  }
  for (const t of document.querySelectorAll('.side-tabs .tab')) {
    t.addEventListener('click', () => switchTab(t.dataset.tab));
  }

  let sourceTabLoaded = false;
  async function renderSourceTab() {
    const box = $('srclist');
    if (sourceTabLoaded) return;
    sourceTabLoaded = true;
    box.innerHTML = '';
    box.appendChild(h('div', { style: 'color:var(--fg-dim);font-size:12px;margin-bottom:10px' }, '同一个番剧在别的源：'));
    box.appendChild(loadingBox());
    try {
      const data = await api('/api/multi-search', { q: player.detail.name });
      box.innerHTML = '';
      const norm = (s) => String(s || '').replace(/[\s·:：\-—()（）]/g, '').toLowerCase();
      const target = norm(player.detail.name);
      let n = 0;
      for (const g of data.results || []) {
        const it = (g.items || []).find((x) => norm(x.name) === target) || (g.items || []).find((x) => norm(x.name).includes(target) || target.includes(norm(x.name)));
        if (!it) continue;
        n++;
        const meta = state.sources.find((s) => s.key === g.source);
        box.appendChild(
          h('div', {
            class: 'src-card' + (g.source === player.source ? ' active' : ''),
            onclick: async () => {
              try {
                const { detail } = await api('/api/detail', { source: g.source, id: it.id });
                sourceTabLoaded = false;
                player.source = g.source;
                player.detail = detail;
                player.epIndex = Math.min(player.epIndex, Math.max(0, detail.episodes.length - 1));
                $('ptitle').textContent = detail.name;
                renderEpisodes();
                await playCurrent();
              } catch (e) {
                toast('切换失败：' + e.message);
              }
            },
          }, [h('span', { text: (meta && meta.title) || g.source }), h('span', { class: 's-count', text: (g.items.length || 0) + ' 个结果' })])
        );
      }
      if (!n) box.appendChild(h('div', { class: 'empty', text: '没有找到其他源的同名番剧' }));
    } catch (e) {
      box.innerHTML = '';
      box.appendChild(h('div', { class: 'empty', text: e.message }));
    }
  }

  function tryPlay() {
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // 浏览器自动播放策略会拦带声音的 autoplay：退一步静音起播
        video.muted = true;
        const vol = $('vol');
        if (vol) vol.value = '0';
        video
          .play()
          .then(() => toast('已静音自动播放，点音量图标恢复声音'))
          .catch(() => {});
      });
    }
  }

  // 单击画面播放/暂停，双击全屏
  video.addEventListener('click', () => {
    if (video.paused) tryPlay();
    else video.pause();
  });
  video.addEventListener('dblclick', () => $('btnfs').click());

  async function playCurrent() {
    const detail = player.detail;
    const ep = detail.episodes[player.epIndex];
    $('psub').textContent = `${ep ? ep.name : ''} · ${(state.sources.find((s) => s.key === player.source) || {}).title || player.source}`;
    if (!ep) {
      showOverlay('没有可播放的剧集');
      return;
    }
    showOverlay('解析播放地址…');
    stopDanmaku();
    if (player.hls) {
      try {
        player.hls.destroy();
      } catch {}
      player.hls = null;
    }
    video.pause();
    video.removeAttribute('src');
    video.load();

    let data;
    try {
      data = await api('/api/play', { source: player.source, flag: ep.flag });
    } catch (e) {
      showOverlay('播放接口失败：' + e.message, [
        { label: '换个源', ghost: true, onClick: () => switchTab('src') },
        { label: '关闭', ghost: true, onClick: () => closePlayer() },
      ]);
      return;
    }
    const p = data.play || {};
    if (!p.ok || !p.url) {
      const msg = p.error || '该集没有可用的播放地址';
      const actions = [{ label: '换个源试试', onClick: () => switchTab('src') }];
      if (p.needBind) actions.unshift({ label: '该源需要验证码/登录（原 App 内完成）', ghost: true, onClick: () => {} });
      showOverlay(msg, actions);
      return;
    }

    const rec = findHistory(player.source, detail.id);
    const startPos = rec && rec.epIndex === player.epIndex ? rec.position : 0;

    const setupPos = () => {
      if (startPos > 5) {
        try {
          video.currentTime = startPos;
        } catch {}
        toast(`已从 ${fmtTime(startPos)} 继续播放`);
      }
      tryPlay(startPos);
      hideOverlay();
      startAutoHide();
      startSaving();
      if (state.settings.danmaku) loadDanmaku(player.source, detail, player.epIndex);
    };

    video.volume = state.settings.volume ?? 1;
    video.playbackRate = state.settings.speed || 1;
    updateSpeedBtn();

    if (p.type === 'm3u8' || p.type === 'mpd' || /\.m3u8/i.test(p.url)) {
      if (window.Hls && Hls.isSupported()) {
        const hls = new Hls({
          maxBufferLength: 60,
          maxMaxBufferLength: 120,
          enableWorker: true,
          lowLatencyMode: false,
        });
        player.hls = hls;
        hls.loadSource(p.playUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          player.qualities = (hls.levels || []).map((l, i) => ({ i, label: (l.height ? l.height + 'P' : '线路' + (i + 1)) }));
          renderQualityBtn();
          setupPos();
        });
        hls.on(Hls.Events.ERROR, (_e, info) => {
          if (!info || !info.fatal) return;
          if (info.type === Hls.ErrorTypes.NETWORK_ERROR) {
            showOverlay('加载视频流失败（可能已失效）', [
              { label: '重试', onClick: () => playCurrent() },
              { label: '换个源', ghost: true, onClick: () => switchTab('src') },
            ]);
          } else if (info.type === Hls.ErrorTypes.MEDIA_ERROR) {
            try {
              hls.recoverMediaError();
            } catch {}
          } else {
            showOverlay('播放器错误：' + (info.details || ''));
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = p.playUrl;
        video.addEventListener('loadedmetadata', setupPos, { once: true });
      } else {
        showOverlay('浏览器不支持 HLS 播放');
      }
    } else {
      video.src = p.playUrl;
      video.addEventListener('loadedmetadata', setupPos, { once: true });
      video.addEventListener('error', () => {
        showOverlay('视频加载失败（源可能已失效）', [
          { label: '重试', onClick: () => playCurrent() },
          { label: '换个源', ghost: true, onClick: () => switchTab('src') },
        ]);
      }, { once: true });
    }
  }

  // ── 播放器控件 ───────────────────────────────────────
  const playIcon = $('playicon');
  const ICON_PLAY = 'M8 5v14l11-7z';
  const ICON_PAUSE = 'M6 5h4v14H6zm8 0h4v14h-4z';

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
    e.target.style.setProperty('--p', (Number(e.target.value) / 10) + '%');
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
      playCurrent();
      toast('自动播放下一集');
    } else {
      showOverlay('本剧集已看完', [{ label: '关闭', onClick: () => closePlayer() }]);
    }
  });

  $('btnprev').addEventListener('click', () => {
    if (player.epIndex > 0) {
      player.epIndex -= 1;
      renderEpisodes();
      playCurrent();
    }
  });
  $('btnnext').addEventListener('click', () => {
    if (player.detail && player.epIndex + 1 < player.detail.episodes.length) {
      player.epIndex += 1;
      renderEpisodes();
      playCurrent();
    }
  });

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
    $('volicon').setAttribute(
      'd',
      v === 0
        ? 'M4 9v6h4l5 4V5L8 9H4zm12.5 3l2.5 2.5-1 1L15.5 13 13 15.5l-1-1L14.5 12 12 9.5l1-1L15.5 11 18 8.5l1 1z'
        : 'M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 00-2.5-4v8a4.5 4.5 0 002.5-4z'
    );
  });

  // 倍速
  const speedMenu = $('speedmenu');
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  function updateSpeedBtn() {
    $('btnspeed').textContent = (state.settings.speed || 1).toFixed(2).replace(/0$/, '') + 'x';
    speedMenu.innerHTML = '';
    for (const s of SPEEDS) {
      speedMenu.appendChild(
        h('button', {
          class: Math.abs((state.settings.speed || 1) - s) < 0.01 ? 'on' : '',
          text: s + 'x',
          onclick: () => {
            state.settings.speed = s;
            LS.set('settings', state.settings);
            video.playbackRate = s;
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
      const idx = player.qualities.findIndex((q) => q.i === player.hls.currentLevel);
      const next = player.qualities[(idx + 1) % (player.qualities.length + 1)];
      if (!next) {
        player.hls.currentLevel = -1;
        btn.textContent = '自动';
      } else {
        player.hls.currentLevel = next.i;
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
    } catch (e) {
      toast('当前浏览器不支持画中画');
    }
  });

  // 控制条自动隐藏
  function startAutoHide() {
    stage.classList.remove('idle');
    clearTimeout(player.hideTimer);
    const arm = () => {
      clearTimeout(player.hideTimer);
      if (video.paused) return;
      player.hideTimer = setTimeout(() => stage.classList.add('idle'), 2800);
    };
    stage.onmousemove = () => {
      stage.classList.remove('idle');
      arm();
    };
    stage.ontouchstart = () => {
      stage.classList.remove('idle');
      arm();
    };
    arm();
  }

  // 进度保存
  function startSaving() {
    clearInterval(player.saveTimer);
    player.saveTimer = setInterval(() => {
      if (!player.open || video.paused) return;
      if (!isFinite(video.duration) || video.duration <= 0) return;
      const ep = player.detail.episodes[player.epIndex];
      saveHistory({
        source: player.source,
        id: player.detail.id,
        name: player.detail.name,
        pic: player.detail.pic,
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

  async function loadDanmaku(source, detail, epIndex) {
    stopDanmaku();
    let list = [];
    try {
      const payload = JSON.stringify({ title: detail.name, episode: epIndex });
      const data = await api('/api/danmu', { source, payload });
      list = data.list || [];
    } catch {
      return;
    }
    if (!list.length) return;
    list.sort((a, b) => (a.time || 0) - (b.time || 0));
    dmQueue = list.map((d) => ({ ...d, fired: false }));
    const lanes = Math.max(4, Math.floor(dmLayer.clientHeight / 34));
    const laneFree = new Array(lanes).fill(0);
    dmTimer = setInterval(() => {
      if (!player.open || video.paused) return;
      const t = video.currentTime;
      for (const d of dmQueue) {
        if (d.fired || d.time > t + 0.2) continue;
        d.fired = true;
        if (t - d.time > 8) continue;
        const lane = laneFree.findIndex((x) => x <= Date.now());
        const li = lane >= 0 ? lane : Math.floor(Math.random() * lanes);
        laneFree[li] = Date.now() + 900;
        fireDanmaku(d, li);
      }
      dmQueue = dmQueue.filter((d) => !d.fired || d.time > t - 30);
    }, 250);
  }

  function fireDanmaku(d, lane) {
    const el = h('div', { class: 'dm fly', text: d.text });
    const color = Number(d.color);
    if (isFinite(color) && color > 0) el.style.color = '#' + color.toString(16).padStart(6, '0');
    const width = dmLayer.clientWidth || 800;
    el.style.setProperty('--w', width + 'px');
    el.style.left = width + 'px';
    el.style.top = 8 + lane * 34 + 'px';
    const dur = Math.min(14, 6 + String(d.text).length * 0.18);
    el.style.animationDuration = dur + 's';
    el.addEventListener('animationend', () => el.remove());
    dmLayer.appendChild(el);
  }

  $('btndanmu').addEventListener('click', () => {
    state.settings.danmaku = !state.settings.danmaku;
    LS.set('settings', state.settings);
    $('btndanmu').classList.toggle('off', !state.settings.danmaku);
    if (state.settings.danmaku && player.open) loadDanmaku(player.source, player.detail, player.epIndex);
    else stopDanmaku();
  });

  // ── 快捷键 ───────────────────────────────────────────
  document.addEventListener('keydown', (e) => {
    if (!player.open) return;
    if (e.target && /input|textarea/i.test(e.target.tagName)) return;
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
      case 'Escape':
        if (document.fullscreenElement) document.exitFullscreen?.();
        else closePlayer();
        break;
      case 'n':
      case 'N':
        $('btnnext').click();
        break;
      case 'p':
      case 'P':
        $('btnprev').click();
        break;
    }
  });

  // 初始化
  $('btndanmu').classList.toggle('off', !state.settings.danmaku);
  $('vol').value = String(Math.round((state.settings.volume ?? 1) * 100));
  bootstrap().then(route).catch((e) => {
    app.innerHTML = '';
    app.appendChild(errBox('后端没起来：' + e.message, () => location.reload()));
  });
})();

