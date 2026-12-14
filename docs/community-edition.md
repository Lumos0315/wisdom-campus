# WisdomCampus 社区版部署与使用文档

本文对应 `index.html`、`js/community-config.js`、`js/community.js`、`js/shell.js`、`js/ask.js` 和 `supabase/community-schema.sql` 中的社区模块，覆盖本地演示与可选的 Supabase 多人模式。（历史提示：本文最初编写时把广场/问答界面归在 `js/community-app.js`；排查后发现该文件从未被 `index.html` 加载，真正运行的界面实现在 `js/shell.js` + `js/ask.js` 里，`js/community-app.js` 已作为死代码删除。）

> **验证边界**：本文依据当前源码编写。编写时**没有在真实 Supabase 项目中执行 `community-schema.sql`**，也没有完成真实匿名登录、RLS 或跨用户端到端验证。下文的 Supabase 步骤是部署操作说明，不是已执行结果。社区模块已提供可选接入路径，并针对角色提权、直接改状态、举报字段和审核审计做了 SQL/客户端加固；这些加固仍须在目标项目实际验证。

## 1. 功能清单

| 功能 | 当前实现 |
| --- | --- |
| 通用校园广场 | 浏览已发布问题，按关键词、赛道、空间筛选，按最新、回答最多、最有用的答案排序 |
| 提问 | 标题 5–120 字、描述 10–4000 字；赛道为学习科研、校园生活、社会公益；最多 6 个标签；可发布到通用广场或指定学校空间 |
| 问题详情 | 查看问题、回答、来源/亲测说明、浏览数与有用数；可将问题带回首页 AI 输入框 |
| 提交回答 | 方法摘要 10–1000 字、1–12 条具体步骤、可选来源/亲测说明（最多 1000 字） |
| 互动 | 对答案切换“有用”、提问者采纳最佳答案、举报问题或回答 |
| 内容撤回 | 作者可撤回自己的问题或答案；撤回后不再出现在公开列表中 |
| 学校空间 | 查看、搜索学校空间及公开问题数；演示模式内置 6 所演示学校，Supabase 模式从 `schools` 表读取 |
| 审核台 | 查看待处理举报，隐藏内容或保留内容；演示模式可直接体验，Supabase 模式依赖 RLS 限制为 moderator/admin |
| 社区统计 | 广场显示公开问题、解决方法、学校空间数量和当前模式 |
| 安全与隐私 | 提交前执行本地安全规则和常见 PII 脱敏；危机或健康诊断相关内容会被拒绝进入社区公开广场 |

边界说明：

- 社区模块的本机百科、心情、公益等“我的”数据仍使用原来的本机存储，**不会随社区模式切换而同步到 Supabase**。
- AI 意图理解由独立的 `js/ai-config.js` 控制；社区模式为 `demo` 并不代表整个页面一定不联网。配置 AI Key 后，AI 功能仍会请求智谱 API；点击外部来源链接也需要网络。
- 自动脱敏和安全规则是前端最佳努力，不是内容安全认证，也不能识别所有间接身份或危机表达。

## 2. 本地 demo 模式运行

### 2.1 默认配置

`js/community-config.js` 默认值为：

```js
window.WC_COMMUNITY_MODE = 'demo';
window.WC_SUPABASE_URL = '';
window.WC_SUPABASE_ANON_KEY = '';
```

`demo` 模式不需要 npm、构建、账号、Supabase 或社区后端。

### 2.2 运行步骤

1. 进入项目根目录 `WisdomCampus/`。
2. 直接用现代浏览器打开 `index.html`，或使用静态服务器。推荐使用静态服务器，以便排除浏览器对本地文件存储的限制：

   ```bash
   python -m http.server 8000
   ```

3. 访问 `http://127.0.0.1:8000`。
4. 进入“经验广场”，可浏览演示数据、提问、提交回答、点赞、采纳、举报，并在页脚进入“审核台”体验隐藏/保留内容。
5. 停止服务器时，在终端按 `Ctrl+C`。

### 2.3 演示数据与存储

