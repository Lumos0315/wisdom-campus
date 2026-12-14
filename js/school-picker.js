/* =====================================================================
   WisdomCampus v6.0 全国 130 所高校统一选择器 & 我的学校偏好
   - 补全此前除「通用 / 湖南文理学院」之外缺失的全国高校选择能力；
   - 支持按校名、简称或城市瞬时搜索（如输入“长沙”“清华”“文理”）；
   - 支持自助输入未收录高校名称并安全写入/记住本机「我的学校」偏好；
   - 展示归属时同时兼容 school_id 与未迁库时的校名 tag，零丢标签。
   ===================================================================== */
(function (root) {
  'use strict';

  const MY_SCHOOL_KEY = 'wc-my-school-v1';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function getMySchool() {
    try {
      const raw = JSON.parse(localStorage.getItem(MY_SCHOOL_KEY) || 'null');
      return raw && raw.name ? raw : null;
    } catch { return null; }
  }

  function setMySchool(school) {
    try {
      if (!school || !school.name) localStorage.removeItem(MY_SCHOOL_KEY);
      else localStorage.setItem(MY_SCHOOL_KEY, JSON.stringify({ id: school.id || '', name: school.name, city: school.city || '' }));
    } catch {}
  }

  function realSchools(schools) {
    const base = Array.isArray(schools) && schools.length ? schools : ((root.WCCommunity && root.WCCommunity.SCHOOL_CATALOG) || []);
    const seen = new Set();
    const out = [];
    base.filter(s => s && s.name && !s.is_demo).forEach(s => {
      if (seen.has(s.name)) return;
      seen.add(s.name);
      out.push(s);
    });
    // 把湖南文理学院和用户常选的「我的学校」前置，其余按城市/名称清晰排列
    const mine = getMySchool();
    out.sort((a, b) => {
      if (mine && a.name === mine.name) return -1;
      if (mine && b.name === mine.name) return 1;
      if (a.name === '湖南文理学院') return -1;
      if (b.name === '湖南文理学院') return 1;
      return String(a.city || 'zzz').localeCompare(String(b.city || 'zzz'), 'zh-CN') || a.name.localeCompare(b.name, 'zh-CN');
    });
    return out;
  }

  /* 解析任意帖子/提问的显示校名：同时兼容 school_id 与校名 tag */
  function schoolNameOf(row, schools) {
    const list = Array.isArray(schools) && schools.length ? schools : ((root.WCCommunity && root.WCCommunity.SCHOOL_CATALOG) || []);
    if (row && row.school_id) {
      const hit = list.find(s => s.id === row.school_id);
      if (hit) return hit.name;
    }
    const tags = Array.isArray(row && row.tags) ? row.tags : [];
    for (const t of tags) {
      const hit = list.find(s => s.name === t);
      if (hit) return hit.name;
    }
    return '全国通用';
  }

  /* 渲染带按校名/城市快搜的学校选择器：
   * 返回 { getValue: () => { id, name }, setValue(idOrName) } */
  function mountSchoolPicker(container, opts = {}) {
    if (!container) return { getValue: () => ({ id: '', name: '全国通用' }) };
    const allowAll = !!opts.allowAll;
    const allowCustom = opts.allowCustom !== false;
    const list = realSchools(opts.schools);
    const mine = getMySchool();
    const initialId = opts.value !== undefined ? opts.value : (allowAll ? 'all' : (mine ? (list.find(s => s.name === mine.name)?.id || '') : ''));
    const uid = 'sp-' + Math.random().toString(36).slice(2, 7);

    container.classList.add('wc-school-picker');
    container.innerHTML = `
      <div class="sp-row">
        <input type="search" class="field sp-search" id="${uid}-q" placeholder="${allowAll ? '搜高校/城市筛选（130所）…' : '搜校名或城市（如：长沙 / 清华 / 湖南文理）…'}" autocomplete="off">
        <select class="field sp-select" id="${uid}-sel" aria-label="选择高校"></select>
      </div>
      ${allowCustom ? `<div class="sp-custom" id="${uid}-custom" hidden>
        <input type="text" class="field" id="${uid}-cname" placeholder="输入未收录的学校全称（2–30字）" maxlength="30">
        <button type="button" class="btn ghost sm" id="${uid}-cadd">确认添加</button>
      </div>` : ''}`;

    const qInput = container.querySelector(`#${uid}-q`);
    const sel = container.querySelector(`#${uid}-sel`);
    const customBox = container.querySelector(`#${uid}-custom`);
    const cnameInput = container.querySelector(`#${uid}-cname`);
    const caddBtn = container.querySelector(`#${uid}-cadd`);

    let currentVal = initialId;

    function rebuildOptions(filterText) {
      const kw = String(filterText || '').trim().toLowerCase();
      const matched = list.filter(s => !kw || `${s.name} ${s.short_name || ''} ${s.city || ''}`.toLowerCase().includes(kw));
      const head = allowAll
        ? `<option value="all">全部高校（含通用）</option><option value="general">全国通用</option>`
        : `<option value="">全国通用（不限高校）</option>`;
      const body = matched.map(s => `<option value="${esc(s.id)}">${esc(s.name)}${s.city ? ' · ' + esc(s.city) : ''}</option>`).join('');
      const tail = allowCustom ? `<option value="__custom__">＋ 没找到我的学校？手动输入…</option>` : '';
      sel.innerHTML = head + body + tail;
      // 保持当前选中值（如果被过滤掉但仍是有效学校，保留在顶部）
      if (currentVal && currentVal !== '__custom__' && !Array.from(sel.options).some(o => o.value === currentVal)) {
        const hit = list.find(s => s.id === currentVal || s.name === currentVal);
        if (hit) sel.insertAdjacentHTML('afterbegin', `<option value="${esc(hit.id)}">${esc(hit.name)}${hit.city ? ' · ' + esc(hit.city) : ''}</option>`);
      }
      sel.value = Array.from(sel.options).some(o => o.value === currentVal) ? currentVal : (allowAll ? 'all' : '');
    }

    rebuildOptions('');

    qInput.addEventListener('input', () => {
      const kw = qInput.value.trim();
      if (!kw && allowAll && currentVal !== 'all') {
        currentVal = 'all';
        rebuildOptions('');
        sel.value = 'all';
        if (typeof opts.onChange === 'function') opts.onChange(getValue());
        return;
      }
      rebuildOptions(kw);
      // 唯一精确匹配时自动选中方便用户
      if (kw) {
        const firstReal = Array.from(sel.options).find(o => o.value && !['all', 'general', '__custom__'].includes(o.value));
        if (firstReal) {
          sel.value = firstReal.value;
          currentVal = firstReal.value;
          if (typeof opts.onChange === 'function') opts.onChange(getValue());
        }
      }
    });

    sel.addEventListener('change', () => {
      if (sel.value === '__custom__' && customBox) {
        customBox.hidden = false;
        cnameInput.focus();
        return;
      }
      if (customBox) customBox.hidden = true;
      currentVal = sel.value;
      if (typeof opts.onChange === 'function') opts.onChange(getValue());
    });

    if (caddBtn && cnameInput) {
      caddBtn.addEventListener('click', async () => {
        const name = cnameInput.value.replace(/\s+/g, '').trim();
        if (name.length < 2) { if (typeof root.toast === 'function') root.toast('学校名称至少 2 个字'); return; }
        caddBtn.disabled = true;
        try {
          const added = (root.WCCommunity && root.WCCommunity.ensureSchool)
            ? await root.WCCommunity.ensureSchool(name, '')
            : { id: 'sch-custom-' + name, name, short_name: name.slice(0, 8), city: '', is_demo: false };
          if (!list.some(s => s.name === added.name)) list.unshift(added);
          if (Array.isArray(root.SCHOOLS) && !root.SCHOOLS.some(s => s.name === added.name)) root.SCHOOLS.push(added);
          currentVal = added.id;
          cnameInput.value = '';
          customBox.hidden = true;
          rebuildOptions('');
          sel.value = added.id;
          if (typeof opts.onChange === 'function') opts.onChange(getValue());
          if (typeof root.toast === 'function') root.toast(`已添加高校「${added.name}」`);
        } catch (err) {
          if (typeof root.toast === 'function') root.toast((err && err.message) || '添加失败');
        } finally {
          caddBtn.disabled = false;
        }
      });
    }

    function getValue() {
      const id = sel.value === '__custom__' ? '' : sel.value;
      if (!id || id === 'all' || id === 'general') return { id, name: id === 'all' ? '全部高校' : '全国通用' };
      const hit = list.find(s => s.id === id);
      return { id, name: hit ? hit.name : '全国通用' };
    }

    return {
      getValue,
      setValue(val) {
        currentVal = val || (allowAll ? 'all' : '');
        rebuildOptions(qInput.value);
      }
    };
  }

  root.WCSchools = {
    getMySchool,
    setMySchool,
    realSchools,
    schoolNameOf,
    mountSchoolPicker
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
