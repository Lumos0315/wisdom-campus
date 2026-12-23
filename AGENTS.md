# AGENTS.md — WisdomCampus（智识校园）开发与交接指南

本项目为 **WisdomCampus（智识校园）**，2026 TRAE AI 全国大学生创造力大赛参赛作品（线上站点：`https://37ni49zdkqqnbtrl1t7.traesite.cn/`，技术栈：Vite 6 + 原生 ES Modules + 按需 ECharts + jsPDF，首屏已彻底移除 GSAP 改为原生 Web Animations / IntersectionObserver）。

---

## 1. 接手第一步：立刻运行全量回归与构建

近期已连续完成多轮重构与功能升级，**接手后请先在本地终端运行以下 PowerShell 5.1 命令**，确认 40 项逻辑护栏、160 项引擎与全站精度单测与生产构建 100% 通过：

```powershell
Set-Location "D:\trae下载\temp_20261203_10\source"
npm run test:logic; if ($?) { node tests/upgrade-v10-tests.mjs }; if ($?) { npm run build }
```

- `npm run test:logic`：`tests/logic-tests.js`（40 项静态与逻辑护栏，CommonJS）
- `node tests/upgrade-v10-tests.mjs`：160 项引擎与全站精度单测（ESM，含 **#26 动态导入校验**、**#69 CSS/宣纸/图标校验**、**#70 批注本色彩校验**、**#80 ECharts 按需瘦身校验**、**#83 零 GSAP 首屏减负校验**、**#84–#105 v13/v14 模块校验**、**#106–#116 v15 多校深度研报/主包拆瘦/抽屉研判台/审计页修复/时间轴导出/评测页检索校验**、**#117–#126 v16 主包二次爆破/学年政策日历引擎/离线 PWA Service Worker/扩展备份与体验精修校验**、**#127–#140 原生双端 `WCNative` 桥接/全站零静态耦合/全站统一剪贴板与防崩溃存储护栏**、**#141–#145 v17 毕业与保研资格全景预警中心**、**#146–#160 v18 决战版三大旗舰引擎：奖助学金互斥选优全额测算器 + 校园权益申诉与维权证据链工作台 + 首页决策驾驶舱与整库档案备份互通**）
- `npm run build`：Vite 生产构建，输出至 `dist/`

---

## 2. 不可违背的铁律（Hard Guardrails）

1. **严禁在 `package.json` 中添加 `"type": "module"`**：`tests/logic-tests.js` 依赖 CommonJS 运行，添加后会直接导致 40 项护栏失败。
2. **视觉与适配底线**：
   - 严格保持暖纸 `#F7F6F2` + 墨色 `#1A1A18` + 朱砂红 `#C23B22`「批注本」视觉体系（含 `pdf-export.js` 与 `share-card.js`）。
   - 保持亮/暗双主题与 **390px 移动端适配**，不破坏既有交互与可达性。
3. **循证与安全护栏**：
   - **反幻觉 / 防串校**：查不到目标高校公开条文必须如实说明，严禁混入或编造外校规定。
   - **本地隐私脱敏**：发帖、回复、AI 精修、群通知解析前必须经 `maskSensitiveInput`（`src/lib/action-kit-engine.js`）隐藏手机号、身份证号、邮箱与学号。
4. **静态护栏红线（`tests/logic-tests.js` 强校验）**：
   - `src/components/ai-answer.js`：必须保留 `发帖求助：把已核查范围告诉同学`、`draftType: 'help'`、`draftSchool:`、`buildGroundedDraft`、`fetchAiEnhancement`、`askShareCardBtn`；禁止出现 `网络偏慢，仍在核对`、`办理步骤 ${idx + 1}`。
   - `src/lib/handbook-db.js`：禁止出现 `8,178`、`edu.cn/campus/`、`buildOfflineFallbackRows`、`buildPolicyHistoryNodes` 或写死旧校数。
   - `src/components/conflict-map.js`：必须保留 `ResizeObserver`，禁止写死旧校数。
5. **Windows PowerShell 5.1 语法**：串联命令请使用 `; if ($?) { ... }`，不要使用 `&&`。

---

## 3. 已沉淀的公共工具与纯逻辑层（优先复用，勿重复造轮子）