- 社区演示数据保存在当前浏览器的 `localStorage`，键名为 `wisdom-campus-community-v1`。
- 首次使用会生成 6 所演示学校、7 条演示问题和 6 条演示回答；这些内容是固定示例，不代表真实用户或真实学校数据。
- 当前演示身份是 `local-user`，显示名为“校园体验者”。同一浏览器中的提问、回答、投票和举报都属于这个身份。
- 演示数据不会上传到其他设备。更换浏览器、浏览器配置或清除站点数据后，演示进度可能丢失。
- 需要重置社区演示数据时，可在浏览器开发者工具中删除上述 `localStorage` 键，然后刷新页面。此操作只影响当前浏览器。
- 顶部显示“社区演示模式”，广场底部也会明确提示数据仅保存在此浏览器。

## 3. Supabase 多人模式配置

### 3.1 前置条件

- 一个 Supabase 项目，以及可访问其 Dashboard 和 SQL Editor 的账号。
- 项目 URL 和 **anon public key**。前端只需要 anon key，**绝不要填入 `service_role` key 或数据库密码**。
- 一个通过 HTTP/HTTPS 提供静态文件的服务器。正式环境应使用 HTTPS。
- 用于验证的两个独立浏览器配置，确保获得两个不同的匿名用户。

### 3.2 启用 Anonymous Sign-ins

1. 打开 Supabase Dashboard，进入目标项目的 **Authentication**。
2. 在 **Providers** 中找到 **Anonymous Sign-ins** 并启用。
3. 保存设置。
4. 社区客户端首次调用需要鉴权的社区数据请求（包括进入广场读取学校列表）时，会调用 `/auth/v1/signup` 创建匿名用户，并触发 `handle_new_user` 在 `public.profiles` 中建立对应资料。
5. 配置完成后，可在 **Authentication → Users** 中确认出现了匿名用户。不要仅在页面顶部看到“社区在线模式”就认定匿名登录已经成功；还需实际提交内容验证。

### 3.3 执行 community-schema.sql

1. 在 Supabase Dashboard 打开 **SQL Editor**。
2. 完整打开项目中的 `supabase/community-schema.sql`，将全部内容粘贴到编辑器中。
3. 在执行前检查目标项目、备份需求和已有对象。脚本会创建表、索引、函数、触发器和 RLS 策略，并插入 6 所演示学校；其中策略和部分触发器使用 `drop ... if exists` 后重建。
4. 确认无误后执行，并检查 SQL Editor 的错误与结果。
5. 在 Table Editor 中核对 `schools`、`profiles`、`questions`、`answers`、`votes`、`reports`、`moderation_actions` 是否创建。
6. 用数据库管理员身份检查 RLS 是否已启用，并按下文进行普通用户、审核员和未登录访问测试。

注意：

- `create table if not exists` **不会把已有表自动升级为新结构**。如果项目里已有同名表，必须先比对字段、约束、函数和权限，不能直接假设重复执行即可完成迁移。
- 脚本只插入演示学校，**不会插入演示问题或演示回答**。真实模式首次打开时，广场内容来自数据库已有数据。
- 脚本没有显式事务和回滚迁移；部分语句失败时可能留下不完整状态。应先在测试项目验证，并安排备份和维护窗口。
- 本文没有在真实 Supabase 项目执行该脚本，部署者必须自行执行并记录结果。

### 3.3.1 增量迁移（v4 必读）

已运行过 `community-schema.sql` 的线上库，**不要重跑它**：脚本里的
`enforce_question_insert`、`enforce_answer_insert`、`protect_profile_privileges`
会覆盖回旧版，并重新整表授权 `questions`，把匿名和声望修复回滚。

v4 需要按顺序执行两份增量脚本：

1. `supabase/migration-identity-reputation.sql`
   - 提问方强制匿名、回答署名强制取 `profiles.display_name`；
   - 禁止自赞、自采纳，换采纳对象先扣旧作者再给新作者；
   - `questions.author_id` 列级撤销 select，改用 `list_my_question_ids()`；
   - 按历史投票/采纳回填一次 `profiles.reputation`（`greatest` 幂等写入）。
2. `supabase/migration-marketplace-chat.sql`
   - `questions.kind`（`qa` / `trade` / `team` / `chitchat`）；
   - `get_post_author()`：只对非匿名集市帖子返回作者 id，问答返回 null；
   - `friend_requests`、`conversations`、`messages`、`blocked_users` 表与 RLS；
   - 好友/私聊/拉黑 RPC：好友申请每小时 20 次、私聊每分钟 20 条、拉黑后禁止发消息，私聊含危机内容兜底。
