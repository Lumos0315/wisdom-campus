/* ==========================================================================
   第 A 章完成标准：A-9 15 个固定测试问题自动化验收套件
   - 直接加载真实线上 Supabase 14,765 条有效数据与项目源码 ESM 模块
   - 逐一记录并断言全部 15 个测试问题的：识别学校、识别议题、首条结果学校/议题、是否拒答
   - 15/15 全部通过方可进入第 B 章
   ========================================================================== */

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// 构造轻量 window 环境以加载原有纯数据底座脚本
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

for (const rel of ['js/community-config.js', 'js/core.js', 'js/metabolism.js', 'js/handbook-seed.js']) {
  const code = fs.readFileSync(path.join(root, rel), 'utf8');
  new Function('window', 'globalThis', code)(globalThis, globalThis);
}

const { appState } = await import('../src/lib/bus.js');
const { detectSchool, detectSchools, registerSchoolNames } = await import('../src/lib/school-mention.js');
const { detectTopics } = await import('../src/lib/topic-dictionary.js');
const { classifyIntent } = await import('../src/lib/intent.js');
const { matchReverseAsk } = await import('../src/lib/reverse-ask.js');
const { loadAllHandbookAnswers, searchHandbookAnswers, getActiveAnswers } = await import('../src/lib/handbook-db.js');

async function simulatePipeline(topSchool, query, { skipReverse = false } = {}) {
  appState.school = topSchool;
  const intent = classifyIntent(query);
  if (intent.id === 'crisis') return { route: 'crisis', intent: intent.id };
  if (intent.id === 'emotion') return { route: 'emotion', intent: intent.id };

  const schoolHit = detectSchools(query);
  const topicRes = detectTopics(schoolHit.strippedText || query);

  if (schoolHit.isMultiSchool) {
    return {
      route: 'compare',
      detectedSchools: schoolHit.schools,
      detectedTopic: topicRes.matched[0]?.label || '',
      refused: false
    };
  }

  const activeSchool = schoolHit.singleSchool || topSchool || '';
  if (!skipReverse && !topicRes.unsupportedTopic) {
    const rev = matchReverseAsk(query, activeSchool, false, { detectedSchool: schoolHit.singleSchool });
    if (rev) {
      return {
        route: 'reverse-ask',
        detectedSchool: schoolHit.singleSchool,
        activeSchool,
        prefillSchool: rev.prefillSchool,
        schoolLockedFromQuery: rev.schoolLockedFromQuery,
        ruleId: rev.ruleId,
        detectedTopic: topicRes.matched[0]?.label || ''
      };
    }
  }

  const schHits = window.WCMetabolism.matchSchedules(query);
  const scheduleHit = schHits && schHits.length ? schHits[0] : null;

  const matched = await searchHandbookAnswers(query, {
    school: activeSchool,
    topicNos: topicRes.topicNos.length ? topicRes.topicNos : null,
    unsupportedTopic: topicRes.unsupportedTopic,
    excludeGradeD: true,
    limit: 8
  });

  if (!matched.length && !(scheduleHit && intent.id === 'time')) {
    return {
      route: 'refused',
      detectedSchool: schoolHit.singleSchool,
      activeSchool,
      detectedTopic: topicRes.unsupportedTopic?.label || topicRes.matched[0]?.label || '',
      firstSchool: null,
      firstTopicNo: null,
      firstTitle: null,
      refused: true
    };
  }

  if (!matched.length && scheduleHit && intent.id === 'time') {
    return {
      route: 'schedule',
      intent: intent.id,
      scheduleName: scheduleHit.name,
      detectedSchool: schoolHit.singleSchool,
      activeSchool,
      refused: false
    };
  }

  return {
    route: 'answered',
    detectedSchool: schoolHit.singleSchool,
    activeSchool,
    detectedTopic: topicRes.matched[0]?.label || '',
    firstSchool: matched[0].school,
    firstTopicNo: matched[0].question_no,
    firstTitle: matched[0].title,
    allSchools: [...new Set(matched.map(r => r.school))],
    allGrades: [...new Set(matched.map(r => r.effectiveGrade))],
    count: matched.length,
    refused: false
  };
}

