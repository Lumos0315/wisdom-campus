let dynamicSchools = [];
export const UNAMBIGUOUS_ALIASES = {
  '清华': '清华大学',
  '北大': '北京大学',
  '浙大': '浙江大学',
  '复旦': '复旦大学',
  '南大': '南京大学',
  '武大': '武汉大学',
  '中大': '中山大学',
  '华科': '华中科技大学',
  '华中科大': '华中科技大学',
  '华工': '华南理工大学',
  '华南理工': '华南理工大学',
  '华农': '华南农业大学',
  '华南农大': '华南农业大学',
  '华中农大': '华中农业大学',
  '华东师大': '华东师范大学',
  '华南师大': '华南师范大学',
  '华中师大': '华中师范大学',
  '华东理工': '华东理工大学',
  '华政': '华东政法大学',
  '西政': '西南政法大学',
  '北师大': '北京师范大学',
  '北航': '北京航空航天大学',
  '北理': '北京理工大学',
  '北理工': '北京理工大学',
  '北邮': '北京邮电大学',
  '北外': '北京外国语大学',
  '北化': '北京化工大学',
  '北林': '北京林业大学',
  '北科': '北京科技大学',
  '北科大': '北京科技大学',
  '北工大': '北京工业大学',
  '北交大': '北京交通大学',
  '上交': '上海交通大学',
  '上交大': '上海交通大学',
  '西交': '西安交通大学',
  '西交大': '西安交通大学',
  '西南交大': '西南交通大学',
  '中科大': '中国科学技术大学',
  '哈工大': '哈尔滨工业大学',
  '哈工程': '哈尔滨工程大学',
  '人大': '中国人民大学',
  '同济': '同济大学',
  '川大': '四川大学',
  '川农': '四川农业大学',
  '厦大': '厦门大学',
  '山大': '山东大学',
  '吉大': '吉林大学',
  '天大': '天津大学',
  '重大': '重庆大学',
  '重邮': '重庆邮电大学',
  '兰大': '兰州大学',
  '中南': '中南大学',
  '中南财大': '中南财经政法大学',
  '湖大': '湖南大学',
  '湖南农大': '湖南农业大学',
  '湖南师大': '湖南师范大学',
  '湖南文理': '湖南文理学院',
  '湘大': '湘潭大学',
  '深大': '深圳大学',
  '暨大': '暨南大学',
  '南开': '南开大学',
  '东大': '东南大学',
  '成电': '电子科技大学',
  '西电': '西安电子科技大学',
  '西工大': '西北工业大学',
  '西农': '西北农林科技大学',
  '中农': '中国农业大学',
  '法大': '中国政法大学',
  '央财': '中央财经大学',
  '央民': '中央民族大学',
  '上财': '上海财经大学',
  '上外': '上海外国语大学',
  '上大': '上海大学',
  '东华': '东华大学',
  '外经贸': '对外经济贸易大学',
  '贸大': '对外经济贸易大学',
  '中传': '中国传媒大学',
  '广工': '广东工业大学',
  '广大': '广州大学',
  '杭电': '杭州电子科技大学',
  '杭师大': '杭州师范大学',
  '浙工大': '浙江工业大学',
  '浙师大': '浙江师范大学',
  '藏大': '西藏大学',
  '新大': '新疆大学',
  '南科大': '南方科技大学',
  '地大武汉': '中国地质大学（武汉）',
  '石大华东': '中国石油大学（华东）',
  '海大': '中国海洋大学',
  '矿大': '中国矿业大学',
  '大工': '大连理工大学',
  '大连海事': '大连海事大学',
  '苏大': '苏州大学',
  '郑大': '郑州大学',
  '合工大': '合肥工业大学',
  '安大': '安徽大学',
  '南航': '南京航空航天大学',
  '南理工': '南京理工大学',
  '南农': '南京农业大学',
  '南师大': '南京师范大学',
  '南邮': '南京邮电大学',
  '南林': '南京林业大学',
  '南信大': '南京信息工程大学',
  '河海': '河海大学',
  '福大': '福州大学',
  '云大': '云南大学',
  '贵大': '贵州大学',
  '昆工': '昆明理工大学',
  '国防科大': '国防科技大学',
  '华电': '华北电力大学',
  '武理': '武汉理工大学',
  '武科大': '武汉科技大学',
  '陕师大': '陕西师范大学',
  '东北师大': '东北师范大学',
  '东北农大': '东北农业大学',
  '东北林大': '东北林业大学',
  '东财': '东北财经大学',
  '西财': '西南财经大学',
  '燕大': '燕山大学',
  '太原理工': '太原理工大学',
  '桂电': '桂林电子科技大学',
  '江财': '江西财经大学',
  '宁大': '宁波大学',
  '温大': '温州大学',
  '扬大': '扬州大学',
  '青大': '青岛大学',
  '山师': '山东师范大学',
  '曲师大': '曲阜师范大学',
  '延大': '延边大学',
  '石河子': '石河子大学',
  '华侨': '华侨大学',
  '绍兴文理': '绍兴文理学院'
};
export const AMBIGUOUS_ALIASES = {
  '交大': ['上海交通大学', '西安交通大学', '北京交通大学', '西南交通大学'],
  '科大': ['中国科学技术大学', '华中科技大学', '电子科技大学', '南方科技大学'],
  '地大': ['中国地质大学（武汉）', '中国地质大学（北京）'],
  '石大': ['中国石油大学（华东）', '中国石油大学（北京）'],
  '河大': ['河南大学', '河北大学'],
  '师大': ['北京师范大学', '华东师范大学', '华中师范大学', '华南师范大学', '湖南师范大学'],
  '农大': ['中国农业大学', '华南农业大学', '华中农业大学', '南京农业大学'],
  '财大': ['上海财经大学', '中央财经大学', '西南财经大学', '中南财经政法大学'],
  '工大': ['哈尔滨工业大学', '北京工业大学', '广东工业大学', '合肥工业大学'],
  '民大': ['中央民族大学', '中南民族大学', '西南民族大学', '西北民族大学']
};
export function registerSchoolNames(names = []) {
  const uniq = new Set(dynamicSchools);
  for (const n of names) {
    const clean = String(n || '').trim();
    if (clean.length >= 2) uniq.add(clean);
  }
  dynamicSchools = Array.from(uniq).sort((a, b) => b.length - a.length);
}
export function getRegisteredSchoolNames() { return dynamicSchools; }
function getAllCandidateFullNames(extraSchools = []) {
  const set = new Set(dynamicSchools);
  for (const s of Object.values(UNAMBIGUOUS_ALIASES)) set.add(s);
  for (const s of extraSchools || []) {
    const clean = String(s || '').trim();
    if (clean.length >= 2) set.add(clean);
  }
  return Array.from(set).sort((a, b) => b.length - a.length);
}
export function detectSchools(text, extraSchools = []) {
  const raw = String(text || '').trim();
  if (!raw) {
    return { schools: [], isMultiSchool: false, singleSchool: '', matchedSpans: [], strippedText: '', ambiguous: [] };
  }
  const hits = [];
  const occupied = new Array(raw.length).fill(false);
  const canPlace = (start, end) => {
    for (let i = start; i < end; i++) if (occupied[i]) return false;
    return true;
  };
  const markRange = (start, end) => { for (let i = start; i < end; i++) occupied[i] = true; };
  const fullNames = getAllCandidateFullNames(extraSchools);
  for (const full of fullNames) {
    let idx = raw.indexOf(full);
    while (idx !== -1) {
      if (canPlace(idx, idx + full.length)) {
        markRange(idx, idx + full.length);
        hits.push({ start: idx, end: idx + full.length, school: full, span: full });
      }
      idx = raw.indexOf(full, idx + full.length);
    }
  }
  const LEADING_QUERY_NOISE_RE = /^(?:请问一下|请问|我想问|我想查|想查一下|帮我查|查一下|查询|了解一下|关于|如果|假如|听说|大一上|大一下|大二上|大二下|大一|大二|大三|大四|研一|研二|研三|本科生|本科|研究生|新生|在校|在|去|到|上|读|考上|报考|申请|转入|转出|我|你|他|她)+/;
  const NON_SCHOOL_FACULTY_RE = /^(?:计算机|软件|人工智能|信息|电子信息|电子|通信|自动化|机械|材料|土木|建筑|化学|化工|物理|数学|统计|生命科学|生物|农|林|动物科学|食品|环境|资源环境|地理|海洋|医|临床医|口腔医|药|护理|公共卫生|法|政法|经济|管理|经济管理|经管|商|金融|会计|公共管理|马克思主义|文|历史|哲学|新闻|新闻传播|传媒|外国语|外语|教育|心理|体育|艺术|音乐|美术|设计|国际教育|继续教育|创新创业|研究生|本科生|荣誉|致远|元培|竺可桢|二级|本|原|目标|转入|转出|所在|各个|其他|别的|不同|外省|外校|贵|我们|咱们|每所|原所在)学院$/;
  const NON_SCHOOL_UNIV_RE = /^(?:本|贵|我们|咱们|其他|别的|不同|各个|每所|所在|目标|原|原所在|转入|转出|外省|外校|普通|重点|公办|民办|国内|国外|海外|本科|专科|综合|全国|全校|各大|各所|所有|很多|不少|一般|多数|大部分|什么|哪个|哪所|好|差|名牌|知名|一流|双一流|一本|二本|大一|大二|大三|大四|高校|读|上|考|考上)大学$/;
  const genericRe = /([\u4e00-\u9fa5]{2,10}(?:大学|学院))/g;
  let m;
  while ((m = genericRe.exec(raw)) !== null) {
    let span = m[1];
    let start = m.index;
    const end = start + span.length;
    const strippedLead = span.replace(LEADING_QUERY_NOISE_RE, '');
    if (strippedLead !== span) {
      start += span.length - strippedLead.length;
      span = strippedLead;
    }
    if (span.length < 4) continue;
    if (NON_SCHOOL_FACULTY_RE.test(span) || NON_SCHOOL_UNIV_RE.test(span)) continue;
    if (canPlace(start, end)) {
      markRange(start, end);
      hits.push({ start, end, school: span, span });
    }
  }
  const aliasEntries = Object.entries(UNAMBIGUOUS_ALIASES).sort((a, b) => b[0].length - a[0].length);
  for (const [alias, canonical] of aliasEntries) {
    let idx = raw.indexOf(alias);
    while (idx !== -1) {
      if (canPlace(idx, idx + alias.length)) {
        const prevCh = idx > 0 ? raw[idx - 1] : '';
        const nextCh = raw[idx + alias.length] || '';
        const isMidWord = (nextCh === '学' && alias.endsWith('大'))
          || (alias === '北大' && /[华东西南]/.test(prevCh))
          || (alias === '人大' && (/[他本个每有别]/.test(prevCh) || /[一二三四代众家多概半]/.test(nextCh)))
          || (alias === '中大' && (/[高初小舍室试屋年途期其当]/.test(prevCh) || /[功型量题事门促考专巴部约概多半]/.test(nextCh)))
          || (alias === '上大' && (/[晚早床线网课马向以至最刚正初]/.test(prevCh) || /[功声学型量号多小门一二三四课]/.test(nextCh)))
          || (alias === '南大' && /[湖河海济东]/.test(prevCh))
          || (alias === '东大' && /[广山辽]/.test(prevCh))
          || (alias === '山大' && /[中燕佛鞍力]/.test(prevCh))
          || (alias === '海大' && /[上南青]/.test(prevCh))
          || (alias === '广大' && (/[最很]/.test(prevCh) || /[同学生师群考新校]/.test(nextCh)))
          || (alias === '重大' && (/[生有具]/.test(prevCh) || /[违疾事改问项变影意突大工调通责安]/.test(nextCh)))
          || (alias === '大工' && (/[重太伟最巨]/.test(prevCh) || /[作程厂具]/.test(nextCh)))
          || (alias === '新大' && (/[迎翻更重]/.test(prevCh) || /[礼纲门楼厅]/.test(nextCh)))
          || (alias === '法大' && (/[办没无做写算说]/.test(prevCh) || /[全声面量]/.test(nextCh)))
          || (alias === '天大' && nextCh === '的');
        if (!isMidWord) {
          markRange(idx, idx + alias.length);
          hits.push({ start: idx, end: idx + alias.length, school: canonical, span: alias });
        }
      }
      idx = raw.indexOf(alias, idx + alias.length);
    }
  }
  const ambiguous = [];
  const seenAmb = new Set();
  for (const [alias, candidates] of Object.entries(AMBIGUOUS_ALIASES)) {
    let idx = raw.indexOf(alias);
    while (idx !== -1) {
      if (canPlace(idx, idx + alias.length) && !seenAmb.has(alias)) {
        const prevCh = idx > 0 ? raw[idx - 1] : '';
        const nextCh = raw[idx + alias.length] || '';
        const isFalseAmb = (nextCh === '学' && alias.endsWith('大'))
          || (alias === '师大' && (/[老导教名]/.test(prevCh) || /[家组]/.test(nextCh)))
          || (alias === '地大' && (/[场当异本外各]/.test(prevCh) || /[物病医院]/.test(nextCh)))
          || (alias === '工大' && (/[打分重勤用停施人]/.test(prevCh) || /[队户修赛]/.test(nextCh)))
          || (alias === '农大' && /[三助惠涉]/.test(prevCh))
          || (alias === '财大' && /[发理生]/.test(prevCh));
        if (!isFalseAmb) {
          seenAmb.add(alias);
          ambiguous.push({ alias, candidates });
        }
      }
      idx = raw.indexOf(alias, idx + alias.length);
    }
  }
  hits.sort((a, b) => a.start - b.start);
  const uniqueSchools = [];
  for (const h of hits) { if (!uniqueSchools.includes(h.school)) uniqueSchools.push(h.school); }
  let stripped = '';
  for (let i = 0; i < raw.length; i++) { if (!occupied[i]) stripped += raw[i]; else if (stripped && !stripped.endsWith(' ')) stripped += ' '; }
  stripped = stripped.replace(/^[\s的与和跟对向在去到,，、]+/, '').replace(/\s+/g, ' ').trim();
  return {
    schools: uniqueSchools,
    isMultiSchool: uniqueSchools.length >= 2,
    singleSchool: uniqueSchools.length === 1 ? uniqueSchools[0] : '',
    matchedSpans: hits.map(h => h.span),
    strippedText: stripped,
    ambiguous
  };
}
export function detectSchool(text, extraSchools = []) { return detectSchools(text, extraSchools).singleSchool; }
