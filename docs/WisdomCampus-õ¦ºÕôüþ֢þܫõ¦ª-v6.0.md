# WisdomCampus 产品白皮书（v6.0 Crystal Legacy 版）

> **核心使命**：把一届届老用户在校园里走过的弯路、画好的校园指路图、踩过的办事坑留下来，经过结构化沉淀与采纳校验，传给下一届刚踏入校园的新用户。

---

## 1. 问题定义与产品定位

高校校园里最贵的不是知识本身，而是**隐性校园经验随毕业季不断断层**：
- 新生报到、行政楼盖章、转专业、图书馆插座分布、选课避坑、助学资助、宿舍沟通与离校档案，高度依赖学长口头相传与零散群聊，过一学期就沉底消失；
- 通用大模型在校园具体场景中极易编造政策时限与办公地点，且无法画出“从南门进校如何走去行政楼 204 窗口”的实景路线；
- 校园论坛与校园集市如果混作一谈，长青的图文攻略会被二手交易、约跑闲聊瞬间淹没。

**WisdomCampus v6.0** 将产品清晰收敛为一个 **Antigravity 桌面级悬浮透明磨砂水晶工作台**，把「即时问答 → 老生图文传承 → 此刻集市互助 → 采纳沉淀回流」闭环在单页零安装 Web 应用中。

---

## 2. v6.0 五大架构级升级

### 2.1 核心传承能力：主帖与回复多图 + 内置「校园指路标注画笔」
- **多图上传与客户端压缩**（[js/media-annotator.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/media-annotator.js)）：支持在论坛主帖、楼层回复、广场集市动态与提问求助弹窗中上传最多 3 张实拍或平面图，本机 Canvas 自动缩放至 1080px WebP/JPEG 压缩存储；
- **在线「校园指路标注台」**：无需借助第三方修图软件，上传任意校园照片或平面图后，点「✏️ 标路线」即可在透明水晶画板上直接**拖拽画暖橙指路箭头、点击放置编号地标 ①②③ 与文字气泡、框选重点窗口/插座**，支持撤销、清空与一键合成回传；
- **原生水晶大图灯箱**：基于原生 `<dialog closedby="any">` 构建（支持左右键切图与点击遮罩轻关闭），随包预置 3 张零外链高清矢量校园指路示范图（行政楼盖章路线、图书馆插座分布、新生报到四站动线）。

### 2.2 社区信息架构彻底解耦（零内容重合）
| 模块 | 定位 | 承载内容 | 核心交互 |
| :--- | :--- | :--- | :--- |
| **🏛️ 论坛 · 经验传承馆** | 老用户 → 新用户的常青经验资产库 | 仅承载 `kind === 'qa'`：6 大传承专区（校园指路与实拍地图 / 选课科研保研 / 宿舍与校园办事 / 毕业生留校清单 / 教师在场寄语 / 新生第一问） | 置顶图文指路示范、全国 130 校筛选、「仅看待帮新生」、主帖/回复 3 图 + 指路标注、真实「有用」投票与「✦ 采纳沉淀」 |
| **⚡ 广场 · 校园此刻集市** | 当下发生的即时校园连接 | 仅承载非问答动态：`📦 闲置流转`、`🏃 组队约伴`、`📣 校园情报`（彻底剥离重复问答） | 水晶双列画廊墙、130 校筛选、多图封面与水晶几何无图封面、沉浸式全屏竖向刷帖、详情页一键「👋 私信联系」 |

- **激活站内悬浮水晶私信抽屉**（[js/dm-drawer.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/dm-drawer.js)）：完整接通社区数据层已有的 `requestFriend / listFriendRequests / respondFriendRequest / listConversations / listMessages / sendMessage / blockUser`，广场非匿名集市帖点进详情即可与作者安全站内联系，内置危机词前置拦截与一键拉黑保护，无需公开暴露手机号/微信号。

