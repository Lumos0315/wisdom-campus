import { listBookmarks } from '../lib/bookmarks.js';
import { appState, bus, esc } from '../lib/bus.js';
import {
  APPEAL_DRAFT_STORAGE_KEY,
  DEFAULT_APPEAL_DRAFT,
  buildAppealDossier,
  normalizeAppealDraft
} from '../lib/campus-appeal-engine.js';
import { downloadBlobFile, readLS, sanitizeFilename } from '../lib/format-utils.js';
import {
  DEFAULT_STUDENT_PROFILE,
  GRAD_AUDIT_STORAGE_KEY,
  normalizeStudentProfile
} from '../lib/graduation-audit-engine.js';
import { iconSvg } from '../lib/icons.js';
import {
  DEFAULT_AID_PROFILE,
  SCHOLARSHIP_PROFILE_STORAGE_KEY,
  normalizeAidProfile,
  runScholarshipAidAudit
} from '../lib/scholarship-aid-engine.js';
import { maskSensitiveInput } from '../lib/text-signals.js';
import {
  POLICY_CALENDAR_BACKUP_KEY,
  buildWorkspaceBackupBundle
} from '../lib/workspace-backup.js';
import { showToast } from './feedback.js';

export function buildDecisionCockpitSummary({
  school = '',
  gradProfile = null,
  aidProfile = null,
  appealDraft = null,
  bookmarksCount = 0,
  calendarCount = 0,
  timetableCount = 0
} = {}) {
  const targetSchool = String(school || '').trim() || '湖南文理学院';
  const gp = normalizeStudentProfile(gradProfile || DEFAULT_STUDENT_PROFILE);
  const ap = normalizeAidProfile(aidProfile || DEFAULT_AID_PROFILE);
  const ad = normalizeAppealDraft(appealDraft || DEFAULT_APPEAL_DRAFT);

  const aidQuick = runScholarshipAidAudit({ school: targetSchool, profile: ap, schoolRows: [] });
  const appealQuick = buildAppealDossier({ school: targetSchool, draft: ad, schoolRows: [] });

  const gradRisk = gp.hasDisciplineRecord || gp.failedCredits >= 10 || gp.peScore < 50 || gp.gpa < 2.0 || gp.thesisDupPct > 20
    ? 'alert'
    : (gp.failedCredits > 0 || gp.gpa < 2.35 || gp.thesisDupPct > 15 || gp.peScore < 60 || gp.cet4 < 425 ? 'warn' : 'safe');

  const grad = {
    grade: gp.grade,
    gpa: gp.gpa,
    rankPct: gp.rankPct,
    failedCredits: gp.failedCredits,
    peScore: gp.peScore,
    cet4: gp.cet4,
    risk: gradRisk,
    headline: gradRisk === 'alert'
      ? '存在毕业/学位红线风险'
      : (gradRisk === 'warn' ? '建议复核挂科、体测、四级或论文指标' : '当前档案状态稳健')
  };
  const aid = {
    maxGrantTotal: aidQuick.maxGrantTotal,
    maxWithLoanTotal: aidQuick.maxWithLoanTotal,
    conflictCount: aidQuick.conflicts.length
  };
  const appeal = {
    scenarioLabel: appealQuick.scenario.short,
    readinessScore: appealQuick.readinessScore,
    urgency: appealQuick.deadline.urgency,
    daysLeft: appealQuick.deadline.daysLeft
  };
  const assets = {
    bookmarks: Math.max(0, Number(bookmarksCount) || 0),
    calendarNodes: Math.max(0, Number(calendarCount) || 0),
    timetableCourses: Math.max(0, Number(timetableCount) || 0)
  };

  return {
    school: targetSchool,
    grad,
    aid,
    appeal,
    assets,
    priorityActions: buildCockpitPriorityActions({ grad, aid, appeal, assets })
  };
}

