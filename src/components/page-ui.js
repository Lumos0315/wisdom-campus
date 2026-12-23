import { esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';

export function renderPageHeaderHtml({ kicker = '', title = '', headingId = '', subtitleHtml = '', actionsHtml = '' } = {}) {
  return `<header class="row-end"><div><span class="editorial-kicker"><span class="editorial-kicker-dot"></span>${esc(kicker)}</span> <h1 class="heading-2 mt-xs"${headingId ? ` id="${esc(headingId)}" data-anchor` : ''}>${esc(title)}</h1>${subtitleHtml}</div>${actionsHtml ? `<div class="row-wrap">${actionsHtml}</div>` : ''}</header>`;
}

export function renderFormFieldHtml({ id = '', label = '', type = 'text', value = '', placeholder = '', options = [], rows = 3, extraClass = '', attrs = '', helpHtml = '' } = {}) {
  const cls = `field${label ? ' mt-xs' : ''}${extraClass ? ` ${extraClass}` : ''}`;
  const attrStr = attrs ? ` ${attrs}` : '';
  let controlHtml = '';
  if (type === 'select') {
    const opts = (Array.isArray(options) ? options : [])
      .map(opt => `<option value="${esc(opt.value)}"${String(opt.value) === String(value) ? ' selected' : ''}>${esc(opt.label)}</option>`)
      .join('');
    controlHtml = `<select id="${esc(id)}" class="${esc(cls)}"${attrStr}>${opts}</select>`;
  } else if (type === 'textarea') {
    controlHtml = `<textarea id="${esc(id)}" class="${esc(cls)}" rows="${Number(rows) || 3}"${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${attrStr}>${esc(value)}</textarea>`;
  } else {
    const valAttr = type !== 'file' && value !== '' && value !== null && value !== undefined ? ` value="${esc(value)}"` : '';
    controlHtml = `<input id="${esc(id)}" type="${esc(type)}" class="${esc(cls)}"${valAttr}${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${attrStr}>`;
  }
  if (label || helpHtml) {
    return `<div>${label ? `<label class="caption-3" for="${esc(id)}">${esc(label)}</label> ` : ''}${controlHtml}${helpHtml}</div>`;
  }
  return controlHtml;
}

export function renderDialogFooterHtml({ cancelLabel = '取消', submitId = '', submitLabel = '', submitIcon = '', submitDisabled = false, submitClass = 'btn primary sm', extraHtml = '' } = {}) {
  return `<form method="dialog"><button class="btn ghost sm" value="cancel">${esc(cancelLabel)}</button></form>${extraHtml}${submitId ? `<button type="button" class="${esc(submitClass)}" id="${esc(submitId)}"${submitDisabled ? ' disabled' : ''}>${submitIcon ? `${iconSvg(submitIcon, 'sm')} ` : ''}${esc(submitLabel)}</button>` : ''}`;
}

export function renderStatStripHtml(stats = [], ariaLabel = '') {
  const cells = (Array.isArray(stats) ? stats : [])
    .map(s => `<div class="me-stat-cell"><span class="caption-5">${esc(s.label)}</span> <strong class="heading-3 tabular">${esc(s.value)}</strong></div>`)
    .join('');
  return `<section class="me-stats-strip"${ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : ''}>${cells}</section>`;
}

export function renderShortcutTileHtml({ id = '', title = '', desc = '', icon = 'compass' } = {}) {
  return `<button type="button" class="surface-lift row-between" id="${esc(id)}" style="text-align:left;"><div class="stack-xs"><strong class="title-2">${esc(title)}</strong> <span class="caption-3">${esc(desc)}</span></div><span class="text-accent">${iconSvg(icon, 'lg')}</span></button>`;
}

export function renderArchiveRowHtml(item = {}, { timeText = '' } = {}) {
  return `<div class="surface-flat row-between" data-arch-row="${esc(`${item.q || ''} ${item.school || ''}`.toLowerCase())}"><div class="min-w-0 flex-1"><strong class="title-4 truncate" style="display:block;">${esc(item.q)}</strong> <span class="caption-5">${item.school ? `${esc(item.school)} · ` : ''}${esc(timeText)}</span> </div><div class="row-sm shrink-0">${(item.answer || item.refused) ? `<button type="button" class="btn link caption-4" data-view-snap="${esc(item.id)}">看原回答</button>` : ''}<button type="button" class="btn ghost sm" data-reask="${esc(item.q)}">再查</button> </div></div>`;
}

export function renderCourseCardHtml(course = {}, { weeksText = '', isConflict = false, conflictText = '' } = {}) {
  const cls = `tt-course-card${isConflict ? ' is-conflict' : ''}`;
  const conflictChip = isConflict ? `<span class="tt-conflict-chip" title="${esc(conflictText || '时间冲突')}">冲突</span>` : '';
  const cardTitle = isConflict ? `时间冲突：${conflictText}（点击编辑）` : '点击编辑这门课';
  return `<div class="${cls}" data-tt-edit="${esc(course.id)}" role="button" tabindex="0" title="${esc(cardTitle)}"><div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:nowrap;gap:4px;"><span class="caption-5 mono text-accent truncate">${esc(course.slot)}</span><div style="display:flex;align-items:center;gap:4px;" class="shrink-0">${conflictChip}<button type="button" class="btn quiet shrink-0 tt-course-del" data-tt-del="${esc(course.id)}" aria-label="删除 ${esc(course.name)}" title="删除这门课">${iconSvg('x', 'sm')}</button></div></div><strong class="title-4">${esc(course.name)}</strong> <span class="caption-5">${esc(course.room)} · ${esc(weeksText)}</span> </div>`;
}

export function renderCommunityPostCardHtml(post = {}, { compact = false, canDelete = false, kindLabel = '动态', excerpt = '' } = {}) {
  if (compact) {
    return `<article class="ev-card feed-card"><header class="row-between"><div class="meta-line"><span class="badge">${esc(post.school)}</span> <span class="caption-4">${esc(kindLabel)}</span> </div><span class="caption-5 mono">${esc(post.date)}</span> </header><h3 class="title-2 feed-card-title"><span>${esc(post.title)}</span></h3><p class="ev-card-body">${esc(excerpt)}</p></article>`;
  }
  const isHelp = post._kind === 'help';
  const isUnresolved = isHelp && !(post.replyCount > 0);
  const repliesHtml = Array.isArray(post.replies) && post.replies.length
    ? `<div class="surface-paper stack-xs"><span class="caption-5 text-primary"><strong>同校回复（${post.replies.length}）</strong></span>${post.replies.slice(-2).map(rep => `<div class="caption-4"><strong>${esc(rep.author)}：</strong>${esc(rep.body)}</div>`).join('')}</div>`
    : '';
  return `<article class="ev-card feed-card ${post.isDemo ? 'is-sample-card' : ''}" data-post-id="${esc(post.id)}">${post.isDemo ? '<span class="sample-corner-tag">示例</span>' : ''}<header class="row-between"><div class="meta-line"><span class="badge">${esc(post.school)}</span> <span class="caption-4">${esc(kindLabel)}</span> </div><div class="row-sm shrink-0"><span class="caption-5 mono">${esc(post.date)}</span> <div class="feed-card-menu-wrap"><button type="button" class="btn quiet icon-only feed-card-more" data-fp-more="${esc(post.id)}" aria-label="更多操作" aria-haspopup="menu" aria-expanded="false">⋯</button> <div class="feed-card-menu" data-fp-menu="${esc(post.id)}" role="menu" hidden><button type="button" role="menuitem" data-fp-report="${esc(post.id)}">举报</button>${canDelete ? `<button type="button" role="menuitem" class="text-danger" data-fp-delete="${esc(post.id)}">删除</button>` : ''}</div></div></div></header><h3 class="title-2 feed-card-title">${isUnresolved ? '<span class="unresolved-dot" title="待本校同学回复" aria-label="未解决"></span>' : ''}<span>${esc(post.title)}</span> </h3><p class="ev-card-body">${esc(excerpt)}</p>${repliesHtml}<footer class="ev-card-actions row-between mt-auto pt-sm border-t"><span class="caption-5">${esc(post.author)}${post.authorBadge ? ` · <span class="text-accent">${esc(post.authorBadge)}</span>` : ''}${!post.synced ? ' · 仅本机' : ''}</span><div class="row-sm">${(isHelp || post._kind === 'guide') ? `<button type="button" class="btn ghost sm" data-fp-fc="${esc(post.id)}" title="对照 365 校官网真库逐句验真">${iconSvg('shield-check', 'sm')} 验真</button>` : ''}${isHelp ? `<button type="button" class="btn primary sm" data-fp-reply="${esc(post.id)}">我来回答</button>` : ''}<button type="button" class="btn quiet sm" data-fp-ack="${esc(post.id)}" data-fp-ch="${esc(post._channel)}">${iconSvg('thumbs-up', 'sm')} 有用 (${post.verified || post.likes || 0})</button> </div></footer></article>`;
}

export function renderScheduleCardHtml(item = {}, { variant = 'official', serviceTag = '', unit = '', domain = '', link = null, excerpt = '' } = {}) {
  if (variant === 'custom') {
    return `<article class="ev-card"><div class="meta-line"><span class="badge">${esc(item.school_name || '本校')}</span> <span>${esc(item.catLabel || '校园服务')}</span> </div><h3 class="title-2">${esc(item.name)}</h3><p class="body-2 text-accent"><strong>${esc(item.hours)}</strong></p><p class="caption-3">地点：${esc(item.location || '待补充')}</p></article>`;
  }
  if (variant === 'demo') {
    return `<article class="ev-card is-sample-card"><span class="sample-corner-tag">参考模板</span> <div class="meta-line"><span class="badge">${esc(item.catLabel || '校园服务')}</span> <span>每 45 天复核</span> </div><h3 class="title-2">${esc(item.name)}</h3><p class="body-2"><strong>${esc(item.hours)}</strong></p><p class="caption-3">位置：${esc(item.location)}</p><div class="ev-card-caveat">${esc(item.note)}</div></article>`;
  }
  const safeHref = link && /^https?:\/\//i.test(String(link.href || '').trim()) ? String(link.href).trim() : '';
  return `<article class="ev-card"><div class="meta-line"><span class="badge">${esc(item.school)}</span> <span>${esc(serviceTag)}</span> </div><h3 class="title-2">${esc(item.title)}</h3><p class="ev-card-body">${esc(excerpt)}</p><div class="ev-card-meta"><span class="caption-5 mono truncate" title="${esc(domain || '')}">${esc(unit)} · ${esc(item.source_date || '近期')}</span>${safeHref ? `<a class="btn link caption-4" href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" title="${esc(link.title)}">${esc(link.short)} ${iconSvg('arrow-up-right', 'sm')}</a>` : ''}</div></article>`;
}

export function renderChecklistItemHtml({ attr = 'data-ak-id', key = '', phase = '', text = '', checked = false, critical = false } = {}) {
  return `<li class="ak-check-item ${checked ? 'is-done' : ''} ${critical ? 'is-critical' : ''}"><label class="ak-check-label"><input type="checkbox" class="ak-checkbox" ${attr}="${esc(key)}" ${checked ? 'checked' : ''}><span class="ak-check-body"><span class="ak-phase-tag">${esc(phase)}</span> <span class="ak-check-text">${esc(text)}</span></span></label></li>`;
}
