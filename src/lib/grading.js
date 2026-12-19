/* ==========================================================================
   WisdomCampus v9.3 · 统一分级口径
   - 「来源等级」A/B/C/D：按出处类型（教务处原文 / 官网通知 / 经验整理 / 无出处）
   - 「可信度分」0–100：按来源数量、时效、外链等综合计算
   两者不是同一维度，界面并排展示时必须显式标注，避免出现「96 分却是 B 级」的误读。
   ========================================================================== */

export const SOURCE_GRADE_LABELS = {
  A: '教务处 / 官网原文',
  B: '官网通知 / 多源整理',
  C: '经验 / 二手整理',
  D: '无可靠出处'
};

export function normalizeGrade(grade) {
  const g = String(grade || '').trim().toUpperCase();
  return ['A', 'B', 'C', 'D'].includes(g) ? g : 'B';
}

/** 可信度分 → 综合等级（唯一口径，所有页面共用） */
export function scoreToGrade(score) {
  const s = Number(score);
  if (!Number.isFinite(s)) return 'B';
  if (s >= 90) return 'A';
  if (s >= 80) return 'B';
  if (s >= 70) return 'C';
  return 'D';
}

export function scoreGradeBadgeClass(score) {
  return `grade-${scoreToGrade(score).toLowerCase()}`;
}

export function sourceGradeText(grade) {
  return `来源 ${normalizeGrade(grade)} 级`;
}

export function sourceGradeTitle(grade) {
  const g = normalizeGrade(grade);
  return `来源 ${g} 级：${SOURCE_GRADE_LABELS[g]}`;
}

/* 历史出处判定：is_historical 标记、时效红绿灯判定历史版本，或来源年份 <= 2020 */
export function isHistoricalSource(row) {
  if (!row) return false;
  if (row.is_historical || row.isHistorical) return true;
  if (row.trafficLight?.isHistorical) return true;
  const year = Number(String(row.source_date || row.sourceDate || '').slice(0, 4));
  if (Number.isFinite(year) && year > 1900 && year <= 2020) return true;
  return false;
}

/**
 * 来源权威度与时效状态解耦后的统一徽章：
 * - 历史出处（is_historical / 年份 <= 2020）：主徽章显示「历史出处 · 仅供对照」，悬停说明原出处等级；
 * - 近 3 年有效 A 级官方文件：绿色「A 级 · 官方现行」；
 * - 其余保持来源等级文案，不冒充现行官方。
 */
export function describeGradeBadge(row) {
  const grade = normalizeGrade(row?.effectiveGrade || row?.grade);
  const historical = isHistoricalSource(row);
  if (historical) {
    return {
      grade,
      historical: true,
      text: '历史出处 · 仅供对照',
      title: `原出处为${grade === 'A' ? '官方文件（A 级）' : `来源 ${grade} 级（${SOURCE_GRADE_LABELS[grade]}）`}，但年份较早，请以学校最新通知为准`,
      cls: 'grade-historical'
    };
  }
  const year = Number(String(row?.source_date || '').slice(0, 4));
  const currentYear = new Date().getFullYear();
  const within3y = !Number.isFinite(year) || year >= currentYear - 3;
  if (grade === 'A' && within3y) {
    return {
      grade,
      historical: false,
      text: 'A 级 · 官方现行',
      title: `${sourceGradeTitle(grade)}（近 3 年有效官方文件，与可信度分不是同一维度）`,
      cls: 'grade-current'
    };
  }
  return {
    grade,
    historical: false,
    text: `来源 ${grade} 级`,
    title: `${sourceGradeTitle(grade)}（与可信度分不是同一维度）`,
    cls: grade === 'A' ? 'grade-current' : ''
  };
}
