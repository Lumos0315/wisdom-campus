/* ==========================================================================
   WisdomCampus v10 · 四大循证引擎全量单元测试
   覆盖：循证办事包 / 校园通知核验台 / AI 幻觉照妖镜 / 资格决策沙盘
   运行：node tests/upgrade-v10-tests.mjs
   ========================================================================== */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AI_TOOLS, buildLocalToolTemplate, clearToolHistory, formatToolReportMarkdown, loadToolHistory, saveToolHistoryEntry } from '../src/components/handbook-ai-tools.js';
import { EVIDENCE_CHAIN_COLORS } from '../src/components/evidence-chain.js';
import { extractInspectorTimelineItems, filterInspectorPeerRows } from '../src/components/inspector-drawer.js';
import { formatTimelineMarkdown } from '../src/components/timeline.js';
import { openConfirmDialog, withBusyButton } from '../src/components/feedback.js';
import {
  renderArchiveRowHtml,
  renderCommunityPostCardHtml,
  renderCourseCardHtml,
  renderDialogFooterHtml,
  renderFormFieldHtml,
  renderPageHeaderHtml,
  renderScheduleCardHtml,
  renderShortcutTileHtml,
  renderStatStripHtml
} from '../src/components/page-ui.js';
import { computeDiffDivergenceScore, extractDimension } from '../src/components/policy-diff.js';
import { RADAR_DIMENSIONS, findRadarKeyDifferences, formatRadarMarkdownReport, scorePolicyDimension, summarizeRadarComparison } from '../src/components/school-radar.js';
import { buildSchoolScoreCsv } from '../src/components/school-score.js';
import { getClientDeviceId, parseSseLines } from '../src/lib/ai-stream.js';
import { buildGroundedDraft, buildRefusalHelpDraft, buildRelatedFollowUpQuestions, buildResultEvidenceChainStates, cleanAiLeadText, extractAnswerKeyBadges, formatAiEnhancementError, formatAnswerCitationMarkdown, inferSimulatorScenario, parseAiEnhancementPayload, renderQuerySchoolText, resolveCompareTopic } from '../src/lib/answer-helpers.js';
import { filterBookmarks, formatBookmarksMarkdown, getBookmark, isBookmarked, listBookmarks, removeBookmark, toggleBookmark, updateBookmarkNote } from '../src/lib/bookmarks.js';
import { buildRouteHash, parseRouteFromLocation } from '../src/lib/route-state.js';
import { SCREENER_CRITERIA, SCREENER_PRESETS, evaluateSchoolAgainstCriteria, formatScreenerCsv, formatScreenerMarkdown, screenSchoolsByPolicy } from '../src/lib/school-screener-engine.js';
import { REPORT_DIMENSIONS, REPORT_PRESETS, buildMultiSchoolResearchReport, formatResearchReportMarkdown, formatResearchReportPrintHtml } from '../src/lib/research-report-engine.js';
import { extractStructuredSignals as extractSignalsStandalone, maskSensitiveInput as maskSensitiveStandalone } from '../src/lib/text-signals.js';
import { CALENDAR_EVENTS, POLICY_CALENDAR_STORAGE_KEY, buildPolicyCalendarIcs, buildSchoolPolicyCalendar, formatPolicyCalendarMarkdown } from '../src/lib/policy-calendar-engine.js';
import { getPwaRuntimeStatus, initPwaRuntime, promptPwaInstall } from '../src/lib/pwa-register.js';
import { encodeContentToBase64, getNativeInfo, getNativePlatform, handleNativeBackPress, isNativeApp, tryNativeOpenExternal, tryNativePrintHtml, tryNativeSaveFile } from '../src/lib/native-bridge.js';
import { BACKUP_SCHEMA_VERSION, POLICY_CALENDAR_BACKUP_KEY, ROADMAP_DONE_BACKUP_KEY, buildWorkspaceBackupBundle, parseWorkspaceBackupBundle, restoreWorkspaceBackupBundle } from '../src/lib/workspace-backup.js';
import { SHOWCASE_ACTS } from '../src/components/showcase-theater.js';
import { PASSPORT_DIMENSIONS, PASSPORT_PK_PAIRS, PASSPORT_PROFILES, auditCampusPassport, compareCampusPassports, formatPassportMarkdown, formatPassportPkMarkdown } from '../src/lib/campus-passport-engine.js';
import { ROADMAP_STAGES, buildFourYearRoadmap } from '../src/lib/roadmap-engine.js';
import { filterCommunityFeed, mergeCommunityFeeds, normalizePost, normalizeTextNewlines } from '../src/lib/community-store.js';
import { extractDomain, formatDateTime, downloadBlobFile, sanitizeFilename } from '../src/lib/format-utils.js';
import { buildYearCategoryHeatmap, computeSchoolCompleteness, fetchSchoolRowsFast, verifyCrossSources } from '../src/lib/handbook-db.js';
import { iconSvg } from '../src/lib/icons.js';
import {
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  getSupabaseAnonKey,
  getSupabaseHeaders,
  getSupabaseUrl,
  isSupabaseFeatureEnabled
} from '../src/lib/supabase-config.js';
import { buildSingleSchoolTimelineNodes, buildTimelineYearNodes, computeClauseSentenceDiff, extractSearchKeywords, matchConflictRowsByQuery } from '../src/lib/handbook-analytics.js';
import { applyNaturalFilters, classifyStances, currentSemesterStart, filterConflictPoints, pickSchoolServiceRows, scoreSearchPool, summarizeHandbookCategories } from '../src/lib/handbook-search.js';
import { buildFreshmanPackMetadata, paginatePdfBlocks, selectFreshmanPackRows, truncateClean } from '../src/lib/pdf-export.js';
import { answerKeyOf, applyVoteDelta } from '../src/lib/supabase-extra.js';
import { FORUM_DRAFT_KEY, countMaskedPrivacyHits, filterAndSortCommunityPosts, resolvePostDraftDefaults } from '../src/pages/community-views.js';
import { filterArchiveItems, formatArchiveMarkdown } from '../src/pages/me.js';
import { buildAiCourseDrafts, buildTimetableIcs, detectTimetableConflicts, filterCoursesByWeek, formatWeeks, normalizeAiDay, normalizeCourse, parseAiCourseJson, parseTimeRangeMinutes, parseWeeksText, pickNextTodayCourse } from '../src/pages/timetable.js';
import {
  SAMPLE_CAMPUS_NOTICES,
  applyDraftPlaceholders,
  buildActionChecklist,
  buildActionKitIcs,
  buildCounselorMessage,
  buildFormalApplicationDraft,
  compareNoticeWithOfficialClause,
  computeActionKitReadiness,
  extractDomainSafe,
  formatActionKitChecklistText,
  formatNoticeAuditMarkdown,
  maskSensitiveInput,
  parseCampusNotice
} from '../src/lib/action-kit-engine.js';
import { SHARE_CARD_MODES } from '../src/lib/share-card.js';
import {
  FACTCHECK_PRESETS,
  auditClaimsAgainstCorpus,
  buildCalibratedReply,
  detectClaimConflict,
  findFirstNumericDiff,
  formatFactCheckMarkdownReport,
  splitAtomicClaims
} from '../src/lib/factcheck-engine.js';
import {
  SIMULATOR_SCENARIOS,
  compareDualSchoolSimulation,
  computeCounterfactualHints,
  computeNationalBenchmark,
  evaluateScenario,
  extractPolicyThresholds,
  formatSimulatorMarkdownReport
} from '../src/lib/simulator-engine.js';

const TEST_SOURCE_URL = 'https://37ni49zdkqqnbtrl1t7.traesite.cn/transparency/';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('Running WisdomCampus v10 4-Engine tests...');

test('1. 本地隐私脱敏：自动隐藏手机号、邮箱、身份证号与学号', () => {
  const raw = '我是张三，学号：2024010203，手机 13800138000，邮箱 stu@example.com，身份证 43070220040101123X';
  const masked = maskSensitiveInput(raw);
  assert.ok(!masked.includes('13800138000'));
  assert.ok(!masked.includes('stu@example.com'));
  assert.ok(!masked.includes('43070220040101123X'));
  assert.ok(!masked.includes('2024010203'));
  assert.ok(masked.includes('[手机号已隐藏]'));
});

test('2. 循证办事包：从命中官网条款自动抽取时间、材料、部门与防跑空红线', () => {
  const kit = buildActionChecklist({
    school: '湖南文理学院',
    topicLabel: '转专业',
    query: '湖南文理学院 转专业要什么条件',
    leadText: '大一春季学期提交申请表，附教务处成绩单，经辅导员签字后报学院教务办。',
    steps: [{ title: '提交申请', detail: '登录教务系统填写志愿并打印纸质审批表。' }],
    row: {
      school: '湖南文理学院',
      title: '本科生转专业管理办法',
      answer: '每年春季学期受理，需准备成绩单、申请表，逾期不予受理。',
      source_url: TEST_SOURCE_URL,
      source_date: '2025-11-20'
    }
  });
  assert.equal(kit.school, '湖南文理学院');
  assert.ok(kit.items.length >= 4);
  assert.ok(kit.materials.some(m => m.includes('成绩单')));
  assert.ok(kit.verificationNote.includes('37ni49zdkqqnbtrl1t7.traesite.cn'));
});

test('3. 辅导员 3 种语气话术与正式申请书草稿：自动引用出处且零隐私泄露', () => {
  const row = {
    school: '华南农业大学',
    title: '本科生缓考实施细则',
    source_url: TEST_SOURCE_URL,
    source_date: '2025-10-08'
  };
  assert.ok(buildCounselorMessage({ school: '华南农业大学', topicLabel: '缓考申请', row, tone: 'apply' }).includes('[你的姓名]'));
  assert.ok(buildCounselorMessage({ school: '华南农业大学', topicLabel: '缓考申请', row, tone: 'appeal' }).includes('复核'));
  assert.ok(buildCounselorMessage({ school: '华南农业大学', topicLabel: '缓考申请', row, tone: 'urgent' }).includes('紧急'));
  const draft = buildFormalApplicationDraft({
    school: '华南农业大学',
    topicLabel: '缓考申请',
    row,
    tone: 'apply',
    materials: ['医院诊断证明'],
    offices: ['教务处']
  });
  assert.ok(draft.includes('关于办理「缓考申请」的申请书'));
  assert.ok(draft.includes('医院诊断证明'));
});

test('4. 校园通知核验台：精准拆解 3 条内置示例通知并识别遗漏项', () => {
  assert.equal(SAMPLE_CAMPUS_NOTICES.length, 3);
  const sample = SAMPLE_CAMPUS_NOTICES[0];
  const parsed = parseCampusNotice(sample.text, {
    fallbackSchool: sample.schoolHint,
    detectedSchools: [sample.schoolHint],
    detectedTopics: [sample.topicHint]
  });
  assert.equal(parsed.school, '湖南文理学院');
  assert.ok(parsed.deadlines.some(d => d.includes('3 月 12 日')));
  assert.ok(parsed.checklist.length >= 3);

  const auditWithGap = compareNoticeWithOfficialClause(parsed, {
    school: '湖南文理学院',
    title: '本科生转专业实施办法',
    answer: '申请转专业须提交家长知情同意书、教务处盖章版成绩单，且不得有挂科记录。',
    source_url: TEST_SOURCE_URL,
    source_date: '2025-11-15'
  });
  assert.equal(auditWithGap.status, 'needs_attention');
  assert.ok(auditWithGap.findings.some(f => f.type === 'gap' && f.text.includes('家长')));
});

test('5. AI 幻觉照妖镜：精准拆句、识别数值与极性冲突，并抓出跨校串校', () => {
  assert.equal(FACTCHECK_PRESETS.length, 6);
  const claims = splitAtomicClaims(FACTCHECK_PRESETS[1].text);
  assert.ok(claims.length >= 2);

  const report = auditClaimsAgainstCorpus(
    '听说武汉大学宿舍放开限制，寝室可以直接用 2000W 大功率吹风机。另外宿舍晚上 23:30 统一熄灯断网。',
    {
      targetSchool: '武汉大学',
      targetRows: [
        {
          school: '武汉大学',
          title: '武汉大学学生宿舍安全管理规定',
          answer: '严禁在寝室内使用超过 800W 的大功率违章电器和吹风机，一经查获予以暂扣并通报批评。',
          source_url: TEST_SOURCE_URL,
          source_date: '2025-10-12'
        }
      ],
      allSchoolRows: [
        {
          school: '某外校示例大学',
          title: '学生公寓作息熄灯断网管理细则',
          answer: '学生宿舍晚上 23:30 统一熄灯断网，次日 6:00 恢复供电与校园网。',
          source_url: TEST_SOURCE_URL,
          source_date: '2025-09-01'
        }
      ]
    }
  );
  assert.ok(report.counts.conflict >= 1, '应识别出 2000W vs 800W 与严禁电器的冲突');
  assert.ok(report.counts.crossSchool >= 1, '应识别出外校熄灯断网条款的疑似串校');
  assert.ok(report.trustScore <= 55, '含冲突说法的可信度分应显著拉低');
});

test('6. 资格决策沙盘：动态解析门槛、实时判定红线与全国分位，缺条款诚实拒判', () => {
  assert.equal(SIMULATOR_SCENARIOS.length, 7);
  const thresholds = extractPolicyThresholds('大一上学期暂不开放四级报名，严禁使用超过 800W 违章电器，申请转专业须无挂科且排名专业前 20%。');
  assert.equal(thresholds.blocksFreshmanCet, true);
  assert.equal(thresholds.requiresNoFail, true);
  assert.equal(thresholds.maxWatts, 800);
  assert.equal(thresholds.rankPct, 20);

  const blocked = evaluateScenario({
    scenarioId: 'transfer',
    school: '湖南文理学院',
    userInputs: { grade: '大三及以上', failed: '无挂科', discipline: '有处分/未解除', gpa: '前 15%' },
    officialRow: {
      school: '湖南文理学院',
      title: '本科生转专业实施办法',
      answer: '全日制本科一、二年级学生，遵纪守法且未受纪律处分可申请转专业，经转入学院面试考核择优录取。',
      source_url: TEST_SOURCE_URL,
      source_date: '2025-11-01'
    },
    peerRows: [
      { school: 'A校', answer: '须无挂科且专业前 15%' },
      { school: 'B校', answer: '一二年级可申请，经学院面试考核' }
    ]
  });
  assert.equal(blocked.verdict, 'blocked');
  assert.equal(blocked.benchmark.totalPeers, 2);
  assert.equal(blocked.benchmark.strictPct, 50);

  const unknown = evaluateScenario({
    scenarioId: 'transfer',
    school: '北冥大学',
    userInputs: { grade: '大一' },
    officialRow: null,
    peerRows: []
  });
  assert.equal(unknown.verdict, 'unknown');
  assert.ok(unknown.verdictTitle.includes('诚实拒判'));
});

test('Dual-School 6D Policy Radar scores honestly and refuses unindexed rows', () => {
  assert.equal(RADAR_DIMENSIONS.length, 6);
  const missing = scorePolicyDimension(null);
  assert.equal(missing.score, 0);
  assert.equal(missing.tag, '暂未收录');

  const flex = scorePolicyDimension({ title: '转专业', answer: '本科生转出无限制、零门槛、可申请自主选择专业。', grade: 'A' });
  const strict = scorePolicyDimension({ title: '宿舍电器', answer: '严禁使用违章电器，不得私拉电线，一经发现取消资格并通报批评纪律处分。', grade: 'B' });
  assert.ok(flex.score > strict.score, 'Flexible policy should score higher than strict blocker policy');
  assert.equal(flex.tone, 'safe');
  assert.equal(strict.tone, 'danger');
});

test('8. 双校六维对比简报生成器：完整输出官网链接且诚实标注未收录维度', () => {
  const report = formatRadarMarkdownReport('清华大学', '北京大学', [{ title: '转专业', answer: '转出无限制可申请', source_url: TEST_SOURCE_URL, grade: 'A' }], [null]);
  assert.ok(report.includes('清华大学 vs 北京大学'));
  assert.ok(report.includes(TEST_SOURCE_URL));
  assert.ok(report.includes('未收录'));
});

test('9. 公共工具层 format-utils：域名抽取与时间格式化安全容错', () => {
  assert.equal(extractDomain(TEST_SOURCE_URL), '37ni49zdkqqnbtrl1t7.traesite.cn');
  assert.equal(extractDomain('invalid-url'), '');
  assert.match(formatDateTime(Date.UTC(2026, 11, 20, 0, 0)), /^2026-12-20 \d{2}:\d{2}$/);
});