export function buildCockpitPriorityActions({ grad, aid, appeal, assets } = {}) {
  const list = [];
  if (appeal?.urgency === 'urgent' || appeal?.urgency === 'expired') {
    list.push({
      level: 'critical',
      target: 'appeal',
      badge: appeal.urgency === 'expired' ? '申诉逾期' : '申诉倒计时',
      text: appeal.urgency === 'expired'
        ? `「${appeal.scenarioLabel}」常规时限已逾期 ${Math.abs(appeal.daysLeft || 0)} 天，请立即附不可抗力说明留痕递交`
        : `「${appeal.scenarioLabel}」距离截止仅剩 ${appeal.daysLeft ?? 0} 天，今日务必完成书面签收留痕`,
      cta: '去申诉台'
    });
  }
  if (grad?.risk === 'alert') {
    list.push({
      level: 'critical',
      target: 'grad',
      badge: '毕业红线',
      text: `${grad.grade}档案触及高危红线（GPA ${Number(grad.gpa).toFixed(2)} / 挂科 ${grad.failedCredits} 学分），立即核验本校 6 维条款`,
      cta: '6 维体检'
    });
  }
  if (appeal && appeal.readinessScore < 80) {
    list.push({
      level: 'high',
      target: 'appeal',
      badge: '证据待补',
      text: `「${appeal.scenarioLabel}」证据链完备度 ${appeal.readinessScore}%，补齐核心原件后再正式递交`,
      cta: '补齐证据'
    });
  }
  if (grad?.risk === 'warn') {
    list.push({
      level: 'medium',
      target: 'grad',
      badge: '学业预警',
      text: grad.headline,
      cta: '复核指标'
    });
  }
  if (aid && aid.conflictCount > 0) {
    list.push({
      level: 'medium',
      target: 'aid',
      badge: '奖助互斥',
      text: `检测到 ${aid.conflictCount} 处奖助互斥/核实项，当前最优可叠加 ¥${Number(aid.maxGrantTotal || 0).toLocaleString('zh-CN')}/年`,
      cta: '看选优方案'
    });
  }
  if (!list.length) {
    list.push({
      level: 'tip',
      target: assets?.calendarNodes ? 'aid' : 'calendar',
      badge: '状态稳健',
      text: assets?.calendarNodes
        ? `毕业底线稳健，可核验 ¥${Number(aid?.maxGrantTotal || 0).toLocaleString('zh-CN')}/年合规奖助通道`
        : '核心指标稳健，建议勾选学年政策日历关键节点避免错过申请死线',
      cta: assets?.calendarNodes ? '奖助测算' : '勾选日历'
    });
  }
  return list.slice(0, 3);
}

export function formatDecisionCockpitBriefMarkdown(summary) {
  if (!summary) return '';
  const today = new Date().toISOString().slice(0, 10);
  const lines = [
    `# ${summary.school || '当前高校'} · 校园全站决策驾驶舱简报`,
    `> 生成日期：${today} ｜ 数据来源：本机跨引擎联动（已自动隐私脱敏）`,
    '',
    '## 一、核心引擎快照',
    `- **毕业与保研预警**：${summary.grad?.grade || '大三'} · GPA ${Number(summary.grad?.gpa || 0).toFixed(2)}（前 ${summary.grad?.rankPct || 0}% · 挂科 ${summary.grad?.failedCredits || 0} 学分）— ${summary.grad?.headline || ''}`,
    `- **奖助学金最优叠加**：无偿奖助 + 勤工 **¥${Number(summary.aid?.maxGrantTotal || 0).toLocaleString('zh-CN')}/年**（含贴息助学贷款 ¥${Number(summary.aid?.maxWithLoanTotal || 0).toLocaleString('zh-CN')}/年；互斥提示 ${summary.aid?.conflictCount || 0} 处）`,
    `- **校园权益申诉**：${summary.appeal?.scenarioLabel || '成绩复核'} · 证据完备度 **${summary.appeal?.readinessScore ?? 0}%**${summary.appeal?.daysLeft != null ? `（距截止 ${summary.appeal.daysLeft < 0 ? `已逾期 ${Math.abs(summary.appeal.daysLeft)}` : `剩 ${summary.appeal.daysLeft}`} 天）` : ''}`,
    `- **本机知识资产**：批注笔记 ${summary.assets?.bookmarks || 0} 条 · 已勾死线 ${summary.assets?.calendarNodes || 0} 项 · 课表课程 ${summary.assets?.timetableCourses || 0} 门`,
    '',
    '## 二、跨引擎优先行动队列',
    ...(summary.priorityActions || []).map((act, idx) => `${idx + 1}. **[${act.badge}]** ${act.text}`)
  ];
  return maskSensitiveInput(lines.join('\n').trim());
}

