import { appState, bus, esc, setGlobalSchool } from '../lib/bus.js';
import { getSchoolPickerList, searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { toggleThemeWithTransition } from '../lib/master-ux.js';
import { showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
const SLASH_COMMANDS = [
  { id: 'cmd-demo', label: '/demo 开启 60 秒沉浸式实测剧场', meta: '4 幕真库连播：拒答 · 照妖镜 · 双校 PK · 沙盘', run: () => bus.emit('showcase:start', { step: 0 }) },
  { id: 'cmd-pk', label: '/pk 双校 8 维校规护照 PK', meta: '清华 vs 北大 8 维叠加指南针并排对决', run: () => { bus.emit('navigate', { view: 'ask' }); setTimeout(() => { bus.emit('passport:open-pk', { schoolA: '清华大学', schoolB: '北京大学' }); document.getElementById('campusPassportHost')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120); } },
  { id: 'cmd-passport', label: '/passport 我的本科生校规护照', meta: '一次并发体检本校 8 大高频校规与官网直达率', run: () => { bus.emit('navigate', { view: 'ask' }); setTimeout(() => document.getElementById('campusPassportHost')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); } },
  { id: 'cmd-roadmap', label: '/roadmap 本科四年校规防踩坑路线图', meta: '按大一至大四关键节点拉取本校官网红线', run: () => { bus.emit('navigate', { view: 'ask' }); setTimeout(() => document.getElementById('fourYearRoadmapRoot')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); } },
  { id: 'cmd-factcheck', label: '/factcheck AI 幻觉照妖镜', meta: '粘贴 AI 回答或群谣言，逐句朱砂打假与抓串校', run: async () => (await import('./factcheck-arena.js')).openFactCheckArenaDialog({ initialSchool: appState.school || '湖南文理学院' }) },
  { id: 'cmd-simulate', label: '/simulate 资格决策沙盘', meta: '输入个人条件，0ms 推演转专业/四六级/缓考红线', run: async () => (await import('./policy-simulator.js')).openPolicySimulatorDialog({ initialSchool: appState.school || '湖南文理学院' }) },
  { id: 'cmd-notice', label: '/notice 校园通知核验台', meta: '粘贴群通知，对照 365 校官网拆出可勾选清单', run: async () => (await import('./notice-auditor.js')).openNoticeAuditorDialog({ initialSchool: appState.school || '' }) },
  { id: 'cmd-radar', label: '/radar 双校六维政策雷达', meta: '任选两所高校，6 大高频政策并排 SVG 雷达体检', run: () => bus.emit('navigate', { view: 'discover', tab: 'radar' }) },
  { id: 'cmd-screen', label: '/screen 条件选校筛查', meta: '365 校政策反向筛选：按转专业/四六级/宿舍条件挑校', run: () => bus.emit('navigate', { view: 'discover', tab: 'screener' }) },
  { id: 'cmd-report', label: '/report 多校政策深度调研报告', meta: '2–4 校 8 维全景对比研报，支持导出 Markdown 与打印 PDF', run: async () => (await import('./research-report-modal.js')).openResearchReportDialog() },
  { id: 'cmd-calendar', label: '/calendar 本校学年政策日历 (.ics)', meta: '覆盖 12 个月的关键政策节点，官网自动抽截止日期并导出手机日历', run: async () => { const { openPolicyCalendarDialog } = await import('./policy-calendar-modal.js'); openPolicyCalendarDialog(); } },
  { id: 'cmd-audit', label: '/audit 毕业与保研资格全景预警中心', meta: '6 维真库红线体检（学位/挂科/四六级/体测/保研/论文）+ 三校同步压力测试', run: async () => { const { openGraduationAuditDialog } = await import('./graduation-audit-modal.js'); openGraduationAuditDialog(); } },
  { id: 'cmd-aid', label: '/aid 奖助学金与勤工助学全额测算器', meta: '国奖/国励志互斥选优 + 国家助学金/贴息贷款/勤工助学最高叠加测算', run: async () => { const { openScholarshipAidDialog } = await import('./scholarship-aid-modal.js'); openScholarshipAidDialog(); } },
  { id: 'cmd-appeal', label: '/appeal 校园权益申诉与维权证据链工作台', meta: '挂科复核/违纪听证/评奖异议/退费争议：法定倒计时 + A4 申诉卷宗', run: async () => { const { openCampusAppealDialog } = await import('./campus-appeal-modal.js'); openCampusAppealDialog(); } },
  { id: 'cmd-cockpit', label: '/cockpit 我的校园决策驾驶舱', meta: '一站总览毕业红线、奖助叠加额、维权卷宗与整库备份', run: () => { bus.emit('navigate', { view: 'ask' }); setTimeout(() => { bus.emit('cockpit:focus'); }, 120); } },
  { id: 'cmd-backup', label: '/backup 全站本机数据备份与管理', meta: '打包导出或恢复书签、AI 工具历史、课表与回答', run: () => bus.emit('navigate', { view: 'me' }) },
  { id: 'cmd-diff', label: '/diff 清华大学 浙江大学', meta: '逐条对比各校规定', run: () => bus.emit('navigate', { view: 'discover', tab: 'diff', questionNo: 44, schools: ['清华大学', '浙江大学', '湖南文理学院'] }) },
  { id: 'cmd-map', label: '/map 四六级报名', meta: '打开全国各校分布地图', run: () => bus.emit('navigate', { view: 'discover', tab: 'map', query: '44' }) },
  { id: 'cmd-table', label: '/scores 学校收录列表', meta: '查看各校覆盖情况', run: () => bus.emit('navigate', { view: 'discover', tab: 'scores' }) },
  { id: 'cmd-handbook', label: '/handbook 全部政策手册', meta: '按分类浏览公开规定', run: () => bus.emit('navigate', { view: 'handbook' }) },
  { id: 'cmd-timetable', label: '/timetable 单双周课表', meta: '打开我的课表', run: () => bus.emit('navigate', { view: 'timetable' }) },
  { id: 'cmd-pdf', label: '/pdf 导出本校新生入学包', meta: '生成可打印 PDF 手册', run: async () => {
    const sch = appState.school || '清华大学';
    showToast(`正在生成「${sch}」新生入学包 PDF…`, 'info', 3500);
    try {
      const { exportFreshmanPackPdf } = await import('../lib/pdf-export.js');
      const res = await exportFreshmanPackPdf(sch);
      showToast(`已导出 ${res.filename}（${res.summaryText}，共 ${res.pages} 页）`, 'success');
    } catch (err) { showToast(err.message || '导出失败', 'error'); }
  } },
  { id: 'cmd-tools', label: '/tools 4 个 AI 专项工具', meta: '费曼镜子 / 错题诊断 / 论文审稿 / 申请助手', run: () => bus.emit('navigate', { view: 'handbook', subTab: 'tools' }) },
  { id: 'cmd-theme', label: '/theme 切换暖纸亮色 / 暖墨暗色', meta: '切换界面外观', run: () => toggleThemeWithTransition() }
];
export function openCommandPalette(initialQuery = '') {
  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const existing = document.getElementById('wcCmdkDialog');
  if (existing) {
    if (existing.open) { try { existing.close(); } catch { existing.remove(); } }
    else existing.remove();
  }
  const dlg = document.createElement('dialog');
  dlg.id = 'wcCmdkDialog';
  dlg.className = 'cmdk-dialog';
  dlg.setAttribute('aria-label', '快捷跳转');
  dlg.innerHTML = `
    <div class="cmdk-input-row">
      ${iconSvg('search', 'sm')}
      <input type="text" id="cmdkInput" class="cmdk-input" value="${esc(initialQuery)}" placeholder="输入问题、学校名，或 /diff、/map、/theme…" autocomplete="off"><kbd class="wc-kbd">Esc</kbd> </div><div class="cmdk-results" id="cmdkResults" role="listbox"></div><div class="cmdk-foot">
      <span class="caption-5">使用 <kbd class="wc-kbd">↑</kbd> <kbd class="wc-kbd">↓</kbd> 选择 · <kbd class="wc-kbd">↵</kbd> 打开</span> <span class="caption-5 truncate">${esc(appState.school ? `当前锁定：${appState.school}` : '当前范围：全国高校')}</span> </div>
  `;
  document.body.appendChild(dlg);
  dlg.showModal();
  const input = dlg.querySelector('#cmdkInput');
  const resultsEl = dlg.querySelector('#cmdkResults');
  let entries = [];
  let selectedIdx = 0;
  let schoolsCache = [];
  let lastQuery = '';
  let updateSeq = 0;
  getSchoolPickerList().then(list => {
    schoolsCache = list;
    updateList();
  }).catch(() => {});
  const close = () => {
    clearTimeout(timer);
    updateSeq += 1;
    try { dlg.close(); } catch {}
    dlg.remove();
  };
  const executeSelected = () => {
    const item = entries[selectedIdx];
    if (!item) return;
    close();
    Promise.resolve().then(() => item.run()).catch(() => showToast('功能模块加载失败，请检查网络后重试', 'error'));
  };
  const highlight = (shouldScroll = true) => {
    resultsEl.querySelectorAll('.cmdk-item').forEach((el, idx) => {
      const on = idx === selectedIdx;
      el.classList.toggle('is-selected', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && shouldScroll) el.scrollIntoView({ block: 'nearest' });
    });
  };
  const updateList = async () => {
    const q = input.value.trim();
    const mySeq = ++updateSeq;
    lastQuery = q;
    const qLower = q.toLowerCase();
    const groups = [];
    entries = [];
    if (/^\/diff\s+/i.test(q)) {
      const parts = q.replace(/^\/diff\s+/i, '').trim().split(/\s+/).filter(Boolean);
      const matchedSchools = parts.map(p => schoolsCache.find(s => s.school.includes(p))?.school).filter(Boolean);
      const finalSchools = matchedSchools.length >= 2 ? matchedSchools.slice(0, 3) : ['清华大学', '浙江大学', '湖南文理学院'];
      groups.push({
        title: '立即对比',
        items: [{
          label: `逐条对比：${finalSchools.join(' vs ')}`,
          meta: '比学校 · 逐条对比',
          run: () => bus.emit('navigate', { view: 'discover', tab: 'diff', questionNo: 44, schools: finalSchools })
        }]
      });
    }
    const cmdHits = !q
      ? SLASH_COMMANDS
      : q.startsWith('/')
        ? SLASH_COMMANDS.filter(c => c.label.toLowerCase().startsWith(qLower))
        : SLASH_COMMANDS.filter(c => c.label.toLowerCase().includes(qLower) || c.meta.includes(q));
    if (cmdHits.length) {
      groups.push({ title: '常用功能', items: cmdHits });
    }
    if (q && !q.startsWith('/')) {
      const schHits = schoolsCache
        .filter(s => `${s.school} ${s.city}`.toLowerCase().includes(qLower))
        .slice(0, 4)
        .map(s => ({
          label: `切换到：${s.school}（${s.city}）`,
          meta: s.score != null
            ? `完整度 ${s.score} 分 · 直达 ${s.direct != null ? s.direct : s.linkCount} 条 / 共 ${s.total} 问`
            : (s.direct != null ? `本校直达 ${s.direct} 条 / 共 ${s.total} 问` : `共 ${s.total} 问`),
          run: () => {
            setGlobalSchool(s.school);
            showToast(`已切换为「${s.school}」`, 'success');
          }
        }));
      if (schHits.length) groups.push({ title: '切换学校', items: schHits });
      const ansHits = await searchHandbookAnswers(q, { school: appState.school, noFullFallback: true, limit: 5 });
      if (mySeq !== updateSeq || !dlg.isConnected) return;
      if (ansHits.length) {
        groups.push({
          title: '公开规定原文直达',
          items: ansHits.map(r => ({
            label: `${r.school} · ${r.title}`,
            meta: r.source_date || '近期核验',
            run: () => openEvidenceInspector(r)
          }))
        });
      }
      groups.push({
        title: '直接提问',
        items: [{
          label: `查询「${q}」的官网出处`,
          meta: '查政策',
          run: () => bus.emit('navigate', { view: 'ask', q })
        }]
      });
    }
    let html = '';
    groups.forEach(g => {
      html += `<div class="cmdk-group-label">${esc(g.title)}</div>`;
      g.items.forEach(it => {
        const idx = entries.length;
        entries.push(it);
        html += `
          <button type="button" class="cmdk-item ${idx === 0 ? 'is-selected' : ''}" data-cmdk-idx="${idx}" role="option" aria-selected="${idx === 0 ? 'true' : 'false'}"><span class="truncate">${esc(it.label)}</span> <span class="caption-5 shrink-0">${esc(it.meta || '')}</span> </button>
        `;
      });
    });
    if (!entries.length) { html = `<div class="caption-3" style="padding:20px;text-align:center;">没有匹配项，试试输入「清华」「四六级」或「/theme」</div>`; }
    selectedIdx = 0;
    resultsEl.innerHTML = html;
    resultsEl.querySelectorAll('[data-cmdk-idx]').forEach(btn => {
      btn.addEventListener('pointerenter', () => {
        selectedIdx = Number(btn.getAttribute('data-cmdk-idx'));
        highlight(false);
      });
      btn.addEventListener('click', () => { selectedIdx = Number(btn.getAttribute('data-cmdk-idx')); executeSelected(); });
    });
  };
  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    selectedIdx = 0;
    const q = input.value.trim();
    if (q.startsWith('/') || !q) { updateList(); return; }
    timer = setTimeout(updateList, 80);
  });
  input.addEventListener('keydown', async (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (entries.length) { selectedIdx = (selectedIdx + 1) % entries.length; highlight(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (entries.length) { selectedIdx = (selectedIdx - 1 + entries.length) % entries.length; highlight(); }
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (entries.length) { selectedIdx = 0; highlight(); }
    } else if (e.key === 'End') {
      e.preventDefault();
      if (entries.length) { selectedIdx = entries.length - 1; highlight(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const curQ = input.value.trim();
      if (curQ !== lastQuery) { clearTimeout(timer); await updateList(); }
      executeSelected();
    } else if (e.key === 'Escape') { close(); }
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', () => {
    clearTimeout(timer);
    updateSeq += 1;
    dlg.remove();
    if (prevFocus && document.contains(prevFocus)) {
      try { prevFocus.focus({ preventScroll: true }); } catch { try { prevFocus.focus(); } catch {} }
    }
  });
  updateList();
  input.focus();
}