test('10. 独立课表模块 timetable.js：单双周与连续周次解析准确', () => {
  const odd = parseWeeksText('1-10单周');
  assert.deepEqual(odd, [1, 3, 5, 7, 9]);
  assert.equal(formatWeeks(odd), '1-9 单周');
  const even = parseWeeksText('2-8双周');
  assert.deepEqual(even, [2, 4, 6, 8]);
  assert.equal(formatWeeks(even), '2-8 双周');
});

test('11. 问答辅助层 answer-helpers：沙盘场景推断与首段引用排版规整', () => {
  assert.equal(inferSimulatorScenario('大一下学期四六级报名条件'), 'cet');
  assert.equal(inferSimulatorScenario('期末发烧怎么申请缓考'), 'defer');
  assert.equal(inferSimulatorScenario('寝室能不能用吹风机'), 'dorm');
  assert.equal(inferSimulatorScenario('大一转专业绩点要求'), 'transfer');
  assert.equal(cleanAiLeadText('第一句\n[1]\n\n第二句'), '第一句 [1] 第二句');
});

test('12. 证据链状态构造器：命中与拒答双路径均诚实输出 5 步轨迹', () => {
  const ok = buildResultEvidenceChainStates({ school: '清华大学', fromQuerySchool: true, topicLabel: '转专业', row: { source_url: TEST_SOURCE_URL, source_type: '教务处', source_date: '2026-09-01', grade: 'A' }, refused: false });
  assert.equal(ok.length, 5);
  assert.ok(ok.every(s => s.status === 'done'));
  assert.equal(ok[2].domain, '37ni49zdkqqnbtrl1t7.traesite.cn');

  const ref = buildResultEvidenceChainStates({ school: '湖南文理学院', fromQuerySchool: false, topicLabel: '未收录议题', refused: true });
  assert.equal(ref.length, 5);
  assert.equal(ref.filter(s => s.status === 'warn').length, 3);
});

test('13. 检索过滤层 handbook-search：学期边界计算与自然语言组合筛选精准', () => {
  assert.equal(currentSemesterStart(new Date('2026-10-15')), '2026-09-01');
  assert.equal(currentSemesterStart(new Date('2026-04-01')), '2026-02-01');
  assert.equal(currentSemesterStart(new Date('2026-01-10')), '2025-09-01');
  const sample = [
    { sourceTrust: { official: true }, source_url: TEST_SOURCE_URL, effectiveGrade: 'A', source_date: '2026-10-01', cross: { uniqueSources: 3 } },
    { sourceTrust: { official: false }, source_url: '', effectiveGrade: 'C', source_date: '2023-05-01', cross: { uniqueSources: 1 } }
  ];
  const filtered = applyNaturalFilters(sample, { officialOnly: true, hasLinkOnly: true, gradeABOnly: true, crossVerifiedOnly: true });
  assert.equal(filtered.length, 1);
});

test('14. 冲突地图立场归类 classifyStances：断电/四六级分桶与同城坐标防重叠抖动', () => {
  const rows = [
    { school: '清华大学', city: '北京', answer: '本科生宿舍 23:00 断电熄灯', effectiveGrade: 'A' },
    { school: '北京大学', city: '北京', answer: '宿舍楼 24:00 不断电通宵供电', effectiveGrade: 'A' }
  ];
  const res = classifyStances(rows, '宿舍断电时间');
  assert.equal(res.points.length, 2);
  assert.equal(res.points[0].bucket, '23:00 断电/熄灯');
  assert.equal(res.points[1].bucket, '24:00 或不断电');
  assert.notDeepEqual(res.points[0].coords, res.points[1].coords);
});

test('15. 检索排序引擎 scoreSearchPool：精确标题优先、去校名防污染与自由检索防跑题', () => {
  const pool = [
    { question_no: 42, school: '清华大学', title: '缓考怎么申请', answer: '需提供校医院诊断证明', effectiveGrade: 'A', trustScore: 95 },
    { question_no: 125, school: '清华大学', title: '换宿舍流程', answer: '宿舍调换需联系公寓中心', effectiveGrade: 'A', trustScore: 95 }
  ];
  const hit = scoreSearchPool(pool, '清华大学期末缓考怎么申请', { school: '清华大学' });
  assert.equal(hit.length, 1);
  assert.equal(hit[0].question_no, 42);
  const miss = scoreSearchPool(pool, '校园能不能养宠物猫', { school: '清华大学' });
  assert.equal(miss.length, 0);
});

test('16. 独立 AI 工具组件 handbook-ai-tools：4 个工具赛道、提示词与示例完整', () => {
  assert.equal(AI_TOOLS.length, 4);
  assert.equal(AI_TOOLS.filter(t => t.track === 'study').length, 3);
  assert.equal(AI_TOOLS.filter(t => t.track === 'life').length, 1);
  assert.ok(AI_TOOLS.every(t => t.systemPrompt.length > 30 && Array.isArray(t.prompts) && t.prompts.length >= 2));
});

test('17. 新生入学包 PDF 分页防孤页引擎：杜绝页底孤立分类标题与尾页单卡孤页', () => {
  assert.equal(truncateClean('第一句，第二句，', 4), '第一句…');
  const blocks = [
    { type: 'cat', boxH: 48, marginBottom: 14 },
    { type: 'card', boxH: 450, marginBottom: 16 },
    { type: 'card', boxH: 450, marginBottom: 16 },
    { type: 'card', boxH: 450, marginBottom: 16 },
    { type: 'card', boxH: 450, marginBottom: 16 }
  ];
  const { pages, countCards } = paginatePdfBlocks(blocks, 122, 1658);
  assert.equal(pages.length, 2);
  assert.ok(countCards(pages[pages.length - 1]) >= 2, '尾页不应退化为单卡孤页');
});

test('18. 公共 SSE 流式解析层 ai-stream：增量拼接、残包缓存与异常 JSON 容错', () => {
  const raw = 'data: {"choices":[{"delta":{"content":"你好"}}]}\ndata: {bad-json}\ndata: [DONE]\ndata: {"choices":[{"delta":{"content":"世界"}}]}';
  const parsed = parseSseLines(raw);
  assert.equal(parsed.delta, '你好');
  assert.ok(parsed.rest.includes('世界'));
  const next = parseSseLines(parsed.rest + '\n');
  assert.equal(next.delta, '世界');
  assert.equal(next.rest, '');
  assert.ok(getClientDeviceId().startsWith('wc-'));
});

test('19. 零幻觉循证草稿引擎 buildGroundedDraft：按分号与规则拆步并保留边界提醒', () => {
  const draft = buildGroundedDraft([{
    school: '湖南文理学院', title: '转专业怎么准备', effectiveGrade: 'A',
    source_type: '教务处官网', source_date: '2026-03-10',
    answer: '申请条件：大一学年无挂科且绩点排名前 30%。准备成绩单与申请表；登录教务系统线上填报志愿。',
    caveat: '具体名额以当年学院公示为准'
  }], { gradeContext: '大一' });
  assert.equal(draft.via, 'evidence-grounded');
  assert.ok(draft.lead.includes('湖南文理学院') && draft.lead.includes('大一'));
  assert.equal(draft.steps.length, 4);
  assert.equal(draft.steps[0].title, '申请条件');
  assert.equal(draft.steps[3].title, '适用边界与复核');
});

