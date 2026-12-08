# 青柚校园墙 · Apple HIG × Liquid Glass 手机版

一款基于 **Apple HIG（Human Interface Guidelines）** 与 **Liquid Glass UI（WebGL2 凸透镜真折射 + 空闲停帧 + 液态透镜 Tabs + 弹簧物理）** 打造的零依赖多功能移动端校园墙，支持 **GitHub Pages 网页版（PWA）**、**安卓原生安装包（APK）** 与 **苹果原生安装包（IPA / iOS WebClip）** 三端同步发布。

## 在线体验与下载

- 🌐 **网页版 / 手机直访（GitHub Pages）**：https://lianyingxue37-coder.github.io/campus-wall-mobile/
- 📦 **安卓 APK & 苹果 IPA 安装包下载**：[GitHub Releases 最新版本](https://github.com/lianyingxue37-coder/campus-wall-mobile/releases/latest)

### 安装指引
- **安卓手机**：前往 Releases 下载 `CampusWall-Android.apk`，直接安装即可。
- **苹果 iPhone（免签名最简方式）**：使用 Safari 访问网页版并「添加到主屏幕」，或下载 Releases 中的 `CampusWall-iOS-WebClip.mobileconfig` 并在「设置 → 已下载描述文件」中安装，即刻拥有全屏原生桌面图标。
- **苹果 iPhone（原生 IPA）**：前往 Releases 下载 `CampusWall-iOS-Unsigned.ipa`，使用 AltStore / SideStore / Sideloadly / 爱思助手 / TrollStore 安装。

## 核心设计规范与功能

- **严格不叠玻璃（Apple HIG 铁律）**：Liquid Glass 仅用于悬浮控制层（顶部折叠导航岛、底部悬浮液态 Tab Bar、独立水滴发帖球、液态分段器、弹出 Sheet 顶栏）；内容卡片保持高对比度纯净实底。
- **WebGL2 真折射引擎**：边缘凸透镜折射 + RGB 微色散 + 1px 镜面内高光边，静止 1.2 秒自动停帧（0% GPU），自动响应 `prefers-reduced-motion` 无障碍降级。
- **多功能校园闭环**：表白墙、匿名树洞（随机花名 + 隔空抱抱）、失物招领、闲置二手集市、拼车与运动搭子（实时余座）、交互式校园投票、点对点校内私信、全校搜索与灵动岛即时反馈。

## 本地运行

```bash
node server.js
# 浏览器打开 http://127.0.0.1:18826/
```
