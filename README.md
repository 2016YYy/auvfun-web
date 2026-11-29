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

---

## 现在能做什么

| 功能 | 状态 |
| --- | --- |
| 首页分区 / 轮播（来自各源 `homeSections()`） | ✅ |
| 分类 + 多维筛选（`categories()` / `searchFiltered()`） | ✅ |
| 搜索（当前源优先 + 自动跨源聚合） | ✅ |
| 详情 / 选集 / 相关推荐 | ✅ |
| 在线播放：HLS(m3u8)/MP4/FLV，hls.js 自适应码率 | ✅ |
| 播放器：倍速、音量、全屏、画中画、快捷键、自动下一集 | ✅ |
| 续播（每 5 秒记一次进度，回来接着看） | ✅ |
| 换源（同名番剧在其他源的自动匹配，详情页与播放器内都能切） | ✅ |
| 追番记录 / 收藏（localStorage） | ✅ |
| 弹幕（走源的 `danmu()`，含「弹幕专用源」回退） | ⚠️ 取决于上游，链路已通 |
| 广告、社区、房间、商城、签到、答题、投屏、下载 | ❌ 故意不做 |

浏览型源（如豆瓣 `douban`）只提供索引没有片源，详情页会自动给出「去其他源找播放地址」。

## 界面

| 首页 | 分类 / 筛选 |
| --- | --- |
| ![home](docs/screenshots/home.png) | ![category](docs/screenshots/category.png) |

| 详情 / 选集 | 播放器 |
| --- | --- |
| ![detail](docs/screenshots/detail.png) | ![player](docs/screenshots/player.png) |

| 换源 | 追番记录 |
| --- | --- |
| ![switch](docs/screenshots/switch-source.png) | ![history](docs/screenshots/history.png) |

---

## 快速开始

```powershell
cd C:\develop\anime-web
node server/index.js          # 或者 .\start.cmd / pwsh -File .\start.ps1
# 打开 http://127.0.0.1:8810
```

- 端口：`PORT=9000 node server/index.js`
- 仅本机监听：默认 `127.0.0.1`；要局域网看，`HOST=0.0.0.0 node server/index.js`
- Node ≥ 20（用到内置 `fetch`、`worker_threads`、`SharedArrayBuffer`），**零 npm 依赖**

首次打开某个源会现下载它的 JS（缓存在 `data/cache/js/`），第一次会慢几秒。

## 部署

### Vercel（已跑通，线上就是这个）

仓库已和 Vercel 项目接通，**push 到 `master` 自动部署**。结构上是：

- `public/` → 静态站点（Vercel 零配置自动当静态根目录）
- `api/index.js` → 唯一的 Serverless 函数，`vercel.json` 把 `/api/:path*` 重写成它
  （Hobby 计划最多 12 个函数，所以压成一个；函数里按 `req.url` 还原端点）
- `vercel.json` 里 `includeFiles: "server/**"` 保证 worker 脚本进包；`maxDuration: 60`

第一次部署：

```powershell
npm i -g vercel      # 已装可跳过
vercel deploy --prod # 按提示登录、关联项目
```

Vercel 上的差异要知道：

| 项 | 本地 | Vercel |
| --- | --- | --- |
| 数据目录 | `data/` | `/tmp/auvfun`（实例重启即丢，只当缓存） |
| 冷启动 | 无 | 5–10 秒（首次调用要拉配置 + 源脚本 + 建 worker） |
| 函数超时 | 无 | 60s（源站特别慢会超时） |
| 响应体上限 | 无 | 4.5MB —— 实测切片 ~640KB，够用；超大的源会断 |

想更稳（无冷启动、无响应体上限、可挂域名），用任意 VPS：

```bash
git clone https://github.com/flower0wine/auvfun-web && cd auvfun-web
HOST=0.0.0.0 PORT=8810 node server/index.js      # pm2/systemd 守护即可
```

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

