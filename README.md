# AlbumBOX

一款专辑收藏馆 —— 把喜欢的专辑摆进玻璃柜子里收藏。

基于网易云音乐非公开接口，**仅用于学习与技术研究**。

---

## 功能

- **搜索收藏**：搜索网易云专辑，点右侧「收藏」即可放进收藏馆，专辑封面、曲目、简介一并保存
- **玻璃收藏柜**：带 3D 倾斜与玻璃高光质感的方形专辑壳，按层板陈列，数据保存在本机
- **翻转详情**：点击专辑壳翻进详情页，展示评论 / 收藏 / 转发数、发行公司、发行时间与专辑简介，下方是完整曲目列表
- **跳转收听**：每首歌右侧的「点击收听」直接跳转网易云 APP 对应歌曲页，未安装时回落网页版
- **长按移除**：长按专辑壳可把专辑从收藏馆移除

## 截图

<p align="center">
  <img src="docs/screenshots/shelf.jpg" width="30%" alt="收藏柜">
  <img src="docs/screenshots/detail.jpg" width="30%" alt="专辑详情">
  <img src="docs/screenshots/search.jpg" width="30%" alt="搜索收藏">
</p>

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | 原生 HTML / CSS / JS（无框架、无构建步骤） |
| 安卓壳 | [Capacitor](https://capacitorjs.com/) 6 + 自定义原生插件 |
| 接口 | 网易云音乐 Web 接口（免登录） |

## 项目结构

```
albumbox-app/
├── www/                      # 前端资源（直接就是 Capacitor 的 webDir）
│   ├── index.html
│   ├── css/app.css
│   └── js/app.js
├── android/                  # Capacitor 生成的安卓工程
│   └── app/src/main/java/com/albumbox/app/
│       ├── MainActivity.java
│       └── NetProxyPlugin.java   # 原生 HTTP 插件，绕过跨域
├── capacitor.config.json
└── package.json
```

## 它是怎么绕过跨域的

网易云接口**不带 CORS 响应头**，WebView 里直接 `fetch` 会被拦。本项目用两条路解决：

1. **在 App 内**：`NetProxyPlugin` 在 Android 原生层发起请求，带上 `User-Agent` 与 `Referer`，完全不受同源策略约束；封面图也由原生取回后转成 base64，避免 CDN 防盗链与混合内容问题。
2. **在浏览器内**：仓库外的开发服务（见下）负责 `/api/*` 反向代理并补上 CORS 头。

前端自动判断环境：`window.Capacitor.Plugins.NetProxy` 存在就走原生，否则走同源代理。

## 接口映射

| 应用内路径 | 实际请求 |
|---|---|
| `/api/search?type=10&s=<关键词>` | `music.163.com/api/search/get/web` |
| `/api/album/<id>` | `music.163.com/api/v1/album/<id>` |
| `/api/album/<id>/stats` | `music.163.com/api/album/detail/dynamic?id=<id>` |

统计口径：评论数取 `commentCount`、收藏数取 `subCount`、转发数取 `shareCount`。
（`likedCount` 在该接口上基本恒为 0，已弃用。）

## 构建 APK

### 环境

- JDK 17
- Android SDK（platform 34、build-tools 34.0.0）
- Node.js 18+

```bash
npm install
npx cap sync android
```

### ⚠️ ARM64 设备上的 aapt2 问题

在 **aarch64** 设备（如手机上的 proot 环境）上构建时，Google 发布的 `aapt2` 二进制只有 **x86-64** 版本，会报：

```
AAPT2 Daemon startup failed ... Exec format error
```

解决办法是用 [box64](https://github.com/ptitSeb/box64) 转译。先做一个包装脚本：

```bash
mkdir -p /opt/aapt2wrap
cat > /opt/aapt2wrap/aapt2 <<'WRAP'
#!/bin/bash
exec /usr/bin/box64 /opt/android-sdk/build-tools/34.0.0/aapt2 "$@"
WRAP
chmod +x /opt/aapt2wrap/aapt2
```

然后构建时指定它：

```bash
cd android
./gradlew :app:assembleDebug \
  -Pandroid.aapt2FromMavenOverride=/opt/aapt2wrap/aapt2
```

产物：`android/app/build/outputs/apk/debug/app-debug.apk`

> 输出中的 `unable to find library nftw` 之类告警可以忽略，aapt2 带 fallback 实现，功能正常。

### 国内网络加速

`android/build.gradle` 已配置阿里云 Maven 镜像，`gradle-wrapper.properties` 使用腾讯云 Gradle 镜像。

## 浏览器预览

安卓壳之外，前端也可直接在浏览器里跑，需要一个带代理的本地服务（未包含在本仓库中）。

只要保证 `/api/search`、`/api/album/<id>`、`/api/album/<id>/stats` 三个路径的响应结构与上表一致，并且带上 `Access-Control-Allow-Origin` 即可。

## 免责声明

- 本项目**与网易云音乐官方无关**，未获其授权。
- 所使用的接口为网易云 Web 端的**非公开接口**，随时可能变更、限流或失效。
- 仅用于**个人学习与技术研究**，请勿用于商业用途或大规模分发。
- 专辑封面、简介、曲目等元数据版权归网易云音乐及各唱片公司所有。
- 使用本项目产生的一切后果由使用者自行承担。

## License

[MIT](LICENSE)