test('20. 冲突地图点位过滤 filterConflictPoints 与域名工具等价性验证', () => {
  const pts = [
    { school: '清华大学', city: '北京', bucket: '23:00 断电/熄灯', row: { effectiveGrade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-09-01' } },
    { school: '复旦大学', city: '上海', bucket: '24:00 或不断电', row: { effectiveGrade: 'B', source_url: '', source_date: '2022-05-01' } }
  ];
  assert.equal(filterConflictPoints(pts, { bucket: '23:00 断电/熄灯' }).length, 1);
  assert.equal(filterConflictPoints(pts, { studioFilters: { grade: 'A', hasLinkOnly: true, minYear: 2025 } }).length, 1);
  assert.equal(filterConflictPoints(pts, { studioFilters: { minYear: 2027 } }).length, 0);
  assert.equal(extractDomainSafe(TEST_SOURCE_URL), extractDomain(TEST_SOURCE_URL));
});

test('21. 云端核验票数增量 applyVoteDelta 与条目键 answerKeyOf：切换投票与零底线安全', () => {
  assert.deepEqual(applyVoteDelta({ up: 2, down: 0 }, 0, 1), { up: 3, down: 0 });
  assert.deepEqual(applyVoteDelta({ up: 3, down: 0 }, 1, -1), { up: 2, down: 1 });
  assert.deepEqual(applyVoteDelta({ up: 0, down: 0 }, 1, -1), { up: 0, down: 1 });
  assert.deepEqual(applyVoteDelta({ up: 2, down: 1 }, 1, 1), { up: 2, down: 1 });
  assert.equal(answerKeyOf({ school: '清华大学', question_no: 44 }), '清华大学::44');
});

test('22. 照妖镜群聊辟谣简报 formatFactCheckMarkdownReport：完整包含可信度与官网出处', () => {
  const report = auditClaimsAgainstCorpus('大一不能转专业，且必须绩点 3.8 以上。', {
    targetSchool: '清华大学',
    targetRows: [{ school: '清华大学', title: '转专业', answer: '大一本科生转出无限制、不设绩点门槛。', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' }],
    allSchoolRows: []
  });
  const md = formatFactCheckMarkdownReport(report);
  assert.ok(md.includes('清华大学 核查报告'));
  assert.ok(md.includes(`${report.trustScore}/100`));
  assert.ok(md.includes(TEST_SOURCE_URL));
});

test('23. 社区动态去重合并 mergeCommunityFeeds、校园服务挑拣与沙盘简报格式化', () => {
  const merged = mergeCommunityFeeds(
    [{ id: 'p1', postType: 'help', date: '2026-12-18' }, { id: 'p2', kind: 'guide', date: '2026-12-20' }],
    [{ id: 'p1', kind: 'trade', date: '2026-12-18' }, { id: 'p3', kind: 'team', date: '2026-12-19' }]
  );
  assert.equal(merged.length, 3);
  assert.equal(merged[0].id, 'p2');
  assert.equal(merged.find(x => x.id === 'p1')._kind, 'help');
  const svcs = pickSchoolServiceRows([
    { id: 1, question_no: 52, title: '图书馆座位预约', answer: '每日 7:00 开放线上预约，迟到 15 分钟释放座位。', effectiveGrade: 'A' },
    { id: 2, question_no: 125, title: '宿舍报修流程', answer: '仅占位', effectiveGrade: 'D' }
  ]);
  assert.equal(svcs.length, 1);
  assert.equal(svcs[0].serviceTag, '图书馆与自习室');
  const simMd = formatSimulatorMarkdownReport({
    school: '清华大学', scenario: { label: '转专业' }, verdictTitle: '基本符合申请条件',
    checks: [{ status: 'pass', label: '绩点门槛', reason: '符合要求' }],
    officialMeta: { sourceUrl: TEST_SOURCE_URL }
  });
  assert.ok(simMd.includes('清华大学') && simMd.includes('基本符合申请条件') && simMd.includes(TEST_SOURCE_URL));
});

test('24. 社区帖子规范化 normalizePost 与换行清洗 normalizeTextNewlines', () => {
  assert.equal(normalizeTextNewlines('第一行\\n第二行\r\n第三行'), '第一行\n第二行\n第三行');
  const post = normalizePost({
    id: 'p99', post_type: 'help', school: '清华大学', title: '转专业咨询',
    body: '第一条\\n第二条', created_at: '2026-12-20T08:30:00Z',
    replies: [{ author: '学长', body: '回复\\n换行' }]
  }, 'forum');
  assert.equal(post.date, '2026-12-20');
  assert.equal(post.body, '第一条\n第二条');
  assert.equal(post.replies[0].body, '回复\n换行');
  assert.equal(post.replyCount, 1);
});

test('25. 课表 AI 识别解析 parseAiCourseJson、中文星期归一与课程规范化', () => {
  assert.equal(normalizeAiDay('周三'), 3);
  assert.equal(normalizeAiDay('星期天'), 7);
  assert.equal(normalizeAiDay(5), 5);
  const parsed = parseAiCourseJson('好的，识别结果如下：\n```json\n{"courses":[{"name":"高数","day":"周一","weeks":"1-8双周"}]}\n```');
  assert.equal(parsed.courses.length, 1);
  const c = normalizeCourse({ name: '高数', day: 9, parity: 'odd' });
  assert.equal(c.day, 7);
  assert.deepEqual(c.weeks.slice(0, 3), [1, 3, 5]);
});

test('26. 全库动态导入符号一致性审计与新生入学包条目筛选 selectFreshmanPackRows', () => {
  const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
  const walkJs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const full = path.join(dir, ent.name);
    return ent.isDirectory() ? walkJs(full) : (ent.name.endsWith('.js') ? [full] : []);
  });
  const dynRe = /const\s*\{([^}]+)\}\s*=\s*await\s+import\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g;
  let checked = 0;
  for (const file of walkJs(srcRoot)) {
    const code = fs.readFileSync(file, 'utf8');
    for (const m of code.matchAll(dynRe)) {
      const targetFile = path.resolve(path.dirname(file), m[2]);
      assert.ok(fs.existsSync(targetFile), `动态导入目标不存在: ${m[2]} in ${file}`);
      const targetCode = fs.readFileSync(targetFile, 'utf8');
      const names = m[1].split(',').map(s => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
      for (const sym of names) {
        const exported = new RegExp(`export\\s+(?:async\\s+)?(?:function|const|let|var|class)\\s+${sym}\\b|export\\s*\\{[^}]*\\b${sym}\\b`).test(targetCode);
        assert.ok(exported, `动态导入符号 ${sym} 未在 ${m[2]} 中导出 (来源: ${path.relative(srcRoot, file)})`);
        checked += 1;
      }
    }
  }
  assert.ok(checked >= 15, `应审计至少 15 处动态导入，实际 ${checked}`);
  const picked = selectFreshmanPackRows([
    { question_no: 20, effectiveGrade: 'C' },
    { question_no: 5, effectiveGrade: 'B' },
    { question_no: 2, trust: { grade: 'A' } },
    { question_no: 1, effectiveGrade: 'D' }
  ], 2);
  assert.deepEqual(picked.map(r => r.question_no), [2, 5]);
  const fallback = selectFreshmanPackRows([
    { question_no: 9, effectiveGrade: 'C' },
    { question_no: 1, effectiveGrade: 'D' }
  ]);
  assert.deepEqual(fallback.map(r => r.question_no), [9]);
});

test('27. 拒答求助草稿生成 buildRefusalHelpDraft：实时检索与离线快照口径一致且不编造出处', () => {
  const live = buildRefusalHelpDraft({ school: '湖南文理学院', topicLabel: '缓考申请', query: '缓考怎么申', intentLabel: '教务学籍' });
  assert.ok(live.includes('已核查学校：湖南文理学院') && live.includes('教务学籍 · 缓考申请') && live.includes('0 条'));
  const arch = buildRefusalHelpDraft({ school: '', topicLabel: '', query: '校内能养宠物吗', isArchive: true });
  assert.ok(arch.includes('已核查学校：全国高校') && arch.includes('已核查议题：校内能养宠物吗') && arch.includes('0 条'));
});

test('28. 高校完整度评分 computeSchoolCompleteness 与单趟热力图聚合 buildYearCategoryHeatmap', () => {
  const rows = [
    { school: '清华大学', city: '北京', category: '学业考试', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-03-01', cross: { uniqueSources: 3 }, trafficLight: { color: 'green' } },
    { school: '清华大学', city: '北京', category: '宿舍生活', effectiveGrade: 'B', source_url: TEST_SOURCE_URL, source_date: '2025-09-01' },
    { school: '复旦大学', city: '上海', category: '学业考试', effectiveGrade: 'C', source_url: '', source_date: '' }
  ];
  const ranked = computeSchoolCompleteness(rows);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].school, '清华大学');
  assert.equal(ranked[0].score, 100);
  assert.equal(ranked[0].crossCount, 1);
  assert.equal(ranked[1].linkRatio, 0);
  const heat = buildYearCategoryHeatmap(rows, { 学业考试: 2 });
  assert.equal(heat.totalDated, 2);
  assert.equal(heat.categories[0], '学业考试');
  const cell2026 = heat.data.find(([x, y]) => heat.years[x] === '2026' && heat.categories[y] === '学业考试');
  assert.equal(cell2026[2], 3);
});

test('29. 循证办事包清单格式化 formatActionKitChecklistText：保留勾选态与官网出处', () => {
  const kit = buildActionChecklist({ school: '清华大学', topicLabel: '缓考申请', row: { school: '清华大学', title: '缓考申请', answer: '考前提交三甲医院证明和缓考申请表至教务处', source_url: TEST_SOURCE_URL, source_date: '2026-03-10' } });
  const txt = formatActionKitChecklistText(kit, new Set(['ak-1']), TEST_SOURCE_URL);
  assert.ok(txt.includes('【清华大学 · 缓考申请 办事清单】'));
  assert.ok(txt.includes('[x] [核对口径]'));
  assert.ok(txt.includes(`官网原文：${TEST_SOURCE_URL}`));
});

test('30. 社区动态过滤 filterCommunityFeed 与沙盘全国严苛度基准 computeNationalBenchmark', () => {
  const feed = [
    { id: '1', school: '清华大学', _kind: 'help' },
    { id: '2', school: '全国高校通用', _kind: 'chitchat' },
    { id: '3', school: '复旦大学', _kind: 'trade' }
  ];
  assert.equal(filterCommunityFeed(feed, { activeScope: '清华大学', activeKind: 'all' }).length, 2);
  assert.equal(filterCommunityFeed(feed, { activeScope: '清华大学', activeKind: 'trade' }).length, 1);
  const bm = computeNationalBenchmark('cet', [
    { title: '四六级', answer: '大一上学期暂不开放报考' },
    { title: '四六级', answer: '在校生均可报考' }
  ]);
  assert.equal(bm.strictPct, 50);
  assert.equal(bm.flexiblePct, 50);
  assert.equal(computeNationalBenchmark('cet', []).totalPeers, 0);
});

test('31. 多校逐条对比维度提取 extractDimension：数字门槛、否定范围与办理入口', () => {
  const txt = '四六级笔试报名费 30 元，在教务系统与 cet-bm.neea.edu.cn 报名；校内一般不组织口试(CET-SET)。';
  const nums = extractDimension(txt, 'numbers');
  assert.ok(nums.includes('30 元') && nums.includes('口试(CET-SET)'));
  const portal = extractDimension(txt, 'portal');
  assert.ok(portal.includes('教务系统') && portal.includes('cet-bm.neea.edu.cn'));
  assert.equal(extractDimension('无数字说明', 'numbers'), '原文未列明具体数字');
});

test('32. 本科生校规护照 auditCampusPassport：8 维体检、透明指数、印章与诚实留白', () => {
  assert.equal(PASSPORT_PROFILES.length, 4);
  assert.equal(PASSPORT_DIMENSIONS.length, 8);
  const pass = auditCampusPassport({
    school: '测试高校',
    profileId: 'transfer',
    rowsByDim: {
      transfer: { title: '转专业管理办法', answer: '严禁挂科，不得违纪，纪律处分一票否决。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-04-01' },
      cet: { title: '四六级报考通知', answer: '在校生允许自主报考，无限制，不设门槛。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-03-15' }
    }
  });
  assert.equal(pass.coveredCount, 2);
  assert.equal(pass.directLinkCount, 2);
  assert.equal(pass.dangerCount, 1);
  assert.equal(pass.items[0].id, 'transfer');
  assert.equal(pass.items[0].severity, 'danger');
  assert.equal(pass.items.find(i => i.id === 'cet').severity, 'safe');
  assert.equal(pass.items.find(i => i.id === 'dorm').severity, 'missing');
  assert.ok(pass.transparencyScore > 0 && pass.transparencyScore <= 100);
  const emptyPass = auditCampusPassport({ school: '未收录高校', profileId: 'freshman', rowsByDim: {} });
  assert.equal(emptyPass.coveredCount, 0);
  assert.equal(emptyPass.transparencyScore, 0);
  assert.equal(emptyPass.stamp.text, '档案待补');
});

test('33. 校规护照 Markdown 简报 formatPassportMarkdown：保留印章、透明指数与官网出处', () => {
  const pass = auditCampusPassport({
    school: '清华大学',
    profileId: 'freshman',
    rowsByDim: {
      dorm: { title: '宿舍电器规定', answer: '严禁使用 2000W 大功率电器。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-02-01' }
    }
  });
  const md = formatPassportMarkdown(pass);
  assert.ok(md.includes('【WisdomCampus 本科生校规护照 · 清华大学】'));
  assert.ok(md.includes(`透明指数：${pass.transparencyScore}/100`));
  assert.ok(md.includes(`官网原文：${TEST_SOURCE_URL}`));
  assert.ok(md.includes('严禁使用 2000W 大功率电器'));
  assert.equal(formatPassportMarkdown(null), '');
});

test('34. 双校 8 维校规护照 PK 引擎 compareCampusPassports：胜出判定、差值与单方留白保护', () => {
  assert.equal(PASSPORT_PK_PAIRS.length, 3);
  const passA = auditCampusPassport({
    school: '甲校',
    profileId: 'freshman',
    rowsByDim: {
      dorm: { title: '宿舍规定', answer: '允许使用合格吹风机，无限制。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' },
      cet: { title: '四六级', answer: '在校生自主报考，不设门槛。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' }
    }
  });
  const passB = auditCampusPassport({
    school: '乙校',
    profileId: 'freshman',
    rowsByDim: {
      dorm: { title: '宿舍规定', answer: '严禁使用吹风机，不得违规，纪律处分一票否决。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' }
    }
  });
  const pk = compareCampusPassports(passA, passB);
  assert.equal(pk.winsA, 1);
  assert.equal(pk.winsB, 0);
  assert.equal(pk.comparableCount, 1);
  assert.equal(pk.verdict.winner, 'a');
  assert.equal(pk.diffs.find(d => d.id === 'cet').edge, 'uncomparable');
});

test('35. 双校护照 PK 简报 formatPassportPkMarkdown：完整保留胜负比与双校口径', () => {
  const passA = auditCampusPassport({ school: '清华大学', rowsByDim: { transfer: { title: '转专业', answer: '零门槛开放申请', grade: 'A', source_url: TEST_SOURCE_URL } } });
  const passB = auditCampusPassport({ school: '北京大学', rowsByDim: { transfer: { title: '转专业', answer: '严禁挂科，不得违纪', grade: 'A', source_url: TEST_SOURCE_URL } } });
  const md = formatPassportPkMarkdown(compareCampusPassports(passA, passB));
  assert.ok(md.includes('【WisdomCampus 双校 8 维校规护照 PK · 清华大学 vs 北京大学】'));
  assert.ok(md.includes('胜出维度'));
  assert.equal(formatPassportPkMarkdown(null), '');
});

test('36. 本科四年校规防踩坑路线图 buildFourYearRoadmap：四阶段结构、红线检出与诚实留白', () => {
  assert.equal(ROADMAP_STAGES.length, 4);
  const rm = buildFourYearRoadmap({
    school: '复旦大学',
    stageId: 'year1',
    rowsByMilestone: {
      'y1-dorm': { title: '宿舍规定', answer: '严禁使用大功率违章电器，违者通报批评。', source_url: TEST_SOURCE_URL, source_date: '2026-04-01' }
    }
  });
  assert.equal(rm.covered, 1);
  assert.equal(rm.strictCount, 1);
  assert.equal(rm.items[0].hasStrictRedline, true);
  assert.equal(rm.items[1].covered, false);
  assert.ok(rm.items[1].summary.includes('暂未收录'));
});

test('37. 60 秒沉浸式实测剧场剧本 SHOWCASE_ACTS：4 幕完整且总时长合理', () => {
  assert.equal(SHOWCASE_ACTS.length, 4);
  const totalSec = SHOWCASE_ACTS.reduce((s, a) => s + a.durationSec, 0);
  assert.equal(totalSec, 60);
  assert.ok(SHOWCASE_ACTS.every(a => a.id && a.title && a.desc && a.cta));
});

test('38. 校园通知核验简报 formatNoticeAuditMarkdown：保留 4 维信号、清单与官网原文', () => {
  const parsed = parseCampusNotice(SAMPLE_CAMPUS_NOTICES[0].text, { fallbackSchool: SAMPLE_CAMPUS_NOTICES[0].schoolHint });
  const audit = compareNoticeWithOfficialClause(parsed, { school: parsed.school, title: '转专业通知', answer: '需提交纸质申请表与成绩单。', source_url: TEST_SOURCE_URL });
  const md = formatNoticeAuditMarkdown(parsed, audit, { source_url: TEST_SOURCE_URL });
  assert.ok(md.includes('【WisdomCampus 校园通知核验卡'));
  assert.ok(md.includes('截止时间：') && md.includes('防跑空红线：'));
  assert.ok(md.includes(`本校官网核验原文：${TEST_SOURCE_URL}`));
  assert.equal(formatNoticeAuditMarkdown(null, null), '');
});

test('39. 高清批注分享卡模式清单 SHARE_CARD_MODES：覆盖全部 8 类核心证据卡', () => {
  assert.equal(SHARE_CARD_MODES.length, 8);
  ['single', 'compare', 'factcheck', 'simulator', 'radar', 'passport', 'passportPk', 'noticeAudit'].forEach(m => {
    assert.ok(SHARE_CARD_MODES.includes(m));
  });
});

test('40. AI 幻觉照妖镜新增高危冲突规则 detectClaimConflict：奖学金挂科、体测免测与休学考试', () => {
  assert.ok(detectClaimConflict('挂科一两门补考过了照样可以申报国家奖学金', '申报国家奖学金不得有挂科记录，违纪一票否决').some(r => r.includes('奖学金')));
  assert.ok(detectClaimConflict('体测不及格也不影响毕业，口头请假就能免测', '体测未达标按结业处理，免测须提交医院证明并经体育部审批').some(r => r.includes('体测')));
  assert.ok(detectClaimConflict('休学期间不用办手续，可以直接参加期末考', '休学须书面申请经教务处批准，休学期间不得参加考试').some(r => r.includes('休学')));
});

test('41. AI 幻觉照妖镜内置打假预设 FACTCHECK_PRESETS：6 套高危校园谣言结构完整', () => {
  assert.equal(FACTCHECK_PRESETS.length, 6);
  assert.ok(FACTCHECK_PRESETS.some(p => p.id === 'fc-scholarship-fail'));
  assert.ok(FACTCHECK_PRESETS.some(p => p.id === 'fc-baoyan-myth'));
  assert.ok(FACTCHECK_PRESETS.every(p => p.id && p.school && p.text.length >= 20));
});

test('42. 资格决策沙盘第 5 场景 evaluateScenario(scholarship)：零挂科通过、挂科/国奖排位红线与全国分位', () => {
  const row = { school: '复旦大学', title: '奖学金评定办法', answer: '申报国家奖学金须专业综合排名前10%，无挂科记录，未受纪律处分且体测达标。', source_url: TEST_SOURCE_URL, source_date: '2026-03-10' };
  const okRes = evaluateScenario({ scenarioId: 'scholarship', school: '复旦大学', userInputs: { tier: '国家奖学金 / 国家励志', rank: '前 10%', failed: '零挂科', discipline: '无违纪且体测达标' }, officialRow: row, peerRows: [row] });
  assert.equal(okRes.verdict, 'eligible');
  assert.equal(okRes.benchmark.strictPct, 100);
  const blkRes = evaluateScenario({ scenarioId: 'scholarship', school: '复旦大学', userInputs: { tier: '国家奖学金 / 国家励志', rank: '前 30%', failed: '补考后及格', discipline: '有纪律处分' }, officialRow: row, peerRows: [row] });
  assert.equal(blkRes.verdict, 'blocked');
  assert.ok(blkRes.checks.filter(c => c.status === 'blocker').length >= 3);
});

test('43. 沙盘场景自动推断 inferSimulatorScenario：完整覆盖 5 大高频校规场景', () => {
  assert.equal(inferSimulatorScenario('国家奖学金和校级评优怎么评'), 'scholarship');
  assert.equal(inferSimulatorScenario('大一能不能报四六级'), 'cet');
  assert.equal(inferSimulatorScenario('急性发烧怎么申请缓考'), 'defer');
  assert.equal(inferSimulatorScenario('宿舍能用吹风机吗'), 'dorm');
  assert.equal(inferSimulatorScenario('大一转专业绩点要求'), 'transfer');
});

test('44. 政策手册分类聚合纯函数 summarizeHandbookCategories：降序排序、未分类兜底与空输入容错', () => {
  const out = summarizeHandbookCategories([{ category: '学籍与培养' }, { category: '宿舍生活' }, { category: '学籍与培养' }, { category: '' }]);
  assert.deepEqual(out, [['学籍与培养', 2], ['宿舍生活', 1], ['未分类', 1]]);
  assert.deepEqual(summarizeHandbookCategories([]), []);
  assert.deepEqual(summarizeHandbookCategories(null), []);
});

test('45. 双校雷达胜负与覆盖率聚合 summarizeRadarComparison：领先分差、平局与无条款如实标注', () => {
  const lead = summarizeRadarComparison('清华大学', '北京大学', [{ score: 82 }, { score: 78 }, { score: 0 }], [{ score: 65 }, { score: 71 }, { score: 0 }]);
  assert.equal(lead.winner, '清华大学');
  assert.equal(lead.leadGap, 12);
  assert.equal(lead.coveredA, 2);
  assert.ok(lead.headline.includes('清华大学') && lead.headline.includes('12 分'));
  const tie = summarizeRadarComparison('复旦大学', '上海交通大学', [{ score: 70 }], [{ score: 70 }]);
  assert.equal(tie.winner, '');
  assert.ok(tie.headline.includes('持平'));
  const empty = summarizeRadarComparison('甲校', '乙校', [{ score: 0 }], [{ score: 0 }]);
  assert.equal(empty.avgA, 0);
  assert.ok(empty.headline.includes('如实留空'));
});

test('46. 双校六维雷达 RADAR_DIMENSIONS 联动 6 大沙盘场景且简报含综合结论', () => {
  assert.equal(RADAR_DIMENSIONS.length, 6);
  const simIds = RADAR_DIMENSIONS.map(d => d.simId).filter(Boolean);
  assert.deepEqual(simIds, ['transfer', 'cet', 'defer', 'dorm', 'scholarship', 'pe']);
  const md = formatRadarMarkdownReport('清华大学', '北京大学', [{ title: '转专业', answer: '不设门槛允许转出', source_url: TEST_SOURCE_URL }], [{ title: '转专业', answer: '严禁挂科申请，需前5%', source_url: TEST_SOURCE_URL }]);
  assert.ok(md.includes('综合结论：') && md.includes('清华大学'));
});

test('47. 新生入学包元数据构建 buildFreshmanPackMetadata：A/B 级优先、分类归组与最新核验日期', () => {
  const rows = [
    { question_no: 2, category: '宿舍生活', effectiveGrade: 'A', source_date: '2026-03-18', source_url: TEST_SOURCE_URL },
    { question_no: 1, category: '学籍与培养', effectiveGrade: 'B', source_date: '2026-02-10', source_url: '' },
    { question_no: 3, category: '宿舍生活', effectiveGrade: 'D', source_date: '2025-01-01', source_url: '' }
  ];
  const pack = buildFreshmanPackMetadata(rows, '清华大学', [{ school: '清华大学', linkRatio: 96 }], 48);
  assert.equal(pack.effectiveCount, 3);
  assert.equal(pack.guideCount, 2);
  assert.equal(pack.groups.size, 2);
  assert.equal(pack.sampleDomain, '37ni49zdkqqnbtrl1t7.traesite.cn');
  assert.equal(pack.latestDate, '2026-03-18');
  assert.equal(pack.linkRatio, 96);
  assert.equal(buildFreshmanPackMetadata([], '清华大学').guideCount, 0);
});

test('48. AI 补答响应解析与错因格式化 parseAiEnhancementPayload / formatAiEnhancementError', () => {
  const ok = parseAiEnhancementPayload({ model: 'glm-4-flash', choices: [{ message: { content: '```json\n{"lead":"核心结论","steps":[{"title":"第一步","detail":"核对教务处通知"}]}\n```' } }] });
  assert.equal(ok.ok, true);
  assert.equal(ok.lead, '核心结论');
  assert.equal(ok.steps.length, 1);
  assert.equal(parseAiEnhancementPayload({ content: '非 JSON 文本' }).reason, 'parse');
  assert.ok(formatAiEnhancementError(429).message.includes('今日 AI 补答次数已用完'));
  assert.ok(formatAiEnhancementError(502, 'Bad Gateway').message.includes('502'));
});

test('49. 跨校并排对照议题识别 resolveCompareTopic 与查询学校面包屑 renderQuerySchoolText', () => {
  assert.deepEqual(resolveCompareTopic('清北宿舍换寝室对比', {}), { topicNo: 125, topicLabel: '换宿舍' });
  assert.deepEqual(resolveCompareTopic('两校缓考要求', {}), { topicNo: 42, topicLabel: '缓考申请' });
  assert.deepEqual(resolveCompareTopic('转专业对比', { topicNos: [12], matched: [{ label: '转专业' }] }), { topicNo: 12, topicLabel: '转专业' });
  assert.ok(renderQuerySchoolText('清华大学', '北京大学').includes('本次查询：清华大学（当前学校：北京大学）'));
  assert.equal(renderQuerySchoolText('', '北京大学'), '');
});

test('50. 交叉来源核验 verifyCrossSources 与关键词提取 extractSearchKeywords', () => {
  const v3 = verifyCrossSources({ grade: 'B', source_type: '教务处；学生处；本科生院', source_url: TEST_SOURCE_URL });
  assert.equal(v3.upgraded, true);
  assert.equal(v3.effectiveGrade, 'A');
  assert.ok(v3.badgeText.includes('升 A 级'));
  const v1 = verifyCrossSources({ grade: 'C', source_type: '教务处' });
  assert.equal(v1.upgraded, false);
  assert.equal(v1.effectiveGrade, 'C');
  assert.deepEqual(extractSearchKeywords('请问  转专业/绩点 要求？', 2), ['请问', '转专业']);
});

test('51. 冲突地图精准检索 matchConflictRowsByQuery：防断电跑题与无匹配如实说明', () => {
  const rows = [
    { school: '清华大学', question_no: 125, title: '换宿舍流程', answer: '可在学期初申请调换宿舍。' },
    { school: '北京大学', question_no: 126, title: '宿舍用电管理', answer: '晚 23:00 熄灯断电，严禁大功率电器。' }
  ];
  const power = matchConflictRowsByQuery(rows, '宿舍断电时间', [], () => '宿舍用电', 114);
  assert.equal(power.targetRows.length, 1);
  assert.equal(power.targetRows[0].school, '北京大学');
  assert.ok(power.coverageNote.includes('严格排除'));
  const miss = matchConflictRowsByQuery(rows, '校园养羊驼规定', [], () => '', 114);
  assert.equal(miss.targetRows.length, 0);
  assert.ok(miss.coverageNote.includes('未检索到'));
});

test('52. 真库时间轴节点构造 buildSingleSchoolTimelineNodes / buildTimelineYearNodes', () => {
  const single = buildSingleSchoolTimelineNodes([
    { school: '清华大学', version: 1, source_date: '2024-09-01', effectiveGrade: 'B', answer: '旧版条款', superseded_by: 'v2' },
    { school: '清华大学', version: 2, source_date: '2026-03-01', effectiveGrade: 'A', answer: '新版条款' }
  ]);
  assert.equal(single[0].isCurrent, false);
  assert.equal(single[1].isCurrent, true);
  assert.ok(single[0].diffNote.includes('历史版本'));
  const byYr = buildTimelineYearNodes([
    { school: '甲校', source_date: '2024-05-01', effectiveGrade: 'C', answer: 'a' },
    { school: '乙校', source_date: '2024-10-01', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, answer: 'b' },
    { school: '丙校', source_date: '2026-02-01', effectiveGrade: 'B', source_url: TEST_SOURCE_URL, answer: 'c' }
  ]);
  assert.deepEqual(byYr.years, ['2024', '2026']);
  assert.equal(byYr.nodes[0].school, '乙校');
  assert.equal(byYr.nodes[1].isCurrent, true);
});

test('53. 循证办事包提交就绪度评估 computeActionKitReadiness：关键红线门禁与全量勾选', () => {
  const kit = { items: [{ id: 'ak-1', critical: true }, { id: 'ak-2', critical: true }, { id: 'ak-3', critical: false }] };
  const r0 = computeActionKitReadiness(kit, new Set(['ak-3']));
  assert.equal(r0.readyToSubmit, false);
  assert.ok(r0.statusLabel.includes('2 项关键红线未核对'));
  const rCrit = computeActionKitReadiness(kit, new Set(['ak-1', 'ak-2']));
  assert.equal(rCrit.readyToSubmit, true);
  assert.equal(rCrit.pct, 67);
  const rAll = computeActionKitReadiness(kit, new Set(['ak-1', 'ak-2', 'ak-3']));
  assert.ok(rAll.statusLabel.includes('全部就绪'));
  assert.equal(computeActionKitReadiness({ items: [] }).readyToSubmit, false);
});

test('54. 循证办事包日历提醒导出 buildActionKitIcs：RFC 5545 规范、日期解析与提前 1 天告警', () => {
  const kit = buildActionChecklist({ school: '湖南文理学院', topicLabel: '转专业', leadText: '请于 2026 年 3 月 12 日 17:00 前提交申请表至综合楼 208 室学院教务办。' });
  const ics = buildActionKitIcs(kit, { sourceUrl: TEST_SOURCE_URL, referenceDate: new Date('2026-03-01T08:00:00Z') });
  assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.includes('BEGIN:VEVENT') && ics.includes('BEGIN:VALARM'));
  assert.ok(ics.includes('DTSTART:20260312T170000'));
  assert.ok(ics.includes(`URL:${TEST_SOURCE_URL}`));
  assert.ok(ics.includes('截止提醒'));
  const fallback = buildActionKitIcs({ school: '清华大学', topic: '缓考', deadlines: [], items: [] }, { referenceDate: new Date('2026-03-01T08:00:00Z') });
  assert.ok(fallback.includes('待确认截止日') && fallback.includes('DTSTART:20260302T090000'));
});

