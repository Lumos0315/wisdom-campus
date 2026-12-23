/* ==========================================================================
   WisdomCampus v10 · 四大循证引擎全量单元测试
   覆盖：循证办事包 / 校园通知核验台 / AI 幻觉照妖镜 / 资格决策沙盘
   运行：node tests/upgrade-v10-tests.mjs
   ========================================================================== */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { AI_TOOLS, buildLocalToolTemplate, clearToolHistory, formatToolReportMarkdown, loadToolHistory, saveToolHistoryEntry } from '../src/components/handbook-ai-tools.js';
import { EVIDENCE_CHAIN_COLORS } from '../src/components/evidence-chain.js';
import { extractInspectorTimelineItems, filterInspectorPeerRows } from '../src/components/inspector-drawer.js';
import { formatTimelineMarkdown } from '../src/components/timeline.js';
import { copyTextWithToast, openConfirmDialog, withBusyButton } from '../src/components/feedback.js';
import {
  renderArchiveRowHtml,
  renderChecklistItemHtml,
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
import { getClientDeviceId, parseSseLines, streamAiCompletion } from '../src/lib/ai-stream.js';
import { buildEvidenceVerificationMeta, buildGroundedDraft, buildRefusalHelpDraft, buildRelatedFollowUpQuestions, buildResultEvidenceChainStates, cleanAiLeadText, extractAnswerKeyBadges, extractCriticalThresholds, formatAiEnhancementError, formatAnswerCitationMarkdown, formatMultiSchoolCompareMarkdown, inferSimulatorScenario, parseAiEnhancementPayload, renderQuerySchoolText, resolveCompareTopic, summarizeMultiSchoolConsensus, validateAiEnhancementAgainstEvidence } from '../src/lib/answer-helpers.js';
import { appState, bus as eventBus, setGlobalSchool } from '../src/lib/bus.js';
import { filterBookmarks, formatBookmarksMarkdown, getBookmark, isBookmarked, listBookmarks, removeBookmark, toggleBookmark, updateBookmarkNote } from '../src/lib/bookmarks.js';
import { buildRouteHash, parseRouteFromLocation } from '../src/lib/route-state.js';
import { SCREENER_CRITERIA, SCREENER_PRESETS, evaluateSchoolAgainstCriteria, formatScreenerCsv, formatScreenerMarkdown, formatScreenerPrintHtml, screenSchoolsByPolicy } from '../src/lib/school-screener-engine.js';
import { REPORT_DIMENSIONS, REPORT_PRESETS, buildMultiSchoolResearchReport, formatResearchReportMarkdown, formatResearchReportPrintHtml } from '../src/lib/research-report-engine.js';
import { extractStructuredSignals as extractSignalsStandalone, maskSensitiveInput as maskSensitiveStandalone } from '../src/lib/text-signals.js';
import { CALENDAR_EVENTS, POLICY_CALENDAR_STORAGE_KEY, buildPolicyCalendarIcs, buildSchoolPolicyCalendar, formatPolicyCalendarMarkdown } from '../src/lib/policy-calendar-engine.js';
import { getPwaRuntimeStatus, initPwaRuntime, promptPwaInstall } from '../src/lib/pwa-register.js';
import { encodeContentToBase64, getNativeInfo, getNativePlatform, handleNativeBackPress, isNativeApp, tryNativeOpenExternal, tryNativePrintHtml, tryNativeSaveFile } from '../src/lib/native-bridge.js';
import { APPEAL_DRAFT_BACKUP_KEY, BACKUP_SCHEMA_VERSION, GRAD_AUDIT_BACKUP_KEY, POLICY_CALENDAR_BACKUP_KEY, ROADMAP_DONE_BACKUP_KEY, SCHOLARSHIP_BACKUP_KEY, buildWorkspaceBackupBundle, formatWorkspaceBackupMarkdown, formatWorkspaceBackupPrintHtml, formatWorkspaceBackupSummaryMarkdown, parseWorkspaceBackupBundle, restoreWorkspaceBackupBundle, summarizeWorkspaceBackupDiff, verifyWorkspaceBackupIntegrity } from '../src/lib/workspace-backup.js';
import { SHOWCASE_ACTS } from '../src/components/showcase-theater.js';
import { PASSPORT_DIMENSIONS, PASSPORT_PK_PAIRS, PASSPORT_PROFILES, auditCampusPassport, compareCampusPassports, formatPassportMarkdown, formatPassportPkMarkdown } from '../src/lib/campus-passport-engine.js';
import { ROADMAP_STAGES, buildFourYearRoadmap } from '../src/lib/roadmap-engine.js';
import { filterCommunityFeed, mergeCommunityFeeds, normalizePost, normalizeTextNewlines } from '../src/lib/community-store.js';
import { extractDomain, formatDateTime, downloadBlobFile, readLSString, removeLS, sanitizeFilename, writeLS, writeLSString } from '../src/lib/format-utils.js';
import { DEFAULT_STUDENT_PROFILE, GRAD_AUDIT_DIMENSIONS, STUDENT_AUDIT_PRESETS, computeGraduationRemediationPlan, extractOfficialThresholds, formatGraduationAuditMarkdown, formatGraduationAuditPrintHtml, normalizeStudentProfile, runCrossSchoolAudit, runGraduationAudit } from '../src/lib/graduation-audit-engine.js';
import { AID_PRESETS, AID_PROGRAMS, DEFAULT_AID_PROFILE, buildScholarshipAidIcs, extractAidOfficialSignals, formatScholarshipAidMarkdown, formatScholarshipAidPrintHtml, normalizeAidProfile, runScholarshipAidAudit } from '../src/lib/scholarship-aid-engine.js';
import { APPEAL_SCENARIOS, DEFAULT_APPEAL_DRAFT, buildAppealDeadlineIcs, buildAppealDossier, computeAppealDeadlineInfo, formatAppealDossierMarkdown, formatAppealDossierPrintHtml, normalizeAppealDraft } from '../src/lib/campus-appeal-engine.js';
import { buildCockpitPriorityActions, buildDecisionCockpitSummary, formatDecisionCockpitBriefMarkdown } from '../src/components/decision-cockpit.js';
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
import { buildSingleSchoolTimelineNodes, buildTimelineYearNodes, computeClauseSentenceDiff, countSchoolsByTopic, detectPolicyStanceShift, extractNumericPolicyDeltas, extractSearchKeywords, matchConflictRowsByQuery } from '../src/lib/handbook-analytics.js';
import { applyNaturalFilters, classifyStances, currentSemesterStart, filterConflictPoints, pickSchoolServiceRows, scoreSearchPool, summarizeHandbookCategories } from '../src/lib/handbook-search.js';
import { buildFreshmanPackMetadata, filterFreshmanPackBookmarks, formatPdfBookmarkNote, paginatePdfBlocks, selectFreshmanPackRows, truncateClean } from '../src/lib/pdf-export.js';
import { answerKeyOf, applyVoteDelta, getCurrentActor, getVoterKey } from '../src/lib/supabase-extra.js';
import { FORUM_DRAFT_KEY, countMaskedPrivacyHits, filterAndSortCommunityPosts, formatCommunityFeedMarkdown, maskCampusDormAddress, resolvePostDraftDefaults } from '../src/pages/community-views.js';
import { formatHandbookSliceMarkdown, formatHandbookSlicePrintHtml } from '../src/pages/handbook.js';
import { filterArchiveItems, formatArchiveMarkdown } from '../src/pages/me.js';
import { buildAiCourseDrafts, buildTimetableIcs, detectTimetableConflicts, filterCoursesByWeek, formatTimetableCsv, formatTimetableMarkdown, formatTimetablePrintHtml, formatWeeks, normalizeAiDay, normalizeCourse, parseAiCourseJson, parseTimeRangeMinutes, parseWeeksText, pickNextTodayCourse, summarizeTimetableLoad } from '../src/pages/timetable.js';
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
  buildFactCheckRumorQuickCard,
  detectClaimConflict,
  findFirstNumericDiff,
  formatFactCheckMarkdownReport,
  formatFactCheckPrintHtml,
  splitAtomicClaims
} from '../src/lib/factcheck-engine.js';
import {
  SIMULATOR_SCENARIOS,
  compareDualSchoolSimulation,
  computeCounterfactualHints,
  computeNationalBenchmark,
  evaluateScenario,
  extractPolicyThresholds,
  formatDualSchoolSimulationMarkdown,
  formatSimulatorMarkdownReport,
  formatSimulatorPrintHtml
} from '../src/lib/simulator-engine.js';
import { classifyIntent } from '../src/lib/intent.js';
import { describeSourceLink, isSafeHttpUrl } from '../src/components/annotation-ui.js';
import { buildClarifiedQuery, matchReverseAsk } from '../src/lib/reverse-ask.js';
import { detectTopics } from '../src/lib/topic-dictionary.js';
import { AMBIGUOUS_ALIASES, detectSchools } from '../src/lib/school-mention.js';
import { evaluateSourceTrust, formatDateShort, parseSafeDate } from '../src/data/source-trust.js';
import { coordsForCity } from '../src/data/city-coords.js';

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

test('132. 核心引擎弹窗全量切换轻量懒加载代理与通知核验台打通学年政策日历', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const coreDialogs = [
    'src/components/notice-auditor.js',
    'src/components/factcheck-arena.js',
    'src/components/policy-simulator.js'
  ];
  for (const rel of coreDialogs) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(src.includes('./inspector-opener.js'), `${rel} 应复用轻量 inspector-opener.js`);
    assert.ok(src.includes('./school-switcher-opener.js'), `${rel} 应复用轻量 school-switcher-opener.js`);
    assert.ok(!src.includes("from './inspector-drawer.js'"), `${rel} 不应静态导入 inspector-drawer.js`);
    assert.ok(!src.includes("from './school-switcher.js'"), `${rel} 不应静态导入 school-switcher.js`);
  }
  const naSrc = fs.readFileSync(path.join(rootDir, 'src/components/notice-auditor.js'), 'utf8');
  assert.ok(naSrc.includes('naOpenCalendarBtn') && naSrc.includes('./policy-calendar-modal.js') && naSrc.includes('openPolicyCalendarDialog'));
});

test('133. 全站零静态耦合 inspector-drawer / school-switcher 与手册页接入公共页头护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const walkJs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) return walkJs(full);
    return ent.name.endsWith('.js') ? [full] : [];
  });
  const jsFiles = walkJs(path.join(rootDir, 'src'));
  const offenders = [];
  for (const full of jsFiles) {
    const rel = path.relative(rootDir, full).replace(/\\/g, '/');
    const src = fs.readFileSync(full, 'utf8');
    if (/^\s*import\s+[\s\S]*?from\s+['"][^'"]*(inspector-drawer|school-switcher)\.js['"]/m.test(src)) {
      offenders.push(rel);
    }
  }
  assert.deepStrictEqual(offenders, [], `发现残留静态导入重型抽屉/选校弹窗的模块: ${offenders.join(', ')}`);
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  assert.ok(hbSrc.includes('renderPageHeaderHtml') && hbSrc.includes('../components/page-ui.js'));
});

test('134. 公共清单项组件去重、发现页统一页头与循证办事包直连学年政策日历', () => {
  const html = renderChecklistItemHtml({ attr: 'data-ak-id', key: 'k1<x>', phase: '准备', text: '提交<材料>', checked: true, critical: true });
  assert.ok(html.includes('is-done') && html.includes('is-critical') && html.includes('checked'));
  assert.ok(html.includes('data-ak-id="k1&lt;x&gt;"') && html.includes('提交&lt;材料&gt;'));
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const discSrc = fs.readFileSync(path.join(rootDir, 'src/pages/discover.js'), 'utf8');
  assert.ok(discSrc.includes('renderPageHeaderHtml') && discSrc.includes("headingId: 'discoverHeading'"));
  const akSrc = fs.readFileSync(path.join(rootDir, 'src/components/action-kit.js'), 'utf8');
  assert.ok(akSrc.includes('renderChecklistItemHtml') && akSrc.includes('akOpenCalendarBtn') && akSrc.includes('./policy-calendar-modal.js'));
  const naSrc = fs.readFileSync(path.join(rootDir, 'src/components/notice-auditor.js'), 'utf8');
  assert.ok(naSrc.includes('renderChecklistItemHtml'));
});

test('135. 统一剪贴板复制助手 copyTextWithToast（含 WebView 降级兜底）覆盖五大引擎与问答/护照组件', () => {
  assert.strictEqual(typeof copyTextWithToast, 'function');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const fbSrc = fs.readFileSync(path.join(rootDir, 'src/components/feedback.js'), 'utf8');
  assert.ok(fbSrc.includes('export async function copyTextWithToast') && fbSrc.includes("execCommand('copy')"));
  const unified = [
    'src/components/action-kit.js',
    'src/components/notice-auditor.js',
    'src/components/factcheck-arena.js',
    'src/components/policy-simulator.js',
    'src/components/school-radar.js',
    'src/components/campus-passport.js',
    'src/components/ai-answer.js'
  ];
  for (const rel of unified) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(src.includes('copyTextWithToast'), `${rel} 应复用 copyTextWithToast`);
    assert.ok(!src.includes('navigator.clipboard.writeText'), `${rel} 不应保留手写 navigator.clipboard.writeText`);
  }
});

test('136. 全站零残留手写 navigator.clipboard.writeText 与 AI 工具轻量脱敏解耦护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const walkJs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) return walkJs(full);
    return ent.name.endsWith('.js') ? [full] : [];
  });
  const offenders = [];
  for (const full of walkJs(path.join(rootDir, 'src'))) {
    const rel = path.relative(rootDir, full).replace(/\\/g, '/');
    if (rel === 'src/components/feedback.js') continue;
    const src = fs.readFileSync(full, 'utf8');
    if (src.includes('navigator.clipboard.writeText')) offenders.push(rel);
  }
  assert.deepStrictEqual(offenders, [], `发现残留手写 navigator.clipboard.writeText 的模块: ${offenders.join(', ')}`);
  const toolsSrc = fs.readFileSync(path.join(rootDir, 'src/components/handbook-ai-tools.js'), 'utf8');
  assert.ok(toolsSrc.includes('../lib/text-signals.js') && !toolsSrc.includes('../lib/action-kit-engine.js'));
});

test('137. 社区、照妖镜与沙盘引擎彻底解耦 action-kit-engine.js 护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const walkJs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) return walkJs(full);
    return ent.name.endsWith('.js') ? [full] : [];
  });
  const allowed = new Set(['src/components/action-kit.js', 'src/components/notice-auditor.js']);
  const offenders = [];
  for (const full of walkJs(path.join(rootDir, 'src'))) {
    const rel = path.relative(rootDir, full).replace(/\\/g, '/');
    if (allowed.has(rel)) continue;
    const src = fs.readFileSync(full, 'utf8');
    if (src.includes('action-kit-engine.js')) offenders.push(rel);
  }
  assert.deepStrictEqual(offenders, [], `发现非办事包/通知核验模块静态耦合 action-kit-engine.js: ${offenders.join(', ')}`);
});

test('138. 防崩溃本地字符串读写工具 readLSString/writeLSString 与受控模块零裸调 localStorage.getItem 护栏', () => {
  assert.strictEqual(typeof readLSString, 'function');
  assert.strictEqual(typeof writeLSString, 'function');
  assert.strictEqual(readLSString('wc-nonexistent-key', 'fallback-val'), 'fallback-val');
  assert.doesNotThrow(() => writeLSString('wc-nonexistent-key', 'v'));
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const rel of ['src/components/verify-crowd.js', 'src/lib/supabase-extra.js', 'src/lib/roles.js', 'src/subpage-shell.js']) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(!src.includes('localStorage.getItem'), `${rel} 不应保留手写 localStorage.getItem`);
  }
});

test('139. 防崩溃 removeLS 工具收口与 ai-stream/master-ux/roles 零手写 localStorage 护栏', () => {
  assert.strictEqual(typeof removeLS, 'function');
  assert.doesNotThrow(() => removeLS('wc-nonexistent-key'));
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const rel of ['src/lib/ai-stream.js', 'src/lib/master-ux.js', 'src/lib/roles.js']) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(!src.includes('localStorage.getItem') && !src.includes('localStorage.setItem') && !src.includes('localStorage.removeItem'), `${rel} 应统一复用 format-utils 本地存储工具`);
  }
  const busSrc = fs.readFileSync(path.join(rootDir, 'src/lib/bus.js'), 'utf8');
  assert.ok(!busSrc.includes('format-utils.js'), 'bus.js 不得反向导入 format-utils.js 以防循环依赖');
});

test('140. 纠错与高校大使认领弹窗复用公共表单组件与 withBusyButton 防连点护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const vcSrc = fs.readFileSync(path.join(rootDir, 'src/components/verify-crowd.js'), 'utf8');
  assert.ok(vcSrc.includes('renderFormFieldHtml') && vcSrc.includes('renderDialogFooterHtml'));
  assert.ok((vcSrc.match(/withBusyButton\(/g) || []).length >= 2, '纠错与大使认领双弹窗均应接入 withBusyButton 防连点');
});

test('141. 毕业与保研预警引擎：6 维官网红线提取与一票否决/未收录诚实拒判校验', () => {
  assert.equal(GRAD_AUDIT_DIMENSIONS.length, 6);
  const th = extractOfficialThresholds('学士学位授予平均学分绩点不低于 2.2，累计不及格 15 学分给予学业警告，毕业论文文字复制比不超过 15%，体测成绩须达 50 分，大学英语四级不再与学位挂钩，推免要求无不及格且六级 450 分以上。');
  assert.equal(th.gpaMin, 2.2);
  assert.equal(th.warnCredits, 15);
  assert.equal(th.dupMaxPct, 15);
  assert.equal(th.peMinScore, 50);
  assert.equal(th.cetDecoupled, true);
  assert.equal(th.zeroFailBaoyan, true);
  assert.equal(th.cet6BaoyanMin, 450);
  const mockRows = [
    { school: '测试大学', title: '学士学位授予平均学分绩点规定', answer: '学士学位授予要求平均学分绩点不低于 2.2。', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' },
    { school: '测试大学', title: '学业警告与挂科重修办法', answer: '累计不及格 10 学分将触发学业警告。', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' },
    { school: '测试大学', title: '体质健康测试毕业要求', answer: '体测成绩低于 50 分按结业处理。', source_url: TEST_SOURCE_URL, source_date: '2026-03-01' }
  ];
  const riskReport = runGraduationAudit({ school: '测试大学', profile: { gpa: 1.9, failedCredits: 12, peScore: 46 }, schoolRows: mockRows });
  assert.equal(riskReport.overallLevel, 'block');
  assert.ok(riskReport.counts.block >= 3);
  assert.equal(riskReport.counts.unverified, 3, '未收录的 3 维必须诚实标记为 unverified');
  assert.ok(riskReport.items.some(it => it.status === 'unverified' && it.headline.includes('诚实拒判')));
});

test('142. 毕业与保研预警引擎：3 套预设画像、档案归一化与三校同步压力测试', () => {
  assert.equal(STUDENT_AUDIT_PRESETS.length, 3);
  const norm = normalizeStudentProfile({ gpa: 9.9, rankPct: -5, failedCredits: -2, cet4: 999, peScore: 120, thesisDupPct: 150 });
  assert.equal(norm.gpa, 5);
  assert.equal(norm.rankPct, 1);
  assert.equal(norm.failedCredits, 0);
  assert.equal(norm.cet4, 710);
  assert.equal(norm.peScore, 100);
  assert.equal(norm.thesisDupPct, 100);
  const rowsLoose = [{ school: 'A校', title: '学位授予绩点', answer: '平均学分绩点不低于 1.8', source_url: TEST_SOURCE_URL }];
  const rowsStrict = [{ school: 'B校', title: '学位授予绩点', answer: '平均学分绩点不低于 2.8', source_url: TEST_SOURCE_URL }];
  const cross = runCrossSchoolAudit({ profile: { ...DEFAULT_STUDENT_PROFILE, gpa: 2.3 }, schoolRowsMap: { 'A校': rowsLoose, 'B校': rowsStrict } });
  assert.equal(cross.schools.length, 2);
  assert.equal(cross.easiestSchool, 'A校');
  assert.equal(cross.strictestSchool, 'B校');
});

test('143. 毕业与保研预警引擎：Markdown 与 A4 打印 HTML 导出含官网溯源与脱敏护栏', () => {
  const report = runGraduationAudit({
    school: '湖南文理学院',
    profile: STUDENT_AUDIT_PRESETS[0].profile,
    schoolRows: [{ school: '湖南文理学院', title: '推荐免试保研细则', answer: '推免要求无不及格且六级 425 以上。', source_url: TEST_SOURCE_URL, source_date: '2026-04-01' }]
  });
  const md = formatGraduationAuditMarkdown(report);
  assert.ok(md.includes('湖南文理学院') && md.includes('毕业稳妥度') && md.includes('保研就绪度') && md.includes(TEST_SOURCE_URL));
  const html = formatGraduationAuditPrintHtml(report);
  assert.ok(html.includes('<!DOCTYPE html>') && html.includes('#F7F6F2') && html.includes('#C23B22') && html.includes(TEST_SOURCE_URL));
});

test('144. 毕业与保研预警中心弹窗零静态耦合、轻量代理与全站 4 入口打通护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src/components/graduation-audit-modal.js'), 'utf8');
  assert.ok(modalSrc.includes('./inspector-opener.js') && modalSrc.includes('./school-switcher-opener.js'));
  assert.ok(modalSrc.includes('copyTextWithToast') && modalSrc.includes('tryNativePrintHtml') && modalSrc.includes('gaCrossTestBtn'));
  assert.ok(!modalSrc.includes('navigator.clipboard.writeText') && !modalSrc.includes('localStorage.getItem'));
  for (const rel of ['src/components/command-palette.js', 'src/pages/me.js', 'src/pages/handbook.js', 'src/pages/discover.js']) {
    const s = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(s.includes('graduation-audit-modal.js') && s.includes('openGraduationAuditDialog'), `${rel} 应动态接入毕业保研预警中心`);
  }
});

test('145. 毕业与保研预警中心批注本 CSS 与 390px 响应式护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const css = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(css.includes('.ga-inputs-grid') && css.includes('.ga-ring-svg') && css.includes('.ga-dim-card.is-block') && css.includes('.ga-cross-grid'));
});

test('146. 奖助学金测算引擎：7 通道结构与官网金额/互斥/时薪正则信号提取', () => {
  assert.equal(AID_PROGRAMS.length, 7);
  const sig = extractAidOfficialSignals('国家奖学金 10000 元，国家励志奖学金 6000 元，同一学年不可兼得，要求专业前 10% 且无不及格，校内勤工助学每小时 22 元。');
  assert.ok(sig.amounts.includes(10000) && sig.amounts.includes(6000));
  assert.equal(sig.rankMaxPct, 10);
  assert.equal(sig.hourlyWage, 22);
  assert.equal(sig.nonStackable, true);
  assert.equal(sig.zeroFailRequired, true);
});

test('147. 奖助学金测算引擎：国奖 vs 国励志互斥自动选优与合法全额叠加求解', () => {
  const report = runScholarshipAidAudit({
    school: '湖南文理学院',
    profile: AID_PRESETS[0].profile,
    schoolRows: []
  });
  assert.ok(report.conflicts.some(c => c.code === 'NAT_MUTEX'), '同时符合国奖与国励志时必须触发互斥选优');
  assert.equal(report.conflictSavedDelta, 4000);
  const natSch = report.items.find(i => i.id === 'national_scholarship');
  const natIns = report.items.find(i => i.id === 'national_inspirational');
  const natGrant = report.items.find(i => i.id === 'national_grant');
  assert.equal(natSch.selectedInOptimal, true);
  assert.equal(natIns.excludedByMutex, true);
  assert.equal(natGrant.selectedInOptimal, true, '国家助学金应可与国奖合规叠加');
  assert.ok(report.maxGrantTotal >= 14500 && report.maxWithLoanTotal > report.maxGrantTotal);
});

test('148. 奖助学金测算引擎：大一新生与挂科 1 门硬红线拦截及合规保底通道', () => {
  const freshman = runScholarshipAidAudit({ school: '测试大学', profile: AID_PRESETS[2].profile, schoolRows: [] });
  assert.equal(freshman.items.find(i => i.id === 'national_scholarship').eligible, false);
  assert.equal(freshman.items.find(i => i.id === 'national_inspirational').eligible, false);
  assert.equal(freshman.items.find(i => i.id === 'national_grant').selectedInOptimal, true);
  assert.equal(freshman.items.find(i => i.id === 'student_loan').selectedInOptimal, true);
  const failed = runScholarshipAidAudit({ school: '测试大学', profile: AID_PRESETS[3].profile, schoolRows: [] });
  assert.equal(failed.items.find(i => i.id === 'national_scholarship').eligible, false);
  assert.equal(failed.items.find(i => i.id === 'school_merit').eligible, false);
  assert.equal(failed.items.find(i => i.id === 'national_grant').selectedInOptimal, true);
  assert.equal(failed.items.find(i => i.id === 'work_study').selectedInOptimal, true);
});

test('149. 奖助学金测算引擎：本校校奖禁兼条款防虚高与工时 ≤40h 边界归一化', () => {
  const norm = normalizeAidProfile({ gpa: 7, rankPct: 0, workStudyHoursMonth: 90, tuitionAnnual: 99999 });
  assert.equal(norm.gpa, 5);
  assert.equal(norm.rankPct, 1);
  assert.equal(norm.workStudyHoursMonth, 40, '教育部规定勤工助学每月不超过 40 小时');
  assert.equal(norm.tuitionAnnual, 30000);
  const rows = [{ school: 'A校', title: '校级综合奖学金评定办法', answer: '校级奖学金与国家奖学金不可兼得，奖金就高发放。', source_url: TEST_SOURCE_URL }];
  const res = runScholarshipAidAudit({ school: 'A校', profile: AID_PRESETS[0].profile, schoolRows: rows });
  assert.ok(res.conflicts.some(c => c.code === 'SCHOOL_MUTEX'));
  assert.equal(res.items.find(i => i.id === 'school_merit').excludedByMutex, true);
});

test('150. 奖助学金测算引擎：Markdown / RFC 5545 .ics / A4 批注本打印 HTML 导出校验', () => {
  const report = runScholarshipAidAudit({
    school: '湖南文理学院',
    profile: DEFAULT_AID_PROFILE,
    schoolRows: [{ school: '湖南文理学院', title: '国家奖学金评选细则', answer: '国家奖学金 10000 元。', source_url: TEST_SOURCE_URL, source_date: '2026-04-01' }]
  });
  const md = formatScholarshipAidMarkdown(report);
  assert.ok(md.includes('湖南文理学院') && md.includes('最高合规无偿奖助') && md.includes(TEST_SOURCE_URL));
  const ics = buildScholarshipAidIcs(report);
  assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.includes('BEGIN:VALARM') && ics.includes('TRIGGER:-P3D') && ics.includes('END:VCALENDAR'));
  const html = formatScholarshipAidPrintHtml(report);
  assert.ok(html.includes('<!DOCTYPE html>') && html.includes('#F7F6F2') && html.includes('#C23B22') && html.includes(TEST_SOURCE_URL));
});

test('151. 校园权益申诉引擎：5 大维权场景与输入自动本地隐私脱敏护栏', () => {
  assert.equal(APPEAL_SCENARIOS.length, 5);
  const norm = normalizeAppealDraft({
    scenarioId: 'discipline_appeal',
    eventDate: '2026-06-10',
    college: '计算机学院 13812345678',
    factSummary: '本人手机号 13812345678，邮箱 test@edu.cn，请求核查监考记录。'
  });
  assert.equal(norm.scenarioId, 'discipline_appeal');
  assert.ok(!norm.college.includes('13812345678') && !norm.factSummary.includes('13812345678'));
});

test('152. 校园权益申诉引擎：法定申诉窗口倒计时四态（unknown/active/urgent/expired）精准校验', () => {
  const sc = APPEAL_SCENARIOS.find(s => s.id === 'discipline_appeal');
  const now = new Date(2026, 5, 18); // 2026-06-18
  assert.equal(computeAppealDeadlineInfo(sc, '', now).urgency, 'unknown');
  const active = computeAppealDeadlineInfo(sc, '2026-06-15', now); // deadline 06-25, 7 days left
  assert.equal(active.urgency, 'active');
  assert.equal(active.daysLeft, 7);
  const urgent = computeAppealDeadlineInfo(sc, '2026-06-10', now); // deadline 06-20, 2 days left
  assert.equal(urgent.urgency, 'urgent');
  assert.equal(urgent.daysLeft, 2);
  const expired = computeAppealDeadlineInfo(sc, '2026-06-01', now); // deadline 06-11, -7 days
  assert.equal(expired.urgency, 'expired');
  assert.ok(expired.daysLeft < 0);
});

test('153. 校园权益申诉引擎：证据链完备度评分、本校条文挂载与教育部令第 41 号三级救济路线', () => {
  const mockRows = [{ school: '测试大学', title: '学生考试成绩复核与查卷管理办法', answer: '成绩公布后 7 日内向开课学院申请复核。', source_url: TEST_SOURCE_URL }];
  const d = buildAppealDossier({
    school: '测试大学',
    draft: { scenarioId: 'grade_review', eventDate: '2026-06-15', checkedIds: ['ev_grade_shot', 'ev_syllabus', 'ev_attendance', 'ev_teacher_chat'] },
    schoolRows: mockRows,
    nowDate: new Date(2026, 5, 18)
  });
  assert.equal(d.readinessScore, 100);
  assert.equal(d.matchedRows.length, 1);
  assert.equal(d.escalationSteps.length, 3);
  assert.equal(d.communicationScripts.length, 2);
  assert.ok(d.formalLetterText.includes('测试大学') && d.formalLetterText.includes(TEST_SOURCE_URL));
});

test('154. 校园权益申诉引擎：卷宗 Markdown 与 A4 批注本打印 HTML 导出校验', () => {
  const d = buildAppealDossier({ school: '湖南文理学院', draft: DEFAULT_APPEAL_DRAFT, schoolRows: [] });
  const md = formatAppealDossierMarkdown(d);
  assert.ok(md.includes('湖南文理学院') && md.includes('三级法定救济路线图') && md.includes('书面申诉'));
  const html = formatAppealDossierPrintHtml(d);
  assert.ok(html.includes('<!DOCTYPE html>') && html.includes('#F7F6F2') && html.includes('#C23B22'));
});

test('155. 首页决策驾驶舱聚合引擎：跨模块毕业/奖助/申诉/知识资产数据聚合校验', () => {
  const summary = buildDecisionCockpitSummary({
    school: '湖南文理学院',
    gradProfile: { grade: '大二', gpa: 2.05, rankPct: 75, failedCredits: 12, peScore: 48 },
    aidProfile: AID_PRESETS[0].profile,
    appealDraft: { scenarioId: 'scholarship_dispute', checkedIds: ['ev_public_notice', 'ev_award_cert', 'ev_rule_clause'] },
    bookmarksCount: 5,
    calendarCount: 4,
    timetableCount: 8
  });
  assert.equal(summary.grad.risk, 'alert');
  assert.ok(summary.aid.maxGrantTotal >= 14500 && summary.aid.conflictCount >= 1);
  assert.equal(summary.appeal.scenarioLabel, '评奖异议');
  assert.ok(summary.appeal.readinessScore >= 80);
  assert.deepEqual(summary.assets, { bookmarks: 5, calendarNodes: 4, timetableCourses: 8 });
});

test('156. 全站整库备份升级：保持 v14 兼容并完整打包/脱敏/恢复三大引擎档案', () => {
  const prevLS = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  try {
    store.set(GRAD_AUDIT_BACKUP_KEY, JSON.stringify({ grade: '大三', gpa: 3.85 }));
    store.set(SCHOLARSHIP_BACKUP_KEY, JSON.stringify({ grade: '大三', familyTier: 'special' }));
    store.set(APPEAL_DRAFT_BACKUP_KEY, JSON.stringify({ scenarioId: 'grade_review', factSummary: '联系 13900001111 核查成绩' }));
    const bundle = buildWorkspaceBackupBundle();
    assert.equal(bundle.schema, BACKUP_SCHEMA_VERSION);
    assert.equal(bundle.counts.profiles, 3);
    assert.ok(!bundle.data.profiles.appealDraft.factSummary.includes('13900001111'), '备份导出前申诉草稿必须脱敏');
    store.clear();
    const res = restoreWorkspaceBackupBundle(bundle, { merge: false });
    assert.equal(res.ok, true);
    assert.equal(res.restored.profilesRestored, 3);
    assert.equal(JSON.parse(store.get(GRAD_AUDIT_BACKUP_KEY)).gpa, 3.85);
    assert.equal(JSON.parse(store.get(SCHOLARSHIP_BACKUP_KEY)).familyTier, 'special');
  } finally {
    globalThis.localStorage = prevLS;
  }
});

