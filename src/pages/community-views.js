/* ==========================================================================
   WisdomCampus · 社区与个人视图（批注本 × v9.3 全功能融合版）
   1. 问学长：合并原「传承馆」+「广场」为统一信息流（全部·求助·经验·闲置·组队）
      · 发帖防重复提交、自动携带服务端已验证角色 authorBadge、乐观高亮新帖
      · 辅助工具：服务时间表 / 毕业三封信 / 群聊整理 / 高校大使
   2. 智能课表：支持任意周次组合（1-16 / 1-2,5-7 / 3-4 / 单双周）、按周筛选、
      AI 课表截图识别导入（及时释放 ImageBitmap 显存）及单门课程删除
   3. 我的：一行 4 数概览 + 三态外观设置 + 本机历史回答快照导入导出
      + 真实邮箱验证码验证（60s 冷却 + 管理员密码登录 + 退出登录）
      + 学校授权人申请与超级管理员审批工作台（user_roles / school_claims）
   ========================================================================== */

import { describeSourceLink, describeSourceUnit, renderAnnotatedSkeleton, smartExcerpt } from '../components/annotation-ui.js';
import { openSheetDialog, renderEmptyState, showToast } from '../components/feedback.js';
import { openSchoolSwitcherDialog } from '../components/school-switcher.js';
import { renderCommunityEcosystemPanel } from '../components/verify-crowd.js';
import { appState, bus, esc } from '../lib/bus.js';
import {
  bumpCommunityCounter,
  createCommunityPost,
  deleteCommunityPost,
  isCommunityCloudConfigured,
  isMyCommunityPost,
  listCommunityPosts,
  reportCommunityPost,
  replyCommunityPost
} from '../lib/community-store.js';
import { fetchHandbookPage } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { applyThemePreference, getThemePreference, scrollToTopInstant } from '../lib/master-ux.js';
import {
  clearAuthSession,
  fetchMyRoles,
  isSuperAdminEmail,
  listPendingClaims,
  reviewSchoolClaim,
  roleLabel,
  submitSchoolClaim
} from '../lib/roles.js';
import { getCurrentActor, getMyVerificationCount, getVoterKey, isCloudSyncEnabled, listAmbassadors, listCorrections } from '../lib/supabase-extra.js';

const TT_PERSIST_KEY = 'wc-v8-tt-persist';
const TT_DATA_KEY = 'wc-v8-tt-courses';

function readLS(k, fb) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? fb : v; } catch { return fb; } }
function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