test('55. 公共文件名清洗 sanitizeFilename 与下载工具导出校验', () => {
  assert.equal(sanitizeFilename('清华/大学:转*专业?指南'), '清华_大学_转_专业_指南');
  assert.equal(sanitizeFilename('   ', '校园导出'), '校园导出');
  assert.equal(sanitizeFilename('a'.repeat(100), 'x', 20).length, 20);
  assert.equal(typeof downloadBlobFile, 'function');
});

test('56. 校园通知核验台 → .ics 日历提醒闭环：自动抽取群通知截止时间与受理地点', () => {
  const sample = SAMPLE_CAMPUS_NOTICES[0];
  const parsed = parseCampusNotice(sample.text, { fallbackSchool: sample.schoolHint, detectedTopics: [sample.topicHint] });
  const ics = buildActionKitIcs({
    school: parsed.school,
    topic: parsed.topic,
    deadlines: parsed.deadlines,
    offices: parsed.offices,
    items: parsed.checklist,
    verificationNote: '已对照本校公开条款核验'
  }, { sourceUrl: TEST_SOURCE_URL, referenceDate: new Date('2026-03-01T08:00:00Z') });
  assert.ok(ics.includes('DTSTART:20260312T170000'));
  assert.ok(ics.includes('LOCATION:湖南文理学院'));
  assert.ok(ics.includes('BEGIN:VALARM') && ics.includes(`URL:${TEST_SOURCE_URL}`));
});

test('57. 资格决策沙盘反事实破局推演 computeCounterfactualHints：单变量改条件升级 verdict', () => {
  const rowSch = { school: '湖南文理学院', title: '奖学金评定办法', answer: '综合奖学金要求本学年零挂科、无违纪处分，国家奖学金要求专业前10%。', source_url: TEST_SOURCE_URL };
  const hints = computeCounterfactualHints({
    scenarioId: 'scholarship', school: '湖南文理学院',
    userInputs: { tier: '校级综合奖学金', rank: '前 10%', failed: '有 1 门挂科（已补考）', discipline: '无违纪且体测达标' },
    officialRow: rowSch
  });
  assert.ok(hints.length >= 1);
  assert.equal(hints[0].fieldKey, 'failed');
  assert.equal(hints[0].toVal, '零挂科');
  assert.equal(hints[0].nextVerdict, 'eligible');
  const alreadyOk = computeCounterfactualHints({
    scenarioId: 'scholarship', school: '湖南文理学院',
    userInputs: { tier: '校级综合奖学金', rank: '前 10%', failed: '零挂科', discipline: '无违纪且体测达标' },
    officialRow: rowSch
  });
  assert.equal(alreadyOk.length, 0);
});

test('58. 双校六维雷达差异焦点计算 findRadarKeyDifferences：精准定位最大分差与单边缺口', () => {
  const evalA = [{ score: 80 }, { score: 65 }, { score: 70 }, { score: 88 }, { score: 72 }, { score: 0 }];
  const evalB = [{ score: 80 }, { score: 50 }, { score: 70 }, { score: 52 }, { score: 0 }, { score: 0 }];
  const diff = findRadarKeyDifferences('清华大学', '北京大学', evalA, evalB);
  assert.equal(diff.maxGapDim.id, 'dorm');
  assert.equal(diff.maxGapDim.gap, 36);
  assert.equal(diff.maxGapDim.leader, '清华大学');
  assert.equal(diff.oneSidedCount, 1);
  assert.deepEqual(diff.divergentIndices, [1, 3, 4]);
});

test('59. 五大引擎闭环与模板语法完整性护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const simSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-simulator.js'), 'utf8');
  const fcSrc = fs.readFileSync(path.join(rootDir, 'src/components/factcheck-arena.js'), 'utf8');
  const radarSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-radar.js'), 'utf8');
  const commSrc = fs.readFileSync(path.join(rootDir, 'src/pages/community-views.js'), 'utf8');
  assert.ok(simSrc.includes('computeCounterfactualHints') && simSrc.includes('simWhatIfBar'));
  assert.ok(fcSrc.includes('fcPassportPkBtn') && fcSrc.includes('passport:open-pk'));
  assert.ok(radarSrc.includes('radarSwapBtn') && radarSrc.includes('radarDiffOnlyBtn'));
  assert.ok(!commSrc.includes("schedHead('切换学校后实时更新对应学校的公开条文。')}`"));
});

test('60. 个人中心历史回答导出 Markdown 批注合集 formatArchiveMarkdown：出处链接与拒答标注', () => {
  assert.ok(formatArchiveMarkdown([]).includes('暂无本机保存的历史回答'));
  const md = formatArchiveMarkdown([
    { q: '转专业要什么条件', school: '湖南文理学院', updatedAt: Date.UTC(2026, 2, 12), answer: { lead: '大一下学期可申请转专业。' }, evidence: [{ school: '湖南文理学院', title: '转专业管理办法', source_url: TEST_SOURCE_URL }] },
    { q: '北冥大学保研加分', school: '北冥大学', refused: true, updatedAt: Date.UTC(2026, 2, 13), answer: { lead: '未查到公开出处。' } }
  ], '湖南文理学院');
  assert.ok(md.includes('个人校规批注合集 · 湖南文理学院') && md.includes('共 2 条记录'));
  assert.ok(md.includes(TEST_SOURCE_URL) && md.includes('诚实拒答'));
});