test('157. v18 三大新工作台零静态耦合、轻量代理、安全存储与原生打印签名护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const rel of ['src/components/scholarship-aid-modal.js', 'src/components/campus-appeal-modal.js', 'src/components/graduation-audit-modal.js']) {
    const s = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(s.includes('./inspector-opener.js') && s.includes('./school-switcher-opener.js'), `${rel} 应使用轻量懒加载代理`);
    assert.ok(s.includes('copyTextWithToast') && s.includes('tryNativePrintHtml'));
    assert.ok(!s.includes('navigator.clipboard.writeText') && !s.includes('localStorage.getItem') && !s.includes('action-kit-engine.js'));
    assert.ok(!/tryNativePrintHtml\(\s*\{/.test(s) && !/tryNativePrintHtml\(\s*html\s*,/.test(s), `${rel} 调用 tryNativePrintHtml 必须按 (title, html) 传参`);
  }
  const dcSrc = fs.readFileSync(path.join(rootDir, 'src/components/decision-cockpit.js'), 'utf8');
  assert.ok(!dcSrc.includes('localStorage.getItem') && !dcSrc.includes('navigator.clipboard.writeText'));
});

test('158. v18 全站多入口与首页驾驶舱懒加载打通护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const homeSrc = fs.readFileSync(path.join(rootDir, 'src/pages/home.js'), 'utf8');
  assert.ok(homeSrc.includes('decisionCockpitHost') && homeSrc.includes("import('../components/decision-cockpit.js')"));
  const cmdSrc = fs.readFileSync(path.join(rootDir, 'src/components/command-palette.js'), 'utf8');
  assert.ok(cmdSrc.includes('/aid ') && cmdSrc.includes('/appeal ') && cmdSrc.includes('/cockpit '));
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  assert.ok(meSrc.includes('meGoScholarship') && meSrc.includes('meGoAppeal'));
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  assert.ok(hbSrc.includes('hbOpenAidBtn') && hbSrc.includes('hbOpenAppealBtn'));
  const discSrc = fs.readFileSync(path.join(rootDir, 'src/pages/discover.js'), 'utf8');
  assert.ok(discSrc.includes('discOpenAidBtn'));
});

test('159. v18 批注本响应式 CSS 与 390px 适配护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const css = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(css.includes('.sa-inputs-grid') && css.includes('.sa-waterfall') && css.includes('.ca-letter-preview') && css.includes('.dc-grid'));
});

test('160. v18 全部预设画像与维权场景压力自检（零 NaN / 零空输出）', () => {
  for (const preset of AID_PRESETS) {
    const r = runScholarshipAidAudit({ school: '湖南文理学院', profile: preset.profile, schoolRows: [] });
    assert.ok(Number.isFinite(r.maxGrantTotal) && Number.isFinite(r.maxWithLoanTotal), `预设 ${preset.id} 金额应为有限数字`);
    assert.equal(r.items.length, 7);
  }
  for (const sc of APPEAL_SCENARIOS) {
    const d = buildAppealDossier({ school: '湖南文理学院', draft: { scenarioId: sc.id }, schoolRows: [] });
    assert.ok(d.formalLetterText.length > 100 && d.escalationSteps.length === 3, `场景 ${sc.id} 应产出完整申诉卷宗`);
  }
});

test('161. 云端深度调试护栏：零 document.write，全站打印统一走安全 Blob + noopener', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const rel of [
    'src/components/scholarship-aid-modal.js',
    'src/components/campus-appeal-modal.js',
    'src/components/graduation-audit-modal.js',
    'src/components/research-report-modal.js'
  ]) {
    const s = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(!s.includes('document.write'), `${rel} 不得使用不安全的 document.write`);
    assert.ok(s.includes("new Blob([html]") && s.includes("noopener") && s.includes("revokeObjectURL"), `${rel} 应使用 Blob + noopener + revokeObjectURL 安全打印`);
  }
});

test('162. 云端深度调试护栏：profiles:change 事件总线实时同步与原生快捷入口', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const rel of [
    'src/components/graduation-audit-modal.js',
    'src/components/scholarship-aid-modal.js',
    'src/components/campus-appeal-modal.js',
    'src/components/policy-calendar-modal.js',
    'src/lib/workspace-backup.js'
  ]) {
    const s = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(s.includes("bus.emit('profiles:change'"), `${rel} 保存档案或恢复备份后应广播 profiles:change`);
  }
  const dcSrc = fs.readFileSync(path.join(rootDir, 'src/components/decision-cockpit.js'), 'utf8');
  assert.ok(dcSrc.includes("bus.on('profiles:change'") && dcSrc.includes('offProfiles()'), '首页驾驶舱应订阅并释放 profiles:change');
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  assert.ok(meSrc.includes("bus.on('profiles:change'") && meSrc.includes('offProfiles()') && meSrc.includes('profilesRestored'), '个人中心应订阅 profiles:change 并展示 profilesRestored');
  const nbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/native-bridge.js'), 'utf8');
  assert.ok((nbSrc.includes("case 'audit':") || nbSrc.includes("key === 'audit'")) && (nbSrc.includes("case 'aid':") || nbSrc.includes("key === 'aid'")) && (nbSrc.includes("case 'appeal':") || nbSrc.includes("key === 'appeal'")), 'native-bridge 应注册 audit/aid/appeal 原生快捷入口');
});

test('163. 云端深度调试护栏：申诉非法日期校验、DST 安全倒计时与逾期零负天数文案', () => {
  const sc = APPEAL_SCENARIOS[0];
  const bad1 = computeAppealDeadlineInfo(sc, '2026-02-31', new Date(2026, 2, 1));
  const bad2 = computeAppealDeadlineInfo(sc, '2026-13-45', new Date(2026, 2, 1));
  assert.equal(bad1.urgency, 'unknown');
  assert.equal(bad1.daysLeft, null);
  assert.equal(bad2.urgency, 'unknown');
  const zeroDay = computeAppealDeadlineInfo(sc, '2026-05-01', new Date(2026, 4, 8));
  assert.equal(zeroDay.daysLeft, 0);
  assert.equal(zeroDay.urgency, 'urgent');
  const expired = computeAppealDeadlineInfo(sc, '2026-05-01', new Date(2026, 4, 15));
  assert.equal(expired.daysLeft, -7);
  assert.equal(expired.urgency, 'expired');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dcSrc = fs.readFileSync(path.join(rootDir, 'src/components/decision-cockpit.js'), 'utf8');
  assert.ok(dcSrc.includes('已逾期') && dcSrc.includes('今日截止'), '驾驶舱应对逾期与当日截止做友好文案处理，不得显示负天数');
});

test('164. 云端深度调试护栏：/cockpit 命令即时挂载与首页销毁释放', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cmdSrc = fs.readFileSync(path.join(rootDir, 'src/components/command-palette.js'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(rootDir, 'src/pages/home.js'), 'utf8');
  assert.ok(cmdSrc.includes("bus.emit('cockpit:focus')"), '/cockpit 应通过 cockpit:focus 触发即时挂载并滚动');
  assert.ok(homeSrc.includes("bus.on('cockpit:focus'") && homeSrc.includes('offCockpitFocus()'), '首页应响应并清理 cockpit:focus 监听器');
});

test('165. 云端深度调试护栏：零旧色号残留与 v18 打印配色合规', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const saEng = fs.readFileSync(path.join(rootDir, 'src/lib/scholarship-aid-engine.js'), 'utf8');
  assert.ok(!saEng.includes('#B45309'), 'scholarship-aid-engine.js 不得残留旧色号 #B45309');
});

test('166. A线护栏：scoreSearchPool 未命中 topicNos 行不得因 indexOf=-1 获得更高加分', () => {
  const pool = [
    { id: 1, school: '清华大学', question_no: 44, title: '四六级怎么报名', answer: '教务系统报名。', effectiveGrade: 'A', trustScore: 95 },
    { id: 2, school: '清华大学', question_no: 999, title: '四六级怎么报名', answer: '教务系统报名。', effectiveGrade: 'A', trustScore: 95 }
  ];
  const res = scoreSearchPool(pool, '清华大学四六级怎么报名', { school: '清华大学', topicNos: [44] });
  assert.equal(res[0].question_no, 44, '精确命中 topicNos[0] 的条目必须排在未命中议题号之前');
});

test('167. A线护栏：常见词防误识别为高校简称（重大违纪/广大学生/有人大一/天大的事）', () => {
  assert.equal(detectSchools('重大违纪处分会退学吗').singleSchool, '');
  assert.equal(detectSchools('重大疾病休学怎么办理').singleSchool, '');
  assert.equal(detectSchools('广大学生怎么申请助学金').singleSchool, '');
  assert.equal(detectSchools('有人大一就考过六级吗').singleSchool, '');
  assert.equal(detectSchools('天大的事也要先请假').singleSchool, '');
  assert.equal(detectSchools('重大转专业条件').singleSchool, '重庆大学');
  assert.equal(detectSchools('广大宿舍能用吹风机吗').singleSchool, '广州大学');
  assert.equal(detectSchools('人大保研政策').singleSchool, '中国人民大学');
  assert.equal(detectSchools('天大四六级报名').singleSchool, '天津大学');
});

test('168. A线护栏：maskSensitiveInput 覆盖分隔手机号、+86 号段与银行卡号脱敏', () => {
  const raw = '手机+86 138-1234-5678 或 139 8765 4321，卡号6222021234567890123，学号：2023-010203';
  const out = maskSensitiveInput(raw);
  assert.ok(!out.includes('138-1234-5678') && !out.includes('139 8765 4321'), '分隔与+86手机号必须脱敏');
  assert.ok(!out.includes('6222021234567890123') && out.includes('[银行卡号已隐藏]'), '银行卡号必须脱敏');
  assert.ok(!out.includes('2023-010203') && out.includes('[学号已隐藏]'), '带连字符学号必须脱敏');
});

test('169. A线护栏：parseAiEnhancementPayload 抵御代码块尾部杂项花括号并清洗步骤', () => {
  const tricky = {
    model: 'glm-4-flash',
    choices: [{
      message: {
        content: '```json\n{"lead":"需先登录教务系统提交申请","steps":[{"title":"第一步","detail":"准备成绩单","grade":"A"},"联系辅导员签字"]}\n```\n注：参考{教务处}最新公告'
      }
    }]
  };
  const parsed = parseAiEnhancementPayload(tricky);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.steps.length, 2);
  assert.equal(parsed.steps[1].detail, '联系辅导员签字');
});

test('170. A线护栏：ai-answer.js 多校对比竞态守卫、AI 中断释放与正确路由跳转', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const src = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  assert.ok(src.includes('abortActiveAi()'), 'ai-answer.js 应统一取消在途 AI 补答请求');
  assert.ok(src.includes('renderMultiSchoolCompare = async (query, schools, topicRes, mySeq)'), '多校对比应校验请求序号防竞态覆盖');
  assert.ok(!src.includes("bus.emit('navigate', 'home')"), '对比卡片跳转护照不得传字符串 home');
});

test('171. C线护栏：PDF 附录私人批注导出前强制本地 PII 脱敏', () => {
  const out = formatPdfBookmarkNote({ note: '辅导员电话 138-1234-5678，学号：2023-010203，银行卡 6222021234567890123' });
  assert.ok(out.startsWith('我的批注：'));
  assert.ok(!out.includes('138-1234-5678'), 'PDF 批注不得泄露手机号');
  assert.ok(!out.includes('2023-010203'), 'PDF 批注不得泄露学号');
  assert.ok(!out.includes('6222021234567890123'), 'PDF 批注不得泄露银行卡号');
});

test('172. C线护栏：buildTimetableIcs 拒绝非法日期（如 2026-02-31）静默进位', () => {
  const sample = [{ id: 'c1', name: '高等数学', day: 1, slot: '08:00-09:40', room: '一教101', weeks: [1] }];
  const bad = buildTimetableIcs(sample, { semesterStart: '2026-02-31', school: '清华大学' });
  assert.equal(bad.eventCount, 1);
  assert.ok(!bad.content.includes('DTSTART;TZID=Asia/Shanghai:20260303T080000'), '2026-02-31 不得静默进位为 3 月 3 日');
  const ok = buildTimetableIcs(sample, { semesterStart: '2026-03-02', school: '清华大学' });
  assert.ok(ok.content.includes('DTSTART;TZID=Asia/Shanghai:20260302T080000'), '合法周一日期应精确生成 DTSTART');
});

test('173. C线护栏：parseAiCourseJson 抵御尾部杂项花括号与方括号说明', () => {
  const tricky = '```json\n{"courses":[{"name":"数据结构","day":1,"slot":"08:00-09:40","room":"信息楼308","weeks":"1-16"}]}\n```\n备注：[仅供参考]，如有变动以{教务处}通知为准';
  const parsed = parseAiCourseJson(tricky);
  assert.ok(Array.isArray(parsed.courses) && parsed.courses.length === 1);
  assert.equal(parsed.courses[0].name, '数据结构');
});

test('174. C线护栏：pdf-export 画布内存释放/异常兜底 与 timetable 跨页同步/去重', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pdfSrc = fs.readFileSync(path.join(rootDir, 'src/lib/pdf-export.js'), 'utf8');
  const ttSrc = fs.readFileSync(path.join(rootDir, 'src/pages/timetable.js'), 'utf8');
  assert.ok(pdfSrc.includes('getSchoolCompletenessList().catch(() => [])'), 'PDF 导出应兜底学校完整度元信息异常');
  assert.ok(pdfSrc.includes('canvas.width = 0;') && pdfSrc.includes('exportCanvas.width = 0;'), 'PDF 导出应释放离屏 Canvas 位图内存');
  assert.ok(ttSrc.includes("bus.emit('profiles:change', { source: 'timetable' })"), '课表写入后应广播 profiles:change');
  assert.ok(ttSrc.includes("bus.on('profiles:change'") && ttSrc.includes('offProfiles()'), '课表页应响应备份恢复并卸载监听');
  assert.ok(ttSrc.includes('usedIds.has(String(c.id))'), '课表 JSON 追加导入应避免重复 ID 冲突');
});

test('175. C线护栏：handbook/community 卸载定时器清理、安全选择器与零旧色号残留', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  const cmSrc = fs.readFileSync(path.join(rootDir, 'src/pages/community-views.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(hbSrc.includes('clearTimeout(activeLoadingTimer)') && hbSrc.includes('clearTimeout(pdfHideTimer)'), '手册页卸载应清理异步定时器');
  assert.ok(hbSrc.includes('!listSlot.isConnected'), '手册页异步渲染前应校验 DOM 仍挂载');
  assert.ok(!cmSrc.includes('[data-post-id="${createdId}"]'), '社区新帖定位不得直接拼接未转义 CSS 选择器');
  assert.ok(cmSrc.includes('clearTimeout(feedSkelTimer)') && cmSrc.includes('clearTimeout(cacheRefreshTimer)'), '社区页卸载应清理骨架与缓存定时器');
  assert.ok(!/#(?:1A47E5|15803D|B45309|F1F4FC|B8C6F8)/i.test(cssSrc), '样式表不得残留已废弃旧色号');
});

test('176. B线护栏：照妖镜数值比对统一 W/瓦 与 GPA/绩点 单位，避免漏抓网传数值冲突', () => {
  const wattDiff = findFirstNumericDiff('寝室里可以直接使用 2000W 的大功率吹风机', '学生宿舍严禁使用超过 800瓦 的违章电器');
  assert.ok(wattDiff && wattDiff.claimed.includes('2000') && wattDiff.official.includes('800'), '2000W 与 800瓦 必须被归一化识别为数值冲突');
  const gpaDiff = findFirstNumericDiff('要求 GPA 3.8 以上才可转专业', '申请转专业需平均学分绩点 2.5 以上');
  assert.ok(gpaDiff, 'GPA 与 绩点 必须被识别为同维度数值冲突');
});

test('177. B线护栏：buildActionKitIcs 拦截非法日期（2月30日）并修复 23:30 跨日零时长日程', () => {
  const ref = new Date(2026, 2, 10, 10, 0, 0);
  const badIcs = buildActionKitIcs({ school: '测试大学', topic: '材料提交', deadlines: ['2026年2月30日 17:00'], items: [] }, { referenceDate: ref });
  assert.ok(!badIcs.includes('DTSTART:20260230'), '非法日期 2月30日 不得写入 DTSTART');
  assert.ok(badIcs.includes('DTSTART:20260311T090000'), '非法日期应安全回退为次日 09:00');
  const lateIcs = buildActionKitIcs({ school: '测试大学', topic: '系统截止', deadlines: ['2026年12月24日 23:30'], items: [] }, { referenceDate: ref });
  assert.ok(lateIcs.includes('DTSTART:20261224T233000'), '23:30 起始时间应保留');
  assert.ok(lateIcs.includes('DTEND:20261225T003000'), '23:30 结束时间应跨日顺延至次日 00:30，不得生成零时长日程');
});

test('178. B线护栏：照妖镜与资格沙盘修复护照 PK 路由、异步竞态守卫与无障碍选项卡状态', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const fcSrc = fs.readFileSync(path.join(rootDir, 'src/components/factcheck-arena.js'), 'utf8');
  const simSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-simulator.js'), 'utf8');
  assert.ok(!fcSrc.includes("bus.emit('navigate', 'home')"), '照妖镜跳转护照 PK 不得传字符串 home');
  assert.ok(!simSrc.includes("bus.emit('navigate', 'home')"), '沙盘跳转护照 PK 不得传字符串 home');
  assert.ok(fcSrc.includes('if (seq !== auditSeq || !dlg.isConnected) return;'), '照妖镜应校验异步序号与弹窗挂载态');
  assert.ok(simSrc.includes("b.setAttribute('aria-selected'"), '沙盘单校/PK 选项卡应同步 aria-selected');
});

test('179. B线护栏：校园通知核验台具备异步竞态守卫与清空中断保护', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const naSrc = fs.readFileSync(path.join(rootDir, 'src/components/notice-auditor.js'), 'utf8');
  assert.ok(naSrc.includes('if (seq !== auditSeq || !dlg.isConnected) return;'), '通知核验台应校验异步序号与弹窗挂载态');
  assert.ok(naSrc.includes('auditSeq += 1;'), '清空通知输入时应递增序号以取消在途旧结果写入');
});

test('180. B线护栏：选校筛选引擎防 CSV 公式注入并钳位异常评分边界', () => {
  const res = evaluateSchoolAgainstCriteria({ school: '=CMD|calc', city: '+北京', score: 180, linkRatio: -25, total: -3 }, [], []);
  assert.equal(res.score, 100, '异常超界 score 必须钳位至 100');
  assert.equal(res.linkRatio, 0, '负值 linkRatio 必须钳位至 0');
  assert.equal(res.total, 0, '负值 total 必须钳位至 0');
  assert.equal(res.compositeScore, 100);
  const csv = formatScreenerCsv([res], []);
  assert.ok(csv.includes("'=CMD|calc"), 'CSV 导出必须中和以 = 开头的单元格公式注入');
  assert.ok(csv.includes("'+北京"), 'CSV 导出必须中和以 + 开头的单元格公式注入');
});

test('181. B线护栏：全站组件彻底清零错误路由 bus.emit(navigate, home)', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const compDir = path.join(rootDir, 'src/components');
  for (const file of fs.readdirSync(compDir).filter(f => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(compDir, file), 'utf8');
    assert.ok(!src.includes("bus.emit('navigate', 'home')"), `${file} 不得再使用裸字符串 home 路由`);
  }
});

test('182. B线护栏：school-screener 异常兜底竞态保护 与 action-kit 流式精修并发守卫', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const scrSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-screener.js'), 'utf8');
  const akSrc = fs.readFileSync(path.join(rootDir, 'src/components/action-kit.js'), 'utf8');
  assert.ok(scrSrc.includes("getActiveAnswers('').catch(() => [])") && scrSrc.includes('if (seq !== loadSeq || !container.isConnected) return;'), '筛选器加载应捕获异常并防异步竞态');
  assert.ok(akSrc.includes('if (abortCtrl !== ctrl || !dlg.isConnected) return;'), '办事包流式精修应防并发点击覆盖与卸载写入');
});

test('183. C线护栏：workspace-backup 导出时脱敏书签批注、覆盖恢复清空课表并广播课表同步', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const wbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/workspace-backup.js'), 'utf8');
  assert.ok(wbSrc.includes('const bookmarks = sanitizeArray(listBookmarks()') && wbSrc.includes('maskSensitiveInput(String(bm.note || \'\'))'), '导出备份包时必须对书签私人批注执行本地脱敏');
  assert.ok(wbSrc.includes('else if (!merge) {\n    writeLS(TT_PERSIST_KEY, false);'), '覆盖恢复空课表备份时应清除旧本机课表');
  assert.ok(wbSrc.includes('ttRes.merged.length > 0 || timetable.persist || !merge'), '仅恢复课表时也必须广播 profiles:change');
});

test('184. C线护栏：me.js 备份文件读取异常捕获、身份面板异步竞态守卫与主题单选无障碍', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  assert.ok(meSrc.includes("catch (err) { showToast(err?.message || '读取备份文件失败'"), '导入工作区备份应捕获文件读取异常');
  assert.ok(meSrc.includes('if (seq !== identitySeq || !slot.isConnected) return;'), '身份审批面板应校验异步序号与挂载态');
  assert.ok(meSrc.includes('role="radio" aria-checked=') && meSrc.includes("b.setAttribute('aria-checked'"), '外观主题切换应具备完整 radio 无障碍状态');
});

test('185. C线护栏：discover.js 动态视图模块离线容错 与 全站 iconSvg 图标注册完整性', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const discSrc = fs.readFileSync(path.join(rootDir, 'src/pages/discover.js'), 'utf8');
  assert.ok(discSrc.includes('视图模块加载失败（可能处于离线状态）'), '发现页动态加载失败应展示友好离线提示');
  const iconsSrc = fs.readFileSync(path.join(rootDir, 'src/lib/icons.js'), 'utf8');
  const registered = new Set(Array.from(iconsSrc.matchAll(/'([a-z0-9-]+)':\s*'/g)).map(m => m[1]));
  assert.ok(registered.size >= 55, '图标注册表应包含核心图标集');
  const scanDir = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) { scanDir(full); continue; }
      if (!ent.name.endsWith('.js')) continue;
      const content = fs.readFileSync(full, 'utf8');
      for (const m of content.matchAll(/iconSvg\(\s*'([a-z0-9-]+)'/g)) {
        assert.ok(registered.has(m[1]), `${ent.name} 引用了未注册图标: ${m[1]}`);
      }
    }
  };
  scanDir(path.join(rootDir, 'src'));
});

test('186. A线护栏：院系名/泛化短语/高频简称防误识别为高校（防误触发跨校对比与误拒答）', () => {
  const r1 = detectSchools('清华大学计算机学院怎么转专业');
  assert.equal(r1.isMultiSchool, false, '院系名不得与校名拼成跨校对比');
  assert.equal(r1.singleSchool, '清华大学');
  assert.equal(detectSchools('计算机学院转专业要什么条件').singleSchool, '');
  assert.equal(detectSchools('我上大学第一年能考四六级吗').singleSchool, '');
  assert.equal(detectSchools('关于大学生医保怎么报销').singleSchool, '');
  assert.equal(detectSchools('晚上大功率电器会跳闸吗').singleSchool, '');
  assert.equal(detectSchools('宿舍中大功率吹风机允许吗').singleSchool, '');
  assert.equal(detectSchools('迎新大礼包什么时候发').singleSchool, '');
  assert.equal(detectSchools('重大工程类专业怎么选课').singleSchool, '');
  assert.equal(detectSchools('请问霍格沃茨魔法学院能养猫吗').singleSchool, '霍格沃茨魔法学院');
  assert.equal(detectSchools('我想查火星大学转专业条件').singleSchool, '火星大学');
  assert.equal(detectSchools('上大转专业条件').singleSchool, '上海大学');
  assert.equal(detectSchools('中大宿舍断电时间').singleSchool, '中山大学');
  assert.equal(detectSchools('大工四六级报名').singleSchool, '大连理工大学');
});

test('187. A线护栏：matchConflictRowsByQuery 空实词不返回全库、buildTimelineYearNodes 过滤非法日期、minYear 拦截无日期行', () => {
  const rows = [
    { school: '清华大学', question_no: 44, title: '四六级报名', answer: '教务系统报名', source_date: '2025-03-01' },
    { school: '北京大学', question_no: 44, title: '四六级报名', answer: '线上报名', source_date: '' }
  ];
  const emptyHit = matchConflictRowsByQuery(rows, '怎么办？');
  assert.equal(emptyHit.targetRows.length, 0, '纯停用词/标点查询不得因 [].every() 返回全库');
  const tl = buildTimelineYearNodes(rows);
  assert.deepEqual(tl.years, ['2025'], 'buildTimelineYearNodes 应过滤无合法年份的记录');
  const pts = rows.map(r => ({ school: r.school, city: '北京', bucket: 'A', row: r }));
  const filtered = filterConflictPoints(pts, { studioFilters: { minYear: 2024 } });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].school, '清华大学');
});

test('188. A线护栏：formatAnswerCitationMarkdown 复制带出处摘要前强制本地 PII 脱敏', () => {
  const md = formatAnswerCitationMarkdown({
    query: '我学号2023123456手机138-1234-5678能缓考吗',
    school: '清华大学',
    topicLabel: '缓考申请',
    leadText: '请联系辅导员 13987654321 办理',
    steps: [{ title: '提交材料', detail: '填写学号：2023123456 并附证明' }],
    evidenceList: []
  });
  assert.ok(!md.includes('138-1234-5678') && !md.includes('13987654321'), '导出摘要不得泄露手机号');
  assert.ok(!md.includes('2023123456'), '导出摘要不得泄露学号');
});

test('189. A线护栏：handbook-db 并发加载 Promise 安全清理 与 ai-answer 动态分包兜底/重试竞态守卫', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-db.js'), 'utf8');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  assert.ok(dbSrc.includes('if (loadPromise === myLoadPromise) loadPromise = null;'), 'loadAllHandbookAnswers 并发强刷不得误清后续 Promise');
  assert.ok(dbSrc.includes('if (quickStatsPromise === myPromise) quickStatsPromise = null;'), 'fetchQuickStats 并发调用不得误清后续 Promise');
  assert.ok(aiSrc.includes('if (errSeq !== activeRequestSeq || !container.isConnected) return;'), '网络异常卡片重试应防异步竞态');
  assert.ok(aiSrc.includes('办事包模块加载失败') && aiSrc.includes('群通知核验模块加载失败'), '动态加载交互弹窗失败应有友好提示');
});

test('190. A线护栏：intent.js 无 window 环境下安全危机兜底生效，且情绪词不误拦截校规提问', () => {
  assert.equal(classifyIntent('我最近不想活了').id, 'crisis', '无 window.WCCore 时内置危机词兜底必须生效');
  assert.equal(classifyIntent('最近好焦虑睡不着觉').id, 'emotion', '纯情绪倾诉应进入情绪关怀');
  assert.notEqual(classifyIntent('最近失眠怎么预约心理中心').id, 'emotion', '含预约/心理中心的政策问句不得被情绪卡片截胡');
  assert.notEqual(classifyIntent('焦虑可以申请缓考吗').id, 'emotion', '含缓考的校规问句不得被情绪卡片截胡');
});

test('191. A线护栏：annotation-ui 与 ai-answer 强制 http/https 协议白名单，拦截 javascript: XSS 外链', () => {
  assert.equal(isSafeHttpUrl(TEST_SOURCE_URL), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(describeSourceLink({ source_url: 'javascript:alert(1)', grade: 'A' }), null);
  assert.ok(describeSourceLink({ source_url: TEST_SOURCE_URL, grade: 'A' })?.href.startsWith('https://'));
});

test('192. A线护栏：reverse-ask.js 院系名/泛化词不绕过反向提问，buildClarifiedQuery 清洗空白参数', () => {
  const rev1 = matchReverseAsk('大一计算机学院怎么转专业', '');
  assert.ok(rev1 && rev1.ruleId === 'change-major' && !rev1.schoolLockedFromQuery, '大一计算机学院不得绕过反向提问选校');
  const rev2 = matchReverseAsk('大一上大学能转专业吗', '');
  assert.ok(rev2 && !rev2.schoolLockedFromQuery, '大一上大学不得绕过反向提问选校');
  const skipReal = matchReverseAsk('清华大学大一怎么转专业', '');
  assert.equal(skipReal, null, '已明确校名与年级时应跳过反向提问');
  const clarified = buildClarifiedQuery('转专业条件', { school: '  清华大学  ', grade: ' 大一 ', college: '  ' });
  assert.equal(clarified.displayQuery, '[清华大学 · 大一] 转专业条件');
  assert.equal(clarified.school, '清华大学');
});

test('193. A线护栏：topic-dictionary 心理咨询隐私按钮与失眠预约提问精准命中 counseling (147/161)', () => {
  const hit1 = detectTopics('心理咨询会被记入档案吗');
  assert.ok(hit1.topicNos.includes(147) && hit1.topicNos.includes(161), '内置心理隐私按钮必须命中 147/161');
  const hit2 = detectTopics('最近失眠怎么预约心理中心');
  assert.ok(hit2.topicNos.includes(147), '含失眠的心理中心预约提问不得被 excludes 误过滤');
});

test('194. B线护栏：毕业审计与奖助档案规范化不将空字符串/null 误转为 0，回退默认值', () => {
  const gp = normalizeStudentProfile({ gpa: '', peScore: null, cet4: '   ', rankPct: undefined });
  assert.equal(gp.gpa, DEFAULT_STUDENT_PROFILE.gpa, '空串 GPA 应回退默认值而非 0');
  assert.equal(gp.peScore, DEFAULT_STUDENT_PROFILE.peScore, 'null 体测分应回退默认值而非 0');
  assert.equal(gp.cet4, DEFAULT_STUDENT_PROFILE.cet4, '空白四级分应回退默认值而非 0');
  const ap = normalizeAidProfile({ gpa: '', tuitionAnnual: null, workStudyHoursMonth: ' ' });
  assert.equal(ap.gpa, DEFAULT_AID_PROFILE.gpa);
  assert.equal(ap.tuitionAnnual, DEFAULT_AID_PROFILE.tuitionAnnual);
  assert.equal(ap.workStudyHoursMonth, DEFAULT_AID_PROFILE.workStudyHoursMonth);
});

test('195. B线护栏：沙盘引擎补齐缺省字段防 undefined、修复 1000W 限电边界与单校缺库诚实拒判', () => {
  const row1000 = { title: '宿舍电器', answer: '寝室限电 1000W，超出将自动断电。', source_url: TEST_SOURCE_URL };
  const partialRes = evaluateScenario({ scenarioId: 'transfer', school: '测试大学', userInputs: {}, officialRow: row1000 });
  assert.ok(!partialRes.checks.some(c => c.reason.includes('undefined')), '空 userInputs 不得输出 undefined 文案');
  const dormRes = evaluateScenario({ scenarioId: 'dorm', school: '测试大学', userInputs: { appliance: '普通吹风机', wattage: '> 1000W', where: '寝室内插座' }, officialRow: row1000 });
  assert.equal(dormRes.verdict, 'blocked', '限电 1000W 时 >1000W 必须触发红线阻断');
  const dual = compareDualSchoolSimulation({ scenarioId: 'dorm', schoolA: '有库校', schoolB: '缺库校', userInputs: { appliance: '普通吹风机', wattage: '> 1000W', where: '寝室内插座' }, rowA: row1000, rowB: null });
  assert.equal(dual.advantageSchool, '', '单校缺库时不得将有红线的学校误判为相对更有利');
  assert.ok(dual.summary.includes('诚实拒判'), '单校缺库对比应明确提示诚实拒判');
});

test('196. B线护栏：毕业审计弹窗广播 profiles:change、三校并发竞态守卫与奖助弹窗单次重绘', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const gaSrc = fs.readFileSync(path.join(rootDir, 'src/components/graduation-audit-modal.js'), 'utf8');
  const saSrc = fs.readFileSync(path.join(rootDir, 'src/components/scholarship-aid-modal.js'), 'utf8');
  assert.ok((gaSrc.match(/bus\.emit\('profiles:change', \{ source: 'grad-audit' \}\)/g) || []).length >= 3, '毕业审计输入/切换画像/重置均应广播 profiles:change');
  assert.ok(gaSrc.includes('if (seq !== loadSeq || !dlg.isConnected) return;'), '三校同步压力测试应校验异步序号与弹窗挂载态');
  assert.ok(saSrc.includes("const evt = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';"), '奖助弹窗应避免 input+change 双重触发重绘');
  assert.ok(gaSrc.includes("b.setAttribute('aria-pressed'") && saSrc.includes("b.setAttribute('aria-pressed'"), '画像预设按钮应同步 aria-pressed 状态');
});

test('197. B线护栏：决策驾驶舱与毕业审计红线判定完全对齐（GPA<2.0 与 论文查重>20% 触发 alert）', () => {
  const lowGpa = buildDecisionCockpitSummary({ school: '测试大学', gradProfile: { gpa: 1.85, failedCredits: 0, peScore: 80, thesisDupPct: 10 } });
  assert.equal(lowGpa.grad.risk, 'alert', 'GPA 低于 2.0 必须在驾驶舱标记为 alert 红线');
  const highDup = buildDecisionCockpitSummary({ school: '测试大学', gradProfile: { gpa: 3.5, failedCredits: 0, peScore: 80, thesisDupPct: 26 } });
  assert.equal(highDup.grad.risk, 'alert', '论文查重超过 20% 必须在驾驶舱标记为 alert 红线');
  const safe = buildDecisionCockpitSummary({ school: '测试大学', gradProfile: { gpa: 3.4, failedCredits: 0, peScore: 80, thesisDupPct: 12 } });
  assert.equal(safe.grad.risk, 'safe');
});

