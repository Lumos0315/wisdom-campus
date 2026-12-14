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