test('61. 公共渲染层 page-ui：页头、指标条、快捷卡、表单转义与弹窗底栏禁用态', () => {
  const hdr = renderPageHeaderHtml({ kicker: '个人档案', title: '我的', headingId: 'meHeading', actionsHtml: '<button>操作</button>' });
  assert.ok(hdr.includes('editorial-kicker') && hdr.includes('id="meHeading" data-anchor') && hdr.includes('<button>操作</button>'));
  const strip = renderStatStripHtml([{ label: '保存回答', value: 12 }], '数据概览');
  assert.ok(strip.includes('aria-label="数据概览"') && strip.includes('12'));
  const tile = renderShortcutTileHtml({ id: 'goX', title: '校规护照', desc: '8 维体检', icon: 'shield-check' });
  assert.ok(tile.includes('id="goX"') && tile.includes('校规护照'));
  const txt = renderFormFieldHtml({ id: 'f1', label: '标题', value: '<script>alert(1)</script>', placeholder: '输入' });
  assert.ok(txt.includes('for="f1"') && txt.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !txt.includes('<script>'));
  const sel = renderFormFieldHtml({ id: 'f2', type: 'select', value: 'b', options: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙' }] });
  assert.ok(sel.includes('value="b" selected') && !sel.includes('value="a" selected'));
  const area = renderFormFieldHtml({ id: 'f3', label: '正文', type: 'textarea', rows: 5, value: '<b>内容</b>' });
  assert.ok(area.includes('rows="5"') && area.includes('&lt;b&gt;内容&lt;/b&gt;'));
  const foot = renderDialogFooterHtml({ cancelLabel: '关闭', submitId: 'okBtn', submitLabel: '开始', submitIcon: 'sparkles', submitDisabled: true });
  assert.ok(foot.includes('关闭') && foot.includes('id="okBtn" disabled') && foot.includes('开始'));
});

test('62. 公共渲染层 page-ui：社区动态卡（完整态/精简态）与三类服务时间卡', () => {
  const full = renderCommunityPostCardHtml(
    { id: 'p1', school: '清华大学', _kind: 'help', _channel: 'forum', title: '缓考怎么申', date: '2026-12-20', author: '匿名', replyCount: 0, replies: [], synced: false, verified: 2 },
    { canDelete: true, kindLabel: '求助', excerpt: '摘要内容' }
  );
  assert.ok(full.includes('unresolved-dot') && full.includes('data-fp-delete="p1"') && full.includes('data-fp-fc="p1"') && full.includes('data-fp-reply="p1"') && full.includes('仅本机'));
  const compact = renderCommunityPostCardHtml(
    { id: 'p2', school: '复旦大学', _kind: 'guide', title: '选课经验', date: '2026-12-19' },
    { compact: true, kindLabel: '经验', excerpt: '经验摘要' }
  );
  assert.ok(compact.includes('选课经验') && !compact.includes('data-fp-more') && !compact.includes('data-fp-delete'));
  const off = renderScheduleCardHtml({ school: '清华大学', title: '图书馆', source_date: '2026-09-01' }, { variant: 'official', serviceTag: '图书馆与自习室', unit: '图书馆', link: { href: TEST_SOURCE_URL, title: '原文', short: '官网原文' }, excerpt: '7点开放' });
  const cus = renderScheduleCardHtml({ school_name: '清华大学', catLabel: '食堂', name: '桃李园', hours: '07:00-22:00', location: '北侧' }, { variant: 'custom' });
  const dem = renderScheduleCardHtml({ catLabel: '快递', name: '菜鸟驿站', hours: '09:00-20:30', location: '校内', note: '以本校公告为准' }, { variant: 'demo' });
  assert.ok(off.includes(TEST_SOURCE_URL) && cus.includes('桃李园') && dem.includes('参考模板') && dem.includes('is-sample-card'));
});

test('63. 公共渲染层 page-ui：课程卡与个人中心历史回答行保留全部交互属性', () => {
  const course = renderCourseCardHtml({ id: 'c1', slot: '08:00–09:40', name: '高等数学', room: '致远楼 204' }, { weeksText: '1-16 周' });
  assert.ok(course.includes('data-tt-edit="c1"') && course.includes('role="button"') && course.includes('tabindex="0"') && course.includes('data-tt-del="c1"') && course.includes('1-16 周'));
  const row = renderArchiveRowHtml({ id: 'a1', q: '清华大学 转专业', school: '清华大学', refused: true }, { timeText: '2026-12-20 10:00' });
  assert.ok(row.includes('data-arch-row="清华大学 转专业 清华大学"') && row.includes('data-view-snap="a1"') && row.includes('data-reask="清华大学 转专业"'));
});

test('64. 课表纯逻辑 filterCoursesByWeek 与 buildAiCourseDrafts：周次过滤与 AI 结果清洗', () => {
  const courses = [{ id: '1', weeks: [1, 3, 5] }, { id: '2', weeks: [2, 4, 6] }];
  assert.equal(filterCoursesByWeek(courses, 'all').length, 2);
  assert.deepEqual(filterCoursesByWeek(courses, 3).map(c => c.id), ['1']);
  assert.equal(filterCoursesByWeek(courses, 9).length, 0);
  const fromObj = buildAiCourseDrafts({ courses: [{ name: '线性代数', day: '周四', weeks: '1-8单周' }, { name: '   ', day: 2 }] });
  assert.equal(fromObj.length, 1);
  assert.equal(fromObj[0].day, 4);
  assert.equal(fromObj[0].slot, '待定');
  assert.equal(fromObj[0].room, '教室待定');
  assert.equal(buildAiCourseDrafts([{ name: '体育', day: '星期日' }])[0].day, 7);
});

test('65. 历史筛选 filterArchiveItems、发帖草稿 resolvePostDraftDefaults 与 feedback 原语导出校验', () => {
  const arch = [{ q: '转专业要求', school: '清华大学' }, { q: '宿舍吹风机', school: 'Wuhan University' }];
  assert.equal(filterArchiveItems(arch, '').length, 2);
  assert.deepEqual(filterArchiveItems(arch, '清华').map(x => x.school), ['清华大学']);
  assert.deepEqual(filterArchiveItems(arch, 'wuhan').map(x => x.school), ['Wuhan University']);
  const d1 = resolvePostDraftDefaults({ draftTitle: '求问', draftBody: '详情', draftSchool: '浙江大学', draftSchoolFromQuery: true, draftType: 'help' }, '清华大学');
  assert.equal(d1.resolvedSchool, '浙江大学');
  assert.equal(d1.fromQuery, true);
  assert.equal(d1.initType, 'help');
  const d2 = resolvePostDraftDefaults('纯标题草稿', '湖南文理学院');
  assert.equal(d2.prefillTitle, '纯标题草稿');
  assert.equal(d2.resolvedSchool, '湖南文理学院');
  assert.equal(d2.fromQuery, false);
  assert.equal(typeof withBusyButton, 'function');
  assert.equal(typeof openConfirmDialog, 'function');
});

test('66. 统一配置层 supabase-config：兜底地址/Key、鉴权请求头与无 window 安全开关', () => {
  assert.equal(getSupabaseUrl(), DEFAULT_SUPABASE_URL);
  assert.equal(getSupabaseAnonKey(), DEFAULT_SUPABASE_ANON_KEY);
  const headers = getSupabaseHeaders({ 'Content-Type': 'application/json' });
  assert.equal(headers.apikey, DEFAULT_SUPABASE_ANON_KEY);
  assert.equal(headers.Authorization, `Bearer ${DEFAULT_SUPABASE_ANON_KEY}`);
  assert.equal(headers['Content-Type'], 'application/json');
  assert.equal(isSupabaseFeatureEnabled('WC_ENABLE_COMMUNITY_CLOUD', true), false);
});

test('67. handbook-db 韧性护栏：单校合并查询 fetchSchoolRowsFast 与暖缓存防误清空', () => {
  assert.equal(typeof fetchSchoolRowsFast, 'function');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-db.js'), 'utf8');
  assert.ok(dbSrc.includes('./supabase-config.js') && dbSrc.includes('fetchSchoolRowsFast'));
  assert.ok(dbSrc.includes('schoolRowsInflight') && dbSrc.includes('hasWarmCache'));
});

test('68. 并发查库组件与社区韧性护栏：noFullFallback 防雪崩与社区拉取重试', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  ['src/components/campus-passport.js', 'src/components/scenario-guide.js', 'src/components/school-radar.js'].forEach(rel => {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(src.includes('noFullFallback: true'), `${rel} 缺少 noFullFallback: true`);
  });
  const commStoreSrc = fs.readFileSync(path.join(rootDir, 'src/lib/community-store.js'), 'utf8');
  assert.ok(commStoreSrc.includes('./supabase-config.js') && commStoreSrc.includes('for (let attempt = 0; attempt < 2; attempt += 1)'));
});

test('69. 视觉地基精度护栏：全仓 CSS 变量零断链、宣纸肌理 URI 合法与 iconSvg 零缺失', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const walkFiles = (dir, exts) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkFiles(full, exts));
      else if (exts.some(ext => entry.name.endsWith(ext))) out.push(full);
    }
    return out;
  };
  const files = walkFiles(path.join(rootDir, 'src'), ['.css', '.js']);
  const definedVars = new Set(['cmp-cols']);
  for (const f of files) {
    if (!f.endsWith('.css')) continue;
    const css = fs.readFileSync(f, 'utf8');
    for (const m of css.matchAll(/--([a-zA-Z0-9-]+)\s*:/g)) definedVars.add(m[1]);
  }
  const missingVars = [];
  const fallbackIcon = iconSvg('__missing_icon_sentinel__');
  const missingIcons = [];
  for (const f of files) {
    const txt = fs.readFileSync(f, 'utf8');
    for (const m of txt.matchAll(/var\(--([a-zA-Z0-9-]+)(?:,[^)]+)?\)/g)) {
      if (!definedVars.has(m[1])) missingVars.push(`${path.relative(rootDir, f)}: --${m[1]}`);
    }
    for (const m of txt.matchAll(/iconSvg\(\s*'([a-z0-9-]+)'/g)) {
      const name = m[1];
      if (name !== 'bolt' && iconSvg(name) === fallbackIcon) missingIcons.push(`${path.relative(rootDir, f)}: ${name}`);
    }
  }
  assert.deepEqual(missingVars, [], `存在未定义 CSS 变量: ${missingVars.join(', ')}`);
  assert.deepEqual(missingIcons, [], `存在未注册图标: ${missingIcons.join(', ')}`);
  const baseCss = fs.readFileSync(path.join(rootDir, 'src/styles/base.css'), 'utf8');
  assert.ok(baseCss.includes('url("data:image/svg+xml,'));
  assert.ok(!baseCss.includes('data: image/svg+xml') && !baseCss.includes('http: //'));
  assert.ok(baseCss.includes('.wc-icon.xs') && baseCss.includes('.text-muted'));
});

test('70. 批注本色彩体系护栏：清除冷蓝与暗色失真硬编码颜色', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  assert.equal(EVIDENCE_CHAIN_COLORS.active, '#C23B22');
  assert.equal(EVIDENCE_CHAIN_COLORS.done, '#1B6B46');
  const bannedRe = /#(?:1A47E5|15803D|B45309|F1F4FC|B8C6F8)\b/i;
  ['src/styles/components.css', 'src/components/campus-passport.js', 'src/components/evidence-chain.js', 'src/lib/handbook-search.js'].forEach(rel => {
    const txt = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(!bannedRe.test(txt), `${rel} 仍残留旧硬编码颜色`);
  });
});

test('71. 抽屉时间线纯函数 extractInspectorTimelineItems：兼容 nodes、单校版本与旧 yearGroups', () => {
  assert.deepEqual(extractInspectorTimelineItems(null), []);
  assert.deepEqual(extractInspectorTimelineItems({}), []);
  const fromTopic = extractInspectorTimelineItems({
    nodes: [{ version: '2026 年实录', year: '2026', date: '2026-09-01', school: '清华大学', countInYear: 12, peerSchools: [{ school: '清华大学' }, { school: '北京大学' }], isCurrent: true, diffNote: '最新核验' }]
  });
  assert.equal(fromTopic.length, 1);
  assert.equal(fromTopic[0].year, '2026');
  assert.equal(fromTopic[0].count, 12);
  assert.deepEqual(fromTopic[0].sampleSchools, ['清华大学', '北京大学']);
  assert.equal(fromTopic[0].isCurrent, true);
  const fromSingle = extractInspectorTimelineItems({
    nodes: [{ version: 'v1', date: '2025-05-10', school: '复旦大学', countInYear: 1, diffNote: '生效版本' }]
  });
  assert.equal(fromSingle[0].year, '2025');
  assert.deepEqual(fromSingle[0].sampleSchools, ['复旦大学']);
  const fromLegacy = extractInspectorTimelineItems({
    yearGroups: [{ year: '2024', count: 5, sampleSchools: ['浙江大学'] }]
  });
  assert.equal(fromLegacy[0].year, '2024');
  assert.equal(fromLegacy[0].count, 5);
  assert.deepEqual(fromLegacy[0].sampleSchools, ['浙江大学']);
});

test('72. 交互精度护栏：单卡重绑、命令面板防全表下载、桌面主题切换与 ESC 收起', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cardSrc = fs.readFileSync(path.join(rootDir, 'src/components/evidence-card.js'), 'utf8');
  assert.ok(cardSrc.includes('wireCardEvents(freshCard,') && cardSrc.includes('data-ev-compact'));
  assert.ok(cardSrc.includes('verif.myVote === -1') && cardSrc.includes('aria-pressed'));
  assert.ok(!cardSrc.includes('wireEvidenceCards(freshCard.parentElement'));
  const cmdkSrc = fs.readFileSync(path.join(rootDir, 'src/components/command-palette.js'), 'utf8');
  assert.ok(cmdkSrc.includes('noFullFallback: true') && cmdkSrc.includes("'Home'") && cmdkSrc.includes("'End'"));
  assert.ok(cmdkSrc.includes('pointerenter') && cmdkSrc.includes('aria-selected'));
  const navSrc = fs.readFileSync(path.join(rootDir, 'src/components/nav.js'), 'utf8');
  assert.ok(navSrc.includes('navThemeBtn') && navSrc.includes('wc-theme-toggle'));
  const inspSrc = fs.readFileSync(path.join(rootDir, 'src/components/inspector-drawer.js'), 'utf8');
  assert.ok(inspSrc.includes('inspActionKitBtn') && inspSrc.includes('extractInspectorTimelineItems'));
  const theaterSrc = fs.readFileSync(path.join(rootDir, 'src/components/showcase-theater.js'), 'utf8');
  assert.ok(theaterSrc.includes("'Escape'") && theaterSrc.includes('remainingSec'));
});

test('73. route-state URL 深链编解码：支持多参数往返一致与未知路径 404', () => {
  const hash = buildRouteHash({ view: 'discover', tab: 'radar', schoolA: '清华大学', schoolB: '北京大学' });
  assert.ok(hash.includes('#discover?tab=radar'));
  const parsed = parseRouteFromLocation({ hash, pathname: '/' });
  assert.equal(parsed.view, 'discover');
  assert.equal(parsed.tab, 'radar');
  assert.equal(parsed.schoolA, '清华大学');
  assert.equal(parsed.schoolB, '北京大学');
  const diffHash = buildRouteHash({ view: 'discover', tab: 'diff', questionNo: 44, schools: ['清华大学', '浙江大学'] });
  const diffParsed = parseRouteFromLocation({ hash: diffHash, pathname: '/' });
  assert.equal(diffParsed.questionNo, 44);
  assert.deepEqual(diffParsed.schools, ['清华大学', '浙江大学']);
  assert.equal(parseRouteFromLocation({ hash: '', pathname: '/unknown-xyz' }).view, '404');
  assert.equal(parseRouteFromLocation({ hash: '#toolbox', pathname: '/' }).view, 'handbook');
});

test('74. bookmarks 校规收藏与批注笔记本：CRUD、本地隐私脱敏、筛选与 Markdown 导出', () => {
  const origLS = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  try {
    const sample = { id: 'bm-1', school: '复旦大学', title: '宿舍电器规定', answer: '严禁使用 2000W 违章电器。', source_url: TEST_SOURCE_URL, source_date: '2026-09-01', effectiveGrade: 'A' };
    const t1 = toggleBookmark(sample);
    assert.equal(t1.saved, true);
    assert.equal(isBookmarked('bm-1'), true);
    const updated = updateBookmarkNote('bm-1', '辅导员电话 13800138000，周五前交表', sample);
    assert.ok(!updated.note.includes('13800138000') && updated.note.includes('[手机号已隐藏]'));
    assert.equal(getBookmark('bm-1').title, '宿舍电器规定');
    assert.equal(filterBookmarks(listBookmarks(), '复旦').length, 1);
    assert.equal(filterBookmarks(listBookmarks(), '不存在').length, 0);
    const md = formatBookmarksMarkdown(listBookmarks());
    assert.ok(md.includes('复旦大学 · 宿舍电器规定') && md.includes('我的批注') && md.includes(TEST_SOURCE_URL));
    removeBookmark('bm-1');
    assert.equal(listBookmarks().length, 0);
  } finally {
    globalThis.localStorage = origLS;
  }
});

test('75. 资格决策沙盘 7 场景与双校同条件 PK compareDualSchoolSimulation', () => {
  assert.equal(SIMULATOR_SCENARIOS.length, 7);
  assert.ok(SIMULATOR_SCENARIOS.some(s => s.id === 'baoyan'));
  assert.ok(SIMULATOR_SCENARIOS.some(s => s.id === 'pe'));
  const rowA = { school: '清华大学', title: '推免办法', answer: '前10%可申请推免，须通过英语六级425分，无挂科记录。', source_url: TEST_SOURCE_URL };
  const rowB = { school: '北京大学', title: '推免办法', answer: '学院择优录取推免生，须无违纪处分。', source_url: TEST_SOURCE_URL };
  const pk = compareDualSchoolSimulation({
    scenarioId: 'baoyan', schoolA: '清华大学', schoolB: '北京大学',
    userInputs: { rank: '前 10%', english: '仅四级通过', failed: '无挂科无重修', record: '无处分无失信' },
    rowA, rowB, peerRows: [rowA, rowB]
  });
  assert.equal(pk.blockersA, 1);
  assert.equal(pk.blockersB, 0);
  assert.equal(pk.advantageSchool, '北京大学');
});

test('76. AI 幻觉照妖镜 12 规则、numericDiff 数值对照与 buildCalibratedReply 校准重写', () => {
  assert.ok(detectClaimConflict('挂过科重修过且没考六级也能保研', '推免不得有不及格且须六级425').some(r => r.includes('保研')));
  assert.ok(detectClaimConflict('期末前随时都能退课且选课不限学分', '退课截止第2周，每学期学分上限26分').some(r => r.includes('退课')));
  assert.ok(detectClaimConflict('助学金不用证明人人都能领', '须完成家庭经济困难认定并公示').some(r => r.includes('资助')));
  const nd = findFirstNumericDiff('允许用 2000W 吹风机', '严禁超过 800W 电器');
  assert.deepEqual(nd, { claimed: '2000W', official: '800W' });
  const report = auditClaimsAgainstCorpus('听说允许用 2000W 吹风机。', {
    targetSchool: '武汉大学',
    targetRows: [{ school: '武汉大学', title: '宿舍规定', answer: '严禁使用超过 800W 的大功率违章电器和吹风机。', source_url: TEST_SOURCE_URL, source_date: '2026-09-01' }],
    allSchoolRows: []
  });
  assert.deepEqual(report.items[0].numericDiff, { claimed: '2000W', official: '800W' });
  const cal = buildCalibratedReply(report);
  assert.equal(cal.correctedCount, 1);
  assert.ok(cal.text.includes('[纠偏]') && cal.text.includes(TEST_SOURCE_URL));
});

test('77. answer-helpers 智能关联追问 buildRelatedFollowUpQuestions 与新增场景推断', () => {
  assert.equal(inferSimulatorScenario('大三保研推免需要六级吗'), 'baoyan');
  assert.equal(inferSimulatorScenario('体测免测要什么证明'), 'pe');
  const f1 = buildRelatedFollowUpQuestions({ school: '清华大学', topicLabel: '转专业', query: '清华大学 转专业' });
  assert.ok(f1.length >= 2 && f1.every(x => x.query.startsWith('清华大学 ')));
  const f2 = buildRelatedFollowUpQuestions({ school: '', topicLabel: '未知主题', query: '随便问问' });
  assert.ok(f2.length >= 3);
});

test('78. policy-diff 4 维抽取（deadline/redline）与 computeDiffDivergenceScore 差异度量化', () => {
  assert.ok(extractDimension('须在考前3天线上提交，每年9月办理。', 'deadline').includes('考前'));
  assert.ok(extractDimension('严禁使用热得快，违者通报批评。', 'redline').includes('严禁'));
  const div = computeDiffDivergenceScore([
    { school: 'A校', row: { answer: '需 100 元，教务系统办理，考前3天截止，严禁补办。' } },
    { school: 'B校', row: { answer: '免费，辅导员办理，第2周截止，允许特批补办。' } }
  ]);
  assert.equal(div.score, 100);
  assert.equal(div.divergentKeys.length, 4);
});