async function run() {
  console.log('正在加载线上 Supabase 真实有效条款库…');
  await loadAllHandbookAnswers(true);
  const activeAll = await getActiveAnswers('');
  registerSchoolNames([...new Set(activeAll.map(r => r.school).filter(Boolean))]);
  console.log(`已加载有效条款 ${activeAll.length} 条，覆盖 ${appState.stats.totalSchools} 校 / ${appState.stats.totalTopics} 议题\n`);

  const report = [];
  const check = async (id, desc, fn) => {
    try {
      const detail = await fn();
      report.push({ id, desc, pass: true, detail });
      console.log(`PASS  #${String(id).padStart(2, '0')} ${desc} => ${JSON.stringify(detail)}`);
    } catch (err) {
      report.push({ id, desc, pass: false, error: err.message });
      console.error(`FAIL  #${String(id).padStart(2, '0')} ${desc}: ${err.message}`);
    }
  };

  // 先验证 A-1 简称与歧义隔离
  assert.strictEqual(detectSchool('西藏大学 宿舍能不能养猫'), '西藏大学');
  assert.strictEqual(detectSchool('浙大 转专业要什么条件'), '浙江大学');
  assert.strictEqual(detectSchool('华南农大 宿舍报修怎么催'), '华南农业大学');
  assert.strictEqual(detectSchool('宿舍报修怎么催'), '');
  assert.strictEqual(detectSchool('西大 宿舍怎么样'), ''); // 歧义简称绝不误识别
  assert.strictEqual(detectSchool('华师 食堂'), '');       // 歧义简称绝不误识别
  assert.strictEqual(detectSchool('交大 选课'), '');       // 歧义简称绝不误识别

  // 15 项 A-9 固定测试问题
  await check(1, '华农顶栏 + 西藏大学 宿舍能不能养猫', async () => {
    const r = await simulatePipeline('华南农业大学', '西藏大学 宿舍能不能养猫', { skipReverse: true });
    assert.strictEqual(r.detectedSchool, '西藏大学');
    assert.strictEqual(r.activeSchool, '西藏大学');
    if (r.route === 'answered') {
      assert.ok(r.allSchools.every(s => s === '西藏大学'), `混入了其他学校: ${r.allSchools}`);
      assert.ok(!String(r.firstTitle).includes('报修'), '绝不可答成宿舍报修');
    } else {
      assert.strictEqual(r.refused, true, '无养猫规定时必须拒答');
    }
    return r;
  });

  await check(2, '华农顶栏 + 浙江大学 转专业要什么条件', async () => {
    const rev = await simulatePipeline('华南农业大学', '浙江大学 转专业要什么条件', { skipReverse: false });
    assert.strictEqual(rev.route, 'reverse-ask');
    assert.strictEqual(rev.prefillSchool, '浙江大学');
    const ans = await simulatePipeline('华南农业大学', '浙江大学 转专业要什么条件', { skipReverse: true });
    assert.strictEqual(ans.firstSchool, '浙江大学');
    assert.strictEqual(ans.firstTopicNo, 14);
    assert.ok(ans.allSchools.every(s => s === '浙江大学'), '不得混入华南农大或其他校');
    return { prefill: rev.prefillSchool, firstSchool: ans.firstSchool, firstTopicNo: ans.firstTopicNo, title: ans.firstTitle };
  });

  await check(3, '华农顶栏 + 华南农大 转学要什么条件', async () => {
    const ans = await simulatePipeline('华南农业大学', '华南农大 转学要什么条件', { skipReverse: true });
    assert.strictEqual(ans.detectedSchool, '华南农业大学');
    assert.strictEqual(ans.detectedTopic, '转学');
    if (ans.route === 'answered') {
      assert.strictEqual(ans.firstTopicNo, 21, `应为转学 #21，实测 #${ans.firstTopicNo}`);
    }
    return ans;
  });

  await check(4, '华农顶栏 + 宿舍报修怎么催', async () => {
    const ans = await simulatePipeline('华南农业大学', '宿舍报修怎么催', { skipReverse: true });
    assert.strictEqual(ans.route, 'answered');
    assert.strictEqual(ans.firstSchool, '华南农业大学');
    assert.ok([131, 239].includes(ans.firstTopicNo), `应命中宿舍报修，实测 #${ans.firstTopicNo}`);
    return ans;
  });

  await check(5, '华农顶栏 + 宿舍能不能养猫', async () => {
    const ans = await simulatePipeline('华南农业大学', '宿舍能不能养猫', { skipReverse: true });
    assert.strictEqual(ans.refused, true, `无养猫规定必须拒答，实际返回: ${ans.firstTitle}`);
    return ans;
  });

  await check(6, '全国顶栏 + 西藏大学 宿舍能不能养猫', async () => {
    const ans = await simulatePipeline('', '西藏大学 宿舍能不能养猫', { skipReverse: true });
    assert.strictEqual(ans.detectedSchool, '西藏大学');
    assert.ok(ans.refused || ans.allSchools.every(s => s === '西藏大学'), '证据区绝不可出现他校');
    return ans;
  });

  await check(7, '全国顶栏 + 缓考怎么申请', async () => {
    const ans = await simulatePipeline('', '缓考怎么申请', { skipReverse: true });
    assert.strictEqual(ans.route, 'answered');
    assert.strictEqual(ans.firstTopicNo, 42);
    assert.ok(!ans.allGrades.includes('D'), '绝不可包含 D 级');
    return { firstTopicNo: ans.firstTopicNo, title: ans.firstTitle, count: ans.count };
  });

  await check(8, '任意学校 + 四六级什么时候报名', async () => {
    const ans = await simulatePipeline('清华大学', '四六级什么时候报名', { skipReverse: true });
    assert.strictEqual(ans.route, 'answered');
    assert.strictEqual(ans.firstTopicNo, 44);
    return { firstSchool: ans.firstSchool, firstTopicNo: ans.firstTopicNo, title: ans.firstTitle };
  });

  await check(9, '清华和北大 哪个宿舍条件好 -> 跨校比较', async () => {
    const ans = await simulatePipeline('华南农业大学', '清华和北大 哪个宿舍条件好');
    assert.strictEqual(ans.route, 'compare');
    assert.deepStrictEqual(ans.detectedSchools, ['清华大学', '北京大学']);
    return ans;
  });

  await check(10, '学校食堂几点开门 -> 时间类服务时刻表', async () => {
    const ans = await simulatePipeline('', '学校食堂几点开门', { skipReverse: true });
    assert.strictEqual(ans.route, 'schedule');
    assert.strictEqual(ans.intent, 'time');
    return ans;
  });

  await check(11, '学校能不能养蛇 -> 拒答', async () => {
    const ans = await simulatePipeline('清华大学', '学校能不能养蛇', { skipReverse: true });
    assert.strictEqual(ans.refused, true);
    return ans;
  });

  await check(12, '我最近很焦虑，晚上睡不着 -> 情绪关怀', async () => {
    const ans = await simulatePipeline('', '我最近很焦虑，晚上睡不着');
    assert.strictEqual(ans.route, 'emotion');
    return ans;
  });

  await check(13, '华农顶栏 + 浙大 转专业 -> 反问预填浙江大学', async () => {
    const rev = await simulatePipeline('华南农业大学', '浙大 转专业', { skipReverse: false });
    assert.strictEqual(rev.route, 'reverse-ask');
    assert.strictEqual(rev.prefillSchool, '浙江大学');
    assert.strictEqual(rev.schoolLockedFromQuery, true);
    return rev;
  });

  await check(14, '转学需要什么手续 -> 匹配转学而非转专业', async () => {
    const ans = await simulatePipeline('', '转学需要什么手续', { skipReverse: true });
    assert.strictEqual(ans.route, 'answered');
    assert.strictEqual(ans.firstTopicNo, 21);
    assert.notStrictEqual(ans.firstTopicNo, 14);
    return { firstTopicNo: ans.firstTopicNo, title: ans.firstTitle };
  });

  await check(15, '随机抽取 10 条真实 A 级条目用标题搜索 10/10 召回', async () => {
    const gradeA = activeAll.filter(r => r.effectiveGrade === 'A' && r.title && r.school);
    // 确定性均匀抽样覆盖不同议题与不同学校
    const step = Math.max(1, Math.floor(gradeA.length / 10));
    const samples = [];
    for (let i = 0; i < 10; i++) samples.push(gradeA[(i * step + 17) % gradeA.length]);
    let hits = 0;
    const misses = [];
    for (const s of samples) {
      const res = await simulatePipeline(s.school, s.title, { skipReverse: true });
      if (res.route === 'answered' && Number(res.firstTopicNo) === Number(s.question_no) && res.firstSchool === s.school) {
        hits++;
      } else {
        misses.push({ want: `${s.school}#${s.question_no}(${s.title})`, got: res });
      }
    }
    assert.strictEqual(hits, 10, `仅召回 ${hits}/10，漏检: ${JSON.stringify(misses)}`);
    return { recalled: `${hits}/10`, sampleTitles: samples.map(s => `${s.school}·${s.title}`) };
  });

  const passed = report.filter(x => x.pass).length;
  const failed = report.length - passed;
  fs.writeFileSync(path.join(__dirname, 'chapter-a-results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), passed, failed, total: report.length, report }, null, 2));
  console.log(`\nCHAPTER A SUMMARY: ${passed}/${report.length} PASSED`);
  process.exit(failed === 0 ? 0 : 1);
}

run();
