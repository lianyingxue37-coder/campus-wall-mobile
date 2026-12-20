# 校园墙后端接口交接

基线为 v2.12.10（ccd2f38）。本文记录本地交审版本。五份增量 SQL 尚未在生产库执行，使用这些接口前请确认对应迁移已安装。所有客户端调用都沿用现有 Supabase 会话，账号由数据库读取，不接收客户端指定的“当前用户”。

## 客户端接入清单

| 原审查编号 | 服务端提供的能力 | 客户端需要处理 |
|---|---|---|
| 27、12 | 下单、继续付款、超时、申报和到账状态 | 同一套餐换渠道前先核对旧单。已付不要取消。切号清空旧卡片、计时器和未完成请求 |
| 9、5 | 可见帖子分页、搜索、单帖直达、账号收藏和个人足迹 | 别从首页 60 条推断旧帖已删除。收藏读取服务端字段，切号后清理旧状态 |
| 21 | 帖主可读最后一次有效点赞的时间。评论已有真实时间 | 评论保留原始时间排序，点赞旧记录时间为空时不编造时间 |
| 10 | 独立会话列表、未读数、历史消息、读到指定消息 | 红点用全部未读，不再从最近 260 条或当前一页计算 |
| 16、20 | 活动人数和类型校验，可选的真实投票截止时刻 | 发布使用下述输入。满员与本人能否退出分开显示。限时投票仍需产品确认 |

以下函数均可按现有 RPC 方式向 `/rest/v1/rpc/<函数名>` 发 POST 请求。未填的可选参数应省略。下一页用响应中原始时间字符串和对应 ID 一起传，不能用经过 JavaScript Date 四舍五入的时间。换账号、切范围、改搜索词时清空旧游标。

### 付款

- `campus_pay_order_create(p_plan_id, p_channel)` 沿用原参数，渠道为 `wechat`、`alipay`、`afdian`。同账号同套餐同渠道的有效订单可重入，金额、订单号和截止时间保持不变。换渠道、已过期、已申报、套餐或配置变更时，不能用新请求改写旧单。
- **继续付款和从外部付款页返回时**，用 `campus_pay_order_state(p_order_id)` 查询本人的指定订单。此操作不下单、不续期。结果保留原有 `status`、`id`、`code`、`amount`、`channel`、`plan_id`、`expires_at` 等字段，另带 `server_time`、`payment_state`、`can_pay`、`can_claim`、`can_cancel`。直接读取订单表不会带这些计算字段。
- 只有 `payable` 返回当前渠道的 `qr_image` 或 `pay_url`。倒计时根据 `expires_at` 和 `server_time` 计算。切号后应忽略旧请求，即使旧请求成功也不要显示旧卡片。
- `campus_pay_order_claim(p_order_id,p_note)` 首次申报保存备注，重复申报保留第一次备注并返回 `already_claimed: true`，不会重复发通知。申报不能直接开通会员。取消仍用 `campus_pay_order_cancel(p_order_id)`。

| payment_state | 客户端行为 |
|---|---|
| payable | 可以继续该单或在确认未付后取消 |
| expired、unavailable | 收起旧链接和收款码。未付可取消再建，已付款仍可查账和申报 |
| claimed | 等待核对，保留查询，不能换渠道或取消 |
| paid | 停止轮询并刷新权益 |
| cancelled、rejected | 停止付款。已实际扣款时联系管理员核对 |

爱发电保留原有查单和匹配规则。补查失败允许重试，返回的订单列表格式不正确时报告失败。未新增金额兜底核销。已超时但仍开放的爱发电单可以收到迟到的有效回执，取消后的到账仍由管理员核对。

### 动态、搜索与收藏

`campus_feed_page` 返回帖子对象数组，每条都由 `campus_post_public_json(p)`（热榜迁移里的共享遮罩）生成，再加本人的 `bookmarked` 和 `last_like_at`。旧接口仍返回最新 60 条。所有范围按发帖时间、帖子 ID 倒序，先过滤可见性再分页。