function countCalendarNodes() {
  const map = readLS(POLICY_CALENDAR_BACKUP_KEY, {});
  if (!map || typeof map !== 'object' || Array.isArray(map)) return 0;
  return Object.values(map).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
}

export function mountDecisionCockpit(host) {
  if (!host) return () => {};
  let disposed = false;

  const render = () => {
    if (disposed || !host.isConnected) return;
    const asPlainObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
    const savedGrad = asPlainObj(readLS(GRAD_AUDIT_STORAGE_KEY, null));
    const savedAid = asPlainObj(readLS(SCHOLARSHIP_PROFILE_STORAGE_KEY, null));
    const savedAppeal = asPlainObj(readLS(APPEAL_DRAFT_STORAGE_KEY, null));
    const tt = readLS('wc-v8-tt-courses', []);
    const summary = buildDecisionCockpitSummary({
      school: appState.school || '湖南文理学院',
      gradProfile: savedGrad,
      aidProfile: savedAid,
      appealDraft: savedAppeal,
      bookmarksCount: listBookmarks().length,
      calendarCount: countCalendarNodes(),
      timetableCount: Array.isArray(tt) ? tt.length : 0
    });

    const gradBadgeCls = summary.grad.risk === 'alert' ? 'grade-d' : (summary.grad.risk === 'warn' ? 'grade-b' : 'grade-a');

    host.innerHTML = `
      <div class="dc-shell stack-md">
        <div class="wc-section-head">
          <div>
            <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>全站数据互通 · 本机零隐私上传</span>
            <h2 class="heading-2 mt-xs">我的校园决策驾驶舱</h2>
            <p class="body-6 muted mt-xs">当前锚定 <strong class="text-primary">${esc(summary.school)}</strong>：毕业红线、奖助测算、权益申诉与全站档案实时联动，一键直达工作台或整库备份。</p>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="dcQuickCalendarBtn">${iconSvg('calendar', 'sm')} 学年政策日历</button>
            <button type="button" class="btn ghost sm" id="dcExportBriefBtn">${iconSvg('file-text', 'sm')} 导出决策简报 .md</button>
            <button type="button" class="btn primary sm" id="dcQuickBackupBtn">${iconSvg('download', 'sm')} 一键备份全站档案</button>
          </div>
        </div>

        ${summary.priorityActions?.length ? `
          <div class="surface-paper stack-xs" id="dcPriorityStrip" role="region" aria-label="跨引擎优先行动建议">
            <div class="row-between">
              <span class="caption-3 text-accent"><strong>${iconSvg('clock', 'xs')} 跨引擎优先行动队列</strong></span>
              <span class="caption-5 muted">按紧急度自动聚合毕业 · 奖助 · 申诉三端状态</span>
            </div>
            <div class="stack-xs">
              ${summary.priorityActions.map(act => `
                <div class="row-between" style="gap:8px;flex-wrap:wrap;">
                  <div class="row-sm min-w-0" style="flex:1;min-width:200px;">
                    <span class="badge ${act.level === 'critical' ? 'grade-d' : (act.level === 'high' || act.level === 'medium' ? 'grade-b' : 'grade-a')} shrink-0">${esc(act.badge)}</span>
                    <span class="caption-4 text-primary">${esc(act.text)}</span>
                  </div>
                  <button type="button" class="btn link caption-5 shrink-0" data-dc-action-target="${esc(act.target)}">${esc(act.cta)} ${iconSvg('arrow-right', 'xs')}</button>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="dc-grid">
          <article class="wc-card dc-card stack-sm" data-dc-card="grad">
            <div class="row-between">
              <span class="caption-3 text-accent"><strong>${iconSvg('graduation-cap', 'sm')} 毕业与保研预警</strong></span>
              <span class="badge ${gradBadgeCls}">${esc(summary.grad.grade)}</span>
            </div>
            <div class="dc-metric-line">
              <strong class="title-2 mono">GPA ${summary.grad.gpa.toFixed(2)}</strong>
              <span class="caption-4 muted">前 ${summary.grad.rankPct}% · 挂科 ${summary.grad.failedCredits} 学分</span>
            </div>
            <p class="caption-4 text-primary">${esc(summary.grad.headline)}</p>
            <div class="pt-sm border-t" style="margin-top:auto;">
              <button type="button" class="btn ghost sm" id="dcOpenGradBtn">打开 6 维真库体检 ${iconSvg('arrow-right', 'xs')}</button>
            </div>
          </article>

          <article class="wc-card dc-card is-featured stack-sm" data-dc-card="aid">
            <div class="row-between">
              <span class="caption-3 text-accent"><strong>${iconSvg('trophy', 'sm')} 奖助学金全额测算</strong></span>
              <span class="badge accent">${summary.aid.conflictCount ? `已避开 ${summary.aid.conflictCount} 处互斥` : '互斥选优'}</span>
            </div>
            <div class="dc-metric-line">
              <strong class="title-2 mono text-accent">¥${summary.aid.maxGrantTotal.toLocaleString('zh-CN')}</strong>
              <span class="caption-4 muted">含贴息贷 ¥${summary.aid.maxWithLoanTotal.toLocaleString('zh-CN')}/年</span>
            </div>
            <p class="caption-4 text-primary">自动核验国奖、国励志、助学金与勤工助学合法最高叠加额</p>
            <div class="pt-sm border-t" style="margin-top:auto;">
              <button type="button" class="btn primary sm" id="dcOpenAidBtn">进入奖助全额测算 ${iconSvg('arrow-right', 'xs')}</button>
            </div>
          </article>

          <article class="wc-card dc-card stack-sm" data-dc-card="appeal">
            <div class="row-between">
              <span class="caption-3 text-accent"><strong>${iconSvg('shield-check', 'sm')} 权益申诉与维权卷宗</strong></span>
              <span class="badge ${summary.appeal.urgency === 'urgent' || summary.appeal.urgency === 'expired' ? 'grade-d' : (summary.appeal.readinessScore >= 80 ? 'grade-a' : 'grade-b')}">证据 ${summary.appeal.readinessScore}%</span>
            </div>
            <div class="dc-metric-line">
              <strong class="title-3">${esc(summary.appeal.scenarioLabel)}</strong>
              <span class="caption-4 muted">${summary.appeal.daysLeft == null ? '教育部令第 41 号护栏' : (summary.appeal.daysLeft < 0 ? `已逾期 ${Math.abs(summary.appeal.daysLeft)} 天` : (summary.appeal.daysLeft === 0 ? '今日截止（请立即提交）' : `剩 ${summary.appeal.daysLeft} 天`))}</span>
            </div>
            <p class="caption-4 text-primary">5 大高频维权场景，一键生成脱敏 A4 申诉书与理性沟通话术</p>
            <div class="pt-sm border-t" style="margin-top:auto;">
              <button type="button" class="btn ghost sm" id="dcOpenAppealBtn">打开申诉证据工作台 ${iconSvg('arrow-right', 'xs')}</button>
            </div>
          </article>

          <article class="wc-card dc-card stack-sm" data-dc-card="assets">
            <div class="row-between">
              <span class="caption-3 text-accent"><strong>${iconSvg('layers', 'sm')} 本机知识资产与死线</strong></span>
              <span class="badge grade-a">100% 本机</span>
            </div>
            <div class="dc-asset-pills">
              <div class="dc-asset-pill"><strong class="mono">${summary.assets.bookmarks}</strong><span class="caption-5">批注笔记</span></div>
              <div class="dc-asset-pill"><strong class="mono">${summary.assets.calendarNodes}</strong><span class="caption-5">已勾死线</span></div>
              <div class="dc-asset-pill"><strong class="mono">${summary.assets.timetableCourses}</strong><span class="caption-5">课表课程</span></div>
            </div>
            <p class="caption-4 text-primary">全部引擎档案已纳入 JSON 整库备份，换机一键无损还原</p>
            <div class="pt-sm border-t row-sm" style="margin-top:auto;">
              <button type="button" class="btn ghost sm" id="dcGoMeBtn">管理我的档案 ${iconSvg('arrow-right', 'xs')}</button>
            </div>
          </article>
        </div>
      </div>
    `;

    host.querySelector('#dcOpenGradBtn')?.addEventListener('click', async () => {
      try {
        const { openGraduationAuditDialog } = await import('./graduation-audit-modal.js');
        if (disposed || !host.isConnected) return;
        openGraduationAuditDialog({ initialSchool: appState.school || '' });
      } catch { showToast('毕业预警模块加载失败，请检查网络后重试', 'error'); }
    });
    host.querySelector('#dcOpenAidBtn')?.addEventListener('click', async () => {
      try {
        const { openScholarshipAidDialog } = await import('./scholarship-aid-modal.js');
        if (disposed || !host.isConnected) return;
        openScholarshipAidDialog({ initialSchool: appState.school || '' });
      } catch { showToast('奖助测算模块加载失败，请检查网络后重试', 'error'); }
    });
    host.querySelector('#dcOpenAppealBtn')?.addEventListener('click', async () => {
      try {
        const { openCampusAppealDialog } = await import('./campus-appeal-modal.js');
        if (disposed || !host.isConnected) return;
        openCampusAppealDialog({ initialSchool: appState.school || '' });
      } catch { showToast('申诉工作台模块加载失败，请检查网络后重试', 'error'); }
    });
    host.querySelector('#dcQuickCalendarBtn')?.addEventListener('click', async () => {
      try {
        const { openPolicyCalendarDialog } = await import('./policy-calendar-modal.js');
        if (disposed || !host.isConnected) return;
        openPolicyCalendarDialog({ initialSchool: appState.school || '' });
      } catch { showToast('学年日历模块加载失败，请检查网络后重试', 'error'); }
    });
    host.querySelector('#dcGoMeBtn')?.addEventListener('click', () => bus.emit('navigate', { view: 'me' }));
    host.querySelector('#dcExportBriefBtn')?.addEventListener('click', () => {
      const md = formatDecisionCockpitBriefMarkdown(summary);
      const fname = `${sanitizeFilename(`WisdomCampus-${maskSensitiveInput(summary.school)}-决策驾驶舱简报-${new Date().toISOString().slice(0, 10)}`)}.md`;
      if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) {
        showToast(`已导出脱敏决策简报 ${fname}`, 'success', 3400);
      }
    });
    host.querySelectorAll('[data-dc-action-target]').forEach(btn => btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-dc-action-target');
      if (target === 'grad') host.querySelector('#dcOpenGradBtn')?.click();
      else if (target === 'aid') host.querySelector('#dcOpenAidBtn')?.click();
      else if (target === 'appeal') host.querySelector('#dcOpenAppealBtn')?.click();
      else if (target === 'calendar') host.querySelector('#dcQuickCalendarBtn')?.click();
      else if (target === 'me') host.querySelector('#dcGoMeBtn')?.click();
    }));
    host.querySelector('#dcQuickBackupBtn')?.addEventListener('click', () => {
      const bundle = buildWorkspaceBackupBundle();
      const fname = `${sanitizeFilename(`WisdomCampus-全站决策驾驶舱备份-${new Date().toISOString().slice(0, 10)}`)}.json`;
      if (downloadBlobFile(fname, JSON.stringify(bundle, null, 2), 'application/json;charset=utf-8')) {
        showToast(`已打包导出 ${fname}（含 ${bundle.counts.profiles || 0} 项引擎档案与 ${bundle.counts.bookmarks} 条批注）`, 'success', 4200);
      }
    });
  };

  render();
  const offSchool = bus.on('school:change', render);
  const offBm = bus.on('bookmarks:change', render);
  const offProfiles = bus.on('profiles:change', render);
  return () => {
    disposed = true;
    offSchool();
    offBm();
    offProfiles();
  };
}