test('79. handbook-analytics computeClauseSentenceDiff 跨年条文句级 Diff', () => {
  const diff = computeClauseSentenceDiff(
    '大一不得报考四级。报名费30元。须核对照片。',
    '大一下学期可报考四级。报名费30元。须核对照片并线上缴费。'
  );
  assert.ok(diff.added.length >= 2);
  assert.ok(diff.removed.length >= 1);
  assert.ok(diff.unchanged.some(s => s.includes('30元')));
  assert.ok(diff.changeRate > 0 && diff.changeRate <= 100);
});

test('80. ECharts 按需瘦身护栏：echarts-lite/bundle 仅注册必要模块且三处图表不再全量引入', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const liteSrc = fs.readFileSync(path.join(rootDir, 'src/lib/echarts-lite.js'), 'utf8');
  const bundleSrc = fs.readFileSync(path.join(rootDir, 'src/lib/echarts-bundle.js'), 'utf8');
  assert.ok(liteSrc.includes("import('./echarts-bundle.js')") && bundleSrc.includes('echarts/lib/export/core.js') && bundleSrc.includes('echarts/lib/chart/scatter/install.js'));
  ['src/pages/home.js', 'src/components/conflict-map.js', 'src/components/heatmap.js'].forEach(rel => {
    const txt = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(!txt.includes("import('echarts')"), `${rel} 仍残留全量 import('echarts')`);
    assert.ok(txt.includes('echarts-lite.js'), `${rel} 未接入 echarts-lite.js`);
  });
});

test('81. 全站防雪崩与防泄漏护栏：noFullFallback、scenario cleanup 与拍图识校规接线', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  ['src/components/policy-simulator.js', 'src/components/factcheck-arena.js', 'src/components/notice-auditor.js'].forEach(rel => {
    const txt = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(txt.includes('noFullFallback: true'), `${rel} 缺少 noFullFallback: true`);
  });
  const scSrc = fs.readFileSync(path.join(rootDir, 'src/components/scenario-guide.js'), 'utf8');
  assert.ok(scSrc.includes('const offSchool =') && scSrc.includes('offSchool()'));
  const homeSrc = fs.readFileSync(path.join(rootDir, 'src/pages/home.js'), 'utf8');
  assert.ok(homeSrc.includes('openPhotoOcrDialog') && homeSrc.includes("'paste'") && homeSrc.includes("'drop'"));
  assert.ok(homeSrc.includes('cleanupScenario?.()'));
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-db.js'), 'utf8');
  assert.ok(dbSrc.includes('fetchFullVersionsForTimeline') && dbSrc.includes('fastTopicRows'));
});

test('82. 全站功能闭环护栏：三幕舞台、本校置顶、365 校榜单多选 PK 与 /eval/ 活评测筛选', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const demoSrc = fs.readFileSync(path.join(rootDir, 'src/components/hero-demo.js'), 'utf8');
  assert.ok(demoSrc.includes('DEMO_MODES') && demoSrc.includes('data-demo-mode'));
  const wbSrc = fs.readFileSync(path.join(rootDir, 'src/components/hero-workbench.js'), 'utf8');
  assert.ok(wbSrc.includes('我的学校') && wbSrc.includes('wbSwitchSchoolBtn'));
  const scoreSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-score.js'), 'utf8');
  assert.ok(scoreSrc.includes('scorePkBar') && scoreSrc.includes('scoreAllBtn') && scoreSrc.includes('data-pk-pick'));
  const evalSrc = fs.readFileSync(path.join(rootDir, 'src/eval-page.js'), 'utf8');
  assert.ok(evalSrc.includes('data-case-filter') && evalSrc.includes('现场复测'));
  const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main.js'), 'utf8');
  assert.ok(mainSrc.includes('wcShortcutsDialog') && mainSrc.includes('parseRouteFromLocation'));
});

test('83. 零 GSAP 首屏减负护栏：原生 Web Animations 与 IntersectionObserver 取代 GSAP', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  ['src/lib/motion.js', 'src/lib/master-ux.js', 'src/components/scroll-choreography.js', 'vite.config.js'].forEach(rel => {
    const txt = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(!/from\s+['"]gsap|node_modules\/gsap/.test(txt), `${rel} 仍残留 gsap 引用`);
  });
  const choreo = fs.readFileSync(path.join(rootDir, 'src/components/scroll-choreography.js'), 'utf8');
  assert.ok(choreo.includes('IntersectionObserver'));
  const motion = fs.readFileSync(path.join(rootDir, 'src/lib/motion.js'), 'utf8');
  assert.ok(motion.includes('el.animate'));
});

test('84. 智能课表纯函数：时间解析、冲突检测与今日下一节状态', () => {
  assert.deepEqual(parseTimeRangeMinutes('08:00–09:40'), { startMin: 480, endMin: 580 });
  assert.deepEqual(parseTimeRangeMinutes('14：05-15：45'), { startMin: 845, endMin: 945 });
  assert.deepEqual(parseTimeRangeMinutes('第1-2节'), { startMin: 480, endMin: 580 });
  assert.equal(parseTimeRangeMinutes('待定'), null);
  const c1 = { id: 'a', name: '高数', day: 1, slot: '08:00-09:40', weeks: [1, 2, 3] };
  const c2 = { id: 'b', name: '大物', day: 1, slot: '09:00-10:40', weeks: [2, 4] };
  const c3 = { id: 'c', name: '英语', day: 1, slot: '09:00-10:40', weeks: [5, 6] };
  const cf = detectTimetableConflicts([c1, c2, c3]);
  assert.equal(cf.pairs.length, 1);
  assert.equal(cf.conflictIds.has('a') && cf.conflictIds.has('b'), true);
  assert.equal(cf.conflictIds.has('c'), false);
  assert.deepEqual(cf.pairs[0].overlapWeeks, [2]);
  const ongoing = pickNextTodayCourse([{ id: 't1', name: '高数', day: 1, slot: '08:00-09:40', weeks: [1] }], new Date(2026, 8, 7, 8, 30));
  assert.equal(ongoing.status, 'ongoing');
  assert.equal(ongoing.remainingMin, 70);
  const upcoming = pickNextTodayCourse([{ id: 't1', name: '高数', day: 1, slot: '10:00-11:40', weeks: [1] }], new Date(2026, 8, 7, 9, 0));
  assert.equal(upcoming.status, 'upcoming');
  assert.equal(upcoming.inMin, 60);
});

test('85. 智能课表 RFC 5545 .ics 导出：跨月日期、时区与提前 15 分钟提醒', () => {
  const { content, eventCount } = buildTimetableIcs([
    { id: 'c1', name: '高数;强化,班', day: 1, slot: '08:00-09:40', room: '致远楼 204', weeks: [1, 2] },
    { id: 'c2', name: '未定课', day: 2, slot: '待定', room: '待定', weeks: [1] }
  ], { semesterStart: '2026-08-31', school: '清华大学' });
  assert.equal(eventCount, 2);
  assert.ok(content.includes('BEGIN:VCALENDAR') && content.includes('TZID:Asia/Shanghai'));
  assert.ok(content.includes('DTSTART;TZID=Asia/Shanghai:20260831T080000'));
  assert.ok(content.includes('DTSTART;TZID=Asia/Shanghai:20260907T080000'));
  assert.ok(content.includes('TRIGGER:-PT15M') && content.includes('SUMMARY:高数\\;强化\\,班'));
});

test('86. 问学长社区纯函数：关键词筛选、排序、待回复求助与隐私脱敏计数', () => {
  const items = [
    { id: '1', _kind: 'help', school: '清华大学', title: '缓考怎么申', body: '急问流程', verified: 1, replyCount: 0, date: '2026-10-01' },
    { id: '2', _kind: 'help', school: '北京大学', title: '转专业材料', body: '已解决', verified: 5, replyCount: 3, date: '2026-10-02' },
    { id: '3', _kind: 'guide', school: '清华大学', title: '选课避坑', body: '经验分享', verified: 9, replyCount: 1, date: '2026-09-20' }
  ];
  assert.deepEqual(filterAndSortCommunityPosts(items, { keyword: '清华' }).map(x => x.id), ['1', '3']);
  assert.deepEqual(filterAndSortCommunityPosts(items, { sortBy: 'popular' }).map(x => x.id), ['3', '2', '1']);
  assert.deepEqual(filterAndSortCommunityPosts(items, { sortBy: 'replies' }).map(x => x.id), ['2', '3', '1']);
  assert.deepEqual(filterAndSortCommunityPosts(items, { unresolvedOnly: true }).map(x => x.id), ['1']);
  assert.equal(countMaskedPrivacyHits('找 13800138000 或 a@b.com', '找 [手机号已隐藏] 或 [邮箱已隐藏]'), 2);
});

test('87. 问学长社区草稿防丢与深链护栏：保留既有红线与防 IME 重绘静态工具栏', () => {
  assert.equal(FORUM_DRAFT_KEY, 'wc-forum-draft-v13');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const commSrc = fs.readFileSync(path.join(rootDir, 'src/pages/community-views.js'), 'utf8');
  assert.ok(commSrc.includes('draftSchoolFromQuery') && commSrc.includes('data-pkind="help"'));
  assert.ok(commSrc.includes('forumSearchInput') && commSrc.includes('forumFeedListSlot') && commSrc.includes('syncRouteHash'));
  assert.ok(commSrc.includes('fpDraftRestoredHint') && commSrc.includes('countMaskedPrivacyHits'));
});

test('88. AI 专项工具：本地 0 联网框架、Markdown 导出与脱敏历史留存', () => {
  AI_TOOLS.forEach(t => {
    const out = buildLocalToolTemplate(t.id, '测试概念一定成立，请核对 13800138000', '复旦大学');
    assert.ok(out.includes('0 联网') && !out.includes('13800138000'));
  });
  const origLS = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  try {
    const entry = saveToolHistoryEntry({ toolId: 'feynman', toolName: '费曼镜子', input: '联系 13800138000', output: '结果内容', mode: 'local', school: '清华大学' });
    assert.ok(!entry.input.includes('13800138000') && entry.input.includes('[手机号已隐藏]'));
    assert.equal(loadToolHistory().length, 1);
    const md = formatToolReportMarkdown(entry);
    assert.ok(md.includes('费曼镜子') && md.includes('本地框架（0 联网）') && md.includes('清华大学'));
    clearToolHistory();
    assert.equal(loadToolHistory().length, 0);
  } finally {
    globalThis.localStorage = origLS;
  }
});

test('89. 照妖镜强化 findFirstNumericDiff：支持次数、绩点与年级三类量化门槛对照', () => {
  assert.deepEqual(findFirstNumericDiff('在校期间不限转专业次数', '每名学生原则上只能转专业一次'), { claimed: '不限次数', official: '仅限 1 次' });
  assert.deepEqual(findFirstNumericDiff('绩点达到 3.8 以上才能报名', '平均学分绩点达到 2.8 及以上即可报名'), { claimed: '绩点 3.8', official: '绩点 2.8' });
  assert.deepEqual(findFirstNumericDiff('大一不能申请转专业', '一年级学生春季学期可申请转专业'), { claimed: '大二才可申请', official: '一年级/大一可申请' });
  assert.deepEqual(findFirstNumericDiff('允许用 2000W 吹风机', '严禁超过 800W 电器'), { claimed: '2000W', official: '800W' });
  assert.equal(findFirstNumericDiff('需要提交成绩单', '须提交成绩单原件'), null);
});

test('90. 分享卡、双校 PK 沙盘图与 PDF 批注附录护栏（维持 8 模式不变）', () => {
  assert.equal(SHARE_CARD_MODES.length, 8);
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const shareSrc = fs.readFileSync(path.join(rootDir, 'src/lib/share-card.js'), 'utf8');
  assert.ok(shareSrc.includes('it.numericDiff') && shareSrc.includes('shareCardCopyImgBtn') && shareSrc.includes('双校 PK 沙盘图'));
  const simSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-simulator.js'), 'utf8');
  assert.ok(simSrc.includes('simPkExportCardBtn'));
  const pdfSrc = fs.readFileSync(path.join(rootDir, 'src/lib/pdf-export.js'), 'utf8');
  assert.ok(pdfSrc.includes('listBookmarks') && pdfSrc.includes('bookmarkAppendixCount') && pdfSrc.includes('附录 · 我的个人校规批注笔记'));
});

test('91. 390px 移动端浮标防遮挡 CSS 护栏：折叠态贴右下角紧凑显示', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const css = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(css.includes('.showcase-dock.is-collapsed') && css.includes('right: 12px') && css.includes('left: auto'));
  assert.ok(css.includes('.tt-course-card.is-conflict') && css.includes('.forum-toolbar') && css.includes('.mod-history-btn'));
});

test('92. 智能课表 UI 接线护栏：冲突横幅、.ics 日历导出、JSON 备份与粘贴截图识别', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const ttSrc = fs.readFileSync(path.join(rootDir, 'src/pages/timetable.js'), 'utf8');
  assert.ok(ttSrc.includes('ttExportIcsBtn') && ttSrc.includes('ttBackupBtn') && ttSrc.includes('ttConflictBanner'));
  assert.ok(ttSrc.includes("addEventListener('paste'") && ttSrc.includes('detectTimetableConflicts'));
  const uiSrc = fs.readFileSync(path.join(rootDir, 'src/components/page-ui.js'), 'utf8');
  assert.ok(uiSrc.includes('is-conflict') && uiSrc.includes('tt-conflict-chip'));
});

test('93. 选校筛查引擎 evaluateSchoolAgainstCriteria：匹配、不匹配、未收录留白与综合分', () => {
  assert.equal(SCREENER_CRITERIA.length, 6);
  assert.equal(SCREENER_PRESETS.length, 3);
  const meta = { school: '甲校', city: '北京', score: 85, linkRatio: 90, total: 10, aCount: 6, bCount: 3 };
  const rows = [
    { school: '甲校', title: '转专业管理办法', answer: '本校零门槛不限制转出，可申请转专业。', grade: 'A', source_url: TEST_SOURCE_URL },
    { school: '甲校', title: '四六级报考通知', answer: '大一不得报考英语四级。', grade: 'A', source_url: TEST_SOURCE_URL }
  ];
  const res = evaluateSchoolAgainstCriteria(meta, rows, ['transfer_flex', 'cet_freshman', 'dorm_flex', 'high_transparency']);
  assert.equal(res.matchCount, 2);
  assert.equal(res.matchRate, 50);
  assert.equal(res.details.find(d => d.id === 'transfer_flex').status, 'match');
  assert.equal(res.details.find(d => d.id === 'cet_freshman').status, 'mismatch');
  assert.equal(res.details.find(d => d.id === 'dorm_flex').status, 'missing');
  assert.equal(res.details.find(d => d.id === 'high_transparency').status, 'match');
  assert.equal(res.compositeScore, Math.round(50 * 0.72 + 85 * 0.28));
});

test('94. 选校筛查引擎 screenSchoolsByPolicy：多校分组、地区/关键词过滤与空条件排序', () => {
  const schoolsMeta = [
    { school: '甲校', city: '北京', score: 88, linkRatio: 92, total: 12, aCount: 8, bCount: 3 },
    { school: '乙校', city: '上海', score: 70, linkRatio: 60, total: 8, aCount: 2, bCount: 3 }
  ];
  const allRows = [
    { school: '甲校', city: '北京', title: '转专业', answer: '不设门槛自由转专业。', grade: 'A', source_url: TEST_SOURCE_URL },
    { school: '乙校', city: '上海', title: '转专业', answer: '严禁转专业。', grade: 'A', source_url: TEST_SOURCE_URL }
  ];
  const hit = screenSchoolsByPolicy({ allRows, schoolsMeta, selectedCriteria: ['transfer_flex', 'high_transparency'], region: '京津', minMatch: 1 });
  assert.equal(hit.totalScanned, 1);
  assert.equal(hit.matchedCount, 1);
  assert.equal(hit.results[0].school, '甲校');
  const all = screenSchoolsByPolicy({ allRows, schoolsMeta, selectedCriteria: [] });
  assert.equal(all.matchedCount, 2);
  assert.equal(all.results[0].school, '甲校');
  const kw = screenSchoolsByPolicy({ allRows, schoolsMeta, selectedCriteria: [], keyword: '上海' });
  assert.equal(kw.results[0].school, '乙校');
});