3. `supabase/migration-search.sql`
   - `search_questions(p_query, p_limit)`：按标题/正文/标签返回已发布问答，供"相似问题检索"使用；
   - 依赖 `questions.kind`，必须在第 2 步之后执行；数据量变大后可换成 pg_trgm/全文索引。

部署窗口：现网 v2 前端仍用 `select=*`，identity 执行列级撤权后会立刻读不到 `questions`；
而 v4 又依赖 `kind` 和新表。因此两份 SQL 与 v4 静态文件必须在同一维护窗口内完成，
或先发“显式列、不依赖 kind”的兼容版，再执行迁移，最后发 v4。详见 `DEPLOY.md`。

### 3.4 设置审核员（可选）

匿名用户注册后默认角色为 `member`。完成匿名登录并确认其 `auth.users.id` 后，可由数据库管理员在 SQL Editor 中提升受信任账号，例如：

```sql
update public.profiles
set role = 'moderator'
where id = '<受信任用户的 auth.users UUID>';
```

将占位符替换为真实 UUID。正式环境应记录提拔、降级和删除账号的操作。角色由 `protect_profile_privileges` 触发器保护；声望不再由触发器拦截，而是通过列级 `grant/revoke` 禁止普通用户直写，只能由 `toggle_vote`、`accept_answer` 等 security definer RPC 更新。仍须用普通账号实际验证无法自我提权或直接改声望。

### 3.5 填写 community-config.js

修改 `js/community-config.js`：

```js
window.WC_COMMUNITY_MODE = 'supabase';
window.WC_SUPABASE_URL = 'https://<project-ref>.supabase.co';
window.WC_SUPABASE_ANON_KEY = '<anon public key>';
```

要求：

- URL 填项目地址，不需要附加 `/rest/v1`；客户端会自行拼接 REST 路径。
- 只填 anon public key，不填 `service_role` key。
- anon key 会随静态前端公开，这是 Supabase 的公开客户端标识，真正保护数据的是 Auth、RLS 和数据库权限。
- 刷新页面后，顶部应显示“社区在线模式”。随后必须验证登录、读取和写入，不能只依据模式标签判断部署成功。

### 3.6 启动静态站点

在项目根目录运行：

```bash
python -m http.server 8000
```

访问 `http://127.0.0.1:8000` 进行本地联调；正式部署时使用自己的 HTTPS 静态托管服务，并保留 `js/`、`css/` 与 `index.html` 的相对目录结构。Supabase 模式需要浏览器能够访问 Supabase URL。

## 4. RLS、权限与审核说明

### 4.1 基本权限模型

脚本为 7 张公共表启用了 Row Level Security（RLS）。anon key 只是公开客户端标识，**不能绕过 RLS**；`service_role` 会绕过 RLS，因此绝不能出现在前端。

| 表 | 脚本定义的主要访问规则 |
| --- | --- |
| `schools` | 所有人可读；moderator/admin 可写 |
| `profiles` | 所有人可读；登录用户可插入自己的资料；普通用户仅可更新 `display_name`，角色由触发器保护，声望只能由投票/采纳 RPC 修改 |
| `questions` | 所有人可读 `published`；作者可读自己的非公开内容；moderator/admin 可读全部；普通用户可插入，更新/撤回通过受控 RPC |
| `answers` | 读取和写入规则与 `questions` 类似；普通用户不能直接更新计数或状态 |
| `votes` | 登录用户只能读取自己的投票；插入/删除与计数重算通过 `toggle_vote` RPC |
| `reports` | 登录用户可提交自己的举报；触发器强制 `reporter_id=auth.uid()`；本人或 moderator/admin 可读；仅 moderator/admin 可更新 |
| `moderation_actions` | 仅 moderator/admin 可读；审核动作由 `moderate_content` RPC 写入 |

补充规则：

- 已发布问题、回答、学校和资料对未登录访问者也开放读取；投稿、投票、举报和审核等写操作需要登录。
- Supabase 的 **Anonymous Sign-ins** 会创建 `auth.users` 记录，请求使用 `authenticated` 角色；它不等于未登录的 Postgres `anon` 角色。
- `is_admin()` 实际返回 `profiles.role in ('moderator', 'admin')`，名字包含 admin，但也涵盖 moderator。
- `accept_answer` 使用 `security definer`（迁移后），只有问题作者能采纳属于该问题且已发布的答案，并禁止采纳自己的答案。
- `toggle_vote` 要求登录，按“当前用户 + 目标”切换投票，并重新计算答案的 `useful_count`。界面目前只对答案投票。
- `increment_question_view` 是 `security definer` 函数，只增加已发布问题的浏览量。
- 审核台入口没有按角色隐藏。Supabase 模式下，普通用户即使看到入口，越权写操作也应由 RLS 拒绝；不能把“按钮不可见”当作权限控制。