function formatDateTime(ts) {
  const d = new Date(Number(ts) || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderStorageNoticeHtml(mode) {
  if (mode === 'cloud') {
    return `
      <div class="community-notice-bar is-cloud" role="status">
        <span><strong>已连通云端</strong> · 发布的求助、经验与回复，同校同学换设备也能看到。</span>
        <span class="caption-5">云端共享</span>
      </div>
    `;
  }
  return `
    <div class="community-notice-bar" role="status">
      <span><strong>当前为本机模式</strong> · 帖子与回复暂存在你的浏览器，换设备不可见。</span>
      <span class="caption-5">仅本机可见</span>
    </div>
  `;
}

function extractDomain(url = '') {
  try { return new URL(String(url || '').trim()).hostname.replace(/^www\./i, ''); } catch { return ''; }
}

const SERVICE_CLAUSE_MATCHERS = [
  { key: 'library', label: '图书馆与自习室', qnos: [52, 53, 54], re: /图书馆|座位|自习室|闭馆|借书/ },
  { key: 'dorm', label: '宿舍与后勤服务', qnos: [125, 126, 131, 133], re: /宿舍|报修|断电|热水|澡堂|洗澡|快递|宿管/ },
  { key: 'service', label: '综合办事大厅', qnos: [24, 90, 114], re: /服务大厅|自助机|证明|成绩单|校园卡|班车|校车/ }
];

function pickSchoolServiceRows(rows = []) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const valid = rows.filter(r => (r.effectiveGrade || r.grade) !== 'D' && String(r.answer || '').trim().length >= 20);
  const picked = [];
  const used = new Set();
  for (const matcher of SERVICE_CLAUSE_MATCHERS) {
    const byNo = valid.find(r => matcher.qnos.includes(Number(r.question_no)) && !used.has(r.id));
    const hit = byNo || valid.find(r => !used.has(r.id) && matcher.re.test(`${r.title || ''}`));
    if (hit) { used.add(hit.id); picked.push({ serviceTag: matcher.label, row: hit }); }
  }
  for (const r of valid) {
    if (picked.length >= 4) break;
    if (used.has(r.id)) continue;
    if (/图书馆|宿舍|食堂|快递|校车|校园卡|报修|体育|校医院|门禁|证明|医保/.test(String(r.title || ''))) {
      used.add(r.id);
      picked.push({ serviceTag: r.category || '校园服务', row: r });
    }
  }
  return picked;
}

const KIND_LABELS = {
  help: '求助',
  guide: '经验',
  trade: '闲置',
  team: '组队',
  chitchat: '情报'
};

/* 跨页面实例保留的轻量内存缓存：同一会话内切回问学长时先展示上次列表，后台静默刷新 */
let forumFeedCache = null;

/* ==================== 1. 问学长（合并原「传承馆」+「广场」统一信息流） ==================== */
export function renderForumPage(host, routeParams = {}) {
  let subView = routeParams.tab || 'feed'; // 'feed' | 'schedules' | 'graduation' | 'salvage' | 'ambassadors'
  let activeKind = routeParams.kind || 'all'; // 'all' | 'help' | 'guide' | 'trade' | 'team'
  let scopeSchool = 'ALL';

  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad">
      <div class="wc-container stack-lg">
        <header class="row-end">
          <div>
            <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>同校互助与经验流转</span>
            <h1 class="heading-2 mt-xs" id="forumHeading" data-anchor>问学长</h1>
            <p class="body-6 muted mt-xs">查不到的校规向本校同学求助，也可以看学长经验、教材流转和竞赛组队。</p>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="forumHelpPostBtn">${iconSvg('chat', 'sm')} 发起求助</button>
            <button type="button" class="btn primary sm" id="forumNewPostBtn">${iconSvg('plus', 'sm')} 发一条动态</button>
          </div>
        </header>

        <div class="row-between">
          <div class="seg" role="tablist" aria-label="信息流分类" id="askSeniorKindBar">
            <button type="button" class="${subView === 'feed' && activeKind === 'all' ? 'on' : ''}" data-pkind="all">全部</button>
            <button type="button" class="${subView === 'feed' && activeKind === 'help' ? 'on' : ''}" data-pkind="help">求助</button>
            <button type="button" class="${subView === 'feed' && activeKind === 'guide' ? 'on' : ''}" data-pkind="guide">经验</button>
            <button type="button" class="${subView === 'feed' && activeKind === 'trade' ? 'on' : ''}" data-pkind="trade">闲置</button>
            <button type="button" class="${subView === 'feed' && activeKind === 'team' ? 'on' : ''}" data-pkind="team">组队</button>
          </div>

          <div class="row-wrap forum-subnav-chips">
            <button type="button" class="wc-filter-chip" data-fmode="schedules" aria-pressed="${subView === 'schedules' ? 'true' : 'false'}">服务时间表</button>
            <button type="button" class="wc-filter-chip" data-fmode="graduation" aria-pressed="${subView === 'graduation' ? 'true' : 'false'}">毕业三封信</button>
            <button type="button" class="wc-filter-chip" data-fmode="salvage" aria-pressed="${subView === 'salvage' ? 'true' : 'false'}">群聊整理</button>
            <button type="button" class="wc-filter-chip" data-fmode="ambassadors" aria-pressed="${subView === 'ambassadors' ? 'true' : 'false'}">高校大使</button>
          </div>
        </div>

        <div id="forumBodySlot"></div>
      </div>
    </div>
  `;

  const slot = host.querySelector('#forumBodySlot');

  // 点击卡片「…」菜单以外区域时自动收起菜单
  slot.addEventListener('click', (e) => {
    if (e.target.closest('.feed-card-menu-wrap')) return;
    slot.querySelectorAll('.feed-card-menu').forEach(m => { m.hidden = true; });
    slot.querySelectorAll('[data-fp-more]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  });

  const openReportPostDialog = (post) => {
    openSheetDialog({
      id: 'wcForumReportDlg',
      title: '举报这条动态',
      bodyHtml: `
        <div class="stack-sm">
          <div class="ev-card-caveat"><strong>帖子：</strong>${esc(post.title)} · ${esc(post.school)}</div>
          <div>
            <label class="caption-3" for="reportReason">举报原因</label>
            <select id="reportReason" class="field mt-xs">
              <option value="垃圾广告或引流">垃圾广告或引流</option>
              <option value="不实信息或误导">不实信息或误导</option>
              <option value="人身攻击或骚扰">人身攻击或骚扰</option>
              <option value="泄露他人隐私">泄露他人隐私</option>
              <option value="其他">其他</option>
            </select>
          </div>
          <div>
            <label class="caption-3" for="reportDetail">补充说明（选填）</label>
            <textarea id="reportDetail" class="field mt-xs" rows="3" placeholder="可补充具体问题，方便管理员核查…"></textarea>
          </div>
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">取消</button></form>
        <button type="button" class="btn primary sm" id="reportSubmitBtn">提交举报</button>
      `,
      onMount(dlg) {
        const btn = dlg.querySelector('#reportSubmitBtn');
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          const orig = btn.textContent;
          btn.textContent = '提交中…';
          try {
            const reason = dlg.querySelector('#reportReason').value;
            const detail = dlg.querySelector('#reportDetail').value.trim();
            const res = await reportCommunityPost({ post, reason, detail });
            dlg.close();
            showToast(res.mode === 'cloud' ? '举报已提交，我们会尽快核查处理' : '举报已记录在本机，感谢反馈', 'success', 3500);
          } catch (err) {
            showToast(err.message || '举报提交失败，请稍后再试', 'error');
            btn.disabled = false;
            btn.textContent = orig;
          }
        });
      }
    });
  };

  const openDeletePostDialog = (post) => {
    openSheetDialog({
      id: 'wcForumDeleteDlg',
      title: '确认删除这条动态？',
      bodyHtml: `
        <div class="stack-sm">
          <p class="body-6">将删除「<strong>${esc(post.title)}</strong>」，删除后无法恢复。</p>
          <div class="ev-card-caveat">仅支持删除本机发布或本人发布的帖子；云端删除后其他同学也将不再看到。</div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn ghost sm" id="postDeleteCancelBtn">取消</button>
        <button type="button" class="btn danger sm" id="postDeleteConfirmBtn">确认删除</button>
      `,
      onMount(dlg) {
        const cancelBtn = dlg.querySelector('#postDeleteCancelBtn');
        try { cancelBtn?.focus(); } catch {}
        cancelBtn?.addEventListener('click', () => dlg.close());
        const confirmBtn = dlg.querySelector('#postDeleteConfirmBtn');
        confirmBtn?.addEventListener('click', async () => {
          confirmBtn.disabled = true;
          confirmBtn.textContent = '删除中…';
          const res = await deleteCommunityPost(post._channel || 'forum', post.id);
          if (!res.ok) {
            showToast(res.error || '删除失败，请稍后再试', 'error');
            confirmBtn.disabled = false;
            confirmBtn.textContent = '确认删除';
            return;
          }
          dlg.close();
          showToast('已删除这条动态', 'success');
          forumFeedCache = null;
          await renderBody(true);
        });
      }
    });
  };

  const openReplyDialog = (post, onDone) => {
    openSheetDialog({
      id: 'wcForumReplyDlg',
      title: `回复：${post.title}`,
      bodyHtml: `
        <div class="stack-sm">
          ${renderStorageNoticeHtml(post.synced ? 'cloud' : (isCommunityCloudConfigured() ? 'cloud' : 'local'))}
          <div class="ev-card-caveat"><strong>学校：</strong>${esc(post.school)} · 欢迎写下本校最新做法或官网链接。</div>
          <div>
            <label class="caption-3" for="repBody">你的补充（至少 4 字，发前自动脱敏隐私）</label>
            <textarea id="repBody" class="field mt-xs" rows="4" placeholder="写明办理窗口、最新规定或官网链接…"></textarea>
          </div>
          <label class="row-sm caption-3">
            <input type="checkbox" id="repAnon" checked> 匿名回复
          </label>
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">取消</button></form>
        <button type="button" class="btn primary sm" id="repSubmitBtn">提交回复</button>
      `,
      onMount(dlg) {
        const submitBtn = dlg.querySelector('#repSubmitBtn');
        submitBtn.addEventListener('click', async () => {
          const body = dlg.querySelector('#repBody').value.trim();
          const anon = dlg.querySelector('#repAnon').checked;
          if (body.length < 4) { showToast('回复至少写 4 个字', 'error'); return; }
          submitBtn.disabled = true;
          const orig = submitBtn.textContent;
          submitBtn.textContent = '提交中…';
          try {
            const res = await replyCommunityPost(post._channel || 'forum', post.id, {
              author: anon ? '匿名同校同学' : getCurrentActor().name,
              body
            });
            showToast(res.mode === 'cloud' ? '回复已同步' : '回复已保存（仅本机可见）', 'success');
            dlg.close();
            if (onDone) onDone();
          } catch (err) {
            showToast(err.message || '提交失败', 'error');
          } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = orig;
          }
        });
      }
    });
  };

  /* 保留 draftSchoolFromQuery 护栏、authorBadge 实名/角色外显与防重提交 */
  const openNewPostDialog = (opts = {}) => {
    const prefillTitle = typeof opts === 'string' ? opts : (opts.draftTitle || '');
    const prefillBody = typeof opts === 'string' ? '' : (opts.draftBody || '');
    const draftSchool = typeof opts === 'object' ? (opts.draftSchool || '') : '';
    const resolvedSchool = String(draftSchool || appState.school || '全国高校通用').trim();
    const fromQuery = Boolean(typeof opts === 'object' && opts.draftSchoolFromQuery && draftSchool);
    const initType = (typeof opts === 'object' && opts.draftType) ? opts.draftType : 'guide';
    const isCloud = isCommunityCloudConfigured();

    openSheetDialog({
      id: 'wcForumPostDlg',
      title: initType === 'help' ? '向同校同学求助' : '发一条校园经验或动态',
      bodyHtml: `
        <div class="stack-sm">
          ${renderStorageNoticeHtml(isCloud ? 'cloud' : 'local')}
          ${fromQuery ? `
            <div class="surface-paper caption-3" id="fpSchoolOriginHint">
              来自你刚才问的学校：<strong>${esc(resolvedSchool)}</strong>
            </div>
          ` : ''}
          <div>
            <label class="caption-3" for="fpType">分类</label>
            <select id="fpType" class="field mt-xs">
              <option value="help" ${initType === 'help' ? 'selected' : ''}>求助（没查到规定，问问本校同学）</option>
              <option value="guide" ${initType === 'guide' ? 'selected' : ''}>经验（避坑指南与办事流程）</option>
              <option value="trade" ${initType === 'trade' ? 'selected' : ''}>闲置（教材与二手物品流转）</option>
              <option value="team" ${initType === 'team' ? 'selected' : ''}>组队（竞赛、自习与约伴）</option>
            </select>
          </div>
          <div>
            <label class="caption-3" for="fpTitle">标题（至少 5 字）</label>
            <input id="fpTitle" class="field mt-xs" value="${esc(prefillTitle)}" placeholder="例如：高数补考前怎么准备 / 宿舍洗衣房几点关门">
          </div>
          <div>
            <label class="caption-3" for="fpSchool">适用学校</label>
            <input id="fpSchool" class="field mt-xs" value="${esc(resolvedSchool)}" placeholder="留空表示全国高校通用">
          </div>
          <div>
            <label class="caption-3" for="fpBody">详细内容（发前自动隐藏手机号与学号）</label>
            <textarea id="fpBody" class="field mt-xs" rows="5" placeholder="写清已核查范围、办事窗口或希望同学补充的问题…">${esc(prefillBody)}</textarea>
          </div>
          <label class="row-sm caption-3">
            <input type="checkbox" id="fpAnon" checked> 匿名发表（取消勾选则展示你的昵称与已验证身份）
          </label>
          <div class="caption-4 text-danger" id="fpErr" hidden></div>
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">取消</button></form>
        <button type="button" class="btn primary sm" id="fpSubmitBtn">${initType === 'help' ? '发布求助' : '确认发布'}</button>
      `,
      onMount(dlg) {
        const typeEl = dlg.querySelector('#fpType');
        const submitBtn = dlg.querySelector('#fpSubmitBtn');
        typeEl.addEventListener('change', () => {
          submitBtn.textContent = typeEl.value === 'help' ? '发布求助' : '确认发布';
        });
        submitBtn.addEventListener('click', async () => {
          const title = dlg.querySelector('#fpTitle').value.trim();
          const body = dlg.querySelector('#fpBody').value.trim();
          const school = dlg.querySelector('#fpSchool').value.trim() || '全国高校通用';
          const postType = typeEl.value;
          const anon = dlg.querySelector('#fpAnon').checked;
          const errEl = dlg.querySelector('#fpErr');
          if (title.length < 5 || body.length < 6) {
            const msg = '标题至少 5 字，正文至少 6 字';
            if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
            showToast(msg, 'error');
            return;
          }
          if (errEl) errEl.hidden = true;
          submitBtn.disabled = true;
          const origText = submitBtn.textContent;
          submitBtn.textContent = '发布中…';
          let res;
          try {
            let authorBadge = '';
            if (!anon) {
              const actor = getCurrentActor();
              let roles = [];
              try { roles = await fetchMyRoles(); } catch {}
              const activeRole = roles.find(r => (!r.status || r.status === 'active') && r.role !== 'user');
              authorBadge = activeRole ? roleLabel(activeRole.role) : (actor.verified ? actor.badge : '');
            }
            const channel = (postType === 'trade' || postType === 'team') ? 'plaza' : 'forum';
            res = await createCommunityPost(channel, {
              kind: postType,
              postType,
              school,
              title,
              body,
              author: anon ? (postType === 'help' ? '匿名求助同学' : '匿名同学') : getCurrentActor().name,
              authorBadge
            });
          } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = origText;
          }
          if (res?.mode === 'failed') {
            showToast(res.error || '发布失败，请稍后重试', 'error', 4000);
            return;
          }
          showToast(
            res?.mode === 'cloud' ? `已发布到「${school}」` : `已保存到本机「${school}」列表`,
            'success',
            3500
          );
          dlg.close();
          subView = 'feed';
          activeKind = postType === 'help' ? 'help' : 'all';
          scopeSchool = 'ALL';
          await renderBody(true);
          const createdId = res?.item?.id ? String(res.item.id) : '';
          const createdCard = createdId ? slot.querySelector(`[data-post-id="${createdId}"]`) : null;
          if (createdCard) createdCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
    });
  };

  const openAddScheduleDialog = () => {
    const curSchool = appState.school || '';
    openSheetDialog({
      id: 'wcAddScheduleDlg',
      title: `补充本校服务时间${curSchool ? ` · ${curSchool}` : ''}`,
      bodyHtml: `
        <div class="stack-sm">
          <div class="community-notice-bar">
            <span>录入后仅保存在本机浏览器，标注为「本机实测」。</span>
          </div>
          <select id="scCat" class="field">
            <option value="express">快递驿站</option>
            <option value="canteen">校园食堂</option>
            <option value="bath">澡堂热水</option>
            <option value="shuttle">校园巴士</option>
            <option value="library">图书馆</option>
            <option value="other">其他校园服务</option>
          </select>
          <input id="scSchool" class="field" value="${esc(curSchool)}" placeholder="学校名称（如：华南农业大学）">
          <input id="scName" class="field" placeholder="地点名称（如：启林南区菜鸟驿站）">
          <input id="scHours" class="field" placeholder="开放时间（如：09:00–20:30）">
          <input id="scLoc" class="field" placeholder="具体位置">
          <input id="scNote" class="field" placeholder="补充说明（选填）">
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">取消</button></form>
        <button type="button" class="btn primary sm" id="scSaveBtn">保存时间</button>
      `,
      onMount(dlg) {
        dlg.querySelector('#scSaveBtn').addEventListener('click', () => {
          try {
            window.WCMetabolism?.addSchedule({
              category: dlg.querySelector('#scCat').value,
              school_name: dlg.querySelector('#scSchool').value.trim() || '全国通用',
              school_id: dlg.querySelector('#scSchool').value.trim() || null,
              name: dlg.querySelector('#scName').value.trim(),
              hours: dlg.querySelector('#scHours').value.trim(),
              location: dlg.querySelector('#scLoc').value.trim(),
              note: dlg.querySelector('#scNote').value.trim()
            });
            showToast('已保存本校实测时间', 'success');
            dlg.close();
            renderBody();
          } catch (err) {
            showToast(err.message || '请填写名称与开放时间', 'error');
          }
        });
      }
    });
  };

  let bodyRenderSeq = 0;
  let feedSkelTimer = 0;

  const syncHeaderControls = () => {
    host.querySelectorAll('[data-pkind]').forEach(b => {
      b.classList.toggle('on', subView === 'feed' && b.getAttribute('data-pkind') === activeKind);
    });
    host.querySelectorAll('[data-fmode]').forEach(b => {
      b.setAttribute('aria-pressed', b.getAttribute('data-fmode') === subView ? 'true' : 'false');
    });
  };

  const renderBody = async (forceRefresh = false) => {
    const seq = ++bodyRenderSeq;
    syncHeaderControls();

    if (subView === 'feed') {
      if (forceRefresh || !forumFeedCache) {
        // 延迟 150ms 再显示骨架屏：若请求很快返回，避免一闪而过的视觉抖动
        clearTimeout(feedSkelTimer);
        if (!forumFeedCache) {
          // 首屏切换瞬间先给出轻量加载提示，避免筛选栏下方出现空白
          if (!slot.querySelector('.ev-card') && !slot.querySelector('.skeleton')) {
            slot.innerHTML = `<div class="caption-4 muted" role="status" aria-live="polite" style="padding:32px 0;text-align:center;">正在加载社区动态…</div>`;
          }
          feedSkelTimer = setTimeout(() => {
            if (seq === bodyRenderSeq && !slot.querySelector('.ev-card')) {
              slot.innerHTML = renderAnnotatedSkeleton('list', 4);
            }
          }, 150);
        }
        try {
          const [forumRes, plazaRes] = await Promise.all([
            listCommunityPosts('forum').catch(() => ({ mode: 'local', items: [] })),
            listCommunityPosts('plaza').catch(() => ({ mode: 'local', items: [] }))
          ]);
          if (seq !== bodyRenderSeq) return;
          const mergedMap = new Map();
          const pushItem = (it, ch) => {
            const key = String(it.id);
            if (!mergedMap.has(key)) {
              const normKind = it.postType === 'help' || it.kind === 'help'
                ? 'help'
                : (it.kind === 'trade' || it.kind === 'team' || it.kind === 'chitchat' ? it.kind : 'guide');
              mergedMap.set(key, { ...it, _kind: normKind, _channel: ch });
            }
          };
          (forumRes.items || []).forEach(it => pushItem(it, 'forum'));
          (plazaRes.items || []).forEach(it => pushItem(it, 'plaza'));
          const items = Array.from(mergedMap.values()).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          const mode = (forumRes.mode === 'cloud' || plazaRes.mode === 'cloud') ? 'cloud' : 'local';
          forumFeedCache = { mode, items };
        } catch {
          if (seq !== bodyRenderSeq) return;
          forumFeedCache = { mode: 'local', items: [] };
        } finally {
          clearTimeout(feedSkelTimer);
        }
      }

      const { mode: storeMode, items: allItems } = forumFeedCache;
      const activeScope = scopeSchool === 'ALL' ? '' : (scopeSchool || appState.school || '');
      const schoolMatched = activeScope
        ? allItems.filter(p => p.school === activeScope || p.school === '全国高校通用')
        : allItems;
      const filtered = activeKind === 'all'
        ? schoolMatched
        : schoolMatched.filter(p => p._kind === activeKind || (activeKind === 'trade' && p._kind === 'chitchat'));

      const topBarHtml = `
        <div class="stack-sm mb-feed-head">
          ${renderStorageNoticeHtml(storeMode)}
          <div class="row-between">
            <span class="caption-4">共 ${filtered.length} 条记录</span>
            ${appState.school ? `
              <button type="button" class="wc-filter-chip" id="forumScopeToggleBtn" aria-pressed="${activeScope ? 'true' : 'false'}">
                ${activeScope ? `当前仅看 ${esc(activeScope)} · 点此看全部` : `当前看全部学校 · 点此仅看 ${esc(appState.school)}`}
              </button>
            ` : ''}
          </div>
        </div>
      `;

      if (!filtered.length) {
        const otherItems = activeScope
          ? allItems.filter(p => p.school !== activeScope).slice(0, 3)
          : [];
        slot.innerHTML = topBarHtml + renderEmptyState({
          icon: 'chat',
          title: activeScope ? `「${activeScope}」还没有动态` : (activeKind === 'help' ? '还没有求助帖' : '这里还是空的'),
          desc: activeKind === 'help'
            ? '在首页查不到本校规定时，可以一键发帖向同校同学打听，或者直接从这里发第一条求助。'
            : '欢迎留下第一条本校实操经验、教材流转或竞赛组队消息，发前自动隐藏隐私。',
          actionLabel: activeKind === 'help' ? '发第一条求助' : '发第一条动态',
          actionId: 'forumEmptyFirstBtn'
        }) + (otherItems.length ? `
          <section class="stack-sm mt-md" id="forumEmptyFallback">
            <div class="row-between">
              <div>
                <h3 class="heading-5">先看看其他学校的同学在聊什么</h3>
                <p class="caption-4 muted mt-xs">「${esc(activeScope)}」暂时还没有发帖，以下为全站近期动态，也许能给你一点灵感。</p>
              </div>
              <button type="button" class="btn ghost sm" id="forumEmptySeeAllBtn">看全部学校动态</button>
            </div>
            <div class="handbook-grid">
              ${otherItems.map(p => `
                <article class="ev-card feed-card">
                  <header class="row-between">
                    <div class="meta-line">
                      <span class="badge">${esc(p.school)}</span>
                      <span class="caption-4">${esc(KIND_LABELS[p._kind] || '动态')}</span>
                    </div>
                    <span class="caption-5 mono">${esc(p.date)}</span>
                  </header>
                  <h3 class="title-2 feed-card-title"><span>${esc(p.title)}</span></h3>
                  <p class="ev-card-body">${esc(smartExcerpt(p.body, 120))}</p>
                </article>
              `).join('')}
            </div>
          </section>
        ` : '');
        slot.querySelector('#forumEmptyFirstBtn')?.addEventListener('click', () => {
          openNewPostDialog({ draftType: activeKind === 'all' ? 'help' : activeKind, draftSchool: activeScope || '' });
        });
        slot.querySelector('#forumEmptySeeAllBtn')?.addEventListener('click', () => {
          scopeSchool = 'ALL';
          renderBody(false);
        });
      } else {
        slot.innerHTML = topBarHtml + `<div class="handbook-grid" data-active-kind="${esc(activeKind)}">${filtered.map(p => {
          const isHelp = p._kind === 'help';
          const isUnresolved = isHelp && !(p.replyCount > 0);
          const canDelete = !p.synced || isMyCommunityPost(p.id) || (p.ownerKey && p.ownerKey === getVoterKey());
          return `
            <article class="ev-card feed-card ${p.isDemo ? 'is-sample-card' : ''}" data-post-id="${esc(p.id)}">
              ${p.isDemo ? `<span class="sample-corner-tag">示例</span>` : ''}
              <header class="row-between">
                <div class="meta-line">
                  <span class="badge">${esc(p.school)}</span>
                  <span class="caption-4">${esc(KIND_LABELS[p._kind] || '动态')}</span>
                </div>
                <div class="row-sm shrink-0">
                  <span class="caption-5 mono">${esc(p.date)}</span>
                  <div class="feed-card-menu-wrap">
                    <button type="button" class="btn quiet icon-only feed-card-more" data-fp-more="${esc(p.id)}" aria-label="更多操作" aria-haspopup="menu" aria-expanded="false">⋯</button>
                    <div class="feed-card-menu" data-fp-menu="${esc(p.id)}" role="menu" hidden>
                      <button type="button" role="menuitem" data-fp-report="${esc(p.id)}">举报</button>
                      ${canDelete ? `<button type="button" role="menuitem" class="text-danger" data-fp-delete="${esc(p.id)}">删除</button>` : ''}
                    </div>
                  </div>
                </div>
              </header>

              <h3 class="title-2 feed-card-title">
                ${isUnresolved ? `<span class="unresolved-dot" title="待本校同学回复" aria-label="未解决"></span>` : ''}
                <span>${esc(p.title)}</span>
              </h3>

              <p class="ev-card-body">${esc(smartExcerpt(p.body, 180))}</p>

              ${Array.isArray(p.replies) && p.replies.length ? `
                <div class="surface-paper stack-xs">
                  <span class="caption-5 text-primary"><strong>同校回复（${p.replies.length}）</strong></span>
                  ${p.replies.slice(-2).map(rep => `
                    <div class="caption-4"><strong>${esc(rep.author)}：</strong>${esc(rep.body)}</div>
                  `).join('')}
                </div>
              ` : ''}

              <footer class="ev-card-actions row-between mt-auto pt-sm border-t">
                <span class="caption-5">${esc(p.author)}${p.authorBadge ? ` · <span class="text-accent">${esc(p.authorBadge)}</span>` : ''}${!p.synced ? ' · 仅本机' : ''}</span>
                <div class="row-sm">
                  ${isHelp ? `<button type="button" class="btn primary sm" data-fp-reply="${esc(p.id)}">我来回答</button>` : ''}
                  <button type="button" class="btn quiet sm" data-fp-ack="${esc(p.id)}" data-fp-ch="${esc(p._channel)}">
                    ${iconSvg('thumbs-up', 'sm')} 有用 (${p.verified || p.likes || 0})
                  </button>
                </div>
              </footer>
            </article>
          `;
        }).join('')}</div>`;

        slot.querySelectorAll('[data-fp-reply]').forEach(btn => {
          btn.addEventListener('click', () => {
            const post = filtered.find(x => String(x.id) === btn.getAttribute('data-fp-reply'));
            if (post) openReplyDialog(post, () => renderBody(true));
          });
        });
        slot.querySelectorAll('[data-fp-ack]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const pid = btn.getAttribute('data-fp-ack');
            const ch = btn.getAttribute('data-fp-ch') || 'forum';
            await bumpCommunityCounter(ch, pid, ch === 'plaza' ? 'likes' : 'verified');
            showToast('已点赞支持', 'success');
            renderBody(true);
          });
        });
        slot.querySelectorAll('[data-fp-more]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.getAttribute('data-fp-more');
            const menu = Array.from(slot.querySelectorAll('.feed-card-menu')).find(m => m.getAttribute('data-fp-menu') === id);
            const willOpen = Boolean(menu && menu.hidden);
            slot.querySelectorAll('.feed-card-menu').forEach(m => { m.hidden = true; });
            slot.querySelectorAll('[data-fp-more]').forEach(b => b.setAttribute('aria-expanded', 'false'));
            if (menu && willOpen) {
              menu.hidden = false;
              btn.setAttribute('aria-expanded', 'true');
            }
          });
        });
        slot.querySelectorAll('[data-fp-report]').forEach(btn => {
          btn.addEventListener('click', () => {
            const post = filtered.find(x => String(x.id) === btn.getAttribute('data-fp-report'));
            if (post) openReportPostDialog(post);
          });
        });
        slot.querySelectorAll('[data-fp-delete]').forEach(btn => {
          btn.addEventListener('click', () => {
            const post = filtered.find(x => String(x.id) === btn.getAttribute('data-fp-delete'));
            if (post) openDeletePostDialog(post);
          });
        });
      }

      slot.querySelector('#forumScopeToggleBtn')?.addEventListener('click', () => {
        scopeSchool = activeScope ? 'ALL' : '';
        renderBody(false);
      });
      return;
    }

    if (subView === 'schedules') {
      const curSchool = appState.school || '';
      let schoolRealServices = [];
      if (curSchool) {
        // 已选校：先同步切出加载态，避免异步请求期间仍停留在上一屏被误判为“点了没反应”
        slot.innerHTML = `
          <div class="stack-lg">
            <section class="stack-sm">
              <div class="row-between">
                <div>
                  <h2 class="heading-4" id="scheduleRealHeading" data-anchor>${esc(curSchool)} · 校园服务规定</h2>
                  <p class="caption-3 mt-xs">正在加载本校服务时间表，马上就好…</p>
                </div>
                <div class="row-wrap">
                  <button type="button" class="btn ghost sm" id="schedSwitchSchoolBtn">${iconSvg('map-pin', 'sm')} 切换（${esc(curSchool)}）</button>
                  <button type="button" class="btn primary sm" id="schedAddCustomBtn">${iconSvg('plus', 'sm')} 补充实测时间</button>
                </div>
              </div>
              <div class="caption-4 text-accent" role="status" aria-live="polite">正在加载本校服务时间表…</div>
              ${renderAnnotatedSkeleton('list', 3)}
            </section>
          </div>
        `;
        slot.querySelector('#schedSwitchSchoolBtn')?.addEventListener('click', () => openSchoolSwitcherDialog(() => renderBody()));
        slot.querySelector('#schedAddCustomBtn')?.addEventListener('click', openAddScheduleDialog);
        try {
          // 直接按学校分页查询（单校 114 条一次拉回，且 bypassCache 保证与政策手册同源同新鲜度）
          const page = await fetchHandbookPage({ school: curSchool, limit: 200, bypassCache: true });
          if (seq !== bodyRenderSeq) return;
          schoolRealServices = pickSchoolServiceRows(page.rows || []);
        } catch {}
      }
      if (seq !== bodyRenderSeq) return;

      const schedules = window.WCMetabolism?.listSchedules ? window.WCMetabolism.listSchedules(curSchool || 'all') : [];
      const customSchedules = schedules.filter(s => !s.is_demo);
      const demoSchedules = schedules.filter(s => s.is_demo !== false);

      slot.innerHTML = `
        <div class="stack-lg">
          <section class="stack-sm">
            <div class="row-between">
              <div>
                <h2 class="heading-4" id="scheduleRealHeading" data-anchor>
                  ${curSchool ? `${esc(curSchool)} · 校园服务规定` : '按学校查看图书馆、宿舍与办事大厅规定'}
                </h2>
                <p class="caption-3 mt-xs">切换学校后实时更新对应学校的公开条文。</p>
              </div>
              <div class="row-wrap">
                <button type="button" class="btn ghost sm" id="schedSwitchSchoolBtn">${iconSvg('map-pin', 'sm')} ${curSchool ? `切换（${esc(curSchool)}）` : '选择学校'}</button>
                <button type="button" class="btn primary sm" id="schedAddCustomBtn">${iconSvg('plus', 'sm')} 补充实测时间</button>
              </div>
            </div>

            ${curSchool ? (schoolRealServices.length ? `
              <div class="handbook-grid">
                ${schoolRealServices.map(({ serviceTag, row }) => {
                  const dom = extractDomain(row.source_url);
                  const unit = describeSourceUnit(row.source_url, row.school) || dom || row.source_type || '学校官网';
                  const link = describeSourceLink(row);
                  return `
                    <article class="ev-card">
                      <div class="meta-line">
                        <span class="badge">${esc(row.school)}</span>
                        <span>${esc(serviceTag)}</span>
                      </div>
                      <h3 class="title-2">${esc(row.title)}</h3>
                      <p class="ev-card-body">${esc(smartExcerpt(row.answer, 160))}</p>
                      <div class="ev-card-meta">
                        <span class="caption-5 mono truncate" title="${esc(dom || '')}">${esc(unit)} · ${esc(row.source_date || '近期')}</span>
                        ${link ? `<a class="btn link caption-4" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer" title="${esc(link.title)}">${esc(link.short)} ${iconSvg('arrow-up-right', 'sm')}</a>` : ''}
                      </div>
                    </article>
                  `;
                }).join('')}
              </div>
            ` : renderEmptyState({
              icon: 'clock',
              title: `暂未收录「${curSchool}」的精细开关门时间`,
              desc: '欢迎点击上方「补充实测时间」记录本校食堂、快递与图书馆的开放时间。'
            })) : ''}
          </section>

          ${customSchedules.length ? `
            <section class="stack-sm">
              <h3 class="heading-5">本机补充的实测时间（${customSchedules.length} 条）</h3>
              <div class="handbook-grid">
                ${customSchedules.map(sc => `
                  <article class="ev-card">
                    <div class="meta-line">
                      <span class="badge">${esc(sc.school_name || '本校')}</span>
                      <span>${esc(sc.catLabel || '校园服务')}</span>
                    </div>
                    <h3 class="title-2">${esc(sc.name)}</h3>
                    <p class="body-2 text-accent"><strong>${esc(sc.hours)}</strong></p>
                    <p class="caption-3">地点：${esc(sc.location || '待补充')}</p>
                  </article>
                `).join('')}
              </div>
            </section>
          ` : ''}

          <section class="stack-sm">
            <div class="community-notice-bar">
              <span><strong>通用参考模板</strong>：以下 5 张为高校常见服务时间结构，具体以本校后勤与图书馆公告为准。</span>
            </div>
            <div class="handbook-grid">
              ${demoSchedules.map(sc => `
                <article class="ev-card is-sample-card">
                  <span class="sample-corner-tag">参考模板</span>
                  <div class="meta-line">
                    <span class="badge">${esc(sc.catLabel || '校园服务')}</span>
                    <span>每 45 天复核</span>
                  </div>
                  <h3 class="title-2">${esc(sc.name)}</h3>
                  <p class="body-2"><strong>${esc(sc.hours)}</strong></p>
                  <p class="caption-3">位置：${esc(sc.location)}</p>
                  <div class="ev-card-caveat">${esc(sc.note)}</div>
                </article>
              `).join('')}
            </div>
          </section>
        </div>
      `;

      slot.querySelector('#schedSwitchSchoolBtn')?.addEventListener('click', () => openSchoolSwitcherDialog(() => renderBody()));
      slot.querySelector('#schedAddCustomBtn')?.addEventListener('click', openAddScheduleDialog);
      return;
    }

    if (subView === 'graduation') {
      const letters = window.WCLiving?.listGraduationLetters ? window.WCLiving.listGraduationLetters() : [];
      if (!letters.length) {
        const sampleLetters = [
          {
            cohort: '示范样本 · 2025 届',
            author_name: '某位毕业生学长',
            letter_study: '大二上把高数、线代和英语四级一次过掉，后面专业课才有余力做科研和竞赛；每学期开学第一周就把教务日历上的缓考、退课节点记进手机提醒。',
            letter_life: '宿舍矛盾别硬憋，先约室友把作息和卫生值日写清楚；食堂二楼靠窗的位置晚上七点后最安静，适合背单词。',
            letter_regret: '大三才第一次去图书馆的馆际互借，其实大一就能用；早点问学长学姐，很多弯路根本不用自己走。'
          },
          {
            cohort: '示范样本 · 2024 届',
            author_name: '另一位毕业生学姐',
            letter_study: '专业课期末别只背 PPT，把老师课后留的思考题手写一遍，比刷三套题都管用；小组作业提前定好分工和截止时间。',
            letter_life: '体测前一个月开始每周跑三次步，别等到体测当周才练；校园卡丢了立刻在公众号挂失，补办只要 20 元。',
            letter_regret: '没有早点参加一次交换或暑期学校，总觉得自己没准备好，其实机会都是边做边学的。'
          }
        ];
        slot.innerHTML = renderEmptyState({
          icon: 'book-open',
          title: '还没有毕业生留信',
          desc: '给下一届留下学业、生活与遗憾三封信，让校园经验传下去。',
          actionLabel: '写下第一条经验',
          actionId: 'gradEmptyBtn'
        }) + `
          <section class="stack-sm mt-md">
            <div class="row-between">
              <div>
                <h3 class="heading-5">三封信可以怎么写</h3>
                <p class="caption-4 muted mt-xs">以下 2 篇为「示范样本」（非真实毕业生投稿），帮助你一眼看懂格式与内容范围。</p>
              </div>
              <span class="badge">示范样本</span>
            </div>
            <div class="handbook-grid">
              ${sampleLetters.map(l => `
                <article class="ev-card is-sample-card">
                  <span class="sample-corner-tag">示范样本</span>
                  <div class="meta-line">
                    <span class="badge">${esc(l.cohort)}</span>
                    <span>${esc(l.author_name)}</span>
                  </div>
                  <div class="stack-xs body-6">
                    <p><strong>学业信：</strong>${esc(l.letter_study)}</p>
                    <p><strong>生活信：</strong>${esc(l.letter_life)}</p>
                    <p><strong>遗憾信：</strong>${esc(l.letter_regret)}</p>
                  </div>
                </article>
              `).join('')}
            </div>
          </section>
        `;
        slot.querySelector('#gradEmptyBtn')?.addEventListener('click', () => openNewPostDialog({ draftTitle: '给下一届的三封信' }));
        return;
      }
      slot.innerHTML = `
        <div class="handbook-grid">
          ${letters.map(l => `
            <article class="ev-card">
              <div class="meta-line">
                <span class="badge">${esc(l.cohort || '毕业生')}</span>
                <span>${esc(l.author_name || '毕业生学长')}</span>
              </div>
              <div class="stack-xs body-6">
                <p><strong>学业信：</strong>${esc(l.letter_study)}</p>
                <p><strong>生活信：</strong>${esc(l.letter_life)}</p>
                <p><strong>遗憾信：</strong>${esc(l.letter_regret)}</p>
              </div>
              <div class="row-between pt-sm border-t">
                <span class="caption-5">${l.claimed_by_name ? `已被 ${esc(l.claimed_by_name)} 认领` : '待新生认领'}</span>
                <button type="button" class="btn ghost sm" data-claim-gl="${esc(l.id)}">${iconSvg('medal', 'sm')} 认领传承</button>
              </div>
            </article>
          `).join('')}
        </div>
      `;
      slot.querySelectorAll('[data-claim-gl]').forEach(btn => {
        btn.addEventListener('click', () => {
          btn.disabled = true;
          showToast('已认领这份毕业传承', 'success');
        });
      });
      return;
    }

    if (subView === 'salvage') {
      slot.innerHTML = `
        <div class="wc-card stack-md">
          <div>
            <h3 class="heading-4">群聊经验整理</h3>
            <p class="caption-3 mt-xs">粘贴班级群或迎新群里的实用回复，自动隐藏手机号、邮箱、学号和寝室门牌，整理成可发布的经验帖。</p>
          </div>
          <textarea id="salvageRawInput" class="field" rows="5" placeholder="粘贴一段群聊经验，例如：学长说补考在 3 月初报名，有问题找 13800138000 或去 5 栋 402…"></textarea>
          <div>
            <button type="button" class="btn primary sm" id="salvageRunBtn">${iconSvg('sparkles', 'sm')} 脱敏并整理</button>
          </div>
          <div id="salvageOutSlot"></div>
        </div>
      `;
      slot.querySelector('#salvageRunBtn').addEventListener('click', () => {
        const raw = slot.querySelector('#salvageRawInput').value.trim();
        if (raw.length < 8) { showToast('请粘贴至少 8 个字的群聊文本', 'error'); return; }
        const cleaned = window.WCCore?.maskPII ? window.WCCore.maskPII(raw) : raw.replace(/1[3-9]\d{9}/g, '[手机号已隐藏]');
        slot.querySelector('#salvageOutSlot').innerHTML = `
          <div class="surface-paper stack-sm">
            <div class="meta-line">
              <span class="badge">已自动隐藏隐私</span>
              <span>可直接在下方编辑后发布</span>
            </div>
            <textarea id="salvageEditArea" class="field" rows="5" aria-label="脱敏后的整理内容，可继续编辑">${esc(cleaned)}</textarea>
            <div><button type="button" class="btn primary sm" id="salvagePublishBtn">发布到问学长</button></div>
          </div>
        `;
        slot.querySelector('#salvagePublishBtn').addEventListener('click', () => {
          const edited = slot.querySelector('#salvageEditArea')?.value?.trim() || cleaned;
          openNewPostDialog({ draftTitle: '群聊整理：校园实用避坑经验', draftBody: edited, draftType: 'guide' });
        });
      });
      return;
    }

    if (subView === 'ambassadors') {
      renderCommunityEcosystemPanel(slot);
    }
  };

  host.querySelectorAll('[data-pkind]').forEach(btn => {
    btn.addEventListener('click', () => {
      subView = 'feed';
      activeKind = btn.getAttribute('data-pkind');
      scrollToTopInstant();
      renderBody(false);
    });
  });

  host.querySelectorAll('[data-fmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-fmode');
      subView = subView === target ? 'feed' : target;
      scrollToTopInstant();
      renderBody(false);
    });
  });

  host.querySelector('#forumNewPostBtn').addEventListener('click', () => openNewPostDialog({ draftType: 'guide' }));
  host.querySelector('#forumHelpPostBtn').addEventListener('click', () => openNewPostDialog({ draftType: 'help' }));

  const offSchool = bus.on('school:change', () => renderBody(false));
  // 同一会话内再次进入问学长：先用内存缓存秒开，再静默刷新
  if (forumFeedCache) {
    renderBody(false);
    setTimeout(() => { if (host.isConnected) renderBody(true); }, 60);
  } else {
    renderBody(true);
  }

  if (routeParams.draftTitle || routeParams.draftBody) {
    openNewPostDialog({
      draftTitle: routeParams.draftTitle || '',
      draftBody: routeParams.draftBody || '',
      draftSchool: routeParams.draftSchool || '',
      draftSchoolFromQuery: Boolean(routeParams.draftSchoolFromQuery),
      draftType: routeParams.draftType || 'guide'
    });
  }

  return () => {
    bodyRenderSeq += 1;
    offSchool();
  };
}

/* ==================== 2. 兼容 #plaza 路由（统一归入「问学长」） ==================== */
export function renderPlazaPage(host, routeParams = {}) {
  return renderForumPage(host, { ...routeParams, tab: 'feed', kind: routeParams.kind || 'all' });
}

/* ==================== 3. 智能课表（任意周次 + AI 截图导入 + 单条删除） ==================== */
let memoryTimetable = [];

function parseWeeksText(text, total = 20) {
  const raw = String(text || '').trim();
  if (!raw) return Array.from({ length: total }, (_, i) => i + 1);
  let parity = null;
  let body = raw.replace(/\s/g, '');
  if (/单周/.test(body)) { parity = 'odd'; body = body.replace(/单周/g, ''); }
  else if (/双周/.test(body)) { parity = 'even'; body = body.replace(/双周/g, ''); }
  body = body.replace(/第|周/g, '').replace(/[（）()]/g, '').replace(/[^\d,\-，、;；]/g, '');
  const set = new Set();
  for (const part of body.split(/[,，、;；]/).filter(Boolean)) {
    const m = part.match(/^(\d+)-(\d+)$/);
    if (m) {
      let a = Number(m[1]);
      let b = Number(m[2]);
      if (a > b) [a, b] = [b, a];
      for (let w = a; w <= b; w += 1) set.add(w);
    } else if (/^\d+$/.test(part)) {
      set.add(Number(part));
    }
  }
  let list = [...set].filter(w => w >= 1 && w <= total).sort((a, b) => a - b);
  if (!list.length) list = Array.from({ length: total }, (_, i) => i + 1);
  if (parity === 'odd') list = list.filter(w => w % 2 === 1);
  if (parity === 'even') list = list.filter(w => w % 2 === 0);
  return list;
}

function formatWeeks(weeks) {
  const arr = [...new Set((Array.isArray(weeks) ? weeks : []).map(Number).filter(w => w > 0))].sort((a, b) => a - b);
  if (!arr.length) return '周次待定';
  if (arr.length >= 3 && arr.every((w, i) => i === 0 || w - arr[i - 1] === 2)) {
    return `${arr[0]}-${arr[arr.length - 1]} ${arr[0] % 2 === 1 ? '单周' : '双周'}`;
  }
  const parts = [];
  let start = arr[0];
  let prev = arr[0];
  for (let i = 1; i <= arr.length; i += 1) {
    const cur = arr[i];
    if (i === arr.length || cur !== prev + 1) {
      parts.push(start === prev ? String(start) : `${start}-${prev}`);
      if (i === arr.length) break;
      start = cur;
    }
    prev = cur;
  }
  return `${parts.join(',')} 周`;
}

function normalizeCourse(raw) {
  const fallbackText = raw?.parity === 'odd' ? '1-20单周' : raw?.parity === 'even' ? '1-20双周' : '1-20';
  const weeks = Array.isArray(raw?.weeks) && raw.weeks.length
    ? raw.weeks.map(Number).filter(w => w > 0)
    : parseWeeksText(raw?.weeksText || fallbackText);
  return {
    id: String(raw?.id || 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)),
    name: String(raw?.name || '未命名课程').trim(),
    day: Math.min(7, Math.max(1, Number(raw?.day) || 1)),
    slot: String(raw?.slot || '待定').trim(),
    room: String(raw?.room || '教室待定').trim(),
    weeks
  };
}

function normalizeAiDay(v) {
  if (typeof v === 'number' && v >= 1 && v <= 7) return Math.round(v);
  const s = String(v || '').trim();
  const zh = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
  const hit = s.match(/[一二三四五六日天]/);
  if (hit) return zh[hit[0]];
  const n = Number(s.replace(/[^\d]/g, ''));
  return n >= 1 && n <= 7 ? n : 1;
}

/* 兼容不支持 createImageBitmap 的浏览器，并及时释放 GPU 纹理避免内存泄漏 */
async function readCompressedImageDataUrl(file, maxDim = 1600) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.86);
    } finally {
      try { bitmap.close(); } catch {}
    }
  }
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objUrl;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round((img.naturalWidth || 1) * scale);
    canvas.height = Math.round((img.naturalHeight || 1) * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

export function renderTimetablePage(host) {
  let activeWeek = 'all';
  let persist = readLS(TT_PERSIST_KEY, false);
  if (persist && !memoryTimetable.length) {
    memoryTimetable = (readLS(TT_DATA_KEY, []) || []).map(normalizeCourse);
  }

  const SAMPLE = [
    { id: 'c1', day: 1, slot: '08:00–09:40', name: '高等数学 (上)', room: '致远楼 204', weeks: parseWeeksText('1-16') },
    { id: 'c2', day: 1, slot: '14:00–15:40', name: '数据结构与算法', room: '信息楼 308', weeks: parseWeeksText('1-16') },
    { id: 'c3', day: 2, slot: '10:00–11:40', name: '大学英语听说', room: '外语楼 105', weeks: parseWeeksText('1-16单周') },
    { id: 'c4', day: 3, slot: '08:00–09:40', name: '线性代数', room: '致远楼 110', weeks: parseWeeksText('1-16') },
    { id: 'c5', day: 4, slot: '14:00–15:40', name: '计算机网络实验', room: '实验中心 B402', weeks: parseWeeksText('1-16双周') },
    { id: 'c6', day: 5, slot: '10:00–11:40', name: '人工智能导论', room: '逸夫楼 501', weeks: parseWeeksText('1-16') },
    { id: 'c7', day: 6, slot: '09:00–11:40', name: '创新创业实践（集中周）', room: '创客空间', weeks: parseWeeksText('3-4') }
  ];

  const DAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const todayIdx = ((new Date().getDay() + 6) % 7) + 1;

  const syncStorage = () => {
    writeLS(TT_PERSIST_KEY, persist);
    if (persist) writeLS(TT_DATA_KEY, memoryTimetable);
    else { try { localStorage.removeItem(TT_DATA_KEY); } catch {} }
  };

  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad">
      <div class="wc-container stack-md">
        <header class="row-end">
          <div>
            <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>隐私优先 · 默认仅内存运行</span>
            <h1 class="heading-2 mt-xs" id="timetableHeading" data-anchor>智能课表</h1>
            <p class="body-6 muted mt-xs">支持任意周次（1-2 周、5-7 周、单双周、集中短课）与截图识别导入；点击课程卡片可编辑，勾选暂存后才写入本机。</p>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="ttSampleBtn">载入示例课表</button>
            <button type="button" class="btn ghost sm" id="ttClearBtn" hidden>清空课表</button>
            <button type="button" class="btn ghost sm" id="ttImportBtn">${iconSvg('sparkles', 'sm')} 从课表截图导入</button>
            <button type="button" class="btn primary sm" id="ttAddBtn">${iconSvg('plus', 'sm')} 添加课程</button>
          </div>
        </header>

        <div class="wc-card row-between">
          <div class="row-wrap">
            <label class="caption-3 text-primary" for="ttWeekSelect"><strong>查看周次</strong></label>
            <select id="ttWeekSelect" class="field" style="width:auto;min-height:36px;padding:4px 12px;">
              <option value="all">全部周</option>
              ${Array.from({ length: 20 }, (_, i) => i + 1).map(w => `<option value="${w}">第 ${w} 周</option>`).join('')}
            </select>
            <span class="caption-5">选中具体周次后，仅展示该周有排课的课程</span>
          </div>
          <label class="row-sm caption-3" style="cursor:pointer;">
            <input type="checkbox" id="ttPersistChk" ${persist ? 'checked' : ''}> 保存在本机浏览器（取消立即清除）
          </label>
        </div>

        <div id="ttNextSlot"></div>
        <div id="ttGridSlot"></div>
      </div>
    </div>
  `;

  const renderGrid = () => {
    const clearBtn = host.querySelector('#ttClearBtn');
    if (clearBtn) clearBtn.hidden = !memoryTimetable.length;
    const shown = activeWeek === 'all'
      ? memoryTimetable
      : memoryTimetable.filter(c => c.weeks.includes(Number(activeWeek)));
    const todayList = shown.filter(c => c.day === todayIdx);

    const nextSlot = host.querySelector('#ttNextSlot');
    nextSlot.innerHTML = todayList.length
      ? `<div class="surface-paper row-between">
          <span class="caption-3 text-accent">${iconSvg('clock', 'sm')} 今日课程 · ${DAYS[todayIdx - 1]}</span>
          <strong class="title-3">${esc(todayList[0].name)} · ${esc(todayList[0].slot)} · ${esc(todayList[0].room)}</strong>
        </div>`
      : '';

    const gridSlot = host.querySelector('#ttGridSlot');
    if (!shown.length) {
      gridSlot.innerHTML = renderEmptyState({
        icon: 'calendar',
        title: memoryTimetable.length ? `第 ${activeWeek} 周没有排课` : '课表还是空的',
        desc: memoryTimetable.length
          ? '切换回「全部周」或其他周次查看完整课表。'
          : '点击「从课表截图导入」一键识别，或先载入示例课表体验。',
        actionLabel: memoryTimetable.length ? '查看全部周' : '载入示例课表',
        actionId: 'ttEmptyActionBtn'
      });
      gridSlot.querySelector('#ttEmptyActionBtn')?.addEventListener('click', () => {
        if (memoryTimetable.length) {
          activeWeek = 'all';
          const sel = host.querySelector('#ttWeekSelect');
          if (sel) sel.value = 'all';
        } else {
          memoryTimetable = SAMPLE.map(normalizeCourse);
          syncStorage();
        }
        renderGrid();
        // 渲染后把标题滚到顶栏下方安全区，并给眉标留出呼吸空间
        const ttHead = host.querySelector('#timetableHeading');
        if (ttHead) {
          const top = Math.max(0, ttHead.getBoundingClientRect().top + window.scrollY - 108);
          try { window.scrollTo({ top, behavior: 'smooth' }); } catch { window.scrollTo(0, top); }
        }
      });
      return;
    }

    gridSlot.innerHTML = `
      <div class="tt-week-grid">
        ${DAYS.map((dName, i) => {
          const dayNum = i + 1;
          const cols = shown.filter(c => c.day === dayNum);
          return `
            <div class="tt-day-col ${dayNum === todayIdx ? 'is-today' : ''}">
              <div class="row-between">
                <strong class="title-4">${dName}</strong>
                ${dayNum === todayIdx ? `<span class="caption-5 text-accent"><strong>今天</strong></span>` : ''}
              </div>
              ${cols.map(c => `
                <div class="tt-course-card" data-tt-edit="${esc(c.id)}" role="button" tabindex="0" title="点击编辑这门课">
                  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:nowrap;gap:4px;">
                    <span class="caption-5 mono text-accent truncate">${esc(c.slot)}</span>
                    <button type="button" class="btn quiet shrink-0" data-tt-del="${esc(c.id)}" aria-label="删除 ${esc(c.name)}" title="删除这门课" style="min-height:20px;width:20px;padding:0;opacity:0.55;">${iconSvg('x', 'sm')}</button>
                  </div>
                  <strong class="title-4">${esc(c.name)}</strong>
                  <span class="caption-5">${esc(c.room)} · ${esc(formatWeeks(c.weeks))}</span>
                </div>
              `).join('') || `<span class="caption-5" style="padding:8px 0;">无排课</span>`}
            </div>
          `;
        }).join('')}
      </div>
    `;

    gridSlot.querySelectorAll('[data-tt-del]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cid = btn.getAttribute('data-tt-del');
        const removed = memoryTimetable.find(x => String(x.id) === cid);
        memoryTimetable = memoryTimetable.filter(x => String(x.id) !== cid);
        syncStorage();
        renderGrid();
        if (removed) showToast(`已删除「${removed.name}」`, 'info', 2200);
      });
    });
    gridSlot.querySelectorAll('[data-tt-edit]').forEach(cardEl => {
      const openEdit = (e) => {
        if (e?.target?.closest?.('[data-tt-del]')) return;
        const course = memoryTimetable.find(x => String(x.id) === cardEl.getAttribute('data-tt-edit'));
        if (course) openCourseDialog(course);
      };
      cardEl.addEventListener('click', openEdit);
      cardEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openEdit(e);
        }
      });
    });
  };

  const openCourseDialog = (course = null) => {
    const editing = Boolean(course);
    const dayVal = editing ? course.day : 1;
    const weeksVal = editing ? formatWeeks(course.weeks).replace(/\s*周$/, '') : '1-16';
    openSheetDialog({
      id: 'wcAddCourseDlg',
      title: editing ? '编辑课程' : '添加课程',
      bodyHtml: `
        <div class="stack-sm">
          <input id="cName" class="field" value="${editing ? esc(course.name) : ''}" placeholder="课程名称（如：概率论与数理统计）">
          <div class="two-col-split">
            <select id="cDay" class="field">${DAYS.map((d, i) => `<option value="${i + 1}" ${i + 1 === dayVal ? 'selected' : ''}>${d}</option>`).join('')}</select>
            <input id="cWeeks" class="field" value="${esc(weeksVal)}" placeholder="周次：1-16 / 1-2,5-7 / 1-16单周">
          </div>
          <p class="caption-5">短课写 <code>3-4</code>；断续周写 <code>1-2,5-7</code>；单双周写 <code>1-16单周</code>。</p>
          <input id="cSlot" class="field" value="${editing ? esc(course.slot) : '10:00–11:40'}" placeholder="上课时间">
          <input id="cRoom" class="field" value="${editing ? esc(course.room) : ''}" placeholder="教学楼与教室（如：博学楼 302）">
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">取消</button></form>
        <button type="button" class="btn primary sm" id="cSaveBtn">${editing ? '保存修改' : '保存课程'}</button>
      `,
      onMount(dlg) {
        dlg.querySelector('#cSaveBtn').addEventListener('click', () => {
          const name = dlg.querySelector('#cName').value.trim();
          if (!name) { showToast('请填写课程名称', 'error'); return; }
          const weeksText = dlg.querySelector('#cWeeks').value.trim();
          const payload = {
            name,
            day: Number(dlg.querySelector('#cDay').value),
            slot: dlg.querySelector('#cSlot').value.trim() || '待定',
            room: dlg.querySelector('#cRoom').value.trim() || '教室待定',
            weeks: parseWeeksText(weeksText)
          };
          if (editing) {
            const idx = memoryTimetable.findIndex(c => String(c.id) === String(course.id));
            if (idx >= 0) memoryTimetable[idx] = normalizeCourse({ ...course, ...payload, id: course.id });
            showToast(`已更新「${name}」`, 'success');
          } else {
            memoryTimetable.push(normalizeCourse({ ...payload, id: 'c-' + Date.now().toString(36) }));
            showToast(`已添加「${name}」`, 'success');
          }
          syncStorage();
          dlg.close();
          renderGrid();
        });
      }
    });
  };

  host.querySelector('#ttWeekSelect')?.addEventListener('change', (e) => {
    activeWeek = e.target.value === 'all' ? 'all' : Number(e.target.value);
    renderGrid();
  });

  host.querySelector('#ttPersistChk').addEventListener('change', (e) => {
    persist = e.target.checked;
    syncStorage();
    showToast(persist ? '已开启本机暂存课表' : '已关闭并清除本机课表', 'info');
  });

  host.querySelector('#ttSampleBtn').addEventListener('click', () => {
    memoryTimetable = SAMPLE.map(normalizeCourse);
    syncStorage();
    showToast('已载入示例课表', 'success');
    renderGrid();
  });

  host.querySelector('#ttAddBtn').addEventListener('click', () => openCourseDialog());

  host.querySelector('#ttClearBtn')?.addEventListener('click', () => {
    if (!memoryTimetable.length) return;
    openSheetDialog({
      id: 'wcTtClearDlg',
      title: '确认清空全部课程？',
      bodyHtml: `
        <div class="stack-sm">
          <p class="body-6">将清空当前课表中的 <strong>${memoryTimetable.length}</strong> 门课程，<strong>清空后无法恢复</strong>。</p>
          <div class="ev-card-caveat">如已开启本机暂存，也会同步清除本机保存的课表数据。</div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn ghost sm" id="ttClearCancelBtn">取消</button>
        <button type="button" class="btn danger sm" id="ttClearConfirmBtn">确认清空</button>
      `,
      onMount(dlg) {
        const cancelBtn = dlg.querySelector('#ttClearCancelBtn');
        try { cancelBtn?.focus(); } catch {}
        cancelBtn?.addEventListener('click', () => dlg.close());
        dlg.querySelector('#ttClearConfirmBtn')?.addEventListener('click', () => {
          memoryTimetable = [];
          syncStorage();
          dlg.close();
          showToast('已清空课表', 'info');
          renderGrid();
        });
      }
    });
  });

  host.querySelector('#ttImportBtn')?.addEventListener('click', () => {
    openSheetDialog({
      id: 'wcTtImportDlg',
      title: '从课表截图导入（AI 视觉识别）',
      bodyHtml: `
        <div class="stack-sm">
          <div class="community-notice-bar">
            <span>截图只用于本次识别，不会保存到服务器。导入前请逐条核对周次，尤其是只上 1–2 周的短课。</span>
          </div>
          <input type="file" id="ttShotInput" accept="image/*" class="field">
          <div id="ttShotPreview" style="display:none;border:1px solid var(--border);border-radius:var(--radius-sm);overflow:hidden;max-height:240px;">
            <img id="ttShotImg" style="width:100%;height:auto;display:block;" alt="课表截图预览">
          </div>
          <div id="ttImportStatus" class="caption-4"></div>
          <div id="ttImportDraft"></div>
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form>
        <button type="button" class="btn primary sm" id="ttRecognizeBtn" disabled>${iconSvg('sparkles', 'sm')} 开始识别</button>
      `,
      onMount(dlg) {
        const fileEl = dlg.querySelector('#ttShotInput');
        const preview = dlg.querySelector('#ttShotPreview');
        const imgEl = dlg.querySelector('#ttShotImg');
        const statusEl = dlg.querySelector('#ttImportStatus');
        const draftEl = dlg.querySelector('#ttImportDraft');
        const recognizeBtn = dlg.querySelector('#ttRecognizeBtn');
        let dataUrl = '';
        let draft = [];

        const setStatus = (text, isError = false) => {
          statusEl.textContent = text || '';
          statusEl.className = isError ? 'caption-4 text-danger' : 'caption-4';
        };

        fileEl.addEventListener('change', async () => {
          const file = fileEl.files?.[0];
          if (!file) return;
          try {
            dataUrl = await readCompressedImageDataUrl(file, 1600);
            imgEl.src = dataUrl;
            preview.style.display = 'block';
            recognizeBtn.disabled = false;
            draftEl.innerHTML = '';
            setStatus('截图已就绪，点击「开始识别」。');
          } catch {
            setStatus('图片读取失败，请换一张 JPG/PNG 截图。', true);
          }
        });

        const parseAiJson = (content) => {
          const text = String(content || '').replace(/```json|```/gi, '').trim();
          const attempts = [text];
          const arrStart = text.indexOf('[');
          const arrEnd = text.lastIndexOf(']');
          if (arrStart >= 0 && arrEnd > arrStart) attempts.push(text.slice(arrStart, arrEnd + 1));
          const objStart = text.indexOf('{');
          const objEnd = text.lastIndexOf('}');
          if (objStart >= 0 && objEnd > objStart) attempts.push(text.slice(objStart, objEnd + 1));
          for (const candidate of attempts) {
            try { return JSON.parse(candidate); } catch {}
          }
          throw new Error('AI 没有返回可解析的课表结构');
        };

        recognizeBtn.addEventListener('click', async () => {
          if (!dataUrl) return;
          const proxy = window.WC_AI_PROXY_URL;
          if (!proxy) { setStatus('AI 识别通道未配置，请先配置 WC_AI_PROXY_URL。', true); return; }
          recognizeBtn.disabled = true;
          const originalText = recognizeBtn.textContent;
          recognizeBtn.textContent = '正在识别…';
          setStatus('正在识别截图，最长等待 45 秒…');
          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), 45000);
          try {
            const prompt = [
              '你是课表识别器。请只输出一个 JSON 对象，不要 markdown、不要解释。',
              '从截图中识别所有课程，格式：',
              '{"courses":[{"name":"","day":1,"slot":"08:00-09:40","room":"","weeks":"1-16","note":""}]}',
              '规则：',
              '1. day 用 1-7 表示周一到周日。',
              '2. slot 用 "HH:MM-HH:MM"；如果图中是节次，保留原文，如 "第1-2节"。',
              '3. weeks 必须写清周次，例如 "1-16"、"1-2,5-7"、"1-16单周"、"3-4"；图中没有周次就留空字符串。',
              '4. 同一门课一周内上多次，请拆成多条。',
              '5. 只识别图中真实存在的课程；不确定的字段留空，并在 note 说明。'
            ].join('\n');
            const resp = await fetch(proxy, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: ac.signal,
              body: JSON.stringify({
                model: 'glm-4v-flash',
                messages: [{
                  role: 'user',
                  content: [
                    { type: 'text', text: prompt },
                    { type: 'image_url', image_url: { url: dataUrl } }
                  ]
                }],
                temperature: 0.1,
                max_tokens: 1024
              })
            });
            const payload = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(payload?.error || `识别服务返回 ${resp.status}`);
            const content = payload?.choices?.[0]?.message?.content;
            const parsed = parseAiJson(content);
            const courseList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.courses) ? parsed.courses : []);
            draft = courseList.map(c => ({
              name: String(c?.name || '').trim(),
              day: normalizeAiDay(c?.day),
              slot: String(c?.slot || '').trim() || '待定',
              room: String(c?.room || '').trim() || '教室待定',
              weeksText: String(c?.weeks || c?.weeksText || '').trim(),
              note: String(c?.note || '').trim()
            })).filter(c => c.name);
            if (!draft.length) {
              setStatus('没有识别到课程。可以换一张更清晰的截图，或手动添加。', true);
              draftEl.innerHTML = '';
              return;
            }
            setStatus(`识别到 ${draft.length} 条课程，请核对周次后再导入。`);
            draftEl.innerHTML = `
              <div class="stack-xs">
                <div class="caption-3 text-primary"><strong>识别结果（可修改周次，取消勾选不导入）</strong></div>
                <div class="stack-xs" style="max-height:280px;overflow:auto;padding-right:4px;">
                  ${draft.map((c, i) => `
                    <label class="surface-flat" style="display:grid;grid-template-columns:auto 1fr;gap:8px;align-items:start;">
                      <input type="checkbox" data-tt-imp-check="${i}" checked style="margin-top:4px;">
                      <div class="min-w-0 stack-xs">
                        <strong class="title-4">${esc(c.name)}</strong>
                        <span class="caption-5">${esc(DAYS[c.day - 1])} · ${esc(c.slot)} · ${esc(c.room)}</span>
                        <input class="field" data-tt-imp-weeks="${i}" value="${esc(c.weeksText)}" placeholder="周次：1-16 / 1-2,5-7 / 3-4">
                        ${c.note ? `<span class="caption-5">备注：${esc(c.note)}</span>` : ''}
                      </div>
                    </label>
                  `).join('')}
                </div>
                <button type="button" class="btn primary sm" id="ttImportConfirmBtn">导入选中的课程</button>
              </div>
            `;
            draftEl.querySelector('#ttImportConfirmBtn')?.addEventListener('click', () => {
              const picked = [];
              draftEl.querySelectorAll('[data-tt-imp-check]').forEach(chk => {
                if (!chk.checked) return;
                const idx = Number(chk.getAttribute('data-tt-imp-check'));
                const c = draft[idx];
                if (!c) return;
                const weeksInput = draftEl.querySelector(`[data-tt-imp-weeks="${idx}"]`);
                picked.push(normalizeCourse({
                  name: c.name,
                  day: c.day,
                  slot: c.slot,
                  room: c.room,
                  weeks: parseWeeksText(weeksInput?.value || c.weeksText || '1-20')
                }));
              });
              if (!picked.length) { setStatus('至少勾选一门课程。', true); return; }
              memoryTimetable.push(...picked);
              syncStorage();
              dlg.close();
              renderGrid();
              showToast(`已导入 ${picked.length} 门课程，请按周次核对`, 'success', 5000);
            });
          } catch (err) {
            if (err?.name === 'AbortError') setStatus('识别超时（45 秒）。可以稍后重试，或先手动添加。', true);
            else setStatus(err?.message || '识别失败，请重试或手动添加。', true);
          } finally {
            clearTimeout(timer);
            recognizeBtn.disabled = false;
            recognizeBtn.textContent = originalText;
          }
        });
      }
    });
  });

  renderGrid();
  return () => {};
}

