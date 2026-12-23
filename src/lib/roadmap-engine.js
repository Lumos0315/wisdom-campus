import { extractDomain } from './format-utils.js';
import { normalizeGrade } from './grading.js';
export const ROADMAP_STAGES = [
  {
    id: 'year1',
    yearTag: '大一 · 破冰防踩坑',
    title: '入学适应与底线红线',
    subtitle: '把宿舍限电、四六级首考限制与心理/图书馆资源一次摸清',
    milestones: [
      { id: 'y1-dorm', month: '9月入学', title: '宿舍电器与晚归红线', query: '违章电器 吹风机 功率', questionNo: 21, simId: 'dorm', risk: '高危违纪' },
      { id: 'y1-cet', month: '9–12月', title: '大一能否报四六级', query: '四六级 大一', questionNo: 44, simId: 'cet', risk: '错过等半年' },
      { id: 'y1-lib', month: '全学年', title: '图书馆预约与心理援助', query: '图书馆 预约 心理', questionNo: 12, simId: '', risk: '高频刚需' }
    ]
  },
  {
    id: 'year2',
    yearTag: '大二 · 关键分水岭',
    title: '转专业与学业加速期',
    subtitle: '核对绩点排位、零挂科前提与违纪一票否决条款',
    milestones: [
      { id: 'y2-transfer', month: '春季学期', title: '校内转专业硬性门槛', query: '转专业 条件 绩点', questionNo: 1, simId: 'transfer', risk: '一票否决' },
      { id: 'y2-defer', month: '期末周', title: '生病/冲突缓考申请时限', query: '缓考 申请 医院', questionNo: 15, simId: 'defer', risk: '逾期按旷考' },
      { id: 'y2-pe', month: '秋季体测', title: '体测免测与保健班流程', query: '体测 免测', questionNo: 33, simId: 'pe', risk: '影响毕业' }
    ]
  },
  {
    id: 'year3',
    yearTag: '大三 · 竞争决胜期',
    title: '评奖评优与竞赛保研准备',
    subtitle: '核查奖学金挂科限制、学分绩算法与综合测评公开口径',
    milestones: [
      { id: 'y3-scholar', month: '9–10月', title: '国家/校级奖学金评定', query: '奖学金 评定', questionNo: 6, simId: 'scholarship', risk: '金额高差异' },
      { id: 'y3-cet6', month: '考季冲刺', title: '六级刷分与学位外语要求', query: '四六级 学位', questionNo: 44, simId: 'cet', risk: '保研硬指标' },
      { id: 'y3-retake', month: '选课季', title: '重修成绩覆盖与学分上限', query: '重修 补考 绩点', questionNo: 14, simId: '', risk: '绩点计算' }
    ]
  },
  {
    id: 'year4',
    yearTag: '大四 · 毕业收官期',
    title: '毕业审核、学位与离校档案',
    subtitle: '逐项核对毕业学分、论文抽检与心理/就业支持通道',
    milestones: [
      { id: 'y4-grad', month: '春季审核', title: '毕业资格与学士学位授予', query: '毕业 学位 授予', questionNo: 8, simId: '', risk: '最终红线' },
      { id: 'y4-defer', month: '毕业清考', title: '补考/清考与延期毕业口径', query: '补考 结业 延长学制', questionNo: 15, simId: 'defer', risk: '学籍底线' },
      { id: 'y4-mental', month: '毕业季', title: '免费心理咨询与危机支持', query: '心理 咨询', questionNo: 55, simId: '', risk: '隐私保密' }
    ]
  }
];
const STRICT_HINT_RE = /严禁|禁止|不得|一票否决|取消资格|按旷考处理|不予受理|不允许/;
export function buildFourYearRoadmap({ school = '湖南文理学院', stageId = 'year1', rowsByMilestone = {} } = {}) {
  const stage = ROADMAP_STAGES.find(s => s.id === stageId) || ROADMAP_STAGES[0];
  let covered = 0;
  let strictCount = 0;
  const targetSchool = String(school || '').trim();
  const items = stage.milestones.map((m) => {
    const candidate = rowsByMilestone?.[m.id] || null;
    const rowSchool = String(candidate?.school || '').trim();
    const isCrossSchool = Boolean(targetSchool && rowSchool && rowSchool !== targetSchool);
    const isDGrade = normalizeGrade(candidate?.effectiveGrade || candidate?.grade) === 'D';
    const row = (candidate && candidate.answer && !candidate.superseded_by && !isCrossSchool && !isDGrade) ? candidate : null;
    if (!row) {
      return {
        ...m,
        row: null,
        covered: false,
        hasStrictRedline: false,
        domain: '',
        sourceDate: '',
        summary: `公开库暂未收录「${school}」关于「${m.title}」的专属条文，绝不套用外校规定。`
      };
    }
    covered += 1;
    const hasStrictRedline = STRICT_HINT_RE.test(row.answer);
    if (hasStrictRedline) strictCount += 1;
    const clean = String(row.answer).replace(/\s+/g, ' ').trim();
    const rawUrl = String(row.source_url || '').trim();
    return {
      ...m,
      row,
      covered: true,
      hasStrictRedline,
      domain: /^https?:\/\//i.test(rawUrl) ? extractDomain(rawUrl) : '',
      sourceDate: row.source_date ? String(row.source_date).slice(0, 10) : '',
      summary: clean.slice(0, 118) + (clean.length > 118 ? '…' : '')
    };
  });
  return {
    school,
    stage,
    covered,
    total: items.length,
    strictCount,
    items
  };
}
