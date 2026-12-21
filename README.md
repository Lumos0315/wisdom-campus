# WisdomCampus（智识校园）· 高校公开校规批注本

> **一句话定位**：面向中国大学生的高校公开校规循证检索与跨校对比工作台——**查得到，直接给学校官网原文直链与核验日期；查不到，诚实拒答并一键引导向本校同学求助，绝不编造。**

[![在线体验](https://img.shields.io/badge/在线体验-traesite.cn-C23B22)](https://37ni49zdkqqnbtrl1t7.traesite.cn/)
[![公开透明账本](https://img.shields.io/badge/公开透明账本-%2Ftransparency%2F-1A1A18)](https://37ni49zdkqqnbtrl1t7.traesite.cn/transparency/)
[![公开评测报告](https://img.shields.io/badge/公开评测报告-%2Feval%2F-1A1A18)](https://37ni49zdkqqnbtrl1t7.traesite.cn/eval/)
[![GitHub](https://img.shields.io/badge/GitHub-wisdom--campus-1A1A18?logo=github)](https://github.com/Lumos0315/wisdom-campus)
[![License](https://img.shields.io/badge/license-MIT-C23B22)](LICENSE)

<p align="center">
  <img src="docs/submission/screenshots/01-home.png" width="49%" alt="首页 · 校规批注本检索" />
  <img src="docs/submission/screenshots/02-library-first.png" width="49%" alt="文章式结果页 · 右栏页边批注" />
</p>
<p align="center">
  <img src="docs/submission/screenshots/03-step-evidence.png" width="49%" alt="统一 5 步证据链与官网直链" />
  <img src="docs/submission/screenshots/06-eval-try.png" width="49%" alt="公开评测报告 /eval/" />
</p>

- **主应用工作台**：https://37ni49zdkqqnbtrl1t7.traesite.cn/
- **公开透明账本（数据分布与保鲜分层）**：https://37ni49zdkqqnbtrl1t7.traesite.cn/transparency/
- **AI 与路由公开评测报告（含原始题集与留出样本）**：https://37ni49zdkqqnbtrl1t7.traesite.cn/eval/

---

## 为什么做 WisdomCampus？

大学生在转专业、保研加分、缓考重修、四六级报名、宿舍管理、资助申诉等高频场景下，往往面临两大痛点：
1. **通用大模型容易「一本正经胡说八道」**：把 A 校的规定安到 B 校头上，编造不存在的教务处链接或过时比例；
2. **学校官网信息分散、难以跨校对照**：同一问题（例如四六级报名门槛、大一能否转专业、晚归与断电规定）各校差异巨大，学生很难快速找到官网一手文件。

**WisdomCampus 的核心产品哲学是「批注本（Annotated Edition）」与「循证优先、诚实拒答」**：
- 不把 AI 包装成全知聊天机器人，而是做成一本**逐句可溯源的高校校规批注本**——左侧是克制的条文正文，右侧页边直接挂出官网出处、证据等级（A/B/C）、核验日期与实效状态；
- 当真库中查不到或仅有不可靠来源时，**明确拒答、不强行调用大模型编造**，同时预填已核查范围，一键流转到本校社区求助。

---

## 核心功能与实时数据口径

| 模块 | 核心能力 | 实时/源码口径 |
|---|---|---|
| **首页 · 校规批注本检索** | 顶部锁定学校 + 单行自然语言搜索，**提问提及校名优先于默认学校（零串校）**；文章式结果页 + 右栏页边批注 + 统一 5 步证据链；查不到统一进入诚实拒答纸片 | 实时直连 Supabase 真库：**365 所高校 · 40,485 条公开规定 · 114 个多校高频议题**（其中 31,461 条、约 77.7% 可直接打开官网原文直链，所有数字由后端 RPC 实时同步） |
| **比学校 · 跨校对比工作台** | 34 省级行政区冲突分布地图（支持 `ResizeObserver` 容器 0 宽自愈与蜂群分色）、2–3 校逐条 Diff 对照、基于真实 `source_date` 的文件年份演进轴、高校档案完整度排行 | 全国 350+ 校同题可视分布；零硬编码历史节点 |
| **政策手册 & 4 个 AI 专项工具** | 服务端分页政策手册（支持按校/分类/等级/时效过滤 + 首屏冷启动 2.5s 缓存兜底）+ 离线内置 **247 篇通用校园目录**（明确与单校官方条款隔离）+ **4 个真实接入服务端 AI 的工具**（费曼镜子、错题基因库、论文读后即辩、校园申请与申诉助手） | 智谱 Key 仅存放服务端 Edge Function；发送前本地自动脱敏手机号、邮箱、学号与门牌 |
| **问学长 · 校园经验与求助** | 经验传承馆 + 校园广场 + 求助提问闭环；本校「5 大服务时刻表」切校联动；支持邮箱 OTP 验证与学校授权人/校园大使角色外显（服务端 RLS 校验，前端不可自封） | 云端共享表 `public.community_posts` 与 `public.user_roles` / `public.school_claims` |
| **智能课表（单双周 + 截图导入）** | 本机单双周周视图课表 + 教务课表截图 AI 视觉识别导入（`glm-4v-flash`）+ 本地导出备份 | 默认纯本地存储，不强制注册 |
| **新生入学生存包 PDF** | 一键导出本校整理版新生入学 PDF（含统一 5 步证据链、官网域名独立换行、防孤页排版） | 浏览器本地按需加载 `jspdf` 生成 |

---

## 技术架构与反幻觉 5 步证据链

```text
用户提问（自然语言）
  ├─ 1. 隐私脱敏与本地安全网关（手机号/邮箱/学号脱敏；危机/情绪求助本地前置接管，绝不外发）
  ├─ 2. 零串校实体识别（问题内校名 > 顶栏默认学校；结果页显式展示「本次查询：X（当前学校：Y）」）
  ├─ 3. Supabase 公开条款真库检索 + 证据分级（A/B/C/D、多源交叉验证、短链限级、实效红黄绿灯）
  ├─ 4. 证据门槛判定：
  │     ├─ 有可靠真库条款 → 文章式正文 + 右栏页边批注（来源/日期/官网直链）+ 可选 AI 整理（max_tokens=1200）
  │     └─ 无匹配或仅不可靠来源 → 诚实拒答纸片（不调 AI 臆测）+ 一键「发帖求助」带入已核查范围
  └─ 5. 5 步证据链透出（锁定学校 → 锁定议题 → 查找出处 → 核对时效与等级 → 给出答案或说明查不到）
```

### 技术栈
- **前端**：Vanilla ES Modules + Vite 6 多页构建（`/`、`/eval/`、`/transparency/` + 独立静态 `404.html`）、自研「批注本」设计令牌系统（`src/styles/tokens.css`、暖纸浅色 + 护眼深色双主题、零外部 CSS 框架）、ECharts 5（按需动态加载 + 34 省 GeoJSON）、jsPDF（按需加载）
- **后端与安全**：Supabase（PostgreSQL + RLS + RPC 极速统计与服务端分页）+ Supabase Edge Function `zhipu-proxy`（Deno 运行时，服务端存放 `ZHIPU_API_KEY`，支持双层每日限流、30s 上游超时、`max_tokens=1200` 收敛与 SSE 流式透传）

---

## 冲奖证据与提交材料

> **诚实口径声明**：本站所有评测集与技术指标均公开原始 JSON 与测试脚本，**不将构造题或留出样本包装为「真实大规模用户验证」**，也不宣称未经书面确认的「高校官方合作」。

### 1. 自动化与公开评测结果（全部可复现）

| 评测维度 | 样本与脚本 | 当前实测结果 | 公开产物 |
|---|---|---|---|
| **工程逻辑与护栏测试** | `npm run test:logic`（`tests/logic-tests.js`） | **40 / 40 通过（100%）** | 源码内直接运行 |
| **引擎与组件单测** | `node tests/upgrade-v10-tests.mjs` | **68 / 68 通过（100%）** | 源码内直接运行 |
| **路由回归评测（含安全分流与低置信度）** | `node tests/routing-eval.js`（50 题） | **50 / 50 通过（100%）**（模块 Top-1 从基线 82.5% 提升至 100%，安全分流 100%，低置信度拦截 100%） | `eval/routing-eval-results.json` |
| **AI 草稿质量前后对比** | 20 题校园高频题 + 4 道安全题（真实调用服务端 AI） | 可用率 **85% → 100%**；全称承诺 **15% → 0%**；安全接管 **3/4 → 4/4**；接口错误 **0** | `eval/cases.json`、`eval/ai-draft-baseline-results.json`、`eval/ai-draft-eval-results.json` |
| **留出 / 对抗样本评测（未针对调优）** | `tests/routing-adversarial.js`（25 题口语/跨模块对抗样本） | 安全分流 **3/3（100%）**、低置信度兜底 **2/2（100%）**、模块直达 **10/20（50%）**——**已在 `/eval/` 完整披露混淆矩阵，证明未过拟合粉饰** | `eval/routing-adversarial-results.json` |
| **120 题跨校拒答与防串校专项评测** | `node tests/refusal-eval.mjs`（调用生产模块 + 直连线上 365 校真库） | **119 / 120 通过（99.2%）**：诚实拒答 **40/40**（含 10 所虚构校真库核查 0 命中）、零串校与歧义简称保护 **30/30**、双校对比与安全拦截 **20/20**、互斥议题隔离 **29/30**（保留 1 条委婉口语盲区并披露实测修复的 3 类缺陷） | `eval/refusal-eval-results.json` |
| **前端无障碍与体验实测** | Playwright 桌面 1440px + 移动 390px 双端双主题全流程验收 | 零控制台/页面报错、零横向溢出、支持 `404` 双接管与容器 0 宽地图自愈、首屏 CLS 稳定压低 | 详见提交截图与验收脚本 |

### 2. 数据来源、AI 边界与隐私保护
- **数据来源与分级**：每条高校规定均保留来源渠道名称、官网直链与核验日期；多源交叉验证自动标注，短链与裸首页明确降级提示，断网只读本机缓存或清晰标明「通用目录（非单校官方）」，绝不编造高校或链接。
- **AI 使用边界**：AI 仅用于对已检索到的公开条款做结构化提炼，以及 4 个专项学习工具与课表截图识别；真库无依据时直接拒答，不让模型自由发挥编造校规。
- **隐私零侵入**：浏览、查政策、用课表均**不强制注册**，绝不索要手机号、身份证号或学号；发送给 AI 或社区的内容在客户端前置脱敏；心理危机与健康求助由本地安全规则优先提供 24 小时免费热线，绝不上传云端。

### 3. 提交材料目录索引
- 300 字项目简介：[docs/submission/project-intro-300.md](docs/submission/project-intro-300.md)
- 参赛帖完整正文：[docs/submission/topic-609750-v10-update.md](docs/submission/topic-609750-v10-update.md)
- 3 分钟演示视频脚本：[docs/submission/video-script-3min.md](docs/submission/video-script-3min.md)
- 评委高频 Q&A 10 问：[docs/submission/qa-10.md](docs/submission/qa-10.md)
- 6 张最新版界面截图：[docs/submission/screenshots/](docs/submission/screenshots/)
- 提交材料核对清单：[docs/submission/checklist.md](docs/submission/checklist.md)
- 可用性测试方案与记录模板：[docs/usability-test-plan.md](docs/usability-test-plan.md)、[eval/usability-record-template.csv](eval/usability-record-template.csv)

---

## 本地开发、测试与部署

### 1. 环境准备与本地运行
```bash
# 安装依赖（Node.js >= 18）
npm install

# 本地开发预览
npm run dev

# 生产构建（输出到 dist/，含主站、/eval/、/transparency/ 与 404.html）
npm run build
npm run preview
```

### 2. 运行测试与评测
```bash
# 运行 40 项工程与业务护栏测试
npm run test:logic

# 运行 68 项 v10 引擎与组件单测
node tests/upgrade-v10-tests.mjs

# 运行 50 题路由回归评测
node tests/routing-eval.js

# 运行 25 题留出/对抗样本评测
node tests/routing-adversarial.js

# 运行 120 题跨校防串校与诚实拒答专项评测（直连线上 365 校真库）
node tests/refusal-eval.mjs
```

### 3. Supabase 数据库与 Edge Function 部署
1. 在 Supabase SQL Editor 按需执行 `supabase/` 下的迁移脚本（如 `migration-v9.2-community-posts.sql`、`migration-v9.3-identity.sql`）。
2. 如需清理上线前遗留的测试贴与示例种子贴，运行 [supabase/cleanup-test-posts.sql](supabase/cleanup-test-posts.sql)。
3. 部署服务端 AI 代理（智谱 Key 绝不写入前端）：
```bash
supabase functions deploy zhipu-proxy --project-ref <your-project-ref> --no-verify-jwt
supabase secrets set ZHIPU_API_KEY=<your-key> DAILY_AI_LIMIT=60 AI_MAX_TOKENS=1200 UPSTREAM_TIMEOUT_MS=30000
```
4. 将构建产物 `dist/` 直接上传至静态托管平台（如 TRAE Site、Cloudflare Pages、Netlify 或 Vercel）即可上线。

---

## 已知局限与下一步计划

1. **委婉口语泛化持续迭代**：当前公开评测已覆盖 20 题 AI 对比、50 题路由回归、25 题留出对抗样本与 **120 题跨校拒答/防串校专项集（119/120）**，下一步将继续提升委婉口语表达（如「因病想转到老家附近的学校读书」）的语义召回率。
2. **真实学生可用性测试与试点**：正在按 `docs/usability-test-minimal.md` 招募 5–10 名非项目组同学完成真实任务实测并公开脱敏记录。
3. **社区内容治理**：继续完善基于邮箱 OTP 验证的高校授权人/校园大使协同核验流程，让各校同学能够直接提交条款纠错与年度更新。
