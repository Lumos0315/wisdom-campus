# WisdomCampus 产品白皮书（v7.0 Living Crystal · 校园知识生命体版）

> **核心定位**：把 WisdomCampus 从「静态问答站」进化为**会新陈代谢、可逐条核验、敢公开账本**的校园经验传承生命体；采用极简无 SVG 透明磨砂水晶工作台与双主题 WebGL 液态鼠标流体交互背景。

---

## 1. 视觉与交互体验升级（极简无 SVG + 鼠标流体回归）

1. **双主题 WebGL Stable Fluids 鼠标流体回归**（[js/fluid.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/fluid.js)）：完整保留并升级原创半拉格朗日对流流体背景，穿透透明磨砂水晶窗口全屏跟手响应；晴空模式呈清透冰蓝/淡紫/暖珀水彩涡旋，深空模式呈璀璨暖金/星蓝流光；自动遵循 WCAG 2.2.2 静谧模式、`prefers-reduced-motion` 与无头降级，WebGL 不可用时无缝回退 Canvas 2D 双主题流体粒子，并保留主按钮磁性交互。
2. **极简少贴图 + 全站零 SVG 设计**：彻底移除全站 16 组旧版厚重黑底拟物贴图与全部 SVG 图标/底图，全新定制 1 枚现代极简棱镜书页品牌主标（[brand-mark-v7.png](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/assets/brand-mark-v7.png)）；侧栏、版块、搜索框、下拉箭头与空状态全面采用纯 CSS 现代几何晶体微标，校园指路示范图改用纯 Canvas 2D 高清 PNG 渲染。

---

## 2. 总体计划书全量工作包落地清单（WP0–WP10 + S1/S3/S4）

| 工作包 | 核心实现模块 | 关键能力与验收落点 |
| :--- | :--- | :--- |
| **WP0 地基修复 + S4 反滥用** | [ask.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/ask.js)、[reveal.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/reveal.js)、[community.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/community.js)、[shell.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/shell.js) | 根治旗舰会话吞新提问（主框隔离 + 60s 释放 + 退出护栏）；无头/减动效瞬显降级；会话级浏览去重与低阈值隐藏；清理虚构校名与测试垃圾帖；全帖举报 +「我的档案」审核队列；247 手册口径全站统一；提问框前置匿名提示；设备级防刷冷却与上限护栏 |
| **WP1 新陈代谢 + S1 纠错 + 服务时刻表** | [metabolism.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/metabolism.js)、[forum.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/forum.js) | 四类腐朽周期（永久 365d / 届别 270d / 年度 180d / 运营 45d）；检索按「置信 × 新鲜度」排序；卡片显示「最后确认 X 天前」+「✓ 本届仍准确」(+2 声望)+ S1「报告过期/有误」；严重过期温和遮罩不删原文；内置 5 大校园服务时刻表（快递/食堂/澡堂/校车/图书馆），首页问「快递站几点关门」秒级命中 |
| **WP2 证据树与信任等级 + 一键沉淀** | [evidence-tree.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/evidence-tree.js)、[ask.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/ask.js) | A/B/C/D 四级证据体系与逐步可点击徽标；点开弹出完整证据链（条款/自愿届别/核验时间）；D 级显式示弱并前置「找真人帮我看」；多来源分歧并排显示「待本校学生裁决」；「✦ 这解决了 → 一键沉淀为经验帖」手动正循环回流知识库 |
| **WP3 毕业交接仪式（MVP）** | [living-modules.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/living-modules.js)、[forum.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/forum.js) | 离校 90 天倒计时 + 「给下一届的三封信」（学业/生活/遗憾）模板 + 届别交接档案 + 学弟学妹「认领传承」点亮双方永久传承人徽章 |
| **WP4 校历引擎与四年陪伴 + 课表升级** | [living-modules.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/living-modules.js)、[ask.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/ask.js)、[shell.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/shell.js) | 7 大通用校历节点智能推送（100% 站内库存）；本机按学期问题档案（标已解决/待跟进）+ 跨会话「上次问过 X」关联 + AI 届别人格；课表升级单双周切换、今日高亮、「下一节课」实时条与默认关闭的本机暂存隐私开关 |
| **WP5 经验打捞器（粘贴 MVP）** | [living-modules.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/living-modules.js) | 粘贴群聊/长文 → 正则自动抹除手机号/邮箱/学号/宿舍门牌（精准放行行政楼/教学楼公共窗口）并高亮人工复核 → AI 提炼 + 离线拆卡兜底 30 秒产出 ≥2 张 C 级可编辑经验卡 |
| **WP7 公开透明面板 + S3 数据清单** | [transparency/index.html](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/transparency/index.html) | 独立 `/transparency/` 公开账本：统一 247 手册口径、四类腐朽分布条、待核验队列长度、累计真人核验、检索次数与平均耗时、AI 沉淀率（均带回溯链接）+「我们存什么 / 绝不存什么」数据清单 |
| **WP8 社区激活与体验补全** | [ask.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/ask.js)、[forum.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/forum.js)、[shell.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/shell.js) | 「找真人帮我看」自动携带 AI 草稿与已查依据转接待帮区；切校即时感知条；沉浸式刷升级为「传承精选」（≥12 张连刷不空）；首页「▶ 30 秒走一遍闭环」一键演示 |
| **WP9 运维加固（全免费 0 元）** | [supabase-weekly-backup.yml](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/.github/workflows/supabase-weekly-backup.yml)、[keepalive-ping.yml](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/.github/workflows/keepalive-ping.yml)、[zhipu-proxy/index.ts](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/supabase/functions/zhipu-proxy/index.ts)、[media-annotator.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/media-annotator.js) | 每周日 `pg_dump` 自动备份（存 90 天 artifact）；每周五首页与 `/transparency/` 保活 ping；`zhipu-proxy` 内存 + Postgres 双层限流（30 次/日/设备返回中文 429）；附图优先上传 Supabase Storage `campus-media` bucket（未配置自动回退） |
| **WP10 账号绑定 MVP（双轨身份）** | [index.html](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/index.html)、[living-modules.js](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/js/living-modules.js)、[migration-v7-living-campus.sql](file:///C:/Users/jld03/.gemini/antigravity/scratch/WisdomCampus/supabase/migration-v7-living-campus.sql) | 游客体验轨（本机零门槛）+ **邮箱 OTP 绑定积累轨（绝不收集手机号）**；发表自由选择「匿名发表 / 署名发表」；SQL 完整预留高校入驻三张治理表 `orgs` / `org_admins` / `campus_scope` 与 RLS 策略 |