| 模块路径 | 核心职责与已导出关键能力 |
| :--- | :--- |
| `src/lib/supabase-config.js` | 统一 Supabase 连接配置兜底层：`DEFAULT_SUPABASE_URL`、`DEFAULT_SUPABASE_ANON_KEY`、`getSupabaseUrl`、`getSupabaseAnonKey`、`getSupabaseHeaders`、`isSupabaseFeatureEnabled` |
| `src/lib/echarts-lite.js` | 按需 ECharts 轻量化入口（`echarts/core` 仅注册 8 个组件），导出 `getEchartsLite` 与 `getEchartsWithChinaMap` |
| `src/lib/route-state.js` | 全站 URL 深链编解码纯函数层：`parseRouteFromLocation`、`buildRouteHash`、`syncRouteHash` |
| `src/lib/bookmarks.js` | 个人校规收藏夹与批注笔记本（隐私脱敏持久化）：`listBookmarks`、`toggleBookmark`、`updateBookmarkNote`、`filterBookmarks`、`formatBookmarksMarkdown` |
| `src/components/photo-ocr-modal.js` | 拍图/粘贴/拖拽识校规弹层，一键联通查官网、通知核验台与照妖镜 |
| `src/lib/handbook-db.js` | 数据库查询与缓存层（含暖缓存防误清空、`fetchSchoolRowsFast` 单校合并去重与 `noFullFallback` 保护） |
| `src/lib/format-utils.js` | `readLS`、`writeLS`、`readLSString`、`writeLSString`、`removeLS`、`formatDateTime`、`extractDomain`、`sanitizeFilename`、`downloadBlobFile`（全站安全本地存储与下载统一复用） |
| `src/lib/handbook-analytics.js` | 从 `handbook-db.js` 拆出的 8 个纯分析函数：`extractSearchKeywords`、`verifyCrossSources`、`countSchoolsByTopic`、`computeSchoolCompleteness`、`buildYearCategoryHeatmap`、`matchConflictRowsByQuery`、`buildSingleSchoolTimelineNodes`、`buildTimelineYearNodes` |
| `src/lib/answer-helpers.js` | `inferSimulatorScenario`、`renderQuerySchoolText`、`resolveCompareTopic`、`parseAiEnhancementPayload`、`formatAiEnhancementError`、`buildGroundedDraft` 等 |
| `src/lib/text-signals.js` | 轻量零副作用脱敏与结构化信号提取层：`maskSensitiveInput`、`extractStructuredSignals`（主包首屏共享，避免拖入 `action-kit-engine.js`） |
| `src/components/inspector-opener.js` | 原文抽屉按需懒加载代理：`openEvidenceInspector`、`closeEvidenceInspector`（全站 100% 模块已切换，零静态导入 `inspector-drawer.js`） |
| `src/components/school-switcher-opener.js` | 选校弹窗按需懒加载代理：`openSchoolSwitcherDialog`（全站 100% 模块已切换，零静态导入 `school-switcher.js`） |
| `src/lib/policy-calendar-engine.js` | 全年 19 节点（覆盖 12 个月）高校政策日历引擎：`CALENDAR_EVENTS`、`POLICY_CALENDAR_STORAGE_KEY`、`buildSchoolPolicyCalendar`、`buildPolicyCalendarIcs`、`formatPolicyCalendarMarkdown` |
| `src/components/policy-calendar-modal.js` | 高校学年政策日历交互弹窗（`.ics` 导出提前 3 天提醒 + `.md` 清单），已接通路线图/课表/我的/发现页/通知核验台/循证办事包/毕业保研预警/`/calendar` |
| `src/lib/graduation-audit-engine.js` + `src/components/graduation-audit-modal.js` | **v17 旗舰引擎 · 毕业与保研资格全景预警中心**：6 维官网红线正则提取与 0ms 体检（学位绩点/挂科警示/四六级/体测/保研/论文查重）、3 套预设画像、双环朱砂 SVG 仪表盘、**三校同步压力测试**、Markdown 与 A4 批注本打印 PDF 导出（已接入 `/audit`、个人中心、手册页、发现页、决策驾驶舱） |
| `src/lib/scholarship-aid-engine.js` + `src/components/scholarship-aid-modal.js` | **v18 旗舰引擎 · 奖助学金与勤工助学全额测算器**：7 大国家/校级资助通道 + 2024–2026 提标口径 + **国奖/国励志/校奖互斥冲突求解器** + 构成瀑布图 + `.ics` 日历提醒 + A4 批注本打印方案（已接入 `/aid`、决策驾驶舱、个人中心、手册页、发现页） |
| `src/lib/campus-appeal-engine.js` + `src/components/campus-appeal-modal.js` | **v18 旗舰引擎 · 校园权益申诉与维权证据链工作台**：5 大高频维权场景 + 教育部令第 41 号法定窗口倒计时 + 证据完备度评分 + 脱敏 A4 正式书面申诉卷宗 + 双角色理性沟通话术 + 三级法定救济路线（已接入 `/appeal`、决策驾驶舱、个人中心、手册页） |
| `src/components/decision-cockpit.js` | **v18 首页「我的校园决策驾驶舱」**：按需懒挂载于首页（零首屏包体增长），跨模块实时聚合毕业红线、奖助叠加额、维权卷宗与本机知识资产，一键直达工作台或整库 JSON 备份（`/cockpit`） |
| `src/lib/pwa-register.js` + `sw.js` | 同源应用壳离线 Service Worker 引擎（`wc-shell-v16`，不拦截跨站 Supabase/AI，原生客户端自动跳过）与桌面安装支持：`initPwaRuntime`、`getPwaRuntimeStatus`、`promptPwaInstall` |
| `src/lib/native-bridge.js` | 统一 Android / Windows 原生桥接层：`getNativePlatform`、`isNativeApp`、`getNativeInfo`、`syncNativeTheme`、`triggerNativeHaptic`、`encodeContentToBase64`、`tryNativeSaveFile`、`tryNativePrintHtml`、`tryNativeOpenExternal`、`handleNativeBackPress`、`initNativeBridge` |
| `apps/android/` | Android 旗舰原生工程（AndroidX + `WebViewAssetLoader` + `FileProvider` + `MediaStore` + `PrintManager` + `CustomTabs` + `onShowFileChooser` + `OnBackPressedCallback` + 4 大长按快捷方式）；`node apps/android/sync-www.mjs` 同步 `dist/`，配合便携 JDK17/SDK34/Gradle 编译签名输出 `release/WisdomCampus-v16-android.apk` |
| `apps/desktop/` | Windows 桌面原生工程（Electron 33.4.11 + `wcapp://local/` 特权协议 + 系统托盘 + `Alt+Shift+W` + 原生 `printToPDF` + `verify-native-ux.js` 真引擎双端验机）；`node apps/desktop/sync-www.mjs` 同步并生成多尺寸 `icon.ico`，`electron-builder --win portable --x64` 输出 `release/WisdomCampus-v16-win-x64.exe` |
| `src/lib/action-kit-engine.js` | `maskSensitiveInput`、`buildActionChecklist`、`computeActionKitReadiness`（红线就绪度门禁）、`buildActionKitIcs`（RFC 5545 `.ics` 导出）、`parseCampusNotice`、`compareNoticeWithOfficialClause`、`formatNoticeAuditMarkdown` |
| `src/lib/simulator-engine.js` | 5 大场景（`transfer`/`cet`/`defer`/`dorm`/`scholarship`）、`evaluateScenario`、`computeCounterfactualHints`（反事实一键破局路径）、`computeNationalBenchmark` |
| `src/lib/factcheck-engine.js` | 9 条高危冲突规则 + 5 组打假预设、`auditClaimsAgainstCorpus`、`formatFactCheckMarkdownReport` |
| `src/lib/campus-passport-engine.js` | 8 维本科校规护照体检与双校 PK 引擎 |
| `src/lib/roadmap-engine.js` | 四年避坑路线图数据与推演 |
| `src/lib/share-card.js` | 8 模式 2x PNG 批注分享卡（`SHARE_CARD_MODES`: `single` / `compare` / `factcheck` / `simulator` / `radar` / `passport` / `passportPk` / `noticeAudit`） |
| `src/components/feedback.js` | `showToast`、`wireDialogLightDismiss`、`openSheetDialog`、`renderEmptyState`、`renderSkeletonCards`、`withBusyButton`（防连点提交）、`openConfirmDialog`（默认聚焦取消按钮的确认弹窗）、`copyTextWithToast`（全站 100% 统一剪贴板复制 + WebView `execCommand` 降级兜底） |
| `src/components/page-ui.js` | 零副作用公共纯渲染组件层：`renderPageHeaderHtml`（已覆盖全部 5 大子页）、`renderFormFieldHtml`、`renderDialogFooterHtml`、`renderStatStripHtml`、`renderShortcutTileHtml`、`renderArchiveRowHtml`、`renderCourseCardHtml`、`renderCommunityPostCardHtml`、`renderScheduleCardHtml`、`renderChecklistItemHtml`（`action-kit.js` 与 `notice-auditor.js` 共享） |
| `src/pages/me.js` | 个人中心页及纯函数 `filterArchiveItems`、`formatArchiveMarkdown` |
| `src/pages/timetable.js` | 智能课表页及纯函数 `parseWeeksText`、`formatWeeks`、`normalizeCourse`、`normalizeAiDay`、`parseAiCourseJson`、`filterCoursesByWeek`、`buildAiCourseDrafts`、`parseTimeRangeMinutes`、`detectTimetableConflicts`、`pickNextTodayCourse`、`buildTimetableIcs`（含 JSON 备份/恢复与粘贴截图） |
| `src/pages/community-views.js` | 问学长/广场页及纯函数 `resolvePostDraftDefaults`、`filterAndSortCommunityPosts`、`countMaskedPrivacyHits`（含静态工具栏防 IME 失焦、脱敏草稿自动保存 `FORUM_DRAFT_KEY`、深链同步） |
| `src/lib/research-report-engine.js` | 多校政策深度调研报告引擎：`REPORT_DIMENSIONS`、`REPORT_PRESETS`、`buildMultiSchoolResearchReport`、`formatResearchReportMarkdown`、`formatResearchReportPrintHtml` |
| `src/components/research-report-modal.js` | 多校政策深度研报弹窗（2–4 校并发查库、8 维分歧矩阵、导出 `.md` 与独立排版打印 PDF），已接通 `/discover`、选校筛查、榜单、抽屉、三校对照与 `/report` |
| `src/lib/school-screener-engine.js` | 365 校政策条件反向选校筛查引擎：`SCREENER_CRITERIA`、`SCREENER_PRESETS`、`evaluateSchoolAgainstCriteria`、`screenSchoolsByPolicy`、`formatScreenerCsv`、`formatScreenerMarkdown` |
| `src/components/school-screener.js` | 选校筛查交互视图（`#discover?tab=screener`），含预设组合、防 IME 搜索、多选 PK 联动与 CSV/MD 导出 |
| `src/lib/workspace-backup.js` | 全站本机数据一键打包与跨设备恢复：`BACKUP_SCHEMA_VERSION`、`buildWorkspaceBackupBundle`、`parseWorkspaceBackupBundle`、`restoreWorkspaceBackupBundle` |
| `src/components/handbook-ai-tools.js` | 4 大 AI 专项工具及纯函数 `loadToolHistory`、`saveToolHistoryEntry`、`clearToolHistory`、`buildLocalToolTemplate`（0 联网本地框架）、`formatToolReportMarkdown` |
| `src/lib/pdf-export.js` | 朱砂红批注本风格新生入学包 PDF 导出（复用 `downloadBlobFile` / `sanitizeFilename`，末尾可选追加个人校规批注笔记附录页） |

