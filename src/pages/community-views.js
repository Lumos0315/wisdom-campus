import { describeSourceLink, describeSourceUnit, renderAnnotatedSkeleton, smartExcerpt } from '../components/annotation-ui.js';
import { copyTextWithToast, openConfirmDialog, openSheetDialog, renderEmptyState, showToast, withBusyButton } from '../components/feedback.js';
import { renderCommunityPostCardHtml, renderDialogFooterHtml, renderFormFieldHtml, renderPageHeaderHtml, renderScheduleCardHtml } from '../components/page-ui.js';
import { openSchoolSwitcherDialog } from '../components/school-switcher-opener.js';
import { renderCommunityEcosystemPanel } from '../components/verify-crowd.js';
import { maskSensitiveInput } from '../lib/text-signals.js';
import { appState, bus, esc } from '../lib/bus.js';
import { bumpCommunityCounter, createCommunityPost, deleteCommunityPost, filterCommunityFeed, isCommunityCloudConfigured, isMyCommunityPost, listCommunityPosts, mergeCommunityFeeds, reportCommunityPost, replyCommunityPost } from '../lib/community-store.js';
import { extractDomain, readLS, removeLS, writeLS } from '../lib/format-utils.js';
import { fetchHandbookPage } from '../lib/handbook-db.js';
import { pickSchoolServiceRows } from '../lib/handbook-search.js';
import { iconSvg } from '../lib/icons.js';
import { scrollToTopInstant } from '../lib/master-ux.js';
import { fetchMyRoles, roleLabel } from '../lib/roles.js';
import { syncRouteHash } from '../lib/route-state.js';
import { getCurrentActor, getVoterKey } from '../lib/supabase-extra.js';
export const FORUM_DRAFT_KEY = 'wc-forum-draft-v13';
export function maskCampusDormAddress(text = '') {
  return String(text || '')
    .replace(/(?:[东西南北中甲乙丙丁梅兰竹菊荷松竹兰桂荔桃李杏启林紫荆博学明德A-Za-z\d]{1,6}(?:区|园|苑|村|公寓|宿舍)\s*)?(?:\d{1,2}|[A-Za-z]\d?)\s*(?:栋|幢|号楼|号宿舍楼|舍|斋)\s*[-—#]?\s*\d{3,4}(?:\s*(?:室|寝室|寝|房))?/g, '[寝室门牌已隐藏]');
}
export function countMaskedPrivacyHits(raw = '', cleaned = '') {
  const re = /\[[^\]]*(?:已隐藏|已脱敏|隐藏)[^\]]*\]|\*{3,}|[Xx]{4,}/g;
  const rawHits = (String(raw || '').match(re) || []).length;
  const cleanHits = (String(cleaned || '').match(re) || []).length;
  return Math.max(0, cleanHits - rawHits);
}
export function formatCommunityFeedMarkdown(items = [], { scopeSchool = '', activeKind = 'all', keyword = '', unresolvedOnly = false } = {}) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const kindMap = { all: '全部', help: '求助', guide: '经验', trade: '闲置', team: '组队', chitchat: '情报' };
  const safeScope = maskSensitiveInput(String(scopeSchool || '').trim()) || '全部高校';
  const safeKw = maskSensitiveInput(String(keyword || '').trim());
  const kindLabel = kindMap[activeKind] || '全部';
  if (!list.length) {
    return `# WisdomCampus 问学长社区摘录 · ${safeScope}\n\n当前筛选条件下暂无动态。`;
  }
  const lines = [
    `# WisdomCampus 问学长社区摘录 · ${safeScope}`,
    `> 导出时间：${new Date().toISOString().slice(0, 10)} · 共 ${list.length} 条（分类：${kindLabel}${safeKw ? ` · 关键词：${safeKw}` : ''}${unresolvedOnly ? ' · 仅待回复求助' : ''}）· 隐私已自动脱敏`,
    ''
  ];
  list.slice(0, 30).forEach((p, idx) => {
    const kLabel = kindMap[p._kind] || '动态';
    const sch = maskSensitiveInput(String(p.school || '全国高校通用').trim());
    const title = maskCampusDormAddress(maskSensitiveInput(String(p.title || '无标题').trim()));
    const body = maskCampusDormAddress(maskSensitiveInput(String(p.body || '').replace(/\s+/g, ' ').trim()));
    const clipped = body.length > 260 ? `${body.slice(0, 260)}…` : body;
    const likes = Number(p.verified || p.likes || 0);
    const replies = Number(p.replyCount ?? (Array.isArray(p.replies) ? p.replies.length : 0));
    lines.push(
      `## ${idx + 1}. [${kLabel}] ${title}`,
      `- 学校：${sch} ｜ 有用 ${likes} · 回复 ${replies}`,
      clipped || '（无正文）',
      ''
    );
  });
  return lines.join('\n').trim();
}
export function filterAndSortCommunityPosts(items = [], { keyword = '', sortBy = 'latest', unresolvedOnly = false } = {}) {
  const kw = String(keyword || '').trim().toLowerCase();
  let list = (Array.isArray(items) ? items : []).filter(p => {
    if (!p) return false;
    if (unresolvedOnly && !(p._kind === 'help' && !(Number(p.replyCount) > 0 || (Array.isArray(p.replies) && p.replies.length > 0)))) {
      return false;
    }
    if (!kw) return true;
    return `${p.title || ''} ${p.body || ''} ${p.school || ''} ${p.author || ''}`.toLowerCase().includes(kw);
  });
  const scoreOf = (p) => Number(p.verified || p.likes || 0);
  const repliesOf = (p) => Number(p.replyCount ?? (Array.isArray(p.replies) ? p.replies.length : 0));
  const timeOf = (p) => {
    const raw = p.createdAt || p.created_at || p.date || '';
    const t = typeof raw === 'number' ? raw : Date.parse(String(raw));
    return Number.isFinite(t) ? t : 0;
  };
  list = [...list];
  if (sortBy === 'popular') {
    list.sort((a, b) => scoreOf(b) - scoreOf(a) || timeOf(b) - timeOf(a));
  } else if (sortBy === 'replies') {
    list.sort((a, b) => repliesOf(b) - repliesOf(a) || timeOf(b) - timeOf(a));
  } else {
    list.sort((a, b) => timeOf(b) - timeOf(a));
  }
  return list;
}
function renderStorageNoticeHtml(mode) {
  if (mode === 'cloud') {
    return `<div class="community-notice-bar is-cloud" role="status"><span><strong>已连通云端</strong> · 发布的求助、经验与回复，同校同学换设备也能看到。</span> <span class="caption-5">云端共享</span> </div>`;
  }
  return `<div class="community-notice-bar" role="status"><span><strong>当前为本机模式</strong> · 帖子与回复暂存在你的浏览器，换设备不可见。</span> <span class="caption-5">仅本机可见</span> </div>`;
}
const KIND_LABELS = { help: '求助', guide: '经验', trade: '闲置', team: '组队', chitchat: '情报' };
const REPORT_REASON_OPTIONS = ['垃圾广告或引流', '不实信息或误导', '人身攻击或骚扰', '泄露他人隐私', '其他'].map(v => ({ value: v, label: v }));
const POST_TYPE_OPTIONS = [
  { value: 'help', label: '求助（没查到规定，问问本校同学）' },
  { value: 'guide', label: '经验（避坑指南与办事流程）' },
  { value: 'trade', label: '闲置（教材与二手物品流转）' },
  { value: 'team', label: '组队（竞赛、自习与约伴）' }
];
const SCHEDULE_CAT_OPTIONS = [
  { value: 'express', label: '快递驿站' },
  { value: 'canteen', label: '校园食堂' },
  { value: 'bath', label: '澡堂热水' },
  { value: 'shuttle', label: '校园巴士' },
  { value: 'library', label: '图书馆' },
  { value: 'other', label: '其他校园服务' }
];
export function resolvePostDraftDefaults(opts = {}, fallbackSchool = '') {
  const obj = opts && typeof opts === 'object' ? opts : {};
  const draftSchool = String(obj.draftSchool || '').trim();
  return {
    prefillTitle: typeof opts === 'string' ? opts : String(obj.draftTitle || ''),
    prefillBody: typeof opts === 'string' ? '' : String(obj.draftBody || ''),
    draftSchool,
    resolvedSchool: String(draftSchool || fallbackSchool || '全国高校通用').trim() || '全国高校通用',
    fromQuery: Boolean(obj.draftSchoolFromQuery && draftSchool),
    initType: obj.draftType || 'guide'
  };
}
function renderLetterCardHtml(l, isSample = false) {
  return `<article class="ev-card${isSample ? ' is-sample-card' : ''}">${isSample ? '<span class="sample-corner-tag">示范样本</span> ' : ''}<div class="meta-line"><span class="badge">${esc(l.cohort || '毕业生')}</span> <span>${esc(l.author_name || '毕业生学长')}</span> </div><div class="stack-xs body-6"><p><strong>学业信：</strong>${esc(l.letter_study)}</p><p><strong>生活信：</strong>${esc(l.letter_life)}</p><p><strong>遗憾信：</strong>${esc(l.letter_regret)}</p></div>${isSample ? '' : `<div class="row-between pt-sm border-t"><span class="caption-5">${l.claimed_by_name ? `已被 ${esc(l.claimed_by_name)} 认领` : '待新生认领'}</span><button type="button" class="btn ghost sm" data-claim-gl="${esc(l.id)}">${iconSvg('medal', 'sm')} 认领传承</button> </div>`}</article>`;
}
let forumFeedCache = null;
export function renderForumPage(host, routeParams = {}) {
  let subView = routeParams.tab || 'feed'; // 'feed' | 'schedules' | 'graduation' | 'salvage' | 'ambassadors'
  let activeKind = routeParams.kind || 'all'; // 'all' | 'help' | 'guide' | 'trade' | 'team'
  let scopeSchool = 'ALL';
  let feedKeyword = '';
  let feedSortBy = 'latest';
  let unresolvedOnly = false;
  let latestFilteredPosts = [];
  let searchTimer = 0;
  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad"><div class="wc-container stack-lg">${renderPageHeaderHtml({
      kicker: '同校互助与经验流转',
      title: '问学长',
      headingId: 'forumHeading',
      subtitleHtml: '<p class="body-6 muted mt-xs">查不到的校规向本校同学求助，也可以看学长经验、教材流转和竞赛组队。</p>',
      actionsHtml: `<button type="button" class="btn ghost sm" id="forumHelpPostBtn">${iconSvg('chat', 'sm')} 发起求助</button> <button type="button" class="btn primary sm" id="forumNewPostBtn">${iconSvg('plus', 'sm')} 发一条动态</button>`
    })}<div class="row-between"><div class="seg" role="tablist" aria-label="信息流分类" id="askSeniorKindBar">
            <button type="button" role="tab" aria-selected="${subView === 'feed' && activeKind === 'all' ? 'true' : 'false'}" class="${subView === 'feed' && activeKind === 'all' ? 'on' : ''}" data-pkind="all">全部</button> <button type="button" role="tab" aria-selected="${subView === 'feed' && activeKind === 'help' ? 'true' : 'false'}" class="${subView === 'feed' && activeKind === 'help' ? 'on' : ''}" data-pkind="help">求助</button>
            <button type="button" role="tab" aria-selected="${subView === 'feed' && activeKind === 'guide' ? 'true' : 'false'}" class="${subView === 'feed' && activeKind === 'guide' ? 'on' : ''}" data-pkind="guide">经验</button> <button type="button" role="tab" aria-selected="${subView === 'feed' && activeKind === 'trade' ? 'true' : 'false'}" class="${subView === 'feed' && activeKind === 'trade' ? 'on' : ''}" data-pkind="trade">闲置</button>
            <button type="button" role="tab" aria-selected="${subView === 'feed' && activeKind === 'team' ? 'true' : 'false'}" class="${subView === 'feed' && activeKind === 'team' ? 'on' : ''}" data-pkind="team">组队</button> </div><div class="row-wrap forum-subnav-chips"><button type="button" class="wc-filter-chip" data-fmode="schedules" aria-pressed="${subView === 'schedules' ? 'true' : 'false'}">服务时间表</button>
            <button type="button" class="wc-filter-chip" data-fmode="graduation" aria-pressed="${subView === 'graduation' ? 'true' : 'false'}">毕业三封信</button> <button type="button" class="wc-filter-chip" data-fmode="salvage" aria-pressed="${subView === 'salvage' ? 'true' : 'false'}">群聊整理</button>
            <button type="button" class="wc-filter-chip" data-fmode="ambassadors" aria-pressed="${subView === 'ambassadors' ? 'true' : 'false'}">高校大使</button> </div></div><div class="forum-toolbar wc-card" id="forumFeedToolbar"${subView === 'feed' ? '' : ' hidden'}><div class="forum-search-wrap">${iconSvg('search', 'sm')}<input type="search" id="forumSearchInput" class="field" placeholder="搜索标题、学校或正文关键词…" aria-label="搜索问学长动态"></div><div class="row-wrap shrink-0"><select id="forumSortSel" class="field" aria-label="排序方式" style="width:auto;min-height:36px;padding:4px 10px;"><option value="latest">最新发布</option><option value="popular">最多有用</option><option value="replies">最多回复</option></select><button type="button" class="wc-filter-chip" id="forumUnresolvedBtn" aria-pressed="false">只看待回复求助</button><button type="button" class="btn ghost sm" id="forumCopyMdBtn" hidden>${iconSvg('copy', 'xs')} 复制 .md</button></div></div><div id="forumBodySlot"></div></div></div>
  `;
  const slot = host.querySelector('#forumBodySlot');
  const feedToolbar = host.querySelector('#forumFeedToolbar');
  const closeAllMenus = () => {
    slot.querySelectorAll('.feed-card-menu').forEach(m => { m.hidden = true; });
    slot.querySelectorAll('[data-fp-more]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  };
  slot.addEventListener('click', (e) => { if (!e.target.closest('.feed-card-menu-wrap')) closeAllMenus(); });
  const openReportPostDialog = (post) => openSheetDialog({
    id: 'wcForumReportDlg',
    title: '举报这条动态',
    bodyHtml: `<div class="stack-sm"><div class="ev-card-caveat"><strong>帖子：</strong>${esc(post.title)} · ${esc(post.school)}</div>${renderFormFieldHtml({ id: 'reportReason', label: '举报原因', type: 'select', value: '垃圾广告或引流', options: REPORT_REASON_OPTIONS })}${renderFormFieldHtml({ id: 'reportDetail', label: '补充说明（选填）', type: 'textarea', rows: 3, placeholder: '可补充具体问题，方便管理员核查…' })}</div>`,
    footerHtml: renderDialogFooterHtml({ submitId: 'reportSubmitBtn', submitLabel: '提交举报' }),
    onMount(dlg) {
      const btn = dlg.querySelector('#reportSubmitBtn');
      btn.addEventListener('click', () => withBusyButton(btn, '提交中…', async () => {
        try {
          const res = await reportCommunityPost({ post, reason: dlg.querySelector('#reportReason').value, detail: maskSensitiveInput(dlg.querySelector('#reportDetail').value.trim()) });
          dlg.close();
          showToast(res.mode === 'cloud' ? '举报已提交，我们会尽快核查处理' : '举报已记录在本机，感谢反馈', 'success', 3500);
        } catch (err) { showToast(err.message || '举报提交失败，请稍后再试', 'error'); }
      }));
    }
  });
  const openDeletePostDialog = (post) => openConfirmDialog({
    id: 'wcForumDeleteDlg',
    title: '确认删除这条动态？',
    messageHtml: `将删除「<strong>${esc(post.title)}</strong>」，删除后无法恢复。`,
    caveatHtml: '仅支持删除本机发布或本人发布的帖子；云端删除后其他同学也将不再看到。',
    confirmLabel: '确认删除',
    busyLabel: '删除中…',
    async onConfirm() {
      const res = await deleteCommunityPost(post._channel || 'forum', post.id);
      if (!res.ok) { showToast(res.error || '删除失败，请稍后再试', 'error'); return false; }
      showToast('已删除这条动态', 'success');
      forumFeedCache = null;
      await renderBody(true);
      return true;
    }
  });
  const openReplyDialog = (post, onDone) => openSheetDialog({
    id: 'wcForumReplyDlg',
    title: `回复：${post.title}`,
    bodyHtml: `<div class="stack-sm">${renderStorageNoticeHtml(post.synced || isCommunityCloudConfigured() ? 'cloud' : 'local')}<div class="ev-card-caveat"><strong>学校：</strong>${esc(post.school)} · 欢迎写下本校最新做法或官网链接。</div>${renderFormFieldHtml({ id: 'repBody', label: '你的补充（至少 4 字，发前自动脱敏隐私）', type: 'textarea', rows: 4, placeholder: '写明办理窗口、最新规定或官网链接…' })}<label class="row-sm caption-3"><input type="checkbox" id="repAnon" checked> 匿名回复</label> </div>`,
    footerHtml: renderDialogFooterHtml({ submitId: 'repSubmitBtn', submitLabel: '提交回复' }),
    onMount(dlg) {
      const submitBtn = dlg.querySelector('#repSubmitBtn');
      submitBtn.addEventListener('click', () => {
        const body = dlg.querySelector('#repBody').value.trim();
        const anon = dlg.querySelector('#repAnon').checked;
        if (body.length < 4) { showToast('回复至少写 4 个字', 'error'); return; }
        withBusyButton(submitBtn, '提交中…', async () => {
          try {
            const safeBody = maskSensitiveInput(body);
            const res = await replyCommunityPost(post._channel || 'forum', post.id, { author: anon ? '匿名同校同学' : getCurrentActor().name, body: safeBody });
            showToast(res.mode === 'cloud' ? '回复已同步' : '回复已保存（仅本机可见）', 'success');
            dlg.close();
            if (onDone) onDone();
          } catch (err) { showToast(err.message || '提交失败', 'error'); }
        });
      });
    }
  });
  const openNewPostDialog = (opts = {}) => {
    const base = resolvePostDraftDefaults(opts, appState.school || '');
    const savedDraftRaw = (!base.prefillTitle && !base.prefillBody) ? readLS(FORUM_DRAFT_KEY, null) : null;
    const savedDraft = savedDraftRaw && typeof savedDraftRaw === 'object' && !Array.isArray(savedDraftRaw) ? savedDraftRaw : null;
    const restoredDraft = Boolean(savedDraft && (String(savedDraft.title || '').trim() || String(savedDraft.body || '').trim()));
    const prefillTitle = base.prefillTitle || (restoredDraft ? String(savedDraft.title || '') : '');
    const prefillBody = base.prefillBody || (restoredDraft ? String(savedDraft.body || '') : '');
    const resolvedSchool = base.draftSchool || (restoredDraft && savedDraft.school ? String(savedDraft.school) : base.resolvedSchool);
    const initType = opts?.draftType ? base.initType : (restoredDraft && savedDraft.postType ? String(savedDraft.postType) : base.initType);
    const { fromQuery } = base;
    const isCloud = isCommunityCloudConfigured();
    openSheetDialog({
      id: 'wcForumPostDlg',
      title: initType === 'help' ? '向同校同学求助' : '发一条校园经验或动态',
      bodyHtml: `
        <div class="stack-sm">
          ${renderStorageNoticeHtml(isCloud ? 'cloud' : 'local')}
          ${fromQuery ? `<div class="surface-paper caption-3" id="fpSchoolOriginHint">来自你刚才问的学校：<strong>${esc(resolvedSchool)}</strong> </div>` : ''}
          ${restoredDraft ? `<div class="surface-paper row-between caption-4" id="fpDraftRestoredHint"><span>已恢复上次未发布的本地草稿（已脱敏）。</span><button type="button" class="btn quiet sm" id="fpClearDraftBtn">清空草稿</button></div>` : ''}
          ${renderFormFieldHtml({ id: 'fpType', label: '分类', type: 'select', value: initType, options: POST_TYPE_OPTIONS })}
          ${renderFormFieldHtml({ id: 'fpTitle', label: '标题（至少 5 字）', value: prefillTitle, placeholder: '例如：高数补考前怎么准备 / 宿舍洗衣房几点关门' })}
          ${renderFormFieldHtml({ id: 'fpSchool', label: '适用学校', value: resolvedSchool, placeholder: '留空表示全国高校通用' })}
          ${renderFormFieldHtml({ id: 'fpBody', label: '详细内容（发前自动隐藏手机号与学号）', type: 'textarea', rows: 5, value: prefillBody, placeholder: '写清已核查范围、办事窗口或希望同学补充的问题…' })}
          <label class="row-sm caption-3"><input type="checkbox" id="fpAnon" checked> 匿名发表（取消勾选则展示你的昵称与已验证身份）</label> <div class="caption-4 text-danger" id="fpErr" hidden></div></div>
      `,
      footerHtml: renderDialogFooterHtml({ submitId: 'fpSubmitBtn', submitLabel: initType === 'help' ? '发布求助' : '确认发布' }),
      onMount(dlg) {
        const typeEl = dlg.querySelector('#fpType');
        const titleEl = dlg.querySelector('#fpTitle');
        const schoolEl = dlg.querySelector('#fpSchool');
        const bodyEl = dlg.querySelector('#fpBody');
        const submitBtn = dlg.querySelector('#fpSubmitBtn');
        let draftTimer = 0;
        const clearDraft = () => { removeLS(FORUM_DRAFT_KEY); };
        const persistDraft = () => {
          const title = maskSensitiveInput(titleEl.value.trim());
          const body = maskSensitiveInput(bodyEl.value.trim());
          if (!title && !body) { clearDraft(); return; }
          writeLS(FORUM_DRAFT_KEY, {
            postType: typeEl.value,
            title,
            school: maskSensitiveInput(schoolEl.value.trim()),
            body,
            updatedAt: Date.now()
          });
        };
        const scheduleDraftSave = () => {
          clearTimeout(draftTimer);
          draftTimer = setTimeout(persistDraft, 150);
        };
        dlg.addEventListener('close', () => clearTimeout(draftTimer));
        [titleEl, schoolEl, bodyEl].forEach(el => el?.addEventListener('input', scheduleDraftSave));
        typeEl.addEventListener('change', () => {
          submitBtn.textContent = typeEl.value === 'help' ? '发布求助' : '确认发布';
          scheduleDraftSave();
        });
        dlg.querySelector('#fpClearDraftBtn')?.addEventListener('click', () => {
          clearTimeout(draftTimer);
          clearDraft();
          titleEl.value = '';
          bodyEl.value = '';
          dlg.querySelector('#fpDraftRestoredHint')?.remove();
          showToast('已清空未发布草稿', 'info');
        });
        submitBtn.addEventListener('click', async () => {
          const title = titleEl.value.trim();
          const body = bodyEl.value.trim();
          const school = schoolEl.value.trim() || '全国高校通用';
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
          const res = await withBusyButton(submitBtn, '发布中…', async () => {
            let authorBadge = '';
            if (!anon) {
              const actor = getCurrentActor();
              const roles = await fetchMyRoles().catch(() => []);
              const activeRole = roles.find(r => (!r.status || r.status === 'active') && r.role !== 'user');
              authorBadge = activeRole ? roleLabel(activeRole.role) : (actor.verified ? actor.badge : '');
            }
            const channel = (postType === 'trade' || postType === 'team') ? 'plaza' : 'forum';
            return createCommunityPost(channel, { kind: postType, postType, school: maskSensitiveInput(school), title: maskSensitiveInput(title), body: maskSensitiveInput(body), author: anon ? (postType === 'help' ? '匿名求助同学' : '匿名同学') : getCurrentActor().name, authorBadge });
          });
          if (res?.mode === 'failed') { showToast(res.error || '发布失败，请稍后重试', 'error', 4000); return; }
          clearTimeout(draftTimer);
          clearDraft();
          showToast(res?.mode === 'cloud' ? `已发布到「${school}」` : `已保存到本机「${school}」列表`, 'success', 3500);
          dlg.close();
          subView = 'feed';
          activeKind = postType === 'help' ? 'help' : 'all';
          scopeSchool = 'ALL';
          await renderBody(true);
          const createdId = res?.item?.id ? String(res.item.id) : '';
          if (createdId) {
            const targetCard = Array.from(slot.querySelectorAll('[data-post-id]')).find(el => el.getAttribute('data-post-id') === createdId);
            targetCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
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
        <div class="stack-sm"><div class="community-notice-bar"><span>录入后仅保存在本机浏览器，标注为「本机实测」。</span> </div>
          ${renderFormFieldHtml({ id: 'scCat', type: 'select', value: 'express', options: SCHEDULE_CAT_OPTIONS })}
          ${renderFormFieldHtml({ id: 'scSchool', value: curSchool, placeholder: '学校名称（如：华南农业大学）' })}
          ${renderFormFieldHtml({ id: 'scName', placeholder: '地点名称（如：启林南区菜鸟驿站）' })}
          ${renderFormFieldHtml({ id: 'scHours', placeholder: '开放时间（如：09:00–20:30）' })}
          ${renderFormFieldHtml({ id: 'scLoc', placeholder: '具体位置' })}
          ${renderFormFieldHtml({ id: 'scNote', placeholder: '补充说明（选填）' })}
        </div>
      `,
      footerHtml: renderDialogFooterHtml({ submitId: 'scSaveBtn', submitLabel: '保存时间' }),
      onMount(dlg) {
        dlg.querySelector('#scSaveBtn').addEventListener('click', () => {
          try {
            const safeSch = maskSensitiveInput(dlg.querySelector('#scSchool').value.trim()) || '全国通用';
            window.WCMetabolism?.addSchedule({
              category: dlg.querySelector('#scCat').value,
              school_name: safeSch,
              school_id: safeSch === '全国通用' ? null : safeSch,
              name: maskSensitiveInput(dlg.querySelector('#scName').value.trim()),
              hours: maskSensitiveInput(dlg.querySelector('#scHours').value.trim()),
              location: maskSensitiveInput(dlg.querySelector('#scLoc').value.trim()),
              note: maskSensitiveInput(dlg.querySelector('#scNote').value.trim())
            });
            showToast('已保存本校实测时间', 'success');
            dlg.close();
            renderBody();
          } catch (err) { showToast(err.message || '请填写名称与开放时间', 'error'); }
        });
      }
    });
  };
  let bodyRenderSeq = 0;
  let feedSkelTimer = 0;
  const syncHeaderControls = () => {
    host.querySelectorAll('[data-pkind]').forEach(b => {
      const on = subView === 'feed' && b.getAttribute('data-pkind') === activeKind;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    host.querySelectorAll('[data-fmode]').forEach(b => { b.setAttribute('aria-pressed', b.getAttribute('data-fmode') === subView ? 'true' : 'false'); });
    if (feedToolbar) feedToolbar.hidden = subView !== 'feed';
    syncRouteHash({ view: 'forum', tab: subView !== 'feed' ? subView : '' });
  };
  const renderFeedListOnly = () => {
    if (!forumFeedCache || subView !== 'feed') return;
    const { mode: storeMode, items: allItems } = forumFeedCache;
    const activeScope = scopeSchool === 'ALL' ? '' : (scopeSchool || appState.school || '');
    const scoped = filterCommunityFeed(allItems, { activeScope, activeKind });
    const filtered = filterAndSortCommunityPosts(scoped, { keyword: feedKeyword, sortBy: feedSortBy, unresolvedOnly });
    latestFilteredPosts = filtered;
    const copyMdBtn = host.querySelector('#forumCopyMdBtn');
    if (copyMdBtn) copyMdBtn.hidden = !filtered.length;
    const topBarHtml = `
      <div class="stack-sm mb-feed-head">
        ${renderStorageNoticeHtml(storeMode)}
        <div class="row-between"><span class="caption-4">共 ${filtered.length} 条记录${feedKeyword ? `（关键词：${esc(feedKeyword)}）` : ''}${unresolvedOnly ? ' · 仅待回复求助' : ''}</span>
          ${appState.school ? `
            <button type="button" class="wc-filter-chip" id="forumScopeToggleBtn" aria-pressed="${activeScope ? 'true' : 'false'}">
              ${activeScope ? `当前仅看 ${esc(activeScope)} · 点此看全部` : `当前看全部学校 · 点此仅看 ${esc(appState.school)}`}
            </button>
          ` : ''}
        </div></div>
    `;
    let listSlot = slot.querySelector('#forumFeedListSlot');
    if (!listSlot) {
      slot.innerHTML = `<div id="forumFeedListSlot"></div>`;
      listSlot = slot.querySelector('#forumFeedListSlot');
    }
    if (!filtered.length) {
      const otherItems = activeScope && !feedKeyword
        ? allItems.filter(p => p.school !== activeScope).slice(0, 3)
        : [];
      listSlot.innerHTML = topBarHtml + renderEmptyState({
        icon: 'chat',
        title: feedKeyword || unresolvedOnly ? '没有匹配的动态' : (activeScope ? `「${activeScope}」还没有动态` : (activeKind === 'help' ? '还没有求助帖' : '这里还是空的')),
        desc: feedKeyword || unresolvedOnly
          ? '试试放宽搜索词、关闭「只看待回复求助」，或切换分类查看。'
          : (activeKind === 'help'
            ? '在首页查不到本校规定时，可以一键发帖向同校同学打听，或者直接从这里发第一条求助。'
            : '欢迎留下第一条本校实操经验、教材流转或竞赛组队消息，发前自动隐藏隐私。'),
        actionLabel: feedKeyword || unresolvedOnly ? '重置筛选' : (activeKind === 'help' ? '发第一条求助' : '发第一条动态'),
        actionId: 'forumEmptyFirstBtn'
      }) + (otherItems.length ? `
        <section class="stack-sm mt-md" id="forumEmptyFallback"><div class="row-between"><div><h3 class="heading-5">先看看其他学校的同学在聊什么</h3><p class="caption-4 muted mt-xs">「${esc(activeScope)}」暂时还没有发帖，以下为全站近期动态，也许能给你一点灵感。</p></div><button type="button" class="btn ghost sm" id="forumEmptySeeAllBtn">看全部学校动态</button> </div><div class="handbook-grid">
            ${otherItems.map(p => renderCommunityPostCardHtml(p, { compact: true, kindLabel: KIND_LABELS[p._kind] || '动态', excerpt: smartExcerpt(p.body, 120) })).join('')}
          </div></section>
      ` : '');
      listSlot.querySelector('#forumEmptyFirstBtn')?.addEventListener('click', () => {
        if (feedKeyword || unresolvedOnly) {
          feedKeyword = '';
          unresolvedOnly = false;
          const si = host.querySelector('#forumSearchInput');
          if (si) si.value = '';
          host.querySelector('#forumUnresolvedBtn')?.setAttribute('aria-pressed', 'false');
          renderFeedListOnly();
          return;
        }
        openNewPostDialog({ draftType: activeKind === 'all' ? 'help' : activeKind, draftSchool: activeScope || '' });
      });
      listSlot.querySelector('#forumEmptySeeAllBtn')?.addEventListener('click', () => { scopeSchool = 'ALL'; renderFeedListOnly(); });
    } else {
      listSlot.innerHTML = topBarHtml + `<div class="handbook-grid" data-active-kind="${esc(activeKind)}">${filtered.map(p => renderCommunityPostCardHtml(p, {
        canDelete: !p.synced || isMyCommunityPost(p.id) || (p.ownerKey && p.ownerKey === getVoterKey()),
        kindLabel: KIND_LABELS[p._kind] || '动态',
        excerpt: smartExcerpt(p.body, 180)
      })).join('')}</div>`;
      const bindPostAction = (attr, fn) => listSlot.querySelectorAll(`[${attr}]`).forEach(btn => btn.addEventListener('click', () => {
        const post = filtered.find(x => String(x.id) === btn.getAttribute(attr));
        if (post) fn(post);
      }));
      bindPostAction('data-fp-fc', async (p) => {
        try {
          const { openFactCheckArenaDialog } = await import('../components/factcheck-arena.js');
          if (!host.isConnected) return;
          openFactCheckArenaDialog({ initialSchool: p.school && p.school !== '全国高校通用' ? p.school : (appState.school || ''), initialText: maskCampusDormAddress(maskSensitiveInput(`${p.title}。${p.body}`)) });
        } catch { showToast('谣言照妖镜模块加载失败，请检查网络后重试', 'error'); }
      });
      bindPostAction('data-fp-reply', (p) => openReplyDialog(p, () => renderBody(true)));
      bindPostAction('data-fp-report', openReportPostDialog);
      bindPostAction('data-fp-delete', openDeletePostDialog);
      listSlot.querySelectorAll('[data-fp-ack]').forEach(btn => btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        const ch = btn.getAttribute('data-fp-ch') || 'forum';
        try {
          await bumpCommunityCounter(ch, btn.getAttribute('data-fp-ack'), ch === 'plaza' ? 'likes' : 'verified');
          if (!host.isConnected) return;
          showToast('已点赞支持', 'success');
          renderBody(true);
        } catch {
          if (btn.isConnected) btn.disabled = false;
          showToast('点赞提交失败，请稍后重试', 'error');
        }
      }));
      listSlot.querySelectorAll('[data-fp-more]').forEach(btn => btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-fp-more');
        const menu = Array.from(listSlot.querySelectorAll('.feed-card-menu')).find(m => m.getAttribute('data-fp-menu') === id);
        const willOpen = Boolean(menu && menu.hidden);
        closeAllMenus();
        if (menu && willOpen) { menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
      }));
    }
    listSlot.querySelector('#forumScopeToggleBtn')?.addEventListener('click', () => { scopeSchool = activeScope ? 'ALL' : ''; renderFeedListOnly(); });
  };
  const renderBody = async (forceRefresh = false) => {
    const seq = ++bodyRenderSeq;
    syncHeaderControls();
    if (subView === 'feed') {
      if (forceRefresh || !forumFeedCache) {
        clearTimeout(feedSkelTimer);
        if (!forumFeedCache) {
          if (!slot.querySelector('.ev-card') && !slot.querySelector('.skeleton')) {
            slot.innerHTML = `<div class="caption-4 muted" role="status" aria-live="polite" style="padding:32px 0;text-align:center;">正在加载社区动态…</div>`;
          }
          feedSkelTimer = setTimeout(() => {
            if (seq === bodyRenderSeq && !slot.querySelector('.ev-card')) { slot.innerHTML = renderAnnotatedSkeleton('list', 4); }
          }, 150);
        }
        try {
          const [forumRes, plazaRes] = await Promise.all([
            listCommunityPosts('forum').catch(() => ({ mode: 'local', items: [] })),
            listCommunityPosts('plaza').catch(() => ({ mode: 'local', items: [] }))
          ]);
          if (seq !== bodyRenderSeq) return;
          const items = mergeCommunityFeeds(forumRes.items, plazaRes.items);
          const mode = (forumRes.mode === 'cloud' || plazaRes.mode === 'cloud') ? 'cloud' : 'local';
          forumFeedCache = { mode, items };
        } catch {
          if (seq !== bodyRenderSeq) return;
          forumFeedCache = { mode: 'local', items: [] };
        } finally { clearTimeout(feedSkelTimer); }
      }
      renderFeedListOnly();
      return;
    }
    if (subView === 'schedules') {
      const curSchool = appState.school || '';
      const schedHead = (sub) => `<div class="row-between"><div><h2 class="heading-4" id="scheduleRealHeading" data-anchor>${curSchool ? `${esc(curSchool)} · 校园服务规定` : '按学校查看图书馆、宿舍与办事大厅规定'}</h2><p class="caption-3 mt-xs">${sub}</p></div><div class="row-wrap"><button type="button" class="btn ghost sm" id="schedSwitchSchoolBtn">${iconSvg('map-pin', 'sm')} ${curSchool ? `切换（${esc(curSchool)}）` : '选择学校'}</button> <button type="button" class="btn primary sm" id="schedAddCustomBtn">${iconSvg('plus', 'sm')} 补充实测时间</button> </div></div>`;
      const wireSchedBtns = () => {
        slot.querySelector('#schedSwitchSchoolBtn')?.addEventListener('click', () => openSchoolSwitcherDialog(() => renderBody()));
        slot.querySelector('#schedAddCustomBtn')?.addEventListener('click', openAddScheduleDialog);
      };
      let schoolRealServices = [];
      if (curSchool) {
        slot.innerHTML = `<div class="stack-lg"><section class="stack-sm">${schedHead('正在加载本校服务时间表，马上就好…')}<div class="caption-4 text-accent" role="status" aria-live="polite">正在加载本校服务时间表…</div>${renderAnnotatedSkeleton('list', 3)}</section></div>`;
        wireSchedBtns();
        try {
          const page = await fetchHandbookPage({ school: curSchool, limit: 200, bypassCache: true });
          if (seq !== bodyRenderSeq) return;
          schoolRealServices = pickSchoolServiceRows(page.rows || []);
        } catch {}
      }
      if (seq !== bodyRenderSeq) return;
      const schedules = window.WCMetabolism?.listSchedules ? window.WCMetabolism.listSchedules(curSchool || 'all') : [];
      const customSchedules = schedules.filter(s => !s.is_demo);
      const demoSchedules = schedules.filter(s => s.is_demo !== false);
      slot.innerHTML = `<div class="stack-lg"><section class="stack-sm">${schedHead('切换学校后实时更新对应学校的公开条文。')}
            ${curSchool ? (schoolRealServices.length ? `
              <div class="handbook-grid">
                ${schoolRealServices.map(({ serviceTag, row }) => {
                  const dom = extractDomain(row.source_url);
                  const unit = describeSourceUnit(row.source_url, row.school) || dom || row.source_type || '学校官网';
                  const link = describeSourceLink(row);
                  return renderScheduleCardHtml(row, { variant: 'official', serviceTag, unit, domain: dom, link, excerpt: smartExcerpt(row.answer, 160) });
                }).join('')}
              </div>
            ` : renderEmptyState({
              icon: 'clock',
              title: `暂未收录「${curSchool}」的精细开关门时间`,
              desc: '欢迎点击上方「补充实测时间」记录本校食堂、快递与图书馆的开放时间。'
            })) : ''}
          </section>
          ${customSchedules.length ? `
            <section class="stack-sm"><h3 class="heading-5">本机补充的实测时间（${customSchedules.length} 条）</h3><div class="handbook-grid">
                ${customSchedules.map(sc => renderScheduleCardHtml(sc, { variant: 'custom' })).join('')}
              </div></section>
          ` : ''}
          <section class="stack-sm"><div class="community-notice-bar"><span><strong>通用参考模板</strong>：以下 5 张为高校常见服务时间结构，具体以本校后勤与图书馆公告为准。</span> </div><div class="handbook-grid">
              ${demoSchedules.map(sc => renderScheduleCardHtml(sc, { variant: 'demo' })).join('')}
            </div></section></div>
      `;
      wireSchedBtns();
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
        }) + `<section class="stack-sm mt-md"><div class="row-between"><div><h3 class="heading-5">三封信可以怎么写</h3><p class="caption-4 muted mt-xs">以下 2 篇为「示范样本」（非真实毕业生投稿），帮助你一眼看懂格式与内容范围。</p></div><span class="badge">示范样本</span> </div><div class="handbook-grid">${sampleLetters.map(l => renderLetterCardHtml(l, true)).join('')}</div></section>`;
        slot.querySelector('#gradEmptyBtn')?.addEventListener('click', () => openNewPostDialog({ draftTitle: '给下一届的三封信' }));
        return;
      }
      slot.innerHTML = `<div class="handbook-grid">${letters.map(l => renderLetterCardHtml(l, false)).join('')}</div>`;
      slot.querySelectorAll('[data-claim-gl]').forEach(btn => {
        btn.addEventListener('click', () => { btn.disabled = true; showToast('已认领这份毕业传承', 'success'); });
      });
      return;
    }
    if (subView === 'salvage') {
      slot.innerHTML = `
        <div class="wc-card stack-md"><div><h3 class="heading-4">群聊经验整理</h3><p class="caption-3 mt-xs">粘贴班级群或迎新群里的实用回复，自动隐藏手机号、邮箱、学号和寝室门牌，整理成可发布的经验帖。</p></div><textarea id="salvageRawInput" class="field" rows="5" placeholder="粘贴一段群聊经验，例如：学长说补考在 3 月初报名，有问题找 13800138000 或去 5 栋 402…"></textarea><div>
            <button type="button" class="btn primary sm" id="salvageRunBtn">${iconSvg('sparkles', 'sm')} 脱敏并整理</button> </div><div id="salvageOutSlot"></div></div>
      `;
      slot.querySelector('#salvageRunBtn').addEventListener('click', () => {
        const raw = slot.querySelector('#salvageRawInput').value.trim();
        if (raw.length < 8) { showToast('请粘贴至少 8 个字的群聊文本', 'error'); return; }
        const baseClean = window.WCCore?.maskPII ? window.WCCore.maskPII(raw) : maskSensitiveInput(raw);
        const cleaned = maskCampusDormAddress(baseClean);
        const maskedCount = countMaskedPrivacyHits(raw, cleaned);
        slot.querySelector('#salvageOutSlot').innerHTML = `
          <div class="surface-paper stack-sm"><div class="meta-line"><span class="badge">${maskedCount > 0 ? `已自动脱敏 ${maskedCount} 处隐私` : '已核验 · 未见明显明文隐私'}</span> <span>建议先核验真伪再发布，避免把外校传言发给同校同学</span> </div><textarea id="salvageEditArea" class="field" rows="5" aria-label="脱敏后的整理内容，可继续编辑">${esc(cleaned)}</textarea><div class="row-wrap"><button type="button" class="btn primary sm" id="salvagePublishBtn">发布到问学长</button> <button type="button" class="btn ghost sm" id="salvageFactCheckBtn">${iconSvg('shield-check', 'sm')} 照妖镜验真</button> <button type="button" class="btn ghost sm" id="salvageNoticeBtn">${iconSvg('file-text', 'sm')} 按通知核验</button></div></div>
        `;
        const getText = () => maskCampusDormAddress(maskSensitiveInput(slot.querySelector('#salvageEditArea')?.value?.trim() || cleaned));
        slot.querySelector('#salvagePublishBtn').addEventListener('click', () => {
          openNewPostDialog({ draftTitle: '群聊整理：校园实用避坑经验', draftBody: getText(), draftType: 'guide' });
        });
        slot.querySelector('#salvageFactCheckBtn')?.addEventListener('click', async () => {
          try {
            const { openFactCheckArenaDialog } = await import('../components/factcheck-arena.js');
            if (!host.isConnected) return;
            openFactCheckArenaDialog({ initialText: getText(), initialSchool: appState.school || '' });
          } catch { showToast('谣言照妖镜模块加载失败，请检查网络后重试', 'error'); }
        });
        slot.querySelector('#salvageNoticeBtn')?.addEventListener('click', async () => {
          try {
            const { openNoticeAuditorDialog } = await import('../components/notice-auditor.js');
            if (!host.isConnected) return;
            openNoticeAuditorDialog({ initialText: getText(), initialSchool: appState.school || '' });
          } catch { showToast('群通知核验模块加载失败，请检查网络后重试', 'error'); }
        });
      });
      return;
    }
    if (subView === 'ambassadors') { renderCommunityEcosystemPanel(slot); }
  };
  host.querySelectorAll('[data-pkind]').forEach(btn => btn.addEventListener('click', () => { subView = 'feed'; activeKind = btn.getAttribute('data-pkind'); scrollToTopInstant(); renderBody(false); }));
  host.querySelectorAll('[data-fmode]').forEach(btn => btn.addEventListener('click', () => { const t = btn.getAttribute('data-fmode'); subView = subView === t ? 'feed' : t; scrollToTopInstant(); renderBody(false); }));
  host.querySelector('#forumSearchInput')?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const val = e.target.value;
    searchTimer = setTimeout(() => { feedKeyword = val; renderFeedListOnly(); }, 140);
  });
  host.querySelector('#forumSortSel')?.addEventListener('change', (e) => { feedSortBy = e.target.value || 'latest'; renderFeedListOnly(); });
  host.querySelector('#forumUnresolvedBtn')?.addEventListener('click', (e) => {
    unresolvedOnly = !unresolvedOnly;
    e.currentTarget.setAttribute('aria-pressed', unresolvedOnly ? 'true' : 'false');
    renderFeedListOnly();
  });
  host.querySelector('#forumCopyMdBtn')?.addEventListener('click', () => {
    if (!latestFilteredPosts.length) { showToast('当前列表暂无可复制动态', 'info'); return; }
    const activeScope = scopeSchool === 'ALL' ? '' : (scopeSchool || appState.school || '');
    const md = formatCommunityFeedMarkdown(latestFilteredPosts, { scopeSchool: activeScope, activeKind, keyword: feedKeyword, unresolvedOnly });
    copyTextWithToast(md, `已复制 ${latestFilteredPosts.length} 条脱敏社区动态 Markdown 摘要`, '复制失败，请手动选中复制', 'info');
  });
  host.querySelector('#forumNewPostBtn').addEventListener('click', () => openNewPostDialog({ draftType: 'guide' }));
  host.querySelector('#forumHelpPostBtn').addEventListener('click', () => openNewPostDialog({ draftType: 'help' }));
  const offSchool = bus.on('school:change', () => renderBody(false));
  let cacheRefreshTimer = 0;
  if (forumFeedCache) {
    renderBody(false);
    cacheRefreshTimer = setTimeout(() => { if (host.isConnected) renderBody(true); }, 60);
  } else { renderBody(true); }
  if (routeParams.draftTitle || routeParams.draftBody) {
    openNewPostDialog({
      draftTitle: routeParams.draftTitle || '',
      draftBody: routeParams.draftBody || '',
      draftSchool: routeParams.draftSchool || '',
      draftSchoolFromQuery: Boolean(routeParams.draftSchoolFromQuery),
      draftType: routeParams.draftType || 'guide'
    });
  }
  return () => { bodyRenderSeq += 1; clearTimeout(searchTimer); clearTimeout(feedSkelTimer); clearTimeout(cacheRefreshTimer); offSchool(); };
}
export function renderPlazaPage(host, routeParams = {}) {
  return renderForumPage(host, { ...routeParams, tab: 'feed', kind: routeParams.kind || 'all' });
}
