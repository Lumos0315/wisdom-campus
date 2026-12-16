/* ==========================================================================
   WisdomCampus · 学校切换弹窗 (school-switcher.js)
   - 融合 v9.3 轻量学校目录 (getSchoolPickerList) + 冷启动 loading/重试 + 统一 REGION_GROUPS + grading.js 分级
   ========================================================================== */

import { REGION_GROUPS } from '../data/city-coords.js';
import { appState, esc, setGlobalSchool } from '../lib/bus.js';
import { scoreGradeBadgeClass, scoreToGrade } from '../lib/grading.js';
import { getSchoolPickerList } from '../lib/handbook-db.js';
import { getAmbassadorForSchool } from '../lib/supabase-extra.js';
import { openSheetDialog, showToast } from './feedback.js';

const REGIONS = [
  { key: 'ALL', label: '全部' },
  ...REGION_GROUPS.filter(g => g.id !== 'ALL').map(g => ({ key: g.id, label: g.label, cities: g.cities }))
];

export function openSchoolSwitcherDialog(onSelect) {
  let query = '';
  let activeRegion = 'ALL';
  let schools = [];
  let loadState = 'loading'; // loading | ready | error
  let alive = true;

  const bodyHtml = `
    <div class="stack-sm">
      <div class="row-wrap">
        <input type="search" id="swSearchInput" class="field flex-1" placeholder="输入学校名或城市（如：湖南文理 / 清华 / 长沙）" autofocus>
        <button type="button" class="btn ghost sm" id="swClearBtn">全部高校</button>
      </div>
      <div class="switcher-alpha-bar" id="swRegions">
        ${REGIONS.map(r => `<button type="button" class="alpha-btn ${r.key === 'ALL' ? 'active' : ''}" data-reg="${esc(r.key)}">${esc(r.label)}</button>`).join('')}
      </div>
      <div class="caption-5" id="swCountHint">正在读取学校目录…</div>
      <div class="switcher-list" id="swList">
        <div class="caption-3" style="padding:16px 0;">正在加载学校目录，首次打开请稍候…</div>
      </div>
    </div>
  `;

  openSheetDialog({
    id: 'wcSchoolSwitcher',
    title: '选择学校',
    bodyHtml,
    onMount(dlg) {
      const input = dlg.querySelector('#swSearchInput');
      const listBox = dlg.querySelector('#swList');
      const hint = dlg.querySelector('#swCountHint');
      const clearBtn = dlg.querySelector('#swClearBtn');

      const renderList = () => {
        if (!alive) return;
        if (loadState === 'loading') {
          hint.textContent = '正在读取学校目录…';
          listBox.innerHTML = `<div class="caption-3" style="padding:16px 0;">正在加载学校目录…</div>`;
          return;
        }
        if (loadState === 'error' || !schools.length) {
          hint.textContent = '学校目录暂未加载成功，你可以重试或直接输入校名查询';
          listBox.innerHTML = `
            <div class="stack-sm" style="padding:16px 0;align-items:flex-start;">
              <p class="caption-3">网络偏慢导致学校目录未拉回，点击下方按钮重试。</p>
              <button type="button" class="btn primary sm" id="swRetryBtn">重新加载学校目录</button>
            </div>
          `;
          listBox.querySelector('#swRetryBtn')?.addEventListener('click', () => load(true));
          return;
        }

        const kw = query.trim().toLowerCase();
        const reg = REGIONS.find(r => r.key === activeRegion);
        const matched = schools.filter(s => {
          if (reg && reg.cities && !reg.cities.some(c => String(s.city || '').includes(c))) return false;
          if (!kw) return true;
          return `${s.school} ${s.city}`.toLowerCase().includes(kw);
        });

        clearBtn.textContent = `全部高校 (${schools.length})`;
        hint.textContent = `找到 ${matched.length} 所学校 · 点击即切换全站查询范围`;
        listBox.innerHTML = matched.map(s => {
          const isCur = appState.school === s.school;
          const amb = getAmbassadorForSchool(s.school);
          const directN = s.direct != null ? Number(s.direct) : (s.linkCount != null ? Number(s.linkCount) : null);
          const scoreBadge = s.score != null
            ? `<span class="badge ${scoreGradeBadgeClass(s.score)} mono shrink-0" title="完整度 ${s.score}/100 · 综合 ${scoreToGrade(s.score)} 级">${s.score} 分</span>`
            : `<span class="caption-5 tabular shrink-0">${directN != null ? `直达 ${directN}` : `${s.total} 问`}</span>`;
          const metaLine = directN != null
            ? `${esc(s.city || '高校')} · 本校直达 ${directN} 条 / 共 ${s.total} 问`
            : `${esc(s.city || '高校')} · 共 ${s.total} 问`;
          return `
            <button type="button" class="switcher-school-btn ${isCur ? 'active' : ''}" data-pick-school="${esc(s.school)}">
              <span class="stack-xs min-w-0" style="gap:2px;">
                <strong class="truncate">${esc(s.school)}</strong>
                <span class="caption-5">${metaLine}${amb ? ' · 有大使' : ''}</span>
              </span>
              ${scoreBadge}
            </button>
          `;
        }).join('') || `<div class="caption-3" style="padding:12px 0;">未找到该校，试试清除关键词或选择「全部高校」。</div>`;

        listBox.querySelectorAll('[data-pick-school]').forEach(btn => {
          btn.addEventListener('click', () => {
            const name = btn.getAttribute('data-pick-school');
            setGlobalSchool(name);
            showToast(`已切换为「${name}」`, 'success');
            if (typeof onSelect === 'function') onSelect(name);
            dlg.close();
          });
        });
      };

      const load = async (force = false) => {
        loadState = 'loading';
        renderList();
        try {
          const list = await getSchoolPickerList(force);
          if (!alive) return;
          schools = Array.isArray(list) ? list : [];
          loadState = schools.length ? 'ready' : 'error';
        } catch {
          if (!alive) return;
          loadState = 'error';
        }
        renderList();
      };

      input.addEventListener('input', () => { query = input.value; renderList(); });
      clearBtn.addEventListener('click', () => {
        setGlobalSchool('');
        showToast('已切回全部高校范围', 'info');
        if (typeof onSelect === 'function') onSelect('');
        dlg.close();
      });
      dlg.querySelectorAll('[data-reg]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeRegion = btn.getAttribute('data-reg');
          dlg.querySelectorAll('[data-reg]').forEach(b => b.classList.toggle('active', b === btn));
          renderList();
        });
      });
      dlg.addEventListener('close', () => { alive = false; });

      load(false);
    }
  });
}