### 2.3 全国 130 所高校空间补全与无损兼容
- **全国 130 校内置目录 + 快搜选择器**（[js/school-picker.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/school-picker.js)）：覆盖湖南文理学院与全国 129 所主要高校（双一流、985/211 及各省代表院校），支持按校名、简称或城市瞬时搜索（如输入“长沙”“清华”“湖南文理”），并支持自助添加未收录高校；
- **统一接入全站 5 大入口**：提问求助、论坛发帖/筛选、广场发帖/筛选、个人中心「🏫 我的学校」偏好绑定；
- **平滑增量数据库迁移**（[supabase/migration-v6-media-schools.sql](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/supabase/migration-v6-media-schools.sql)）：提供幂等 SQL 一次性新增 `questions/answers.media_urls text[]`（≤3 张）、导入 130 所真实高校并创建 `ensure_school(p_name, p_city)` RPC；在云端尚未执行增量 SQL 时，前端自动以校名 tag 与字段降级无损兜底，绝不产生外键报错。

### 2.4 Antigravity 悬浮透明磨砂水晶窗口（双主题光学系统）
- **默认「晴空冰晶（Frost Crystal Light）」+ 顶栏一键切换「深空曜石水晶（Deep Aurora Crystal）」**（[css/crystal.css](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/css/crystal.css)）；
- 独立圆角悬浮主窗体（`border-radius: 22px` + 1px 冰晶折射边 + 顶部镜面高光），背后配备柔和环境极光背光层赋予毛玻璃真实透射；
- 一体化 44px 桌面窗口栏（红黄绿窗体标识 + 动态面包屑 + 全局 `Ctrl+K` 水晶搜索胶囊 + 私信 / 暗夜晴空切换 / WCAG 2.2.2 静谧模式 / 评测页直达）；
- 彻底移除旧版厚重碳纤维斜纹与子页面“双标题套娃”，移动端（320px/390px）自动切换原生全屏贴边与底部导航。

### 2.5 极速导航与情感传播件
- **全局 `Ctrl+K / ⌘K` 透明水晶命令面板**（[js/command-palette.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/command-palette.js)）：基于 `<dialog closedby="any">`，瞬时检索 247 条手册、30 个专项工具、6 大页面与主题开关，支持 `↑↓ / Enter / Esc` 全键盘直达；
- **个人中心「✨ 校园传承纪念卡」**：Canvas 实时绘制 760×960 水晶极光风高清 PNG 海报，汇总用户所在母校、留下攻略/回复/实拍图数与社区声望，支持一键下载留念或分享。

---

## 3. 核心知识底座与循证安全架构

1. **查库优先 + 循证 AI 补答**：
   - 内嵌 **247 条校园生存手册**（均含 4 步可操作解法与适用边界）、**18 类正式渠道指引**与 **30 个专项互动工具**（含 5 个旗舰深度模块：费曼镜子、情绪天气预报、错题基因库、毕业倒计时、举手之劳）；
   - AI 补答启用服务端代理（Key 不进浏览器），流式回复完成后对每个行动步骤显式标注「手册依据 / AI 推测」徽章，杜绝无根据政策承诺。
2. **隐私脱敏与安全防线**：
   - 发帖与多轮历史恢复前强制脱敏手机号、邮箱、详细住址等 PII 字段；
   - 危机与健康求助由本地规则前置接管（先于相似度搜索与 AI 调用），直达 24 小时公益援助热线，严禁进入公开社区。

---

## 4. 工程验证与诚实边界

- **自动化验证覆盖**：
  - 32 项单元测试（[tests/logic-tests.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/tests/logic-tests.js)）：覆盖 30 模块、247 手册、安全分流、隐私脱敏、多图校验、130 高校目录与社区闭环；
  - 4 项多端 UI 与连续对话回归（[tests/regression-ui-context.py](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/tests/regression-ui-context.py)）：覆盖 320/390/768/1440px 五视图零横向溢出、多轮追问上下文隔离与晴空/深空双主题原生控件；
  - 16 项端到端测试（[tests/e2e.py](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/tests/e2e.py)）与 v6.0 专项视觉/交互综合验收。
- **诚实数据边界（Honesty First）**：
  - 247 条生存手册与 3 张矢量指路示范图均明确标识来源与适用边界，不将编辑整理内容伪装成真实学生发帖；
  - 所有校园政策、收费、截止时间均标注「以本校最新官方通知为准」，不替代官方教务/医疗/法律决定；
  - 上线更新后，管理员在 Supabase SQL Editor 运行一次 [supabase/migration-v6-media-schools.sql](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/supabase/migration-v6-media-schools.sql) 即可全员启用云端多图列与 130 校真实数据库记录。
