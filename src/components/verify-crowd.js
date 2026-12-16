/* ==========================================================================
   WisdomCampus · 纠错、学校大使与共建面板 (verify-crowd.js)
   - 彻底去除开发者 SQL/表名/真库等后端术语与冗余内联样式
   ========================================================================== */

import { esc } from '../lib/bus.js';
import { scoreGradeBadgeClass, scoreToGrade } from '../lib/grading.js';
import { getSchoolCompletenessList } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import {
  applySchoolAmbassador,
  getCurrentActor,
  getRealContributors,
  isCloudSyncEnabled,
  listAmbassadors,
  listCorrections,
  reviewCorrection,
  submitCorrection
} from '../lib/supabase-extra.js';
import { openSheetDialog, renderEmptyState, showToast } from './feedback.js';

export function openCorrectionDialog(row) {
  const actor = getCurrentActor();
  const bodyHtml = `
    <div class="stack-sm">
      <div class="surface-paper stack-xs">
        <div class="caption-5">${esc(row.school || '学校规定')}</div>
        <strong class="title-3">${esc(row.title || '')}</strong>
      </div>
      <div>
        <label class="caption-3" for="corrReason">哪里过期或有误？（必填）</label>
        <textarea id="corrReason" class="field mt-xs" rows="2" placeholder="说明哪一条规定已更新，以及新通知的发布时间"></textarea>
      </div>
      <div>
        <label class="caption-3" for="corrSuggested">建议更新为（必填，建议附上官网链接）</label>
        <textarea id="corrSuggested" class="field mt-xs" rows="3" placeholder="写下最新准确规定、办理地点或官网公告网址"></textarea>
      </div>
      <div class="caption-4 text-danger" id="corrError" hidden></div>
      <div class="caption-5">提交者：${esc(actor.name)} · ${isCloudSyncEnabled() ? '已开启云端同步' : '暂存在本机浏览器'}</div>
    </div>
  `;

  openSheetDialog({
    id: 'wcCorrectionDialog',
    title: '提交规定纠错',
    bodyHtml,
    footerHtml: `
      <form method="dialog"><button class="btn ghost sm" value="cancel">取消</button></form>
      <button type="button" class="btn primary sm" id="corrSubmitBtn">${iconSvg('check-circle', 'sm')} 提交纠错</button>
    `,
    onMount(dlg) {
      const reasonEl = dlg.querySelector('#corrReason');
      const sugEl = dlg.querySelector('#corrSuggested');
      const errEl = dlg.querySelector('#corrError');
      dlg.querySelector('#corrSubmitBtn').addEventListener('click', async () => {
        errEl.hidden = true;
        try {
          const res = await submitCorrection({ row, reason: reasonEl.value, suggestedAnswer: sugEl.value });
          showToast(res.synced ? '纠错已提交至审核队列' : '纠错已保存在本机队列', 'success');
          dlg.close();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.hidden = false;
        }
      });
    }
  });
}