# 日常更新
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
├─ api/index.js             # Vercel 单函数入口（把 /api/index 还原成真实端点）
├─ server/
│  ├─ app.js                # 可移植 handler：REST API + 静态文件 + 媒体代理
│  ├─ index.js              # 本地/容器入口：http.createServer(handle)
│  ├─ config.js             # 远端配置：AUVENC(AES-256-GCM) 解密 → 源清单
│  ├─ store.js              # JS 源脚本缓存 + 每个源的 getItem/setItem 持久化
│  ├─ normalize.js          # 各源返回的卡片/详情/播放结果统一成前端契约
│  ├─ media.js              # 图片 / m3u8 / 切片代理（防盗链、Range、CORS）
│  └─ runtime/
│     ├─ prelude.js         # 从 APK 原样搬来的 JS 垫片（内置 API 契约）
│     ├─ worker.js          # 每个源一个 worker：QuickJS 等价沙箱 + 同步 IO 桥
│     ├─ host.js            # worker 池、CookieJar、媒体嗅探、超时/回收
│     └─ crypto.js          # __JB 的 AES/DES/3DES/RSA/HMAC/PBKDF2/gzip…
├─ public/
│  ├─ index.html            # 单页壳
│  ├─ app.js                # 路由 + 首页/分类/搜索/详情/播放器/记录
│  ├─ style.css             # 深色主题
│  └─ vendor/hls.min.js     # 本地 hls.js（不依赖 CDN）
├─ data/                    # 本地运行时数据（配置缓存、源脚本、KV；已 gitignore）
├─ docs/REVERSE-NOTES.md    # 逆向记录：加密方式、契约、内置函数表
└─ vercel.json              # 单函数 + 路径重写 + includeFiles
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

---

## 后端 API

| 接口 | 说明 |
| --- | --- |
| `GET /api/bootstrap` | 源清单 + 排行榜/排期/弹幕等扩展配置 |
| `GET /api/home?source=` | 首页分区 |
| `GET /api/categories?source=` | 分类与筛选项 |
| `GET /api/search?source=&q=&page=` | 单源搜索 |
| `GET /api/search-filtered?source=&cat=&filters=&page=` | 分类筛选 |
| `GET /api/detail?source=&id=` | 详情 + 选集（`episodes[].flag` 就是传给 `play()` 的值） |
| `GET /api/play?source=&flag=` | 解析播放地址，返回 `playUrl`（已走代理） |
| `GET /api/related?source=&id=` | 相关推荐 |
| `GET /api/multi-search?q=&sources=` | 跨源搜索（换源用） |
| `GET /api/danmu?source=&payload=` | 弹幕，源没有就退到弹幕专用源 |
| `POST /api/call` | 万能调用：`{source, method, args}` → 调源的任意契约函数 |
| `GET /api/img?u=&ref=&ua=` | 图片代理（支持 `url@Referer=…@User-Agent=…` 语法） |
| `GET /api/hls?u=&ref=&ua=` | m3u8 代理 + 切片地址重写 |
| `GET /api/seg?u=&ref=&ua=` | 切片/视频流代理（透传 Range） |
| `GET /api/refresh` | 清空配置/源缓存 |

---

## 已知限制（都是上游或平台层面的）

1. **需要 App 内验证码/登录的源**：`play()` 会返回 `needBind/needLogin`，网页版没有验证码通道，会提示直接换源。
2. **弹幕**：`danmu()` 依赖第三方弹幕站，上游 400/限流时就是空的；链路本身是通的。
3. **加密封装/私有 DRM** 的源无法直接播，需要源脚本自己解（本仓库不碰）。
4. 源是第三方 JS，行为与可用性随上游变化；`/api/refresh` 可强制重拉。
5. 只做观看链路：账号、社区、弹幕发送、下载、投屏、广告解锁一律未实现。

---

## 二次开发

- **加一个源**：不用改代码。改远端配置（或本地 `data/cache/remote-config.json`）的 `sources.items`，
  指向新的 `codeUrl` 即可；契约见 `docs/REVERSE-NOTES.md`。
- **调播放器**：`web/app.js` 里 `openPlayer/playCurrent`；hls.js 参数在 `Hls` 初始化处。
- **调代理**：防盗链/Referer 规则在 `server/media.js`，图片按域名自动补 Referer。
- **调试某个源**：`DEBUG_SOURCES=1` 会把源里的 `log()` 打到控制台；`DEBUG_HTTP=1` 打请求耗时。

---

## 免责声明（技术事实）

内容由第三方 JS 源实时抓取，本项目只做客户端逻辑的网页化移植，不存储任何视频资源。
能否看、看什么，取决于这些第三方源本身的状态。