test('198. B线护栏：buildPolicyCalendarIcs 拒绝空串/null/越界年份（防生成 0000 年无效日程）', () => {
  const cal = buildSchoolPolicyCalendar({ school: '测试大学', rows: [], currentMonth: 3 });
  const bad1 = buildPolicyCalendarIcs(cal, { year: '' });
  const bad2 = buildPolicyCalendarIcs(cal, { year: -10 });
  const curYr = String(new Date().getFullYear());
  assert.ok(bad1.content.includes(`DTSTART;TZID=Asia/Shanghai:${curYr}`), '空年份应安全回退至当前年份');
  assert.ok(!bad2.content.includes('DTSTART;TZID=Asia/Shanghai:-10'), '负数年份不得写入 ICS DTSTART');
});

test('199. B线护栏：决策驾驶舱/政策日历动态加载离线容错 与 申诉弹窗日期选择器 change 事件兼容', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dcSrc = fs.readFileSync(path.join(rootDir, 'src/components/decision-cockpit.js'), 'utf8');
  const pcSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-calendar-modal.js'), 'utf8');
  const caSrc = fs.readFileSync(path.join(rootDir, 'src/components/campus-appeal-modal.js'), 'utf8');
  assert.ok(dcSrc.includes('毕业预警模块加载失败') && dcSrc.includes('奖助测算模块加载失败') && dcSrc.includes('申诉工作台模块加载失败'), '驾驶舱动态打开工作台应有离线容错');
  assert.ok(pcSrc.includes('办事包模块加载失败') && pcSrc.includes('政策沙盘模块加载失败'), '政策日历跨弹窗跳转应有离线容错且加载成功后才关闭当前弹窗');
  assert.ok(caSrc.includes("el.type === 'date' ? 'change' : 'input'"), '申诉弹窗日期输入应监听 change 以兼容移动端原生日期选择器');
});

test('200. A线护栏：maskSensitiveInput 拦截分段银行卡/分段身份证/口语学号/考生号/微信号/QQ号', () => {
  const raw = '我的学号是 2024010203，考生号：26430701123456，卡号 6222 0212 3456 7890 123，身份证 430702 20040101 123X，微信号：wx_stu2026，QQ：123456789';
  const out = maskSensitiveStandalone(raw);
  assert.ok(!out.includes('2024010203') && out.includes('[学号已隐藏]'), '口语学号必须脱敏');
  assert.ok(!out.includes('26430701123456') && out.includes('[证件号已隐藏]'), '考生号必须脱敏');
  assert.ok(!out.includes('6222') && out.includes('[银行卡号已隐藏]'), '分段银行卡号必须脱敏');
  assert.ok(!out.includes('430702') && out.includes('[身份证号已隐藏]'), '分段身份证号必须脱敏');
  assert.ok(!out.includes('wx_stu2026') && out.includes('[微信号已隐藏]'), '显式微信号必须脱敏');
  assert.ok(!out.includes('123456789') && out.includes('[QQ号已隐藏]'), '显式 QQ 号必须脱敏');
});

test('201. A线护栏：歧义高校简称精确识别 AMBIGUOUS_ALIASES 且不误伤精确简称与成语', () => {
  assert.ok(Array.isArray(AMBIGUOUS_ALIASES['交大']) && AMBIGUOUS_ALIASES['交大'].includes('上海交通大学'));
  const amb1 = detectSchools('交大转专业条件');
  assert.equal(amb1.singleSchool, '');
  assert.equal(amb1.ambiguous.length, 1);
  assert.equal(amb1.ambiguous[0].alias, '交大');
  const exact1 = detectSchools('上交大转专业条件');
  assert.equal(exact1.singleSchool, '上海交通大学');
  assert.equal(exact1.ambiguous.length, 0, '已命中精确简称上交大时不得再触发交大歧义');
  const idiom = detectSchools('中国地大物博怎么选课');
  assert.equal(idiom.ambiguous.length, 0, '地大物博不得误判为地大歧义');
});

test('202. A线护栏：scoreSearchPool 自由检索滑窗切分不丢词（转专业绩点 / 毕业论文查重）', () => {
  const pool = [
    { school: '清华大学', question_no: 25, title: '转专业条件与绩点要求', answer: '需满足绩点排名前30%', effectiveGrade: 'A', trustScore: 95 },
    { school: '清华大学', question_no: 88, title: '宿舍违章电器管理', answer: '严禁使用大功率电器', effectiveGrade: 'A', trustScore: 95 }
  ];
  const hits = scoreSearchPool(pool, '转专业绩点', { school: '清华大学', topicNos: null });
  assert.equal(hits.length, 1, '无 topicNos 时滑窗二元切分应精准召回转专业绩点');
  assert.equal(hits[0].question_no, 25);
});

test('203. A线护栏：ai-stream 预中止拦截与流尾缓冲刷新、fetchTopicSliceFast 同校分组交叉验证 与 ai-answer 消歧卡', () => {
  assert.equal(typeof streamAiCompletion, 'function');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const streamSrc = fs.readFileSync(path.join(rootDir, 'src/lib/ai-stream.js'), 'utf8');
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-db.js'), 'utf8');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  assert.ok(streamSrc.includes('if (externalSignal?.aborted) return') && streamSrc.includes('const tail = buffer + decoder.decode();'), 'ai-stream 应前置拦截已中止信号并刷新流尾缓冲');
  assert.ok(dbSrc.includes('const enriched = hydrateRows(raw.filter(r => !r.superseded_by));'), 'fetchTopicSliceFast 应通过 hydrateRows 保留同校多源交叉验证');
  assert.ok(aiSrc.includes('data-route="ambiguous-school"') && aiSrc.includes('renderAmbiguousSchoolCard'), 'ai-answer 应提供防串校歧义简称消歧确认卡');
  assert.ok(aiSrc.includes('clearTimeout(slowTimer); activeRequestSeq += 1; abortActiveAi();'), '取消加载按钮应同步清理超时定时器与在途 AI 请求');
});

test('204. C线护栏：parseWeeksText 防畸形超大范围卡死、normalizeCourse 过滤非法非整数/越界周次', () => {
  const safeBig = parseWeeksText('1-9999999', 20);
  assert.equal(safeBig.length, 20, '畸形超大周次范围应前置钳位至 total，不得卡死');
  assert.equal(safeBig[0], 1);
  assert.equal(safeBig[19], 20);
  const norm = normalizeCourse({ name: '测试课', day: 2, weeks: [1, 1.5, Infinity, 999, -2, 3] });
  assert.deepEqual(norm.weeks, [1, 3], 'normalizeCourse 必须过滤非整数、负数、Infinity 与越界周次');
});

test('205. C线护栏：handbook/discover/timetable 全量动态分包离线容错与手册页 tab aria-selected/导出脱敏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  const discSrc = fs.readFileSync(path.join(rootDir, 'src/pages/discover.js'), 'utf8');
  const ttSrc = fs.readFileSync(path.join(rootDir, 'src/pages/timetable.js'), 'utf8');
  assert.ok(hbSrc.includes('资格沙盘模块加载失败') && hbSrc.includes('AI 工具模块加载失败') && hbSrc.includes('维权申诉模块加载失败'), '手册页动态加载入口应全部具备离线容错');
  assert.ok(hbSrc.includes("b.setAttribute('aria-selected'") && hbSrc.includes('maskSensitiveInput(searchQ') && hbSrc.includes('适用边界：'), '手册页应同步 tab 无障碍并在 Markdown 导出时脱敏关键词与附带适用边界');
  assert.ok(discSrc.includes('多校研报模块加载失败') && discSrc.includes('学年日历模块加载失败'), '发现页动态弹窗入口应全部具备离线容错');
  assert.ok(ttSrc.includes('学年政策日历模块加载失败'), '课表页政策日历入口应具备离线容错');
});

test('206. C线护栏：390px 窄屏防横向溢出专用媒体查询护栏（@media max-width: 420px）', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cssSrc = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(cssSrc.includes('@media (max-width: 420px)') && cssSrc.includes('.seg { max-width: 100%; overflow-x: auto;'), '390px 窄屏分段标签栏必须支持容器内横向滚动防止整页溢出');
  assert.ok(cssSrc.includes('.tt-status-card { flex-direction: column;') && cssSrc.includes('.ga-inputs-grid, .sa-inputs-grid { grid-template-columns: 1fr; }'), '390px 窄屏下课表状态条与表单网格应退化为单列防裁切');
});

test('207. B线护栏：沙盘引擎修复体测未参测/双红线、缓考竞赛无证明、宿舍>1000W无禁令词漏判及非法外链拦截', () => {
  const peRow = { title: '体测规定', answer: '体测低于50分按结业处理，免测须提供医院证明。', source_url: 'javascript:alert(1)' };
  const peMissed = evaluateScenario({ scenarioId: 'pe', school: '测试大学', userInputs: { score: '尚未参加', health: '无特殊疾病', timing: '测试结束后补办' }, officialRow: peRow });
  assert.equal(peMissed.verdict, 'blocked', '未参测+无免测证明+测试后补办不得误判为通过');
  assert.equal(peMissed.officialMeta.sourceUrl, '', '沙盘 officialMeta.sourceUrl 必须拦截 javascript: 非法协议');
  const peDouble = evaluateScenario({ scenarioId: 'pe', school: '测试大学', userInputs: { score: '< 50 分不达标', health: '仅口头请假', timing: '测试前已提交审批' }, officialRow: peRow });
  assert.equal(peDouble.checks.filter(c => c.status === 'blocker').length, 2, '<50分与仅口头请假应同时报告两项硬红线');
  const deferRow = { title: '缓考办法', answer: '因病或考试冲突可提前申请缓考。', source_url: TEST_SOURCE_URL };
  const deferNoProof = evaluateScenario({ scenarioId: 'defer', school: '测试大学', userInputs: { timing: '考前已提交', proof: '仅有药店小票/无证明', reason: '重大竞赛/考试冲突' }, officialRow: deferRow });
  assert.equal(deferNoProof.verdict, 'conditional', '竞赛/考试冲突缺少官方证明时不得直接放行');
  const mildDormRow = { title: '宿舍安全', answer: '请注意寝室用电安全，人走断电。', source_url: TEST_SOURCE_URL };
  const dormOver1k = evaluateScenario({ scenarioId: 'dorm', school: '测试大学', userInputs: { appliance: '普通吹风机', wattage: '> 1000W', where: '寝室内插座' }, officialRow: mildDormRow });
  assert.equal(dormOver1k.verdict, 'conditional', '条文未明示禁令词时 >1000W 仍应发出高负载风险提示而非低功率通过');
});

test('208. B线护栏：双校 PK 决策推演导出 formatDualSchoolSimulationMarkdown 完整性与空容错', () => {
  assert.equal(formatDualSchoolSimulationMarkdown(null), '');
  const pk = compareDualSchoolSimulation({
    scenarioId: 'cet',
    schoolA: '甲校',
    schoolB: '乙校',
    userInputs: { grade: '大一上学期', targetLevel: '英语四级 CET-4', cet4Score: '未考 / <425' },
    rowA: { title: '四六级', answer: '大一上学期禁止报考四级。', source_url: TEST_SOURCE_URL },
    rowB: { title: '四六级', answer: '大一可报考四级。', source_url: TEST_SOURCE_URL }
  });
  const md = formatDualSchoolSimulationMarkdown(pk);
  assert.ok(md.includes('甲校 vs 乙校') && md.includes('综合裁决：') && md.includes('### 甲校：') && md.includes('### 乙校：') && md.includes(TEST_SOURCE_URL));
});

test('209. B线护栏：照妖镜支持 kW/千瓦 单位换算数值打假与非法外链协议拦截', () => {
  const diff = findFirstNumericDiff('寝室可以直接用 1.5千瓦 吹风机', '本校寝室限电 500W，超出跳闸');
  assert.ok(diff && diff.claimed.includes('1.5千瓦') && diff.official.includes('500W'), 'kW/千瓦 应换算为瓦特并与 W 精准比对数值冲突');
  const report = auditClaimsAgainstCorpus('听说宿舍可以用 2kW 大功率电器和小太阳。', {
    targetSchool: '测试大学',
    targetRows: [{ school: '测试大学', title: '宿舍电器', answer: '宿舍严禁使用 800W 以上大功率电器。', source_url: 'javascript:evil()' }]
  });
  assert.equal(report.items[0].status, 'conflict');
  assert.equal(report.items[0].officialUrl, '', '照妖镜输出链接必须过滤非 http/https 协议');
});

test('210. B线护栏：沙盘/照妖镜/通知核验/办事包/筛查器动态加载离线容错、PK互换复制与关闭清理', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const simSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-simulator.js'), 'utf8');
  const fcSrc = fs.readFileSync(path.join(rootDir, 'src/components/factcheck-arena.js'), 'utf8');
  const naSrc = fs.readFileSync(path.join(rootDir, 'src/components/notice-auditor.js'), 'utf8');
  const akSrc = fs.readFileSync(path.join(rootDir, 'src/components/action-kit.js'), 'utf8');
  const scrSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-screener.js'), 'utf8');
  assert.ok(simSrc.includes('simPkSwapBtn') && simSrc.includes('simPkCopyBtn') && simSrc.includes('formatDualSchoolSimulationMarkdown'), '沙盘双校 PK 应支持一键互换与复制结论');
  assert.ok(simSrc.includes("dlg.addEventListener('close', () => { loadSeq += 1; }") && simSrc.includes('办事包模块加载失败'), '沙盘应具备关闭竞态清理与动态加载容错');
  assert.ok(fcSrc.includes("dlg.addEventListener('close', () => { auditSeq += 1; }") && fcSrc.includes('资格沙盘模块加载失败'), '照妖镜应具备关闭竞态清理与动态加载容错');
  assert.ok(naSrc.includes("dlg.addEventListener('close', () => { auditSeq += 1; }") && naSrc.includes('学年政策日历模块加载失败'), '通知核验台应具备关闭竞态清理与动态加载容错');
  assert.ok(akSrc.includes('资格沙盘模块加载失败') && akSrc.includes('通知核验模块加载失败'), '办事包跨弹窗跳转应具备离线容错');
  assert.ok(scrSrc.includes('多校深度研报模块加载失败'), '选校筛查器打开研报弹窗应具备离线容错');
});

test('211. B线护栏：多校研报防串校、安全外链、同分不误标、批注脱敏与弹窗并发锁', () => {
  const report = buildMultiSchoolResearchReport({
    schools: ['清华大学', '北京大学'],
    rowsBySchool: {
      清华大学: [
        { school: '北京大学', title: '转专业办法', answer: '允许大一申请转专业', grade: 'A', source_url: TEST_SOURCE_URL },
        { school: '清华大学', title: '四六级规则', answer: '大一即可报名四六级，允许自主选择。', grade: 'B', source_url: 'javascript:alert(1)' }
      ],
      北京大学: [
        { school: '北京大学', title: '四六级规则', answer: '大一即可报名四六级，允许自主选择。', grade: 'B', source_url: 'javascript:alert(2)' }
      ]
    },
    bookmarks: [
      { id: 'bm1', school: '清华大学', title: '四六级规则', note: '辅导员电话 13812345678，学号：2024010203', source_url: 'javascript:alert(3)' }
    ]
  });
  const transferDim = report.dimensionMatrix.find(d => d.id === 'transfer');
  assert.equal(transferDim.cells[0].covered, false, '多校研报不得混入外校条文');
  const cetDim = report.dimensionMatrix.find(d => d.id === 'cet');
  assert.equal(cetDim.cells[0].sourceUrl, '', '研报单元格必须过滤非法协议链接');
  assert.equal(cetDim.scoreSpread, 0);
  assert.equal(cetDim.strictestSchool, '', '同分维度不得误标 strictestSchool');
  const md = formatResearchReportMarkdown(report);
  const html = formatResearchReportPrintHtml(report);
  assert.ok(!md.includes('13812345678') && !md.includes('2024010203'), '研报 Markdown 关联批注必须脱敏');
  assert.ok(!html.includes('13812345678') && !html.includes('2024010203'), '研报打印 HTML 关联批注必须脱敏');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const rrSrc = fs.readFileSync(path.join(rootDir, 'src/components/research-report-modal.js'), 'utf8');
  assert.ok(rrSrc.includes('if (seq !== loadSeq || !dlg.isConnected) return;') && rrSrc.includes('if (seq === loadSeq && runBtn) runBtn.disabled = false;'), '研报弹窗应具备并发生成竞态锁');
  assert.ok((rrSrc.match(/currentReport = null;\s*syncActionBtns\(false\);/g) || []).length >= 3, '增删高校与重生成时应即时清空旧报告并禁用导出按钮');
});

test('212. B线护栏：校规护照防串校/D级过滤、省略号截断、PK 透明分相近裁决与组件离线兜底', () => {
  const longText = '严禁在学生宿舍内使用任何超过规定功率的违章电器与热得快电煮锅电吹风电磁炉等大功率加热设备，一经宿管与保卫处联合巡查发现将立即予以没收登记并给予全校通报批评及相应纪律处分决定。';
  const passA = auditCampusPassport({
    school: '清华大学',
    rowsByDim: {
      transfer: { school: '北京大学', title: '转专业', answer: '允许转专业', grade: 'A', source_url: TEST_SOURCE_URL },
      cet: { school: '清华大学', title: '四六级', answer: '失效旧规', grade: 'D', source_url: TEST_SOURCE_URL },
      dorm: { school: '清华大学', title: '宿舍电器', answer: longText, grade: 'A', source_url: TEST_SOURCE_URL }
    }
  });
  assert.equal(passA.items.find(i => i.id === 'transfer').covered, false, '校规护照不得混入外校条文');
  assert.equal(passA.items.find(i => i.id === 'cet').covered, false, '校规护照不得纳入 D 级失效条文');
  const dormItem = passA.items.find(i => i.id === 'dorm');
  assert.equal(dormItem.covered, true);
  assert.ok(dormItem.alertText.endsWith('…'), '超长红线摘要应附带截断省略号');
  const mockA = {
    school: '甲大学',
    profile: passA.profile,
    coveredCount: 2,
    transparencyScore: 76,
    items: [
      { id: 'transfer', label: '转专业门槛', covered: true, score: 55, severity: 'warn', severityLabel: '有前提条件', alertText: '需绩点前20%' },
      { id: 'dorm', label: '宿舍电器红线', covered: true, score: 52, severity: 'danger', severityLabel: '红线密集', alertText: '严禁吹风机' }
    ]
  };
  const mockB = {
    school: '乙大学',
    profile: passA.profile,
    coveredCount: 2,
    transparencyScore: 75,
    items: [
      { id: 'transfer', label: '转专业门槛', covered: true, score: 82, severity: 'safe', severityLabel: '透明友善', alertText: '不设门槛允许转出' },
      { id: 'dorm', label: '宿舍电器红线', covered: true, score: 78, severity: 'safe', severityLabel: '透明友善', alertText: '允许合规吹风机' }
    ]
  };
  const pk = compareCampusPassports(mockA, mockB);
  assert.equal(pk.winsB, 2);
  assert.equal(pk.verdict.winner, 'b', '透明分相近(|gap|<=3)且 B 校胜出维度更多时应裁决 B 校占优');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const ppSrc = fs.readFileSync(path.join(rootDir, 'src/components/campus-passport.js'), 'utf8');
  assert.ok(ppSrc.includes('办事包模块加载失败') && ppSrc.includes('沙盘推演模块加载失败') && ppSrc.includes('校规护照核验失败'), '护照组件动态导入与核验应具备离线兜底');
  assert.ok(ppSrc.includes('已是右侧对比高校') && ppSrc.includes('已是左侧对比高校') && ppSrc.includes('体检数据加载中，请稍候再复制'), 'PK 模式应拦截同校对比并提示加载中不可复制');
});

test('213. C线护栏：PDF 新生入学包元数据防串校过滤与真实官网外链覆盖率计算', () => {
  const rows = [
    { school: '清华大学', question_no: 1, title: '转专业', answer: '条款1', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-01-10' },
    { school: '清华大学', question_no: 2, title: '缓考', answer: '条款2', effectiveGrade: 'B', source_url: '', source_date: '2026-01-08' },
    { school: '北京大学', question_no: 3, title: '外校条款', answer: '不应混入', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, source_date: '2026-01-12' }
  ];
  const meta = buildFreshmanPackMetadata(rows, '清华大学', []);
  assert.equal(meta.effectiveCount, 2, 'PDF 元数据应过滤非目标校条文');
  assert.equal(meta.guideCount, 2);
  assert.equal(meta.linkRatio, 50, '缺省 schoolsMeta 时应按已选条目实时计算真实外链覆盖率');
});

test('214. C线护栏：me.js 档案导出脱敏、快照外链 XSS 防护与动态弹窗离线兜底', () => {
  const md = formatArchiveMarkdown([
    {
      q: '我学号：2024010203 手机 13812345678 怎么申请缓考',
      school: '清华大学',
      updatedAt: Date.now(),
      answer: { lead: '请联系 13900139000 教务老师办理' },
      evidence: [
        { school: '清华大学', title: '恶意链接', source_url: 'javascript:alert(1)' },
        { school: '清华大学', title: '正常官网', source_url: TEST_SOURCE_URL }
      ]
    }
  ], '清华大学');
  assert.ok(!md.includes('13812345678') && !md.includes('13900139000') && !md.includes('2024010203'), '档案导出必须强制脱敏');
  assert.ok(!md.includes('javascript:alert(1)') && md.includes(TEST_SOURCE_URL), '档案导出必须过滤非法协议链接并保留合法官网链接');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  assert.ok(meSrc.includes('const loadModalSafe = async (loader, label) =>') && (meSrc.match(/loadModalSafe\(/g) || []).length >= 6, 'me.js 动态弹窗入口应统一通过 loadModalSafe 兜底');
  assert.ok(meSrc.includes('ev.source_url && /^https?:\\/\\//i.test(String(ev.source_url).trim())'), '历史快照弹窗外链应校验 http/https 协议防 XSS');
});

test('215. C线护栏：community-views.js 问学长分类 Tab 无障碍同步与照妖镜离线兜底', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cmSrc = fs.readFileSync(path.join(rootDir, 'src/pages/community-views.js'), 'utf8');
  assert.ok(cmSrc.includes('role="tab" aria-selected=') && cmSrc.includes("b.setAttribute('aria-selected', on ? 'true' : 'false');"), '问学长分类 Tab 应具备 role=tab 与 aria-selected 双向同步');
  assert.ok(cmSrc.includes('谣言照妖镜模块加载失败'), '社区贴文照妖镜动态加载失败应有友好离线兜底');
});

test('216. A线护栏：idb-cache.js 句柄安全关闭与事务异常/阻塞防挂起', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const idbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/idb-cache.js'), 'utf8');
  assert.ok(idbSrc.includes('function safeCloseDB(db)') && (idbSrc.match(/safeCloseDB\(db\)/g) || []).length >= 6, 'idb-cache 应在读写清全路径安全关闭数据库连接');
  assert.ok(idbSrc.includes('req.onblocked =') && (idbSrc.match(/tx\.onabort =/g) || []).length >= 3 && (idbSrc.match(/tx\.onerror =/g) || []).length >= 3, 'idb-cache 应补全 onblocked/onabort/onerror 防 Promise 永久挂起');
});

test('217. A线护栏：answer-helpers 容错钳位 与 handbook-analytics 跨源防串校/D级过滤', () => {
  const emptyDraft = buildGroundedDraft([]);
  assert.equal(emptyDraft.steps.length, 0);
  assert.ok(emptyDraft.lead.includes('暂未检索到'), '空数组不得崩溃且应返回诚实兜底提示');
  const citeMd = formatAnswerCitationMarkdown({
    query: '缓考',
    school: '清华大学',
    evidenceList: [
      { school: '清华大学', title: '危险协议', source_url: 'javascript:alert(1)' },
      { school: '清华大学', title: '官网条文', source_url: TEST_SOURCE_URL }
    ]
  });
  assert.ok(!citeMd.includes('javascript:alert(1)') && citeMd.includes(TEST_SOURCE_URL), '出处摘要必须过滤非法协议链接');
  const manySteps = Array.from({ length: 10 }, (_, i) => ({ title: `步${i + 1}`, detail: `内容${i + 1}`, grade: 'A' }));
  const parsed = parseAiEnhancementPayload({ choices: [{ message: { content: JSON.stringify({ lead: '摘要', steps: manySteps }) } }] });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.steps.length, 6, 'AI 补答步骤数上限应钳位至 6');
  const crossSchoolVerify = verifyCrossSources(
    { school: '清华大学', grade: 'B', source_url: TEST_SOURCE_URL, source_type: '教务处' },
    [
      { school: '北京大学', grade: 'A', source_url: `${TEST_SOURCE_URL}?p=1`, source_type: '外校1' },
      { school: '复旦大学', grade: 'A', source_url: `${TEST_SOURCE_URL}?p=2`, source_type: '外校2' },
      { school: '浙江大学', grade: 'A', source_url: `${TEST_SOURCE_URL}?p=3`, source_type: '外校3' }
    ]
  );
  assert.equal(crossSchoolVerify.upgraded, false, '外校 peer 不得触发本校条文误升 A 级');
  const dGradeVerify = verifyCrossSources(
    { school: '清华大学', grade: 'D', source_url: TEST_SOURCE_URL, source_type: '来源1' },
    [
      { school: '清华大学', grade: 'B', source_url: `${TEST_SOURCE_URL}?a=1`, source_type: '来源2' },
      { school: '清华大学', grade: 'B', source_url: `${TEST_SOURCE_URL}?a=2`, source_type: '来源3' }
    ]
  );
  assert.equal(dGradeVerify.upgraded, false, 'D 级条文禁止跨源升 A 级');
  assert.equal(dGradeVerify.effectiveGrade, 'D');
  const conflictRes = matchConflictRowsByQuery([
    { school: '清华大学', question_no: 44, title: '四六级报名', answer: '教务系统报名', effectiveGrade: 'A' },
    { school: '北京大学', question_no: 44, title: '四六级报名', answer: '失效条文', effectiveGrade: 'D' }
  ], '四六级');
  assert.equal(conflictRes.targetRows.length, 1, '冲突地图检索必须排除 D 级失效条文');
  assert.equal(conflictRes.targetRows[0].school, '清华大学');
});

test('218. C线护栏：workspace-backup 档案脱敏、协议白名单、原型键防护与覆盖恢复清理旧数据', () => {
  const parsed = parseWorkspaceBackupBundle({
    schema: BACKUP_SCHEMA_VERSION,
    data: {
      bookmarks: [{ id: 'b1', school: '清华大学', note: '手机 13812345678', source_url: 'javascript:alert(1)' }],
      archive: [{
        id: 'a1',
        q: '学号：2024010203 手机 13900139000 缓考',
        answer: { lead: '联系 13700137000', steps: [{ title: '步骤1', detail: '填写学号：2024010203' }] },
        evidence: [
          { title: '坏链接', source_url: 'javascript:alert(2)' },
          { title: '好链接', source_url: TEST_SOURCE_URL }
        ]
      }],
      policyCalendar: JSON.parse('{"__proto__":["p1"],"constructor":["p2"],"清华大学":["e1"]}')
    }
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.bundle.data.bookmarks[0].source_url, '', '备份解析应过滤书签非法协议链接');
  const arch = parsed.bundle.data.archive[0];
  assert.ok(!arch.q.includes('2024010203') && !arch.q.includes('13900139000') && !arch.answer.lead.includes('13700137000'), '备份档案问题与正文必须本地脱敏');
  assert.equal(arch.evidence[0].source_url, '');
  assert.equal(arch.evidence[1].source_url, TEST_SOURCE_URL);
  assert.deepEqual(Object.keys(parsed.bundle.data.policyCalendar), ['清华大学'], '校名映射必须拦截原型污染危险键');
  const prevLS = globalThis.localStorage;
  const prevWin = globalThis.window;
  const store = new Map([[GRAD_AUDIT_BACKUP_KEY, JSON.stringify({ gpa: 3.8 })]]);
  let clearedArchive = false;
  try {
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    };
    globalThis.window = { WCLiving: { clearProblemArchive: () => { clearedArchive = true; } } };
    const res = restoreWorkspaceBackupBundle({ schema: BACKUP_SCHEMA_VERSION, data: { archive: [], profiles: {} } }, { merge: false });
    assert.equal(res.ok, true);
    assert.equal(clearedArchive, true, '覆盖恢复空档案时应清空本机旧历史回答');
    assert.equal(store.has(GRAD_AUDIT_BACKUP_KEY), false, '覆盖恢复空画像时应清除本机旧引擎画像');
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLS;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  }
});

test('219. C线护栏：tokens.css 暖纸朱砂基线、明暗双主题显式 color-scheme 与零废弃色号', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const tokSrc = fs.readFileSync(path.join(rootDir, 'src/styles/tokens.css'), 'utf8');
  assert.ok(tokSrc.includes('--bg-canvas: #F7F6F2;') && tokSrc.includes('--accent: #C23B22;'), '必须保留暖纸与朱砂红视觉基线');
  assert.ok(tokSrc.includes('html[data-theme="light"] { color-scheme: light; }') && tokSrc.includes('html[data-theme="dark"] { color-scheme: dark;'), '明暗双主题均应显式声明 color-scheme');
  assert.ok(!/#(?:1A47E5|15803D|B45309|F1F4FC|B8C6F8)/i.test(tokSrc), 'tokens.css 不得残留废弃色号');
});

test('220. C线护栏：bookmarks.js 导出 Markdown 强制脱敏批注并过滤非法协议外链', () => {
  const md = formatBookmarksMarkdown([
    {
      school: '清华大学',
      title: '缓考规定',
      source_url: 'javascript:alert(1)',
      note: '辅导员电话 13812345678，学号：2024010203',
      answer: '考前提交申请'
    },
    {
      school: '清华大学',
      title: '转专业规定',
      source_url: TEST_SOURCE_URL,
      note: '已核对官网',
      answer: '春季学期受理'
    }
  ]);
  assert.ok(!md.includes('13812345678') && !md.includes('2024010203'), '书签笔记本导出必须强制脱敏批注隐私');
  assert.ok(!md.includes('javascript:alert(1)') && md.includes(TEST_SOURCE_URL), '书签笔记本导出必须过滤非法协议链接');
});

test('221. B线护栏：双校六维雷达过滤 D 级/失效条文、拦截非法协议外链、防同校对比并联通深度研报', () => {
  const dScore = scorePolicyDimension({ title: '转专业', answer: '允许转专业', grade: 'D', source_url: TEST_SOURCE_URL });
  assert.equal(dScore.score, 0, 'D 级失效条文在雷达中必须按未收录处理');
  const supScore = scorePolicyDimension({ title: '转专业', answer: '允许转专业', grade: 'A', superseded_by: 'new-1', source_url: TEST_SOURCE_URL });
  assert.equal(supScore.score, 0, '已被替代的旧条文在雷达中必须按未收录处理');
  const md = formatRadarMarkdownReport(
    '甲校',
    '乙校',
    [{ title: '转专业', answer: '允许自由转专业', grade: 'A', source_url: 'javascript:alert(1)' }],
    [{ title: '转专业', answer: '严禁转专业', grade: 'A', source_url: TEST_SOURCE_URL }]
  );
  assert.ok(!md.includes('javascript:alert(1)') && md.includes(TEST_SOURCE_URL), '雷达简报导出必须过滤非法协议链接');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const radarSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-radar.js'), 'utf8');
  assert.ok(radarSrc.includes('radarOpenReportBtn') && radarSrc.includes('openResearchReportDialog'), '雷达应支持一键升级多校深度研报');
  assert.ok(radarSrc.includes('已是右侧对比高校') && radarSrc.includes('已是左侧对比高校'), '雷达选校应拦截同校对比');
  assert.ok(radarSrc.includes('办事包模块加载失败') && radarSrc.includes('资格沙盘模块加载失败'), '雷达动态跳转弹窗应具备离线容错');
});

test('222. B线护栏：v18 三大工作台关闭竞态清理、三校压测一键复制与申诉草稿清空重置', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const gaSrc = fs.readFileSync(path.join(rootDir, 'src/components/graduation-audit-modal.js'), 'utf8');
  const saSrc = fs.readFileSync(path.join(rootDir, 'src/components/scholarship-aid-modal.js'), 'utf8');
  const caSrc = fs.readFileSync(path.join(rootDir, 'src/components/campus-appeal-modal.js'), 'utf8');
  assert.ok(gaSrc.includes('gaCopyCrossBtn') && gaSrc.includes("dlg.addEventListener('close', () => { loadSeq += 1; }") && gaSrc.includes('const seq = ++loadSeq;'), '毕业审计应支持三校压测复制、递增竞态锁与关闭清理');
  assert.ok(saSrc.includes("dlg.addEventListener('close', () => { loadSeq += 1; }"), '奖助测算弹窗关闭时应递增竞态序号');
  assert.ok(caSrc.includes('caResetDraftBtn') && caSrc.includes("dlg.addEventListener('close', () => { loadSeq += 1; }"), '申诉工作台应支持一键清空重置草稿并广播同步及关闭清理');
});

