/* =====================================================================
   WisdomCampus v9.1.0 全局 Ctrl+K / ⌘K 命令面板
   - 原生 <dialog closedby="any"> 浮层；
   - 一键瞬搜校园生存手册、4 个 AI 专项工具、快捷视图跳转与浅色/深色主题切换；
   - 支持 ↑↓ 键盘选择与 Enter 直达。
   ===================================================================== */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function bindLightDismiss(dialog) {
    if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
    const outside = e => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressed = false;
    dialog.addEventListener('pointerdown', e => { pressed = outside(e); });
    dialog.addEventListener('pointerup', e => { if (pressed && outside(e)) dialog.close(); });
  }

  const RETAINED_AI_TOOLS = new Set(['feynman', 'mistake-gene', 'paper-debate', 'appeal-helper']);

  function buildCatalog() {
    const items = [
      { group: '快捷导航', icon: '问', label: '新建校园提问', meta: '问问题', run: () => { if (root.switchView) root.switchView('ask'); if (root.resetAskSession) root.resetAskSession(); } },
      { group: '快捷导航', icon: '坛', label: '论坛 · 经验传承馆（看攻略、时刻表与待核验）', meta: '论坛', run: () => { if (root.switchView) root.switchView('forum'); } },
      { group: '快捷导航', icon: '捞', label: '打开群聊经验打捞器（粘贴拆卡）', meta: '打捞器', run: () => { if (root.WCLiving) root.WCLiving.openSalvageModal(); } },
      { group: '快捷导航', icon: '账', label: '公开透明账本与数据清单（/transparency）', meta: '透明面板', run: () => { window.open('transparency/', '_blank', 'noopener'); } },
      { group: '快捷导航', icon: '市', label: '广场 · 校园此刻集市（二手/组队/情报）', meta: '广场', run: () => { if (root.switchView) root.switchView('plaza'); } },
      { group: '快捷导航', icon: '信', label: '打开站内校园私信抽屉', meta: '私信', run: () => { if (root.WCDM) root.WCDM.open(); } },
      { group: '快捷导航', icon: '册', label: '高校手册与 4 个 AI 专项工具', meta: '手册', run: () => { if (root.switchView) root.switchView('toolbox'); } },
      { group: '快捷导航', icon: '课', label: '课表（AI 识别 / 7 天编辑）', meta: '课表', run: () => { if (root.switchView) root.switchView('timetable'); } },
      { group: '快捷导航', icon: '校', label: '我的传承档案 · 绑定我的学校 / 导出纪念卡', meta: '我的', run: () => { if (root.switchView) root.switchView('me'); } },
      { group: '外观与模式', icon: '色', label: '切换浅色 / 深色主题', meta: '主题', run: () => { if (root.WCTheme) root.WCTheme.toggle(); } },
      { group: '外观与模式', icon: '静', label: '切换静谧模式（暂停背景动效）', meta: '无障碍', run: () => { if (root.WCQuietMotion) root.WCQuietMotion.setQuiet(!root.WCQuietMotion.isQuiet()); } }
    ];
    if (root.WCModules && Array.isArray(root.WCModules.modules)) {
      root.WCModules.modules.filter(m => RETAINED_AI_TOOLS.has(m.id)).forEach(m => {
        items.push({
          group: '4 个 AI 专项工具',
          icon: 'AI',
          label: `${m.name} — ${m.description}`,
          kw: `${m.name} ${m.description} ${(m.keywords || []).join(' ')}`,
          meta: m.trackName || 'AI 工具',
          run: () => {
            if (root.switchView) root.switchView('ask');
            if (typeof root.send === 'function') root.send((m.examples && m.examples[0]) || m.name, { module: m.id, fromGrid: true });
          }
        });
      });
    }
    if (root.WCHandbookSeed && Array.isArray(root.WCHandbookSeed.rows)) {
      root.WCHandbookSeed.rows.forEach(r => {
        items.push({
          group: '通用校园生存手册目录',
          icon: '目',
          label: r.title,
          kw: `${r.title} ${r.body || ''} ${(r.tags || []).join(' ')}`,
          meta: '4 步解法',
          run: () => {
            if (root.switchView) root.switchView('ask');
            if (typeof root.send === 'function') root.send(r.title);
          }
        });
      });
    }
    return items;
  }

  function open() {
    const old = document.querySelector('dialog.wc-cmd-dialog');
    if (old) { try { old.close(); } catch {} old.remove(); }

    const all = buildCatalog();
    const dialog = document.createElement('dialog');
    dialog.className = 'wc-cmd-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-label', '全局命令与检索面板');
    dialog.innerHTML = `
      <div class="cmd-shell">
        <div class="cmd-input-row">
          <span class="wc-glyph glyph-search" aria-hidden="true"></span>
          <input id="cmdInput" type="text" placeholder="输入关键词直达：挂科 / 快递时间 / 打捞 / 透明账本…" autocomplete="off" autofocus>
          <button class="xhs-close" style="position:static" type="button" id="cmdClose" aria-label="关闭命令面板">✕</button>
        </div>
        <div class="cmd-results" id="cmdResults" role="listbox"></div>
        <div class="cmd-foot">
          <span>↑↓ 选择 · Enter 直达 · Esc 关闭</span>
          <span>通用手册目录 · 4 个 AI 工具</span>
        </div>
      </div>`;
    document.body.appendChild(dialog);
    bindLightDismiss(dialog);

    const input = dialog.querySelector('#cmdInput');
    const listBox = dialog.querySelector('#cmdResults');
    let shown = [];
    let activeIdx = 0;

    function render(q) {
      const kw = String(q || '').trim().toLowerCase();
      if (!kw) {
        shown = all.slice(0, 13);
      } else {
        shown = all.filter(it => `${it.label} ${it.kw || ''} ${it.meta}`.toLowerCase().includes(kw)).slice(0, 18);
      }
      activeIdx = 0;
      if (!shown.length) {
        listBox.innerHTML = `<button class="cmd-item active" type="button" data-ask-raw="1"><span>💡</span><span>直接向 WisdomCampus 提问「${esc(q)}」</span><em>Enter</em></button>`;
        listBox.querySelector('[data-ask-raw]').addEventListener('click', () => {
          dialog.close();
          if (root.switchView) root.switchView('ask');
          if (typeof root.send === 'function') root.send(q);
        });
        return;
      }
      let lastGroup = '';
      listBox.innerHTML = shown.map((it, i) => {
        const gh = it.group !== lastGroup ? `<div class="cmd-group-label">${esc(it.group)}</div>` : '';
        lastGroup = it.group;
        return `${gh}<button class="cmd-item${i === 0 ? ' active' : ''}" type="button" role="option" data-cidx="${i}"><span>${it.icon}</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.label)}</span><em>${esc(it.meta)}</em></button>`;
      }).join('');
      listBox.querySelectorAll('[data-cidx]').forEach(btn => btn.addEventListener('click', () => {
        const it = shown[Number(btn.dataset.cidx)];
        dialog.close();
        if (it && it.run) it.run();
      }));
    }

    render('');
    input.addEventListener('input', () => render(input.value));
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dialog.close();
        return;
      }
      const btns = Array.from(listBox.querySelectorAll('.cmd-item'));
      if (!btns.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeIdx = (activeIdx + 1) % btns.length;
        btns.forEach((b, i) => b.classList.toggle('active', i === activeIdx));
        btns[activeIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeIdx = (activeIdx - 1 + btns.length) % btns.length;
        btns.forEach((b, i) => b.classList.toggle('active', i === activeIdx));
        btns[activeIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        btns[activeIdx].click();
      }
    });
    dialog.querySelector('#cmdClose').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    setTimeout(() => input.focus(), 20);
  }

  root.WCCommand = { open };
})(typeof globalThis !== 'undefined' ? globalThis : this);
