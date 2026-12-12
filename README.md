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

## 代码结构（主应用 `app.html`）

主应用逻辑按功能拆在 `js/app/` 下，没有打包步骤：这些文件按 `app.html` 里的顺序作为普通 `<script>` 加载，共享同一个全局作用域，一个文件顶层声明的函数和常量在其他文件里可以直接用。

| 文件 | 内容 |
| --- | --- |
| `core.js` | 运行环境、`appState` 本地状态与默认偏好、称号目录、震动光效、`ui` / `social` 运行时状态、用户资料解析、DOM 引用、`esc` / `save` |
| `shell.js` | 轻提示、外观偏好、底部 Tab、一级 / 二级页面栈、右滑返回、下拉刷新 |
| `motion.js` | iOS 式动效：纸飞机起飞、发送失败轻摇、数字滚动、投票条生长、长按预览菜单 |
| `navigation.js` | 返回上一级：安卓系统返回、浏览器返回、左边缘右滑逐级退回；点帖子卡片空白处进详情 |
| `live-list.js` | 列表局部刷新：后台同步只替换变了的帖子 / 会话 / 通知；别人的新帖在顶部提示「N 条新动态」 |
| `notifications.js` | X 风格通知汇总与通知详情 |
| `feed.js` | 首页信息流、帖子卡片、全校搜索 |
| `tabs.js` | 集市、消息、我的 三个标签页 |
| `compose.js` | 发帖草稿、发帖表单与提交 |
| `posts.js` | 帖子详情、评论、编辑、举报、帖子操作（`handleAction`） |
| `social.js` | 私信、用户主页、转发、好友与黑名单 |
| `account.js` | 登录注册、编辑资料、头像与称号 |
| `settings.js` | 设置中心与个性化偏好 |
| `ai-chat.js` / `ai-subscription.js` | 「蓝色大肥鱼」聊天 / 扫码订阅 |
| `alerts.js` | 新消息横幅、提示音震动、系统通知栏 |
| `sync.js` | 云端同步、公告、版本更新提示 |
| `game.js` | 《断链》跳转桥 |
| `events.js` | `bindEvents` 与应用内点击分发表 `PHONE_CLICK_HANDLERS` |
| `main.js` | 启动入口 `init()`，必须最后加载 |

改动约定：
- 顶层名称在所有文件之间不能重名；文件加载时就执行的顶层代码，只能用到已经加载过的文件里的名称。
- 新增应用内点击处理：写在对应功能文件里，形如 `function handleXxxClick(e) { if (命中) { …; return true; } return false; }`，再按需要的优先级加进 `events.js` 的 `PHONE_CLICK_HANDLERS`。
- 新增 `js/app/` 文件时，同时加进 `app.html` 的 script 列表和 `sw.js` 的 `ASSETS`，发版改版本号时这些 `?v=` 也要一起改。

## v2.12.4 上架前检查（社区和私信）

这一版只包含社区和私信的权限收紧。支付和 AI 的改动放在 v2.12.5，这一版的边缘函数和收款后台与 v2.12.3 相同。

1. 备份数据库，然后在已有的 v2.12.3 数据库上依次运行 `community_integrity_migration.sql`、`social_integrity_migration.sql`。新版网页、后台和安装包使用新的数据库接口，旧版直接读取帖子、评论和资料的接口会被新权限拦下，所以要在同一个发布窗口里打开强制更新（后台「版本发布」把最低版本设为 2.12.4）。先等三处网页都部署完成再打开，否则旧网页刷新后拿到的还是旧代码。
2. 需要回退时，先关掉强制更新，再依次运行 `supabase/rollback/social_integrity_rollback.sql`、`supabase/rollback/community_integrity_rollback.sql`，把策略和授权恢复到 v2.12.3。迁移后写入的互动、拉黑和举报记录会保留在新表里，旧版不使用它们。
3. 盘点历史匿名帖和好友帖使用的公开桶图片。新版动态不会返回这些历史公开附件，但公开桶 `campus-media` 里的文件仍然任何人都能列出和读取。按业务需要用 Storage API 迁移到私有桶，或者从公开桶删除。新私有对象使用 `<帖子 UUID>/<文件 UUID>.jpg`，数据库记录使用 `private:` 前缀。
4. 对已有订阅权益和置顶记录做一次核对。新规则限制后续写入，历史授权记录可能来自旧权限路径。已有点赞、投票、拼车数会保留。旧版本没有逐用户互动记录，无法恢复历史投票人或拼车参与者。旧端只保存在本机的黑名单需要用户在新版重新设置，之后由服务端跨设备同步。
5. 在预发布环境验证游客、普通账号、好友和管理员的读写范围，实际走一遍图片访问、发布失败重试和私信重试。用签好的 Android 包和计划发布的 iOS 安装方式验一次登录、升级和通知送达。

