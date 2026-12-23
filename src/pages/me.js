import { smartExcerpt } from '../components/annotation-ui.js';
import { copyTextWithToast, openConfirmDialog, openSheetDialog, showToast, withBusyButton } from '../components/feedback.js';
import { openEvidenceInspector } from '../components/inspector-opener.js';
import { renderArchiveRowHtml, renderDialogFooterHtml, renderFormFieldHtml, renderPageHeaderHtml, renderShortcutTileHtml, renderStatStripHtml } from '../components/page-ui.js';
import { openSchoolSwitcherDialog } from '../components/school-switcher-opener.js';
import { filterBookmarks, formatBookmarksMarkdown, listBookmarks, removeBookmark, updateBookmarkNote } from '../lib/bookmarks.js';
import { appState, bus, esc } from '../lib/bus.js';
import { downloadBlobFile, extractDomain, formatDateTime, readLS, sanitizeFilename, writeLS, writeLSString } from '../lib/format-utils.js';
import { iconSvg } from '../lib/icons.js';
import { applyThemePreference, getThemePreference } from '../lib/master-ux.js';
import { getNativeInfo, tryNativePrintHtml } from '../lib/native-bridge.js';
import { buildWorkspaceBackupBundle, formatWorkspaceBackupPrintHtml, formatWorkspaceBackupSummaryMarkdown, parseWorkspaceBackupBundle, restoreWorkspaceBackupBundle, summarizeWorkspaceBackupDiff } from '../lib/workspace-backup.js';
import { clearAuthSession, fetchMyRoles, isSuperAdminEmail, listPendingClaims, reviewSchoolClaim, roleLabel, submitSchoolClaim } from '../lib/roles.js';
import { getSupabaseAnonKey, getSupabaseUrl } from '../lib/supabase-config.js';
import { getCurrentActor, getMyVerificationCount, listAmbassadors, listCorrections } from '../lib/supabase-extra.js';
import { maskSensitiveInput } from '../lib/text-signals.js';
export function filterArchiveItems(archive = [], keyword = '') {
  const list = Array.isArray(archive) ? archive : [];
  const kw = String(keyword || '').trim().toLowerCase();
  if (!kw) return list;
  return list.filter(item => `${item?.q || ''} ${item?.school || ''}`.toLowerCase().includes(kw));
}
const ME_SHORTCUTS = [
  { id: 'meGoGradAudit', title: '毕业与保研资格全景预警中心', desc: '输入成绩档案 0ms 扫描学位/挂科/四六级/体测/保研/论文 6 维官网红线，支持三校同步压测与打印 PDF', icon: 'graduation-cap' },
  { id: 'meGoScholarship', title: '奖助学金与勤工助学全额测算器', desc: '自动识别国奖/国励志互斥并取优，算出最高合规可叠加年度资助额并导出 .ics 与 A4 方案', icon: 'trophy' },
  { id: 'meGoAppeal', title: '校园权益申诉与维权证据链工作台', desc: '覆盖挂科复核、违纪听证、评奖异议与宿舍退费，自动算教育部令第 41 号倒计时并出脱敏申诉卷宗', icon: 'shield-check' },
  { id: 'meGoPassport', title: '我的本科生校规护照', desc: '8 维并发体检本校红线、官网直达率，并支持双校 8 维 PK 导出海报', icon: 'sparkles' },
  { id: 'meGoTheater', title: '60 秒沉浸式实测剧场', desc: '一键连播 4 幕真库实测：诚实拒答、照妖镜打假、双校 PK 与决策沙盘', icon: 'sparkles' },
  { id: 'meGoTimetable', title: '智能课表（含截图导入）', desc: '支持任意周次组合、今日高亮与 AI 课表截图识别，默认仅存内存', icon: 'calendar' },
  { id: 'meGoCalendar', title: '本校学年政策日历 (.ics)', desc: '覆盖 12 个月的关键政策死线自动抽日期，一键导出手机日历提前 3 天提醒', icon: 'bell' },
  { id: 'meGoHandbook', title: '全部政策手册与 AI 工具', desc: '按分类查阅公开规定、247 条通用目录，或导出新生入学包 PDF', icon: 'book' }
];
export function formatArchiveMarkdown(archive = [], defaultSchool = '') {
  const list = Array.isArray(archive) ? archive : [];
  if (!list.length) return '# WisdomCampus 个人校规批注合集\n\n暂无本机保存的历史回答。';
  const safeDefaultSchool = maskSensitiveInput(String(defaultSchool || '').trim());
  const lines = [`# WisdomCampus 个人校规批注合集${safeDefaultSchool ? ` · ${safeDefaultSchool}` : ''}`, `> 共 ${list.length} 条记录 · 导出日期 ${new Date().toISOString().slice(0, 10)}（所有出处均附原始官网链接，隐私信息已自动脱敏）`, ''];
  list.forEach((item, idx) => {
    const ans = item?.answer && typeof item.answer === 'object' ? item.answer : { lead: String(item?.answer || item?.summary || '') };
    const when = formatDateTime(item?.updatedAt || item?.createdAt);
    const safeQ = maskSensitiveInput(String(item?.q || '未命名问题'));
    const safeSchool = maskSensitiveInput(String(item?.school || '').trim()) || '未指定';
    const safeLead = ans.lead ? maskSensitiveInput(String(ans.lead)) : '';
    lines.push(`## ${idx + 1}. ${safeQ}`);
    lines.push(`- 学校：${safeSchool} ｜ 时间：${when || '未知'}${item?.refused ? ' ｜ 状态：诚实拒答（未查到公开出处）' : ''}`);
    if (safeLead) lines.push('', safeLead);
    (Array.isArray(item?.evidence) ? item.evidence : []).filter(ev => ev && !ev.superseded_by && String(ev.effectiveGrade || ev.grade || '').toUpperCase() !== 'D').slice(0, 3).forEach(ev => {
      const safeUrl = (ev?.source_url && /^https?:\/\//i.test(String(ev.source_url).trim())) ? String(ev.source_url).trim() : '';
      const safeEvSchool = maskSensitiveInput(String(ev.school || ''));
      const safeEvTitle = maskSensitiveInput(String(ev.title || '公开条文'));
      lines.push(`- 依据：${safeEvSchool}《${safeEvTitle}》${safeUrl ? ` (${safeUrl})` : ''}`);
    });
    lines.push('');
  });
  return lines.join('\n').trim();
}
function persistAuthSession(data, { email, nickname, mode }) {
  writeLS('wc-auth-session-v1', {
    access_token: data?.access_token || '',
    refresh_token: data?.refresh_token || '',
    expires_at: data?.expires_at || Math.floor(Date.now() / 1000) + 3600,
    user: data?.user || null
  });
  writeLS('wc-email-account-v7', {
    email,
    nickname: nickname || email.split('@')[0],
    userId: data?.user?.id || '',
    mode,
    verified: true,
    boundAt: Date.now()
  });
  if (nickname) writeLSString('wc-v8-guest-nick', nickname);
}
export function renderMePage(host) {
  const openArchiveSnapshotDialog = (item) => {
    const ans = item.answer && typeof item.answer === 'object' ? item.answer : { lead: String(item.answer || ''), steps: [] };
    const evList = (Array.isArray(item.evidence) ? item.evidence : []).filter(ev => ev && !ev.superseded_by && String(ev.effectiveGrade || ev.grade || '').toUpperCase() !== 'D');
    const when = formatDateTime(item.updatedAt || item.createdAt);
    openSheetDialog({
      id: 'wcArchiveSnapDlg',
      title: `历史回答 · ${item.q}`,
      bodyHtml: `
        <div class="stack-sm"><div class="community-notice-bar"><span>保存于 <strong class="mono">${esc(when)}</strong>，学校规定可能已有更新（离线可直接查看）。</span> </div><div class="meta-line">
            ${item.school ? `<span class="badge">${esc(item.school)}</span>` : ''}
            ${item.refused ? `<span>未查到公开出处</span>` : ''}
          </div><p class="body-2">${esc(ans.lead || item.summary || '（旧记录未保存正文，点击下方重新查询）')}</p>
          ${Array.isArray(ans.steps) && ans.steps.length ? `
            <ol class="article-step-list">
              ${ans.steps.map((st, idx) => `
                <li class="article-step-row"><span class="article-step-num">0${idx + 1}</span> <div class="stack-xs"><strong class="title-4">${esc(st.title)}</strong> <p class="body-6 muted">${esc(st.detail)}</p></div></li>
              `).join('')}
            </ol>
          ` : ''}
          ${evList.length ? `
            <div class="stack-xs pt-sm border-t"><strong class="title-4">当时命中的出处（${evList.length} 条）</strong>
              ${evList.map(ev => `
                <div class="surface-paper stack-xs"><div class="row-between"><strong class="caption-3 text-primary">${esc(ev.school)} · ${esc(ev.title)}</strong> <span class="caption-5 mono">${esc(ev.source_date || '')}</span> </div><p class="caption-3">${esc(smartExcerpt(ev.answer, 150))}</p>
                  ${(ev.source_url && /^https?:\/\//i.test(String(ev.source_url).trim())) ? `<a class="btn link caption-4" href="${esc(String(ev.source_url).trim())}" target="_blank" rel="noopener noreferrer">${esc(String(ev.source_url).trim())}</a>` : ''}
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form>
        ${evList[0] ? `<button type="button" class="btn ghost sm" id="snapActionKitBtn">生成办事包</button>` : ''}
        <button type="button" class="btn ghost sm" id="snapOpenRouteBtn">在主页打开</button> <button type="button" class="btn primary sm" id="snapReaskBtn">重新联网核对</button>
      `,
      onMount(dlg) {
        dlg.querySelector('#snapActionKitBtn')?.addEventListener('click', async () => {
          dlg.close();
          try {
            const { openActionKitDialog } = await import('../components/action-kit.js');
            if (!host.isConnected) return;
            openActionKitDialog({ school: item.school || evList[0].school || '', topicLabel: evList[0].title || item.q, query: item.q, leadText: ans.lead || evList[0].answer || '', steps: ans.steps || [], row: evList[0] });
          } catch { showToast('办事包模块加载失败，请检查网络后重试', 'error'); }
        });
        dlg.querySelector('#snapOpenRouteBtn')?.addEventListener('click', () => { dlg.close(); bus.emit('navigate', { view: 'ask', archiveId: item.id }); });
        dlg.querySelector('#snapReaskBtn')?.addEventListener('click', () => { dlg.close(); bus.emit('navigate', { view: 'ask', q: item.q }); });
      }
    });
  };
  const openBookmarkNoteDialog = (bm) => {
    openSheetDialog({
      id: 'wcEditBookmarkNoteDlg',
      title: `编辑批注 · ${bm.school || '校规'}`,
      bodyHtml: `<div class="stack-sm"><div class="surface-paper stack-xs"><strong class="title-4">${esc(bm.title)}</strong><p class="caption-4 muted">${esc(smartExcerpt(bm.answer, 140))}</p></div>${renderFormFieldHtml({ id: 'bmNoteTextarea', label: '我的私人批注（保存前自动本地脱敏）', type: 'textarea', rows: 4, value: bm.note || '', placeholder: '记录办理步骤、联系窗口或注意事项…' })}</div>`,
      footerHtml: renderDialogFooterHtml({ cancelLabel: '取消', submitLabel: '保存批注', submitId: 'bmNoteSaveConfirm' }),
      onMount(dlg) {
        dlg.querySelector('#bmNoteSaveConfirm')?.addEventListener('click', () => {
          const val = dlg.querySelector('#bmNoteTextarea')?.value || '';
          updateBookmarkNote(bm.id, val, bm);
          showToast('批注已更新', 'success', 2000);
          dlg.close();
          render();
        });
      }
    });
  };
  let bookmarkKw = '';
  const render = () => {
    const actor = getCurrentActor();
    const archive = window.WCLiving?.loadProblemArchive ? window.WCLiving.loadProblemArchive() : [];
    const bookmarks = listBookmarks();
    const filteredBookmarks = filterBookmarks(bookmarks, bookmarkKw);
    const myVoteCount = getMyVerificationCount();
    const corrCount = listCorrections().length;
    const ambCount = listAmbassadors().length;
    const themePref = getThemePreference();
    const headerHtml = renderPageHeaderHtml({
      kicker: '个人档案与设置 · 绝不收集手机号',
      title: '我的',
      headingId: 'meHeading',
      subtitleHtml: `<div class="row-wrap mt-xs"><span class="badge ${actor.isEdu ? 'accent' : ''}" title="${esc(actor.badgeHint || '')}">${esc(actor.badge)}</span> <span id="meRoleBadge"></span> <span class="body-6 muted">${esc(actor.name)}${actor.email ? ` · ${esc(actor.email)}` : ' · 游客身份：提问与核对记录仅保存在本机，社区发帖会同步云端'}</span> </div>`,
      actionsHtml: `<button type="button" class="btn ghost sm" id="meSwitchSchool">${iconSvg('map-pin', 'sm')} ${esc(appState.school || '设置我的学校')}</button> <button type="button" class="btn primary sm" id="meBindEmailBtn">${iconSvg('shield-check', 'sm')} ${actor.verified ? '管理已验证邮箱' : (actor.email ? '去验证邮箱' : '邮箱验证')}</button>`
    });
    const statsHtml = renderStatStripHtml([
      { label: '本机保存回答', value: archive.length },
      { label: '收藏校规笔记', value: bookmarks.length },
      { label: '核对准确次数', value: myVoteCount },
      { label: '提交纠错', value: corrCount }
    ], '我的数据概览');
    const shortcutsHtml = `<section class="two-col-split" aria-label="个人工具快捷入口">${ME_SHORTCUTS.map(renderShortcutTileHtml).join('')}</section>`;
    const bookmarksHtml = `
      <section class="wc-card stack-sm" aria-label="我的校规批注笔记本">
        <div class="row-between">
          <div>
            <h2 class="heading-5">${iconSvg('bookmark', 'sm')} 我的校规批注笔记本（${bookmarks.length} 条）</h2>
            <p class="caption-4 mt-xs">收藏全站任意校规卡片或写下私人备忘，均仅存于本机浏览器，支持一键导出带官网链接的 Markdown 笔记。</p>
          </div>
          ${bookmarks.length ? `<button type="button" class="btn ghost sm shrink-0" id="meExportBookmarksBtn">${iconSvg('download', 'xs')} 导出笔记本 .md</button>` : ''}
        </div>
        ${bookmarks.length >= 2 ? renderFormFieldHtml({ id: 'meBookmarkFilter', type: 'search', value: bookmarkKw, placeholder: '按学校、标题或批注内容筛选…', attrs: 'aria-label="筛选收藏的校规笔记"' }) : ''}
        <div class="stack-xs" id="meBookmarksList" style="max-height:360px;overflow-y:auto;">
          ${filteredBookmarks.length ? filteredBookmarks.map(bm => `
            <article class="surface-paper stack-xs" data-bm-card="${esc(bm.id)}">
              <div class="row-between">
                <div class="meta-line min-w-0">
                  <span class="badge accent">${esc(bm.school || '通用')}</span>
                  <strong class="title-4 truncate">${esc(bm.title)}</strong>
                </div>
                <span class="caption-5 mono shrink-0">${esc(extractDomain(bm.source_url) || bm.source_type || '')}${bm.source_date ? ` · ${esc(bm.source_date)}` : ''}</span>
              </div>
              ${bm.note ? `<p class="caption-3 text-primary bookmark-saved-note">批注：${esc(bm.note)}</p>` : `<p class="caption-4 muted">${esc(smartExcerpt(bm.answer, 110))}</p>`}
              <div class="row-between pt-sm border-t">
                <span class="caption-5">${bm.updatedAt ? `更新于 ${esc(formatDateTime(bm.updatedAt))}` : ''}</span>
                <div class="row-sm">
                  <button type="button" class="btn link caption-5" data-bm-inspect="${esc(bm.id)}">查看原文</button>
                  <button type="button" class="btn link caption-5" data-bm-edit="${esc(bm.id)}">${bm.note ? '编辑批注' : '加批注'}</button>
                  <button type="button" class="btn link caption-5" data-bm-kit="${esc(bm.id)}">办事包</button>
                  <button type="button" class="btn link caption-5 text-danger" data-bm-del="${esc(bm.id)}">移除</button>
                </div>
              </div>
            </article>
          `).join('') : `<p class="body-6 muted">${bookmarks.length ? '没有匹配的收藏校规。' : '还没有收藏任何校规。在首页查询结果或政策手册点击「收藏」即可沉淀到这里。'}</p>`}
        </div>
      </section>
    `;
    host.innerHTML = `
      <div class="wc-page page-enter page-shell-pad"><div class="wc-container stack-lg">${headerHtml}${statsHtml}${shortcutsHtml}${bookmarksHtml}<div class="two-col-split"><section class="wc-card stack-sm"><div><h2 class="heading-5">本机历史回答（${archive.length} 条）</h2><p class="caption-4 mt-xs">你在首页查过的规定会自动保存在此浏览器，断网也能回看；换设备可导出备份或 Markdown 批注合集。</p></div>
              ${archive.length >= 4 ? renderFormFieldHtml({ id: 'meArchiveFilter', type: 'search', placeholder: '按学校或关键词筛选历史回答…', attrs: 'aria-label="筛选历史回答"' }) : ''}
              ${archive.length ? `
                <div class="stack-xs" id="meArchiveList" style="max-height:340px;overflow-y:auto;">
                  ${archive.slice(0, 30).map(item => renderArchiveRowHtml(item, { timeText: formatDateTime(item.updatedAt || item.createdAt) })).join('')}
                </div>
              ` : `<p class="body-6 muted">还没有历史记录。去首页查一条校规，回答会自动保存在这里。</p>`}
              <div class="row-wrap pt-sm border-t">${archive.length ? `<button type="button" class="btn ghost sm" id="meExportMdBtn">${iconSvg('download', 'xs')} 导出批注 .md</button>` : ''}<button type="button" class="btn ghost sm" id="meExportArchiveBtn">导出 JSON 备份</button> <button type="button" class="btn ghost sm" id="meImportArchiveBtn">导入备份</button>
                ${archive.length ? `<button type="button" class="btn quiet sm text-danger" id="meClearArchive">清空全部</button>` : ''}
              </div></section><section class="wc-card stack-md"><div class="stack-xs"><h2 class="heading-5">外观与偏好设置</h2><p class="caption-4">默认跟随你的系统深浅色设置，也可以手动固定暖纸亮色或暗色。</p></div><div class="seg" role="radiogroup" aria-label="界面外观" id="meThemeSeg"><button type="button" role="radio" aria-checked="${themePref === 'system' ? 'true' : 'false'}" class="${themePref === 'system' ? 'on' : ''}" data-theme-pref="system">跟随系统</button>
                <button type="button" role="radio" aria-checked="${themePref === 'light' ? 'true' : 'false'}" class="${themePref === 'light' ? 'on' : ''}" data-theme-pref="light">暖纸亮色</button> <button type="button" role="radio" aria-checked="${themePref === 'dark' ? 'true' : 'false'}" class="${themePref === 'dark' ? 'on' : ''}" data-theme-pref="dark">暖墨暗色</button> </div><div class="stack-xs pt-sm border-t"><strong class="title-4">公开账本与评测</strong>
                <p class="caption-4">随时核对我们存了哪些数据、绝不存哪些数据，以及回答准确率的原始测试集。</p><div class="row-wrap mt-xs"><a class="btn ghost sm" href="./transparency/" target="_blank" rel="noopener">公开透明账本 ${iconSvg('arrow-up-right', 'sm')}</a> <a class="btn ghost sm" href="./eval/" target="_blank" rel="noopener">回答评测报告 ${iconSvg('arrow-up-right', 'sm')}</a> </div></div>
            </section></div>${(() => {
              const bPreview = buildWorkspaceBackupBundle();
              return `<section class="wc-card stack-sm" id="meWorkspaceBackupCard" aria-label="全站本机数据一键打包与跨设备恢复">
                <div class="row-between">
                  <div>
                    <h2 class="heading-5">${iconSvg('layers', 'sm')} 全站本机数据一键打包与跨设备恢复</h2>
                    <p class="caption-4 mt-xs">聚合本机收藏批注（<strong>${bPreview.counts.bookmarks}</strong>）、引擎档案（<strong>${bPreview.counts.profiles || 0}</strong>）、AI 工具历史（<strong>${bPreview.counts.toolHistory}</strong>）、课表（<strong>${bPreview.counts.timetable}</strong>）与历史回答（<strong>${bPreview.counts.archive}</strong>），全程仅在本地读写且自动脱敏，换设备或换浏览器可一键无缝恢复。</p>
                  </div>
                  <div class="row-wrap me-backup-actions">
                    <button type="button" class="btn primary sm" id="meExportWorkspaceBtn">${iconSvg('download', 'xs')} 一键打包全部本机数据 .json</button>
                    <button type="button" class="btn ghost sm" id="meCopyWorkspaceSummaryBtn">${iconSvg('file-text', 'xs')} 复制工作台概览 .md</button>
                    <button type="button" class="btn ghost sm" id="mePrintWorkspaceBtn">${iconSvg('file-text', 'xs')} 打印工作台档案</button>
                    <button type="button" class="btn ghost sm" id="meImportWorkspaceBtn">从打包文件恢复</button>
                  </div>
                </div>
              </section>`;
            })()}${(() => {
              const nativeInfo = getNativeInfo();
              if (nativeInfo.isNative) {
                const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
                return `<section class="wc-card me-pwa-card stack-sm" id="meOfflinePwaCard" aria-label="原生客户端离线与系统能力">
                  <div class="row-between">
                    <div class="stack-xs">
                      <h2 class="heading-5">${iconSvg('shield-check', 'sm')} ${esc(nativeInfo.label)} v${esc(nativeInfo.version || '16.0.0')}</h2>
                      <div class="row-wrap">
                        <span class="badge grade-a">内置全量离线包已就绪</span>
                        <span class="badge ${isOnline ? 'grade-a' : 'grade-d'}">${isOnline ? '当前在线' : '当前离线'}</span>
                        <span class="caption-5">已启用系统原生分享、日历导入、PDF 打印与返回键拦截</span>
                      </div>
                    </div>
                  </div>
                </section>`;
              }
              const hasSw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
              const swActive = Boolean(hasSw && navigator.serviceWorker?.controller);
              const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
              const canInstall = Boolean(appState.deferredInstallPrompt);
              return `<section class="wc-card me-pwa-card stack-sm" id="meOfflinePwaCard" aria-label="离线引擎与桌面应用安装">
                <div class="row-between">
                  <div class="stack-xs">
                    <h2 class="heading-5">${iconSvg('shield-check', 'sm')} 离线引擎与桌面应用安装</h2>
                    <div class="row-wrap">
                      <span class="badge ${swActive ? 'grade-a' : 'grade-c'}">${swActive ? '离线壳已就绪' : (hasSw ? '首次访问注册中' : '当前浏览器不支持 SW')}</span>
                      <span class="badge ${isOnline ? 'grade-a' : 'grade-d'}">${isOnline ? '当前在线' : '当前离线'}</span>
                      <span class="caption-5">仅缓存同源应用壳资源，绝不拦截跨站核验与 AI 请求</span>
                    </div>
                  </div>
                  <div class="row-wrap">
                    ${canInstall ? `<button type="button" class="btn primary sm" id="mePwaInstallBtn">${iconSvg('download', 'xs')} 安装为桌面应用</button>` : `<span class="caption-5">在 Edge 地址栏可点击「应用」图标固定到桌面</span>`}
                  </div>
                </div>
              </section>`;
            })()}<div id="meIdentitySlot"></div></div></div>
    `;
    const onClick = (id, fn) => host.querySelector(`#${id}`)?.addEventListener('click', fn);
    const loadModalSafe = async (loader, label) => {
      try { await loader(); } catch { showToast(`${label}加载失败，请检查网络后重试`, 'error'); }
    };
    onClick('meGoGradAudit', () => loadModalSafe(async () => {
      const { openGraduationAuditDialog } = await import('../components/graduation-audit-modal.js');
      if (!host.isConnected) return;
      openGraduationAuditDialog();
    }, '毕业与保研预警中心'));
    onClick('meGoScholarship', () => loadModalSafe(async () => {
      const { openScholarshipAidDialog } = await import('../components/scholarship-aid-modal.js');
      if (!host.isConnected) return;
      openScholarshipAidDialog();
    }, '奖助学金测算器'));
    onClick('meGoAppeal', () => loadModalSafe(async () => {
      const { openCampusAppealDialog } = await import('../components/campus-appeal-modal.js');
      if (!host.isConnected) return;
      openCampusAppealDialog();
    }, '权益申诉工作台'));
    onClick('meGoPassport', () => { bus.emit('navigate', { view: 'ask' }); setTimeout(() => document.getElementById('campusPassportHost')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); });
    onClick('meGoTheater', () => bus.emit('showcase:start', { step: 0 }));
    onClick('meGoTimetable', () => bus.emit('navigate', { view: 'timetable' }));
    onClick('meGoCalendar', () => loadModalSafe(async () => {
      const { openPolicyCalendarDialog } = await import('../components/policy-calendar-modal.js');
      if (!host.isConnected) return;
      openPolicyCalendarDialog();
    }, '学年政策日历'));
    onClick('mePwaInstallBtn', () => loadModalSafe(async () => {
      const { promptPwaInstall } = await import('../lib/pwa-register.js');
      const res = await promptPwaInstall();
      if (!host.isConnected) return;
      if (res.outcome === 'accepted') showToast('正在安装 WisdomCampus 到桌面…', 'success', 2500);
      render();
    }, '桌面应用安装'));
    onClick('meGoHandbook', () => bus.emit('navigate', { view: 'handbook' }));
    onClick('meSwitchSchool', () => openSchoolSwitcherDialog(() => render()));
    onClick('meBindEmailBtn', () => openEmailAuthDialog(render));
    onClick('meExportBookmarksBtn', () => {
      const md = formatBookmarksMarkdown(bookmarks);
      const fname = `${sanitizeFilename(`WisdomCampus-校规批注笔记本-${new Date().toISOString().slice(0, 10)}`)}.md`;
      if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) showToast(`已导出 ${bookmarks.length} 条校规笔记`, 'success');
    });
    host.querySelector('#meBookmarkFilter')?.addEventListener('input', (e) => {
      bookmarkKw = e.target.value;
      const matched = filterBookmarks(bookmarks, bookmarkKw);
      const shownIds = new Set(matched.map(x => String(x.id)));
      host.querySelectorAll('[data-bm-card]').forEach(el => { el.style.display = shownIds.has(el.getAttribute('data-bm-card')) ? '' : 'none'; });
      const listEl = host.querySelector('#meBookmarksList');
      let emptyEl = host.querySelector('#meBmFilterEmpty');
      if (!matched.length && listEl) {
        if (!emptyEl) {
          emptyEl = Object.assign(document.createElement('p'), { id: 'meBmFilterEmpty', className: 'body-6 muted', textContent: '没有匹配的收藏校规，换个关键词试试。' });
          listEl.appendChild(emptyEl);
        }
        emptyEl.hidden = false;
      } else if (emptyEl) {
        emptyEl.hidden = true;
      }
    });
    host.querySelectorAll('[data-bm-inspect]').forEach(btn => btn.addEventListener('click', () => {
      const bm = bookmarks.find(x => String(x.id) === btn.getAttribute('data-bm-inspect'));
      if (bm) openEvidenceInspector(bm);
    }));
    host.querySelectorAll('[data-bm-edit]').forEach(btn => btn.addEventListener('click', () => {
      const bm = bookmarks.find(x => String(x.id) === btn.getAttribute('data-bm-edit'));
      if (bm) openBookmarkNoteDialog(bm);
    }));
    host.querySelectorAll('[data-bm-kit]').forEach(btn => btn.addEventListener('click', () => loadModalSafe(async () => {
      const bm = bookmarks.find(x => String(x.id) === btn.getAttribute('data-bm-kit'));
      if (!bm) return;
      const { openActionKitDialog } = await import('../components/action-kit.js');
      if (!host.isConnected) return;
      openActionKitDialog({ school: bm.school || '', topicLabel: bm.title || '', query: `${bm.school || ''} ${bm.title || ''}`.trim(), leadText: bm.answer || '', row: bm });
    }, '办事包模块')));
    host.querySelectorAll('[data-bm-del]').forEach(btn => btn.addEventListener('click', () => {
      removeBookmark(btn.getAttribute('data-bm-del'));
      showToast('已从批注笔记本移除', 'info', 2000);
      render();
    }));
    const bindArchiveRowActions = (rootEl) => {
      rootEl?.querySelectorAll('[data-view-snap]').forEach(btn => btn.addEventListener('click', () => {
        const hit = archive.find(x => String(x.id) === btn.getAttribute('data-view-snap'));
        if (hit) openArchiveSnapshotDialog(hit);
      }));
      rootEl?.querySelectorAll('[data-reask]').forEach(btn => btn.addEventListener('click', () => bus.emit('navigate', { view: 'ask', q: btn.getAttribute('data-reask') })));
    };
    host.querySelector('#meArchiveFilter')?.addEventListener('input', (e) => {
      const listEl = host.querySelector('#meArchiveList');
      if (!listEl) return;
      const matched = filterArchiveItems(archive, e.target.value).slice(0, 30);
      listEl.innerHTML = matched.length
        ? matched.map(item => renderArchiveRowHtml(item, { timeText: formatDateTime(item.updatedAt || item.createdAt) })).join('')
        : '<p class="body-6 muted" id="meArchiveFilterEmpty">没有匹配的历史回答，换个学校或关键词试试。</p>';
      bindArchiveRowActions(listEl);
    });
    host.querySelectorAll('[data-theme-pref]').forEach(btn => btn.addEventListener('click', () => {
      const pref = btn.getAttribute('data-theme-pref');
      applyThemePreference(pref, { persist: true });
      host.querySelectorAll('[data-theme-pref]').forEach(b => {
        const on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      showToast(pref === 'system' ? '已恢复跟随系统外观' : (pref === 'dark' ? '已切换为暖墨暗色' : '已切换为暖纸亮色'), 'info', 2000);
    }));
    onClick('meClearArchive', () => openConfirmDialog({
      id: 'wcClearArchiveDlg',
      title: '确认清空全部本机历史回答？',
      messageHtml: `将清空本机保存的 <strong>${archive.length}</strong> 条历史回答与离线快照，<strong>清空后无法恢复</strong>。`,
      caveatHtml: '建议先关闭本弹窗并点击「导出 JSON 备份」保存一份副本，再执行清空。',
      confirmLabel: '确认清空',
      busyLabel: '清空中…',
      onConfirm() {
        if (window.WCLiving?.clearProblemArchive) window.WCLiving.clearProblemArchive();
        else if (window.WCLiving?.saveProblemArchive) window.WCLiving.saveProblemArchive([]);
        showToast('已清空本机历史回答', 'info');
        render();
      }
    }));
    onClick('meExportMdBtn', () => {
      const md = formatArchiveMarkdown(archive, appState.school || '');
      const fname = `${sanitizeFilename(`WisdomCampus-校规批注合集-${new Date().toISOString().slice(0, 10)}`)}.md`;
      if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) showToast(`已导出 ${archive.length} 条批注合集`, 'success');
    });
    onClick('meExportArchiveBtn', () => {
      const safeFallback = archive.map(a => ({
        ...a,
        school: maskSensitiveInput(String(a?.school || '')),
        q: maskSensitiveInput(String(a?.q || '')),
        summary: maskSensitiveInput(String(a?.summary || '')),
        answer: typeof a?.answer === 'string'
          ? maskSensitiveInput(a.answer)
          : (a?.answer && typeof a.answer === 'object' ? { ...a.answer, lead: maskSensitiveInput(String(a.answer.lead || '')) } : a?.answer)
      }));
      const jsonStr = window.WCLiving?.exportProblemArchiveJson ? window.WCLiving.exportProblemArchiveJson() : JSON.stringify(safeFallback, null, 2);
      if (downloadBlobFile(`WisdomCampus-历史回答备份-${new Date().toISOString().slice(0, 10)}.json`, jsonStr, 'application/json;charset=utf-8')) showToast(`已导出 ${archive.length} 条记录`, 'success');
    });
    onClick('meExportWorkspaceBtn', () => {
      const bundle = buildWorkspaceBackupBundle();
      const fname = `${sanitizeFilename(`WisdomCampus-全站工作台备份-${new Date().toISOString().slice(0, 10)}`)}.json`;
      if (downloadBlobFile(fname, JSON.stringify(bundle, null, 2), 'application/json;charset=utf-8')) {
        showToast(`已打包导出 ${fname}（书签 ${bundle.counts.bookmarks} / 档案 ${bundle.counts.profiles || 0} / AI 历史 ${bundle.counts.toolHistory} / 课表 ${bundle.counts.timetable} / 回答 ${bundle.counts.archive}）`, 'success', 4500);
      }
    });
    onClick('meCopyWorkspaceSummaryBtn', () => {
      const md = formatWorkspaceBackupSummaryMarkdown(buildWorkspaceBackupBundle());
      copyTextWithToast(md, '已复制脱敏后的全站工作台 Markdown 概览', '复制失败，请手动选中复制', 'info');
    });
    onClick('mePrintWorkspaceBtn', async () => {
      const bundle = buildWorkspaceBackupBundle();
      const html = formatWorkspaceBackupPrintHtml(bundle);
      const printTitle = maskSensitiveInput(`WisdomCampus-个人工作台档案-${bundle.data?.prefs?.school || '通用'}-${new Date().toISOString().slice(0, 10)}`);
      if (await tryNativePrintHtml(html, printTitle)) {
        showToast('已调用系统打印工作台档案', 'success', 2500);
        return;
      }
      if (!host.isConnected) return;
      try {
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const win = window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 60000);
        if (win) {
          showToast('已在新窗口打开 A4 工作台档案，按 Ctrl+P / Cmd+P 即可打印或存为 PDF', 'success', 3800);
          return;
        }
      } catch {}
      if (downloadBlobFile(`${sanitizeFilename(printTitle)}.html`, html, 'text/html;charset=utf-8')) {
        showToast('浏览器拦截了弹窗，已改为下载可打印的 A4 档案 HTML 文件', 'info', 3800);
      }
    });
    onClick('meImportWorkspaceBtn', () => {
      const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
      picker.onchange = async () => {
        const f = picker.files?.[0];
        if (!f) return;
        try {
          const rawText = await f.text();
          if (!host.isConnected) return;
          const parsed = parseWorkspaceBackupBundle(rawText);
          if (!parsed.ok) { showToast(parsed.error || '备份文件校验失败', 'error', 4000); return; }
          const diff = summarizeWorkspaceBackupDiff(parsed.bundle);
          const applyRestore = (merge) => {
            const res = restoreWorkspaceBackupBundle(parsed.bundle, { merge });
            if (!res.ok) { showToast(res.error || '恢复失败', 'error', 4000); return false; }
            showToast(`${merge ? '合并' : '覆盖'}恢复完成：书签 ${res.restored.bookmarks} 条、引擎档案 ${res.restored.profilesRestored || 0} 项、AI 历史 ${res.restored.toolHistory} 条、课表 ${res.restored.timetable} 门`, 'success', 4500);
            render();
            return true;
          };
          openSheetDialog({
            id: 'wcWorkspaceRestoreDlg',
            title: '恢复前核对 · 全站本机备份预览',
            bodyHtml: `
              <div class="stack-sm">
                <div class="surface-paper stack-xs">
                  <div class="row-between"><strong class="caption-3 text-primary">备份版本：${esc(diff.schema)}</strong><span class="caption-5 mono">${esc(String(diff.exportedAt || '').slice(0, 19).replace('T', ' '))}</span></div>
                  <p class="caption-4 muted">备份锚定学校：<strong>${esc(diff.school || '未指定')}</strong> · 合计 <strong>${diff.totalIncoming}</strong> 项资产（当前本机 ${diff.totalCurrent} 项）</p>
                </div>
                <table class="me-backup-diff-table" aria-label="备份资产核对表">
                  <thead><tr><th>数据项</th><th>当前本机</th><th>备份文件</th></tr></thead>
                  <tbody>${diff.rows.map(r => `<tr><td>${esc(r.label)}</td><td class="mono">${r.current} ${esc(r.unit)}</td><td class="mono"><strong>${r.incoming} ${esc(r.unit)}</strong></td></tr>`).join('')}</tbody>
                </table>
                <p class="caption-5 muted">「智能合并」保留现有记录并补充缺失档案；「完整覆盖」将以备份文件完整替换本机工作台并同步主题设置。</p>
              </div>
            `,
            footerHtml: `
              <form method="dialog"><button class="btn quiet sm" value="cancel">取消</button></form>
              <button type="button" class="btn ghost sm text-danger" id="meRestoreOverwriteBtn">完整覆盖恢复</button>
              <button type="button" class="btn primary sm" id="meRestoreMergeBtn">智能合并恢复</button>
            `,
            onMount(dlg) {
              dlg.querySelector('#meRestoreMergeBtn')?.addEventListener('click', () => { if (applyRestore(true)) dlg.close(); });
              dlg.querySelector('#meRestoreOverwriteBtn')?.addEventListener('click', () => { if (applyRestore(false)) dlg.close(); });
            }
          });
        } catch (err) { showToast(err?.message || '读取备份文件失败', 'error', 4000); }
      };
      picker.click();
    });
    onClick('meImportArchiveBtn', () => {
      const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
      picker.onchange = async () => {
        const f = picker.files?.[0];
        if (!f) return;
        try {
          const rawText = await f.text();
          if (!host.isConnected) return;
          const res = window.WCLiving?.importProblemArchiveJson ? window.WCLiving.importProblemArchiveJson(rawText) : { total: 0, added: 0 };
          showToast(`导入成功：新增 ${res.added} 条，共 ${res.total} 条`, 'success');
          render();
        } catch (err) { showToast(`导入失败：${err.message || 'JSON 格式不正确'}`, 'error'); }
      };
      picker.click();
    });
    bindArchiveRowActions(host.querySelector('#meArchiveList') || host);
    renderIdentityPanel();
  };
  const openEmailAuthDialog = (onDone) => {
    const cur = getCurrentActor();
    const alreadyVerified = cur.mode === 'email' && Boolean(cur.verified);
    let pendingEmail = '';
    let countdownTimer = null;
    const supabaseUrl = getSupabaseUrl();
    const anonKey = getSupabaseAnonKey();
    const authPost = async (path, body) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const res = await fetch(`${supabaseUrl}/auth/v1/${path}`, {
          method: 'POST',
          headers: { apikey: anonKey, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal
        });
        const payload = await res.json().catch(() => ({}));
        return { res, payload, rawErr: String(payload?.msg || payload?.error_description || payload?.message || payload?.error || '') };
      } catch (err) {
        if (err?.name === 'AbortError') throw new Error('邮箱验证请求超时，请检查网络后重试');
        throw err;
      } finally { clearTimeout(timer); }
    };
    return openSheetDialog({
      id: 'wcEmailBindDlg',
      title: '邮箱验证 · 绝不收集手机号',
      bodyHtml: `
        <div class="stack-sm"><p class="body-6 muted">
            邮箱必须通过验证码验证。未验证的邮箱只作为联系方式保存，<strong>不会获得任何认证标识或审核权限</strong>。
          </p>
          ${alreadyVerified ? `
            <div class="community-notice-bar is-cloud row-between"><span>当前已验证：<strong>${esc(cur.email)}</strong></span> <button type="button" class="btn quiet sm text-danger" id="bindLogoutBtn">退出登录</button> </div>
          ` : ''}
          ${renderFormFieldHtml({ id: 'bindEmailInput', label: '邮箱地址（推荐 .edu.cn 校园邮箱）', type: 'email', value: cur.email, placeholder: '例如：lin2023@tsinghua.edu.cn', attrs: 'autocomplete="email"' })}
          ${renderFormFieldHtml({ id: 'bindNickInput', label: '社区显示昵称', type: 'text', value: cur.name, placeholder: '例如：2023级林同学', attrs: 'maxlength="16"' })}
          <div><button type="button" class="btn primary sm" id="bindSendBtn">发送邮箱验证码</button> </div>
          <div id="bindCodeBox" class="stack-sm" style="display:none;">
            ${renderFormFieldHtml({ id: 'bindCodeInput', label: '6 位邮箱验证码', type: 'text', extraClass: 'mono', placeholder: '请输入邮件中的 6 位验证码', attrs: 'inputmode="numeric" maxlength="6" autocomplete="one-time-code"' })}
            <div class="row-wrap"><button type="button" class="btn primary sm" id="bindVerifyBtn">验证并完成绑定</button> <button type="button" class="btn ghost sm" id="bindResendBtn" disabled>重新发送</button>
              <span class="caption-5" id="bindCountdown"></span> </div></div><div class="caption-4 text-danger" id="bindErrMsg" hidden></div><div class="community-notice-bar" id="bindSpamNotice" style="display:none;"><span>验证码已发送。若收件箱没有，请检查<strong>垃圾邮件 / 广告邮件</strong>；发件人是 <strong>3534265414@qq.com（WisdomCampus）</strong>。同一邮箱 60 秒内只能发送一次。</span> </div>
          <details><summary class="caption-3" style="cursor:pointer;">没收到验证码？点这里看排查步骤</summary><ol class="caption-5" style="margin:8px 0 0 18px;line-height:1.8;"><li>先检查垃圾邮件 / 广告邮件文件夹；</li><li>搜索发件人 <code>3534265414@qq.com</code> 或主题「WisdomCampus 邮箱验证码」；</li><li>同一邮箱 60 秒内只能发送一次，请等倒计时结束再重发；</li><li>仍收不到请联系站点管理员，不要连续点击消耗发送额度。</li></ol></details><details>
            <summary class="caption-3 text-accent" style="cursor:pointer;">国内网络打不开邮件链接？用邮箱 + 密码登录</summary><div class="stack-xs mt-sm">${renderFormFieldHtml({ id: 'bindPasswordInput', type: 'password', placeholder: '管理员密码', attrs: 'autocomplete="current-password"' })}<div><button type="button" class="btn ghost sm" id="bindPasswordLoginBtn">邮箱 + 密码登录</button></div>
              <p class="caption-5">仅用于部署方已设置密码的管理员账号；普通同学请使用邮箱验证码。</p></div></details></div>
      `,
      footerHtml: renderDialogFooterHtml({ cancelLabel: '关闭' }),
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
        const showErr = (msg) => { errEl.textContent = msg || ''; errEl.hidden = !msg; };
        const startCountdown = (seconds) => {
          let left = Math.max(1, Math.ceil(seconds));
          resendBtn.disabled = true;
          sendBtn.disabled = true;
          if (!sendBtn.dataset.originalText) sendBtn.dataset.originalText = sendBtn.textContent;
          const syncLabel = () => { sendBtn.textContent = `已发送（${left}s）`; countdownEl.textContent = `${left} 秒后可重新发送`; };
          syncLabel();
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
            } else { syncLabel(); }
          }, 1000);
        };
        const lastRaw = readLS('wc-otp-last-sent', null);
        const last = lastRaw && typeof lastRaw === 'object' && !Array.isArray(lastRaw) ? lastRaw : null;
        if (last?.email && Number.isFinite(Number(last.at)) && Date.now() - Number(last.at) < 60000) {
          emailEl.value = last.email;
          pendingEmail = last.email;
          codeBox.style.display = 'flex';
          sendBtn.dataset.originalText = sendBtn.textContent;
          startCountdown((60000 - (Date.now() - last.at)) / 1000);
        }
        const sendCode = async () => {
          showErr('');
          const email = emailEl.value.trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showErr('请输入有效的邮箱格式（如 name@school.edu.cn）'); return; }
          if (!supabaseUrl || !anonKey) { showErr('邮箱验证通道未配置，请先配置 Supabase URL 与 anon key。'); return; }
          sendBtn.disabled = true;
          const originalText = sendBtn.textContent;
          sendBtn.textContent = '正在发送…';
          let sent = false;
          try {
            const { res, rawErr } = await authPost('otp', { email, create_user: true });
            if (!res.ok) {
              if (res.status === 429 || /rate limit/i.test(rawErr)) throw new Error('验证码发送太频繁，请等 60 秒后再试。');
              throw new Error(rawErr || `验证码发送失败（${res.status}）`);
            }
            pendingEmail = email;
            codeBox.style.display = 'flex';
            codeEl.value = '';
            codeEl.focus();
            sent = true;
            if (!sendBtn.dataset.originalText) sendBtn.dataset.originalText = originalText;
            startCountdown(60);
            writeLS('wc-otp-last-sent', { email, at: Date.now() });
            const notice = dialog.querySelector('#bindSpamNotice');
            if (notice) notice.style.display = 'flex';
            showToast('验证码已发送，请查收邮箱（含垃圾邮件）', 'success', 5000);
          } catch (err) {
            showErr(err?.message || '验证码发送失败，请稍后重试。');
          } finally {
            if (!sent) { sendBtn.disabled = false; sendBtn.textContent = originalText; }
          }
        };
        const verifyCode = () => {
          showErr('');
          const email = pendingEmail || emailEl.value.trim().toLowerCase();
          const token = codeEl.value.trim();
          if (!email) { showErr('请先输入邮箱并发送验证码。'); return; }
          if (!/^\d{6}$/.test(token)) { showErr('请输入邮件中的 6 位数字验证码。'); return; }
          return withBusyButton(verifyBtn, '正在验证…', async () => {
            try {
              const { res, payload, rawErr } = await authPost('verify', { email, token, type: 'email' });
              if (!dialog.isConnected) return;
              if (!res.ok) throw new Error(rawErr || '验证码无效或已过期，请重新发送。');
              persistAuthSession(payload, { email, nickname: nickEl.value.trim(), mode: 'supabase' });
              showToast(/\.edu\.cn$/i.test(email) ? '高校邮箱已验证，认证标识已解锁' : '邮箱已验证', 'success', 5000);
              dialog.close(); onDone();
            } catch (err) { if (dialog.isConnected) showErr(err?.message || '验证失败，请重试。'); }
          });
        };
        const loginWithPassword = () => {
          showErr('');
          const email = emailEl.value.trim().toLowerCase();
          const password = passwordEl.value;
          if (!email || !password) { showErr('请输入邮箱和密码'); return; }
          return withBusyButton(passwordLoginBtn, '正在登录…', async () => {
            try {
              const { res, payload, rawErr } = await authPost('token?grant_type=password', { email, password });
              if (!dialog.isConnected) return;
              if (!res.ok) throw new Error(/invalid/i.test(rawErr) ? '邮箱或密码不正确' : (rawErr || '登录失败'));
              persistAuthSession(payload, { email, nickname: nickEl.value.trim(), mode: 'password' });
              showToast('登录成功，邮箱已验证', 'success', 4000);
              dialog.close(); onDone();
            } catch (err) { if (dialog.isConnected) showErr(err?.message || '登录失败，请检查邮箱和密码'); }
          });
        };
        passwordLoginBtn.addEventListener('click', loginWithPassword);
        passwordEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') loginWithPassword(); });
        sendBtn.addEventListener('click', sendCode);
        resendBtn.addEventListener('click', sendCode);
        verifyBtn.addEventListener('click', verifyCode);
        codeEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') verifyCode(); });
        dialog.addEventListener('close', () => { if (countdownTimer) clearInterval(countdownTimer); });
      }
    });
  };
  let identitySeq = 0;
  const renderIdentityPanel = async () => {
    const seq = ++identitySeq;
    const slot = host.querySelector('#meIdentitySlot');
    if (!slot) return;
    const actor = getCurrentActor();
    const roleBadge = host.querySelector('#meRoleBadge');
    if (!actor.verified) {
      if (roleBadge) roleBadge.innerHTML = '';
      slot.innerHTML = `<section class="wc-card row-between"><div><h2 class="heading-5">学校授权人 / 管理员</h2><p class="caption-4 mt-xs">邮箱未验证，不能申请或持有管理权限。完成邮箱验证码验证后即可申请本校核验授权。</p></div><button type="button" class="btn ghost sm shrink-0" id="meIdentityVerifyBtn">验证邮箱</button></section>`;
      slot.querySelector('#meIdentityVerifyBtn')?.addEventListener('click', () => openEmailAuthDialog(render));
      return;
    }
    let roles = [];
    try { roles = await fetchMyRoles(); } catch {}
    if (seq !== identitySeq || !slot.isConnected) return;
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
        <section class="wc-card stack-sm"><div><h2 class="heading-5">申请学校授权人</h2><p class="caption-4 mt-xs">邮箱已验证。提交后由管理员审批；审批通过前不会获得审核权限。</p>
            ${mainRole ? `<p class="caption-4 text-accent mt-xs">当前角色：${esc(roleLabel(mainRole.role))}${mainRole.school ? ` · ${esc(mainRole.school)}` : ''}</p>` : ''}
          </div><div class="two-col-split">${renderFormFieldHtml({ id: 'meClaimSchool', value: appState.school || '', placeholder: '申请学校（如：华南农业大学）' })}${renderFormFieldHtml({ id: 'meClaimRole', type: 'select', value: 'school_admin', options: [{ value: 'school_admin', label: '学校授权人（本校审核）' }, { value: 'moderator', label: '纠错审核人' }] })}</div>
          ${renderFormFieldHtml({ id: 'meClaimNote', type: 'textarea', rows: 3, placeholder: '说明你的身份与用途（如：本校教务处学生助理，负责核对转专业与学籍条款）' })}<div class="row-between"><span class="caption-5">权限由服务端严格校验，审批记录可追溯。</span> <button type="button" class="btn primary sm" id="meClaimSubmitBtn">提交授权申请</button> </div>
        </section>`;
      slot.querySelector('#meClaimSubmitBtn')?.addEventListener('click', (e) => {
        const school = slot.querySelector('#meClaimSchool').value.trim();
        const role = slot.querySelector('#meClaimRole').value;
        const note = maskSensitiveInput(slot.querySelector('#meClaimNote').value.trim());
        if (!school) { showToast('请填写申请学校', 'error'); return; }
        withBusyButton(e.currentTarget, '提交中…', async () => {
          try {
            await submitSchoolClaim({ school, role, note });
            showToast('授权申请已提交，等待管理员审批', 'success', 5000);
            slot.querySelector('#meClaimNote').value = '';
          } catch (err) {
            showToast(err.status === 404 ? '身份表未初始化，请先在 Supabase 执行 migration-v9.3-identity.sql' : (err.message || '提交失败，请稍后重试'), 'error', 5000);
          }
        });
      });
      return;
    }
    slot.innerHTML = `
      <section class="wc-card stack-sm"><div class="row-between"><div><h2 class="heading-5">管理与授权 · 超级管理员</h2><p class="caption-4 mt-xs">学校授权人、大使与纠错审核人的申请都在这里审批。</p></div><span class="badge accent">${esc(actor.email)}</span> </div><div id="meClaimsList"><p class="caption-4">正在加载待审批申请…</p></div>
      </section>`;
    const listEl = slot.querySelector('#meClaimsList');
    const showSetup = (msg) => {
      listEl.innerHTML = `<div class="surface-paper stack-xs"><p class="body-6 muted">${esc(msg)}</p><p class="caption-5">请在 Supabase SQL Editor 执行 <code>supabase/migration-v9.3-identity.sql</code>，然后刷新本页。</p></div>`;
    };
    let claims = [];
    try {
      claims = await listPendingClaims();
    } catch (err) {
      if (seq !== identitySeq || !slot.isConnected) return;
      showSetup((err.status === 404 || /relation|does not exist/i.test(err.message || '')) ? '身份表尚未初始化，暂时无法审批。' : (err.message || '待审批列表加载失败。'));
      return;
    }
    if (seq !== identitySeq || !slot.isConnected) return;
    if (!claims.length) {
      listEl.innerHTML = `<p class="body-6 muted surface-flat">当前没有待审批的授权申请。</p>`;
      return;
    }
    listEl.innerHTML = `<div class="stack-xs">${claims.map(c => `
      <div class="surface-flat stack-xs"><div class="row-wrap"><strong class="title-4">${esc(c.school)}</strong> <span class="badge">${esc(roleLabel(c.role_requested))}</span> <span class="caption-5 mono">${esc(c.email)}</span> <span class="caption-5">${esc(String(c.created_at || '').slice(0, 10))}</span> </div>
        ${c.note ? `<p class="caption-3">${esc(c.note)}</p>` : ''}
        <div class="row-sm" style="justify-content:flex-end;"><button type="button" class="btn ghost sm" data-claim-action="reject" data-claim-id="${esc(c.id)}">拒绝</button> <button type="button" class="btn primary sm" data-claim-action="approve" data-claim-id="${esc(c.id)}">通过</button> </div>
      </div>`).join('')}</div>`;
    listEl.querySelectorAll('[data-claim-action]').forEach(btn => btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-claim-action');
      const claim = claims.find(x => String(x.id) === btn.getAttribute('data-claim-id'));
      if (!claim) return;
      withBusyButton(btn, action === 'approve' ? '通过中…' : '处理中…', async () => {
        try {
          await reviewSchoolClaim(claim, action);
          showToast(action === 'approve' ? '已通过并写入角色' : '已拒绝该申请', action === 'approve' ? 'success' : 'info');
          renderIdentityPanel();
        } catch (err) { showToast(err.message || (action === 'approve' ? '审批失败' : '操作失败'), 'error'); }
      });
    }));
  };
  let bmRenderLock = false;
  const offBookmarks = bus.on('bookmarks:change', () => {
    if (bmRenderLock || !host.isConnected) return;
    bmRenderLock = true;
    try { if (!host.querySelector('#meBookmarkFilter:focus')) render(); } finally { bmRenderLock = false; }
  });
  const offProfiles = bus.on('profiles:change', () => { if (host.isConnected) render(); });
  const offPwaInstallable = bus.on('pwa:installable', () => { if (host.isConnected) render(); });
  const offPwaSwReady = bus.on('pwa:sw-ready', () => { if (host.isConnected) render(); });
  render();
  return () => { identitySeq += 1; offBookmarks(); offProfiles(); offPwaInstallable(); offPwaSwReady(); };
}
