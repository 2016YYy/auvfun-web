# AuvFun / Lanerc 网页版

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/flower0wine/auvfun-web)

**在线版：https://anime-web-zeta-jade.vercel.app**（Vercel，冷启动 5–10 秒）
**自建版：https://51-79-207-234.sslip.io:8443**（新加坡 VPS，常驻进程，无冷启动）

把这个 Android 追番 App（包名 `com.auvfun`，内部代号 Lanerc，2.3.2）**逆向重做成了网页端**：
保留「逛番 → 搜索 → 详情/选集 → 播放 → 续播/换源」这条观看链路，砍掉广告、社区、房间、商城、签到、答题等非观看功能。

App 本身没有写死任何片源——它是个 **JS 数据源宿主**：启动时拉远端配置（加密的 `config.json`），
里面是一串 `codeUrl`，每个 URL 是一个 JS 脚本，脚本用宿主注入的同步 API（`request`/`post`/`crypto`/`parseJson`…）
自己去第三方站点抓搜索、详情、播放地址。所以网页版的核心就是**把这套 JS 运行时和契约原样搬到 Node + 浏览器**，
而不是去重写一堆站点的爬虫。

前端是**独立的 React 应用**（Vite + React 19 + TypeScript + Tailwind v4），和 Node 后端只通过 `/api/*` 说话：
后端可移植（本地 / VPS / Vercel Serverless 同一份 `server/app.js`），前端可单独构建、单独换皮。

---

## 现在能做什么

| 功能 | 状态 |
| --- | --- |
| 首页：精选大图轮播 + 继续观看 + 热播榜 TOP10 + 分类入口 + 分区海报墙 | ✅ |
| 卡片带「更至 N 集 / 全 N 集」进度角标，remarks 里的各种格式都解析 | ✅ |
| 分类 + 多维筛选（`categories()` / `searchFiltered()`） | ✅ |
| 搜索（跨源聚合去重，一部番一张卡，标「N 个源」；「第N季 / N」并成一部，滤掉解说剪辑和不相关结果；结果边回边显示） | ✅ |
| 详情 / 选集（上千集自动分页）/ 相关推荐 | ✅ |
| 在线播放：HLS(m3u8)/MP4/FLV，hls.js 自适应码率 | ✅ |
| 播放器：倍速、音量、全屏、画中画、快捷键、自动下一集、弹幕开关 | ✅ |
| **自动选源**：在同样健康的源里按**目录质量**挑（有的源 6ms 就响应，但首页全是少儿儿歌），不用你手动试 | ✅ |
| **自动换源**：这个源播不了/卡住，自己换到别的源并接着原进度播 | ✅ |
| 续播（每 5 秒记一次进度）+ 首页「继续观看」 | ✅ |
| 追番记录 / 收藏（localStorage，同名番剧合并，不按源重复） | ✅ |
| 手机端：底部导航、播放器抽屉式选集/片源、无横向溢出 | ✅ |
| 弹幕（走源的 `danmu()`，含「弹幕专用源」回退） | ⚠️ 取决于上游，链路已通 |
| 广告、社区、房间、商城、签到、答题、投屏、下载 | ❌ 故意不做 |

浏览型源（如豆瓣 `douban`）只提供索引没有片源：详情页会**直接**在后台找到能播的源并跳过去，
不用你手动点「换个源」。

## 怎么做到「不会卡在一个坏源上」

这是网页版相对 App 多加的一层，链路是这样的：

1. **探活**（`server/health.js`）：后台并发跑每个源的 `config() → homeSections() → search()`，
   记下 `ok / slow / weak / fail`、耗时与能力标记（能不能播、是不是只读源）。前端「数据源」面板里的
   绿/蓝/黄/红点就是它。
2. **自动选源**：首页请求带 `source=auto`，服务端先按健康度筛（跳过只读源、失败源），
   同样健康的源里再按 `server/config.js` 里的 `PREFER_SOURCES` 排目录质量——
   实测有的源 6ms 就响应，但 catalog 里全是少儿儿歌，只按延迟会把首页交给它。
   默认顺序 `guazi,jcy,yzx,jinpai,mimo`（可用环境变量覆盖）。