export function openAmbassadorApplyDialog(defaultSchool = '') {
  const actor = getCurrentActor();
  const bodyHtml = `
    <div class="stack-sm">
      <p class="body-6 muted">每所学校开放招募在校同学担任「高校大使」，协助核对本校新学期通知与审核同学纠错。</p>
      <div>
        <label class="caption-3" for="ambSchool">认领学校</label>
        <input id="ambSchool" class="field mt-xs" value="${esc(defaultSchool)}" placeholder="例如：湖南文理学院">
      </div>
      <div>
        <label class="caption-3" for="ambName">届别与昵称</label>
        <input id="ambName" class="field mt-xs" value="${esc(actor.name)}" placeholder="例如：2024级同学">
      </div>
      <div>
        <label class="caption-3" for="ambRole">负责范围</label>
        <input id="ambRole" class="field mt-xs" value="本校教务与生活规定核验" placeholder="例如：选课教务 / 宿舍后勤 / 保研升学">
      </div>
      <div class="caption-4 text-danger" id="ambError" hidden></div>
    </div>
  `;

  openSheetDialog({
    id: 'wcAmbassadorDialog',
    title: '认领本校高校大使',
    bodyHtml,
    footerHtml: `
      <form method="dialog"><button class="btn ghost sm" value="cancel">取消</button></form>
      <button type="button" class="btn primary sm" id="ambSubmitBtn">${iconSvg('crown', 'sm')} 确认认领</button>
    `,
    onMount(dlg) {
      const errEl = dlg.querySelector('#ambError');
      dlg.querySelector('#ambSubmitBtn').addEventListener('click', async () => {
        errEl.hidden = true;
        try {
          const added = await applySchoolAmbassador({
            school: dlg.querySelector('#ambSchool').value,
            name: dlg.querySelector('#ambName').value,
            role: dlg.querySelector('#ambRole').value
          });
          showToast(`已提交 ${added.school} 学校大使申请，等待超级管理员审批`, 'success', 5000);
          dlg.close();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.hidden = false;
        }
      });
    }
  });
}