| 参数 | 说明 |
|---|---|
| p_limit | 默认 30，允许 1 至 60 |
| p_before_at、p_before_id | 首次省略，下页传最后一帖的 created_at、id。返回条数少于请求数量时停止 |
| p_scope | all、mine、saved、liked、reported、commented。默认 all，个人范围要求登录 |
| p_query | 可省略。按字面子串搜索正文、公开作者或匿名占位名、显示学校、标签、物品名、地点、起终点和对象。百分号和下划线按原字符处理 |
| p_post_id | 可选的精确帖子编号。通常直达用下面的单帖函数 |

- `campus_post_by_id(p_post)` 返回一条可见帖子，已删除、审核中、被屏蔽、无权访问或不存在时都返回空结果。私有图片仍使用已有签名流程。
- `campus_set_bookmark(p_post,p_enabled)` 传希望达到的布尔状态，可原样重试。响应为 `{id, bookmarked}`。收藏只存账号、帖子编号和收藏时间。隐藏后可以取消自己的收藏，不返回帖子内容。
- 新端不要把 `bookmarked` 强制写成 false，也不要用旧缓存覆盖当次响应。原设备混合缓存没有可靠账号归属，不自动导入。解除好友关系后对应的收藏内容不可读，关系恢复后仍可读取尚存的收藏。
- `last_like_at` 仅返回给帖主，取其他未被本人屏蔽用户的现存点赞中最近一次可知的时间，未知为 null。评论用 `campus_comments[].created_at`。帖子里的 `private:` 对象标记仍走原有权限校验。

### 私信

- `campus_inbox_page(p_limit,p_before_at,p_before_id)` 返回 `{unread_total, has_more, items}`。每项含 `peer_id`、`unread_count`、`last_message`，下页游标取最后一项的 `last_message.created_at` 和 `last_message.id`。默认 30 个会话。总未读包含未加载页，不包含本人屏蔽的会话。
- `campus_message_page(p_peer,p_limit,p_before_at,p_before_id)` 返回该联系人的双向历史，最新在前，默认 40 条。下页传本页最旧消息的原始时间和 ID。两种接口的每页数量为 1 至 100。历史按消息 ID 去重后再按时间正序展示，保留自己的待重试消息。
- `campus_mark_read_through(p_peer,p_message)` 在消息实际展示后，传联系人 ID 和本会话最新已展示消息 ID，返回本次标记的条数。重复调用可返回 0，后来到达的更新消息仍为未读。
- 三个接口均使用调用者权限，保留原表的行级权限。本人屏蔽某联系人后，读接口不返回该会话，解除屏蔽后可继续使用。旧接口没有被移除。

### 活动与投票

- 发帖仍走原有路径。活动使用 `type = carpool`，`meta.carpoolKind` 可为“拼车出行”或“运动搭子”。新输入 `meta.capacity` 和 `meta.initialSeats` 都是数字整数，初始人数包含发起人。容量暂取 2 至 100，初始人数为 1 至容量。旧客户端没有这两个输入时，仍为 1/4。
- 读取使用 `meta.totalSeats` 和 `meta.takenSeats`，这两个输出不能用来设定初始计数。加入和退出沿用 `campus_post_action`。人数达到容量即满员，已加入成员仍能退出，发起人的初始人数不受普通退出操作影响。
- 投票默认不设截止。**在决定启用限时投票前无需传入新字段。** 若启用，提交 `meta.endsAt`，使用带时区的未来 ISO 时间，例如 `2030-06-10T18:00:00+08:00`。以 `poll_ends_at` 为核准时间，空值表示未设截止。原有“剩 3 天”文字不参与服务端判断，不回填历史截止时间。超时新增投票被拒，已投用户同一操作重试不会加票。

## 数据库依赖和回退

基线应已含社区、社交、支付和 AI 完整性迁移。要验证月卡角色扮演还需 v2.12.9 的角色扮演脚本。已有线上环境是否具备这些条件仍待核实。以下是本地测试顺序，所有脚本均在事务内执行，并已测试重复安装。

