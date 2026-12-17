/* ==========================================================================
   WisdomCampus · 快捷命令面板 (Ctrl+K / ⌘K)
   ========================================================================== */

import { appState, bus, esc, setGlobalSchool } from '../lib/bus.js';
import { getSchoolPickerList, searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { toggleThemeWithTransition } from '../lib/master-ux.js';
import { showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-drawer.js';

const SLASH_COMMANDS = [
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
    } catch (err) {
      showToast(err.message || '导出失败', 'error');
    }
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
      <input type="text" id="cmdkInput" class="cmdk-input" value="${esc(initialQuery)}" placeholder="输入问题、学校名，或 /diff、/map、/theme…" autocomplete="off">
      <kbd class="wc-kbd">Esc</kbd>
    </div>
    <div class="cmdk-results" id="cmdkResults" role="listbox"></div>
    <div class="cmdk-foot">
      <span class="caption-5">使用 <kbd class="wc-kbd">↑</kbd> <kbd class="wc-kbd">↓</kbd> 选择 · <kbd class="wc-kbd">↵</kbd> 打开</span>
      <span class="caption-5">快捷跳转</span>
    </div>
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
    try { dlg.close(); } catch {}
    dlg.remove();
  };

  const executeSelected = () => {
    const item = entries[selectedIdx];
    if (!item) return;
    close();
    item.run();
  };

  const highlight = () => {
    resultsEl.querySelectorAll('.cmdk-item').forEach((el, idx) => {
      el.classList.toggle('is-selected', idx === selectedIdx);
      if (idx === selectedIdx) el.scrollIntoView({ block: 'nearest' });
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

      const ansHits = await searchHandbookAnswers(q, { school: appState.school, limit: 5 });
      // 输入已变化或已关闭面板时，丢弃过期的异步检索结果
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
          <button type="button" class="cmdk-item ${idx === 0 ? 'is-selected' : ''}" data-cmdk-idx="${idx}">
            <span class="truncate">${esc(it.label)}</span>
            <span class="caption-5 shrink-0">${esc(it.meta || '')}</span>
          </button>
        `;
      });
    });

    if (!entries.length) {
      html = `<div class="caption-3" style="padding:20px;text-align:center;">没有匹配项，试试输入「清华」「四六级」或「/theme」</div>`;
    }

    selectedIdx = 0;
    resultsEl.innerHTML = html;
    resultsEl.querySelectorAll('[data-cmdk-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedIdx = Number(btn.getAttribute('data-cmdk-idx'));
        executeSelected();
      });
    });
  };

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    selectedIdx = 0;
    const q = input.value.trim();
    // 斜杠命令与清空输入同步匹配，避免防抖未落地时回车执行旧列表
    if (q.startsWith('/') || !q) {
      updateList();
      return;
    }
    timer = setTimeout(updateList, 80);
  });
  input.addEventListener('keydown', async (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (entries.length) { selectedIdx = (selectedIdx + 1) % entries.length; highlight(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (entries.length) { selectedIdx = (selectedIdx - 1 + entries.length) % entries.length; highlight(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const curQ = input.value.trim();
      if (curQ !== lastQuery) {
        clearTimeout(timer);
        await updateList();
      }
      executeSelected();
    } else if (e.key === 'Escape') {
      close();
    }
  });

  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (prevFocus && document.contains(prevFocus)) {
      try { prevFocus.focus({ preventScroll: true }); } catch { try { prevFocus.focus(); } catch {} }
    }
  });

  updateList();
  input.focus();
}