test('223. C线护栏：writeLS 布尔返回、community-store 计数收敛/脱敏与 supabase-extra SSR 守卫', () => {
  const prevLS = globalThis.localStorage;
  const prevWin = globalThis.window;
  const store = new Map();
  try {
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    };
    delete globalThis.window;
    assert.equal(writeLS('wc-test-ok', { a: 1 }), true, 'writeLS 写入成功应返回 true');
    assert.equal(writeLSString('wc-test-str', 'ok'), true, 'writeLSString 写入成功应返回 true');
    globalThis.localStorage.setItem = () => { throw new Error('quota'); };
    assert.equal(writeLS('wc-test-fail', { a: 1 }), false, 'writeLS 写入异常应返回 false');
    assert.ok(getVoterKey().startsWith('dev:'), '无 window 环境下 getVoterKey 不得抛错');
    assert.equal(getCurrentActor().mode, 'guest', '无 window 环境下 getCurrentActor 应降级游客态');
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLS;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  }
  const norm = normalizePost({ id: 'p-neg', verified: -3, likes: 'NaN', replyCount: -7 });
  assert.equal(norm.verified, 0);
  assert.equal(norm.likes, 0);
  assert.equal(norm.replyCount, 0);
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const csSrc = fs.readFileSync(path.join(rootDir, 'src/lib/community-store.js'), 'utf8');
  const seSrc = fs.readFileSync(path.join(rootDir, 'src/lib/supabase-extra.js'), 'utf8');
  assert.ok(csSrc.includes('maskSafe(String(payload?.sourceNote') && csSrc.includes('maskSafe(String(detail'), '发帖来源备注与举报详情均必须脱敏');
  assert.ok(seSrc.includes('maskSensitiveInput(String(reason') && seSrc.includes('maskSensitiveInput(String(suggestedAnswer'), '纠错提交前必须脱敏原因与建议内容');
});

test('224. C线护栏：roadmap-engine 跨校/D级隔离、route-state 正整数题号与 speech-ocr 画布释放/超时', () => {
  const rm = buildFourYearRoadmap({
    school: '湖南文理学院',
    stageId: 'year1',
    rowsByMilestone: {
      'y1-dorm': { school: '其他大学', answer: '严禁使用吹风机', grade: 'A', source_url: TEST_SOURCE_URL },
      'y1-cet': { school: '湖南文理学院', answer: '大一可报四级', grade: 'D', source_url: TEST_SOURCE_URL },
      'y1-lib': { school: '湖南文理学院', answer: '图书馆需提前预约', grade: 'A', source_url: 'javascript:alert(1)' }
    }
  });
  assert.equal(rm.covered, 1, '路线图必须剔除跨校与 D 级条文');
  assert.equal(rm.items[0].covered, false);
  assert.equal(rm.items[1].covered, false);
  assert.equal(rm.items[2].domain, '', '路线图不得解析非法协议域名');
  assert.equal(parseRouteFromLocation({ pathname: '/', hash: '#discover?questionNo=1.5' }).questionNo, undefined, 'route-state 必须拦截小数题号');
  assert.equal(parseRouteFromLocation({ pathname: '/', hash: '#discover?questionNo=-2' }).questionNo, undefined, 'route-state 必须拦截负数题号');
  assert.equal(parseRouteFromLocation({ pathname: '/', hash: '#discover?questionNo=44' }).questionNo, 44);
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const ocrSrc = fs.readFileSync(path.join(rootDir, 'src/lib/speech-ocr.js'), 'utf8');
  assert.ok(ocrSrc.includes('canvas.width = 0') && ocrSrc.includes('canvas.height = 0') && ocrSrc.includes('AbortController'), 'OCR 压缩应释放离屏画布并具备请求超时保护');
});

test('225. C线护栏：申诉卷宗与毕业审计过滤跨校/D级条文并拦截非法协议外链', () => {
  const dossier = buildAppealDossier({
    school: '湖南文理学院',
    draft: { scenarioId: 'grade_review', college: '计算机学院' },
    schoolRows: [
      { school: '外校大学', title: '成绩复核办法', answer: '考后 7 天内复核成绩', grade: 'A', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '成绩复核旧规定', answer: '已废止成绩复核', grade: 'D', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '本科成绩复核流程', answer: '成绩公布后 7 日内向学院教务办申请复核', grade: 'A', source_url: 'javascript:alert(1)' }
    ]
  });
  assert.equal(dossier.matchedRows.length, 1, '申诉卷宗必须剔除跨校与 D 级条文');
  assert.equal(dossier.matchedRows[0].source_url, '', '申诉卷宗必须过滤非法协议外链');
  assert.ok(!formatAppealDossierMarkdown(dossier).includes('javascript:alert(1)'));

  const audit = runGraduationAudit({
    school: '湖南文理学院',
    schoolRows: [
      { school: '外校大学', title: '学士学位授予细则', answer: '平均学分绩点 2.0 以上', grade: 'A', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '学士学位授予旧细则', answer: '平均学分绩点 2.0 以上', grade: 'D', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '毕业论文查重规定', answer: '文字复制比不超过 20%', grade: 'A', source_url: 'javascript:alert(2)' }
    ]
  });
  const degItem = audit.items.find(i => i.id === 'degree');
  const thesisItem = audit.items.find(i => i.id === 'thesis');
  assert.equal(degItem.status, 'unverified', '毕业审计不得混入跨校或 D 级条文');
  assert.equal(thesisItem.sourceUrl, '', '毕业审计必须过滤非法协议链接');
});

test('226. C线护栏：奖助测算跨校/D级过滤、协议白名单与 ICS DTEND/CRLF 规范', () => {
  const report = runScholarshipAidAudit({
    school: '湖南文理学院',
    schoolRows: [
      { school: '外校大学', title: '国家奖学金评审办法', answer: '前 10% 奖励 10000 元', grade: 'A', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '国家奖学金旧办法', answer: '奖励 8000 元', grade: 'D', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '国家助学金实施细则', answer: '家庭经济困难学生资助', grade: 'A', source_url: 'javascript:alert(3)' }
    ]
  });
  const nat = report.items.find(i => i.id === 'national_scholarship');
  const grant = report.items.find(i => i.id === 'national_grant');
  assert.equal(nat.hasOfficialRow, false, '奖助测算必须剔除跨校与 D 级条文');
  assert.equal(grant.officialUrl, '', '奖助测算必须过滤非法协议链接');
  const ics = buildScholarshipAidIcs(report);
  assert.ok(ics.includes('DTEND;VALUE=DATE:') && ics.endsWith('\r\n'), '奖助 ICS 应包含全天 DTEND 并以 CRLF 结尾');
});

test('227. C线护栏：条件选校与政策日历跨校隔离及非 http(s) 外链清理', () => {
  const evalRes = evaluateSchoolAgainstCriteria(
    { school: '湖南文理学院', city: '常德', total: 2, linkRatio: 50, score: 70 },
    [
      { school: '外校大学', title: '转专业办法', answer: '零门槛自由转专业', grade: 'A', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '大一四六级报名', answer: '大一可报考四级', grade: 'A', source_url: 'javascript:alert(4)' }
    ],
    ['transfer_flex', 'cet_freshman']
  );
  assert.equal(evalRes.details[0].status, 'missing', '条件选校不得匹配外校条文');
  assert.equal(evalRes.details[1].sourceUrl, '', '条件选校必须剥离非法协议外链');

  const cal = buildSchoolPolicyCalendar({
    school: '湖南文理学院',
    currentMonth: 9,
    rows: [
      { school: '外校大学', title: '转专业通知', answer: '春季学期申请转专业', grade: 'A', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '宿舍违章电器管理', answer: '严禁使用违章电器', grade: 'A', source_url: 'javascript:alert(5)' }
    ]
  });
  const transferEv = cal.items.find(i => i.id === 'cal-transfer');
  const dormEv = cal.items.find(i => i.id === 'cal-dorm-check');
  assert.equal(transferEv.covered, false, '政策日历不得匹配跨校条文');
  assert.equal(dormEv.sourceUrl, '', '政策日历非 http(s) 链接必须置空');
});

test('228. C线护栏：命令面板/抽屉/地图/对比/共建/分享卡竞态锁、ARIA 与离线容错', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cmdSrc = fs.readFileSync(path.join(rootDir, 'src/components/command-palette.js'), 'utf8');
  const inspSrc = fs.readFileSync(path.join(rootDir, 'src/components/inspector-drawer.js'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(rootDir, 'src/components/conflict-map.js'), 'utf8');
  const diffSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-diff.js'), 'utf8');
  const crowdSrc = fs.readFileSync(path.join(rootDir, 'src/components/verify-crowd.js'), 'utf8');
  const shareSrc = fs.readFileSync(path.join(rootDir, 'src/lib/share-card.js'), 'utf8');
  assert.ok(cmdSrc.includes('功能模块加载失败') && cmdSrc.includes('clearTimeout(timer)'), '命令面板应具备动态模块离线容错与关闭清理');
  assert.ok(inspSrc.includes('inspectorOpenSeq') && inspSrc.includes('role="tab"') && inspSrc.includes('aria-selected=') && inspSrc.includes('办事包模块加载失败'), '原文抽屉应具备竞态锁、ARIA 标签与离线容错');
  assert.ok(mapSrc.includes('资格沙盘模块加载失败'), '冲突地图动态跳转沙盘应具备离线容错');
  assert.ok(diffSrc.includes('let renderSeq = 0;') && diffSrc.includes('disposed = true; renderSeq += 1;'), '多校逐条对比应具备异步竞态锁与卸载清理');
  assert.ok(crowdSrc.includes('let drawSeq = 0;') && crowdSrc.includes('container.isConnected'), '共建面板应具备异步竞态守卫');
  assert.ok(shareSrc.includes('canvas.width = 0; canvas.height = 0;'), '分享批注图关闭后应释放 2x 画布位图内存');
});

test('229. C线护栏：AI 专项工具与透明页导出二次脱敏及评测页数组守卫', () => {
  const md = formatToolReportMarkdown({
    toolName: '费曼镜子',
    mode: 'local',
    input: '我的手机 13812345678 学号：2024010203',
    output: '联系邮箱 admin@example.com',
    createdAt: Date.now()
  });
  assert.ok(!md.includes('13812345678') && !md.includes('2024010203') && !md.includes('admin@example.com'), 'AI 工具 Markdown 导出必须对输入与输出二次脱敏');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const tpSrc = fs.readFileSync(path.join(rootDir, 'src/transparency-page.js'), 'utf8');
  const evalSrc = fs.readFileSync(path.join(rootDir, 'src/eval-page.js'), 'utf8');
  assert.ok(tpSrc.includes('maskSensitiveInput(String(c?.reason') && tpSrc.includes('Array.isArray(rawCorrs)'), '透明页导出审计日志必须脱敏并兼容损坏存储');
  assert.ok(evalSrc.includes('Array.isArray(current.results)'), '评测页必须守卫 current.results 数组类型');
});

test('230. C线护栏：办事包与通知核验链接白名单、ICS 尾 CRLF 及跨校/D级条款拦截', () => {
  const kit = buildActionChecklist({
    school: '湖南文理学院',
    topicLabel: '转专业',
    query: '转专业',
    row: { school: '湖南文理学院', title: '转专业办法', answer: '3月12日前提交申请表', source_url: 'javascript:alert(1)' }
  });
  const ics = buildActionKitIcs(kit, { sourceUrl: 'javascript:alert(1)', referenceDate: new Date(2026, 2, 1) });
  assert.ok(ics.endsWith('\r\n'), '办事包 ICS 必须以 CRLF 结尾');
  assert.ok(!ics.includes('javascript:'), '办事包 ICS 必须剥离非 http(s) 协议链接');
  const txt = formatActionKitChecklistText(kit, new Set(), 'data:text/html,evil');
  assert.ok(!txt.includes('data:text/html'), '办事清单文本必须剥离非 http(s) 协议链接');

  const parsed = parseCampusNotice('3月12日前提交转专业申请表', { fallbackSchool: '湖南文理学院' });
  const crossAudit = compareNoticeWithOfficialClause(parsed, { school: '外校大学', title: '转专业', answer: '提交申请表', grade: 'A', source_url: TEST_SOURCE_URL });
  assert.equal(crossAudit.status, 'no_official_clause', '通知核验不得使用外校条款');
  const gradeDAudit = compareNoticeWithOfficialClause(parsed, { school: '湖南文理学院', title: '转专业', answer: '提交申请表', grade: 'D', source_url: TEST_SOURCE_URL });
  assert.equal(gradeDAudit.status, 'no_official_clause', '通知核验不得使用 D 级条款');
  const md = formatNoticeAuditMarkdown(parsed, crossAudit, { source_url: 'javascript:alert(2)' });
  assert.ok(!md.includes('javascript:'), '通知核验 Markdown 必须剥离非法协议链接');
});

test('231. C线护栏：打假台与决策沙盘跨校/D级过滤及全国基准净化', () => {
  const fc = auditClaimsAgainstCorpus('听说湖南文理学院大一不能转专业且必须绩点 3.8 以上。', {
    targetSchool: '湖南文理学院',
    targetRows: [
      { school: '外校大学', title: '转专业办法', answer: '一年级大一可申请转专业，无绩点限制', grade: 'A', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '转专业旧贴', answer: '大一可申请转专业', grade: 'D', source_url: TEST_SOURCE_URL }
    ],
    allSchoolRows: [
      { school: '外校大学', title: '转专业旧贴', answer: '大一不能转专业且绩点 3.8 以上', grade: 'D', source_url: TEST_SOURCE_URL }
    ]
  });
  assert.equal(fc.counts.conflict, 0, '打假台不得将跨校或 D 级条文当成本校依据判冲突');
  assert.equal(fc.counts.crossSchool, 0, '打假台串校检出不得引用 D 级条文');

  const simCross = evaluateScenario({
    scenarioId: 'transfer',
    school: '湖南文理学院',
    officialRow: { school: '外校大学', title: '转专业办法', answer: '大一可转专业', grade: 'A', source_url: TEST_SOURCE_URL },
    peerRows: [
      { school: '外校A', title: '转专业', answer: '无挂科前10%', grade: 'D' },
      { school: '外校B', title: '转专业', answer: '无挂科前10%', grade: 'A' }
    ]
  });
  assert.equal(simCross.verdict, 'unknown', '决策沙盘遇跨校条款必须诚实拒判');
  assert.equal(simCross.benchmark.totalPeers, 1, '全国基准统计必须过滤 D 级条文');

  const simD = evaluateScenario({
    scenarioId: 'transfer',
    school: '湖南文理学院',
    officialRow: { school: '湖南文理学院', title: '转专业', answer: '大一可转专业', grade: 'D', source_url: TEST_SOURCE_URL }
  });
  assert.equal(simD.verdict, 'unknown', '决策沙盘遇 D 级条款必须诚实拒判');
});

test('232. C线护栏：检索协议白名单、课表 ICS 唯一 UID、榜单 CSV 防注入与时间轴安全外链', () => {
  const filtered = applyNaturalFilters([
    { source_url: 'http-evil://x.com' },
    { source_url: 'javascript:alert(1)' },
    { source_url: TEST_SOURCE_URL }
  ], { hasLinkOnly: true });
  assert.equal(filtered.length, 1, 'applyNaturalFilters 有原文链接必须严格校验 http(s)://');

  const pts = filterConflictPoints([
    { bucket: 'A', city: '常德', row: { source_url: 'javascript:alert(1)' } },
    { bucket: 'A', city: '常德', row: { source_url: TEST_SOURCE_URL } }
  ], { studioFilters: { hasLinkOnly: true } });
  assert.equal(pts.length, 1, 'filterConflictPoints 有原文链接必须严格校验 http(s)://');

  const ics = buildTimetableIcs([
    { id: '语文', name: '高等数学', day: 1, slot: '08:00-09:40', room: 'A101', weeks: [1] },
    { id: '英语', name: '大学英语', day: 1, slot: '10:00-11:40', room: 'A102', weeks: [1] }
  ], { semesterStart: '2026-03-02', school: '湖南文理学院' });
  const uids = ics.content.match(/^UID:.*$/gm) || [];
  assert.equal(new Set(uids).size, 2, '课表 ICS 即使课程 ID 全为中文也必须生成唯一 UID');

  const csv = buildSchoolScoreCsv([{ school: '=CMD()', city: '+malicious', score: 90, direct: 10, total: 20, aCount: 5, bCount: 5, linkRatio: 80 }]);
  assert.ok(csv.includes("'=CMD()") && csv.includes("'+malicious"), '高校榜单 CSV 必须防御公式注入');

  const tlMd = formatTimelineMarkdown({
    title: '四六级报名',
    school: '湖南文理学院',
    nodes: [{ version: '2026', school: '湖南文理学院', date: '2026-03-01', fullAnswer: '正常报名', sourceUrl: 'javascript:alert(3)' }]
  });
  assert.ok(!tlMd.includes('javascript:'), '时间轴 Markdown 导出必须剥离非法协议链接');
});

test('233. C线护栏：主路由/首页/手册/子页/课表离线动态导入容错、超时与导出安全', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main.js'), 'utf8');
  const subSrc = fs.readFileSync(path.join(rootDir, 'src/subpage-shell.js'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(rootDir, 'src/pages/home.js'), 'utf8');
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  const ttSrc = fs.readFileSync(path.join(rootDir, 'src/pages/timetable.js'), 'utf8');
  assert.ok(mainSrc.includes('页面模块加载失败') && mainSrc.includes('快捷指令面板加载失败'), 'main.js 必须具备视图块与命令面板离线兜底');
  assert.ok(subSrc.includes('AbortController') && subSrc.includes('clearTimeout(timer)'), 'subpage-shell.js 统计请求必须具备超时控制');
  assert.ok(homeSrc.includes('clearTimeout(suggestTimer)') && homeSrc.includes('语音输入模块加载失败') && homeSrc.includes('拍照识图模块加载失败'), 'home.js 必须清理定时器并为懒加载模块兜底');
  assert.ok(hbSrc.includes('const safeUrl = /^https?:\\/\\//i.test(String(r.source_url'), 'handbook.js 导出必须校验 http(s) 协议');
  assert.ok(ttSrc.includes('Array.isArray(saved)') && ttSrc.includes('activeAc?.abort()') && ttSrc.includes('Canvas 上下文初始化失败'), 'timetable.js 必须校验损坏存储、关闭弹窗中断请求并守卫 Canvas 上下文');
});

test('234. C线护栏：证据卡/榜单/路线图/时间轴/办事包竞态锁、链接白名单与 AI 流式释放', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const evSrc = fs.readFileSync(path.join(rootDir, 'src/components/evidence-card.js'), 'utf8');
  const scSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-score.js'), 'utf8');
  const sgSrc = fs.readFileSync(path.join(rootDir, 'src/components/scenario-guide.js'), 'utf8');
  const tlSrc = fs.readFileSync(path.join(rootDir, 'src/components/timeline.js'), 'utf8');
  const akSrc = fs.readFileSync(path.join(rootDir, 'src/components/action-kit.js'), 'utf8');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/lib/ai-stream.js'), 'utf8');
  assert.ok(evSrc.includes('溯源动画模块加载失败') && evSrc.includes('众包纠错模块加载失败') && evSrc.includes('if (btn.disabled) return;'), 'evidence-card.js 必须具备离线容错与投票防抖');
  assert.ok(scSrc.includes('let loadSeq = 0;') && scSrc.includes('深度研报模块加载失败'), 'school-score.js 必须具备加载竞态锁与离线容错');
  assert.ok(sgSrc.includes('let runnerSeq = 0;') && sgSrc.includes('办事包模块加载失败') && sgSrc.includes('学年政策日历模块加载失败'), 'scenario-guide.js 必须具备步骤竞态锁与离线容错');
  assert.ok(tlSrc.includes('const shownSourceUrl = /^https?:\\/\\//i.test(String(rawSourceUrl') && tlSrc.includes("b.setAttribute('aria-selected'"), 'timeline.js 必须校验原文外链协议并同步 ARIA 状态');
  assert.ok(akSrc.includes('const safeSourceUrl = /^https?:\\/\\//i.test(String(row?.source_url'), 'action-kit.js 必须校验原文外链协议');
  assert.ok(aiSrc.includes('res.json().catch(() => null)') && aiSrc.includes('reader.releaseLock()'), 'ai-stream.js 必须防御非 JSON 响应并释放流 reader');
});

test('235. C线护栏：通知核验台外链协议白名单与导航栏离线提示', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const naSrc = fs.readFileSync(path.join(rootDir, 'src/components/notice-auditor.js'), 'utf8');
  const navSrc = fs.readFileSync(path.join(rootDir, 'src/components/nav.js'), 'utf8');
  assert.ok(naSrc.includes('const safeSourceUrl = /^https?:\\/\\//i.test(String(matchedRow?.source_url'), 'notice-auditor.js 必须校验官网外链 http(s) 协议');
  assert.ok(navSrc.includes('快捷指令面板加载失败'), 'nav.js 快捷指令入口应具备离线加载失败提示');
});

test('236. A线护栏：拒答求助草稿/脱敏正则/协议校验/D级过滤与事件总线守卫', () => {
  const masked = maskSensitiveStandalone('微信 wx_stu2026 QQ 123456789 银行卡号：4567 8901 2345 6789');
  assert.ok(!masked.includes('wx_stu2026') && !masked.includes('123456789') && !masked.includes('4567 8901 2345 6789'), '空格分隔微信号/QQ与显式银行卡号必须脱敏');
  const refusalDraft = buildRefusalHelpDraft({
    school: '湖南文理学院',
    query: '我的手机 13812345678 学号2024010203 宿舍能养宠物吗',
    isArchive: true
  });
  assert.ok(!refusalDraft.includes('13812345678') && !refusalDraft.includes('2024010203'), '诚实拒答求助草稿不得透传原始 PII');
  const grounded = buildGroundedDraft([
    { school: '湖南文理学院', title: '旧版', answer: '历史废止条文。', effectiveGrade: 'A', superseded_by: 'v2' },
    { school: '湖南文理学院', title: '未核实', answer: 'D级传闻。', effectiveGrade: 'D' },
    { school: '湖南文理学院', title: '现行有效', answer: '教务处规定需提前两周在教务系统提交书面申请并附证明。', effectiveGrade: 'A', source_type: '教务处官网' }
  ]);
  assert.ok(grounded.lead.includes('现行有效'), 'buildGroundedDraft 应优先跳过 superseded_by 与 D 级条目');
  const svc = pickSchoolServiceRows([
    { id: 's1', question_no: 52, title: '图书馆座位', answer: '这是一条长度超过二十字的已废止图书馆旧规则条文。', effectiveGrade: 'A', superseded_by: 's2' },
    { id: 's2', question_no: 53, title: '图书馆闭馆', answer: '这是一条长度超过二十字的未核实小写d级条目内容。', grade: 'd' },
    { id: 's3', question_no: 54, title: '图书馆借书', answer: '本校图书馆支持校园卡刷卡借阅，本科生最多可借十五册。', effectiveGrade: 'A' }
  ]);
  assert.equal(svc.length, 1);
  assert.equal(svc[0].row.id, 's3', 'pickSchoolServiceRows 必须过滤 superseded_by 与大小写 D 级条目');
  const noopOff = eventBus.on('test:noop', null);
  assert.equal(typeof noopOff, 'function');
  assert.doesNotThrow(() => { eventBus.emit('test:noop', {}); noopOff(); }, 'bus.on 传入非函数时不得污染监听器集合');
});

test('237. A线跃升：跨校对照 Markdown 导出、高频追问扩容与核心问答链路静态护栏', () => {
  const leaveFups = buildRelatedFollowUpQuestions({ school: '清华大学', topicLabel: '休学申请', query: '清华大学休学最长几年 13812345678' });
  assert.ok(leaveFups.length >= 3 && leaveFups.some(f => f.label.includes('复学')), '应覆盖休学/复学高频追问主题');
  const gradFups = buildRelatedFollowUpQuestions({ school: '浙江大学', topicLabel: '毕业论文查重', query: '毕业论文查重率要求' });
  assert.ok(gradFups.some(f => f.label.includes('学位证')), '应覆盖毕业/学位/论文高频追问主题');
  const cmpMd = formatMultiSchoolCompareMarkdown({
    query: '清华大学和北京大学四六级报名 13812345678',
    topicLabel: '四六级报名',
    items: [
      { school: '清华大学', row: { effectiveGrade: 'A', source_date: '2025-09-01', source_url: TEST_SOURCE_URL, answer: '大一上学期满足英语分级条件即可报名。' } },
      { school: '北京大学', row: { effectiveGrade: 'B', source_date: '2025-09-02', source_url: 'javascript:alert(1)', answer: '按教务部当季通知统一网报。' } },
      { school: '虚构大学', row: null }
    ]
  });
  assert.ok(cmpMd.includes('清华大学（A 级出处）') && cmpMd.includes(TEST_SOURCE_URL), '跨校对照 Markdown 应包含合法官网链接');
  assert.ok(!cmpMd.includes('javascript:alert(1)') && !cmpMd.includes('13812345678'), '跨校对照 Markdown 必须拦截危险协议并脱敏 PII');
  assert.ok(cmpMd.includes('虚构大学（暂未收录）'), '未收录高校必须显式标注不混入外校条款');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-db.js'), 'utf8');
  assert.ok(aiSrc.includes('cmpCopyMdBtn') && aiSrc.includes('maskSensitiveInput(displayQ)'), 'ai-answer.js 应提供跨校复制按钮并对论坛转帖脱敏');
  assert.ok(dbSrc.includes('unsupportedKey') && dbSrc.includes("String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D'"), 'handbook-db.js 应序列化 unsupportedTopic 缓存键并过滤数字议题 D 级行');
});

test('238. C线护栏：新生入学包废止/小写D级过滤、备份原型键清理与脱敏概览导出', () => {
  const picked = selectFreshmanPackRows([
    { question_no: 1, title: '旧版', grade: 'A', superseded_by: 'v2' },
    { question_no: 2, title: '未核实小写d', grade: 'd' },
    { question_no: 3, title: '有效条款', grade: 'C' }
  ]);
  assert.equal(picked.length, 1);
  assert.equal(picked[0].question_no, 3, 'selectFreshmanPackRows 必须剔除 superseded_by 与大小写 D 级条文');

  const rawBundle = {
    schema: BACKUP_SCHEMA_VERSION,
    exportedAt: '2026-12-23T02:00:00.000Z',
    data: {
      bookmarks: [{ id: 'bm-1', school: '湖南文理学院', title: '转专业办法', note: '联系手机 13812345678', source_url: 'javascript:alert(1)' }],
      timetable: { persist: true, courses: [{ id: 'c1', name: '高等数学', room: 'A101 13812345678', constructor: 'evil' }] },
      profiles: { gradAudit: { gpa: 3.6, prototype: 'evil' } },
      prefs: { school: '湖南文理学院', themePref: 'light' }
    }
  };
  const parsed = parseWorkspaceBackupBundle(rawBundle);
  assert.equal(parsed.ok, true);
  assert.ok(!parsed.bundle.data.timetable.courses[0].room.includes('13812345678'), '课表备份解析必须脱敏 PII');
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.bundle.data.timetable.courses[0], 'constructor'), false, '课表备份必须剥离危险原型键');
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.bundle.data.profiles.gradAudit, 'prototype'), false, '档案备份必须剥离危险原型键');

  const summaryMd = formatWorkspaceBackupSummaryMarkdown(parsed.bundle);
  assert.ok(summaryMd.includes('湖南文理学院') && summaryMd.includes(BACKUP_SCHEMA_VERSION), '工作台概览应包含学校与备份版本号');
  assert.ok(!summaryMd.includes('13812345678') && !summaryMd.includes('javascript:'), '工作台概览必须脱敏 PII 并拦截非法协议链接');
});

test('239. C线护栏：社区离线容错/removeLS、个人中心超时与概览复制及 PDF 画布守卫', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const commSrc = fs.readFileSync(path.join(rootDir, 'src/pages/community-views.js'), 'utf8');
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  const pdfSrc = fs.readFileSync(path.join(rootDir, 'src/lib/pdf-export.js'), 'utf8');
  assert.ok(!commSrc.includes('localStorage.removeItem(') && commSrc.includes('removeLS(FORUM_DRAFT_KEY)'), 'community-views.js 应统一使用 removeLS');
  assert.ok(commSrc.includes('群通知核验模块加载失败') && commSrc.includes('maskSensitiveInput(dlg.querySelector(\'#scNote\')'), 'community-views.js 群聊整理跳转应具备离线容错且服务时间录入需脱敏');
  assert.ok(!meSrc.includes('localStorage.setItem(') && meSrc.includes('writeLSString(\'wc-v8-guest-nick\''), 'me.js 应统一使用 writeLSString');
  assert.ok(meSrc.includes('meCopyWorkspaceSummaryBtn') && meSrc.includes('邮箱验证请求超时'), 'me.js 应具备工作台概览复制按钮与邮箱请求超时保护');
  assert.ok(pdfSrc.includes('浏览器 Canvas 上下文初始化失败'), 'pdf-export.js 必须守卫离屏 Canvas 上下文初始化失败');
});

test('240. C线课表引擎：单节次/12节解析、非周一开学日归一化与 Markdown 课表冲突脱敏导出', () => {
  assert.deepEqual(parseTimeRangeMinutes('第1节'), { startMin: 8 * 60, endMin: 8 * 60 + 45 }, '应支持“第1节”单节次解析');
  assert.deepEqual(parseTimeRangeMinutes('第12节'), { startMin: 21 * 60 + 45, endMin: 22 * 60 + 30 }, '应支持“第12节”晚课节次解析');
  assert.deepEqual(parseTimeRangeMinutes('第11-12节'), { startMin: 20 * 60 + 50, endMin: 22 * 60 + 30 }, '应支持含第12节的区间解析');

  // 2026-09-02 为周三，周一课程应自动归一化至该周周一 2026-08-31，不发生星期偏移
  const icsRes = buildTimetableIcs([
    { id: 'c1', name: '高等数学', day: 1, slot: '08:00-09:40', room: '一教101', weeks: [1, 2] },
    { id: 'c2', name: '大学英语', day: 3, slot: '10:00-11:40', room: '二教202', weeks: [1] }
  ], { semesterStart: '2026-09-02', school: '湖南文理学院' });
  assert.equal(icsRes.eventCount, 3, '两门课共应生成 3 个日历事件');
  assert.ok(icsRes.content.includes('DTSTART;TZID=Asia/Shanghai:20260831T080000'), '非周一开学日应归一化至当周周一 20260831');
  assert.ok(icsRes.content.includes('DTSTART;TZID=Asia/Shanghai:20260902T100000'), '周三课程应准确落在 20260902');

  const md = formatTimetableMarkdown([
    { id: 'c1', name: '高等数学 13812345678', day: 1, slot: '08:00-09:40', room: '一教101', weeks: [1, 2] },
    { id: 'c2', name: '线性代数', day: 1, slot: '08:30-10:00', room: '联系13900001111', weeks: [1, 2] },
    { id: 'c3', name: '数据结构', day: 3, slot: '14:00-15:40', room: '机房302', weeks: [1, 2, 3] }
  ], { activeWeek: 1, school: '湖南文理学院' });
  assert.ok(md.includes('# 湖南文理学院 · 智能课表（第 1 周）'), 'Markdown 导出应包含学校与周次标题');
  assert.ok(md.includes('## 周一') && md.includes('## 周三'), 'Markdown 导出应按星期分组');
  assert.ok(md.includes('## 时间冲突预警'), '存在时段重叠时 Markdown 导出应附带时间冲突预警');
  assert.ok(!md.includes('13812345678') && !md.includes('13900001111'), 'Markdown 课表导出必须自动脱敏手机号等 PII');
});

test('241. C线护栏：课表 removeLS/PII脱敏/导入上限/Markdown导出按钮与手册防抖卸挂载守卫', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const ttSrc = fs.readFileSync(path.join(rootDir, 'src/pages/timetable.js'), 'utf8');
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  assert.ok(!ttSrc.includes('localStorage.removeItem(') && ttSrc.includes('removeLS(TT_DATA_KEY)'), 'timetable.js 应统一使用 removeLS');
  assert.ok(ttSrc.includes('ttCopyMdBtn') && ttSrc.includes('formatTimetableMarkdown('), 'timetable.js 应提供复制课表 .md 按钮');
  assert.ok(ttSrc.includes('list.slice(0, 300)') && ttSrc.includes('maskSensitiveInput('), 'timetable.js 应限制 JSON 导入条数并对课程/教室执行 PII 脱敏');
  assert.ok(hbSrc.includes('if (inputEl.isConnected) onInput(inputEl.value);'), 'handbook.js 防抖回调必须检查 inputEl.isConnected 防止切页幽灵查询');
});