| 顺序 | 增量文件 | 对应回退文件 |
|---|---|---|
| 1 | payment_order_lifecycle_migration.sql | rollback/payment_order_lifecycle_rollback.sql |
| 2 | ai_reservation_attempt_migration.sql | rollback/ai_reservation_attempt_rollback.sql |
| 3 | community_discovery_migration.sql（要求先有 hot_posts_migration.sql 的共享遮罩） | rollback/community_discovery_rollback.sql |
| 4 | message_paging_migration.sql | rollback/message_paging_rollback.sql |
| 5 | activity_rules_migration.sql | rollback/activity_rules_rollback.sql |
| 6 | v2_15_2_mute_guard_migration.sql（v2.15.2：禁言的人也不能改话题和显示字段；已跑过 v2_13_moderation 的库才需要） | rollback/v2_15_2_mute_guard_rollback.sql |
| 7 | ai_pending_reservations_migration.sql（v2.15.2：体验卡查未结算请求的索引。用 `create index concurrently`，**单独执行、不要包在事务里**） | rollback/ai_pending_reservations_rollback.sql（同样单独执行） |
| 8 | community_fish_migration.sql（v2.15.2：大肥鱼公开助答，装上后默认关闭；要求先有楼中楼 v2_13_threads 和 four_schools_hot_patch。开启步骤见 community_fish_review.md） | rollback/community_fish_rollback.sql |

- 不要在这些增量之后重跑旧脚本覆盖同名函数。社区和私信脚本包含普通索引创建，大表应先在测试库检查耗时和写入等待。
- 先准备数据库，再更新依赖方。回退时先让依赖方停用新接口，再逆序执行回退文件。保留已发权益、付款流水、聊天、收藏、尝试编号与真实时间。如果已有带截止时间的投票，活动回退会保留截止检查，避免已截止的投票重开。
- AI 客户端请求参数不变。边缘函数为每次预留独立生成尝试编号。预留响应丢失且模型尚未调用时，仅可按相同用户、请求和尝试编号释放未结算额度。取消先到的情况，数据库会记录这三个编号和时间，拒绝迟到的同一次预留。每次新增此类记录时，最多清理 100 条超过一天的旧标记。
- 新接口只在明确收到 [PostgREST 记录的缺失函数错误 PGRST202](https://docs.postgrest.org/en/stable/references/errors.html) 和 HTTP 404 时回退。若运行环境无法生成 UUID，沿用客户端的合法请求编号直接走旧接口，缺少编号则停止。旧接口不支持按尝试编号释放。如果预留和补偿服务持续不可达，仍需核对未结算记录。
- 保留既有边缘密钥和数据库摘要机制，无需新增客户端密钥。未处理历史公开桶附件，未执行线上 SQL 或真实交易。

## 本地复测

已有边缘测试可用 Node 22 直接运行。数据库集成测试需要独立的 PostgreSQL 17 工具目录和 Node 的 pg 包。下面的 PowerShell 示例仅在 Windows x64 的临时目录安装测试依赖。运行位置为项目根目录。

```powershell
node --test tests/ai-chat.test.mjs tests/afdian.test.mjs
$tools = Join-Path ([System.IO.Path]::GetTempPath()) ("campus-pg-tools-" + [guid]::NewGuid())
npm.cmd install --prefix $tools --ignore-scripts --no-fund --no-audit --no-save --package-lock=false pg@8.23.1 @embedded-postgres/windows-x64@17.12.0-beta.19
$env:NODE_PATH = Join-Path $tools 'node_modules'
$env:CAMPUS_TEST_PG_BIN = Join-Path $tools 'node_modules\@embedded-postgres\windows-x64\native\bin'
$cases = Get-ChildItem -Path tests/backend/*.test.mjs -File | Select-Object -ExpandProperty FullName
node --test --test-concurrency=1 @cases
```

测试会创建全新的临时数据库，只监听本机随机端口。Supabase 登录、存储和外部服务使用本地替身，表、权限、触发器、函数和并发事务实际在 PostgreSQL 中执行。没有指定 `CAMPUS_TEST_PG_BIN` 时会明确跳过数据库集成测试，复核时应确认跳过项为零。
