export function maskSensitiveInput(text = '') {
  return String(text || '')
    .replace(/(?<![\dA-Za-z])(?:\+?86[\s.-]?)?1[3-9]\d[\s.-]?\d{4}[\s.-]?\d{4}(?![\dA-Za-z])/g, '[手机号已隐藏]')
    .replace(/(?<![\dA-Za-z])[1-9]\d{5}[\s-]?(?:19|20)\d{2}[\s-]?(?:0[1-9]|1[0-2])[\s-]?(?:0[1-9]|[12]\d|3[01])[\s-]?\d{3}[\dXx](?![\dA-Za-z])/g, '[身份证号已隐藏]')
    .replace(/(?:银行卡号|储蓄卡号|借记卡号)\s*(?:[:：]|是|为)?\s*\d{4}(?:[\s-]?\d{4}){3}(?:[\s-]?\d{1,3})?/g, '银行卡号：[银行卡号已隐藏]')
    .replace(/(?<!\d)62(?:\d{14,17}|\d{2}(?:[\s-]\d{4}){3}(?:[\s-]\d{1,3})?)(?!\d)/g, '[银行卡号已隐藏]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[邮箱已隐藏]')
    .replace(/(学号|工号)\s*(?:[:：]|是|为)?\s*[A-Za-z0-9-]{6,18}/g, '$1：[$1已隐藏]')
    .replace(/(考生号|准考证号|一卡通号|护照号?)\s*(?:[:：]|是|为)?\s*[A-Za-z0-9-]{6,20}/gi, '$1：[证件号已隐藏]')
    .replace(/(?:教务(?:系统)?|校园网|统一认证|登录|初始)?密码\s*(?:[:：]|是|为)?\s*[^\s，。；！？、,;!?\n]{4,24}/gi, '密码：[密码已隐藏]')
    .replace(/(?:微信号?|WeChat)\s*(?:[:：]|是|为)?\s*[A-Za-z][A-Za-z0-9_-]{5,19}/gi, '微信号：[微信号已隐藏]')
    .replace(/(?:QQ号?)\s*(?:[:：]|是|为)?\s*[1-9]\d{4,11}/gi, 'QQ：[QQ号已隐藏]');
}

function uniqueNonEmpty(arr, max = 8) {
  const seen = new Set();
  const out = [];
  for (const raw of arr || []) {
    const val = String(raw || '').trim().replace(/^[，。；：、\s]+|[，。；：、\s]+$/g, '');
    if (!val || val.length < 2) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
    if (out.length >= max) break;
  }
  return out;
}

const DEADLINE_PATTERNS = [
  /(?:20\d{2}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*日(?:[（(][^）)]{1,8}[）)])?(?:\s*\d{1,2}[:：]\d{2})?(?:\s*(?:前|之前|截止|起至[^，。\n]{2,18}))?/g,
  /(?:截止(?:时间|日期)?|报名时间|申请时间|提交时间)\s*[:：]?\s*[^，。；\n]{3,28}/g,
  /(?:每[年学](?:春季|秋季)?(?:学期)?|大[一二三四](?:下|上)?学期?|开学后?\d+[周天]|考[试前]\d+[天日小时]|[0-9一二三四五六七八九十]+个?工作日内?)/g
];

const OFFICE_PATTERNS = [
  /(?:本科生院|研究生院|教务处|学生处|学工处|学工部|资助中心|宿管中心|后勤集团|保卫处|财务处|图书馆|校医院|心理健康中心|学院教务办|学院学工办|教学秘书|辅导员|班主任|宿管阿姨|楼栋宿管)/g,
  /(?:教务系统|学工系统|智慧校园|一站式办事大厅|今日校园|企业微信|官网通知栏)/g,
  /(?:[A-Za-z0-9\u4e00-\u9fa5]{1,8}(?:楼|馆|大厅|服务中心)\s*\d{3,4}(?:室|窗口)?)/g
];

const MATERIAL_PATTERNS = [
  /(?:(?:书面|纸质|电子)?(?:申请表|审批表|登记表|承诺书|情况说明|复核表))/g,
  /(?:(?:盖章版|教务处)?成绩单|绩点证明|排名证明|在读证明|学籍证明)/g,
  /(?:(?:二级甲等及以上|三甲|校)?医院(?:诊断证明|病历|休学证明|发票)|请假条)/g,
  /(?:学生证|身份证(?:复印件)?|校园卡|准考证|一寸照片|银行卡|贫困证明|家庭经济困难认定表)/g,
  /(?:辅导员(?:签字|审核|盖章)|学院(?:签字|盖章|审批)|任课教师(?:签字|同意)|家长(?:签字|知情同意书))/g
];

const RISK_PATTERNS = [
  /(?:逾期[^，。；\n]{0,18})/g,
  /(?:不得|严禁|禁止|不允许|不予受理|取消资格|记过|警告|退回)[^，。；\n]{0,22}/g,
  /(?:须先|必须|务必|缺一不可|原件与复印件|仅限一次|不可逆)[^，。；\n]{0,22}/g
];

export function extractStructuredSignals(text = '') {
  const src = String(text || '');
  const matchAll = (patterns) => {
    const hits = [];
    for (const re of patterns) {
      const copy = new RegExp(re.source, re.flags);
      let m;
      while ((m = copy.exec(src)) !== null) { hits.push(m[0]); }
    }
    return uniqueNonEmpty(hits, 8);
  };
  return {
    deadlines: matchAll(DEADLINE_PATTERNS),
    offices: matchAll(OFFICE_PATTERNS),
    materials: matchAll(MATERIAL_PATTERNS),
    risks: matchAll(RISK_PATTERNS)
  };
}