test('242. A线核心问答：防串校后置防火墙、校园高频词防误触与无分隔微信/QQ脱敏', () => {
  // 1. 校园高频词不得误触发高校简称或歧义消歧
  const cleanPhrases = [
    '老师大家说转专业难不难',
    '导师大组会请假怎么批',
    '异地大病医保怎么报销',
    '当地大医院诊断证明行不行',
    '勤工大队报名条件',
    '办法大全在哪里看',
    '年中大考缓考流程'
  ];
  for (const phrase of cleanPhrases) {
    const det = detectSchools(phrase);
    assert.equal(det.schools.length, 0, `常见词「${phrase}」不得误判为具体高校`);
    assert.equal(det.ambiguous.length, 0, `常见词「${phrase}」不得误触发歧义校消歧`);
  }
  // 明确校 + 歧义简称同时存在时应保留 ambiguous 供消歧
  const mixed = detectSchools('交大和清华转专业哪个难');
  assert.equal(mixed.singleSchool, '清华大学');
  assert.equal(mixed.ambiguous.length, 1);
  assert.equal(mixed.ambiguous[0].alias, '交大');

  // 2. 无分隔微信/QQ 与分段身份证号脱敏，且不误伤微信小程序与 QQ群
  const masked = maskSensitiveInput('联系微信abc_123456或QQ123456789，证件430702 2004 08 15 123X；看微信小程序和QQ群');
  assert.ok(!masked.includes('abc_123456') && !masked.includes('123456789') && !masked.includes('430702'), '无分隔微信/QQ 与分段身份证号必须脱敏');
  assert.ok(masked.includes('微信小程序') && masked.includes('QQ群'), '不得误伤微信小程序与QQ群');

  // 3. AI 补答后置防串校与脱敏防火墙
  const evRows = [{ school: '湖南文理学院', title: '转专业条件', answer: '湖南文理学院要求大一结束无挂科即可申请转专业。' }];
  const leaked = validateAiEnhancementAgainstEvidence(
    { ok: true, lead: '参考北京大学与湖南文理学院的转专业口径。', steps: [{ title: '核对条件', detail: '按北京大学规定需绩点前10%。', grade: 'A' }] },
    evRows,
    { activeSchool: '湖南文理学院' }
  );
  assert.equal(leaked.ok, false, 'AI 补答混入证据外高校时必须拦截');
  assert.equal(leaked.reason, 'cross-school');
  assert.ok(leaked.leakedSchools.includes('北京大学'), '拦截结果应准确指明串校外校名');

  const safeAi = validateAiEnhancementAgainstEvidence(
    { ok: true, lead: '湖南文理学院大一结束无挂科可申请，联系13812345678。', steps: [{ title: '提交材料', detail: '联系微信abc_123456核对教务处通知。', grade: 'A' }] },
    evRows,
    { activeSchool: '湖南文理学院' }
  );
  assert.equal(safeAi.ok, true, '合规本校 AI 补答应放行');
  assert.ok(!safeAi.lead.includes('13812345678') && !safeAi.steps[0].detail.includes('abc_123456'), '放行前必须脱敏 AI 文本中意外回显的 PII');
});

test('243. A线护栏：ai-answer 防串校门禁/混合消歧接线与 handbook-db 空切片不污染/目录竞态守卫', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-db.js'), 'utf8');
  assert.ok(aiSrc.includes('validateAiEnhancementAgainstEvidence(rawAiRes, matched'), 'ai-answer.js 必须在渲染 AI 补答前经过防串校门禁校验');
  assert.ok(aiSrc.includes('if (!opts.schoolOverride && !opts.skipAmbiguous && schoolHit.ambiguous?.length)'), 'ai-answer.js 在明确校叠加歧义简称时也必须先触发消歧');
  assert.ok(dbSrc.includes('if (enriched.length) {') && dbSrc.includes('topicSliceCache.size >= 48'), 'handbook-db.js 禁止缓存空议题切片并应限制缓存容量');
  assert.ok(dbSrc.includes('if (schoolDirectoryPromise === myPromise) schoolDirectoryPromise = null;'), 'handbook-db.js getSchoolPickerList 必须用 myPromise 比对防并发竞态清空');
});

test('244. A线检索与分析：空标题零误加分、同源URL标点去重、冲突地图剔除废弃条文与多校共识分歧提炼', () => {
  // 1. scoreSearchPool 不得给空标题或过短标题误加 +100 精确标题分
  const ranked = scoreSearchPool([
    { id: 'empty-title', school: '清华大学', title: '', answer: '转专业相关通知', effectiveGrade: 'A', trustScore: 95 },
    { id: 'real-title', school: '清华大学', title: '转专业条件与申请流程', answer: '清华大学转专业须符合教务处规定。', effectiveGrade: 'A', trustScore: 85 }
  ], '转专业条件', { school: '清华大学' });
  assert.equal(ranked[0]?.id, 'real-title', '真实匹配标题必须排在空标题之前');
  assert.ok(!ranked.some(r => r.id === 'empty-title'), '自由检索模式下无标题行不得借空串 exactNormQ.includes("") 混入结果');

  // 2. verifyCrossSources 对带尾随句点/斜杠的同一 URL 准确去重，防止虚升 A 级
  const baseUrl = TEST_SOURCE_URL.replace(/\/+$/, '');
  const cross = verifyCrossSources({
    school: '测试大学',
    grade: 'B',
    source_url: baseUrl,
    answer: `原文见 ${baseUrl}. 以及 ${baseUrl}/ 。`
  });
  assert.equal(cross.uniqueSources, 1, '带尾随标点的同一 URL 不得被拆算为多个独立来源');
  assert.equal(cross.upgraded, false, '同源 URL 重复出现不得虚升 A 级');

  // 3. matchConflictRowsByQuery 剔除 superseded_by 历史废弃条文
  const conflictRes = matchConflictRowsByQuery([
    { school: '甲大学', question_no: 44, title: '四六级报名', answer: '旧版四六级政策', effectiveGrade: 'A', superseded_by: 'new-1' },
    { school: '乙大学', question_no: 44, title: '四六级报名', answer: '新版四六级政策', effectiveGrade: 'A', superseded_by: null }
  ], '四六级报名', [{ title: '占位' }, ...Array(42).fill({ title: '' }), { title: '四六级报名' }]);
  assert.equal(conflictRes.targetRows.length, 1, '冲突地图检索必须剔除 superseded_by 已废弃历史行');
  assert.equal(conflictRes.targetRows[0].school, '乙大学');

  // 4. summarizeMultiSchoolConsensus 多校共识与分歧提炼（诚实留白 + 核心门槛 + 共性部门）
  const consensus = summarizeMultiSchoolConsensus([
    { school: '清华大学', row: { effectiveGrade: 'A', answer: '由教务处统筹，转专业要求绩点≥3.5且无挂科。', source_url: TEST_SOURCE_URL } },
    { school: '浙江大学', row: { effectiveGrade: 'A', answer: '由教务处审核，大一转出零门槛，按目标学院面试考核。', source_url: TEST_SOURCE_URL } },
    { school: '克莱登大学', row: null }
  ]);
  assert.equal(consensus.matchedCount, 2);
  assert.deepEqual(consensus.missingSchools, ['克莱登大学']);
  assert.ok(consensus.sharedSignals.includes('教务处'), '应提炼出多校共性受理部门「教务处」');
  assert.ok(consensus.summaryText.includes('清华大学') && consensus.summaryText.includes('浙江大学') && consensus.summaryText.includes('未收录留白：克莱登大学'), '跨校核验速览应同时呈现命中口径与未收录留白');

  const cmpMd = formatMultiSchoolCompareMarkdown({
    query: '清华和浙大转专业',
    topicLabel: '转专业条件',
    items: [
      { school: '清华大学', row: { effectiveGrade: 'A', answer: '由教务处统筹，转专业要求绩点≥3.5。', source_url: TEST_SOURCE_URL } },
      { school: '克莱登大学', row: null }
    ]
  });
  assert.ok(cmpMd.includes('跨校核验速览：'), '跨校对比 Markdown 摘要应内置跨校核验速览');
});

test('245. A线护栏：ai-answer 筛选置空一键恢复、跨校速览条与 slowTimer 统一销毁', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  assert.ok(aiSrc.includes('askResetFiltersBtn') && aiSrc.includes('hasActiveFilters'), 'ai-answer.js 筛选置空时必须提供清除筛选重查入口');
  assert.ok(aiSrc.includes('askCompareConsensusBar') && aiSrc.includes('summarizeMultiSchoolConsensus(items)'), 'ai-answer.js 跨校并排对照应挂载跨校核验速览条');
  assert.ok(aiSrc.includes('clearSlowTimer();') && aiSrc.includes('const destroy = () => { try { offFilters(); } catch {} clearSlowTimer();'), 'ai-answer.js 销毁时必须清理 activeSlowTimer');
});

