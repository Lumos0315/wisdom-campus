export const SOURCE_TRUST_RULES = [
  { key: 'moe.gov.cn', label: '教育部 / 国家政务平台', score: 98, official: true },
  { key: 'chsi.com.cn', label: '学信网官方平台', score: 98, official: true },
  { key: 'neea.edu.cn', label: '中国教育考试网', score: 97, official: true },
  { key: 'jwc.', label: '高校教务处官网', score: 96, official: true },
  { key: 'bwb.', label: '高校保卫处官网', score: 95, official: true },
  { key: 'xsc.', label: '高校学生处官网', score: 95, official: true },
  { key: 'gs.', label: '高校研究生院官网', score: 95, official: true },
  { key: 'fresh.', label: '高校迎新网', score: 94, official: true },
  { key: '.edu.cn', label: '高校官方网站 (.edu.cn)', score: 93, official: true },
  { key: '.gov.cn', label: '政府官方网站 (.gov.cn)', score: 94, official: true },
  { key: 'mp.weixin.qq.com', label: '学院/官方微信公众号', score: 80, official: false },
  { key: 'zhihu.com', label: '知乎经验回答', score: 52, official: false },
  { key: 'xiaohongshu.com', label: '小红书校园分享', score: 48, official: false },
  { key: 'tieba.baidu.com', label: '百度贴吧讨论', score: 40, official: false }
];
const SEASONAL_CYCLES = [
  { pattern: /四六级|CET|英语等级/i, months: [3, 9], cycleName: '每年 3 月 / 9 月报名季更新', warnBeforeDays: 25 },
  { pattern: /报到|迎新|户口|绿色通道|体检|军训/i, months: [8], cycleName: '每年 8 月开学迎新季更新', warnBeforeDays: 30 },
  { pattern: /奖学金|助学金|资助|困难认定|综测/i, months: [9, 10], cycleName: '每年 9–10 月评奖季更新', warnBeforeDays: 25 },
  { pattern: /转专业|辅修|双学位/i, months: [3, 4], cycleName: '每年春季转专业窗口更新', warnBeforeDays: 25 },
  { pattern: /夏令营|保研|推免/i, months: [5, 6], cycleName: '每年 5–6 月夏令营窗口更新', warnBeforeDays: 30 },
  { pattern: /考研|研招/i, months: [9, 10], cycleName: '每年 9–10 月研招季更新', warnBeforeDays: 25 },
  { pattern: /选课|缓考|补考|重修|挂科/i, months: [2, 6, 8, 12], cycleName: '每学期初/期末教务窗口更新', warnBeforeDays: 20 },
  { pattern: /宿舍|断电|电器|快递|食堂|场馆|报修/i, months: [3, 9], cycleName: '每学期后勤运营窗口复核', warnBeforeDays: 20 }
];
export function extractOfficialUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  const parts = s.split(/[;；,\s]+/).map(x => x.trim()).filter(x => /^https?:\/\//i.test(x));
  if (!parts.length) return '';
  const official = parts.find(u => { const h = extractDomain(u); return h.endsWith('.edu.cn') || h.endsWith('.gov.cn') || h.endsWith('.chsi.com.cn') || h.endsWith('.neea.edu.cn') || h.endsWith('.neea.cn'); });
  return official || parts[0];
}
export function isBareHomepageUrl(url) {
  const clean = extractOfficialUrl(url);
  if (!clean) return false;
  try {
    const path = new URL(clean).pathname || '/';
    return path === '/' || path === '';
  } catch { return false; }
}
export function isOfficialSourceUrl(url) {
  const clean = extractOfficialUrl(url);
  if (!clean) return false;
  const h = extractDomain(clean);
  if (h.includes('shturl.cc')) return false;
  return h.endsWith('.edu.cn') || h.endsWith('.gov.cn') || h.endsWith('.chsi.com.cn') || h.endsWith('.neea.edu.cn') || h.endsWith('.neea.cn') || h.endsWith('.csc.edu.cn');
}
export function extractDomain(url) {
  if (!url) return '';
  try {
    const clean = String(url).trim();
    const u = new URL(clean.startsWith('http') ? clean : 'https://' + clean);
    return u.hostname.toLowerCase();
  } catch { return ''; }
}
export function evaluateSourceTrust(row, customScoreMap = null) {
  const url = extractOfficialUrl(row?.source_url || '').toLowerCase();
  const type = String(row?.source_type || '');
  const domain = extractDomain(url);
  if (domain.includes('shturl.cc')) {
    return { domain, score: 58, label: '第三方短链（待核验官网原文）', official: false };
  }
  if (customScoreMap && domain && customScoreMap[domain] != null) {
    return {
      domain,
      score: Number(customScoreMap[domain]),
      label: `${domain}（库内评分）`,
      official: Number(customScoreMap[domain]) >= 85
    };
  }
  const matchesRuleDomain = (dom, key) => {
    if (!dom) return false;
    if (key.startsWith('.')) return dom.endsWith(key);
    if (key.endsWith('.')) return (dom.startsWith(key) || dom.includes(`.${key}`)) && (dom.endsWith('.edu.cn') || dom.endsWith('.gov.cn'));
    return dom === key || dom.endsWith(`.${key}`);
  };
  for (const rule of SOURCE_TRUST_RULES) {
    if (matchesRuleDomain(domain, rule.key)) {
      return { domain: domain || rule.key, score: rule.score, label: rule.label, official: rule.official };
    }
  }
  if (/教务处|学生处|保卫部|保卫处|研究生院|迎新网|官网|校历|官方网站|官方通知/.test(type)) {
    return { domain: domain || 'official-text', score: 92, label: '高校官方渠道公告', official: true };
  }
  if (/公众号|团委|学院通知/.test(type)) {
    return { domain: domain || 'wechat-official', score: 80, label: '学院/官方公众号', official: false };
  }
  if (/手册|编辑整理/.test(type)) {
    return { domain: domain || 'handbook', score: 74, label: '校园生存手册整理', official: false };
  }
  if (/知乎/.test(type)) {
    return { domain: domain || 'zhihu', score: 52, label: '知乎经验贴', official: false };
  }
  if (/贴吧|论坛|群聊/.test(type)) {
    return { domain: domain || 'forum', score: 42, label: '同学社区讨论', official: false };
  }
  return { domain: domain || 'general', score: 66, label: type || '综合校园来源', official: false };
}
export function getTrafficLight(row, nowTs = Date.now()) {
  const dateStr = row?.verified_at || row?.updated_at || row?.source_date || row?.created_at;
  const sourceDateStr = row?.source_date || row?.source_date_text || '';
  const refDate = parseSafeDate(sourceDateStr) || parseSafeDate(dateStr);
  const verifiedDate = parseSafeDate(row?.verified_at || row?.updated_at);
  const effectiveDate = refDate || verifiedDate || new Date(nowTs - 60 * 86400e3);
  const days = Math.max(0, Math.floor((nowTs - effectiveDate.getTime()) / 86400e3));
  const verifiedDays = verifiedDate ? Math.max(0, Math.floor((nowTs - verifiedDate.getTime()) / 86400e3)) : days;
  const effectiveDays = row?._userVerifiedAt
    ? Math.max(0, Math.floor((nowTs - row._userVerifiedAt) / 86400e3))
    : days;
  const srcYear = effectiveDate.getFullYear();
  if (effectiveDays <= 30) {
    return {
      color: 'green',
      label: '30 天内鲜活',
      shortLabel: '绿灯鲜活',
      isHistorical: false,
      days: effectiveDays,
      verifiedDays,
      freshnessFactor: 1.0,
      dateText: formatDateShort(effectiveDate)
    };
  }
  if (effectiveDays <= 90) {
    return {
      color: 'yellow',
      label: `${effectiveDays} 天前更新`,
      shortLabel: '黄灯留意',
      isHistorical: false,
      days: effectiveDays,
      verifiedDays,
      freshnessFactor: 0.88,
      dateText: formatDateShort(effectiveDate)
    };
  }
  if (effectiveDays > 365) {
    return {
      color: 'yellow',
      label: `历史版本（${srcYear} 年）· 仅供对照`,
      shortLabel: '历史版本',
      isHistorical: true,
      days: effectiveDays,
      verifiedDays,
      freshnessFactor: 0.72,
      dateText: formatDateShort(effectiveDate)
    };
  }
  const months = Math.max(3, Math.round(effectiveDays / 30));
  return {
    color: 'red',
    label: `${months} 个月前收录 · 待复核`,
    shortLabel: '红灯待复核',
    isHistorical: false,
    needsReview: true,
    days: effectiveDays,
    verifiedDays,
    freshnessFactor: 0.76,
    dateText: formatDateShort(effectiveDate)
  };
}
export function computeFinalTrust(row, opts = {}) {
  const source = evaluateSourceTrust(row, opts.customScoreMap);
  const light = getTrafficLight(row, opts.nowTs);
  const crossBonus = (opts.crossSourceCount || 1) >= 3 ? 6 : 0;
  const verifyBonus = Math.min(8, (opts.verifyCount || 0) * 2);
  const finalScore = Math.min(99, Math.max(25, Math.round(source.score * light.freshnessFactor + crossBonus + verifyBonus)));
  return {
    source,
    light,
    finalScore
  };
}
export function predictLifespan(row, title = '', nowDate = new Date()) {
  const light = getTrafficLight(row, nowDate.getTime());
  const text = `${title} ${row?.source_type || ''} ${row?.answer || ''}`;
  const matched = SEASONAL_CYCLES.find(c => c.pattern.test(text));
  if (light.isHistorical) {
    return {
      nextDate: '',
      daysLeft: 0,
      status: 'historical',
      cycleName: matched ? matched.cycleName : '跨学年历史存档',
      suppressInCard: true,
      label: `历史版本（${light.dateText}）· 仅供对照`,
      message: ''
    };
  }
  if (light.needsReview) {
    return {
      nextDate: '',
      daysLeft: 0,
      status: 'expired',
      cycleName: matched ? matched.cycleName : '常规政策保鲜期',
      suppressInCard: true,
      label: light.label,
      message: ''
    };
  }
  const year = nowDate.getFullYear();
  if (matched) {
    const candidates = [];
    for (const y of [year, year + 1]) {
      for (const m of matched.months) { candidates.push(new Date(y, m - 1, 1)); }
    }
    const nextUpdate = candidates.find(d => d.getTime() > nowDate.getTime()) || candidates[candidates.length - 1];
    const daysLeft = Math.max(0, Math.ceil((nextUpdate.getTime() - nowDate.getTime()) / 86400e3));
    const status = daysLeft <= matched.warnBeforeDays ? 'expiring-soon' : (daysLeft <= 60 ? 'watch' : 'stable');
    return {
      nextDate: formatDateShort(nextUpdate),
      daysLeft,
      status,
      cycleName: matched.cycleName,
      suppressInCard: false,
      label: `预计 ${formatDateShort(nextUpdate)} 需复核`,
      message: status === 'expiring-soon'
        ? `即将于 ${formatDateShort(nextUpdate)} 迎来更新季（剩 ${daysLeft} 天），建议提前复核`
        : `预计 ${formatDateShort(nextUpdate)} 需复核（${matched.cycleName}）`
    };
  }
  const baseDate = parseSafeDate(row?.source_date) || parseSafeDate(row?.verified_at) || nowDate;
  const expireAt = new Date(baseDate.getTime() + 180 * 86400e3);
  const daysLeft = Math.ceil((expireAt.getTime() - nowDate.getTime()) / 86400e3);
  const status = daysLeft <= 0 ? 'expired' : (daysLeft <= 25 ? 'expiring-soon' : 'stable');
  return {
    nextDate: formatDateShort(expireAt),
    daysLeft: Math.max(0, daysLeft),
    status,
    cycleName: '180 天常规政策保鲜期',
    suppressInCard: status === 'expired',
    label: status === 'expired' ? '建议复核最新通知' : `预计保鲜至 ${formatDateShort(expireAt)}`,
    message: status === 'expired'
      ? ''
      : status === 'expiring-soon'
        ? `距预测保鲜期届满剩 ${daysLeft} 天（${formatDateShort(expireAt)}）`
        : `预计保鲜至 ${formatDateShort(expireAt)}（剩 ${daysLeft} 天）`
  };
}
export function parseSafeDate(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  const normalized = s.length === 7 && /^\d{4}-\d{2}$/.test(s) ? `${s}-01` : s;
  const ymd = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const day = Number(ymd[3]);
    const d = new Date(y, m - 1, day);
    if (d.getFullYear() !== y || d.getMonth() !== m - 1 || d.getDate() !== day) return null;
    return d;
  }
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function formatDateShort(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '日期未注';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
