import { fmtCount, getMetrics } from './data/metrics.js';
import { esc } from './lib/bus.js';
import { downloadBlobFile, readLS } from './lib/format-utils.js';
import { fetchLast7dQueryStats } from './lib/supabase-extra.js';
import { maskSensitiveInput } from './lib/text-signals.js';
import { mountSubpageChrome } from './subpage-shell.js';
async function initTransparencyPage() {
  const metricsPromise = mountSubpageChrome({ active: 'transparency' });
  const updatedEl = document.getElementById('tpUpdated');
  if (updatedEl) {
    updatedEl.textContent = `更新时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`;
  }
  fetchLast7dQueryStats().then(stat => {
    const lineEl = document.getElementById('tpUsage7dLine');
    const noteEl = document.getElementById('tpUsage7dNote');
    if (lineEl) {
      if (stat.source === 'cloud') {
        lineEl.innerHTML = `最近 7 天共回答 <strong class="mono">${Number(stat.totalQueries) || 0}</strong> 个提问，来自 <strong class="mono">${Number(stat.distinctSchools) || 0}</strong> 所学校。`;
      } else if (stat.totalQueries > 0) {
        lineEl.innerHTML = `本机近 7 天共回答 <strong class="mono">${Number(stat.totalQueries) || 0}</strong> 个提问，涉及 <strong class="mono">${Number(stat.distinctSchools) || 0}</strong> 所学校。`;
      } else { lineEl.textContent = '云端匿名统计尚未启用，此处暂无可展示的真实记录。'; }
    }
    if (noteEl) {
      noteEl.textContent = stat.source === 'cloud'
        ? '数据来源：云端匿名统计汇总（仅记时间、学校、议题编号与是否拒答，零问题原文、零个人信息）。'
        : stat.totalQueries > 0
          ? '当前展示本机近 7 天匿名提问汇总（仅记时间、学校、议题编号与是否拒答，零问题原文、零个人信息）。'
          : '没有记录时不显示数字，避免把"暂无数据"说成"真实为零"。仅统计提问时间、识别出的高校、议题编号与是否拒答四项匿名指标。';
    }
  }).catch(() => {});
  const m = await metricsPromise;
  const answersTxt = m.totalAnswers ? fmtCount(m.totalAnswers) : '正在同步';
  const schoolsTxt = m.totalSchools ? fmtCount(m.totalSchools) : '正在同步';
  const topicsTxt = m.totalTopics ? fmtCount(m.totalTopics) : '正在同步';
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  setText('tpDataMode', m.totalAnswers
    ? `数据口径：实时对齐线上公开条款库（${schoolsTxt} 所高校 · ${answersTxt} 条有效条款）`
    : '数据口径：离线或同步中（绝不编造虚构数字）');
  setText('kAnswers', answersTxt);
  setText('kSchools', schoolsTxt);
  setText('kTopics', topicsTxt);
  setText('kCatalog', String(m.catalogTopics));
  setText('kScenarios', String(m.scenarioCount));
  setText('kTools', String(m.toolCount));
  setText('defAnswersVal', m.totalAnswers ? `${answersTxt} 条` : '同步中');
  setText('defTopicsVal', m.totalTopics ? `${topicsTxt} 个` : '同步中');
  setText('defCatalogVal', `${m.catalogTopics} 篇`);
  setText('defScenariosVal', `${m.scenarioCount} 个`);
  const barsEl = document.getElementById('decayBars');
  if (barsEl) {
    const hbRows = (window.WCHandbookSeed && Array.isArray(window.WCHandbookSeed.rows)) ? window.WCHandbookSeed.rows : [];
    const schedules = window.WCMetabolism?.listSchedules ? window.WCMetabolism.listSchedules() : [];
    const inferFn = window.WCMetabolism?.inferDecayType || window.WCMetabolism?.inferCategory;
    const defs = [
      { id: 'operational', label: '运营层（食堂/快递/场馆/日常运营）', days: '45 天保鲜期', count: 0 },
      { id: 'annual', label: '年度层（选课/四六级/奖学金/转专业）', days: '180 天保鲜期', count: 0 },
      { id: 'cohort', label: '届别层（新生报到/迎新/毕业离校）', days: '270 天保鲜期', count: 0 },
      { id: 'permanent', label: '长期层（学习方法/沟通/学术与心智规范）', days: '365 天保鲜期', count: 0 }
    ];
    hbRows.forEach(r => {
      const cat = typeof inferFn === 'function' ? inferFn(r) : 'annual';
      const hit = defs.find(d => d.id === cat) || defs[1];
      hit.count += 1;
    });
    const totalCatalog = defs.reduce((sum, d) => sum + d.count, 0);
    const maxN = Math.max(1, ...defs.map(d => d.count));
    barsEl.innerHTML = defs.map(d => {
      const pct = Math.max(6, Math.round((d.count / maxN) * 100));
      const share = totalCatalog ? Math.round((d.count / totalCatalog) * 100) : 0;
      const extraHint = d.id === 'operational' && schedules.length ? `（另含 ${schedules.length} 项时刻表模板）` : '';
      return `
        <div style="display:flex;flex-direction:column;gap:6px;"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;"><span class="title-4">${esc(d.label)}</span> <span class="caption-4 mono">${esc(d.days)} · ${d.count} 篇目录 (${share}%)${esc(extraHint)}</span> </div>
          <div class="subpage-bar-track" aria-hidden="true"><div class="subpage-bar-fill" style="width:${pct}%"></div></div></div>
      `;
    }).join('') + (totalCatalog ? `<p class="caption-5">以上四层合计 <strong class="mono">${totalCatalog}</strong> 篇通用手册目录（运营层 ${defs[0].count} + 年度层 ${defs[1].count} + 届别层 ${defs[2].count} + 长期层 ${defs[3].count} = ${totalCatalog}）。</p>` : '');
    if (!hbRows.length) { barsEl.innerHTML = `<p class="body-6 muted">正在等待手册目录加载。</p>`; }
  }
  const logsEl = document.getElementById('recentLogs');
  if (logsEl) {
    const rawCorrs = readLS('wc-v85-corrections', []);
    const corrs = Array.isArray(rawCorrs) ? rawCorrs : [];
    const rawVotes = readLS('wc-v85-my-votes', {});
    const myVotes = rawVotes && typeof rawVotes === 'object' && !Array.isArray(rawVotes) ? rawVotes : {};
    const bookmarks = readLS('wc-bookmarks-v12', []);
    const voteKeys = Object.keys(myVotes);
    const bmCount = Array.isArray(bookmarks) ? bookmarks.length : 0;
    const exportBarHtml = `<div class="row-between" style="margin-bottom:10px;"><span class="caption-4">本机审计概览：核验投票 <strong class="mono">${voteKeys.length}</strong> 次 · 纠错提交 <strong class="mono">${corrs.length}</strong> 条 · 校规笔记 <strong class="mono">${bmCount}</strong> 条</span><button type="button" class="btn ghost sm" id="tpExportAuditBtn">导出本机审计日志 JSON</button></div>`;
    if (!corrs.length && !voteKeys.length && !bmCount) {
      logsEl.innerHTML = `
        <div class="wc-empty"><strong class="title-3">当前本机还没有核验或纠错记录</strong> <p class="body-6 muted">在站内任意证据卡片点击「核对准确」「收藏」或提交「纠错」后，这里会实时显示你的可追溯记录。</p><a class="btn primary sm" href="../">回到首页去查一条规定</a> </div>
      `;
    } else {
      const corrStatusLabel = (s) => {
        if (s === 'approved') return '已通过';
        if (s === 'rejected') return '已驳回';
        return '本机保存（未同步云端）';
      };
      const bmList = Array.isArray(bookmarks) ? bookmarks : [];
      const rows = [
        ...corrs.slice(0, 8).map(c => ({
          tag: '纠错提交',
          title: `${c.school || '高校'} · ${c.questionTitle || '条款纠错'}`,
          meta: `${c.createdAt || '近期'} · ${corrStatusLabel(c.status)}`
        })),
        ...voteKeys.slice(0, 8).map(id => ({
          tag: myVotes[id] === 1 ? '认证准确' : '标记有误',
          title: `条款 #${id}`,
          meta: '已保存在本机'
        })),
        ...bmList.slice(0, 6).map(b => ({
          tag: '校规收藏',
          title: `${b.school || '高校'} · ${b.title || '公开条文'}`,
          meta: b.note ? '含个人脱敏批注 · 仅本机' : '仅保存在本机'
        }))
      ];
      logsEl.innerHTML = `${exportBarHtml}
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${rows.map(r => `
            <div style="padding:12px 16px;border-radius:var(--radius-md);border:1px solid var(--border);background:var(--bg-canvas);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span class="badge accent">${esc(r.tag)}</span>
                <strong class="title-4">${esc(r.title)}</strong> </div><span class="caption-4 mono">${esc(r.meta)}</span> </div>
          `).join('')}
        </div>
      `;
      logsEl.querySelector('#tpExportAuditBtn')?.addEventListener('click', () => {
        const safeCorrs = corrs.map(c => ({
          ...c,
          reason: maskSensitiveInput(String(c?.reason || '')),
          suggestedAnswer: maskSensitiveInput(String(c?.suggestedAnswer || ''))
        }));
        const bmSummary = bmList.map(b => ({ school: b.school || '', title: b.title || '', hasNote: Boolean(b.note), savedAt: b.savedAt || b.updatedAt || null }));
        const payload = JSON.stringify({ exportedAt: new Date().toISOString(), corrections: safeCorrs, votes: myVotes, bookmarkCount: bmCount, bookmarks: bmSummary }, null, 2);
        downloadBlobFile(`WisdomCampus-本机审计日志-${new Date().toISOString().slice(0, 10)}.json`, payload, 'application/json;charset=utf-8');
      });
    }
  }
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTransparencyPage);
} else { initTransparencyPage(); }
