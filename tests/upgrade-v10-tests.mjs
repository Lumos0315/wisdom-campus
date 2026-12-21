/* ==========================================================================
   WisdomCampus v10 · 四大循证引擎全量单元测试
   覆盖：循证办事包 / 校园通知核验台 / AI 幻觉照妖镜 / 资格决策沙盘
   运行：node tests/upgrade-v10-tests.mjs
   ========================================================================== */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AI_TOOLS } from '../src/components/handbook-ai-tools.js';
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
import { extractDimension } from '../src/components/policy-diff.js';
import { RADAR_DIMENSIONS, findRadarKeyDifferences, formatRadarMarkdownReport, scorePolicyDimension, summarizeRadarComparison } from '../src/components/school-radar.js';
import { getClientDeviceId, parseSseLines } from '../src/lib/ai-stream.js';
import { buildGroundedDraft, buildRefusalHelpDraft, buildResultEvidenceChainStates, cleanAiLeadText, formatAiEnhancementError, inferSimulatorScenario, parseAiEnhancementPayload, renderQuerySchoolText, resolveCompareTopic } from '../src/lib/answer-helpers.js';
import { SHOWCASE_ACTS } from '../src/components/showcase-theater.js';
import { PASSPORT_DIMENSIONS, PASSPORT_PK_PAIRS, PASSPORT_PROFILES, auditCampusPassport, compareCampusPassports, formatPassportMarkdown, formatPassportPkMarkdown } from '../src/lib/campus-passport-engine.js';
import { ROADMAP_STAGES, buildFourYearRoadmap } from '../src/lib/roadmap-engine.js';
import { filterCommunityFeed, mergeCommunityFeeds, normalizePost, normalizeTextNewlines } from '../src/lib/community-store.js';
import { downloadBlobFile, extractDomain, formatDateTime, sanitizeFilename } from '../src/lib/format-utils.js';
import { buildYearCategoryHeatmap, computeSchoolCompleteness, fetchSchoolRowsFast, verifyCrossSources } from '../src/lib/handbook-db.js';
import {
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  getSupabaseAnonKey,
  getSupabaseHeaders,
  getSupabaseUrl,
  isSupabaseFeatureEnabled
} from '../src/lib/supabase-config.js';
import { buildSingleSchoolTimelineNodes, buildTimelineYearNodes, extractSearchKeywords, matchConflictRowsByQuery } from '../src/lib/handbook-analytics.js';
import { applyNaturalFilters, classifyStances, currentSemesterStart, filterConflictPoints, pickSchoolServiceRows, scoreSearchPool, summarizeHandbookCategories } from '../src/lib/handbook-search.js';
import { buildFreshmanPackMetadata, paginatePdfBlocks, selectFreshmanPackRows, truncateClean } from '../src/lib/pdf-export.js';
import { answerKeyOf, applyVoteDelta } from '../src/lib/supabase-extra.js';
import { resolvePostDraftDefaults } from '../src/pages/community-views.js';
import { filterArchiveItems, formatArchiveMarkdown } from '../src/pages/me.js';
import { buildAiCourseDrafts, filterCoursesByWeek, formatWeeks, normalizeAiDay, normalizeCourse, parseAiCourseJson, parseWeeksText } from '../src/pages/timetable.js';
import {
  SAMPLE_CAMPUS_NOTICES,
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
  detectClaimConflict,
  formatFactCheckMarkdownReport,
  splitAtomicClaims
} from '../src/lib/factcheck-engine.js';
import {
  SIMULATOR_SCENARIOS,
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
  assert.equal(FACTCHECK_PRESETS.length, 5);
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
  assert.equal(SIMULATOR_SCENARIOS.length, 5);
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

test('41. AI 幻觉照妖镜内置打假预设 FACTCHECK_PRESETS：5 套高危校园谣言结构完整', () => {
  assert.equal(FACTCHECK_PRESETS.length, 5);
  assert.ok(FACTCHECK_PRESETS.some(p => p.id === 'fc-scholarship-fail'));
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

test('46. 双校六维雷达 RADAR_DIMENSIONS 联动 5 大沙盘场景且简报含综合结论', () => {
  assert.equal(RADAR_DIMENSIONS.length, 6);
  const simIds = RADAR_DIMENSIONS.map(d => d.simId).filter(Boolean);
  assert.deepEqual(simIds, ['transfer', 'cet', 'defer', 'dorm', 'scholarship']);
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

console.log(`All ${passed} v10+ Engine tests passed!`);