/* ==================== 4. 我的（一行 4 数 + 三态外观 + 真实邮箱验证 + 角色授权审批） ==================== */
export function renderMePage(host) {
  const openArchiveSnapshotDialog = (item) => {
    const ans = item.answer && typeof item.answer === 'object' ? item.answer : { lead: String(item.answer || ''), steps: [] };
    const evList = Array.isArray(item.evidence) ? item.evidence : [];
    const when = formatDateTime(item.updatedAt || item.createdAt);

    openSheetDialog({
      id: 'wcArchiveSnapDlg',
      title: `历史回答 · ${item.q}`,
      bodyHtml: `
        <div class="stack-sm">
          <div class="community-notice-bar">
            <span>保存于 <strong class="mono">${esc(when)}</strong>，学校规定可能已有更新（离线可直接查看）。</span>
          </div>
          <div class="meta-line">
            ${item.school ? `<span class="badge">${esc(item.school)}</span>` : ''}
            ${item.refused ? `<span>未查到公开出处</span>` : ''}
          </div>
          <p class="body-2">${esc(ans.lead || item.summary || '（旧记录未保存正文，点击下方重新查询）')}</p>
          ${Array.isArray(ans.steps) && ans.steps.length ? `
            <ol class="article-step-list">
              ${ans.steps.map((st, idx) => `
                <li class="article-step-row">
                  <span class="article-step-num">0${idx + 1}</span>
                  <div class="stack-xs">
                    <strong class="title-4">${esc(st.title)}</strong>
                    <p class="body-6 muted">${esc(st.detail)}</p>
                  </div>
                </li>
              `).join('')}
            </ol>
          ` : ''}
          ${evList.length ? `
            <div class="stack-xs pt-sm border-t">
              <strong class="title-4">当时命中的出处（${evList.length} 条）</strong>
              ${evList.map(ev => `
                <div class="surface-paper stack-xs">
                  <div class="row-between">
                    <strong class="caption-3 text-primary">${esc(ev.school)} · ${esc(ev.title)}</strong>
                    <span class="caption-5 mono">${esc(ev.source_date || '')}</span>
                  </div>
                  <p class="caption-3">${esc(smartExcerpt(ev.answer, 150))}</p>
                  ${ev.source_url ? `<a class="btn link caption-4" href="${esc(ev.source_url)}" target="_blank" rel="noopener noreferrer">${esc(ev.source_url)}</a>` : ''}
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form>
        <button type="button" class="btn ghost sm" id="snapOpenRouteBtn">在主页打开</button>
        <button type="button" class="btn primary sm" id="snapReaskBtn">重新联网核对</button>
      `,
      onMount(dlg) {
        dlg.querySelector('#snapOpenRouteBtn')?.addEventListener('click', () => {
          dlg.close();
          bus.emit('navigate', { view: 'ask', archiveId: item.id });
        });
        dlg.querySelector('#snapReaskBtn')?.addEventListener('click', () => {
          dlg.close();
          bus.emit('navigate', { view: 'ask', q: item.q });
        });
      }
    });
  };

  const render = () => {
    const actor = getCurrentActor();
    const archive = window.WCLiving?.loadProblemArchive ? window.WCLiving.loadProblemArchive() : [];
    const myVoteCount = getMyVerificationCount();
    const corrCount = listCorrections().length;
    const ambCount = listAmbassadors().length;
    const themePref = getThemePreference();

    host.innerHTML = `
      <div class="wc-page page-enter page-shell-pad">
        <div class="wc-container stack-lg">
          <header class="row-end">
            <div>
              <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>个人档案与设置 · 绝不收集手机号</span>
              <h1 class="heading-2 mt-xs" id="meHeading" data-anchor>我的</h1>
              <div class="row-wrap mt-xs">
                <span class="badge ${actor.isEdu ? 'accent' : ''}" title="${esc(actor.badgeHint || '')}">${esc(actor.badge)}</span>
                <span id="meRoleBadge"></span>
                <span class="body-6 muted">${esc(actor.name)}${actor.email
                  ? ` · ${esc(actor.email)}`
                  : ' · 游客身份：提问与核对记录仅保存在本机，社区发帖会同步云端'}</span>
              </div>
            </div>
            <div class="row-wrap">
              <button type="button" class="btn ghost sm" id="meSwitchSchool">${iconSvg('map-pin', 'sm')} ${esc(appState.school || '设置我的学校')}</button>
              <button type="button" class="btn primary sm" id="meBindEmailBtn">${iconSvg('shield-check', 'sm')} ${actor.verified ? '管理已验证邮箱' : (actor.email ? '去验证邮箱' : '邮箱验证')}</button>
            </div>
          </header>

          <section class="me-stats-strip" aria-label="我的数据概览">
            <div class="me-stat-cell">
              <span class="caption-5">本机保存回答</span>
              <strong class="heading-3 tabular">${archive.length}</strong>
            </div>
            <div class="me-stat-cell">
              <span class="caption-5">核对准确次数</span>
              <strong class="heading-3 tabular">${myVoteCount}</strong>
            </div>
            <div class="me-stat-cell">
              <span class="caption-5">提交纠错</span>
              <strong class="heading-3 tabular">${corrCount}</strong>
            </div>
            <div class="me-stat-cell">
              <span class="caption-5">高校大使</span>
              <strong class="heading-3 tabular">${ambCount}</strong>
            </div>
          </section>

          <section class="two-col-split" aria-label="个人工具快捷入口">
            <button type="button" class="surface-lift row-between" id="meGoTimetable" style="text-align:left;">
              <div class="stack-xs">
                <strong class="title-2">智能课表（含截图导入）</strong>
                <span class="caption-3">支持任意周次组合、今日高亮与 AI 课表截图识别，默认仅存内存</span>
              </div>
              <span class="text-accent">${iconSvg('calendar', 'lg')}</span>
            </button>

            <button type="button" class="surface-lift row-between" id="meGoHandbook" style="text-align:left;">
              <div class="stack-xs">
                <strong class="title-2">全部政策手册与 AI 工具</strong>
                <span class="caption-3">按分类查阅公开规定、247 条通用目录，或导出新生入学包 PDF</span>
              </div>
              <span class="text-accent">${iconSvg('book', 'lg')}</span>
            </button>
          </section>

          <div class="two-col-split">
            <section class="wc-card stack-sm">
              <div>
                <h2 class="heading-5">本机历史回答（${archive.length} 条）</h2>
                <p class="caption-4 mt-xs">你在首页查过的规定会自动保存在此浏览器，断网也能回看；换设备需要用下方按钮导出或导入备份。</p>
              </div>

              ${archive.length ? `
                <div class="stack-xs" style="max-height:340px;overflow-y:auto;">
                  ${archive.slice(0, 30).map(item => {
                    const hasSnap = Boolean(item.answer || item.refused);
                    return `
                      <div class="surface-flat row-between">
                        <div class="min-w-0 flex-1">
                          <strong class="title-4 truncate" style="display:block;">${esc(item.q)}</strong>
                          <span class="caption-5">
                            ${item.school ? `${esc(item.school)} · ` : ''}${esc(formatDateTime(item.updatedAt || item.createdAt))}
                          </span>
                        </div>
                        <div class="row-sm shrink-0">
                          ${hasSnap ? `<button type="button" class="btn link caption-4" data-view-snap="${esc(item.id)}">看原回答</button>` : ''}
                          <button type="button" class="btn ghost sm" data-reask="${esc(item.q)}">再查</button>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              ` : `<p class="body-6 muted">还没有历史记录。去首页查一条校规，回答会自动保存在这里。</p>`}

              <div class="row-wrap pt-sm border-t">
                <button type="button" class="btn ghost sm" id="meExportArchiveBtn">导出 JSON 备份</button>
                <button type="button" class="btn ghost sm" id="meImportArchiveBtn">导入备份</button>
                ${archive.length ? `<button type="button" class="btn quiet sm text-danger" id="meClearArchive">清空全部</button>` : ''}
              </div>
            </section>

            <section class="wc-card stack-md">
              <div class="stack-xs">
                <h2 class="heading-5">外观与偏好设置</h2>
                <p class="caption-4">默认跟随你的系统深浅色设置，也可以手动固定暖纸亮色或暗色。</p>
              </div>

              <div class="seg" role="radiogroup" aria-label="界面外观" id="meThemeSeg">
                <button type="button" class="${themePref === 'system' ? 'on' : ''}" data-theme-pref="system">跟随系统</button>
                <button type="button" class="${themePref === 'light' ? 'on' : ''}" data-theme-pref="light">暖纸亮色</button>
                <button type="button" class="${themePref === 'dark' ? 'on' : ''}" data-theme-pref="dark">暖墨暗色</button>
              </div>

              <div class="stack-xs pt-sm border-t">
                <strong class="title-4">公开账本与评测</strong>
                <p class="caption-4">随时核对我们存了哪些数据、绝不存哪些数据，以及回答准确率的原始测试集。</p>
                <div class="row-wrap mt-xs">
                  <a class="btn ghost sm" href="./transparency/" target="_blank" rel="noopener">公开透明账本 ${iconSvg('arrow-up-right', 'sm')}</a>
                  <a class="btn ghost sm" href="./eval/" target="_blank" rel="noopener">回答评测报告 ${iconSvg('arrow-up-right', 'sm')}</a>
                </div>
              </div>
            </section>
          </div>

          <!-- v9.3 身份授权申请 / 超级管理员审批工作台 -->
          <div id="meIdentitySlot"></div>
        </div>
      </div>
    `;

    host.querySelector('#meGoTimetable')?.addEventListener('click', () => bus.emit('navigate', { view: 'timetable' }));
    host.querySelector('#meGoHandbook')?.addEventListener('click', () => bus.emit('navigate', { view: 'handbook' }));
    host.querySelector('#meSwitchSchool')?.addEventListener('click', () => openSchoolSwitcherDialog(() => render()));
    host.querySelector('#meBindEmailBtn')?.addEventListener('click', () => openEmailAuthDialog(render));

    host.querySelectorAll('[data-theme-pref]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pref = btn.getAttribute('data-theme-pref');
        applyThemePreference(pref, { persist: true });
        host.querySelectorAll('[data-theme-pref]').forEach(b => b.classList.toggle('on', b === btn));
        showToast(pref === 'system' ? '已恢复跟随系统外观' : (pref === 'dark' ? '已切换为暖墨暗色' : '已切换为暖纸亮色'), 'info', 2000);
      });
    });

    host.querySelector('#meClearArchive')?.addEventListener('click', () => {
      openSheetDialog({
        id: 'wcClearArchiveDlg',
        title: '确认清空全部本机历史回答？',
        bodyHtml: `
          <div class="stack-sm">
            <p class="body-6">将清空本机保存的 <strong>${archive.length}</strong> 条历史回答与离线快照，<strong>清空后无法恢复</strong>。</p>
            <div class="ev-card-caveat">建议先关闭本弹窗并点击「导出 JSON 备份」保存一份副本，再执行清空。</div>
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn ghost sm" id="clearArchiveCancelBtn">取消</button>
          <button type="button" class="btn danger sm" id="clearArchiveConfirmBtn">确认清空</button>
        `,
        onMount(dlg) {
          const cancelBtn = dlg.querySelector('#clearArchiveCancelBtn');
          try { cancelBtn?.focus(); } catch {}
          cancelBtn?.addEventListener('click', () => dlg.close());
          dlg.querySelector('#clearArchiveConfirmBtn')?.addEventListener('click', () => {
            if (window.WCLiving?.clearProblemArchive) window.WCLiving.clearProblemArchive();
            else if (window.WCLiving?.saveProblemArchive) window.WCLiving.saveProblemArchive([]);
            dlg.close();
            showToast('已清空本机历史回答', 'info');
            render();
          });
        }
      });
    });

    host.querySelector('#meExportArchiveBtn')?.addEventListener('click', () => {
      const jsonStr = window.WCLiving?.exportProblemArchiveJson
        ? window.WCLiving.exportProblemArchiveJson()
        : JSON.stringify(archive, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `WisdomCampus-历史回答备份-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`已导出 ${archive.length} 条记录`, 'success');
    });

    host.querySelector('#meImportArchiveBtn')?.addEventListener('click', () => {
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = '.json,application/json';
      picker.onchange = async () => {
        const f = picker.files?.[0];
        if (!f) return;
        try {
          const text = await f.text();
          const res = window.WCLiving?.importProblemArchiveJson
            ? window.WCLiving.importProblemArchiveJson(text)
            : { total: 0, added: 0 };
          showToast(`导入成功：新增 ${res.added} 条，共 ${res.total} 条`, 'success');
          render();
        } catch (err) {
          showToast(`导入失败：${err.message || 'JSON 格式不正确'}`, 'error');
        }
      };
      picker.click();
    });

    host.querySelectorAll('[data-view-snap]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hit = archive.find(x => String(x.id) === btn.getAttribute('data-view-snap'));
        if (hit) openArchiveSnapshotDialog(hit);
      });
    });
    host.querySelectorAll('[data-reask]').forEach(btn => {
      btn.addEventListener('click', () => bus.emit('navigate', { view: 'ask', q: btn.getAttribute('data-reask') }));
    });

    renderIdentityPanel();
  };

  /* v9.3 邮箱 OTP 验证码弹窗（含 60s 持久冷却、垃圾邮件排查、管理员密码登录与退出登录） */
  const openEmailAuthDialog = (onDone) => {
    const cur = getCurrentActor();
    const alreadyVerified = cur.mode === 'email' && Boolean(cur.verified);
    let pendingEmail = '';
    let countdownTimer = null;

    const supabaseUrl = String(window.WC_SUPABASE_URL || '').replace(/\/+$/, '');
    const anonKey = String(window.WC_SUPABASE_ANON_KEY || '');

    return openSheetDialog({
      id: 'wcEmailBindDlg',
      title: '邮箱验证 · 绝不收集手机号',
      bodyHtml: `
        <div class="stack-sm">
          <p class="body-6 muted">
            邮箱必须通过验证码验证。未验证的邮箱只作为联系方式保存，<strong>不会获得任何认证标识或审核权限</strong>。
          </p>
          ${alreadyVerified ? `
            <div class="community-notice-bar is-cloud row-between">
              <span>当前已验证：<strong>${esc(cur.email)}</strong></span>
              <button type="button" class="btn quiet sm text-danger" id="bindLogoutBtn">退出登录</button>
            </div>
          ` : ''}
          <div>
            <label class="caption-3" for="bindEmailInput">邮箱地址（推荐 .edu.cn 校园邮箱）</label>
            <input id="bindEmailInput" type="email" class="field mt-xs" value="${esc(cur.email)}" placeholder="例如：lin2023@tsinghua.edu.cn" autocomplete="email">
          </div>
          <div>
            <label class="caption-3" for="bindNickInput">社区显示昵称</label>
            <input id="bindNickInput" class="field mt-xs" value="${esc(cur.name)}" placeholder="例如：2023级林同学" maxlength="16">
          </div>
          <div>
            <button type="button" class="btn primary sm" id="bindSendBtn">发送邮箱验证码</button>
          </div>
          <div id="bindCodeBox" class="stack-sm" style="display:none;">
            <div>
              <label class="caption-3" for="bindCodeInput">6 位邮箱验证码</label>
              <input id="bindCodeInput" class="field mono mt-xs" inputmode="numeric" maxlength="6" placeholder="请输入邮件中的 6 位验证码" autocomplete="one-time-code">
            </div>
            <div class="row-wrap">
              <button type="button" class="btn primary sm" id="bindVerifyBtn">验证并完成绑定</button>
              <button type="button" class="btn ghost sm" id="bindResendBtn" disabled>重新发送</button>
              <span class="caption-5" id="bindCountdown"></span>
            </div>
          </div>
          <div class="caption-4 text-danger" id="bindErrMsg" hidden></div>
          <div class="community-notice-bar" id="bindSpamNotice" style="display:none;">
            <span>验证码已发送。若收件箱没有，请检查<strong>垃圾邮件 / 广告邮件</strong>；发件人是 <strong>3534265414@qq.com（WisdomCampus）</strong>。同一邮箱 60 秒内只能发送一次。</span>
          </div>
          <details>
            <summary class="caption-3" style="cursor:pointer;">没收到验证码？点这里看排查步骤</summary>
            <ol class="caption-5" style="margin:8px 0 0 18px;line-height:1.8;">
              <li>先检查垃圾邮件 / 广告邮件文件夹；</li>
              <li>搜索发件人 <code>3534265414@qq.com</code> 或主题「WisdomCampus 邮箱验证码」；</li>
              <li>同一邮箱 60 秒内只能发送一次，请等倒计时结束再重发；</li>
              <li>仍收不到请联系站点管理员，不要连续点击消耗发送额度。</li>
            </ol>
          </details>
          <details>
            <summary class="caption-3 text-accent" style="cursor:pointer;">国内网络打不开邮件链接？用邮箱 + 密码登录</summary>
            <div class="stack-xs mt-sm">
              <input id="bindPasswordInput" type="password" class="field" placeholder="管理员密码" autocomplete="current-password">
              <div><button type="button" class="btn ghost sm" id="bindPasswordLoginBtn">邮箱 + 密码登录</button></div>
              <p class="caption-5">仅用于部署方已设置密码的管理员账号；普通同学请使用邮箱验证码。</p>
            </div>
          </details>
        </div>
      `,
      footerHtml: `<form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form>`,
      onMount(dialog) {
        const emailEl = dialog.querySelector('#bindEmailInput');
        const nickEl = dialog.querySelector('#bindNickInput');
        const sendBtn = dialog.querySelector('#bindSendBtn');
        const codeBox = dialog.querySelector('#bindCodeBox');
        const codeEl = dialog.querySelector('#bindCodeInput');
        const verifyBtn = dialog.querySelector('#bindVerifyBtn');
        const resendBtn = dialog.querySelector('#bindResendBtn');
        const countdownEl = dialog.querySelector('#bindCountdown');
        const errEl = dialog.querySelector('#bindErrMsg');
        const passwordEl = dialog.querySelector('#bindPasswordInput');
        const passwordLoginBtn = dialog.querySelector('#bindPasswordLoginBtn');

        dialog.querySelector('#bindLogoutBtn')?.addEventListener('click', () => {
          clearAuthSession();
          showToast('已退出邮箱登录，切回本机游客模式', 'info');
          dialog.close();
          onDone();
        });

        const showErr = (msg) => {
          errEl.textContent = msg || '';
          errEl.hidden = !msg;
        };

        const startCountdown = (seconds) => {
          let left = Math.max(1, Math.ceil(seconds));
          resendBtn.disabled = true;
          sendBtn.disabled = true;
          if (!sendBtn.dataset.originalText) sendBtn.dataset.originalText = sendBtn.textContent;
          sendBtn.textContent = `已发送（${left}s）`;
          countdownEl.textContent = `${left} 秒后可重新发送`;
          if (countdownTimer) clearInterval(countdownTimer);
          countdownTimer = setInterval(() => {
            left -= 1;
            if (left <= 0) {
              clearInterval(countdownTimer);
              countdownTimer = null;
              resendBtn.disabled = false;
              sendBtn.disabled = false;
              sendBtn.textContent = sendBtn.dataset.originalText || '发送邮箱验证码';
              countdownEl.textContent = '';
            } else {
              sendBtn.textContent = `已发送（${left}s）`;
              countdownEl.textContent = `${left} 秒后可重新发送`;
            }
          }, 1000);
        };

        try {
          const last = JSON.parse(localStorage.getItem('wc-otp-last-sent') || 'null');
          if (last && last.email && Date.now() - last.at < 60000) {
            emailEl.value = last.email;
            pendingEmail = last.email;
            codeBox.style.display = 'flex';
            sendBtn.dataset.originalText = sendBtn.textContent;
            startCountdown(Math.max(1, Math.ceil((60000 - (Date.now() - last.at)) / 1000)));
          }
        } catch {}

        const sendCode = async () => {
          showErr('');
          const email = emailEl.value.trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showErr('请输入有效的邮箱格式（如 name@school.edu.cn）');
            return;
          }
          if (!supabaseUrl || !anonKey) {
            showErr('邮箱验证通道未配置，请先配置 Supabase URL 与 anon key。');
            return;
          }
          sendBtn.disabled = true;
          const originalText = sendBtn.textContent;
          sendBtn.textContent = '正在发送…';
          let sent = false;
          try {
            const res = await fetch(`${supabaseUrl}/auth/v1/otp`, {
              method: 'POST',
              headers: { apikey: anonKey, 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, create_user: true })
            });
            if (!res.ok) {
              let payload = null;
              try { payload = await res.json(); } catch {}
              const raw = String(payload?.msg || payload?.error_description || payload?.message || payload?.error || '');
              if (res.status === 429 || /rate limit/i.test(raw)) {
                throw new Error('验证码发送太频繁，请等 60 秒后再试。');
              }
              throw new Error(raw || `验证码发送失败（${res.status}）`);
            }
            pendingEmail = email;
            codeBox.style.display = 'flex';
            codeEl.value = '';
            codeEl.focus();
            sent = true;
            if (!sendBtn.dataset.originalText) sendBtn.dataset.originalText = originalText;
            startCountdown(60);
            try { localStorage.setItem('wc-otp-last-sent', JSON.stringify({ email, at: Date.now() })); } catch {}
            const notice = dialog.querySelector('#bindSpamNotice');
            if (notice) notice.style.display = 'flex';
            showToast('验证码已发送，请查收邮箱（含垃圾邮件）', 'success', 5000);
          } catch (err) {
            showErr(err?.message || '验证码发送失败，请稍后重试。');
          } finally {
            if (!sent) {
              sendBtn.disabled = false;
              sendBtn.textContent = originalText;
            }
          }
        };

        const verifyCode = async () => {
          showErr('');
          const email = pendingEmail || emailEl.value.trim().toLowerCase();
          const token = codeEl.value.trim();
          const nick = nickEl.value.trim();
          if (!email) { showErr('请先输入邮箱并发送验证码。'); return; }
          if (!/^\d{6}$/.test(token)) { showErr('请输入邮件中的 6 位数字验证码。'); return; }
          verifyBtn.disabled = true;
          const originalText = verifyBtn.textContent;
          verifyBtn.textContent = '正在验证…';
          try {
            const res = await fetch(`${supabaseUrl}/auth/v1/verify`, {
              method: 'POST',
              headers: { apikey: anonKey, 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, token, type: 'email' })
            });
            if (!res.ok) {
              let payload = null;
              try { payload = await res.json(); } catch {}
              const raw = String(payload?.msg || payload?.error_description || payload?.message || payload?.error || '');
              throw new Error(raw || '验证码无效或已过期，请重新发送。');
            }
            const data = await res.json();
            const userId = data?.user?.id || '';
            try {
              localStorage.setItem('wc-auth-session-v1', JSON.stringify({
                access_token: data?.access_token || '',
                refresh_token: data?.refresh_token || '',
                expires_at: data?.expires_at || Math.floor(Date.now() / 1000) + 3600,
                user: data?.user || null
              }));
            } catch {}
            try {
              localStorage.setItem('wc-email-account-v7', JSON.stringify({
                email,
                nickname: nick || email.split('@')[0],
                userId,
                mode: 'supabase',
                verified: true,
                boundAt: Date.now()
              }));
            } catch {}
            if (nick) try { localStorage.setItem('wc-v8-guest-nick', nick); } catch {}
            const isEdu = /\.edu\.cn$/i.test(email);
            showToast(isEdu ? '高校邮箱已验证，认证标识已解锁' : '邮箱已验证', 'success', 5000);
            dialog.close();
            onDone();
          } catch (err) {
            showErr(err?.message || '验证失败，请重试。');
          } finally {
            verifyBtn.disabled = false;
            verifyBtn.textContent = originalText;
          }
        };

        const loginWithPassword = async () => {
          showErr('');
          const email = emailEl.value.trim().toLowerCase();
          const password = passwordEl.value;
          if (!email || !password) { showErr('请输入邮箱和密码'); return; }
          passwordLoginBtn.disabled = true;
          const originalText = passwordLoginBtn.textContent;
          passwordLoginBtn.textContent = '正在登录…';
          try {
            const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
              method: 'POST',
              headers: { apikey: anonKey, 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, password })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              const raw = String(data?.error_description || data?.msg || data?.error || '');
              throw new Error(/invalid/i.test(raw) ? '邮箱或密码不正确' : (raw || '登录失败'));
            }
            try {
              localStorage.setItem('wc-auth-session-v1', JSON.stringify({
                access_token: data?.access_token || '',
                refresh_token: data?.refresh_token || '',
                expires_at: data?.expires_at || Math.floor(Date.now() / 1000) + 3600,
                user: data?.user || null
              }));
            } catch {}
            try {
              localStorage.setItem('wc-email-account-v7', JSON.stringify({
                email,
                nickname: nickEl.value.trim() || email.split('@')[0],
                userId: data?.user?.id || '',
                mode: 'password',
                verified: true,
                boundAt: Date.now()
              }));
            } catch {}
            showToast('登录成功，邮箱已验证', 'success', 4000);
            dialog.close();
            onDone();
          } catch (err) {
            showErr(err?.message || '登录失败，请检查邮箱和密码');
          } finally {
            passwordLoginBtn.disabled = false;
            passwordLoginBtn.textContent = originalText;
          }
        };

        passwordLoginBtn.addEventListener('click', loginWithPassword);
        passwordEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') loginWithPassword(); });
        sendBtn.addEventListener('click', sendCode);
        resendBtn.addEventListener('click', sendCode);
        verifyBtn.addEventListener('click', verifyCode);
        codeEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') verifyCode(); });
        dialog.addEventListener('close', () => {
          if (countdownTimer) clearInterval(countdownTimer);
        });
      }
    });
  };

  /* v9.3 学校授权申请与超级管理员审批面板 */
  const renderIdentityPanel = async () => {
    const slot = host.querySelector('#meIdentitySlot');
    if (!slot) return;
    const actor = getCurrentActor();
    const roleBadge = host.querySelector('#meRoleBadge');

    if (!actor.verified) {
      if (roleBadge) roleBadge.innerHTML = '';
      slot.innerHTML = `
        <section class="wc-card row-between">
          <div>
            <h2 class="heading-5">学校授权人 / 管理员</h2>
            <p class="caption-4 mt-xs">邮箱未验证，不能申请或持有管理权限。完成邮箱验证码验证后即可申请本校核验授权。</p>
          </div>
          <button type="button" class="btn ghost sm shrink-0" id="meIdentityVerifyBtn">验证邮箱</button>
        </section>`;
      slot.querySelector('#meIdentityVerifyBtn')?.addEventListener('click', () => openEmailAuthDialog(render));
      return;
    }

    let roles = [];
    try { roles = await fetchMyRoles(); } catch {}
    const active = roles.filter(r => !r.status || r.status === 'active');
    const isSuper = active.some(r => r.role === 'super_admin') || isSuperAdminEmail(actor.email);
    const mainRole = active.find(r => r.role !== 'user');
    if (roleBadge) {
      roleBadge.innerHTML = isSuper
        ? `<span class="badge accent">超级管理员</span>`
        : (mainRole ? `<span class="badge accent">${esc(roleLabel(mainRole.role))}${mainRole.school ? ` · ${esc(mainRole.school)}` : ''}</span>` : '');
    }

    if (!isSuper) {
      slot.innerHTML = `
        <section class="wc-card stack-sm">
          <div>
            <h2 class="heading-5">申请学校授权人</h2>
            <p class="caption-4 mt-xs">邮箱已验证。提交后由管理员审批；审批通过前不会获得审核权限。</p>
            ${mainRole ? `<p class="caption-4 text-accent mt-xs">当前角色：${esc(roleLabel(mainRole.role))}${mainRole.school ? ` · ${esc(mainRole.school)}` : ''}</p>` : ''}
          </div>
          <div class="two-col-split">
            <input id="meClaimSchool" class="field" value="${esc(appState.school || '')}" placeholder="申请学校（如：华南农业大学）">
            <select id="meClaimRole" class="field">
              <option value="school_admin">学校授权人（本校审核）</option>
              <option value="moderator">纠错审核人</option>
            </select>
          </div>
          <textarea id="meClaimNote" class="field" rows="3" placeholder="说明你的身份与用途（如：本校教务处学生助理，负责核对转专业与学籍条款）"></textarea>
          <div class="row-between">
            <span class="caption-5">权限由服务端严格校验，审批记录可追溯。</span>
            <button type="button" class="btn primary sm" id="meClaimSubmitBtn">提交授权申请</button>
          </div>
        </section>`;
      slot.querySelector('#meClaimSubmitBtn')?.addEventListener('click', async () => {
        const school = slot.querySelector('#meClaimSchool').value.trim();
        const role = slot.querySelector('#meClaimRole').value;
        const note = slot.querySelector('#meClaimNote').value.trim();
        if (!school) { showToast('请填写申请学校', 'error'); return; }
        const btn = slot.querySelector('#meClaimSubmitBtn');
        btn.disabled = true;
        try {
          await submitSchoolClaim({ school, role, note });
          showToast('授权申请已提交，等待管理员审批', 'success', 5000);
          slot.querySelector('#meClaimNote').value = '';
        } catch (err) {
          if (err.status === 404) showToast('身份表未初始化，请先在 Supabase 执行 migration-v9.3-identity.sql', 'error', 6000);
          else showToast(err.message || '提交失败，请稍后重试', 'error', 5000);
        } finally {
          btn.disabled = false;
        }
      });
      return;
    }

    slot.innerHTML = `
      <section class="wc-card stack-sm">
        <div class="row-between">
          <div>
            <h2 class="heading-5">管理与授权 · 超级管理员</h2>
            <p class="caption-4 mt-xs">学校授权人、大使与纠错审核人的申请都在这里审批。</p>
          </div>
          <span class="badge accent">${esc(actor.email)}</span>
        </div>
        <div id="meClaimsList"><p class="caption-4">正在加载待审批申请…</p></div>
      </section>`;

    const listEl = slot.querySelector('#meClaimsList');
    const showSetup = (msg) => {
      listEl.innerHTML = `<div class="surface-paper stack-xs"><p class="body-6 muted">${esc(msg)}</p><p class="caption-5">请在 Supabase SQL Editor 执行 <code>supabase/migration-v9.3-identity.sql</code>，然后刷新本页。</p></div>`;
    };
    let claims = [];
    try {
      claims = await listPendingClaims();
    } catch (err) {
      if (err.status === 404 || /relation|does not exist/i.test(err.message || '')) showSetup('身份表尚未初始化，暂时无法审批。');
      else showSetup(err.message || '待审批列表加载失败。');
      return;
    }
    if (!claims.length) {
      listEl.innerHTML = `<p class="body-6 muted surface-flat">当前没有待审批的授权申请。</p>`;
      return;
    }
    listEl.innerHTML = `<div class="stack-xs">${claims.map(c => `
      <div class="surface-flat stack-xs">
        <div class="row-wrap">
          <strong class="title-4">${esc(c.school)}</strong>
          <span class="badge">${esc(roleLabel(c.role_requested))}</span>
          <span class="caption-5 mono">${esc(c.email)}</span>
          <span class="caption-5">${esc(String(c.created_at || '').slice(0, 10))}</span>
        </div>
        ${c.note ? `<p class="caption-3">${esc(c.note)}</p>` : ''}
        <div class="row-sm" style="justify-content:flex-end;">
          <button type="button" class="btn ghost sm" data-claim-reject="${esc(c.id)}">拒绝</button>
          <button type="button" class="btn primary sm" data-claim-approve="${esc(c.id)}">通过</button>
        </div>
      </div>`).join('')}</div>`;
    listEl.querySelectorAll('[data-claim-approve]').forEach(btn => btn.addEventListener('click', async () => {
      const claim = claims.find(x => String(x.id) === btn.getAttribute('data-claim-approve'));
      if (!claim) return;
      btn.disabled = true;
      try {
        await reviewSchoolClaim(claim, 'approve');
        showToast('已通过并写入角色', 'success');
        renderIdentityPanel();
      } catch (err) {
        showToast(err.message || '审批失败', 'error');
        btn.disabled = false;
      }
    }));
    listEl.querySelectorAll('[data-claim-reject]').forEach(btn => btn.addEventListener('click', async () => {
      const claim = claims.find(x => String(x.id) === btn.getAttribute('data-claim-reject'));
      if (!claim) return;
      btn.disabled = true;
      try {
        await reviewSchoolClaim(claim, 'reject');
        showToast('已拒绝该申请', 'info');
        renderIdentityPanel();
      } catch (err) {
        showToast(err.message || '操作失败', 'error');
        btn.disabled = false;
      }
    }));
  };

  render();
  return () => {};
}
