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

## 6. 加密源脚本（ENC2）—— 7 个源原本全废，现已解开

远端配置里有一半的 `codeUrl` 拿到的不是 JS 源码，而是一行 `ENC2:<base64>`（少数会是 `ENC1:`）。
App 的处理在 `p000/lIIllIOOOOO.oOOOOOOOOO(String)`：

```java
if (text.startsWith("ENC2:") || text.startsWith("ENC1:")) {
    byte[] raw = Base64.decode(text.substring(5), 0);   // 先去掉所有空白字符
    if (raw.length > 16) return AnimeGuard.nativeDecryptEnc2(raw);  // ENC1 走 nativeDecryptEnc1
}
```

`AnimeGuard` 只是个 JNI 壳，实现在 `lib/arm64-v8a/libanimeguard.so`（9.9 KB），
导出 `Java_com_qingsong_anime_AnimeGuard_nativeDecryptEnc2`。

**算法（逆向结论）**：AES-256-CBC，IV 全 0，明文前 16 字节是校验/占位块，真正的 JS 从第 17 字节开始。

- 密钥不是在 Java 里硬编码的，而是在 `.rodata` 里由两张 32 字节表和一张置换表拼出来。
  `nativeDecryptEnc2` 先调用 `0x4e90`，逻辑（伪代码）：

  ```c
  for (i = 0; i < 32; i += 2) {
      w = (int)(i * -0x62);                       // 递减常数，低 8 位参与异或
      a = rodata[0x650 + i]     ^ rodata[0x630 + i]     ^ (w & 0xff);
      b = rodata[0x650 + i + 1] ^ rodata[0x630 + i + 1] ^ ((w - 0x62) & 0xff);
      key[rodata[0x5f0 + i]]     = a;             // 0x5f0 是 32 字节置换表
      key[rodata[0x5f0 + i + 1]] = b;
  }
  ```

  算出来是 `3197f193c6d88e820c07e5c8d3f0bca9f3baec3aa378e90d8e04398eb7f121a6`。
  `.rodata` 里还有整套 AES S 盒与逆 S 盒 / xtime 表（`0x670`–`0x88c`），说明是自带的小型 AES 实现。
- 复刻实现：`server/runtime/enc2.js`（`decodeScript`），在 `store.js` 取脚本时自动剥壳，
  磁盘上缓存的是解密后的明文，首次运行会把旧的密文缓存就地转写。

验证：`jcy / wangshu / ghg / dmbus / bandeng / yungui / mimo` 七个源解密后均能正常
`homeSections/search/detail/play`。注意 `wangshu / dmbus / yungui / ghg` 上游本身没内容
（搜索恒空），解密只是让它们「活着」，实际播放要靠 jcy / bandeng / mimo。

## 7. 网页版新增的「智能」行为（不来自 App）

| 能力 | 实现 |
| --- | --- |
| 源健康度探测 | `server/health.js`：后台并发跑 `config()→homeSections→search`，记录 ok/slow/weak/fail + 延迟，前端选源面板与自动选源都读它 |
| 自动选源 | 首页 `source=auto`：优先 `playFirst`（跳过 `browseOnly` 的豆瓣）再按延迟排序 |
| 首页/分类自动兜底 | `withFailover()`：主源失败/空数据就依次试下一个，响应里带 `source/switched/failures`，前端显示提示条 |
| 跨源同名匹配 | `server/match.js`：8 个源并行搜 → 标题归一化 + 二元组 Dice 相似度 → 拉详情确认有剧集 → 按健康度排序；缓存 10 分钟 |
| 播放地址校验 | `/api/play?verify=1`：拉前 2KB 判断是不是真视频，死链直接判失败，前端立刻换源 |
| 自动换源续播 | `web/src/player/engine.ts` 的 `chainPlay()`：当前源 15 秒起不来/播放流报错/卡住 15 秒 → 按匹配到的候选逐个试，成功后保持原进度续播并提示 |
| 剧集去重 | `normalize.js`：按集名去重，且对「1 / 第01集 / 第1集」这类纯数字命名按集数再合并（海贼王 13009 条 → 1223 条） |
| 详情减肥 | 对外只发 `{index,name}`，flag 由 `/api/play?source&id&index` 现取（1.3 MB → 36 KB） |
| 搜索结果去噪 | 前端合并同名后，丢掉「名字里不含关键词且只有一个源能搜到」的条目（源站模糊搜索经常返回完全不相干的片） |
| 源标签消歧 | 配置里存在同名源（两个都叫「Auv源1」）时按出现顺序编号为 `Auv源1·1` / `Auv源1·2` |
| 播放页是路由 | `#/watch/<source>/<id>/<集索引>`：可刷新、可分享、后退即退出，不再是一个覆盖层 |