3. **首页/分类兜底**（`withFailover`）：主源报错或返回空，就按健康度依次试下一个，
   响应里带 `source / switched / failures`，前端只显示一条「已自动切到 X」的提示。
4. **播放地址校验**：`/api/play?verify=1` 先拉前 2KB 判断是不是真视频，死链当场判失败——
   不让播放器干等 30 秒。
5. **播放中自动换源**（`web/src/player/engine.ts` 的 `chainPlay`）：起播 15 秒没画面、播放流报错、
   或播着卡住 15 秒，就按跨源匹配结果逐个试，成功后**保留当前进度**继续播，并提示「已自动切换到 X」。
6. **跨源匹配**（`server/match.js`）：8 个源并行搜索 → 标题归一化 + 二元组相似度 → 拉详情确认有剧集 →
   按健康度排序。自动换源只在相似度 ≥ 0.75 时才动手（避免跳到名字相近的另一部番），
   不完全同名的只放进「片源」面板里让你自己点。

## 搜索为什么不是「等所有源都回来」

跨源搜索最容易做错的地方：`Promise.all` 等最慢的那个源。实测 10 个源里有一两个要 7~20 秒，
接口就一直挂着，页面只能转圈——用起来就是「很久才出结果」。所以搜索链路改成了三层：

1. **边回边显示**：`/api/multi-search?stream=1` 用 NDJSON 流式返回，每个源单独 settle 就发一行
   `{"type":"source",...}`；前端 `apiStream()` 拆行回调，结果落地即渲染。
   实测第一个结果 **0.5~0.8 秒**出现，不再等最慢的源。
2. **软截止**（`deadline`，默认 6.5 秒）：到点先把还没回来的源标记成「太慢」，响应收尾；
   这些源的请求在后台继续跑，结果直接写进缓存。
3. **只补慢源**：页面停稳 2.5 秒后，拿慢源的 key 发一次 `sources=…&only=1&deadline=5000`，
   悄悄并进已显示的列表——不会把整页打回「搜索中」，也不会重打所有源。

配套两件事：搜索结果按 `(源, 关键词)` 缓存 3 分钟（换页回来、连按回车、从搜索页点进详情再回来都不再打源站）；
缓存也用上了换源链路——`/api/match` 的搜索步骤复用同一份缓存，搜索页搜过的番打开「片源」面板
从 20 秒降到 2 秒。

## 前端怎么组织的

```
web/src/
├─ pages/          # 路由页面：Home / Category / Search / Detail / History / Watch
├─ components/
│  ├─ layout/      # TopBar、移动端 TabBar、数据源面板（全局单例）
│  └─ ui/          # 设计系统：Button / MediaCard / Poster / Badge / Skeleton / Toaster / Icon
├─ player/
│  ├─ engine.ts    # 播放引擎（无 React）：选源→解析→起播→失败换源→续播→卡顿看门狗
│  ├─ VideoStage.tsx   # <video> + 控制条 + 状态浮层
│  ├─ PlayerPanel.tsx  # 选集 / 片源面板（桌面侧栏 & 移动端底部抽屉共用）
│  └─ DanmakuLayer.tsx # 弹幕（rAF 直接操作 DOM，不进 React 渲染）
├─ store/app.ts    # zustand：源清单/健康度、观看记录、追番、设置（沿用旧版 localStorage 键）
├─ lib/            # api 客户端、后端类型、格式化、跨源匹配缓存
└─ styles.css      # Tailwind v4 主题（色板/动效）+ 少量组件级 CSS
```

几个刻意的取舍：

- **播放逻辑不写在组件里**：`PlayerEngine` 是普通类，暴露 `subscribe/getSnapshot`，组件用
  `useSyncExternalStore` 订阅。换源链路、15 秒判据、进度保存都是纯逻辑，可以单独推演和测试。
- **播放页是路由**（`#/watch/<source>/<id>/<集>`）：刷新、分享、后退都符合直觉，不再是一个看不见 URL 的遮罩层。
- **hls.js 按需动态 import**：首页首屏不带 600KB 播放器代码，进播放页才拉。
- **localStorage 键沿用旧版**（`auv.history` / `auv.favorites` / `auv.srcMemo` …），老用户的记录、追番、
  上次用的源无缝带过来。

