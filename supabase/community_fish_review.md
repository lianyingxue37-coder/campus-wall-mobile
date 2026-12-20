# 「蓝色大肥鱼」公开评论交审

基线为 v2.12.11（6f00515）。此功能目前只在本地验证。没有执行线上迁移、配置线上密钥、创建定时任务或部署服务。迁移默认关闭，既有 AI 对话、订阅和个人额度账本不变。

## 从同学的角度看

| 场景 | 预期行为 |
| --- | --- |
| 在公开非匿名帖子或其公开非匿名评论中写「@大肥鱼 请讲一下思路」 | 下次服务轮询时尝试回答。支持 @蓝色大肥鱼、全角 ＠、点击现有「回复」产生的前缀和「@大肥鱼怎么做」等紧接中文的写法。 |
| 只在评论中点名 | 以原帖为问题。带提问的点名只携带原帖和该条评论，不带楼里其他人的话。 |
| 互助学习提问、明确求助 | 默认等 600 秒。仅互助、失物分类进入主动判断。问号本身不触发。表白、树洞、投票、闲置、拼车、求搭子等不主动跟评。 |
| 另一个同学已评论，包括匿名留言 | 主动模式让位。为减少干扰，当前保守地把任何其他人留言当作有人回应。主动点名模式可继续使用。 |
| 我已解决、找回，或作者随后点名 | 跳过主动回复。领取任务和发布时都复查。删除点名评论时，对应该条的 AI 回复跟随删除。 |
| 公开帖的正文有「不要 AI 回答」或 meta.aiReplies 为 false | 整帖退出。另可使用现有屏蔽机制屏蔽机器人。仅好友、匿名、树洞、待审核、已删除内容均不入模型上下文。 |
| 生成中改为私密、撤回、转审核、修改正文 | 取消旧任务，旧凭据不能发布。正文变化或帖子失去公开资格时撤下旧 AI 回复。已经交给模型的文本无法通过删帖召回。 |

这是基于分类、文字信号和模型判断的有限辅助。短题、只发图片的问题、真实校园安排和具体个人情况可能不会得到回答。模型没有照片、私信、成绩、名单、校内实时数据或联网搜索能力，不能保证答复正确。

## 数据与保护

- 私有 schema 为 __campus_fish__。任务只引用原帖和点名评论，另存状态、时间、次数和租约。在领取时即时读取文本。数据库使用作者标识做限额，交给边缘函数的结果中去掉了该标识。
- 仅向模型发送模式、公开原帖正文、当前点名评论正文。会清除点名前缀，拦截明显的联系方式、链接、第三人提及及部分敏感表达。回复必须是结构正确且完整的 JSON，正文 2 至 240 字，另外检查站内敏感词。规则无法彻底识别姓名、间接身份描述或所有风险文本。
- 面向中学生。上线前请确认第三方模型处理说明、校内内容审核、退出与举报机制。建议首轮仅在测试环境用虚构内容开启点名，复核误判和费用后再开主动回复。
- 数据库中的 AI 身份固定为 __00000000-0000-4000-8000-00000000f157__，不对应可登录账号。评论标记 __is_ai__，跟评引用 __ai_reply_to__，显示「蓝色大肥鱼 · AI」。评论不能触发自己。服务端热榜排除 AI。
- 默认每个上海自然日全站最多领取 100 次，每位触发者 6 次，同帖 3 次。按领取计数，包含失败、重试和边缘拦截，删帖不返还预算。公共评论不占个人聊天额度，但实际请求会产生服务端模型用量。
- 单批最多 3 条，优先处理点名。数据库事务只完成领取和提交，模型请求在外部并行执行。租约 90 秒，上游暂时异常时 60 秒后可重试，最多两次领取。超过两小时不发布。重复提交不会重复写评论。网络中断导致结果未知时，过期重领可能再次请求模型。
- 在轮询时按批清理超过一天的任务，每次最多 200 条，并删除前天及更早的计数。停掉调度后清理也会暂停。不会自动删除普通帖子或私信。

## 前端交接

本次只改后端、SQL、测试与本说明。v2.12.11 原有评论框可直接输入名字，也可点击机器人下的回复。宣传片的评论使用本地测试数据，已标「预览」。

1. js/supabase-client.js 现有评论映射只保留作者、文本等字段。后续建议传递 is_ai 和 ai_reply_to，显示独立 AI 徽标、引用与屏蔽入口。不要用昵称推断身份。
2. js/app/feed.js 的 hotHeat 断网或 RPC 失败时按本地参与人数计算，需排除 is_ai。当前只有服务器的 campus_hot_posts 已排除 AI。
3. 建议在输入 @ 时显示可选补全，在发帖处说明可见范围与 AI 处理，提供 meta.aiReplies=false，保留纯文字退出方式。勿在未确认前自动高亮或提交点名。

## 本地复测