test('246. B线决策引擎：三大引擎剔除废弃条文、申诉非法日期拦截、打印页脱敏与驾驶舱优先队列/简报', () => {
  // 1. 毕业资格引擎剔除 superseded_by 旧条文，防止旧四级挂钩/旧查重劫持
  const gradRes = runGraduationAudit({
    school: '测试大学',
    profile: { grade: '大四', gpa: 3.4, rankPct: 20, failedCredits: 0, cet4: 400, cet6: 0, peScore: 78, thesisDupPct: 14, hasDisciplineRecord: false },
    schoolRows: [
      { school: '测试大学', title: '大学英语四级与学位授予旧规定', answer: '须通过英语四级 425 分方可授予学位。', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-cet-2025' },
      { school: '测试大学', title: '英语四级与学位脱钩新办法', answer: '四级不再与学士学位挂钩，取消四级限制。', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }
    ]
  });
  const cetDim = gradRes.items.find(i => i.id === 'cet');
  assert.equal(cetDim.status, 'pass', '毕业预警必须剔除 superseded_by 旧条文，按现行脱钩新规判定');

  // 2. 奖助学金引擎剔除 superseded_by 旧条文 + 打印 HTML 隐私脱敏
  const aidRes = runScholarshipAidAudit({
    school: '测试大学',
    profile: { grade: '大三', gpa: 3.9, rankPct: 4, failedCount: 0, familyTier: 'none', tuitionAnnual: 5200, hasNationalAward: false, workStudyHoursMonth: 0, hasDisciplineRecord: false },
    schoolRows: [
      { school: '测试大学', title: '国家奖学金旧标准', answer: '国家奖学金 8000 元，联系 13812345678。', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-aid-2024' },
      { school: '测试大学', title: '国家奖学金2025新标准', answer: '国家奖学金 10000 元，咨询 13987654321。', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }
    ]
  });
  const natSch = aidRes.items.find(i => i.id === 'national_scholarship');
  assert.equal(natSch.amount, 10000, '奖助引擎必须剔除 superseded_by 旧标准 8000 元，命中现行 10000 元');
  const aidPrintHtml = formatScholarshipAidPrintHtml({ ...aidRes, school: '测试大学 13812345678' });
  assert.ok(!aidPrintHtml.includes('13812345678'), '奖助打印页 HTML 必须执行本地隐私脱敏，不得泄露手机号');

  // 3. 校园申诉引擎：非法日历日期拦截 + 剔除 superseded_by 旧规定
  const badDraft = normalizeAppealDraft({ scenarioId: 'grade_review', eventDate: '2026-02-31', college: '计科院' });
  assert.equal(badDraft.eventDate, '', 'normalizeAppealDraft 必须拦截 2026-02-31 等非法日历日期');
  const goodDraft = normalizeAppealDraft({ scenarioId: 'grade_review', eventDate: '2026-02-28', college: '计科院' });
  assert.equal(goodDraft.eventDate, '2026-02-28', '合法日期应原样保留');
  const appealDossier = buildAppealDossier({
    school: '测试大学',
    draft: goodDraft,
    schoolRows: [
      { school: '测试大学', title: '成绩复核旧办法', answer: '旧版成绩复查规定', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-grade-2025' },
      { school: '测试大学', title: '成绩复核现行细则', answer: '新版成绩复查细则', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }
    ]
  });
  assert.equal(appealDossier.matchedRows.length, 1, '申诉卷宗不得挂载已废弃 superseded_by 条文');
  assert.equal(appealDossier.matchedRows[0].title, '成绩复核现行细则');

  // 4. 决策驾驶舱：补齐体测/四级预警、跨引擎优先行动队列与脱敏决策简报导出
  const peWarnSummary = buildDecisionCockpitSummary({
    school: '测试大学',
    gradProfile: { gpa: 3.4, failedCredits: 0, peScore: 55, cet4: 500, thesisDupPct: 12 }
  });
  assert.equal(peWarnSummary.grad.risk, 'warn', '体测 55 分（50–59 临界区间）必须触发驾驶舱 warn 预警');
  const cetWarnSummary = buildDecisionCockpitSummary({
    school: '测试大学',
    gradProfile: { gpa: 3.4, failedCredits: 0, peScore: 80, cet4: 410, thesisDupPct: 12 }
  });
  assert.equal(cetWarnSummary.grad.risk, 'warn', '四级 410 分（< 425）必须触发驾驶舱 warn 预警');
  assert.ok(Array.isArray(cetWarnSummary.priorityActions) && cetWarnSummary.priorityActions.length >= 1, '驾驶舱摘要必须输出跨引擎优先行动队列');
  const urgentActs = buildCockpitPriorityActions({
    grad: { grade: '大四', gpa: 1.9, failedCredits: 12, risk: 'alert', headline: '红线' },
    aid: { maxGrantTotal: 14500, conflictCount: 1 },
    appeal: { scenarioLabel: '成绩复核', readinessScore: 50, urgency: 'urgent', daysLeft: 1 },
    assets: { calendarNodes: 2 }
  });
  assert.equal(urgentActs[0].target, 'appeal', '申诉临期必须排在跨引擎优先行动队列首位');
  assert.equal(urgentActs[1].target, 'grad', '毕业红线必须紧随其后');
  const briefMd = formatDecisionCockpitBriefMarkdown({ ...peWarnSummary, school: '测试大学 13812345678' });
  assert.ok(briefMd.includes('校园全站决策驾驶舱简报') && briefMd.includes('跨引擎优先行动队列'), '决策简报应包含完整章节');
  assert.ok(!briefMd.includes('13812345678'), '决策简报导出必须经过本地隐私脱敏');
});

test('247. B线护栏：驾驶舱跨引擎行动队列/简报按钮与毕业弹窗打印自动唤起', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dcSrc = fs.readFileSync(path.join(rootDir, 'src/components/decision-cockpit.js'), 'utf8');
  const gaModalSrc = fs.readFileSync(path.join(rootDir, 'src/components/graduation-audit-modal.js'), 'utf8');
  assert.ok(dcSrc.includes('dcPriorityStrip') && dcSrc.includes('dcExportBriefBtn') && dcSrc.includes('data-dc-action-target'), 'decision-cockpit.js 必须挂载跨引擎优先行动队列与简报导出按钮');
  assert.ok(gaModalSrc.includes('else setTimeout(() => { try { win.focus(); win.print(); } catch {} }, 350);'), 'graduation-audit-modal.js Web 端打印窗口必须自动唤起 win.print()');
});

test('248. Batch12 护栏：校规护照与多校深度研报引擎全面拦截 superseded_by 废弃条文与非 http(s) 导出链接', () => {
  const passport = auditCampusPassport({
    school: '测试大学',
    profileId: 'freshman',
    rowsByDim: {
      dorm: { school: '测试大学', title: '旧版宿舍电器规定', answer: '严禁使用任何电器', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-99' },
      cet: { school: '测试大学', title: '四六级现行细则', answer: '大一可报考四级', effectiveGrade: 'A', source_url: 'javascript:alert(1)', superseded_by: null }
    }
  });
  const dormItem = passport.items.find(x => x.id === 'dorm');
  const cetItem = passport.items.find(x => x.id === 'cet');
  assert.equal(dormItem.covered, false, '校规护照不得收录 superseded_by 废弃条文');
  assert.equal(cetItem.covered, true, '现行条文应正常收录');
  assert.equal(cetItem.domain, '', '非 http(s) 链接不得提取域名');
  const pMd = formatPassportMarkdown(passport);
  assert.ok(!pMd.includes('javascript:alert(1)'), 'formatPassportMarkdown 必须拦截非 http(s) 链接');

  const report = buildMultiSchoolResearchReport({
    schools: ['测试大学', '对照大学'],
    rowsBySchool: {
      '测试大学': [
        { school: '测试大学', title: '旧版转专业办法', answer: '严禁转专业，一票否决', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'row-2026' },
        { school: '测试大学', title: '2026 转专业现行办法', answer: '允许大一申请转专业，零门槛转出', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }
      ],
      '对照大学': [
        { school: '对照大学', title: '旧版转专业办法', answer: '严禁转专业', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'row-old' }
      ]
    }
  });
  const transferDim = report.dimensionMatrix.find(d => d.id === 'transfer');
  const cellA = transferDim.cells.find(c => c.school === '测试大学');
  const cellB = transferDim.cells.find(c => c.school === '对照大学');
  assert.equal(cellA.covered, true);
  assert.ok(cellA.alertText.includes('零门槛'), '研报应优先采用未废弃现行条文');
  assert.equal(cellB.covered, false, '仅含 superseded_by 条文的维度必须诚实留白');
  const tamperedReport = {
    ...report,
    dimensionMatrix: [{ ...transferDim, cells: [{ ...cellA, sourceUrl: 'javascript:evil()' }] }]
  };
  assert.ok(!formatResearchReportMarkdown(tamperedReport).includes('javascript:evil()'), '研报 Markdown 导出必须拦截非 http(s) 链接');
});

test('249. Batch12 护栏：政策日历与选校筛选引擎全面拦截 superseded_by 废弃条文与非法导出链接', () => {
  const cal = buildSchoolPolicyCalendar({
    school: '测试大学',
    currentMonth: 3,
    rows: [
      { school: '测试大学', title: '旧版转专业规定', answer: '旧版严禁转专业', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-1' },
      { school: '测试大学', title: '2026 转专业现行办法', answer: '2026 春季开放转专业申请', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }
    ]
  });
  const trItem = cal.items.find(x => x.id === 'cal-transfer');
  assert.equal(trItem.covered, true);
  assert.ok(trItem.summary.includes('2026 春季'), '政策日历应剔除 superseded_by 旧条文');
  const badCal = { ...cal, items: [{ ...trItem, sourceUrl: 'javascript:alert(1)' }] };
  assert.ok(!buildPolicyCalendarIcs(badCal).content.includes('javascript:alert(1)'), '日历 ICS 导出必须拦截非法协议链接');
  assert.ok(!formatPolicyCalendarMarkdown(badCal).includes('javascript:alert(1)'), '日历 Markdown 导出必须拦截非法协议链接');

  const scrEval = evaluateSchoolAgainstCriteria(
    { school: '测试大学', city: '长沙', total: 10, linkRatio: 90, score: 85, aCount: 8, bCount: 2 },
    [
      { school: '测试大学', title: '旧版转专业规定', answer: '严禁转专业', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-2' },
      { school: '测试大学', title: '现行转专业规定', answer: '零门槛转专业，不限制转出', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }
    ],
    ['transfer_flex']
  );
  assert.equal(scrEval.matchCount, 1, '选校筛选单校评估必须剔除 superseded_by 废弃条文');
  const badScrMd = formatScreenerMarkdown([{ ...scrEval, details: [{ ...scrEval.details[0], sourceUrl: 'javascript:bad()' }] }], ['transfer_flex']);
  assert.ok(!badScrMd.includes('javascript:bad()'), '选校筛选 Markdown 导出必须拦截非法协议链接');
});

test('250. Batch12 护栏：通知核验/照妖镜/政策沙盘/四年路线图四大引擎统一拦截 superseded_by 废弃条文', () => {
  const noticeAudit = compareNoticeWithOfficialClause(
    { school: '测试大学', sanitizedText: '3月12日前提交转专业申请' },
    { school: '测试大学', title: '旧版转专业规定', answer: '需提交成绩单', effectiveGrade: 'A', superseded_by: 'new-1' }
  );
  assert.equal(noticeAudit.status, 'no_official_clause', '通知核验必须拦截 superseded_by 条文');

  const fc = auditClaimsAgainstCorpus('测试大学宿舍允许 2000W 吹风机。', {
    targetSchool: '测试大学',
    targetRows: [{ school: '测试大学', title: '旧版宿舍电器规定', answer: '严禁宿舍使用 2000W 吹风机', effectiveGrade: 'A', superseded_by: 'new-2' }],
    allSchoolRows: [{ school: '对照大学', title: '旧版宿舍电器规定', answer: '宿舍允许 2000W 吹风机', effectiveGrade: 'A', superseded_by: 'new-3' }]
  });
  assert.equal(fc.items[0].status, 'unverified', '照妖镜目标校与跨校对照均必须剔除 superseded_by 条文');

  const bm = computeNationalBenchmark('dorm', [
    { school: '测试大学', title: '旧版宿舍规定', answer: '严禁 800W 以上电器', effectiveGrade: 'A', superseded_by: 'new-4' }
  ]);
  assert.equal(bm.totalPeers, 0, '全国分位统计必须剔除 superseded_by 条文');

  const sim = evaluateScenario({
    scenarioId: 'transfer',
    school: '测试大学',
    userInputs: { grade: '大一', gpa: '较高', failed: '无挂科', discipline: '无处分' },
    officialRow: { school: '测试大学', title: '旧版转专业', answer: '允许转专业', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-5' }
  });
  assert.equal(sim.verdict, 'unknown', '政策沙盘遇到 superseded_by 条文必须诚实拒判');

  const rm = buildFourYearRoadmap({
    school: '测试大学',
    stageId: 'year1',
    rowsByMilestone: {
      'y1-dorm': { school: '测试大学', title: '旧版宿舍用电', answer: '严禁吹风机', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-6' }
    }
  });
  assert.equal(rm.covered, 0, '四年路线图必须拦截 superseded_by 条文');
});

test('251. Batch10-11 静态源码护栏：弹窗打印自动唤起/协议白名单/动态导入离线兜底/热力图竞态锁', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const rrModal = fs.readFileSync(path.join(rootDir, 'src/components/research-report-modal.js'), 'utf8');
  const scrComp = fs.readFileSync(path.join(rootDir, 'src/components/school-screener.js'), 'utf8');
  const ocrModal = fs.readFileSync(path.join(rootDir, 'src/components/photo-ocr-modal.js'), 'utf8');
  const hmComp = fs.readFileSync(path.join(rootDir, 'src/components/heatmap.js'), 'utf8');
  const stComp = fs.readFileSync(path.join(rootDir, 'src/components/showcase-theater.js'), 'utf8');
  assert.ok(rrModal.includes('win.focus(); win.print();'), 'research-report-modal.js Web 端打印必须自动唤起 win.print()');
  assert.ok(scrComp.includes('/^https?:\\/\\//i.test(String(d.sourceUrl'), 'school-screener.js 官网链接必须做 http(s) 协议白名单校验');
  assert.ok(ocrModal.includes('data:image\\/'), 'photo-ocr-modal.js 预览图必须做协议白名单校验');
  assert.ok(hmComp.includes('let drawSeq = 0;') && hmComp.includes('热力图模块加载失败'), 'heatmap.js 必须具备渲染竞态锁与离线异常兜底');
  assert.ok(stComp.includes('role="tab"') && stComp.includes('演示模块加载失败') || stComp.includes('政策沙盘模块加载失败'), 'showcase-theater.js 必须具备无障碍 tab 属性与动态导入异常兜底');
});

test('252. Batch17 护栏：source-trust 防路径/子域伪造官方域名、拒绝非法日历日期且跨时区稳定', () => {
  const pathSpoof = evaluateSourceTrust({ source_url: `${TEST_SOURCE_URL}fake.edu.cn/notice`, source_type: '' });
  assert.equal(pathSpoof.official, false, '路径中夹带 .edu.cn 不得被判定为官方来源');
  assert.ok(pathSpoof.score < 80, '伪造路径域名不得获得 .edu.cn 93 高分');
  const subSpoof = evaluateSourceTrust({ source_url: TEST_SOURCE_URL.replace('://', '://jwc.'), source_type: '' });
  assert.equal(subSpoof.official, false, '非 .edu.cn/.gov.cn 下的 jwc. 前缀不得被判定为官方教务处');
  const suffixSpoof = evaluateSourceTrust({ source_url: TEST_SOURCE_URL.replace('://', '://moe.gov.cn.'), source_type: '' });
  assert.equal(suffixSpoof.official, false, 'moe.gov.cn 域名后缀伪造不得命中教育部规则');
  const realJwc = evaluateSourceTrust({ source_url: TEST_SOURCE_URL.replace('://', '://jwc.').replace('.traesite.cn', '.edu.cn'), source_type: '' });
  assert.equal(realJwc.official, true);
  assert.equal(realJwc.score, 96);

  assert.equal(parseSafeDate('2026-02-31'), null, '2026-02-31 非法日期不得静默进位为 3 月 3 日');
  assert.equal(parseSafeDate('2026-04-31'), null, '2026-04-31 非法日期必须返回 null');
  const valid = parseSafeDate('2026-09-09');
  assert.ok(valid instanceof Date);
  assert.equal(formatDateShort(valid), '2026-09-09', 'YYYY-MM-DD 解析与格式化必须跨时区保持一致');
  assert.deepEqual(coordsForCity('未知城市', null), [113.5, 32.5], 'coordsForCity 传入 null 校名不得抛 TypeError');
});

test('253. Batch14-16 护栏：照妖镜/沙盘/日程卡外链白名单与驾驶舱/毕业弹窗纯对象存储校验', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const fcSrc = fs.readFileSync(path.join(rootDir, 'src/components/factcheck-arena.js'), 'utf8');
  const simSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-simulator.js'), 'utf8');
  const gaSrc = fs.readFileSync(path.join(rootDir, 'src/components/graduation-audit-modal.js'), 'utf8');
  const dcSrc = fs.readFileSync(path.join(rootDir, 'src/components/decision-cockpit.js'), 'utf8');
  const fbSrc = fs.readFileSync(path.join(rootDir, 'src/components/feedback.js'), 'utf8');
  assert.ok(fcSrc.includes('/^https?:\\/\\//i.test(String(it.officialUrl') && fcSrc.includes('核查过程发生异常'), 'factcheck-arena.js 必须校验外链协议并捕获异常');
  assert.ok(simSrc.includes('/^https?:\\/\\//i.test(String(res.officialMeta?.sourceUrl'), 'policy-simulator.js 必须校验官网外链协议');
  assert.ok(gaSrc.includes('!Array.isArray(saved)'), 'graduation-audit-modal.js 必须对本地档案执行纯对象校验');
  assert.ok(dcSrc.includes('Array.isArray(map)') && dcSrc.includes('asPlainObj'), 'decision-cockpit.js 必须对日历映射与档案执行纯对象校验');
  assert.ok(fbSrc.includes('dialog.showModal();') && fbSrc.includes('releaseLock();'), 'feedback.js showModal 失败时必须释放滚动锁');

  const badCard = renderScheduleCardHtml({ school: '测试大学', title: '食堂开放' }, { variant: 'official', link: { href: 'javascript:alert(1)', short: '原文', title: '原文' } });
  assert.ok(!badCard.includes('javascript:alert(1)'), 'renderScheduleCardHtml 必须拦截非 http(s) 外链');
});

test('254. Batch15-16 护栏：handbook-db SSR 窗口/存储安全守卫、roles 超时控制与 ai-answer 卸载竞态守卫', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-db.js'), 'utf8');
  const rolesSrc = fs.readFileSync(path.join(rootDir, 'src/lib/roles.js'), 'utf8');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  const evcSrc = fs.readFileSync(path.join(rootDir, 'src/components/evidence-chain.js'), 'utf8');
  assert.ok(dbSrc.includes("typeof window !== 'undefined' && window.WCHandbookSeed") && dbSrc.includes('safeGetStorage'), 'handbook-db.js 必须具备 SSR window 与 storage 安全守卫');
  assert.ok(rolesSrc.includes('new AbortController()') && rolesSrc.includes('clearTimeout(timer)') && rolesSrc.includes('!Array.isArray(raw)'), 'roles.js 必须具备认证请求超时控制与会话纯对象校验');
  assert.ok(aiSrc.includes('if (mySeq !== activeRequestSeq || !container.isConnected)'), 'ai-answer.js 异步返回后必须校验容器挂载状态');
  assert.ok(evcSrc.includes('is-${esc(s.status)}'), 'evidence-chain.js 状态类名必须经 esc 转义');
});

test('255. C线导出与备份：PDF有效条目剔除废弃行、备份防原型污染与脱敏、政策手册导出纯函数', () => {
  // 1. buildFreshmanPackMetadata 不得把 superseded_by 历史废弃行计入 effectiveCount
  const packMeta = buildFreshmanPackMetadata([
    { school: '测试大学', question_no: 1, title: '旧版宿舍规定', answer: '旧版内容', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-1' },
    { school: '测试大学', question_no: 2, title: '现行宿舍规定', answer: '现行内容', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }
  ], '测试大学');
  assert.equal(packMeta.effectiveCount, 1, 'PDF 封面有效条目数必须剔除 superseded_by 废弃行');
  assert.equal(packMeta.guideCount, 1);

  // 2. parseWorkspaceBackupBundle 剥离原型污染键 + formatWorkspaceBackupSummaryMarkdown 全文脱敏
  const rawPayload = JSON.stringify({
    schema: BACKUP_SCHEMA_VERSION,
    data: {
      bookmarks: [JSON.parse('{"id":"bm-1","school":"测试大学","title":"联系13812345678","note":"ok","__proto__":{"polluted":true},"constructor":"bad"}')],
      toolHistory: [JSON.parse('{"id":"th-1","toolId":"t1","input":"hi","output":"ok","prototype":"bad"}')],
      archive: [JSON.parse('{"id":"ar-1","q":"test","constructor":"bad"}')],
      prefs: { school: '测试大学13987654321' }
    }
  });
  const parsed = parseWorkspaceBackupBundle(rawPayload);
  assert.equal(parsed.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.bundle.data.bookmarks[0], '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.bundle.data.bookmarks[0], 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.bundle.data.toolHistory[0], 'prototype'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.bundle.data.archive[0], 'constructor'), false);
  const summaryMd = formatWorkspaceBackupSummaryMarkdown(parsed.bundle);
  assert.ok(!summaryMd.includes('13812345678') && !summaryMd.includes('13987654321'), '工作台概览 Markdown 必须对校名与标题执行 PII 脱敏');

  // 3. formatHandbookSliceMarkdown 剔除废弃行、统计等级、拦截非法协议并脱敏
  const hbMd = formatHandbookSliceMarkdown([
    { school: '测试大学', title: '废弃旧规', answer: '旧内容', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-2' },
    { school: '测试大学', title: '现行转专业', answer: '绩点达标可转，联系 13812345678。', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null },
    { school: '测试大学', title: '异常链接条目', answer: '测试内容', effectiveGrade: 'B', source_url: 'javascript:alert(1)', superseded_by: null }
  ], { school: '测试大学', query: '转专业', category: '学籍与转专业' });
  assert.ok(!hbMd.includes('废弃旧规'), '政策手册导出必须剔除 superseded_by 废弃行');
  assert.ok(hbMd.includes('A 级 1 条 · B 级 1 条'), '政策手册导出应附带来源等级分布统计');
  assert.ok(!hbMd.includes('javascript:alert(1)'), '政策手册导出必须拦截非 http(s) 协议链接');
  assert.ok(!hbMd.includes('13812345678'), '政策手册导出必须执行本地隐私脱敏');
});

test('256. C线页面与390px护栏：个人中心全量历史检索/空态提示、手册一键复制与390px防溢出规则', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(meSrc.includes('filterArchiveItems(archive, e.target.value).slice(0, 30)') && meSrc.includes('meArchiveFilterEmpty') && meSrc.includes('meBmFilterEmpty'), 'me.js 必须支持全量历史检索与零匹配空态提示');
  assert.ok(hbSrc.includes('hbCopyVisibleBtn') && hbSrc.includes('formatHandbookSliceMarkdown(latestSliceRows'), 'handbook.js 必须挂载一键复制 Markdown 按钮并复用纯函数');
  assert.ok(cssSrc.includes('.hb-result-bar') && cssSrc.includes('.me-backup-actions .btn') && cssSrc.includes('.forum-toolbar { flex-direction: column;'), 'components.css 420px 断点必须覆盖手册结果栏、备份按钮与社区工具栏防溢出');
});

test('257. A线核心检索与分析护栏：剔除废弃条款防污染、热力图未分类兜底、事件总线清理与证据时效核验摘要', () => {
  // 1. scoreSearchPool & applyNaturalFilters 必须剔除 null 与 superseded_by 历史废弃行
  const mixedPool = [
    null,
    { school: '测试大学', title: '转专业条件与绩点要求', answer: '旧版废弃条款', effectiveGrade: 'A', trustScore: 99, source_url: TEST_SOURCE_URL, superseded_by: 'row-new-1' },
    { school: '测试大学', title: '转专业条件与绩点要求', answer: '现行有效条款，绩点达标即可申请。', effectiveGrade: 'B', trustScore: 80, source_url: TEST_SOURCE_URL, superseded_by: null }
  ];
  const ranked = scoreSearchPool(mixedPool, '转专业');
  assert.equal(ranked.length, 1, 'scoreSearchPool 必须过滤 superseded_by 废弃行');
  assert.equal(ranked[0].superseded_by, null);
  const emptyQueryRanked = scoreSearchPool(mixedPool, '');
  assert.equal(emptyQueryRanked.length, 1, 'scoreSearchPool 空查询回退分支同样必须过滤废弃行');
  const filtered = applyNaturalFilters(mixedPool, {});
  assert.equal(filtered.length, 1, 'applyNaturalFilters 必须过滤 null 与 superseded_by 废弃行');

  // 2. verifyCrossSources 不允许用 superseded_by 废弃同校行给现行条款虚增升 A
  const activeRow = { school: '测试大学', grade: 'B', source_url: TEST_SOURCE_URL, source_type: '教务处官网', answer: '现行规定' };
  const stalePeers = [
    { school: '测试大学', grade: 'B', source_url: `${TEST_SOURCE_URL}#old1`, source_type: '旧通知1', superseded_by: 'row-2' },
    { school: '测试大学', grade: 'B', source_url: `${TEST_SOURCE_URL}#old2`, source_type: '旧通知2', superseded_by: 'row-3' }
  ];
  const crossRes = verifyCrossSources(activeRow, stalePeers);
  assert.equal(crossRes.upgraded, false, '废弃同校条款不得触发交叉验证升 A');
  assert.equal(crossRes.effectiveGrade, 'B');

  // 3. computeSchoolCompleteness / countSchoolsByTopic / buildYearCategoryHeatmap 剔除废弃行且缺省分类归一为「未分类」
  const analyticsRows = [
    { school: '测试大学', question_no: 1, effectiveGrade: 'A', category: '学籍与转专业', source_date: '2025-09-01', source_url: TEST_SOURCE_URL, superseded_by: 'new-1' },
    { school: '测试大学', question_no: 1, effectiveGrade: 'B', category: '', source_date: '2026-03-01', source_url: TEST_SOURCE_URL, superseded_by: null }
  ];
  const comp = computeSchoolCompleteness(analyticsRows);
  assert.equal(comp.length, 1);
  assert.equal(comp[0].total, 1, '完整度排行不得计入 superseded_by 废弃行');
  assert.equal(comp[0].aCount, 0);
  assert.equal(countSchoolsByTopic([{ school: '旧校', question_no: 2, superseded_by: 'x' }]).size, 0, '议题覆盖校数统计不得计入废弃行');
  const heat = buildYearCategoryHeatmap(analyticsRows);
  assert.deepEqual(heat.categories, ['未分类'], '热力图缺失 category 时必须归类为「未分类」并剔除废弃行');

  // 4. summarizeMultiSchoolConsensus / formatMultiSchoolCompareMarkdown / formatAnswerCitationMarkdown 剔除废弃行
  const cmpItems = [
    { school: '甲校', row: { school: '甲校', title: '转专业旧规', answer: '旧门槛', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-a' } },
    { school: '乙校', row: { school: '乙校', title: '转专业现行', answer: '教务处规定零门槛转出。', effectiveGrade: 'A', source_date: '2026-05-01', source_url: TEST_SOURCE_URL, superseded_by: null } }
  ];
  const cons = summarizeMultiSchoolConsensus(cmpItems);
  assert.equal(cons.matchedCount, 1);
  assert.deepEqual(cons.missingSchools, ['甲校']);
  const cmpMd = formatMultiSchoolCompareMarkdown({ query: '甲校和乙校转专业对比', topicLabel: '转专业', items: cmpItems });
  assert.ok(cmpMd.includes('甲校（暂未收录）') && !cmpMd.includes('旧门槛'), '跨校对照导出必须将废弃行视为未收录');

  // 5. buildEvidenceVerificationMeta 时效风控与核验摘要 + formatAnswerCitationMarkdown 嵌入
  const staleMeta = buildEvidenceVerificationMeta([
    { school: '测试大学', effectiveGrade: 'A', source_date: '2023-03-01', source_url: TEST_SOURCE_URL, sourceTrust: { official: true }, superseded_by: null },
    { school: '测试大学', effectiveGrade: 'A', source_date: '2026-06-01', source_url: TEST_SOURCE_URL, superseded_by: 'old-99' }
  ], { school: '测试大学', referenceDate: '2026-12-22' });
  assert.equal(staleMeta.activeCount, 1);
  assert.equal(staleMeta.hasStaleRisk, true, '最近有效核验超过两年必须触发时效风险提醒');
  assert.ok(staleMeta.summaryBadge.includes('需复核当年新规'));
  const freshMeta = buildEvidenceVerificationMeta([
    { school: '测试大学', effectiveGrade: 'A', source_date: '2026-09-01', source_url: TEST_SOURCE_URL, sourceTrust: { official: true }, superseded_by: null }
  ], { school: '测试大学', referenceDate: '2026-12-22' });
  assert.equal(freshMeta.hasStaleRisk, false);
  assert.equal(freshMeta.officialDomainCount, 1);
  assert.ok(freshMeta.summaryBadge.includes('1 个官方域名可查'));
  const citeMd = formatAnswerCitationMarkdown({
    query: '转专业要求', school: '测试大学', leadText: '详见教务处通知。',
    evidenceList: [
      { school: '测试大学', title: '废弃旧文', source_url: TEST_SOURCE_URL, superseded_by: 'new-1' },
      { school: '测试大学', title: '现行办法', source_date: '2026-09-01', source_url: TEST_SOURCE_URL, sourceTrust: { official: true } }
    ]
  });
  assert.ok(!citeMd.includes('废弃旧文') && citeMd.includes('核验状态'), '引用摘要必须剔除废弃条文并附带核验状态');

  // 6. setGlobalSchool 长度上限护栏与恢复
  const prevSchool = appState.school;
  setGlobalSchool('校'.repeat(100));
  assert.equal(appState.school.length, 60, 'setGlobalSchool 必须截断超长校名至 60 字符');
  setGlobalSchool(prevSchool);
});

test('258. A线静态护栏：ai-answer.js 接入证据时效核验摘要且 bus.js 取消订阅清理空 Set', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  const busSrc = fs.readFileSync(path.join(rootDir, 'src/lib/bus.js'), 'utf8');
  assert.ok(aiSrc.includes('buildEvidenceVerificationMeta(evidenceList') && aiSrc.includes('askEvidenceVerifyMeta'), 'ai-answer.js 出处批注栏必须接入证据时效核验摘要');
  assert.ok(busSrc.includes('if (set.size === 0) listeners.delete(event)'), 'bus.js 取消订阅后必须清理空的监听器 Set');
});

test('259. B线交互引擎闭环护栏：无校名防串校、跨年截止日滚转、雷达废弃链接过滤、筛查CSV脱敏与群聊辟谣短卡', () => {
  // 1. compareNoticeWithOfficialClause 无校名通知不得强行比对随机外校条款；formatNoticeAuditMarkdown 不泄露被拒链接
  const noSchoolParsed = parseCampusNotice('3月12日17:00前交转专业申请表至学院教务办。', { fallbackSchool: '', detectedSchools: [], detectedTopics: ['转专业'] });
  const rejectedRow = { school: '随机外校', title: '转专业办法', answer: '需提交成绩单。', grade: 'A', source_url: TEST_SOURCE_URL };
  const noSchoolAudit = compareNoticeWithOfficialClause(noSchoolParsed, rejectedRow);
  assert.equal(noSchoolAudit.status, 'no_official_clause', '未识别校名的通知不得与任意外校条文交叉核对');
  const rejectedMd = formatNoticeAuditMarkdown(noSchoolParsed, noSchoolAudit, rejectedRow);
  assert.ok(!rejectedMd.includes(TEST_SOURCE_URL), '核验状态为 no_official_clause 时导出 Markdown 不得附带被拒外校链接');

  // 2. buildActionKitIcs 无年份截止日超过 30 天已过期时自动滚转至次年
  const rolloverIcs = buildActionKitIcs({
    school: '测试大学', topic: '转专业', deadlines: ['3 月 12 日 17:00'], items: []
  }, { sourceUrl: TEST_SOURCE_URL, referenceDate: new Date(2026, 11, 23) });
  assert.ok(rolloverIcs.includes('DTSTART:20270312T170000'), '12月解析次年3月无年份截止日应自动滚转至 2027 年');

  // 3. formatRadarMarkdownReport 不得泄露 superseded_by 或 D 级条文的官网链接
  const radarMd = formatRadarMarkdownReport(
    '甲校', '乙校',
    [{ school: '甲校', answer: '旧规允许', grade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-1' }],
    [{ school: '乙校', answer: '现行允许零门槛', grade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }]
  );
  assert.ok(!radarMd.includes('甲校官网：'), '双校雷达简报不得输出已废弃条文的官网链接');
  assert.ok(radarMd.includes('乙校官网：'), '双校雷达简报应正常输出有效条文的官网链接');

  // 4. formatScreenerCsv 容错 null 行并对引用文本与校名执行隐私脱敏
  const csv = formatScreenerCsv([
    null,
    { school: '测试大学', city: '长沙', compositeScore: 88, matchCount: 1, totalCriteria: 1, matchRate: 100, linkRatio: 90, total: 10, details: [{ id: 'transfer_flex', status: 'match', quote: '联系人 13812345678 负责转专业咨询' }] }
  ], ['transfer_flex']);
  assert.ok(!csv.includes('13812345678'), '选校筛查 CSV 导出必须对条文摘录执行本地隐私脱敏');

  // 5. buildFactCheckRumorQuickCard 群聊辟谣短卡生成与脱敏
  const fcReport = {
    targetSchool: '测试大学',
    trustScore: 22,
    headline: '拦下 1 处与本校官网冲突的说法',
    counts: { total: 2, verified: 0, conflict: 1, crossSchool: 1, unverified: 0 },
    items: [
      { status: 'conflict', label: '与本校官网冲突', claim: '听说联系 13812345678 可用 2000W 吹风机', reason: '功率冲突', numericDiff: { claimed: '2000W', official: '800W' }, officialSchool: '测试大学', officialDomain: '37ni49zdkqqnbtrl1t7.traesite.cn', officialUrl: TEST_SOURCE_URL },
      { status: 'cross_school', label: '疑似串校张冠李戴', claim: '大二才能报四级', reason: '外校规定', officialSchool: '外校示例大学', officialDomain: 'other.edu.cn', officialUrl: '' }
    ]
  };
  const quickCard = buildFactCheckRumorQuickCard(fcReport);
  assert.ok(quickCard.includes('【辟谣速报 · 测试大学｜可信度 22/100】') && quickCard.includes('2000W') && quickCard.includes('800W'), '群聊辟谣短卡应包含冲突数值对照');
  assert.ok(quickCard.includes('疑似串校') && quickCard.includes(TEST_SOURCE_URL), '群聊辟谣短卡应提示串校并附带官网直链');
  assert.ok(!quickCard.includes('13812345678'), '群聊辟谣短卡必须执行本地隐私脱敏');
});

test('260. B线弹窗静态护栏：沙盘防废弃行与同校PK、通知核验防展示被拒摘录与照妖镜短卡按钮接线', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const simSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-simulator.js'), 'utf8');
  const naSrc = fs.readFileSync(path.join(rootDir, 'src/components/notice-auditor.js'), 'utf8');
  const fcSrc = fs.readFileSync(path.join(rootDir, 'src/components/factcheck-arena.js'), 'utf8');
  assert.ok(simSrc.includes('isActiveRow') && simSrc.includes('已是左侧对比高校'), 'policy-simulator.js 必须过滤废弃/D级行并拦截双校PK同校互比');
  assert.ok(naSrc.includes('const effectiveRow = (audit?.status !== \'no_official_clause\'') && naSrc.includes('if (parsed.school)'), 'notice-auditor.js 必须仅在有校名时查库且不得展示被拒条文摘录');
  assert.ok(fcSrc.includes('buildFactCheckRumorQuickCard(report)') && fcSrc.includes('fcCopyQuickCardBtn'), 'factcheck-arena.js 必须挂载一键复制群聊辟谣短卡按钮');
});

test('261. C线课表与PDF导出护栏：浮点星期取整、.ics/CSV脱敏与防公式注入、周学时统计及PDF非标准日期过滤', () => {
  const normC = normalizeCourse({ name: '高等数学', day: 2.6, slot: '08:00-09:40', room: '博学楼 201', weeks: [1, 2, 3] });
  assert.equal(normC.day, 3, 'normalizeCourse 必须对浮点星期执行取整');

  const ttCourses = [
    { id: 'c1', name: '=高数答疑 13812345678', day: 1, slot: '08:00-09:40', room: '教三 101 13987654321', weeks: [1, 2] },
    { id: 'c2', name: '大学英语', day: 1, slot: '08:30-10:10', room: '外语楼 202', weeks: [1, 2] },
    { id: 'c3', name: '线性代数', day: 3, slot: '10:00-11:40', room: '教一 305', weeks: [1, 2] }
  ];
  const icsRes = buildTimetableIcs(ttCourses, { semesterStart: '2026-09-07', school: '测试大学' });
  assert.ok(icsRes.eventCount > 0 && !icsRes.content.includes('13812345678') && !icsRes.content.includes('13987654321'), '.ics 日历导出必须对课程名与教室执行本地脱敏');
  const csv = formatTimetableCsv(ttCourses, { activeWeek: 1, school: '测试大学' });
  assert.ok(csv.startsWith('\uFEFF'), '课表 CSV 必须包含 UTF-8 BOM 方便 Excel 直开');
  assert.ok(!csv.includes('13812345678') && !csv.includes('13987654321'), '课表 CSV 必须执行本地隐私脱敏');
  assert.ok(csv.includes("'=高数答疑") && csv.includes(',冲突,'), '课表 CSV 必须中和公式注入前缀并标注冲突状态');

  const load = summarizeTimetableLoad(ttCourses, 1);
  assert.equal(load.courseCount, 3);
  assert.equal(load.activeDays, 2);
  assert.equal(load.weeklyMinutes, 300);
  assert.equal(load.weeklyHours, 5);
  assert.equal(load.busiestDay, '周一');
  assert.equal(load.conflictCount, 1);

  const packMeta = buildFreshmanPackMetadata([
    { school: '测试大学', title: '条文A', effectiveGrade: 'A', source_date: '近期核验', source_url: TEST_SOURCE_URL },
    { school: '测试大学', title: '条文B', effectiveGrade: 'A', source_date: '2026-09-15', source_url: TEST_SOURCE_URL }
  ], '测试大学');
  assert.equal(packMeta.latestDate, '2026-09-15', 'PDF 元数据最新核验日不得被非 ISO 字符串覆盖');
  const paged = paginatePdfBlocks([null, { type: 'card', boxH: NaN }, { type: 'card', boxH: 120, marginBottom: 16 }]);
  assert.equal(paged.pages.length, 1, 'paginatePdfBlocks 必须安全过滤 null 与 NaN 高度块');
});

test('262. C线页面与390px静态护栏：社区发帖回复举报强制脱敏、课表CSV入口与390px防溢出规则', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cvSrc = fs.readFileSync(path.join(rootDir, 'src/pages/community-views.js'), 'utf8');
  const ttSrc = fs.readFileSync(path.join(rootDir, 'src/pages/timetable.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(cvSrc.includes('const safeBody = maskSensitiveInput(body)') && cvSrc.includes('title: maskSensitiveInput(title)'), 'community-views.js 发帖与回复提交前必须调用 maskSensitiveInput');
  assert.ok(ttSrc.includes('ttCsvExportBtn') && ttSrc.includes('ttLoadSummary'), 'timetable.js 必须挂载 Excel CSV 导出按钮与周学时统计摘要');
  assert.ok(cssSrc.includes('.two-col-split { grid-template-columns: 1fr; }') && cssSrc.includes('.tt-day-col { min-width: 0; }'), 'components.css 420px 断点必须保护双列表单与课表列不横向溢出');
});

test('263. 运行时引擎加固（core.js 原型键过滤 + metabolism.js 类型容错与 badgeHtml XSS 转义）', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const store = new Map();
  const mockLS = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  // 1. core.js maskObject 过滤原型污染键
  const coreSrc = fs.readFileSync(path.join(rootDir, 'js/core.js'), 'utf8');
  const coreCtx = { globalThis: {}, WCModules: { modules: [], byId: {} }, WCGuides: { guides: [] }, WCAI: null, console };
  coreCtx.globalThis = coreCtx;
  vm.runInNewContext(coreSrc, coreCtx);
  const pollutedInput = JSON.parse('{"note":"联系 13800138000","__proto__":{"isAdmin":true},"constructor":{"bad":1}}');
  const masked = coreCtx.WCCore.maskObject(pollutedInput);
  assert.ok(masked.note.includes('[手机号已隐藏]') && !masked.note.includes('13800138000'), 'maskObject 应继续执行 PII 脱敏');
  assert.equal(Object.prototype.hasOwnProperty.call(masked, '__proto__'), false, 'maskObject 不得拷贝 __proto__');
  assert.equal(Object.prototype.hasOwnProperty.call(masked, 'constructor'), false, 'maskObject 不得拷贝 constructor');
  assert.equal(({}).isAdmin, undefined, '全局 Object.prototype 不得被污染');

  // 2. metabolism.js readJson / loadMetrics 容错 + badgeHtml 转义
  const metaSrc = fs.readFileSync(path.join(rootDir, 'js/metabolism.js'), 'utf8');
  store.set('wc-transparency-metrics-v7', JSON.stringify({ searchCount: 3, recentEvents: 'corrupted' }));
  store.set('wc-metabolism-v7', '[1,2,3]');
  const metaCtx = { globalThis: {}, localStorage: mockLS, Date, Math, Object, Array, JSON, Number, String, Boolean, encodeURIComponent, console };
  metaCtx.globalThis = metaCtx;
  vm.runInNewContext(metaSrc, metaCtx);
  const metrics = metaCtx.WCMetabolism.loadMetrics();
  assert.ok(Array.isArray(metrics.recentEvents), 'loadMetrics 在 recentEvents 损坏时必须回退为空数组');
  const html = metaCtx.WCMetabolism.badgeHtml({
    id: 'xss-item-1',
    title: '转专业条件',
    decay_type: 'annual" onclick="alert(1)',
    verifier_cohort: '<img src=x onerror=alert(1)>'
  });
  assert.ok(!html.includes('<img') && html.includes('&lt;img'), 'badgeHtml 必须转义 verifier_cohort 中的 HTML/XSS');
  assert.ok(!html.includes('onclick='), 'badgeHtml 必须清洗 decayId 属性字符');
});

test('264. 生命体引擎加固（living-modules.js URL 白名单、导入防原型污染与交接信数组容错）', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const store = new Map();
  const mockLS = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  const lmSrc = fs.readFileSync(path.join(rootDir, 'js/living-modules.js'), 'utf8');
  const lmCtx = { globalThis: {}, localStorage: mockLS, sessionStorage: mockLS, Date, Math, Object, Array, JSON, Number, String, Boolean, Set, Map, RegExp, Error, console };
  lmCtx.globalThis = lmCtx;
  vm.runInNewContext(lmSrc, lmCtx);
  const WCLiving = lmCtx.WCLiving;

  // 1. recordProblem 拦截非法协议 source_url，保留 https
  const badProto = 'java' + 'script:alert(1)';
  const saved = WCLiving.recordProblem('转专业申请材料', '摘要', {
    school: '测试大学',
    evidence: [
      { id: 'e1', title: '恶意链接', source_url: badProto },
      { id: 'e2', title: '合法链接', source_url: TEST_SOURCE_URL }
    ]
  });
  assert.equal(saved.evidence[0].source_url, '', 'recordProblem 必须清空非 http/https 协议的 source_url');
  assert.equal(saved.evidence[1].source_url, TEST_SOURCE_URL, 'recordProblem 应保留合法 https source_url');

  // 2. importProblemArchiveJson 过滤原型污染键并清洗证据 URL
  const impPayload = JSON.stringify({
    items: [JSON.parse('{"id":"imp-1","q":"奖学金怎么评","__proto__":{"pwned":1},"evidence":[{"source_url":"' + badProto + '"},{"source_url":"' + TEST_SOURCE_URL + '"}]}')]
  });
  const impRes = WCLiving.importProblemArchiveJson(impPayload);
  assert.equal(impRes.added, 1, 'importProblemArchiveJson 应成功导入合法条目');
  const imported = WCLiving.getProblemById('imp-1');
  assert.equal(imported.evidence[0].source_url, '', '导入档案时必须清洗非 http/https 证据 URL');
  assert.equal(imported.evidence[1].source_url, TEST_SOURCE_URL, '导入档案时应保留合法证据 URL');
  assert.equal(({}).pwned, undefined, '导入档案不得污染全局 Object.prototype');

  // 3. claimGradLetter 在本地存储被破坏为非数组时不崩溃
  store.set('wc-grad-letters-v7', '{"corrupted":true}');
  const claimed = WCLiving.claimGradLetter('grad-seed-1', '2026级新生');
  assert.equal(claimed.claimed_by_name, '2026级新生', 'claimGradLetter 在损坏存储下应自动恢复为数组并完成认领');
});

test('265. 全链路壳层与边缘代理静态护栏（404主题键、组件卸载/URL防护、zhipu-proxy校验与package.json红线）', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const html404 = fs.readFileSync(path.join(rootDir, '404.html'), 'utf8');
  const evAnimSrc = fs.readFileSync(path.join(rootDir, 'src/components/evidence-animation.js'), 'utf8');
  const nlFilterSrc = fs.readFileSync(path.join(rootDir, 'src/components/nl-filter.js'), 'utf8');
  const motionSrc = fs.readFileSync(path.join(rootDir, 'src/lib/motion.js'), 'utf8');
  const subpageSrc = fs.readFileSync(path.join(rootDir, 'src/subpage-shell.js'), 'utf8');
  const tpSrc = fs.readFileSync(path.join(rootDir, 'src/transparency-page.js'), 'utf8');
  const proxySrc = fs.readFileSync(path.join(rootDir, 'supabase/functions/zhipu-proxy/index.ts'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

  assert.ok(html404.includes('wc-theme-v9'), '404.html 必须优先读取现行主题键 wc-theme-v9');
  assert.ok(evAnimSrc.includes('^https?:\\/\\/'), 'evidence-animation.js domainOf 必须校验 http/https 协议');
  assert.ok(nlFilterSrc.includes('!container.isConnected'), 'nl-filter.js draw 必须校验 container.isConnected');
  assert.ok(motionSrc.includes('!el.isConnected'), 'motion.js animateCounter 必须在元素卸载后停止 RAF');
  assert.ok(subpageSrc.includes('Array.isArray(raw)'), 'subpage-shell.js 缓存读取必须拒绝数组污染');
  assert.ok(tpSrc.includes('Number(stat.totalQueries)'), 'transparency-page.js 统计插值必须收敛为数值');
  assert.ok(proxySrc.includes('invalid messages items'), 'zhipu-proxy 必须校验 messages 元素为含 role 的纯对象');
  assert.equal(pkg.type, undefined, '本地 package.json 严禁写入 type: module');
});

test('266. B线运行时：法定申诉死线双闹钟 .ics 导出、跨年奖助日历顺延与打印脱敏护栏', () => {
  const emptyDossier = buildAppealDossier({
    school: '湖南文理学院',
    draft: { scenarioId: 'discipline_appeal', eventDate: '' },
    nowDate: new Date(2026, 11, 22)
  });
  assert.equal(buildAppealDeadlineIcs(emptyDossier), '', '未填写送达日期时 buildAppealDeadlineIcs 必须返回空字符串');

  const activeDossier = buildAppealDossier({
    school: '湖南文理学院 13812345678',
    draft: {
      scenarioId: 'discipline_appeal',
      eventDate: '2026-12-21',
      college: '计算机学院',
      factSummary: '收到书面决定书，联系 13900001111 核对监考录像。',
      checkedIds: ['ev_decision_doc']
    },
    nowDate: new Date(2026, 11, 22)
  });
  const appealIcs = buildAppealDeadlineIcs(activeDossier, { referenceDate: new Date(2026, 11, 22) });
  assert.ok(appealIcs.includes('BEGIN:VCALENDAR') && appealIcs.endsWith('\r\n'), '申诉死线 ICS 必须符合 RFC 5545 CRLF 规范');
  assert.ok(appealIcs.includes('DTSTART;VALUE=DATE:20261231') && appealIcs.includes('DTEND;VALUE=DATE:20270101'), '跨年 12-31 死线 DTEND 必须正确顺延至 20270101');
  assert.ok(appealIcs.includes('TRIGGER:-P2D') && appealIcs.includes('TRIGGER:-PT6H'), '申诉死线 ICS 必须内嵌提前 2 天与 6 小时双提醒');
  assert.ok(!appealIcs.includes('13812345678') && !appealIcs.includes('13900001111'), '申诉死线 ICS 必须完成本地手机号脱敏');

  const printHtml = formatAppealDossierPrintHtml({ ...activeDossier, school: '湖南文理学院 13812345678' });
  assert.ok(!printHtml.includes('13812345678'), '申诉打印 HTML 必须对所有插值字段执行本地隐私脱敏');

  const aidReport = runScholarshipAidAudit({
    school: '湖南文理学院 13812345678',
    profile: DEFAULT_AID_PROFILE,
    schoolRows: [{ school: '湖南文理学院', title: '国家奖学金评选细则', answer: '国家奖学金 10000 元。', source_url: TEST_SOURCE_URL, source_date: '2026-04-01' }]
  });
  const decIcs = buildScholarshipAidIcs(aidReport, { referenceDate: new Date(2026, 11, 22) });
  assert.ok(decIcs.includes('DTSTART;VALUE=DATE:20270815') && decIcs.includes('DTSTART;VALUE=DATE:20271020'), '12 月导出奖助日历必须将已过期 8-10 月节点顺延至次年');
  assert.ok(!decIcs.includes('13812345678'), '奖助日历 ICS 必须脱敏学校字段中的敏感号段');

  const sepIcs = buildScholarshipAidIcs(aidReport, { referenceDate: new Date(2026, 8, 12) });
  assert.ok(sepIcs.includes('DTSTART;VALUE=DATE:20270815') && sepIcs.includes('DTSTART;VALUE=DATE:20260910') && sepIcs.includes('DTSTART;VALUE=DATE:20260925'), '9 月中旬导出应仅顺延已过 7 天的 8 月节点并保留当年 9-10 月窗口');
});

test('267. B线静态护栏：申诉死线日历按钮、办事包废止链接拦截与奖助弹窗空报告保护', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const caSrc = fs.readFileSync(path.join(rootDir, 'src/components/campus-appeal-modal.js'), 'utf8');
  const akSrc = fs.readFileSync(path.join(rootDir, 'src/components/action-kit.js'), 'utf8');
  const saSrc = fs.readFileSync(path.join(rootDir, 'src/components/scholarship-aid-modal.js'), 'utf8');
  assert.ok(caSrc.includes('buildAppealDeadlineIcs') && caSrc.includes('id="caExportIcsBtn"'), 'campus-appeal-modal.js 必须接入申诉死线 .ics 导出按钮');
  assert.ok(caSrc.includes("q('#caEventDate')?.focus()"), '未填日期点击申诉死线导出时应聚焦日期输入框并提示');
  assert.ok(akSrc.includes('&& !row?.superseded_by'), 'action-kit.js safeSourceUrl 必须拦截已废止条文外链');
  assert.ok(akSrc.includes('buildActionKitIcs(kit, { sourceUrl: safeSourceUrl })') && akSrc.includes('formatActionKitChecklistText(kit, checkedSet, safeSourceUrl)'), 'action-kit.js 日历与清单导出必须统一使用 safeSourceUrl');
  assert.ok(saSrc.includes("if (!latestReport) return;\n          const ics = buildScholarshipAidIcs(latestReport);\n          if (!ics) return;") || (saSrc.includes('if (!latestReport) return;') && saSrc.includes('if (!ics) return;')), 'scholarship-aid-modal.js 导出与打印按钮必须具备 latestReport 与非空 ICS 保护');
});

test('268. C线运行时：全站备份课程/校名脱敏、数组载荷拦截、恢复差异预览与历史废止出处过滤', () => {
  assert.equal(parseWorkspaceBackupBundle([]).ok, false, '备份解析必须拒绝顶层数组载荷');
  const parsed = parseWorkspaceBackupBundle({
    schema: BACKUP_SCHEMA_VERSION,
    exportedAt: '2026-12-23T00:00:00.000Z',
    data: {
      bookmarks: [{ id: 'bm-1', school: '湖南文理学院', title: '转专业办法', note: '联系 13812345678', source_url: TEST_SOURCE_URL }],
      timetable: { persist: true, courses: [{ id: 'c-1', name: '高等数学 13812345678', teacher: '张老师 13900001111', room: '一教201' }] },
      prefs: { school: '湖南文理学院 13812345678', themePref: 'dark' }
    }
  });
  assert.equal(parsed.ok, true);
  assert.ok(!parsed.bundle.data.timetable.courses[0].name.includes('13812345678'), '课表备份课程名必须执行本地手机号脱敏');
  assert.ok(!parsed.bundle.data.timetable.courses[0].teacher.includes('13900001111'), '课表备份教师字段必须执行本地手机号脱敏');
  assert.ok(!parsed.bundle.data.prefs.school.includes('13812345678'), '备份偏好校名必须执行本地脱敏');

  const diff = summarizeWorkspaceBackupDiff(parsed.bundle, { counts: { bookmarks: 0, profiles: 1, timetable: 0, archive: 2, toolHistory: 0, policyCalendar: 0, roadmapProgress: 0 } });
  assert.equal(diff.ok, true);
  assert.equal(diff.rows.length, 7, '恢复预览必须覆盖全部 7 类本机工作台资产');
  assert.equal(diff.totalIncoming, 2);
  assert.equal(diff.totalCurrent, 3);
  assert.equal(diff.rows.find(r => r.key === 'bookmarks').delta, 1);

  const archiveMd = formatArchiveMarkdown([{
    q: '转专业要求是什么',
    school: '湖南文理学院 13812345678',
    answer: { lead: '详见本校现行办法。' },
    evidence: [
      { school: '湖南文理学院', title: '已废止旧办法', superseded_by: 'new-1', source_url: TEST_SOURCE_URL },
      { school: '湖南文理学院', title: '现行转专业细则', source_url: TEST_SOURCE_URL }
    ]
  }], '湖南文理学院 13812345678');
  assert.ok(!archiveMd.includes('13812345678'), 'formatArchiveMarkdown 必须对校名脱敏');
  assert.ok(!archiveMd.includes('已废止旧办法') && archiveMd.includes('现行转专业细则'), 'formatArchiveMarkdown 必须剔除 superseded_by 已废止出处');
});

test('269. C线静态护栏：个人中心恢复前核对双模式弹窗、手册切校分类重拉与 420px 核对表适配', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(rootDir, 'src/styles/components.css'), 'utf8');
  assert.ok(meSrc.includes('summarizeWorkspaceBackupDiff') && meSrc.includes('id: \'wcWorkspaceRestoreDlg\''), 'me.js 必须接入全站备份恢复前差异预览弹窗');
  assert.ok(meSrc.includes('id="meRestoreMergeBtn"') && meSrc.includes('id="meRestoreOverwriteBtn"'), 'me.js 恢复弹窗必须同时提供智能合并与完整覆盖双模式');
  assert.ok(meSrc.includes('maskSensitiveInput(slot.querySelector(\'#meClaimNote\').value.trim())'), 'me.js 提交学校授权申请备注前必须脱敏');
  assert.ok(hbSrc.includes('!catCounts.has(activeCategory)') && hbSrc.includes('return refreshList();'), 'handbook.js 切校后旧分类缺失时必须重置并重拉全部分类');
  assert.ok(cssSrc.includes('.me-backup-diff-table'), 'components.css 必须包含恢复核对表与 420px 响应式规则');
});

test('270. A线运行时：AI防幻觉链接防火墙、全废止/D级诚实拒答与Markdown引用全字段脱敏', () => {
  // 1. validateAiEnhancementAgainstEvidence：放行现行依据同域/子域链接，拦截编造链接与前缀/后缀伪造域名，且排除 superseded_by 依据
  const subOfficialUrl = TEST_SOURCE_URL.replace('://', '://jwc.');
  const spoofPrefixUrl = TEST_SOURCE_URL.replace('://', '://evil-');
  const evidence = [
    { school: '湖南文理学院', title: '废止旧规', answer: '旧版办法', effectiveGrade: 'A', source_url: spoofPrefixUrl, superseded_by: 'new-1' },
    { school: '湖南文理学院', title: '现行转专业细则', answer: '详见官网通知。', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: null }
  ];
  const okUrlRes = validateAiEnhancementAgainstEvidence(
    { ok: true, lead: '湖南文理学院转专业按教务处通知办理。', steps: [{ title: '查阅官网', detail: `请访问 ${subOfficialUrl} 下载申请表。`, grade: 'A' }] },
    evidence,
    { activeSchool: '湖南文理学院' }
  );
  assert.equal(okUrlRes.ok, true, '命中现行依据官网子域的 AI 补答链接应正常放行');

  const blockedSpoof = validateAiEnhancementAgainstEvidence(
    { ok: true, lead: '湖南文理学院转专业请按以下网址办理。', steps: [{ title: '填报入口', detail: `请登录 ${spoofPrefixUrl} 提交材料。`, grade: 'A' }] },
    evidence,
    { activeSchool: '湖南文理学院' }
  );
  assert.equal(blockedSpoof.ok, false, '未出现在现行有效依据中的伪造/已废止域名链接必须被防火墙拦截');
  assert.equal(blockedSpoof.reason, 'fabricated-url');
  assert.ok(blockedSpoof.message.includes('防幻觉链接防火墙'), '拦截提示应明确告知防幻觉链接防火墙生效');

  // 2. buildGroundedDraft：当全部候选均为 superseded_by 或 D 级时必须返回诚实拒答草稿而非回退 list[0]
  const refusalDraft = buildGroundedDraft([
    { school: '湖南文理学院', title: '旧版条文', answer: '旧版已废止内容', effectiveGrade: 'A', superseded_by: 'v2' },
    { school: '湖南文理学院', title: '网传消息', answer: '未核实D级传闻', effectiveGrade: 'D' }
  ]);
  assert.equal(refusalDraft.steps.length, 0, '全废止或 D 级候选不得生成步骤草稿');
  assert.ok(refusalDraft.lead.includes('暂未检索到可核验的公开条文'), '全废止或 D 级候选必须回退至诚实拒答导语');

  // 3. formatAnswerCitationMarkdown：对校名、议题、步骤标题与出处标题执行本地隐私脱敏
  const citeMd = formatAnswerCitationMarkdown({
    query: '转专业咨询 13812345678',
    school: '湖南文理学院 13900001111',
    topicLabel: '转专业 13700002222',
    leadText: '详见教务处办法。',
    steps: [{ title: '联系 13600003333 提交材料', detail: '教务系统填报' }],
    evidenceList: [{ school: '湖南文理学院', title: '教务处通知 13500004444', source_url: TEST_SOURCE_URL }]
  });
  for (const num of ['13812345678', '13900001111', '13700002222', '13600003333', '13500004444']) {
    assert.ok(!citeMd.includes(num), `formatAnswerCitationMarkdown 不得泄露敏感号段 ${num}`);
  }
});

test('271. A线静态护栏：handbook-db 关键词清洗与缓存对象校验、ai-answer 依据过滤与脱敏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-db.js'), 'utf8');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  const ahSrc = fs.readFileSync(path.join(rootDir, 'src/lib/answer-helpers.js'), 'utf8');
  assert.ok(dbSrc.includes('Array.isArray(raw) || !raw.quick || typeof raw.quick !== \'object\''), 'handbook-db.js applyQuickStatsCache 必须校验纯对象缓存结构');
  assert.ok(dbSrc.includes("replace(/[,()*%\\\\]/g, '')") && dbSrc.includes("if (orParts.length) params.set('or'"), 'handbook-db.js fetchHandbookPage 必须清洗 PostgREST 保留字符');
  assert.ok(aiSrc.includes('const activeRows = (Array.isArray(matchedRows) ? matchedRows : []).filter') && aiSrc.includes('const safeBg = maskText('), 'ai-answer.js fetchAiEnhancement 必须剔除废止/D级依据并对背景信息脱敏');
  assert.ok(ahSrc.includes("reason: 'fabricated-url'") && ahSrc.includes('extractUrlsFromText'), 'answer-helpers.js 必须内置 AI 防幻觉链接防火墙');
});

test('272. B线运行时：毕业审计零收录诚实拒判、红线逆转路径推演与双校雷达/打印脱敏护栏', () => {
  const zeroReport = runGraduationAudit({ school: '未收录测试大学', profile: DEFAULT_STUDENT_PROFILE, schoolRows: [] });
  assert.equal(zeroReport.overallLevel, 'unverified', '6 维全部未收录时 overallLevel 必须为 unverified 而非 pass');
  assert.ok(zeroReport.overallLabel.includes('诚实拒判'), '零收录总体研判必须显式提示诚实拒判');

  const partialReport = runGraduationAudit({
    school: '部分收录测试大学',
    profile: STUDENT_AUDIT_PRESETS[0].profile,
    schoolRows: [{ school: '部分收录测试大学', title: '学位授予绩点办法', answer: '平均学分绩点不低于 2.0 授予学士学位。', source_url: TEST_SOURCE_URL }]
  });
  assert.equal(partialReport.overallLevel, 'warn', '存在未核验维度时不得给出 6 维全面稳妥 pass 结论');
  assert.ok(partialReport.overallLabel.includes('待核实官网'));

  const riskRows = [
    { school: '测试大学', title: '学位授予绩点', answer: '平均学分绩点不低于 2.0。', source_url: TEST_SOURCE_URL },
    { school: '测试大学', title: '学业警告挂科规定', answer: '累计不及格 10 学分给予学业警告。', source_url: TEST_SOURCE_URL },
    { school: '测试大学', title: '体质健康测试要求', answer: '体测成绩低于 50 分按结业处理。', source_url: TEST_SOURCE_URL },
    { school: '测试大学', title: '毕业论文查重办法', answer: '毕业论文文字复制比不得超过 20%。', source_url: TEST_SOURCE_URL }
  ];
  const riskReport = runGraduationAudit({
    school: '测试大学',
    profile: { grade: '大四', gpa: 1.9, rankPct: 55, failedCredits: 10, cet4: 450, cet6: 400, peScore: 46, thesisDupPct: 26, hasDisciplineRecord: false },
    schoolRows: riskRows
  });
  const rem = computeGraduationRemediationPlan(riskReport, riskRows);
  assert.equal(rem.hasGap, true);
  assert.ok(rem.steps.length >= 4, '存在多项红线时应输出定量逆转步骤');
  assert.ok(rem.projectedGradScore > riskReport.graduationScore && rem.gradScoreGain >= 40, '完成逆转方案后毕业稳妥度应显著提升');
  assert.equal(rem.projectedProfile.failedCredits, 0);
  assert.ok(rem.projectedProfile.gpa >= 2.35 && rem.projectedProfile.peScore >= 60 && rem.projectedProfile.thesisDupPct <= 15);

  const tamperedReport = {
    ...riskReport,
    school: '测试大学 13812345678',
    items: riskReport.items.map((it, idx) => (idx === 0 ? { ...it, sourceUrl: 'java' + 'script:alert(1)' } : it))
  };
  const md = formatGraduationAuditMarkdown(tamperedReport);
  const html = formatGraduationAuditPrintHtml(tamperedReport);
  assert.ok(md.includes('红线逆转路径与提分预测') && html.includes('红线逆转路径'), '导出体检单与打印页必须内嵌红线逆转路径');
  assert.ok(!md.includes('13812345678') && !html.includes('13812345678'), '毕业审计导出必须对校名执行本地脱敏');
  assert.ok(!md.includes('javascript:alert(1)') && !html.includes('javascript:alert(1)'), '毕业审计导出必须拦截非 http(s) 链接');

  const radarMd = formatRadarMarkdownReport('甲校 13812345678', '乙校 13900001111', [], []);
  assert.ok(!radarMd.includes('13812345678') && !radarMd.includes('13900001111'), '双校雷达简报必须对校名执行本地隐私脱敏');
});

test('273. B线静态护栏：毕业审计弹窗逆转预演卡片与空报告保护、双校雷达卸载定时清理', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const gaModalSrc = fs.readFileSync(path.join(rootDir, 'src/components/graduation-audit-modal.js'), 'utf8');
  const radarSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-radar.js'), 'utf8');
  assert.ok(gaModalSrc.includes('computeGraduationRemediationPlan') && gaModalSrc.includes('id="gaRemediationCard"') && gaModalSrc.includes('id="gaApplyRemediationBtn"'), 'graduation-audit-modal.js 必须挂载红线逆转路径卡片与一键预演按钮');
  assert.ok(gaModalSrc.includes('if (!latestReport) return;') && gaModalSrc.includes("report.overallLevel === 'unverified' ? 'grade-c'"), 'graduation-audit-modal.js 必须具备空报告导出保护与 unverified 徽章样式');
  assert.ok(radarSrc.includes('let passportTimer = null;') && radarSrc.includes('clearTimeout(passportTimer)'), 'school-radar.js 卸载清理必须释放 passportTimer 防止事件泄漏');
});

test('274. A线运行时：高频日常短语防误触串校、冲突地图/手册/时间轴废止与D级过滤、跨年数值阈值变更雷达', () => {
  // 1. detectSchools 封堵「其中大部分」「刚上大一」「人大家」误触中山大学/上海大学/人民大学
  assert.deepEqual(detectSchools('其中大部分同学关心宿舍几点断电').schools, [], '「其中大部分」不得误识别为中山大学');
  assert.deepEqual(detectSchools('刚上大一可以申请转专业吗').schools, [], '「刚上大一」不得误识别为上海大学');
  assert.deepEqual(detectSchools('人大家都说四级很重要').schools, [], '「人大家」不得误识别为中国人民大学');
  assert.deepEqual(detectSchools('中山大学和上海大学转专业对比').schools, ['中山大学', '上海大学'], '全称提及仍应准确命中');

  // 2. classifyStances & summarizeHandbookCategories 剔除 null / superseded_by / D 级行
  const stRes = classifyStances([
    null,
    { school: '甲校', city: '北京', answer: '23:00 断电', effectiveGrade: 'A', superseded_by: 'new-1' },
    { school: '乙校', city: '上海', answer: '23:30 断电', effectiveGrade: 'D' },
    { school: '丙校', city: '长沙', answer: '24:00 不断电', effectiveGrade: 'A', superseded_by: null }
  ], '宿舍断电');
  assert.equal(stRes.points.length, 1, 'classifyStances 必须剔除 null、superseded_by 与 D 级条目');
  assert.equal(stRes.points[0].school, '丙校');

  const cats = summarizeHandbookCategories([
    null,
    { category: '宿舍生活', superseded_by: 'new-1' },
    { category: '宿舍生活', superseded_by: null }
  ]);
  assert.deepEqual(cats, [['宿舍生活', 1]], 'summarizeHandbookCategories 必须剔除 null 与 superseded_by 废弃行');

  // 3. buildTimelineYearNodes & buildSingleSchoolTimelineNodes 剔除废弃/D 级行并拦截非 http(s) 链接
  const badProto = 'java' + 'script:alert(1)';
  const yrNodes = buildTimelineYearNodes([
    { school: '甲校', source_date: '2025-09-01', effectiveGrade: 'A', source_url: TEST_SOURCE_URL, superseded_by: 'new-1' },
    { school: '乙校', source_date: '2025-10-01', effectiveGrade: 'D', source_url: TEST_SOURCE_URL },
    { school: '丙校', source_date: '2026-03-01', effectiveGrade: 'A', source_url: badProto }
  ]);
  assert.deepEqual(yrNodes.years, ['2026'], 'buildTimelineYearNodes 必须剔除 superseded_by 与 D 级行');
  assert.equal(yrNodes.nodes[0].sourceUrl, '', 'buildTimelineYearNodes 必须拦截非 http(s) 协议链接');
  const singleNodes = buildSingleSchoolTimelineNodes([null, { school: '丙校', source_date: '2026-03-01', effectiveGrade: 'A', source_url: badProto }]);
  assert.equal(singleNodes.length, 1);
  assert.equal(singleNodes[0].sourceUrl, '', 'buildSingleSchoolTimelineNodes 必须容错 null 并拦截非 http(s) 链接');

  // 4. extractNumericPolicyDeltas & computeClauseSentenceDiff 跨年核心数值阈值变更雷达
  const diff = computeClauseSentenceDiff(
    '2024版：宿舍23:00断电，限电800W，转专业绩点不低于2.0，毕业论文查重不超过20%。',
    '2026版：宿舍23:30断电，限电1.2千瓦，转专业绩点不低于2.5，毕业论文查重不超过15%。'
  );
  assert.equal(diff.numericDeltas.length, 4, '跨年条文应精准检出 4 项核心数值阈值变更');
  assert.ok(diff.numericDeltas.some(d => d.key === 'gpa' && d.direction === 'raised' && d.after === '2.5'));
  assert.ok(diff.numericDeltas.some(d => d.key === 'power' && d.before === '800W' && d.after === '1200W'));
  assert.ok(diff.numericDeltas.some(d => d.key === 'pct' && d.direction === 'lowered' && d.after === '15%'));
  assert.ok(diff.numericDeltas.some(d => d.key === 'clock' && d.before === '23:00' && d.after === '23:30'));
  assert.equal(extractNumericPolicyDeltas('绩点不低于2.0', '绩点不低于2.0').length, 0, '数值未变化时不得误报变更');
});

test('275. A线静态护栏：school-mention 高频词拦截、handbook-search 废弃过滤与 handbook-analytics 数值阈值雷达', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const smSrc = fs.readFileSync(path.join(rootDir, 'src/lib/school-mention.js'), 'utf8');
  const hsSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-search.js'), 'utf8');
  const haSrc = fs.readFileSync(path.join(rootDir, 'src/lib/handbook-analytics.js'), 'utf8');
  assert.ok(smSrc.includes('部约概多半') && smSrc.includes('一二三四'), 'school-mention.js 必须封堵其中大部分与刚上大一误触');
  assert.ok(hsSrc.includes("if (!row || row.superseded_by || String(row.effectiveGrade || row.grade || '').toUpperCase() === 'D') return;"), 'handbook-search.js classifyStances 必须过滤废弃与 D 级行');
  assert.ok(haSrc.includes('export function extractNumericPolicyDeltas') && haSrc.includes('safeTimelineHttpUrl'), 'handbook-analytics.js 必须导出数值阈值变更雷达并校验时间轴外链协议');
});