---

## 4. 五大核心引擎与事件总线约定

事件总线位于 `src/lib/bus.js`（`bus`、`appState`、`esc`）：

- **全局 8 维护照 PK 联动**：首页、多校对比（`ai-answer.js`）、双校六维雷达（`school-radar.js`）、全国冲突地图（`conflict-map.js`）以及 AI 幻觉照妖镜串校命中（`factcheck-arena.js`）均已打通：
  ```js
  bus.emit('navigate', 'home');
  setTimeout(() => bus.emit('passport:open-pk', { schoolA, schoolB }), 120);
  ```
- **双校六维政策雷达（`src/components/school-radar.js`）**：支持一键左右互换（`#radarSwapBtn`）、最大分差高亮与单边缺口统计（`findRadarKeyDifferences`）、移动端「仅看有差异维度」筛选（`#radarDiffOnlyBtn`），5/6 维度直连资格决策沙盘。
- **资格决策沙盘（`src/components/policy-simulator.js`）**：触发红线或待确认时自动渲染 `#simWhatIfBar`（**一键模拟破局路径**），点击即改条件重算。
- **循证办事包 & 校园通知核验台（`action-kit.js` / `notice-auditor.js`）**：两者均支持一键导出 RFC 5545 `.ics` 日历提醒（提前 1 天 `VALARM` + 官网原文 `URL`），并双向打通；通知核验台同时直连学年政策日历（`#naOpenCalendarBtn`），且与沙盘、照妖镜三端弹窗均已全量切换轻量懒加载代理（`inspector-opener.js` / `school-switcher-opener.js`）。
- **60 秒评委演示剧场（`src/components/showcase-theater.js`）**：`⌘K` 支持 `/demo`、`/pk`、`/passport`、`/roadmap` 快捷指令。

---

## 5. 后续优化建议

- **高价值继续推进方向**：
  1. 可将 `src/pages/handbook.js`、`src/pages/discover.js` 等其余页面的弹窗与表单逐步接入 `src/components/page-ui.js` 与 `openConfirmDialog` / `withBusyButton`。
  2. 为每次新增引擎或公共组件纯逻辑同步在 `tests/upgrade-v10-tests.mjs` 追加单元测试，保持 `npm run test:logic` + `upgrade-v10-tests.mjs` + `npm run build` 全绿。
