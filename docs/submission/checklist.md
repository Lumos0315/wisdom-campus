# 提交材料清单（最新同步版）

> 状态说明：✅ 已完成并可复现验证；⬜ 需本人真实执行/操作，绝不用模板或假数据替代。

## 已完成（代码、文档与公开证据已对齐）

| 材料 | 位置 | 备注 |
|---|---|---|
| ✅ 项目根目录 README | `README.md` | 含项目定位、架构、5 步证据链、三组评测口径、隐私边界、本地部署与「冲奖证据与提交材料」章节 |
| ✅ 300 字项目简介 | `docs/submission/project-intro-300.md` | 已刷新为 365 校 40,485 条 + 批注本最新版口径 |
| ✅ 参赛帖更新正文 | `docs/submission/topic-609750-v10-update.md` | 已统一为最新实时数据与功能口径（含五大引擎与 120 题评测），清除所有历史旧版本冲突 |
| ✅ 3 分钟视频脚本 | `docs/submission/video-script-3min.md` | 时间轴、旁白、操作、备用口播 |
| ✅ 评委 Q&A 10 问 | `docs/submission/qa-10.md` | 含「为什么用户较少」「评测是否自说自话」等关键追问应答 |
| ✅ 一页纸 PDF 源文件 | `docs/submission/one-pager.html` / `one-pager.pdf` | A4 单页简介 |
| ✅ 6 张最新批注本截图 | `docs/submission/screenshots/` | 已全部更新为最新版「批注本」高清实机界面 |
| ✅ 20 题 AI 评测集与前后对比 | `eval/cases.json`、`eval/ai-draft-baseline-results.json`、`eval/ai-draft-eval-results.json` | 可用率 85%→100%、全称承诺 15%→0%、安全 3/4→4/4、接口错误 0 |
| ✅ 50 题路由回归评测 | `eval/routing-eval-results.json` | 50/50 通过（模块 Top-1 由 82.5% 提升至 100%、安全分流 100%、低置信度 100%） |
| ✅ 25 题留出/对抗样本评测 | `eval/routing-adversarial-results.json` | 未调优留出集：安全分流 3/3、低置信度 2/2、模块直达 10/20，混淆矩阵完整公开 |
| ✅ 120 题跨校拒答与防串校专项评测 | `tests/refusal-eval.mjs`、`eval/refusal-eval-results.json` | 119/120（99.2%）：诚实拒答 40/40、零串校 30/30、双校对比与安全拦截 20/20、互斥议题 29/30，已接入 `/eval/` 页面展示 |
| ✅ 冲奖互动亮点升级 | `src/lib/share-card.js`、`src/components/ai-answer.js`、`src/pages/handbook.js` | 首屏双校原地批注对比、一键生成可转发高清批注卡片 PNG、4 个 AI 专项工具真 SSE 流式输出 |
| ✅ 公开透明账本与评测页 | 线上 `/transparency/` 与 `/eval/` | 动态同步线上实时条数，展示全部对比数据与边界 |
| ✅ 线上工程加固 | 源码与 `dist/` | SEO/OG 绝对地址与 1200×630 大图卡、地图 `ResizeObserver` 0 宽自愈、自定义 `404.html` + SPA 未知路由双接管、`max_tokens=1200`、首屏 CLS 占位、手册 2.5s 冷启动缓存 |
| ✅ 清理线上测试贴 SQL | `supabase/cleanup-test-posts.sql` | 附先预览后删除的安全事务语句，供 Supabase SQL Editor 一键执行 |
| ✅ 可用性测试手册与模板 | `docs/usability-test-plan.md`、`docs/usability-test-minimal.md`、`eval/usability-record-template.csv` | 含 10 人完整版与 5 人降门槛版记录模板 |
| ✅ 试点联系与 30/60/90 | `docs/pilot-outreach.md` | 3 套联系文案、试点范围与跟踪表 |

## 仍待本人手动执行（绝不伪造）

| 事项 | 具体操作 | 完成标志 |
|---|---|---|
| ✅ 清理线上 Supabase 测试贴 | 已于 2026-12-15 在 Supabase SQL Editor 执行 `supabase/cleanup-test-posts.sql` | 删除 11 条测试/示例贴（1 条「评测测试贴请忽略」+ 10 条「【示例】」种子贴），复查残留 0 |
| ✅ 推送公开代码仓库 | 最新 `source/` 已推送至 https://github.com/Lumos0315/wisdom-campus （About 已填线上地址与 Topics，含 v9.3 Release） | 公开可访问，首页正常渲染 `README.md`，含 LICENSE、评测脚本与结果 |
| ⬜ 5–10 人真实可用性测试 | 按 `docs/usability-test-minimal.md` 邀请 5 名非项目组同学完成真实查校规任务 | `eval/usability-record-template-minimal.csv` 填满 5 行真实记录 |
| ⬜ 录制新版 3 分钟演示视频 | 使用最新「批注本」线上站点重新录制 3 分钟实机演示并替换参赛帖旧视频 | MP4 ≤ 3 分钟，无 localhost/个人信息，全程与线上最新版一致 |
| ⬜ 重新部署 Edge Function | 若已改 `supabase/functions/zhipu-proxy/index.ts`，执行 `supabase functions deploy zhipu-proxy` | 线上长条款回答不再在 700 token 处截断 |

## 提交前最后检查

1. 线上首页、`/transparency/`、`/eval/` 与任意无效路径（触发 `404`）均可正常打开。
2. 分享线上链接至微信/QQ/飞书群，确认能正常展示标题、摘要与 `og-cover-v9.png` 大图卡。
3. 社区列表中无「评测测试贴请忽略」与刷屏示例贴。
4. 视频里不出现 `localhost`、个人邮箱/学号或私密聊天窗口。
5. 所有材料口径统一为 **365 所高校、40,485 条实时公开规定、4 个 AI 专项工具、247 篇离线通用目录**，且不虚夸「官方合作」或「万级真实用户」。