test('276. B线运行时：照妖镜14条高危规则/时钟与5.0绩点数值对照/校准回复脱敏与非http拦截、驾驶舱空白校名兜底', () => {
  // 1. 照妖镜新增毕业论文查重、宿舍断电夜归规则及 kW 功率规则
  assert.ok(detectClaimConflict('毕业论文查重 40% 也能随便过，不用担心盲审', '本科毕业论文文字复制比不得超过 20%，超线取消答辩资格').some(r => r.includes('查重')));
  assert.ok(detectClaimConflict('本校宿舍通宵不断电且晚归不登记', '本科生宿舍 23:00 断电熄灯，晚归须登记通报').some(r => r.includes('断电/门禁')));
  assert.ok(detectClaimConflict('寝室允许使用 1.5 千瓦电器', '宿舍严禁使用违章电器与大功率设备').some(r => r.includes('功率/电器')));

  // 2. findFirstNumericDiff 支持时钟节点对照与 5.0 绩点制
  assert.deepEqual(findFirstNumericDiff('宿舍 24:00 断电', '宿舍 23:00 断电熄灯'), { claimed: '24:00', official: '23:00' });
  assert.deepEqual(findFirstNumericDiff('转专业要求绩点 5.0', '转专业要求绩点 3.5'), { claimed: '绩点 5.0', official: '绩点 3.5' });

  // 3. buildCalibratedReply / buildFactCheckRumorQuickCard / formatFactCheckMarkdownReport 脱敏与非 http(s) 拦截
  const badProto = 'java' + 'script:alert(1)';
  const tamperedFc = {
    targetSchool: '测试大学 13812345678',
    trustScore: 20,
    headline: '拦下 1 处冲突',
    counts: { total: 1, verified: 0, conflict: 1, crossSchool: 0, unverified: 0 },
    items: [{
      status: 'conflict',
      label: '与本校官网冲突',
      claim: '联系 13900001111 宿舍通宵不断电',
      reason: '宿舍断电冲突',
      officialQuote: '23:00 断电，值班电话 13700002222',
      officialSchool: '测试大学 13600003333',
      officialDomain: 'jwc.test.edu.cn',
      officialUrl: badProto,
      officialDate: '2026-09-01'
    }]
  };
  const cal = buildCalibratedReply(tamperedFc);
  assert.equal(cal.citationCount, 0, '非 http(s) 链接不得计入校准回复引用数');
  for (const leak of ['13812345678', '13900001111', '13700002222', '13600003333', badProto]) {
    assert.ok(!cal.text.includes(leak), `buildCalibratedReply 不得泄露 ${leak}`);
  }
  const qc = buildFactCheckRumorQuickCard(tamperedFc);
  const md = formatFactCheckMarkdownReport(tamperedFc);
  assert.ok(!qc.includes(badProto) && !md.includes(badProto), '辟谣短卡与核查报告必须拦截非 http(s) 链接');
  assert.ok(!md.includes('13600003333'), '核查报告出处校名必须执行本地隐私脱敏');

  // 4. buildDecisionCockpitSummary 空白校名正确回退默认校名
  const cockpitBlank = buildDecisionCockpitSummary({ school: '   ' });
  assert.equal(cockpitBlank.school, '湖南文理学院', '空白校名必须回退为默认校名而非空字符串');
});

test('277. B线静态护栏：决策驾驶舱日历透传校名、异步卸载竞态守卫与简报文件名脱敏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dcSrc = fs.readFileSync(path.join(rootDir, 'src/components/decision-cockpit.js'), 'utf8');
  assert.ok(dcSrc.includes("openPolicyCalendarDialog({ initialSchool: appState.school || '' })"), 'decision-cockpit.js 日历入口必须透传当前校名');
  assert.ok((dcSrc.match(/if \(disposed \|\| !host\.isConnected\) return;/g) || []).length >= 5, 'decision-cockpit.js 所有动态弹窗加载后均须校验卸载竞态');
  assert.ok(dcSrc.includes('maskSensitiveInput(summary.school)'), 'decision-cockpit.js 导出简报文件名必须对校名执行脱敏');
});

test('278. A线运行时：三重反幻觉数值阈值防火墙、密码/护照/工号/点分手机号脱敏、速览与跨校校名脱敏及高频词防误判', () => {
  // 1. text-signals.js 密码、护照、工号标签保留与点分手机号脱敏
  const piiText = '老师工号：T20240088，教务系统密码：Pass2026!，护照号：EA1234567，备用手机号138.1234.5678';
  const maskedPii = maskSensitiveStandalone(piiText);
  assert.ok(maskedPii.includes('工号：[工号已隐藏]'), '工号脱敏应保留工号标签而不误写为学号');
  assert.ok(!maskedPii.includes('Pass2026!') && maskedPii.includes('[密码已隐藏]'), '教务密码必须被本地脱敏拦截');
  assert.ok(!maskedPii.includes('EA1234567') && maskedPii.includes('[证件号已隐藏]'), '护照号必须被本地脱敏拦截');
  assert.ok(!maskedPii.includes('138.1234.5678') && maskedPii.includes('[手机号已隐藏]'), '点分隔手机号必须被本地脱敏拦截');

  // 2. school-mention.js 封堵压力山大、上大课、重大调整与广大新生误判
  for (const phrase of ['期末压力山大怎么去心理中心', '明天上午要上大课能请假吗', '教务处发布重大调整与重大通知', '面向广大新生与广大考生的说明']) {
    const hit = detectSchools(phrase);
    assert.equal(hit.schools.length, 0, `日常口语「${phrase}」不得误判高校，实际命中：${hit.schools.join(',')}`);
  }

  // 3. extractAnswerKeyBadges 与跨校对比摘要/导出校名脱敏
  const badges = extractAnswerKeyBadges({ title: '缓考申请', answer: '截止时间：9月10日前联系13812345678教务处提交申请表' }, '教务密码：Abc12345');
  assert.ok(badges.every(b => !b.value.includes('13812345678') && !b.value.includes('Abc12345')), '速览徽章不得泄露手机号或密码');
  const cmpItems = [
    { school: '测试大学 13900001111', row: { school: '测试大学', answer: '绩点不低于 3.0，教务处受理。', effectiveGrade: 'A', source_url: TEST_SOURCE_URL } },
    { school: '留白学院 13700002222', row: null }
  ];
  const cmpSum = summarizeMultiSchoolConsensus(cmpItems);
  const cmpMd = formatMultiSchoolCompareMarkdown({ query: '对比测试', topicLabel: '转专业', items: cmpItems });
  assert.ok(!cmpSum.summaryText.includes('13900001111') && !cmpSum.summaryText.includes('13700002222'), '跨校速览不得泄露校名夹带手机号');
  assert.ok(!cmpMd.includes('13900001111') && !cmpMd.includes('13700002222'), '跨校导出 Markdown 不得泄露校名夹带手机号');

  // 4. 三重反幻觉防火墙：关键数值阈值零编造核验 + 等价单位归一化零误拦
  const evRows = [{
    school: '湖南文理学院',
    title: '转专业与宿舍管理规定',
    answer: '转专业要求绩点不低于 3.0，限额前 20%，宿舍限功率 0.8kW，23:00 断电，六级需达到 425 分。',
    effectiveGrade: 'A',
    source_url: TEST_SOURCE_URL
  }];
  const thMap = extractCriticalThresholds(evRows[0].answer);
  assert.ok(thMap.has('gpa:3.00') && thMap.has('power:800W') && thMap.has('pct:20.0%') && thMap.has('time:23:00') && thMap.has('score:425.0'), 'extractCriticalThresholds 应精准归一化 5 类门槛数值');

  const okEquiv = validateAiEnhancementAgainstEvidence({
    ok: true,
    lead: '绩点需达到 3.00 且前 20%，宿舍限功率 800W、23：00 断电。',
    steps: [{ title: '外语与门槛', detail: '六级成绩达到 425 分即可。', grade: 'A' }]
  }, evRows, { activeSchool: '湖南文理学院' });
  assert.equal(okEquiv.ok, true, '等价单位归一化（0.8kW==800W / 3.0==3.00 / 23:00）应零误拦放行');

  const blockedMetric = validateAiEnhancementAgainstEvidence({
    ok: true,
    lead: '一般要求 GPA 3.5 以上且排名前 10%。',
    steps: [{ title: '宿舍规则', detail: '宿舍限功率 1200W，23:30 断电。', grade: 'B' }]
  }, evRows, { activeSchool: '湖南文理学院' });
  assert.equal(blockedMetric.ok, false, 'AI 编造官网未提及的门槛数值必须被拦截');
  assert.equal(blockedMetric.reason, 'fabricated-metric', '拦截原因应标记为 fabricated-metric');
  assert.ok(blockedMetric.fabricatedMetrics.length >= 4, '应返回全部被拦截的编造门槛数值清单');
});

test('279. A线静态护栏：ai-answer 作废与D级过滤、批注图与历史脱敏、6处动态import竞态守卫及三重核验角标', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const aiSrc = fs.readFileSync(path.join(rootDir, 'src/components/ai-answer.js'), 'utf8');
  assert.ok(aiSrc.includes('const safeQ = maskSensitiveInput(String(q || \'\'));'), 'saveArchiveRecord 必须对落盘提问执行本地脱敏');
  assert.ok(aiSrc.includes("matched = (Array.isArray(matched) ? matched : []).filter(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');"), 'executeAnswer 必须统一过滤作废与 D 级条文防穿透');
  assert.ok((aiSrc.match(/if \(clickSeq !== activeRequestSeq \|\| !container\.isConnected\) return;/g) || []).length >= 6, 'ai-answer.js 所有 6 处动态 import 按钮回调均须校验切题与卸载竞态');
  assert.ok(aiSrc.includes('已过防串校、链接与数值三重核验'), 'ai-answer.js 必须透出防串校、链接与数值三重核验角标');
});

test('280. C线运行时：PDF防串校书签与外链校验、课表A4批注本打印HTML及ICS/Markdown校名脱敏', () => {
  // 1. filterFreshmanPackBookmarks 严格防串校过滤外校书签
  const bms = [
    { id: '1', school: '清华大学', title: '转专业', note: '清华批注' },
    { id: '2', school: '北京大学', title: '宿舍断电', note: '外校书签不得混入' },
    { id: '3', school: '', title: '通用资助指南', note: '通用书签保留' }
  ];
  const kept = filterFreshmanPackBookmarks(bms, '清华大学', 6);
  assert.equal(kept.length, 2, '应仅保留目标校与通用书签');
  assert.ok(!kept.some(b => b.school === '北京大学'), '外校书签严禁混入目标校新生入学包 PDF');

  // 2. buildFreshmanPackMetadata 拦截非 http(s) 脏协议外链
  const badProto = 'java' + 'script:alert(1)';
  const packMeta = buildFreshmanPackMetadata([
    { school: '清华大学', question_no: 1, title: '转专业', answer: '官网公布', grade: 'A', source_url: badProto },
    { school: '清华大学', question_no: 2, title: '四六级', answer: '官网公布', grade: 'A', source_url: TEST_SOURCE_URL }
  ], '清华大学');
  assert.equal(packMeta.linkRatio, 50, '非 http(s) 脏链接不得计入官方外链覆盖率');

  // 3. buildTimetableIcs / formatTimetableMarkdown 校名脱敏
  const sampleCourses = [
    { id: 't1', day: 1, slot: '08:00-09:40', name: '高等数学 <script>alert(1)</script> 13812345678', room: '致远楼 204', weeks: [1, 2] },
    { id: 't2', day: 1, slot: '09:00-10:40', name: '大学英语', room: '外语楼 105', weeks: [1, 2] }
  ];
  const ics = buildTimetableIcs(sampleCourses, { semesterStart: '2026-09-07', school: '测试大学 13900001111' });
  assert.ok(!ics.content.includes('13900001111') && !ics.content.includes('13812345678'), 'ICS 日历名称与课程信息不得泄露手机号');
  const md = formatTimetableMarkdown(sampleCourses, { activeWeek: 'all', school: '测试大学 13900001111' });
  assert.ok(!md.includes('13900001111') && !md.includes('13812345678'), '课表 Markdown 标题与内容不得泄露手机号');

  // 4. formatTimetablePrintHtml A4 批注本横向打印 HTML：冲突告警、XSS 转义与 PII 脱敏
  const printHtml = formatTimetablePrintHtml(sampleCourses, { activeWeek: 'all', school: '测试大学 13900001111' });
  assert.ok(printHtml.includes('@page{size:A4 landscape;') && printHtml.includes('#F7F6F2') && printHtml.includes('#C23B22'), '课表打印页应延续暖纸与朱砂红 A4 横向批注本样式');
  assert.ok(printHtml.includes('时间冲突预警') && printHtml.includes('is-conflict'), '课表打印页应高亮冲突课程并展示预警栏');
  assert.ok(!printHtml.includes('<script>alert(1)</script>') && printHtml.includes('&lt;script&gt;'), '课表打印页必须对课程名执行 XSS 转义');
  assert.ok(!printHtml.includes('13900001111') && !printHtml.includes('13812345678'), '课表打印页必须对校名与课程名执行本地脱敏');
});

test('281. C线静态护栏：discover 卸载守卫与校名透传、timetable 脏JSON过滤与安全Blob打印、pdf-export 全文脱敏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const discSrc = fs.readFileSync(path.join(rootDir, 'src/pages/discover.js'), 'utf8');
  const ttSrc = fs.readFileSync(path.join(rootDir, 'src/pages/timetable.js'), 'utf8');
  const pdfSrc = fs.readFileSync(path.join(rootDir, 'src/lib/pdf-export.js'), 'utf8');
  assert.ok((discSrc.match(/if \(!host\.isConnected\) return;/g) || []).length >= 4, 'discover.js 4 处动态弹窗加载后均须校验卸载竞态');
  assert.ok(discSrc.includes("openGraduationAuditDialog({ initialSchool: appState.school || '' })") && discSrc.includes("openPolicyCalendarDialog({ initialSchool: appState.school || '' })"), 'discover.js 决策弹窗必须透传当前校名');
  assert.ok(ttSrc.includes('ttPrintHtmlBtn') && ttSrc.includes('tryNativePrintHtml') && !ttSrc.includes('document.write'), 'timetable.js 必须接入 A4 打印入口且零 document.write');
  assert.ok(ttSrc.includes("String(raw.name || '').trim()") && ttSrc.includes("openPolicyCalendarDialog({ initialSchool: appState.school || '' })"), 'timetable.js 必须过滤脏 JSON 课程项并透传日历校名');
  assert.ok(pdfSrc.includes('filterFreshmanPackBookmarks(listBookmarks(), targetSchool, 6)') && pdfSrc.includes('safePdfHttpUrl'), 'pdf-export.js 必须接入防串校书签过滤与安全外链协议校验');
});

test('282. C线运行时：校园寝室门牌精准脱敏、社区筛选Markdown摘要导出及手册导出D级过滤', () => {
  // 1. maskCampusDormAddress 精准脱敏寝室门牌且不误杀教学楼与年份
  const dormSample = '有问题找 13800138000 或去 5 栋 402、东区 3 舍 512 室、C2栋-601室找我';
  const dormMasked = maskCampusDormAddress(dormSample);
  assert.ok(!dormMasked.includes('402') && !dormMasked.includes('512') && !dormMasked.includes('601'), '寝室门牌应全部被脱敏');
  assert.ok(countMaskedPrivacyHits(dormSample, maskSensitiveStandalone(dormMasked)) >= 4, 'countMaskedPrivacyHits 应完整计入手机号与寝室门牌脱敏次数');
  const safeClassroom = '明早去致远楼 204 上高数课，2026年9月1日截止';
  assert.equal(maskCampusDormAddress(safeClassroom), safeClassroom, '不得误杀普通教学楼教室与年份');

  // 2. formatCommunityFeedMarkdown 脱敏导出与空态兜底
  const emptyFeedMd = formatCommunityFeedMarkdown([], { scopeSchool: '测试大学 13900001111' });
  assert.ok(emptyFeedMd.includes('暂无动态') && !emptyFeedMd.includes('13900001111'), '空社区导出应如实提示且脱敏校名');
  const feedMd = formatCommunityFeedMarkdown([{
    _kind: 'guide',
    school: '湖南文理学院 13800002222',
    title: '转专业避坑 5 栋 402 学长分享',
    body: '有问题加微信 wx_test9988 或去东区 3 舍 512 室领资料',
    verified: 12,
    replyCount: 3
  }], { scopeSchool: '湖南文理学院', activeKind: 'guide', keyword: '转专业' });
  assert.ok(feedMd.includes('[经验]') && feedMd.includes('有用 12 · 回复 3'), '社区导出应包含分类与互动统计');
  assert.ok(!feedMd.includes('13800002222') && !feedMd.includes('wx_test9988') && !feedMd.includes('402') && !feedMd.includes('512'), '社区导出必须自动脱敏手机号、微信号与寝室门牌');

  // 3. formatHandbookSliceMarkdown 过滤 D 级低可信条文并脱敏校名
  const hbMd = formatHandbookSliceMarkdown([
    { school: '测试大学', title: '有效转专业规定', answer: '绩点不低于 3.0', grade: 'A', source_url: TEST_SOURCE_URL },
    { school: '测试大学', title: '低可信传言条文', answer: '道听途说', grade: 'D', source_url: '' }
  ], { school: '测试大学 13700003333' });
  assert.ok(hbMd.includes('有效转专业规定') && !hbMd.includes('低可信传言条文'), '政策手册导出必须过滤 D 级条文');
  assert.ok(!hbMd.includes('13700003333'), '政策手册导出标题校名必须执行本地脱敏');
});

test('283. C线静态护栏：community-views 复制摘要/门牌脱敏/卸载守卫与 handbook 5处弹窗竞态守卫', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cvSrc = fs.readFileSync(path.join(rootDir, 'src/pages/community-views.js'), 'utf8');
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  assert.ok(cvSrc.includes('forumCopyMdBtn') && cvSrc.includes('formatCommunityFeedMarkdown('), 'community-views.js 必须接入社区 Markdown 一键复制入口');
  assert.ok(cvSrc.includes('maskCampusDormAddress(baseClean)') && cvSrc.includes('school: maskSensitiveInput(schoolEl.value.trim())'), 'community-views.js 必须落地寝室门牌脱敏与草稿校名脱敏');
  assert.ok((cvSrc.match(/if \(!host\.isConnected\) return;/g) || []).length >= 4, 'community-views.js 动态弹窗与点赞回调均须校验卸载竞态');
  assert.ok((hbSrc.match(/if \(disposed \|\| !host\.isConnected\) return;/g) || []).length >= 5, 'handbook.js 5 处动态弹窗回调均须校验卸载竞态');
  assert.ok(hbSrc.includes("const scope = maskSensitiveInput(appState.school || '全国高校');"), 'handbook.js 导出文件名校名必须执行本地脱敏');
});

test('284. B线运行时护栏：screenSchoolsByPolicy minMatch=0 与 D 级过滤、Markdown 脱敏及 A4 打印选校单', () => {
  const rows = [
    { school: '星海大学', city: '长沙', title: '转专业办法', answer: '严禁转专业，仅限前 3%。', grade: 'A', source_url: TEST_SOURCE_URL },
    { school: '星海大学', city: '长沙', title: '低可信传言', answer: '允许零门槛转专业', grade: 'D', source_url: '' },
    { school: '蓝湾大学 13800138000', city: '上海', title: '转专业办法', answer: '支持零门槛自由转专业，咨询 13900139000。', grade: 'A', source_url: TEST_SOURCE_URL }
  ];
  const outZero = screenSchoolsByPolicy({ allRows: rows, selectedCriteria: ['transfer_flex'], minMatch: 0 });
  assert.equal(outZero.matchedCount, 2, '显式传入 minMatch=0 时不应被强行改写为 1，应保留 0 命中候选校');
  const xinghai = outZero.results.find(r => r.school === '星海大学');
  assert.ok(xinghai && xinghai.total === 1 && xinghai.matchCount === 0, '无 schoolsMeta 时 total 必须剔除 D 级条文且不误判命中');
  const md = formatScreenerMarkdown(outZero.results, ['transfer_flex']);
  assert.ok(!md.includes('13800138000') && !md.includes('13900139000'), 'formatScreenerMarkdown 必须脱敏校名与条文摘录中的手机号');
  const html = formatScreenerPrintHtml([
    {
      school: '<script>x</script>蓝湾大学 13800138000',
      city: '上海',
      compositeScore: 88,
      matchCount: 1,
      totalCriteria: 1,
      linkRatio: 92,
      total: 12,
      details: [
        { id: 'transfer_flex', label: '转专业更宽松', status: 'match', quote: '零门槛转专业 13900139000 <img onerror=1>', sourceUrl: TEST_SOURCE_URL },
        { id: 'dorm_flex', label: '宿舍用电口径温和', status: 'mismatch', quote: '测试危险链接', sourceUrl: 'java' + 'script:alert(1)' }
      ]
    }
  ], ['transfer_flex', 'dorm_flex'], { region: '华东', keyword: '13800138000' });
  assert.ok(html.includes('#F7F6F2') && html.includes('#C23B22') && html.includes('@page'), 'formatScreenerPrintHtml 必须保持暖纸+朱砂红批注本 A4 打印排版');
  assert.ok(!html.includes('<script>x</script>') && !html.includes('<img onerror=1>'), 'formatScreenerPrintHtml 必须严格转义 XSS 载荷');
  assert.ok(!html.includes('13800138000') && !html.includes('13900139000'), 'formatScreenerPrintHtml 必须脱敏校名、关键词与摘录中的敏感号段');
  assert.ok(html.includes(TEST_SOURCE_URL) && !html.includes('java' + 'script:'), 'formatScreenerPrintHtml 仅允许渲染 http(s) 官网链接，阻断危险协议');
});