test('95. 选校筛查导出 formatScreenerCsv 与 formatScreenerMarkdown：BOM、转义与完整引用', () => {
  const sample = [{
    school: '测试,大学', city: '北京', compositeScore: 86, matchCount: 1, totalCriteria: 1, matchRate: 100, linkRatio: 90, total: 10,
    details: [{ id: 'transfer_flex', label: '转专业更宽松', status: 'match', quote: '可"自由转"专业', sourceUrl: TEST_SOURCE_URL }]
  }];
  const csv = formatScreenerCsv(sample, ['transfer_flex']);
  assert.ok(csv.startsWith('\uFEFF') && csv.includes('"测试,大学"') && csv.includes('""自由转""'));
  const md = formatScreenerMarkdown(sample, ['transfer_flex']);
  assert.ok(md.includes('测试,大学') && md.includes('转专业更宽松') && md.includes(TEST_SOURCE_URL));
});

test('96. 问答速览胶囊 extractAnswerKeyBadges 与带出处引用 formatAnswerCitationMarkdown', () => {
  const badges = extractAnswerKeyBadges({
    title: '转专业办法',
    answer: '请于 2026年3月12日 前提交申请表和成绩单至教务处，逾期不予受理。'
  });
  assert.ok(badges.length >= 3 && badges.length <= 4);
  assert.ok(badges.some(b => b.kind === 'deadline') && badges.some(b => b.kind === 'office') && badges.some(b => b.kind === 'risk'));
  const md = formatAnswerCitationMarkdown({
    query: '转专业条件', school: '清华大学', topicLabel: '转专业', leadText: '核心结论在此。',
    steps: [{ title: '准备材料', detail: '下载申请表' }],
    evidenceList: [{ school: '清华大学', title: '转专业办法', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' }]
  });
  assert.ok(md.includes('【清华大学】转专业条件') && md.includes(TEST_SOURCE_URL) && md.includes('准备材料'));
});

test('97. 办事包快捷填槽 applyDraftPlaceholders：替换非空项且空项保留原占位符', () => {
  const tpl = '我是[你的姓名]，来自[你的学院]的[你的年级/专业]（学号：[你的学号]），专业班级[你的专业及班级]。';
  const filled = applyDraftPlaceholders(tpl, { name: '林同学', college: '信息学院', major: '2024级软工1班', studentId: '' });
  assert.ok(filled.includes('我是林同学') && filled.includes('信息学院') && filled.includes('2024级软工1班'));
  assert.ok(filled.includes('[你的学号]') && !filled.includes('[你的姓名]'));
  assert.equal(applyDraftPlaceholders(tpl, {}), tpl);
});

test('98. 全站本机数据备份 workspace-backup：打包、校验拦截与往返合并恢复', () => {
  const origLS = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  try {
    assert.equal(BACKUP_SCHEMA_VERSION, 'wc-workspace-v14');
    toggleBookmark({ id: 'wb-bm-1', school: '复旦大学', title: '宿舍规定', answer: '严禁2000W' });
    updateBookmarkNote('wb-bm-1', '联系 13800138000', { id: 'wb-bm-1', school: '复旦大学', title: '宿舍规定' });
    saveToolHistoryEntry({ toolId: 'feynman', toolName: '费曼镜子', input: '输入13800138000', output: '输出', mode: 'local' });
    store.set('wc-v8-tt-courses', JSON.stringify([{ id: 'tt-1', name: '高数', day: 1, slot: '08:00-09:40', weeks: [1, 2] }]));
    const bundle = buildWorkspaceBackupBundle();
    assert.equal(bundle.counts.bookmarks, 1);
    assert.equal(bundle.counts.toolHistory, 1);
    assert.equal(bundle.counts.timetable, 1);
    assert.equal(parseWorkspaceBackupBundle('not-json').ok, false);
    assert.equal(parseWorkspaceBackupBundle(JSON.stringify({ schema: 'bad-v1' })).ok, false);
    const jsonStr = JSON.stringify(bundle);
    store.clear();
    const res = restoreWorkspaceBackupBundle(jsonStr, { merge: true });
    assert.equal(res.ok, true);
    assert.equal(res.restored.bookmarks, 1);
    assert.equal(res.restored.toolHistory, 1);
    assert.equal(res.restored.timetable, 1);
    assert.ok(!listBookmarks()[0].note.includes('13800138000'));
  } finally {
    globalThis.localStorage = origLS;
  }
});

test('99. 365 校榜单 CSV 导出 buildSchoolScoreCsv：BOM、表头与特殊字符转义', () => {
  const csv = buildSchoolScoreCsv([{ school: '示例"大学"', city: '长沙,岳麓', score: 92, direct: 80, total: 90, aCount: 50, bCount: 30, linkRatio: 89 }]);
  assert.ok(csv.startsWith('\uFEFF学校名称,城市,覆盖度'));
  assert.ok(csv.includes('"示例""大学"""') && csv.includes('"长沙,岳麓"') && csv.includes(',92,80,90,50,30,89'));
});

test('100. 缺陷修复护栏：me.js 批注按钮参数、handbook.js 静态壳与全场景沙盘正则', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  assert.ok(meSrc.includes("submitId: 'bmNoteSaveConfirm'") && !meSrc.includes("okId: 'bmNoteSaveConfirm'"));
  assert.ok(meSrc.includes('meWorkspaceBackupCard') && meSrc.includes('meExportWorkspaceBtn'));
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  assert.ok(hbSrc.includes('hbCatListSlot') && hbSrc.includes('hbExportVisibleBtn') && hbSrc.includes('保研') && hbSrc.includes('体测'));
});

test('101. 首屏懒加载、动态分包与 dist/js 精准瘦身护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  ['src/components/campus-passport.js', 'src/components/scenario-guide.js'].forEach(rel => {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(src.includes('IntersectionObserver'), `${rel} 缺少 IntersectionObserver 懒加载`);
  });
  const discSrc = fs.readFileSync(path.join(rootDir, 'src/pages/discover.js'), 'utf8');
  assert.ok(discSrc.includes("id: 'screener'") && discSrc.includes("import('../components/school-screener.js')") && discSrc.includes("import('../components/school-score.js')"));
  const viteSrc = fs.readFileSync(path.join(rootDir, 'vite.config.js'), 'utf8');
  assert.ok(viteSrc.includes('runtimeJsFiles') && !viteSrc.includes("['assets', 'fonts', 'js']"));
});

test('102. 沙盘 7 场景全贯通护栏：护照、雷达、路线图均已联通 pe 体测场景', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  ['src/lib/campus-passport-engine.js', 'src/components/school-radar.js', 'src/lib/roadmap-engine.js'].forEach(rel => {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(src.includes("simId: 'pe'"), `${rel} 未联动 pe 沙盘`);
  });
});

test('103. route-state 深链支持 #discover?tab=screener 往返一致', () => {
  const h = buildRouteHash({ view: 'discover', tab: 'screener' });
  assert.equal(h, '#discover?tab=screener');
  const p = parseRouteFromLocation({ hash: h, pathname: '/' });
  assert.equal(p.view, 'discover');
  assert.equal(p.tab, 'screener');
});

test('104. 斜杠指令与快捷键速查同步护栏：/screen 与 /backup', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cmdSrc = fs.readFileSync(path.join(rootDir, 'src/components/command-palette.js'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main.js'), 'utf8');
  assert.ok(cmdSrc.includes("id: 'cmd-screen'") && cmdSrc.includes("id: 'cmd-backup'"));
  assert.ok(mainSrc.includes('/screen') && mainSrc.includes('/backup'));
});

test('105. v14 样式与问答/办事包接线护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const css = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(css.includes('.ask-key-badges') && css.includes('.ak-fill-panel') && css.includes('.scr-criteria-grid') && css.includes('.scr-card'));
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  assert.ok(aiSrc.includes('askKeyBadges') && aiSrc.includes('askCopyCiteBtn'));
  const akSrc = fs.readFileSync(path.join(rootDir, 'src/components/action-kit.js'), 'utf8');
  assert.ok(akSrc.includes('akFillPanel') && akSrc.includes('akFillApplyBtn') && akSrc.includes('applyDraftPlaceholders'));
});

test('106. 多校政策深度研报引擎 buildMultiSchoolResearchReport：汇总、分歧排序、红线与未收录留白', () => {
  assert.equal(REPORT_DIMENSIONS.length, 8);
  assert.equal(REPORT_PRESETS.length, 3);
  const report = buildMultiSchoolResearchReport({
    schools: ['甲校', '乙校', '甲校'],
    rowsBySchool: {
      甲校: [
        { school: '甲校', title: '转专业管理办法', answer: '零门槛不限制转出，允许自主选择专业。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' },
        { school: '甲校', title: '宿舍违章电器规定', answer: '严禁使用大功率吹风机，不得私拉电线，违规一律纪律处分。', grade: 'A', source_url: TEST_SOURCE_URL }
      ],
      乙校: [
        { school: '乙校', title: '转专业细则', answer: '严禁挂科，不得跨校区，一票否决。', grade: 'B', source_url: TEST_SOURCE_URL }
      ]
    },
    bookmarks: [
      { id: 'b1', school: '甲校', title: '转专业备忘', note: '找辅导员签字' },
      { id: 'b2', school: '丙校', title: '无关校', note: '应被过滤' }
    ]
  });
  assert.equal(report.schools.length, 2);
  assert.equal(report.schoolSummaries[0].coveredCount, 2);
  assert.equal(report.schoolSummaries[1].coveredCount, 1);
  assert.equal(report.topDivergentDim.id, 'transfer');
  assert.ok(report.topDivergentDim.scoreSpread >= 12);
  assert.ok(report.redlineAlerts.length >= 2);
  assert.equal(report.relatedBookmarks.length, 1);
  assert.equal(report.relatedBookmarks[0].school, '甲校');
  assert.ok(report.executiveSummary.includes('甲校') && report.executiveSummary.includes('转专业门槛'));
});

test('107. 多校政策深度研报导出：Markdown 矩阵与独立打印 HTML（含 XSS 转义）', () => {
  const report = buildMultiSchoolResearchReport({
    schools: ['甲校<script>', '乙校'],
    rowsBySchool: {
      '甲校<script>': [{ school: '甲校<script>', title: '转专业', answer: '零门槛允许转专业。', grade: 'A', source_url: TEST_SOURCE_URL }],
      '乙校': [{ school: '乙校', title: '转专业', answer: '严禁挂科，不得申请。', grade: 'A', source_url: TEST_SOURCE_URL }]
    }
  });
  const md = formatResearchReportMarkdown(report);
  assert.ok(md.includes('执行摘要') && md.includes('8 维跨校分歧矩阵') && md.includes(TEST_SOURCE_URL));
  const html = formatResearchReportPrintHtml(report);
  assert.ok(html.includes('<!doctype html>') && html.includes('@media print') && html.includes('打印 / 另存为 PDF'));
  assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'));
  assert.equal(formatResearchReportMarkdown(null), '');
  assert.equal(formatResearchReportPrintHtml(null), '');
});

test('108. 抽屉跨校搜校纯函数 filterInspectorPeerRows：排除自身与校名/城市大小写过滤', () => {
  const rows = [
    { id: '1', school: '清华大学', city: '北京' },
    { id: '2', school: '北京大学', city: '北京' },
    { id: '3', school: '复旦大学', city: 'Shanghai' }
  ];
  assert.deepEqual(filterInspectorPeerRows(rows, '', '1').map(r => r.id), ['2', '3']);
  assert.deepEqual(filterInspectorPeerRows(rows, '北京', '1').map(r => r.id), ['2']);
  assert.deepEqual(filterInspectorPeerRows(rows, 'shanghai', '1').map(r => r.id), ['3']);
  assert.equal(filterInspectorPeerRows(rows, '不存在', '1').length, 0);
});

test('109. 时间轴 Markdown 导出 formatTimelineMarkdown：含版本说明、句级变动与空集容错', () => {
  assert.equal(formatTimelineMarkdown(null), '');
  assert.equal(formatTimelineMarkdown({ nodes: [] }), '');
  const md = formatTimelineMarkdown({
    title: '四六级报名',
    school: '全国高校',
    note: '真实年份分布',
    nodes: [
      { version: '2024 年', school: '甲校', date: '2024-03-01', fullAnswer: '大一不得报考四级。报名费30元。', sourceUrl: TEST_SOURCE_URL },
      { version: '2026 年', school: '乙校', date: '2026-03-01', isCurrent: true, fullAnswer: '大一下学期可报考四级。报名费30元。', sourceUrl: TEST_SOURCE_URL }
    ]
  });
  assert.ok(md.includes('四六级报名 · 历年公开文件演变') && md.includes('变动率') && md.includes(TEST_SOURCE_URL));
});

test('110. 主包极限拆瘦护栏：6 大非首屏模块改为动态导入且无反向静态污染', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const homeSrc = fs.readFileSync(path.join(rootDir, 'src/pages/home.js'), 'utf8');
  assert.ok(!/^import .*campus-passport\.js/m.test(homeSrc));
  assert.ok(!/^import .*scenario-guide\.js/m.test(homeSrc));
  assert.ok(!/^import .*photo-ocr-modal\.js/m.test(homeSrc));
  assert.ok(!/^import .*speech-ocr\.js/m.test(homeSrc));
  assert.ok(homeSrc.includes("import('../components/campus-passport.js')") && homeSrc.includes("import('../components/scenario-guide.js')"));
  const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main.js'), 'utf8');
  assert.ok(!/^import .*command-palette\.js/m.test(mainSrc) && !/^import .*showcase-theater\.js/m.test(mainSrc));
  assert.ok(mainSrc.includes("import('./components/command-palette.js')") && mainSrc.includes("import('./components/showcase-theater.js')"));
  const navSrc = fs.readFileSync(path.join(rootDir, 'src/components/nav.js'), 'utf8');
  assert.ok(!/^import .*command-palette\.js/m.test(navSrc) && navSrc.includes("import('./command-palette.js')"));
  const wbSrc = fs.readFileSync(path.join(rootDir, 'src/components/hero-workbench.js'), 'utf8');
  const inspSrc = fs.readFileSync(path.join(rootDir, 'src/components/inspector-drawer.js'), 'utf8');
  assert.ok(!/^import .*research-report-modal\.js/m.test(wbSrc) && !/^import .*policy-diff\.js/m.test(wbSrc));
  assert.ok(!/^import .*research-report-modal\.js/m.test(inspSrc) && !/^import .*policy-diff\.js/m.test(inspSrc));
});

test('111. 全站深度研报入口接线护栏：discover/screener/score/cmdk/inspector/workbench', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  ['src/pages/discover.js', 'src/components/school-screener.js', 'src/components/school-score.js', 'src/components/command-palette.js', 'src/components/inspector-drawer.js', 'src/components/hero-workbench.js'].forEach(rel => {
    const txt = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(txt.includes('research-report-modal.js') && txt.includes('openResearchReportDialog'), `${rel} 未接入深度研报弹窗`);
  });
});

test('112. /transparency/ 审计修复护栏：本机书签纳入审计日志列表与 JSON 导出', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const tpSrc = fs.readFileSync(path.join(rootDir, 'src/transparency-page.js'), 'utf8');
  assert.ok(tpSrc.includes("tag: '校规收藏'") && tpSrc.includes('bmSummary') && tpSrc.includes('bookmarks: bmSummary'));
});

test('113. timeline.js 竞态保护、清理返回值与 Markdown 导出接线护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const tlSrc = fs.readFileSync(path.join(rootDir, 'src/components/timeline.js'), 'utf8');
  assert.ok(tlSrc.includes('loadSeq') && tlSrc.includes('tlExportMdBtn') && tlSrc.includes('return () => { loadSeq += 1; }'));
  const discSrc = fs.readFileSync(path.join(rootDir, 'src/pages/discover.js'), 'utf8');
  assert.ok(discSrc.includes('cleanup = mountTimeline('));
});

test('114. hero-workbench 6 大高频议题与 3 校研报接线护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const wbSrc = fs.readFileSync(path.join(rootDir, 'src/components/hero-workbench.js'), 'utf8');
  assert.ok(wbSrc.includes("no: 126, label: '宿舍电器'") && wbSrc.includes("no: 107, label: '国家奖学金'") && wbSrc.includes('wbOpenReportBtn'));
});

test('115. /eval/ 活评测静态搜题防失焦与汇总导出护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const evalSrc = fs.readFileSync(path.join(rootDir, 'src/eval-page.js'), 'utf8');
  assert.ok(evalSrc.includes('evalCaseSearch') && evalSrc.includes('evalCasesTbodySlot') && evalSrc.includes('evalExportSummaryBtn'));
});