### 4.2 当前审核流程

当前实现是**发布后举报、人工处理**，不是发布前审核：

1. 用户提交问题或回答时，前端直接写入 `status = 'published'`。
2. 其他用户举报后写入 `reports`，状态为 `open`。
3. moderator/admin 在审核台选择“隐藏内容”或“保留内容”。
4. 隐藏会将目标状态改为 `hidden`；保留会将目标状态改为 `published`；相关 `open` 举报会被改为 `resolved`。
5. 作者撤回会将状态改为 `withdrawn`。这些操作都是状态变更，不是物理删除。

`draft`、`pending` 等状态虽然存在于表约束中，但当前客户端没有提供进入待审核队列的流程；插入触发器会把普通用户的新内容设为 `published`。因此不能把现有方案描述为“先审后发”。

### 4.3 已加入的加固与仍需验证的风险

当前 SQL 已加入以下加固：

- 普通用户只能更新 `profiles.display_name`；角色由 `protect_profile_privileges` 触发器保护；声望通过列级 `grant/revoke` 禁止直写，只能由 `toggle_vote`、`accept_answer` 等受信任 RPC 更新；
- `questions.author_id` 已列级撤权，前端用 `list_my_question_ids()` 判断归属；集市作者通过 `get_post_author()` 只读 RPC 识别，`kind='qa'` 永远返回 null；
- 好友/私聊全部走 RPC：好友申请限每小时 20 次、私聊限每分钟 20 条、任一方拉黑后禁止发消息，私聊含危机内容兜底；
- 问题、答案、举报插入时由触发器强制作者/举报人身份，并重置公开计数和状态；
- 普通用户不再拥有问题、答案、投票表的直接写权限；
- 采纳、投票、撤回、审核分别通过 `accept_answer`、`toggle_vote`、`withdraw_question`、`withdraw_answer`、`moderate_content` RPC 执行；
- 审核 RPC 会更新内容、处理举报并写入 `moderation_actions`；
- 举报客户端会发送 `reporter_id`，数据库触发器再次强制校验。

仍需在真实 Supabase 项目验证：

- 普通账号无法自我提权，也无法直接调用 REST 修改 `status`、`accepted_answer_id`、`useful_count` 等受控字段；
- 两个匿名用户能正常完成提问、回答、投票、采纳、举报和撤回；
- moderator 能审核，普通 member 的相同 RPC 调用会被拒绝；
- 函数权限、列级权限和 RLS 组合符合预期，没有因过度收权导致正常流程失败；
- 前端安全规则和 PII 脱敏仍可被直接 API 调用绕过，公开运营前必须增加服务端内容安全、限流、防滥用和人工值守。

不要仅因脚本启用了 RLS 就认为权限已经安全；真实项目验证是上线前置条件。

## 5. 数据模型概览

脚本使用 Supabase Auth 的 `auth.users` 作为账号来源，并在 `public` schema 中创建以下表。

| 表 | 主要字段与关系 |
| --- | --- |
| `schools` | `id`（UUID）、`name`（唯一）、`short_name`、`city`、`is_demo`、`created_at` |
| `profiles` | `id` 引用 `auth.users.id`；`display_name`、`reputation`、`role`（`member` / `moderator` / `admin`）、`created_at` |
| `questions` | `id`、可空 `school_id`、`author_id`、`author_name`、`title`、`body`、`track`、`kind`（`qa` / `trade` / `team` / `chitchat`）、`tags text[]`、`status`、`accepted_answer_id`、`view_count`、时间戳 |
| `answers` | `id`、`question_id`、`author_id`、`author_name`、`summary`、`steps text[]`、`evidence`、`status`、`useful_count`、时间戳 |
| `votes` | `id`、`user_id`、`target_type`（`question` / `answer`）、`target_id`、`created_at`；对同一用户同一目标唯一 |
| `reports` | `id`、`reporter_id`、`target_type`、`target_id`、`reason`、`status`、`created_at` |
| `moderation_actions` | `id`、`moderator_id`、`target_type`、`target_id`、`action`（`hide` / `restore` / `dismiss`）、`reason`、`created_at` |
| `friend_requests` | `id`、`requester_id`、`target_id`、`status`（`pending` / `accepted` / `declined` / `cancelled`）、`created_at`、`updated_at`；同一对用户唯一 |
| `conversations` | `id`、`user_a`、`user_b`（按 UUID 升序存储）、`created_at`；同一对用户唯一 |
| `messages` | `id`、`conversation_id`、`sender_id`、`body`（1–2000 字）、`created_at` |
| `blocked_users` | `blocker_id`、`blocked_id`、`created_at`；联合主键 |

