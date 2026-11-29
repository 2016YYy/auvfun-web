# 逆向记录：com.auvfun（AuvFun / Lanerc 2.3.2）

目标 APK：`base.apk`，44,481,385 字节，sha256 `10ae2207…64bedcc`
- 包名 `com.auvfun`，versionCode 20 / versionName 2.3.2
- 应用类 `com.qingsong.anime.LanercApp`，主题 `Theme.Lanerc`，渠道 `AuvFun`（友盟 appkey `6a5127c56f259537c7c79984`）
- 架构：Kotlin + Compose UI，播放器 mpv（`libmpv.so` + Anime4K GLSL），JS 引擎 QuickJS（`libquickjs-android-wrapper.so`），
  广告穿山甲/Gromore，崩溃友盟，加固痕迹 `libanimeguard.so` / `libverbanr.so`
- 全部 dex 用 StringFog XOR 混淆字符串，resources 混淆；jadx 1.5.7 反编译约 2.8 万个 java 文件

## 1. 它是「JS 数据源宿主」

App 不内置片源。启动流程：

1. 拉远端配置（两个候选地址，base64+XOR `Lanerc26` 混淆存放）：
   - `https://www.anime4k.cc/config/config.json`
   - `http://www.anime4k.top/config.json`
2. 响应体是 `AUVENC:` + base64，解开是 **AES-256-GCM**：前 12 字节 IV，末 16 字节 tag，
   密钥为 ASCII `lanerc.config.key.20260528.LANER`（32 字节）。
3. 明文 JSON 里 `sources.items[].codeUrl` 就是一串 JS 脚本地址（`https://3.6bk.cn/js/*.js` 等），
   另有 `ranking` / `calendar` / `discover` 等独立脚本，`danmuOnly: true` 的源只提供弹幕。
4. 每个脚本在 QuickJS 里跑，宿主注入同步 API；App 调脚本的约定函数拿数据。

复刻脚本：`server/config.js`（第 1–3 步）+ `server/runtime/*`（第 4 步）。

## 2. 源脚本契约（从 App 的内置说明与实跑脚本归纳）

必选：

```
search(keyword, page) -> [card]
detail(id)            -> detail
play(flag)            -> { url, type, referer?, header?, userAgent?, player?, error?, needLogin?, needBind? }
```

可选：

```
config()                       -> { browseOnly?: bool, ... }
categories()                   -> [{ key, title, filters: [{ key, name, value: [{n,v}] }] }]
homeSections()                 -> [{ title, key?, items: [card] }]
searchFiltered(cat, filtersJson, page) -> [card]
related(id)                    -> [card]
danmu(payloadJson)             -> [{ time, text, color, mode }]   payload = { title, episode, episodeLabel?, year? }
```

数据结构：

```
card   = { id, name, pic, type?, year?, remarks?, desc?, score? }
detail = { id, name, pic, desc, type, year?, remarks?, score?,
           episodes: [{ name, url, route? }] }        // url 就是之后 play(url) 的 flag
```

- `card.pic` 允许带 App 图床语法：`https://x/y.jpg@Referer=https://a/@User-Agent=...`
- 播放结果里 `type` 取 `m3u8|mp4|flv|auto`；`header/referer/userAgent` 用于过 CDN 防盗链
- `browseOnly: true` 的源（豆瓣）只做索引，`detail()` 返回空、`play()` 返回空地址

## 3. 宿主内置 API（`runtime/prelude.js` 逐字搬运）

全局普通函数：`request/get/post`、`http.{request,get,post,request2,post2,resolveRedirect,setCookies,getCookies,clearCookies}`、
`parseJson/toJson`、`encodeUri/decodeUri`、`match/matchAll`、`log`、`timestamp`、`getItem/setItem/removeItem`、
`requestInput`、`sniffMedia/sniffAll`、`fetchDom`、`getWebViewUa`、`btoa/atob`、`UA` 预设表、
`crypto.{md5,sha1,sha256,sha512,hash,hmac,aes,des,tripleDes,rsa,pbkdf2,base64,hex,gzip,inflate,randomBytes,randomHex,uuid}`。

加密参数对象：`{ mode: ECB|CBC|GCM|CTR, padding: PKCS5|PKCS7|NoPadding, iv, keyFormat, ivFormat, input, output, tagLen, aad, urlSafe }`，
密钥长度决定 AES-128/192/256；RSA 用 `padding: PKCS1|OAEP`。

`request` 的 options：`{ headers, timeout, charset, method, noRedirect }`。
语义与 App 的 OkHttp 一致：默认跟随重定向、自动带 Cookie、透明解 gzip（**脚本自己设了 Accept-Encoding 就不解**）。

`sniffMedia(url)` 在 App 里是开 WebView 抓 m3u8；网页版先做静态解析（HTML/JS 里的 m3u8|mp4 链接），
必要时可挂无头浏览器（`RuntimePool` 的 `browserSniff` 钩子）。

## 4. 登录/加密通道（本仓库未复刻，记录备查）

- 请求头 `X-Ekan-Client`：`"e1." + base64(12B nonce + AES-GCM(明文))`，密钥是字符串
  `IAAAAAAAHFUgCAsLBk5bUmIKCxxcUQIEelFXVUBCExc=`，明文形如
  `android;vc=20;mvc=<verCode>;vn=2.3.2;sig=<证书 SHA-256 前 16 位 hex>;pkg=com.auvfun;hw=…;ts=<ms>;n=<8B>`
- 账号后端（`auth.apiBaseUrl`）：`http://1.6bk.cn`，接口 `/auth/login|register|refresh|update-profile…`
- 社区/房间/评论/反馈各有一套 apiBaseUrl（远端配置里为空则用主域）

这些只服务于账号与社区功能，观看链路不需要，故未实现。

## 5. 复刻时踩的坑

1. **同步 JS 源**：Node 没有同步 HTTP → worker + SharedArrayBuffer + `Atomics.wait` 桥接（见 `runtime/worker.js`）。
   注意 `Atomics.wait` 只能在 worker 里调用。
2. **字符集**：`?charset=ISO-8859-1` 常用于拿二进制（protobuf/GCM 密文），必须按 latin1 解码后交给脚本。
3. **gzip**：undici 只在「自己加的 Accept-Encoding」时才自动解压，和 OkHttp 行为一致，别手动加。
4. **图床防盗链**：豆瓣图片必须带 `Referer: https://movie.douban.com/`，否则 418。
5. **HLS 切片**：直接给浏览器 m3u8 会撞 CORS + Referer，必须服务端重写播放列表并代理切片（含 Range）。
6. **App 的「换源」** 本质是跨源同名搜索，匹配要做去符号归一化。
