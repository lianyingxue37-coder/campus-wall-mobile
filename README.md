# 青柚校园墙 · Apple HIG × Liquid Glass 手机版

一款基于 **Apple HIG（Human Interface Guidelines）** 与 **Liquid Glass UI（WebGL2 凸透镜真折射 + 空闲停帧 + 液态透镜 Tabs + 弹簧物理）** 打造的零依赖多功能移动端校园墙，支持 **GitHub Pages 网页版（PWA）** 与 **安卓 APK（固定 Keystore 签名 CI）**。

## 在线体验与安装

- 🌐 **网页版 / 手机直访（GitHub Pages）**：https://lianyingxue37-coder.github.io/campus-wall-mobile/
- 📦 **安装包下载**：[GitHub Releases 最新版本](https://github.com/lianyingxue37-coder/campus-wall-mobile/releases/latest)

### 安装指引
- **苹果 iPhone（推荐 PWA 原生全屏）**：用 Safari 打开上方网页链接 → 点击底部「分享」→ 选择 **「添加到主屏幕」**。无需电脑、无「未验证描述文件」红字警告，并已完整适配 `env(safe-area-inset-bottom)` 底部安全区与离线缓存。
- **安卓手机**：前往 Releases 下载最新 `.apk` 直接安装即可。

### 生产发布必配：固定 Android Keystore 签名
为确保后续版本（`v1.0.1` → `v1.0.2`）可直接覆盖升级且保留用户本地数据，请在本地执行脚本生成永久 Keystore（**严禁提交到仓库**）：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\generate-android-keystore.ps1
```

随后在 GitHub 仓库 `Settings -> Secrets and variables -> Actions` 中配置 4 个 Secrets：
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASS`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASS`

配置完成后，推送语义化版本号标签（如 `git tag v1.0.2 && git push origin v1.0.2`，请勿覆盖旧标签）即可自动构建带递增 `versionCode` 的正式签名版 `CampusWall-Android.apk`。

## 性能策略
- **移动端 / 触屏设备**：默认采用 **CSS 轻量档**，避免 Safari 回弹滚动与中低端安卓 WebView 下 WebGL2 掉帧或上下文丢失；可在「我的 → 光学实验室」中按需手动开启 WebGL2 折射。
- **桌面端预览**：默认开启 WebGL2 真折射旗舰档（静止 1.2s 自动停帧 0% GPU，自动降级 `prefers-reduced-motion` 与 `webglcontextlost`）。