关系与约束：

- 学校被删除时，关联问题的 `school_id` 置空；问题被删除时，其答案随外键级联删除。`votes` 和 `reports` 的 `target_id` 没有外键，不会随目标内容自动级联删除。
- 用户被删除时，其资料、问题、回答、投票和举报按外键级联删除。
- `questions.accepted_answer_id` 当前只是 UUID 字段，**没有外键约束**到 `answers`；`votes.target_id` 和 `reports.target_id` 也是多态字段，没有跨表外键。写入一致性依赖应用和 RPC。
- `handle_new_user` 在新 Auth 用户创建后插入 `profiles`，默认显示名为“校园用户”。
- `touch_updated_at` 触发器在问题或回答更新时刷新 `updated_at`。
- 问题状态约束为 `draft` / `pending` / `published` / `hidden` / `withdrawn`；答案状态约束为 `pending` / `published` / `hidden` / `withdrawn`；举报状态约束为 `open` / `resolved` / `dismissed`。
- 演示模式的字符串 ID 与 Supabase 的 UUID 不同，两种存储之间没有自动迁移或导入工具。

## 6. 演示模式与真实模式差异

| 维度 | demo 演示模式 | supabase 多人模式 |
| --- | --- | --- |
| 数据位置 | 当前浏览器 `localStorage` | Supabase 数据库 |
| 是否需要账号 | 否，固定为 `local-user` | 首次需要操作时自动创建匿名 Auth 用户 |
| 初始数据 | 内置演示学校、问题和回答 | 脚本只插入演示学校；问题/回答来自数据库 |
| 跨用户可见 | 否 | 已发布内容可被其他用户读取 |
| 网络依赖 | 社区模块不请求后端；可选 AI 和外部链接仍可能联网 | 必须访问 Supabase Auth、REST 和 RPC |
| 身份存储 | 社区状态保存在 `wisdom-campus-community-v1` | 匿名会话保存在 `wc-community-session`，内容写入数据库 |
| 权限控制 | 本地 JavaScript 判断作者身份，审核台可直接体验 | 依赖 Auth、RLS 和 RPC；前端判断不是安全边界 |
| 实时更新 | 无实时订阅，通常需刷新或重新进入页面 | 同样无实时订阅，通常需刷新或重新进入页面 |
| 模式切换 | 不会迁移本地数据 | 不会迁移本地数据；切回 demo 也不会删除云端内容 |
| 举报统计 | 统计接口包含未处理举报数 | 广场统计中的举报数当前固定返回 `0`，不能据此判断真实队列 |

安全提示：匿名账号用于识别投稿、投票和举报，不代表真实实名身份。清除浏览器站点数据会删除本地保存的匿名会话；客户端当前没有账号找回、合并或刷新令牌处理，清除后可能无法继续管理此前发布的内容。

## 7. 已知限制