## v2.12.5 上架前检查（支付和 AI）

这一版在 v2.12.4 之上换掉 AI 额度记账，并把自动收款从「收款手机读通知」改成爱发电。改动主要在数据库和边缘函数，前端改了订阅页的付款方式和管理后台的收款设置。最低版本可以保持 2.12.4，不用强制更新。

1. 给 Cloudflare 和 EdgeOne 两处边缘环境配置同一个高熵 `CAMPUS_AI_LEDGER_SECRET`，在数据库私有配置表 `campus_ai_ledger_config` 写入 `id = 1` 与该密钥的 SHA-256 二进制摘要（在本机算好摘要，SQL 里只出现摘要）。AI 记账和爱发电到账都用这个密钥。旧版 `chat.js` 不读这个变量，可以提前配好。
2. 在爱发电开发者后台（afdian.com/dashboard/dev）找到 `user_id` 和 API Token，配成两处边缘环境的 `AFDIAN_USER_ID`、`AFDIAN_TOKEN`。不要写进代码，也不要发到聊天里。在爱发电建和校园墙套餐同价的方案（默认周卡 2 元、半月卡 5 元、月卡 9 元），把每个方案的付款链接填到管理后台「爱发电自动到账」。
3. 上线顺序：运行 `payment_ai_integrity_migration.sql`，写入摘要，推送 main 并等两处边缘函数部署完成；在后台点「检查连接」；在爱发电开发者后台填 Webhook 地址 `https://campus-wall-mobile.pages.dev/api/pay/afdian`（爱发电保存时发的测试推送会被确认并忽略）；最后在后台打开爱发电开关并保存。迁移会收回旧函数 `campus_ai_record_tokens` 和 `campus_pay_auto_verify` 的调用权限，删掉手机通知记账函数，`/api/pay/auto-callback` 也随这一版下线，收款手机上的 MacroDroid 转发规则可以停掉。
4. 到账规则：爱发电的推送没有签名，边缘函数只取推送里的订单号，再用带签名的查订单接口取回订单。订单号（留言里的 6 位数字，或爱发电支持时的 `custom_order_id`）和金额都对上一个待付款的爱发电订单才自动开通，订单过期后到账也会开通。没填订单号、金额不对或订单已取消的到账记在后台「最近到账记录」，由站长在订单队列里手动确认。同一个爱发电订单号只处理一次。推送没到时，同学点「我已付款，查询到账」或从爱发电回到页面时，会补查爱发电最近 50 笔订单。
5. 用真机各付一笔：手机支付宝、手机微信、电脑微信扫码、电脑支付宝扫码。爱发电的说明里提到，手机上从相册扫码付微信会提示「不支持商户」，要把链接复制到微信里打开或用爱发电 App，所以安卓安装包和手机浏览器里能否直接拉起微信要实测。确认留言里填了订单号的能自动开通，再付一笔不填订单号的，确认会进人工核对。链接里带的 `remark`、`custom_order_id` 参数爱发电没有文档说明，页面是否自动带上订单号以实测为准。
6. 爱发电开关关闭时，前台退回收款码付款，全部由站长人工核对，不再自动核销。
7. 用测试账号检查 AI 字符预算、实际用量结算、无输出退款和中途停止后的估算结算。本地可用 `node --test tests/ai-chat.test.mjs tests/afdian.test.mjs` 回归 AI 记账和爱发电接口。边缘函数在运行时缺少 `AbortSignal.any`、`AbortSignal.timeout` 或 `request.signal` 时会退回手写实现。
8. 需要回退时，先在后台关掉爱发电开关，运行 `supabase/rollback/payment_ai_integrity_rollback.sql`，再把 main 回退到 v2.12.4。回退期间爱发电的推送会失败；重新升级后同学点「查询到账」可以补记，或由站长按爱发电订单手动确认。