Node 22、pg 驱动、PostgreSQL 17。设置 CAMPUS_TEST_PG_BIN 指向包含 initdb、pg_ctl 等可执行文件的 bin 目录。测试自建临时回环数据库，不读取线上连接串。未配置时数据库测试会跳过，交审需核对 skipped 为 0。前端自检还需 playwright-core 和 Chrome 或 Edge。

~~~sh
node --test --test-concurrency=1 --test-reporter=spec tests/*.test.mjs tests/backend/*.test.mjs
npm run build:www
node tests/feedback-browser.mjs www
node tests/pwa-offline.mjs www
npm run build:www:native
~~~

## 获得发布确认后才执行的准备

1. 检查 community_integrity、social_integrity、hot_posts 及其基础表和权限已存在。如果还要合并其他分支，保证此迁移晚于重建评论守卫和热榜的脚本。先在隔离环境验证 supabase/community_fish_migration.sql，默认启用值为 false。既有帖子不回填，新评论仍可点名。
2. 准备两枚彼此独立且不同于模型密钥的随机高熵凭据，建议各自取 32 个随机字节后转为 64 个十六进制字符。触发凭据仅放入受信任的调度器和边缘密钥管理，RPC 凭据仅交给边缘，数据库只配置其 UTF-8 字节的 SHA-256 摘要。禁止放在前端、仓库、固定网址、控制台输出和日志。
3. 在支持 Pages Functions 的服务端部署 functions/api/ai/community.js，受信任调度器对同源路径 /api/ai/community 发出 POST，Authorization 请求头使用 Bearer 加触发凭据。请求正文不参与选帖。不要在 GitHub Pages 上调度。其他平台须先验证其运行时及路由适配。只需要一条定时调用链。
4. 全站 campus_settings 中 ai_config.enabled 必须明确为布尔 true。新开关须单独开启。配置示例以参数化 SQL 表示，$1 为摘要的 64 位十六进制文本，示例先保持关闭。不要直接把含占位符的语句粘到线上。
5. 建议先手工用受保护的测试调度器验证 401、空队列和点名，再按需每分钟触发一次。轮询间隔和积压会带来额外延迟，十分钟是最早的主动领取时间。对外只返回总数与状态，监控 401、502、503、失败数、积压和日预算。禁止把正文写进监控。

| 边缘设置 | 内容 |
| --- | --- |
| CAMPUS_FISH_TRIGGER_SECRET | 仅调度器持有的触发凭据，至少 32 字符 |
| CAMPUS_FISH_RPC_SECRET | 仅边缘持有的 RPC 凭据，至少 32 字符 |
| SUPABASE_UPSTREAM_URL | 实际上游 HTTPS 根域，不带 API 路径 |
| SUPABASE_ANON_KEY | 具备 anon 角色的现有项目凭据，无需 service_role |
| DEEPSEEK_API_KEY | 已获准使用的服务端模型凭据 |
| CAMPUS_FISH_MODEL | 可选，默认 deepseek-flash，使用 JSON 输出，关闭思考模式 |

~~~sql
-- 通过可绑定参数的管理客户端设置。$1 只传摘要。
update campus_fish.config
set worker_hash = decode($1, 'hex'), enabled = false, mentions = true, proactive = false
where id=1;

-- 以下两步仅用于通过审批的环境。分开执行和验收。
-- update campus_fish.config set enabled = true where id=1;
-- update campus_fish.config set proactive = true, wait_seconds = 600 where id=1;
~~~

调度可使用已受信任的后端服务，或参照 [Supabase 调度与 Vault 的官方示例](https://supabase.com/docs/guides/functions/schedule-functions)。应只允许发往确认过的固定域名，限制读取 Vault 与网络队列的角色。当前没有自动创建调度的脚本。模型协议见 [DeepSeek 调用说明](https://api-docs.deepseek.com/zh-cn/) 和 [JSON 模式](https://api-docs.deepseek.com/zh-cn/guides/json_mode/)。

## 只读核对与停用

~~~sql
select enabled, mentions, proactive, wait_seconds, calls_per_day, calls_per_person,
       worker_hash is not null as rpc_digest_present
from campus_fish.config where id=1;

select mode, state, count(*) as jobs,
       count(*) filter (where due_at < now() and state='waiting') as due_now
from campus_fish.jobs group by mode, state order by mode, state;

select day, used from campus_fish.budget where scope='all' order by day desc;
~~~

- 暂停主动回复可将 campus_fish.config 的 proactive 设为 false。停止全部公开回复可将 enabled 设为 false。切换时对应的排队中和处理中的任务都会作废，重新开启不会补发。全站 AI 总开关也会在领取和发布前核对，但维护时请直接关闭专用开关。
- 彻底回退时先关专用开关，停调度，确认在途请求结束，再于已批准的环境运行 supabase/rollback/community_fish_rollback.sql。撤去边缘入口并轮换相关密钥。脚本保留历史标识、来源引用、热榜排除逻辑及非公开任务表，清空专用配置中的摘要，恢复原评论守卫。已发布 AI 评论不自动批量删除。