export function renderCommunityEcosystemPanel(container) {
  if (!container) return;

  const draw = async () => {
    const contributors = getRealContributors();
    const ambassadors = listAmbassadors();
    const corrections = listCorrections();
    const realSchools = await getSchoolCompletenessList();
    const cloudOn = isCloudSyncEnabled();

    container.innerHTML = `
      <div class="stack-md">
        ${!cloudOn ? `
          <div class="community-notice-bar">
            <span><strong>本机模式</strong> · 你的纠错与核对记录目前仅保存在当前浏览器。</span>
            <span class="caption-5">仅本机</span>
          </div>
        ` : ''}

        <div class="two-col-split">
          <section class="wc-card stack-sm">
            <header class="row-between">
              <div>
                <h3 class="heading-5">${contributors.length ? '真实共建者榜' : '官网溯源覆盖前列高校'}</h3>
                <p class="caption-4 mt-xs">
                  ${contributors.length ? '仅统计真实提交的核对与纠错贡献。' : '目前尚无用户贡献记录（不放虚构榜单），以下展示收录完整度最高的高校。'}
                </p>
              </div>
              <span class="caption-5 tabular">${contributors.length ? `${contributors.length} 位` : `${realSchools.length} 校`}</span>
            </header>

            <div class="rank-list">
              ${contributors.length ? contributors.slice(0, 8).map((u, idx) => `
                <div class="rank-row">
                  <span class="rank-num">${idx + 1}</span>
                  <div class="min-w-0">
                    <div class="row-sm">
                      <strong class="title-4">${esc(u.name)}</strong>
                      ${u.ambassador ? `<span class="badge grade-a">大使</span>` : ''}
                    </div>
                    <span class="caption-5">${esc(u.school)} · 核对 ${u.verifications} 次 · 纠错 ${u.corrections} 条</span>
                  </div>
                  <span class="caption-3 tabular">${u.score} 分</span>
                </div>
              `).join('') : realSchools.slice(0, 8).map((s, idx) => `
                <div class="rank-row">
                  <span class="rank-num">${idx + 1}</span>
                  <div class="min-w-0">
                    <strong class="title-4 truncate" style="display:block;">${esc(s.school)}</strong>
                    <span class="caption-5">${esc(s.city)} · 本校直达 ${s.direct != null ? s.direct : s.linkCount} 条 / 共 ${s.total} 问 · 官网链接 ${s.linkRatio}%</span>
                  </div>
                  <span class="badge ${scoreGradeBadgeClass(s.score)} mono shrink-0" title="完整度评分 ${s.score}/100 · 综合 ${scoreToGrade(s.score)} 级">${s.score} 分 · ${scoreToGrade(s.score)} 级</span>
                </div>
              `).join('')}
            </div>
          </section>

          <div class="stack-md">
            <section class="wc-card stack-sm">
              <header class="row-between">
                <div>
                  <h3 class="heading-5">高校大使（开放认领）</h3>
                  <p class="caption-4 mt-xs">已登记 ${ambassadors.length} 位在校同学</p>
                </div>
                <button type="button" class="btn primary sm" id="applyAmbBtn">${iconSvg('plus', 'sm')} 认领本校</button>
              </header>
              ${ambassadors.length ? `
                <div class="two-col-split">
                  ${ambassadors.map(a => `
                    <div class="surface-paper stack-xs">
                      <div class="row-between">
                        <strong class="title-4">${esc(a.school)}</strong>
                        <span class="caption-5 text-accent">${esc(a.badge)}</span>
                      </div>
                      <div class="caption-3 text-primary">${esc(a.name)}</div>
                      <div class="caption-5">${esc(a.role)}</div>
                    </div>
                  `).join('')}
                </div>
              ` : renderEmptyState({
                icon: 'crown',
                title: '各校大使席位虚位以待',
                desc: `点击右上角「认领本校」，协助维护本校新学期的校规变动。`
              }) + `
                <div class="surface-paper stack-xs is-sample-card" style="position:relative;">
                  <span class="sample-corner-tag">示范样本</span>
                  <div class="row-between">
                    <strong class="title-4">示例大学（示范样本）</strong>
                    <span class="caption-5 text-accent">云端认证大使 · 示范</span>
                  </div>
                  <div class="caption-3 text-primary">2024级同学</div>
                  <div class="caption-5">本校教务与生活规定核验 · 核对 12 次 · 纠错 3 条</div>
                  <p class="caption-5 muted">以上为格式示范，非真实用户；认领并通过审核后，你的贡献会以同样卡片展示。</p>
                </div>
              `}
            </section>

            <section class="wc-card stack-sm">
              <header class="row-between">
                <h3 class="heading-5">纠错审核记录</h3>
                <span class="caption-5 tabular">${corrections.length} 条</span>
              </header>
              ${corrections.length ? `
                <div class="stack-xs">
                  ${corrections.slice(0, 6).map(c => `
                    <div class="surface-flat stack-xs">
                      <div class="row-between">
                        <strong class="title-4">${esc(c.school)} · ${esc(c.questionTitle)}</strong>
                        <span class="badge ${c.status === 'approved' ? 'grade-a' : (c.status === 'rejected' ? 'grade-d' : 'grade-c')}">${c.status === 'approved' ? '已通过' : c.status === 'rejected' ? '已驳回' : '待审核'}</span>
                      </div>
                      <p class="caption-3">问题：${esc(c.reason)}</p>
                      <p class="caption-4 text-primary">建议：${esc(c.suggestedAnswer)}</p>
                      <div class="row-between">
                        <span class="caption-5">${esc(c.author)} · ${esc(c.createdAt)}</span>
                        ${c.status === 'pending' && !c.synced ? `
                          <div class="row-sm">
                            <button type="button" class="btn primary sm" data-approve-corr="${esc(c.id)}">通过</button>
                            <button type="button" class="btn ghost sm" data-reject-corr="${esc(c.id)}">驳回</button>
                          </div>
                        ` : ''}
                      </div>
                    </div>
                  `).join('')}
                </div>
              ` : `<p class="body-6 muted">还没有待审核的纠错。在任意条文卡片点击「纠错」提交修正，就会显示在这里。</p>`}
            </section>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#applyAmbBtn')?.addEventListener('click', () => {
      openAmbassadorApplyDialog(localStorage.getItem('wc-v8-school') || '');
    });
    container.querySelectorAll('[data-approve-corr]').forEach(btn => {
      btn.addEventListener('click', () => { reviewCorrection(btn.getAttribute('data-approve-corr'), 'approved'); draw(); });
    });
    container.querySelectorAll('[data-reject-corr]').forEach(btn => {
      btn.addEventListener('click', () => { reviewCorrection(btn.getAttribute('data-reject-corr'), 'rejected'); draw(); });
    });
  };

  draw();
}
