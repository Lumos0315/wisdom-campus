/* ==========================================================================
   A-1 高校名称识别引擎（全称运行时动态最长匹配 + 无歧义简称对照表）
   - 动态从数据库已加载的 168 所高校汇总全称名单，无需写死
   - 仅收录无歧义简称（绝不收录"西大""华师""交大""农大""工大""师大""科大"等歧义词）
   - 识别到 1 所高校 -> 返回单校；识别到 >= 2 所高校 -> 标记为跨校比较流程
   ========================================================================== */

let dynamicSchools = [];

/* 严格无歧义高校简称对照表（不收录一词多校的歧义简称） */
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

export function registerSchoolNames(names = []) {
  const uniq = new Set(dynamicSchools);
  for (const n of names) {
    const clean = String(n || '').trim();
    if (clean.length >= 2) uniq.add(clean);
  }
  dynamicSchools = Array.from(uniq).sort((a, b) => b.length - a.length);
}

export function getRegisteredSchoolNames() {
  return dynamicSchools;
}

function getAllCandidateFullNames(extraSchools = []) {
  const set = new Set(dynamicSchools);
  for (const s of Object.values(UNAMBIGUOUS_ALIASES)) set.add(s);
  for (const s of extraSchools || []) {
    const clean = String(s || '').trim();
    if (clean.length >= 2) set.add(clean);
  }
  return Array.from(set).sort((a, b) => b.length - a.length);
}

/* 完整校名检测：返回全部识别到的高校、是否跨校比较、以及剔除校名后的问题文本 */
export function detectSchools(text, extraSchools = []) {
  const raw = String(text || '').trim();
  if (!raw) {
    return { schools: [], isMultiSchool: false, singleSchool: '', matchedSpans: [], strippedText: '' };
  }

  const hits = [];
  const occupied = new Array(raw.length).fill(false);

  const canPlace = (start, end) => {
    for (let i = start; i < end; i++) if (occupied[i]) return false;
    return true;
  };
  const markRange = (start, end) => {
    for (let i = start; i < end; i++) occupied[i] = true;
  };

  // 1. 全称最长优先匹配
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

  // 2. 先匹配未在已收录名单中的完整"XX大学/XX学院"字样，占住字符区间（防止"哥谭政法大学"被"法大"、"星际航空航天大学"被"天大"截胡串校）
  const genericRe = /([\u4e00-\u9fa5]{2,10}(?:大学|学院))/g;
  let m;
  while ((m = genericRe.exec(raw)) !== null) {
    const span = m[1];
    const start = m.index;
    const end = start + span.length;
    if (/^(本|贵|我们|咱们|其他|别的|不同|各个|每所|所在|目标|原|外省|外校|二级|转入|原所在)(?:大学|学院)$/.test(span)) continue;
    if (canPlace(start, end)) {
      markRange(start, end);
      hits.push({ start, end, school: span, span });
    }
  }

  // 3. 无歧义简称最长优先匹配（仅扫描未被完整校名覆盖的区域）
  const aliasEntries = Object.entries(UNAMBIGUOUS_ALIASES).sort((a, b) => b[0].length - a[0].length);
  for (const [alias, canonical] of aliasEntries) {
    let idx = raw.indexOf(alias);
    while (idx !== -1) {
      if (canPlace(idx, idx + alias.length)) {
        // 防误伤：如 "北大" 不误匹配 "华北大学" 片段，紧跟"学"字也不截胡未知校名
        const prevCh = idx > 0 ? raw[idx - 1] : '';
        const nextCh = raw[idx + alias.length] || '';
        const isMidWord = (nextCh === '学' && alias.endsWith('大'))
          || (alias === '北大' && /[华东西南]/.test(prevCh))
          || (alias === '人大' && /[他本个每]/.test(prevCh))
          || (alias === '中大' && /[高初小]/.test(prevCh))
          || (alias === '南大' && /[湖河海济东]/.test(prevCh))
          || (alias === '东大' && /[广山辽]/.test(prevCh))
          || (alias === '山大' && /[中燕佛鞍]/.test(prevCh))
          || (alias === '海大' && /[上南青]/.test(prevCh))
          || (alias === '广大' && /[最很]/.test(prevCh));
        if (!isMidWord) {
          markRange(idx, idx + alias.length);
          hits.push({ start: idx, end: idx + alias.length, school: canonical, span: alias });
        }
      }
      idx = raw.indexOf(alias, idx + alias.length);
    }
  }

  hits.sort((a, b) => a.start - b.start);

  const uniqueSchools = [];
  for (const h of hits) {
    if (!uniqueSchools.includes(h.school)) uniqueSchools.push(h.school);
  }

  // 构造剔除校名后的干净问题字符串（服务 A-6 避免校名参与正文打分）
  let stripped = '';
  for (let i = 0; i < raw.length; i++) {
    if (!occupied[i]) stripped += raw[i];
    else if (stripped && !stripped.endsWith(' ')) stripped += ' ';
  }
  stripped = stripped.replace(/^[\s的与和跟对向在去到,，、]+/, '').replace(/\s+/g, ' ').trim();

  return {
    schools: uniqueSchools,
    isMultiSchool: uniqueSchools.length >= 2,
    singleSchool: uniqueSchools.length === 1 ? uniqueSchools[0] : '',
    matchedSpans: hits.map(h => h.span),
    strippedText: stripped
  };
}

/* A-1 计划书主导出函数：识别单个学校名，未识别或出现多所学校时返回空字符串 */
export function detectSchool(text, extraSchools = []) {
  return detectSchools(text, extraSchools).singleSchool;
}