test('116. v15 深度研报样式与快捷键速查同步护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const css = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(css.includes('.rr-kpi-grid') && css.includes('.rr-matrix-table') && css.includes('.rr-school-tag') && css.includes('.rr-redline-list'));
  const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main.js'), 'utf8');
  assert.ok(mainSrc.includes('/report'));
});

test('117. text-signals 独立脱敏与结构化信号提取及 action-kit-engine 兼容重导出', () => {
  assert.equal(maskSensitiveStandalone, maskSensitiveInput);
  assert.equal(maskSensitiveStandalone('联系13800138000，学号:2024001122'), '联系[手机号已隐藏]，学号：[学号已隐藏]');
  const sig = extractSignalsStandalone('截止时间：3月20日前向教务处提交申请表，逾期不予受理。');
  assert.ok(sig.deadlines.length >= 1 && sig.offices.includes('教务处') && sig.materials.length >= 1 && sig.risks.length >= 1);
});

test('118. 学年政策日历引擎 buildSchoolPolicyCalendar：19 节点覆盖 12 个月、紧迫分组与诚实留白', () => {
  assert.equal(CALENDAR_EVENTS.length, 19);
  assert.equal(new Set(CALENDAR_EVENTS.map(e => e.month)).size, 12);
  const rows = [
    { school: '甲校', title: '转专业实施办法', answer: '每年春季学期3月15日前向教务处提交书面申请表，严禁挂科。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-02-01' },
    { school: '甲校', title: '四六级报名通知', answer: '3月20日开放网报，逾期不予受理。', grade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' },
    { school: '甲校', title: '宿舍违章电器管理', answer: '严禁使用大功率吹风机。', grade: 'B', source_url: TEST_SOURCE_URL, source_date: '2025-09-01' }
  ];
  const cal = buildSchoolPolicyCalendar({ school: '甲校', rows, currentMonth: 3, completedIds: ['cal-transfer'] });
  assert.equal(cal.total, 19);
  assert.equal(cal.coveredCount, 4);
  assert.equal(cal.officialCount, 4);
  assert.equal(cal.officialRate, 21);
  assert.equal(cal.doneCount, 1);
  assert.equal(cal.pct, 5);
  assert.equal(cal.upcomingCount, 4);
  const missingScholar = cal.items.find(it => it.id === 'cal-scholarship');
  assert.equal(missingScholar.covered, false);
  assert.ok(missingScholar.summary.includes('暂未收录') && missingScholar.summary.includes('甲校'));
});

test('119. 学年政策日历导出 buildPolicyCalendarIcs：跨年推算、-P3D 提醒与转义', () => {
  assert.deepEqual(buildPolicyCalendarIcs(null), { content: '', eventCount: 0 });
  const cal = buildSchoolPolicyCalendar({
    school: '甲校,东区;总部',
    rows: [{ school: '甲校,东区;总部', title: '转专业', answer: '3月10日前申请。', grade: 'A', source_url: TEST_SOURCE_URL }],
    currentMonth: 10,
    completedIds: ['cal-scholarship']
  });
  const all = buildPolicyCalendarIcs(cal, { year: 2026, onlyPending: false });
  assert.equal(all.eventCount, 19);
  assert.ok(all.content.includes('BEGIN:VCALENDAR') && all.content.includes('TRIGGER:-P3D') && all.content.includes('TZID=Asia/Shanghai'));
  assert.ok(all.content.includes('20270301T090000'));
  assert.ok(all.content.includes('甲校\\,东区\\;总部'));
  const pending = buildPolicyCalendarIcs(cal, { year: 2026, onlyPending: true });
  assert.equal(pending.eventCount, 18);
});

test('120. 学年政策日历 Markdown 导出 formatPolicyCalendarMarkdown', () => {
  assert.equal(formatPolicyCalendarMarkdown(null), '');
  const cal = buildSchoolPolicyCalendar({
    school: '乙校',
    rows: [{ school: '乙校', title: '转专业', answer: '3月10日前申请，严禁跨科造假。', grade: 'A', source_url: TEST_SOURCE_URL }],
    currentMonth: 3,
    completedIds: ['cal-transfer']
  });
  const md = formatPolicyCalendarMarkdown(cal);
  assert.ok(md.includes('乙校 · 学年政策日历与防踩坑清单'));
  assert.ok(md.includes('本月及下月紧迫必办') && md.includes('[x]') && md.includes('[ ]'));
  assert.ok(md.includes(TEST_SOURCE_URL) && md.includes('暂未收录'));
});

test('121. v16 主包二次爆破护栏：剥离 7 大非首屏静态依赖与 supabase-extra 顶层引用', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const banned = /action-kit-engine\.js|inspector-drawer\.js|school-switcher\.js|verify-crowd\.js|evidence-animation\.js|policy-calendar-modal\.js|pwa-register\.js/;
  ['src/main.js', 'src/pages/home.js', 'src/components/nav.js', 'src/components/ai-answer.js', 'src/components/hero-workbench.js', 'src/components/evidence-card.js'].forEach(rel => {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const staticImports = src.match(/^import\s+.*$/gm) || [];
    for (const line of staticImports) {
      assert.ok(!banned.test(line), `${rel} 仍存在重型静态导入: ${line}`);
    }
  });
  ['src/main.js', 'src/components/ai-answer.js'].forEach(rel => {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(!/^import .*supabase-extra\.js/m.test(src), `${rel} 仍存在 supabase-extra 顶层静态导入`);
  });
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/inspector-opener.js')));
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/school-switcher-opener.js')));
});

test('122. 全站政策日历 5 处入口与 /calendar 快捷键接线护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  ['src/components/scenario-guide.js', 'src/pages/timetable.js', 'src/pages/me.js', 'src/components/command-palette.js', 'src/pages/discover.js'].forEach(rel => {
    const txt = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(txt.includes('policy-calendar-modal.js') && txt.includes('openPolicyCalendarDialog'), `${rel} 未接入政策日历弹窗`);
  });
  const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main.js'), 'utf8');
  assert.ok(mainSrc.includes('/calendar'));
});

test('123. 离线 PWA Service Worker 与 App 安装护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const swSrc = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('wc-shell-v16') && swSrc.includes('SKIP_WAITING') && swSrc.includes('url.origin !== self.location.origin') && swSrc.includes('sw\\.js'));
  const viteCfg = fs.readFileSync(path.join(rootDir, 'vite.config.js'), 'utf8');
  assert.ok(viteCfg.includes("'sw.js'"));
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
  assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 4);
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.some(i => i.sizes === '512x512'));
  assert.equal(typeof initPwaRuntime, 'function');
  assert.equal(typeof getPwaRuntimeStatus, 'function');
  assert.equal(typeof promptPwaInstall, 'function');
  assert.equal(getPwaRuntimeStatus().online, true);
});

test('124. workspace-backup 扩展往返兼容：policyCalendar 与 roadmapProgress 及旧版备份兼容', () => {
  assert.equal(POLICY_CALENDAR_BACKUP_KEY, POLICY_CALENDAR_STORAGE_KEY);
  assert.equal(ROADMAP_DONE_BACKUP_KEY, 'wc-roadmap-done-v16');
  const store = new Map();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  try {
    const legacy = parseWorkspaceBackupBundle(JSON.stringify({
      schema: BACKUP_SCHEMA_VERSION,
      data: { bookmarks: [], toolHistory: [], timetable: { courses: [] }, archive: [] }
    }));
    assert.equal(legacy.ok, true);
    assert.deepEqual(legacy.bundle.data.policyCalendar, {});
    assert.deepEqual(legacy.bundle.data.roadmapProgress, {});
    assert.equal(legacy.counts.policyCalendar, 0);
    assert.equal(legacy.counts.roadmapProgress, 0);

    const incoming = {
      schema: BACKUP_SCHEMA_VERSION,
      data: {
        bookmarks: [],
        toolHistory: [],
        timetable: { courses: [] },
        archive: [],
        policyCalendar: { '清华大学': ['cal-transfer', 'cal-cet-spring'] },
        roadmapProgress: { '清华大学': ['y1-dorm'] }
      }
    };
    const res = restoreWorkspaceBackupBundle(incoming, { merge: true });
    assert.equal(res.ok, true);
    assert.equal(res.restored.policyCalendar, 2);
    assert.equal(res.restored.roadmapProgress, 1);
    const repacked = buildWorkspaceBackupBundle();
    assert.equal(repacked.counts.policyCalendar, 2);
    assert.equal(repacked.counts.roadmapProgress, 1);
    assert.deepEqual(repacked.data.policyCalendar['清华大学'], ['cal-transfer', 'cal-cet-spring']);
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }
});

test('125. 全站证据卡一键引用复制与 hero-demo 键盘无障碍/暂停定格护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cardSrc = fs.readFileSync(path.join(rootDir, 'src/components/evidence-card.js'), 'utf8');
  assert.ok(cardSrc.includes('data-copy-cite') && cardSrc.includes('formatAnswerCitationMarkdown'));
  const demoSrc = fs.readFileSync(path.join(rootDir, 'src/components/hero-demo.js'), 'utf8');
  assert.ok(demoSrc.includes('demoPauseBtn') && demoSrc.includes('ArrowRight') && demoSrc.includes('ArrowLeft') && demoSrc.includes('Home') && demoSrc.includes('End'));
});

test('126. 四年路线图进度持久化与 v16 政策日历 CSS 类名护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const sgSrc = fs.readFileSync(path.join(rootDir, 'src/components/scenario-guide.js'), 'utf8');
  assert.ok(sgSrc.includes('wc-roadmap-done-v16') && sgSrc.includes('data-rm-done') && sgSrc.includes('rmStageDoneMeta') && sgSrc.includes('rmOpenCalendarBtn'));
  const css = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(css.includes('.pc-shell') && css.includes('.pc-event-card') && css.includes('.pc-progress-fill') && css.includes('.rm-node-check') && css.includes('.me-pwa-card'));
});

test('127. native-bridge 平台检测、Base64 编码与原生文件/打印/外链桥接', () => {
  assert.equal(getNativePlatform(), 'web');
  assert.equal(isNativeApp(), false);
  assert.equal(getNativeInfo().label, 'Web 浏览器');
  const txtB64 = encodeContentToBase64('智识校园 ICS');
  assert.equal(Buffer.from(txtB64, 'base64').toString('utf8'), '智识校园 ICS');
  assert.equal(encodeContentToBase64('data:image/png;base64,QUJD'), 'QUJD');

  const calls = [];
  const prevWin = globalThis.window;
  globalThis.window = {
    WCNative: {
      getPlatform: () => 'android',
      getVersion: () => '16.0.0',
      saveBase64File: (...args) => calls.push(['save', ...args]),
      printHtml: (...args) => calls.push(['print', ...args]),
      openExternal: (...args) => calls.push(['open', ...args])
    }
  };
  try {
    assert.equal(getNativePlatform(), 'android');
    assert.equal(isNativeApp(), true);
    assert.equal(getNativeInfo().label, 'Android 原生客户端');
    assert.equal(tryNativeSaveFile({ filename: 'cal.ics', content: 'BEGIN:VCALENDAR', mimeType: 'text/calendar', share: true }), true);
    assert.equal(tryNativePrintHtml('研报', '<h1>Hi</h1>'), true);
    assert.equal(tryNativeOpenExternal('javascript:alert(1)'), false);
    assert.equal(tryNativeOpenExternal('https://www.tsinghua.edu.cn'), true);
    assert.equal(calls.length, 3);
    assert.equal(calls[0][1], 'cal.ics');
    assert.equal(Buffer.from(calls[0][2], 'base64').toString('utf8'), 'BEGIN:VCALENDAR');
    assert.equal(calls[1][0], 'print');
    assert.equal(calls[2][1], 'https://www.tsinghua.edu.cn');
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
});

test('128. handleNativeBackPress 5 级智能返回键状态机全分支校验', () => {
  let closedDlg = false;
  let closedInsp = false;
  let closedDrawer = false;
  let navigatedHome = false;

  const r1 = handleNativeBackPress({
    doc: { querySelectorAll: () => [{ close: () => { closedDlg = true; } }], getElementById: () => null },
    currentView: 'discover'
  });
  assert.deepEqual(r1, { handled: true, action: 'close-dialog' });
  assert.equal(closedDlg, true);

  const r2 = handleNativeBackPress({
    doc: { querySelectorAll: () => [], getElementById: (id) => (id === 'wcInspectorBackdrop' ? { remove: () => {} } : null) },
    currentView: 'discover',
    onCloseInspector: () => { closedInsp = true; }
  });
  assert.deepEqual(r2, { handled: true, action: 'close-inspector' });
  assert.equal(closedInsp, true);

  const r3 = handleNativeBackPress({
    doc: {
      querySelectorAll: () => [],
      getElementById: (id) => {
        if (id === 'wcMobileDrawer') return { classList: { contains: (c) => c === 'open', remove: () => {} } };
        if (id === 'drawerCloseBtn') return { click: () => { closedDrawer = true; } };
        return null;
      }
    },
    currentView: 'discover'
  });
  assert.deepEqual(r3, { handled: true, action: 'close-drawer' });
  assert.equal(closedDrawer, true);

  const r4 = handleNativeBackPress({
    doc: { querySelectorAll: () => [], getElementById: () => null },
    currentView: 'me',
    onNavigateHome: () => { navigatedHome = true; }
  });
  assert.deepEqual(r4, { handled: true, action: 'back-home' });
  assert.equal(navigatedHome, true);

  const r5 = handleNativeBackPress({
    doc: { querySelectorAll: () => [], getElementById: () => null },
    currentView: 'ask'
  });
  assert.deepEqual(r5, { handled: false, action: 'exit-candidate' });
});

test('129. 全站导出/打印/主题与原生桥接接线护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  assert.ok(fs.readFileSync(path.join(rootDir, 'src/lib/format-utils.js'), 'utf8').includes('tryNativeSaveFile'));
  assert.ok(fs.readFileSync(path.join(rootDir, 'src/lib/share-card.js'), 'utf8').includes('tryNativeSaveFile'));
  assert.ok(fs.readFileSync(path.join(rootDir, 'src/components/research-report-modal.js'), 'utf8').includes('tryNativePrintHtml'));
  assert.ok(fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8').includes('getNativeInfo'));
  assert.ok(fs.readFileSync(path.join(rootDir, 'src/lib/pwa-register.js'), 'utf8').includes('if (window.WCNative) return;'));
  assert.ok(fs.readFileSync(path.join(rootDir, 'src/main.js'), 'utf8').includes('initNativeBridge'));
});

test('130. Android 与 Windows 原生工程结构与关键能力护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const required = [
    'apps/android/sync-www.mjs',
    'apps/android/app/build.gradle',
    'apps/android/app/src/main/AndroidManifest.xml',
    'apps/android/app/src/main/java/cn/wisdomcampus/app/MainActivity.java',
    'apps/android/app/src/main/res/xml/shortcuts.xml',
    'apps/android/app/src/main/res/xml/file_paths.xml',
    'apps/desktop/package.json',
    'apps/desktop/sync-www.mjs',
    'apps/desktop/preload.js',
    'apps/desktop/main.js',
    'apps/desktop/verify-native-ux.js'
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(rootDir, rel)), `缺少原生工程关键文件: ${rel}`);
  }
  const javaSrc = fs.readFileSync(path.join(rootDir, 'apps/android/app/src/main/java/cn/wisdomcampus/app/MainActivity.java'), 'utf8');
  assert.ok(javaSrc.includes('WCNative') && javaSrc.includes('saveBase64File') && javaSrc.includes('printHtml') && javaSrc.includes('onShowFileChooser') && javaSrc.includes('OnBackPressedCallback'));
  const deskSrc = fs.readFileSync(path.join(rootDir, 'apps/desktop/main.js'), 'utf8');
  assert.ok(deskSrc.includes('wcapp') && deskSrc.includes('printToPDF') && deskSrc.includes('Alt+Shift+W'));
});

test('131. 移动端原生安全区、防误选与触控回弹 CSS 护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const layoutCss = fs.readFileSync(path.join(rootDir, 'src/styles/layout.css'), 'utf8');
  assert.ok(layoutCss.includes('env(safe-area-inset-top'));
  const compCss = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(compCss.includes('data-native-platform="android"') && compCss.includes('overscroll-behavior-y: contain') && compCss.includes('env(safe-area-inset-bottom'));
});

console.log(`All ${passed} v10+ Engine tests passed!`);