test('285. B线静态护栏：school-screener A4 打印与卸载守卫、notice-auditor 5 处动态导入竞态与 effectiveRow 护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const scrSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-screener.js'), 'utf8');
  const naSrc = fs.readFileSync(path.join(rootDir, 'src/components/notice-auditor.js'), 'utf8');
  assert.ok(scrSrc.includes('id="scrPrintBtn"') && scrSrc.includes('formatScreenerPrintHtml(') && scrSrc.includes('tryNativePrintHtml('), 'school-screener.js 必须接入打印选校单按钮与原生打印桥接');
  assert.ok(!scrSrc.includes('document.write') && scrSrc.includes("'noopener,noreferrer'"), 'school-screener.js 严禁使用 document.write，须采用安全 Blob URL 新窗口打开');
  assert.ok((scrSrc.match(/if \(!container\.isConnected\) return;/g) || []).length >= 2, 'school-screener.js 深度研报动态导入与重试回调均须校验卸载竞态');
  assert.ok((naSrc.match(/if \(!dlg\.isConnected\) return;/g) || []).length >= 5, 'notice-auditor.js 5 处动态 import() 按钮回调均须校验 dlg.isConnected 卸载竞态');
  assert.ok(naSrc.includes('{ sourceUrl: safeSourceUrl }') && naSrc.includes('matchedRow: effectiveRow') && naSrc.includes('row: effectiveRow'), 'notice-auditor.js 导出与联动下游必须使用 effectiveRow 与 safeSourceUrl，阻断过期/非法条文透传');
  assert.ok(naSrc.includes('maskSensitiveInput(parsed.school || targetSchool'), 'notice-auditor.js 导出文件名与卡图标题须对校名执行本地脱敏');
});

test('286. A线运行时护栏：verifyCrossSources 禁 D 级误升 A 与 URL 归一、完整度评级兼容及政策演变金额/红线/口径反转检测', () => {
  const rowC = { school: '测试大学', grade: 'C', source_url: `${TEST_SOURCE_URL.toUpperCase()}` };
  const peers = [
    { school: '测试大学', grade: 'D', source_url: `${TEST_SOURCE_URL}rumor1 ${TEST_SOURCE_URL}rumor2`, source_type: '匿名贴吧；非官方群聊；传言整理' },
    { school: '测试大学', grade: 'B', source_url: TEST_SOURCE_URL.replace('https://', 'http://').replace(/\/+$/, '') }
  ];
  const resC = verifyCrossSources(rowC, peers);
  assert.equal(resC.upgraded, false, 'D 级传言行与大小写/协议重复 URL 不得将 C 级条文误升为 A 级');
  assert.equal(resC.effectiveGrade, 'C', '未满 3 个独立有效来源时必须保持原 C 级');
  assert.equal(resC.uniqueSources, 1, '同一链接的 http/https 与大小写/尾斜杠变体必须去重为 1 个来源');

  const comp = computeSchoolCompleteness([
    { school: '测试大学', city: '长沙', grade: 'A', source_url: TEST_SOURCE_URL },
    { school: '测试大学', city: '长沙', grade: 'B', source_url: '' }
  ]);
  assert.equal(comp[0].aCount, 1, '未水合 effectiveGrade 的原始 grade=A 行不得误计入 dCount');
  assert.equal(comp[0].dCount, 0, '合法 A/B 级行不应产生误计 dCount');

  const topicCounts = countSchoolsByTopic([
    { school: '测试大学', question_no: 44, grade: 'A' },
    { school: '传言大学', question_no: 44, grade: 'D' }
  ]);
  assert.equal(topicCounts.get(44), 1, 'countSchoolsByTopic 必须剔除 D 级低可信行');

  const deltas = extractNumericPolicyDeltas(
    '国家奖学金标准为 8000 元，挂科不超过 2 门，申诉须在 10 个工作日内提交。',
    '国家奖学金标准提高至 10000 元，挂科不超过 1 门，申诉须在 5 个工作日内提交。'
  );
  assert.ok(deltas.some(d => d.key === 'money' && d.direction === 'raised'), '必须识别金额/奖助标准上调变化');
  assert.ok(deltas.some(d => d.key === 'fail_limit' && d.direction === 'lowered'), '必须识别挂科红线收紧变化');
  assert.ok(deltas.some(d => d.key === 'days' && d.direction === 'lowered'), '必须识别办理/申诉时限缩短变化');

  const relaxed = detectPolicyStanceShift('大一新生严禁转专业，不得申请转出。', '本科生零门槛自由转专业，不限制转出。');
  const tightened = detectPolicyStanceShift('支持放宽申请并允许大一报考四六级。', '大一新生严禁报考四六级，违者取消资格。');
  assert.equal(relaxed[0]?.direction, 'relaxed', '必须识别政策由严禁转为零门槛放宽的口径反转');
  assert.equal(tightened[0]?.direction, 'tightened', '必须识别政策由放宽转为严禁的口径收紧');
  const diff = computeClauseSentenceDiff('大一新生严禁转专业。', '本科生零门槛自由转专业。');
  assert.equal(diff.stanceShifts[0]?.direction, 'relaxed', 'computeClauseSentenceDiff 必须附带 stanceShifts 口径反转信号');
});

test('287. A线运行时护栏：scoreSearchPool 防串校/防 D 级纵深过滤与原始评级筛选兼容', () => {
  const pool = [
    { school: '甲校', title: '转专业办法', answer: '甲校支持零门槛转专业', grade: 'A', trustScore: 90 },
    { school: '乙校', title: '转专业办法', answer: '乙校严禁转专业', grade: 'A', trustScore: 95 },
    { school: '甲校', title: '转专业办法传言', answer: '甲校转专业传言', grade: 'D', trustScore: 99 }
  ];
  const hits = scoreSearchPool(pool, '转专业', { school: '甲校', limit: 10 });
  assert.equal(hits.length, 1, 'scoreSearchPool 指定 school 时必须纵深过滤外校与 D 级条文');
  assert.equal(hits[0].school, '甲校', '命中结果不得出现外校串校');
  const emptyHits = scoreSearchPool(pool, '', { school: '甲校', limit: 10 });
  assert.equal(emptyHits.length, 1, '空查询路径下同样不得泄露外校或 D 级条文');

  const ab = applyNaturalFilters([{ grade: 'A' }, { grade: 'C' }], { gradeABOnly: true });
  assert.equal(ab.length, 1, 'applyNaturalFilters 的 gradeABOnly 必须兼容原始 grade 字段');
  const pts = filterConflictPoints([{ bucket: 'a', city: '长沙', row: { grade: 'A' } }], { studioFilters: { grade: 'A' } });
  assert.equal(pts.length, 1, 'filterConflictPoints 的评级过滤必须兼容原始 grade 字段');
  const cats = summarizeHandbookCategories([{ category: '教务', grade: 'A' }, { category: '传言', grade: 'D' }]);
  assert.equal(cats.length, 1, 'summarizeHandbookCategories 必须剔除 D 级条文');
});

test('288. B线运行时护栏：照妖镜门数/工作日/学分数值对照、奖助互斥与旷课红线规则及 A4 朱砂辟谣卷', () => {
  const dCourse = findFirstNumericDiff('听说挂科 3 门也能评奖学金', '本科生挂科不超过 1 门方可参评');
  const dDay = findFirstNumericDiff('申诉期限有 30 天', '申诉须在 10 个工作日内提交');
  const dCredit = findFirstNumericDiff('只要修满 100 学分即可毕业', '本科毕业须修满 160 学分');
  assert.ok(dCourse && dCourse.claimed.includes('3') && dCourse.official.includes('1'), 'findFirstNumericDiff 必须识别挂科门数差异');
  assert.ok(dDay && dDay.claimed.includes('30') && dDay.official.includes('10'), 'findFirstNumericDiff 必须跨单位归一化识别 天 vs 个工作日 差异');
  assert.ok(dCredit && dCredit.claimed.includes('100') && dCredit.official.includes('160'), 'findFirstNumericDiff 必须识别学分门槛差异');

  const rAid = detectClaimConflict('国家奖学金和国家励志奖学金可以同时兼得', '国家奖学金与国家励志奖学金不可兼得，须择高申请。');
  const rTruant = detectClaimConflict('旷课不用管也不会处分', '一学期旷课达到一定学时给予警告、严重警告或记过处分，缺课达三分之一取消考试资格。');
  assert.ok(rAid.some(x => x.includes('奖助学金兼得互斥')), 'detectClaimConflict 必须捕获国奖与国励志兼得谣言');
  assert.ok(rTruant.some(x => x.includes('旷课考勤')), 'detectClaimConflict 必须捕获旷课不处分谣言');

  const html = formatFactCheckPrintHtml({
    targetSchool: '<script>x</script>星海大学 13800138000',
    trustScore: 22,
    headline: '拦下 1 处与本校官网冲突的说法 13900139000',
    counts: { total: 2, verified: 0, conflict: 1, crossSchool: 0, unverified: 1 },
    items: [
      {
        status: 'conflict', label: '与本校官网冲突', claim: '国奖和国励志同时兼得 <img onerror=1> 13800138000',
        reason: '奖助学金兼得互斥红线冲突', numericDiff: { claimed: '30 天', official: '10 个工作日' },
        officialSchool: '星海大学', officialDomain: 'jwc.edu.cn', officialUrl: TEST_SOURCE_URL, officialQuote: '不可兼得 13900139000'
      },
      {
        status: 'unverified', label: '暂无本校公开依据', claim: '测试危险协议链接',
        reason: '未找到依据', officialSchool: '星海大学', officialUrl: 'java' + 'script:alert(1)'
      }
    ]
  });
  assert.ok(html.includes('#F7F6F2') && html.includes('#C23B22') && html.includes('@page'), 'formatFactCheckPrintHtml 必须保持暖纸+朱砂红批注本 A4 打印排版');
  assert.ok(!html.includes('<script>x</script>') && !html.includes('<img onerror=1>'), 'formatFactCheckPrintHtml 必须严格转义 XSS 载荷');
  assert.ok(!html.includes('13800138000') && !html.includes('13900139000'), 'formatFactCheckPrintHtml 必须脱敏校名、标题与摘录中的敏感号段');
  assert.ok(html.includes(TEST_SOURCE_URL) && !html.includes('java' + 'script:'), 'formatFactCheckPrintHtml 仅允许渲染 http(s) 官网链接，阻断危险协议');
});

test('289. B线静态护栏：factcheck-arena A4 打印/3 处动态导入竞态与 action-kit 3 处竞态/D 级过滤/脱敏护栏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const fcSrc = fs.readFileSync(path.join(rootDir, 'src/components/factcheck-arena.js'), 'utf8');
  const akSrc = fs.readFileSync(path.join(rootDir, 'src/components/action-kit.js'), 'utf8');
  assert.ok(fcSrc.includes('id="fcPrintBtn"') && fcSrc.includes('formatFactCheckPrintHtml(') && fcSrc.includes('tryNativePrintHtml('), 'factcheck-arena.js 必须接入打印辟谣卷按钮与原生打印桥接');
  assert.ok(!fcSrc.includes('document.write') && fcSrc.includes("'noopener,noreferrer'"), 'factcheck-arena.js 严禁使用 document.write，须采用安全 Blob URL 新窗口打开');
  assert.ok((fcSrc.match(/if \(!dlg\.isConnected\) return;/g) || []).length >= 3, 'factcheck-arena.js 3 处动态 import() 按钮回调均须校验 dlg.isConnected 卸载竞态');
  assert.ok(fcSrc.includes('maskSensitiveInput(report.targetSchool'), 'factcheck-arena.js 导出分享卡与打印标题须对校名执行本地脱敏');
  assert.ok((akSrc.match(/if \(!dlg\.isConnected\) return;/g) || []).length >= 3, 'action-kit.js 3 处动态 import() 按钮回调均须校验 dlg.isConnected 卸载竞态');
  assert.ok(akSrc.includes("String(row.effectiveGrade || row.grade || '').toUpperCase() !== 'D'"), 'action-kit.js 必须过滤 D 级与过期条文出处');
  assert.ok(akSrc.includes('maskSensitiveInput(kit.school)') && akSrc.includes('maskSensitiveInput(String(officialSnippet'), 'action-kit.js 导出文件名与 AI 精修提示词均须执行本地脱敏');
});

test('290. C线运行时护栏：workspace-backup 备份脱敏/D级与废止出处剔除、formatArchiveMarkdown D级过滤与 A4 工作台档案打印', () => {
  const rawBundle = {
    schema: BACKUP_SCHEMA_VERSION,
    exportedAt: '2026-12-23T09:30:00.000Z',
    data: {
      prefs: { school: '星海大学 13800138000', themePref: 'light' },
      bookmarks: [
        {
          id: 'bm-290',
          school: '星海大学 13900139000',
          title: '本科转专业管理办法 <script>x</script> 13800138000',
          answer: '大一下学期可申请转专业，联系 13900139000',
          note: '记得带成绩单 13800138000',
          source_url: TEST_SOURCE_URL
        },
        {
          id: 'bm-bad-url',
          school: '星海大学',
          title: '危险协议测试',
          note: '测试拦截',
          source_url: 'java' + 'script:alert(1)'
        }
      ],
      archive: [
        {
          id: 'arch-290',
          school: '星海大学 13800138000',
          q: '转专业要求是什么 13900139000',
          answer: { lead: '详见教务处 13800138000' },
          evidence: [
            { school: '星海大学 13800138000', title: '现行转专业细则 13900139000', grade: 'A', source_url: TEST_SOURCE_URL },
            { school: '星海大学', title: '已废止旧细则', grade: 'A', superseded_by: 'new-2026', source_url: TEST_SOURCE_URL },
            { school: '星海大学', title: 'D级非官方贴吧传言', grade: 'D', source_url: TEST_SOURCE_URL }
          ]
        }
      ],
      profiles: {
        gradAudit: { school: '星海大学 13800138000', major: '计算机 13900139000' },
        scholarship: { school: '星海大学 13800138000' },
        appealDraft: { school: '星海大学 13800138000', targetOffice: '教务处 13900139000', college: '信息学院', factSummary: '测试', requestedRelief: '复核' }
      }
    }
  };
  const parsed = parseWorkspaceBackupBundle(rawBundle);
  assert.equal(parsed.ok, true, 'parseWorkspaceBackupBundle 应合法解析 wc-workspace-v14 备份');
  const bm = parsed.bundle.data.bookmarks[0];
  const badBm = parsed.bundle.data.bookmarks[1];
  assert.ok(!bm.school.includes('13900139000') && !bm.title.includes('13800138000') && !bm.answer.includes('13900139000'), 'parseWorkspaceBackupBundle 必须对书签 school/title/answer 执行本地脱敏');
  assert.equal(badBm.source_url, '', 'parseWorkspaceBackupBundle 必须阻断非 http(s) 危险协议链接');
  const arch = parsed.bundle.data.archive[0];
  assert.ok(!arch.school.includes('13800138000'), 'parseWorkspaceBackupBundle 必须对历史问答 school 脱敏');
  assert.equal(arch.evidence.length, 1, 'parseWorkspaceBackupBundle 必须剔除 superseded_by 与 D 级历史出处');
  assert.ok(!arch.evidence[0].school.includes('13800138000') && !arch.evidence[0].title.includes('13900139000'), 'parseWorkspaceBackupBundle 必须对历史出处 school/title 脱敏');
  const prof = parsed.bundle.data.profiles;
  assert.ok(!prof.gradAudit.school.includes('13800138000') && !prof.gradAudit.major.includes('13900139000'), 'sanitizeProfilesPayload 必须脱敏 gradAudit.school/major');
  assert.ok(!prof.scholarship.school.includes('13800138000') && !prof.appealDraft.targetOffice.includes('13900139000'), 'sanitizeProfilesPayload 必须脱敏 scholarship/appealDraft 敏感字段');

  const archMd = formatArchiveMarkdown([
    {
      q: '奖学金条件',
      school: '星海大学',
      answer: { lead: '详见规定' },
      evidence: [
        { school: '星海大学 13800138000', title: '现行奖学金办法 13900139000', grade: 'A', source_url: TEST_SOURCE_URL },
        { school: '星海大学', title: 'D级匿名贴子', grade: 'D', source_url: TEST_SOURCE_URL }
      ]
    }
  ]);
  assert.ok(!archMd.includes('D级匿名贴子') && archMd.includes('现行奖学金办法'), 'formatArchiveMarkdown 必须剔除 D 级出处');
  assert.ok(!archMd.includes('13800138000') && !archMd.includes('13900139000'), 'formatArchiveMarkdown 必须脱敏出处 school 与 title');

  const html = formatWorkspaceBackupPrintHtml(rawBundle);
  assert.ok(html.includes('#F7F6F2') && html.includes('#C23B22') && html.includes('@page'), 'formatWorkspaceBackupPrintHtml 必须保持暖纸+朱砂红批注本 A4 打印样式');
  assert.ok(html.includes(BACKUP_SCHEMA_VERSION) && html.includes(TEST_SOURCE_URL), 'formatWorkspaceBackupPrintHtml 必须包含备份协议版本与合法官网链接');
  assert.ok(!html.includes('<script>x</script>') && !html.includes('java' + 'script:'), 'formatWorkspaceBackupPrintHtml 必须转义 XSS 并阻断危险协议');
  assert.ok(!html.includes('13800138000') && !html.includes('13900139000'), 'formatWorkspaceBackupPrintHtml 必须全局脱敏敏感号段');
  assert.ok(!html.includes('已废止旧细则') && !html.includes('D级非官方贴吧传言'), 'formatWorkspaceBackupPrintHtml 必须过滤废止与 D 级出处');
});

test('291. C线静态护栏：me.js A4 工作台打印桥接、零 document.write、异步卸载竞态与快照 D 级过滤', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const meSrc = fs.readFileSync(path.join(rootDir, 'src/pages/me.js'), 'utf8');
  assert.ok(meSrc.includes('id="mePrintWorkspaceBtn"') && meSrc.includes('formatWorkspaceBackupPrintHtml(') && meSrc.includes('tryNativePrintHtml('), 'me.js 必须接入打印工作台档案按钮与原生打印桥接');
  assert.ok(!meSrc.includes('document.write') && meSrc.includes("'noopener,noreferrer'"), 'me.js 严禁使用 document.write，须采用安全 Blob URL 新窗口打开');
  assert.ok((meSrc.match(/if \(!host\.isConnected\) return;/g) || []).length >= 9, 'me.js 所有异步弹窗动态导入、文件读取与打印回调均须校验 host.isConnected 卸载竞态');
  assert.ok(meSrc.includes("String(ev.effectiveGrade || ev.grade || '').toUpperCase() !== 'D'"), 'me.js 历史快照弹窗与 Markdown 导出均须过滤 D 级出处');
});

test('292. C线运行时护栏：pdf-export D级剔除、handbook 政策摘录 A4 打印脱敏/XSS 与 timetable AI 识图脱敏', () => {
  const meta = buildFreshmanPackMetadata([
    { school: '星海大学', question_no: 1, title: '转专业办法', answer: '大一可申请', trust: { grade: 'A' }, source_url: TEST_SOURCE_URL },
    { school: '星海大学', question_no: 2, title: 'D级非官方贴子', answer: '不可信来源', trust: { grade: 'D' }, source_url: TEST_SOURCE_URL },
    { school: '星海大学', question_no: 3, title: '已废止旧规', answer: '旧条款', grade: 'A', superseded_by: 'new-1', source_url: TEST_SOURCE_URL }
  ], '星海大学');
  assert.equal(meta.effectiveCount, 2, 'buildFreshmanPackMetadata effectiveCount 必须排除 superseded_by 条目');
  assert.equal(meta.guideCount, 1, 'buildFreshmanPackMetadata guideCount 必须排除 D 级与 superseded_by 条目');

  const hbMd = formatHandbookSliceMarkdown([
    { school: '星海大学', title: '现行奖学金', answer: '详见官网', trust: { grade: 'A' }, source_url: TEST_SOURCE_URL },
    { school: '星海大学', title: 'D级匿名贴', answer: '应剔除', trust: { grade: 'D' }, source_url: TEST_SOURCE_URL }
  ], { school: '星海大学' });
  assert.ok(hbMd.includes('[A级]') && !hbMd.includes('D级匿名贴'), 'formatHandbookSliceMarkdown 必须识别 trust.grade 并剔除 D 级');

  const hbHtml = formatHandbookSlicePrintHtml([
    { school: '星海大学 13800138000', title: '转专业细则 <script>x</script>', answer: '联系 13900139000', caveat: '需无挂科 13800138000', trust: { grade: 'A' }, source_url: TEST_SOURCE_URL },
    { school: '星海大学', title: 'D级非官方传言', answer: '不应出现', trust: { grade: 'D' }, source_url: TEST_SOURCE_URL },
    { school: '星海大学', title: '危险协议测试', answer: '测试拦截', grade: 'B', source_url: 'java' + 'script:alert(1)' }
  ], { school: '星海大学 13800138000', query: '转专业 13900139000', category: '学籍管理' });
  assert.ok(hbHtml.includes('#F7F6F2') && hbHtml.includes('#C23B22') && hbHtml.includes('@page'), 'formatHandbookSlicePrintHtml 必须保持暖纸+朱砂红批注本 A4 打印排版');
  assert.ok(hbHtml.includes(TEST_SOURCE_URL) && !hbHtml.includes('java' + 'script:'), 'formatHandbookSlicePrintHtml 仅允许渲染 http(s) 链接，阻断危险协议');
  assert.ok(!hbHtml.includes('<script>x</script>') && !hbHtml.includes('D级非官方传言'), 'formatHandbookSlicePrintHtml 必须转义 XSS 并过滤 D 级条文');
  assert.ok(!hbHtml.includes('13800138000') && !hbHtml.includes('13900139000'), 'formatHandbookSlicePrintHtml 必须脱敏所有敏感号段');

  const drafts = buildAiCourseDrafts({ courses: [{ name: '高数 13800138000', day: '周一', slot: '08:00-09:40', room: '致远楼 13900139000', weeks: '1-16', note: '老师电话 13800138000' }] });
  assert.equal(drafts.length, 1);
  assert.ok(!drafts[0].name.includes('13800138000') && !drafts[0].room.includes('13900139000') && !drafts[0].note.includes('13800138000'), 'buildAiCourseDrafts 必须对课程名、教室与备注执行本地脱敏');
});

test('293. C线静态护栏：handbook A4 政策摘录打印/PDF 卸载守卫、pdf-export 封面脱敏与 timetable 4 处弹窗竞态守卫', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const hbSrc = fs.readFileSync(path.join(rootDir, 'src/pages/handbook.js'), 'utf8');
  const pdfSrc = fs.readFileSync(path.join(rootDir, 'src/lib/pdf-export.js'), 'utf8');
  const ttSrc = fs.readFileSync(path.join(rootDir, 'src/pages/timetable.js'), 'utf8');
  assert.ok(hbSrc.includes('id="hbPrintVisibleBtn"') && hbSrc.includes('formatHandbookSlicePrintHtml(') && hbSrc.includes('tryNativePrintHtml('), 'handbook.js 必须接入打印本页条文按钮与原生打印桥接');
  assert.ok(!hbSrc.includes('document.write') && hbSrc.includes("'noopener,noreferrer'"), 'handbook.js 严禁使用 document.write，须采用安全 Blob URL 新窗口打开');
  assert.ok((hbSrc.match(/if \(disposed \|\| !host\.isConnected\) return;/g) || []).length >= 7, 'handbook.js 异步弹窗、打印与 PDF 导出均须校验 disposed || !host.isConnected');
  assert.ok(pdfSrc.includes('wrapChineseLines(ctx, safeSchoolTitle, CONTENT_W)') && pdfSrc.includes('school: safeSchoolTitle'), 'pdf-export.js 封面标题与证据链画布均须使用脱敏后的 safeSchoolTitle');
  assert.ok((ttSrc.match(/if \(!dlg\.isConnected\) return;/g) || []).length >= 3 && ttSrc.includes('if (!dlg.isConnected || activeAc !== ac) return;'), 'timetable.js 打印、JSON 导入与截图识图弹窗均须校验 dlg.isConnected 卸载竞态');
});

test('294. B线运行时护栏：沙盘千瓦解析、trust.grade=D 过滤、反事实拒判、Markdown 脱敏与 A4 批注单打印及雷达 D 级拦截', () => {
  assert.equal(extractPolicyThresholds('宿舍限电 1.2千瓦，禁止违章电器').maxWatts, 1200, '应精准解析中文千瓦功率上限');
  assert.equal(extractPolicyThresholds('限电 0.8kW').maxWatts, 800, '应精准解析小数 kW 功率上限');
  assert.equal(extractPolicyThresholds('限电 600W').maxWatts, 600, '应兼容常规 W 功率上限');

  const bench = computeNationalBenchmark('dorm', [
    { title: '旧传言', answer: '严禁大功率', trust: { grade: 'D' } },
    { title: '现行规定', answer: '限电 800W', trust: { grade: 'A' } }
  ]);
  assert.equal(bench.totalPeers, 1, 'computeNationalBenchmark 必须排除 trust.grade === D 的低可信条文');

  const dRow = { school: '星海大学', title: '宿舍规定', answer: '限电 800W', trust: { grade: 'D' }, source_url: TEST_SOURCE_URL };
  const evalD = evaluateScenario({ scenarioId: 'dorm', school: '星海大学', officialRow: dRow });
  assert.equal(evalD.verdict, 'unknown', 'evaluateScenario 遇到 trust.grade === D 条文必须诚实拒判');
  assert.deepEqual(computeCounterfactualHints({ scenarioId: 'dorm', school: '星海大学', officialRow: dRow }), [], 'computeCounterfactualHints 遇到 D 级条文必须直接返回空数组');
  assert.equal(scorePolicyDimension(dRow).score, 0, 'scorePolicyDimension 必须对 trust.grade === D 条文返回 0 分未收录');

  const okRow = { school: '星海大学 13800138000', title: '宿舍规定 <script>x</script>', answer: '限电 0.8kW，联系 13900139000', trust: { grade: 'A' }, source_url: TEST_SOURCE_URL };
  const res = evaluateScenario({ scenarioId: 'dorm', school: '星海大学 13800138000', userInputs: { appliance: '普通吹风机', wattage: '> 1000W', where: '寝室内插座' }, officialRow: okRow });
  const md = formatSimulatorMarkdownReport(res);
  assert.ok(!md.includes('13800138000') && !md.includes('13900139000'), 'formatSimulatorMarkdownReport 必须脱敏手机号');
  const pk = compareDualSchoolSimulation({ scenarioId: 'dorm', schoolA: '星海大学 13800138000', schoolB: '蓝湾大学 13900139000', rowA: okRow, rowB: { ...okRow, school: '蓝湾大学 13900139000', source_url: 'java' + 'script:alert(1)' } });
  const pkMd = formatDualSchoolSimulationMarkdown(pk);
  assert.ok(!pkMd.includes('13800138000') && !pkMd.includes('13900139000') && !pkMd.includes('java' + 'script:'), 'formatDualSchoolSimulationMarkdown 必须脱敏并拦截非 http(s) 协议');

  const singleHtml = formatSimulatorPrintHtml(res);
  assert.ok(singleHtml.includes('#F7F6F2') && singleHtml.includes('#C23B22') && singleHtml.includes('@page'), 'formatSimulatorPrintHtml 单校模式必须保持暖纸+朱砂红 A4 批注本排版');
  assert.ok(!singleHtml.includes('<script>x</script>') && !singleHtml.includes('13800138000') && !singleHtml.includes('13900139000'), 'formatSimulatorPrintHtml 必须转义 XSS 并脱敏 PII');
  const pkHtml = formatSimulatorPrintHtml(pk);
  assert.ok(pkHtml.includes('双校 PK 裁决') && pkHtml.includes(TEST_SOURCE_URL) && !pkHtml.includes('java' + 'script:'), 'formatSimulatorPrintHtml 双校 PK 模式必须保留合规官网链接并阻断危险协议');
});

test('295. B线静态护栏：policy-simulator A4 打印/卸载守卫/定时器清理与 school-radar 4 处卸载守卫及脱敏', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const simSrc = fs.readFileSync(path.join(rootDir, 'src/components/policy-simulator.js'), 'utf8');
  const radarSrc = fs.readFileSync(path.join(rootDir, 'src/components/school-radar.js'), 'utf8');
  assert.ok(simSrc.includes('id="simPrintBtn"') && simSrc.includes('id="simPkPrintBtn"') && simSrc.includes('formatSimulatorPrintHtml(') && simSrc.includes('tryNativePrintHtml('), 'policy-simulator.js 必须接入单校与 PK 打印按钮及原生打印桥接');
  assert.ok(!simSrc.includes('document.write') && simSrc.includes("'noopener,noreferrer'"), 'policy-simulator.js 严禁使用 document.write，须使用安全 Blob URL 新窗口');
  assert.ok((simSrc.match(/if \(!dlg\.isConnected\) return;/g) || []).length >= 5, 'policy-simulator.js 异步动态导入与打印回调均须校验 dlg.isConnected 卸载竞态');
  assert.ok(simSrc.includes('clearTimeout(passportTimer)') && simSrc.includes('r.trust?.grade'), 'policy-simulator.js 必须清理 passportTimer 且按 trust.grade 过滤');
  assert.ok(radarSrc.includes('row.trust?.grade') && radarSrc.includes('r.trust?.grade'), 'school-radar.js 评分与拉取必须优先识别 trust.grade');
  assert.ok((radarSrc.match(/if \(!host\.isConnected\) return;/g) || []).length >= 4, 'school-radar.js 4 处动态 import() 按钮回调均须校验 host.isConnected 卸载竞态');
  assert.ok(radarSrc.includes('maskSensitiveInput(schoolA)') && radarSrc.includes('maskSensitiveInput(schoolB)'), 'school-radar.js 导出批注图标题与文件名必须脱敏校名');
});

test('296. A/C线运行时护栏：format-utils 日期/协议/Windows 保留名安全边界与 workspace-backup 预检及 Markdown 便携导出', () => {
  assert.ok(formatDateTime('2026-09-01T08:30:00+08:00').startsWith('2026-09-01') || formatDateTime('2026-09-01T08:30:00+08:00').startsWith('2026-08-31'), 'formatDateTime 必须正确解析 ISO 字符串');
  assert.equal(formatDateTime('not-a-valid-date'), '', 'formatDateTime 遇到非法日期字符串必须返回空串而非当前时间');
  assert.equal(extractDomain('java' + 'script:alert(1)'), '', 'extractDomain 必须拦截 javascript: 危险协议');
  assert.equal(extractDomain('data:text/html,<h1>x</h1>'), '', 'extractDomain 必须拦截 data: 协议');
  assert.equal(sanitizeFilename('CON.txt', 'safe_export'), 'safe_export', 'sanitizeFilename 必须拦截 Windows 保留文件名');
  assert.equal(sanitizeFilename('report...'), 'report', 'sanitizeFilename 必须清除尾部点号');

  const dirtyRaw = JSON.stringify({
    schema: BACKUP_SCHEMA_VERSION,
    data: {
      bookmarks: [{ id: 'bm-296', title: 'A|B <script>x</script>', note: '手机号 13800138000' }],
      policyCalendar: JSON.parse('{"__proto__":["bad"],"星海大学":["ok"]}'),
      archive: [{ id: 'a-296', q: '转专业', evidence: [{ title: 'D级传言', trust: { grade: 'D' }, source_url: TEST_SOURCE_URL }, { title: '官网', trust: { grade: 'A' }, source_url: TEST_SOURCE_URL }] }],
      prefs: { school: '星海大学' }
    }
  });
  const check = verifyWorkspaceBackupIntegrity(dirtyRaw);
  assert.equal(check.ok, true);
  assert.equal(check.schemaValid, true);
  assert.equal(check.stats.strippedInactiveSources, 1, 'verifyWorkspaceBackupIntegrity 必须统计自动过滤的 D 级/废止来源');
  assert.ok(check.warnings.some(w => w.includes('原型污染')) && check.warnings.some(w => w.includes('未脱敏')), 'verifyWorkspaceBackupIntegrity 必须提前预警原型污染与未脱敏 PII');

  const md = formatWorkspaceBackupMarkdown(dirtyRaw);
  assert.ok(md.includes('A\\|B x') && md.includes(TEST_SOURCE_URL), 'formatWorkspaceBackupMarkdown 必须转义表格管道符、剥离 HTML 标签并保留官网链接');
  assert.ok(!md.includes('13800138000') && !md.includes('<script>'), 'formatWorkspaceBackupMarkdown 必须脱敏 PII 且不残留脚本标签');
});

console.log(`All ${passed} v10+ Engine tests passed!`);
