export const SOURCE_GRADE_LABELS = {
  A: '教务处 / 官网原文',
  B: '官网通知 / 多源整理',
  C: '经验 / 二手整理',
  D: '无可靠出处'
};
export function normalizeGrade(grade) { const g = String(grade || '').trim().toUpperCase(); return ['A', 'B', 'C', 'D'].includes(g) ? g : 'B'; }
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
export function isHistoricalSource(row) {
  if (!row) return false;
  if (row.is_historical || row.isHistorical) return true;
  if (row.trafficLight?.isHistorical) return true;
  const year = Number(String(row.source_date || row.sourceDate || '').slice(0, 4));
  if (Number.isFinite(year) && year > 1900 && year <= 2020) return true;
  return false;
}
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