1. **基础库与增量迁移已验证（2026-12-04）**：已在项目 `lwlbhfjfivczrhfmgwnw` 执行 `community-schema.sql`、`migration-identity-reputation.sql`、`migration-marketplace-chat.sql`、`migration-search.sql`，启用匿名登录，并完成匿名提问、回答、投票、采纳、搜索、好友私聊与 RLS 隔离验证；新版 `zhipu-proxy` 已部署并支持 `glm-4v-flash` 课表识别。
2. **不是先审后发**：当前客户端直接发布内容，审核台只处理发布后的举报。
3. **权限加固已部分验证**：角色保护、列级权限、受控 RPC 和审核审计已写入脚本；普通匿名用户的提问、回答、投票、采纳、举报已验证，moderator 审核操作仍需提权后单独验证。
4. **匿名会话较弱**：会话保存在本地，客户端没有刷新令牌、过期恢复、账号找回或匿名身份合并流程。
5. **没有实时同步**：广场和审核台不订阅数据库变更，其他用户的新内容通常需要刷新或重新进入页面才可见。
6. **列表没有分页**：Supabase 模式先查询已发布问题及其回答，再在浏览器中筛选和排序；数据量增大后会产生较高网络与内存开销。
7. **浏览量暂未自动累计**：当前问题详情不会额外调用浏览量 RPC，展示值来自数据库已有字段。
8. **安全规则可被绕过**：PII 脱敏和危机识别主要在浏览器执行；直接调用 API 可绕过它们。数据库仍有长度等结构约束，但没有等效的内容安全策略。
9. **缺少防滥用机制**：匿名投稿没有内置验证码、限流、信誉门槛或自动审核；公开部署需额外配置防滥用措施并安排人工值守。
10. **删除是状态撤回**：界面没有编辑功能，也不提供物理删除；撤回内容仍可能保留在数据库中。
11. **演示数据不互通**：demo 与 Supabase 使用不同 ID 和存储，切换模式不会迁移内容。
12. **自动化覆盖仍有限**：当前仓库保留 `tests/logic-tests.js`（24 项，覆盖本机社区数据层、集市/声望逻辑、私聊危机、登录写昵称、贡献者排行榜与统一信息流）；浏览器与真实 Supabase 仍需按 8.3、8.4 手动验收，不能以单元测试替代。

## 8. 测试命令

以下命令均不会替代真实 Supabase 的端到端验证。运行会生成结果文件的测试前，应先确认允许修改 `tests/` 和 `qa/` 中的产物。

### 8.1 社区脚本语法检查

在项目根目录 `WisdomCampus/` 运行：

```bash
node --check js/community-config.js
node --check js/community.js
node --check js/shell.js
node --check js/ask.js
```

这三项只做 JavaScript 语法检查，不验证浏览器交互或数据库权限。

### 8.2 生产逻辑测试

在 `WisdomCampus/` 的上一级目录运行：

```bash
node WisdomCampus/tests/logic-tests.js
```

该脚本无第三方 Node 依赖，会加载生产源码并写入 `tests/logic-results.json`。它覆盖原有模块、安全规则、脱敏、本机存储，以及本机社区闭环、集市校验/统计/作者识别、五级声望、私聊危机、登录写昵称、贡献者排行榜与统一信息流。当前运行结果为 **24 通过、0 失败、共 24 项**；不连接 Supabase，也不替代浏览器验收。

### 8.3 社区数据层与集市/声望逻辑

已并入 8.2 的 `tests/logic-tests.js`，不再单独维护 `community-tests.js`。覆盖内容包括：
本地种子、输入校验、提问/回答/投票/采纳/举报/撤回、反刷分、集市 5 字标题下限、
演示统计只算问答、集市作者可识别而匿名问答不暴露、五级声望种子。

### 8.4 浏览器冒烟（可选）

仓库未内置 Playwright 脚本，也没有 `community-browser-smoke.js` / `browser-remediation.js`。
本次 v4 审核使用 Edge headless + 同源 iframe 测量完成，验证点：

- 375px 宽度下 `.mobile-nav` 的 `scrollWidth == clientWidth`，6 个导航项全部可见；
- 集市出现 3 条种子帖，详情对自己的帖子显示“撤回”，对别人的帖子显示“申请加好友/拉黑此人”；
- 申请好友 → 消息页出现会话 → 发送消息 → 拉黑，整条链路在单人 demo 可走通；
- 回答头像环出现 `level-theme-crown` 等等级主题；
- 投票后离开再进入详情，`aria-pressed` 仍为 `true`；
- `?sort=hot` 刷新后排序下拉仍为“热点”。

如需自动化，请自行安装 Playwright 并按上述断言编写脚本；不要引用仓库中不存在的测试文件。

### 8.5 真实 Supabase 冒烟

必须按 `DEPLOY.md` 的“上线后冒烟清单”在目标项目执行，重点：

- `questions?select=kind` 返回 200，`questions?select=author_id` 被拒绝；
- `friend_requests` / `messages` / `answer_authors_public` 不再 404；
- `list_my_question_ids` 与 `get_post_author` 行为符合预期（后者对 `qa` 返回 null）；
- 两个匿名账号完成好友、私聊、拉黑；自赞/自采纳被拒绝；
- 投票/采纳后 `profiles.reputation` 按赛道权重变化。

### 8.6 社区版手动验收