## 界面

### 设计语言

界面不是自己拍脑袋定的色，是照几家人已经在用的站抄的版式和配色：

| 抄了什么 | 从哪来 |
| --- | --- |
| 石墨底色 `#14181C`、1px 发丝线分层、小字大写栏目名、海报紧排 | [Letterboxd](https://letterboxd.com/) |
| 唯一强调色用橙 `#FF640A`（只有按钮 / 进度 / 选中态出现） | Crunchyroll、[巴哈姆特動畫瘋](https://ani.gamer.com.tw/) |
| 排行榜版式：序号 + 小封面 + 名字 + 元信息，两栏密排 | MyAnimeList、[AniList](https://anilist.co/) |
| 卡片角标「更至 9 / 3/24 / 1080P」 | 巴哈姆特動畫瘋（每部番都标更新到第几集） |

规则很简单：**只有一个强调色，不用渐变、不用发光、不用玻璃拟态，分隔靠 1px 线而不是阴影。**
色板与字体在 `web/src/styles.css` 的 `@theme` 里，改一处全站跟着变。

| 首页（精选轮播 + 继续观看 + 热播榜 + 分类） | 数据源（可用性 / 延迟 / 只读标记） |
| --- | --- |
| ![home](docs/screenshots/home.jpg) | ![sources](docs/screenshots/sources.jpg) |

| 分类 / 筛选 | 跨源搜索（合并同名 + 去噪） |
| --- | --- |
| ![category](docs/screenshots/category.jpg) | ![search](docs/screenshots/search.jpg) |

| 详情 / 选集 / 片源 | 播放页 |
| --- | --- |
| ![detail](docs/screenshots/detail.jpg) | ![player](docs/screenshots/player.jpg) |

| 播放中换源 | 追番记录 |
| --- | --- |
| ![switch](docs/screenshots/switch-source.jpg) | ![history](docs/screenshots/history.jpg) |

| 手机 · 首页 | 手机 · 详情 |
| --- | --- |
| ![m-home](docs/screenshots/mobile-home.jpg) | ![m-detail](docs/screenshots/mobile-detail.jpg) |

---

## 快速开始

```powershell
cd C:\develop\anime-web
npm install
npm run build          # 前端产物输出到 public/
npm start              # = node server/index.js
# 打开 http://127.0.0.1:8810
```

改前端时开两个终端：

```powershell
npm start                        # 后端 :8810（静态文件也由它发）
$env:PORT=8811; npm start        # 或者换个端口，配合下面的代理
npm run dev:web                  # Vite :5173，/api 自动代理到 127.0.0.1:8811
```

- 端口：`PORT=9000 npm start`
- 仅本机监听：默认 `127.0.0.1`；要局域网看，`HOST=0.0.0.0 npm start`
- Node ≥ 20（后端用到内置 `fetch`、`worker_threads`、`SharedArrayBuffer`；构建用到 Vite 7）
- 后端**零运行时依赖**，`dependencies` 里只有前端那几个包

首次打开某个源会现下载它的 JS（缓存在 `data/cache/js/`），第一次会慢几秒。

## 部署

### Vercel（已跑通，线上就是这个）

仓库已和 Vercel 项目接通，**push 到 `master` 自动部署**。`vercel.json` 里写死了构建方式：

| 项 | 值 |
| --- | --- |
| 安装 / 构建 | `npm ci` / `npm run build`（Vite → `public/`） |
| 输出目录 | `public` |
| 函数 | 只有 `api/index.js`（Hobby 计划最多 12 个），`/api/:path*` 重写成它，函数里按 `req.url` 还原端点 |
| 函数配置 | `includeFiles: "server/**"`（worker 脚本要进包）、`maxDuration: 60` |

Vercel 上的差异要知道：

| 项 | 本地 | Vercel |
| --- | --- | --- |
| 数据目录 | `data/` | `/tmp/auvfun`（实例重启即丢，只当缓存） |
| 冷启动 | 无 | 5–10 秒（首次调用要拉配置 + 源脚本 + 建 worker） |
| 函数超时 | 无 | 60s（源站特别慢会超时） |
| 响应体上限 | 无 | 4.5MB —— 实测切片 ~640KB，够用；超大的源会断 |

### 新加坡 VPS（常驻部署，带 HTTPS）

线上地址 `https://51-79-207-234.sslip.io:8443`，80 端口 301 跳到 8443。

| 项 | 值 |
| --- | --- |
| 机器 | Debian 12 / 2C3.8G，Node 22 装在 `/opt/node22`，代码在 `/opt/auvfun-web` |
| 进程 | `auvfun-web.service`（`deploy/auvfun-web.service`），开机自启 + `Restart=always` |
| 端口 | 443 被 `sing-box` 占用，所以 HTTPS 走 **8443**；80 由同一进程做跳转 |
| 证书 | Let's Encrypt（certbot webroot，`--cert-name auvfun`），自动续期；80 端口的跳转服务同时应答 `/.well-known/acme-challenge` |
| 域名 | `51-79-207-234.sslip.io`（sslip.io 把 IP 写进域名，免备案免买域名） |
| 环境变量 | `DEFAULT_SOURCE=guazi`、`HTTP_TIMEOUT_MIN=20000`、`WARMUP=1`、`DATA_DIR=/opt/auvfun-web/data` |

```bash
# 首次部署
bash deploy/setup.sh      # 装 Node + 拉代码
bash deploy/phase1.sh     # 先用 HTTP:80 + acme webroot 跑起来
bash deploy/certbot.sh    # 签证书
# 装上 deploy/auvfun-web.service 后：sudo systemctl restart auvfun-web

# 日常更新（拉代码 → npm ci → 构建前端 → 重启；构建失败会回滚到上一版 public/）
ssh <vps> 'bash /opt/auvfun-web/deploy/update.sh'
```

出国部署的两个坑（已写进代码）：

1. **豆瓣源从新加坡连不稳**：`m.douban.com` 的部分国内 IP 会 `UND_ERR_CONNECT_TIMEOUT`。
   所以 `DEFAULT_SOURCE=guazi`，并且首页请求失败会自动换到下一个可用源。
2. **跨境时延高**：`HTTP_TIMEOUT_MIN=20000` 抬高请求超时下限，只读接口失败自动重试一次。

---

## 目录结构

```
anime-web/
├─ web/                      # 前端源码（React 19 + TS + Tailwind v4）
│  ├─ index.html
│  └─ src/                   # 结构见上文「前端怎么组织的」
├─ api/index.js              # Vercel 单函数入口（把 /api/index 还原成真实端点）
├─ server/
│  ├─ app.js                 # 可移植 handler：REST API + 静态文件 + 媒体代理
│  ├─ index.js               # 本地/容器入口：http.createServer(handle)
│  ├─ config.js              # 远端配置：AUVENC(AES-256-GCM) 解密 → 源清单
│  ├─ store.js               # JS 源脚本缓存（含 ENC2 密文自动解密）+ 每个源的 KV
│  ├─ health.js              # 源健康度探测/排序（自动选源、自动换源的依据）
│  ├─ match.js               # 跨源同名匹配（标题归一化 + 相似度 + 剧集对齐）
│  ├─ normalize.js           # 各源返回的卡片/详情/播放结果统一成前端契约
│  ├─ media.js               # 图片 / m3u8 / 切片代理（防盗链、Range、CORS）+ 死链探测
│  └─ runtime/
│     ├─ prelude.js          # 从 APK 原样搬来的 JS 垫片（内置 API 契约）
│     ├─ enc2.js             # ENC1/ENC2 加密源脚本解密（AES-256-CBC，见逆向记录第 6 节）
│     ├─ worker.js           # 每个源一个 worker：QuickJS 等价沙箱 + 同步 IO 桥
│     ├─ host.js             # worker 池、CookieJar、媒体嗅探、超时/回收
│     └─ crypto.js           # __JB 的 AES/DES/3DES/RSA/HMAC/PBKDF2/gzip…
├─ public/                   # 构建产物（`npm run build` 生成，已 gitignore）
├─ data/                     # 本地运行时数据（配置缓存、源脚本、KV；已 gitignore）
├─ docs/REVERSE-NOTES.md     # 逆向记录：加密方式、契约、内置函数表
├─ test/react-ui/            # 前端联调用的 ego-browser 脚本（不进部署）
└─ vercel.json               # 构建命令 + 输出目录 + 单函数重写
```

---

## 为什么能同步跑 JS 源

App 里的源脚本是**同步风格**的（`var html = request(url)`），插件都按这个写。
Node 没有同步 HTTP，所以在 `runtime/worker.js` 里用 **SharedArrayBuffer + `Atomics.wait`** 把网络 IO 桥回主线程：

```
worker(源脚本, 阻塞)  --postMessage-->  主线程(异步 fetch/嗅探)
        ^                                      |
        +---- Atomics.notify + 共享内存 <-------+
```

于是 `request()` 依旧是「调用即返回字符串」，插件一行都不用改。
Cookie、重定向、gzip、charset、超时语义都与 App 的 OkHttp 行为对齐（含「脚本自己写 Accept-Encoding 就不透明解压」这个坑）。

顺带解开了 App 的**加密源脚本**：一半的 `codeUrl` 返回的是 `ENC2:<base64>`，原生库用 AES-256-CBC
（密钥由 `.rodata` 里三张表异或拼出）解出 JS。实现见 `server/runtime/enc2.js`，
推导过程见 `docs/REVERSE-NOTES.md` 第 6 节 —— 不解这一层，17 个源里有 7 个是「连上都用不了」。

---

## 数据放在哪

**观看过程产生的数据只在浏览器里**。服务端没有账号体系、没有埋点、没有同步接口：

| 数据 | 存在哪 | 服务器读得到吗 |
| --- | --- | --- |
| 观看记录（看到第几集 / 进度 / 时长） | `localStorage['auv.history']` | 否 |
| 追番列表 | `localStorage['auv.favorites']` | 否 |
| 搜索历史 | `localStorage['auv.queries']` | 否 |
| 设置（音量 / 倍速 / 弹幕开关） | `localStorage['auv.settings']` | 否 |
| 上次用的源、每部番记住的源 | `localStorage['auv.source']` / `auv.srcMemo` | 否 |

清掉站点数据就等于这些全没了，服务器上没有第二份。

服务器上只有三类东西，都跟「谁在看」无关：

1. **源清单 + 源脚本缓存**（`data/cache/`）：远端加密配置解密后的结果、各源 `codeUrl` 下回来的 JS。
   所有访客共用一份，重启自动重建。这块**必须**在服务端：源站不允许浏览器跨域直连，
   而且这套 JS 依赖宿主注入的同步 `http()` 契约，浏览器里跑不起来。
2. **源的设备标识 / 游客 token**（源脚本自己的 `getItem/setItem`，如 `*.device.v3`、`mino.sess`）：
   默认**只放内存**，进程重启即清空，源脚本发现没有会自己重新注册。
   想让重启后沿用同一设备身份，设 `KV_PERSIST=1` 才会写 `data/state/kv.json`；
   升级前留下的 `kv.json` 会在启动时读进内存然后删掉。
3. **进程内缓存**：源健康度、首页 / 搜索 / 匹配结果、worker 池 —— 全在内存，不落盘。

唯一会离开浏览器的是请求本身带的参数（搜什么词、看哪部、第几集）—— 不发出去就没法替你去源站取数据。
这些参数不会进日志：出错时打印的是 `{"q":"<5 字>"}`，源站报错 URL 的查询串也会被抹掉。

---

## 后端 API

| 接口 | 说明 |
| --- | --- |
| `GET /api/bootstrap` | 源清单 + 健康度 + 排行榜/排期/弹幕等扩展配置 |
| `GET /api/sources[?probe=1]` | 源清单 + 健康度（`probe=1` 会在后台把每个源探一遍，前端轮询进度） |
| `GET /api/home?source=auto\|<key>` | 首页分区；主源挂了自动往下试，返回真正供数据的源 |
| `GET /api/categories?source=` | 分类与筛选项（同样自动兜底） |
| `GET /api/search?source=&q=&page=` | 单源搜索 |
| `GET /api/search-filtered?source=&cat=&filters=&page=` | 分类筛选 |
| `GET /api/detail?source=&id=` | 详情 + 选集（只回 `{index,name}`，flag 不外发） |
| `GET /api/play?source=&id=&index=&verify=1` | 解析播放地址 + 探活；也兼容旧的 `flag=` 形式 |
| `GET /api/match?title=&exclude=&ep=&epIndex=` | 跨源同名匹配（含「这一集」在别源的序号） |
| `GET /api/related?source=&id=` | 相关推荐 |
| `GET /api/multi-search?q=&sources=&stream=1&deadline=` | 跨源搜索。`stream=1` 走 NDJSON，每个源算完立刻吐一行；`deadline` 是「页面先收工」的毫秒数（默认 6500），慢源的结果照样进缓存，前端随后只补搜这几个源 |
| `GET /api/danmu?source=&payload=` | 弹幕，源没有就退到弹幕专用源 |
| `POST /api/call` | 万能调用：`{source, method, args}` → 调源的任意契约函数 |
| `GET /api/img?u=&ref=&ua=` | 图片代理（支持 `url@Referer=…@User-Agent=…` 语法） |
| `GET /api/hls?u=&ref=&ua=` | m3u8 代理 + 切片地址重写 |
| `GET /api/seg?u=&ref=&ua=` | 切片/视频流代理（透传 Range） |
| `GET /api/refresh` | 清空配置/源缓存/匹配缓存 |

---

## 已知限制（都是上游或平台层面的）

1. **需要 App 内验证码/登录的源**：`play()` 会返回 `needBind/needLogin`，网页版没有验证码通道，会自动换源。
2. **弹幕**：`danmu()` 依赖第三方弹幕站，上游 400/限流时就是空的；链路本身是通的。
3. **加密封装/私有 DRM** 的源无法直接播，需要源脚本自己解（本仓库不碰）。
4. 源是第三方 JS，行为与可用性随上游变化；`/api/refresh` 可强制重拉。
5. 只做观看链路：账号、社区、弹幕发送、下载、投屏、广告解锁一律未实现。
6. **源站自己的 CDN 挂了/限地区**（比如某些源的切片走 `byteimg`，非中国大陆 IP 直连 403）：这类只能靠自动换源绕过去。
7. **追番/进度只存在浏览器 localStorage**，换设备不同步；要同步得自己接后端存储。

---

## 二次开发

- **加一个源**：不用改代码。改远端配置（或本地 `data/cache/remote-config.json`）的 `sources.items`，
  指向新的 `codeUrl` 即可；契约见 `docs/REVERSE-NOTES.md`。
- **改播放器/换源策略**：`web/src/player/engine.ts`。15 秒起播超时、卡顿 15 秒、相似度门槛 0.75、
  进度保存节奏都在这一个文件里；UI 在 `VideoStage.tsx` / `PlayerPanel.tsx`，两者不耦合。
- **改界面**：`web/src/pages/*` 按路由分文件；设计变量在 `web/src/styles.css` 的 `@theme` 里
  （色板、圆角、动画），组件在 `components/ui/*`。
- **调选源策略**：`server/health.js` 的 `ranked/best`；`/api/home` 用 `withFailover` 兜底。
- **调跨源匹配**：`server/match.js` 的 `similarity()`（阈值 `THRESHOLD`）与 `mapEpisode()`（跨源对集）。
- **调代理**：防盗链/Referer 规则在 `server/media.js`，图片按域名自动补 Referer。
- **调试某个源**：`DEBUG_SOURCES=1` 会把源里的 `log()` 打到控制台；`DEBUG_HTTP=1` 打请求耗时。

---

## 免责声明（技术事实）

内容由第三方 JS 源实时抓取，本项目只做客户端逻辑的网页化移植，不存储任何视频资源。
能否看、看什么，取决于这些第三方源本身的状态。