至少执行以下检查：

- **demo**：清除社区演示存储后刷新，确认种子数据出现；提问、回答、点赞/取消、采纳、举报、隐藏/保留、撤回均可完成；刷新后本地状态保留。
- **Supabase 双用户**：用两个独立浏览器配置分别打开站点，确认生成两个匿名用户；用户 A 提问，用户 B 回答、投票、举报，用户 A 采纳。
- **审核权限**：moderator/admin 能隐藏和恢复内容；普通 `member` 直接调用相同 REST 请求应被拒绝；普通用户不能修改自己的 `role`。
- **公开读取**：未登录用户只能读取已发布内容，不能读取隐藏、撤回或待审核内容。
- **举报流程**：确认真实模式能成功写入 `reports`，且 `reporter_id` 正确；核对审核后举报状态变化。
- **安全边界**：提交含常见手机号、邮箱、学号或危机表达的内容，确认前端拦截和脱敏行为；同时说明直接调用 API 不受前端规则保护。
- **会话恢复**：确认访问令牌过期后的实际表现；清除 `wc-community-session` 会失去原匿名身份，应在测试账号上验证。

## 9. 部署检查清单

### 9.1 Supabase 项目

- [ ] 已创建独立的测试或生产项目，并确认数据库备份与恢复方案。
- [ ] 已在 Authentication → Providers → Anonymous Sign-ins 启用匿名登录。
- [ ] 已由部署者审阅并在目标项目执行 `supabase/community-schema.sql`；执行结果已记录，未把本文当作执行凭证。
- [ ] 已在同一维护窗口按顺序执行 `migration-identity-reputation.sql` → `migration-marketplace-chat.sql`，并记录结果。
- [ ] 老库已确认**没有重跑** `community-schema.sql`（重跑会回滚匿名与声望修复）。
- [ ] 已验证 `questions?select=kind` 返回 200、`questions?select=author_id` 被拒绝、好友私聊表不再 404。
- [ ] 已检查 7 张公共表 + `friend_requests` / `conversations` / `messages` / `blocked_users`、函数、触发器、索引和 RLS 是否完整创建。
- [ ] 已确认脚本插入的是演示学校；如需真实学校，已由管理员另行维护并核对 `is_demo` 标记。
- [ ] 已修复并验证普通用户无法自我提升 `role`。
- [ ] 已修复并验证 Supabase 举报请求的 `reporter_id` 必填问题。
- [ ] 已决定如何限制作者可更新字段，避免绕过采纳、撤回和发布状态流程。
- [ ] 已补齐审核动作、理由和操作者记录，或明确当前环境不具备完整审计能力。
- [ ] 已配置匿名注册的防滥用措施、速率限制和人工审核值班安排。
- [ ] 已评估数据保留、撤回、账号删除和备份删除策略。

### 9.2 前端配置

- [ ] `js/community-config.js` 中 `WC_COMMUNITY_MODE` 已按目标环境设置。
- [ ] Supabase 模式已填写项目 URL 和 anon public key。
- [ ] 前端、公开仓库和构建产物中均无 `service_role` key、数据库密码或其他服务端秘密。
- [ ] 可选的 `js/ai-config.js` 已单独检查；未配置 AI 时不会误以为社区 demo 能阻止 AI 联网。
- [ ] 静态托管使用 HTTPS，目录结构和脚本加载路径正确。
- [ ] 页面顶部模式标签与实际数据库读写结果一致，而不是仅凭标签判断成功。

### 9.3 验收与上线

- [ ] 已用两个独立浏览器配置完成跨用户提问、回答、投票、采纳和举报测试。
- [ ] 已验证未登录、普通用户、moderator/admin 四类访问范围。
- [ ] 已验证隐藏、恢复、撤回后内容不可被公开读取。
- [ ] 已验证刷新页面、令牌过期和清除站点数据后的行为。
- [ ] 已检查演示数据、隐私提示和危机求助入口在页面中清晰可见。
- [ ] 已重新运行当前源码的测试并记录失败项；没有把旧结果文件当作本次结果。
- [ ] 已确认没有将真实姓名、学号、电话、宿舍、证件号或可定位他人的信息写入测试数据。
- [ ] 已准备监控、错误报告、数据库容量与费用告警。
- [ ] 上线范围已明确标注为受控试用或正式社区；若权限和审核缺口未修复，不对外描述为生产就绪。
