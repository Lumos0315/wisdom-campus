import { openConfirmDialog, openSheetDialog, renderEmptyState, showToast } from '../components/feedback.js';
import { renderCourseCardHtml, renderDialogFooterHtml, renderFormFieldHtml, renderPageHeaderHtml } from '../components/page-ui.js';
import { esc } from '../lib/bus.js';
import { readLS, writeLS } from '../lib/format-utils.js';
import { iconSvg } from '../lib/icons.js';
const TT_PERSIST_KEY = 'wc-v8-tt-persist';
const TT_DATA_KEY = 'wc-v8-tt-courses';
let memoryTimetable = [];
export function parseWeeksText(text, total = 20) {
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
    } else if (/^\d+$/.test(part)) { set.add(Number(part)); }
  }
  let list = [...set].filter(w => w >= 1 && w <= total).sort((a, b) => a - b);
  if (!list.length) list = Array.from({ length: total }, (_, i) => i + 1);
  if (parity === 'odd') list = list.filter(w => w % 2 === 1);
  if (parity === 'even') list = list.filter(w => w % 2 === 0);
  return list;
}
export function formatWeeks(weeks) {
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
export function normalizeCourse(raw) {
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
export function normalizeAiDay(v) {
  if (typeof v === 'number' && v >= 1 && v <= 7) return Math.round(v);
  const s = String(v || '').trim();
  const zh = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
  const hit = s.match(/[一二三四五六日天]/);
  if (hit) return zh[hit[0]];
  const n = Number(s.replace(/[^\d]/g, ''));
  return n >= 1 && n <= 7 ? n : 1;
}
export function filterCoursesByWeek(courses = [], activeWeek = 'all') {
  const list = Array.isArray(courses) ? courses : [];
  if (activeWeek === 'all' || activeWeek === '' || activeWeek == null) return list;
  const wk = Number(activeWeek);
  return Number.isFinite(wk) ? list.filter(c => Array.isArray(c?.weeks) && c.weeks.includes(wk)) : list;
}
export function buildAiCourseDrafts(parsed) {
  const courseList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.courses) ? parsed.courses : []);
  return courseList.map(c => ({
    name: String(c?.name || '').trim(),
    day: normalizeAiDay(c?.day),
    slot: String(c?.slot || '').trim() || '待定',
    room: String(c?.room || '').trim() || '教室待定',
    weeksText: String(c?.weeks || c?.weeksText || '').trim(),
    note: String(c?.note || '').trim()
  })).filter(c => c.name);
}
export function parseAiCourseJson(content) {
  const text = String(content || '').replace(/```json|```/gi, '').trim();
  const attempts = [text];
  for (const [open, close] of [['{', '}'], ['[', ']']]) {
    const a = text.indexOf(open); const b = text.lastIndexOf(close);
    if (a >= 0 && b > a) attempts.push(text.slice(a, b + 1));
  }
  for (const candidate of attempts) {
    try { return JSON.parse(candidate); } catch {}
  }
  throw new Error('AI 没有返回可解析的课表结构');
}
function drawScaledJpeg(src, w, h, maxDim) {
  const scale = Math.min(1, maxDim / Math.max(w || 1, h || 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((w || 1) * scale);
  canvas.height = Math.round((h || 1) * scale);
  canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.86);
}
async function readCompressedImageDataUrl(file, maxDim = 1600) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    try { return drawScaledJpeg(bitmap, bitmap.width, bitmap.height, maxDim); }
    finally { try { bitmap.close(); } catch {} }
  }
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objUrl;
    });
    return drawScaledJpeg(img, img.naturalWidth, img.naturalHeight, maxDim);
  } finally { URL.revokeObjectURL(objUrl); }
}
export function renderTimetablePage(host) {
  let activeWeek = 'all';
  let persist = readLS(TT_PERSIST_KEY, false);
  if (persist && !memoryTimetable.length) { memoryTimetable = (readLS(TT_DATA_KEY, []) || []).map(normalizeCourse); }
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
    <div class="wc-page page-enter page-shell-pad"><div class="wc-container stack-md">${renderPageHeaderHtml({
      kicker: '隐私优先 · 默认仅内存运行',
      title: '智能课表',
      headingId: 'timetableHeading',
      subtitleHtml: '<p class="body-6 muted mt-xs">支持任意周次（1-2 周、5-7 周、单双周、集中短课）与截图识别导入；点击课程卡片可编辑，勾选暂存后才写入本机。</p>',
      actionsHtml: `<button type="button" class="btn ghost sm" id="ttSampleBtn">载入示例课表</button> <button type="button" class="btn ghost sm" id="ttClearBtn" hidden>清空课表</button> <button type="button" class="btn ghost sm" id="ttImportBtn">${iconSvg('sparkles', 'sm')} 从课表截图导入</button> <button type="button" class="btn primary sm" id="ttAddBtn">${iconSvg('plus', 'sm')} 添加课程</button>`
    })}<div class="wc-card row-between"><div class="row-wrap">
            <label class="caption-3 text-primary" for="ttWeekSelect"><strong>查看周次</strong></label> <select id="ttWeekSelect" class="field" style="width:auto;min-height:36px;padding:4px 12px;"><option value="all">全部周</option>
              ${Array.from({ length: 20 }, (_, i) => i + 1).map(w => `<option value="${w}">第 ${w} 周</option>`).join('')}
            </select><span class="caption-5">选中具体周次后，仅展示该周有排课的课程</span> </div><label class="row-sm caption-3" style="cursor:pointer;"><input type="checkbox" id="ttPersistChk" ${persist ? 'checked' : ''}> 保存在本机浏览器（取消立即清除）
          </label> </div><div id="ttNextSlot"></div><div id="ttGridSlot"></div></div></div>
  `;
  const renderGrid = () => {
    const clearBtn = host.querySelector('#ttClearBtn');
    if (clearBtn) clearBtn.hidden = !memoryTimetable.length;
    const shown = filterCoursesByWeek(memoryTimetable, activeWeek);
    const todayList = shown.filter(c => c.day === todayIdx);
    const nextSlot = host.querySelector('#ttNextSlot');
    nextSlot.innerHTML = todayList.length
      ? `<div class="surface-paper row-between">
          <span class="caption-3 text-accent">${iconSvg('clock', 'sm')} 今日课程 · ${DAYS[todayIdx - 1]}</span> <strong class="title-3">${esc(todayList[0].name)} · ${esc(todayList[0].slot)} · ${esc(todayList[0].room)}</strong>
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
        } else { memoryTimetable = SAMPLE.map(normalizeCourse); syncStorage(); }
        renderGrid();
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
            <div class="tt-day-col ${dayNum === todayIdx ? 'is-today' : ''}"><div class="row-between"><strong class="title-4">${dName}</strong>
                ${dayNum === todayIdx ? `<span class="caption-5 text-accent"><strong>今天</strong></span>` : ''}
              </div>
              ${cols.map(c => renderCourseCardHtml(c, { weeksText: formatWeeks(c.weeks) })).join('') || `<span class="caption-5" style="padding:8px 0;">无排课</span>`}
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
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEdit(e); }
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
          ${renderFormFieldHtml({ id: 'cName', value: editing ? course.name : '', placeholder: '课程名称（如：概率论与数理统计）' })}
          <div class="two-col-split">
            ${renderFormFieldHtml({ id: 'cDay', type: 'select', value: dayVal, options: DAYS.map((d, i) => ({ value: i + 1, label: d })) })}
            ${renderFormFieldHtml({ id: 'cWeeks', value: weeksVal, placeholder: '周次：1-16 / 1-2,5-7 / 1-16单周' })}
          </div>
          <p class="caption-5">短课写 <code>3-4</code>；断续周写 <code>1-2,5-7</code>；单双周写 <code>1-16单周</code>。</p>
          ${renderFormFieldHtml({ id: 'cSlot', value: editing ? course.slot : '10:00–11:40', placeholder: '上课时间' })}
          ${renderFormFieldHtml({ id: 'cRoom', value: editing ? course.room : '', placeholder: '教学楼与教室（如：博学楼 302）' })}
        </div>
      `,
      footerHtml: renderDialogFooterHtml({ submitId: 'cSaveBtn', submitLabel: editing ? '保存修改' : '保存课程' }),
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
  host.querySelector('#ttWeekSelect')?.addEventListener('change', (e) => { activeWeek = e.target.value === 'all' ? 'all' : Number(e.target.value); renderGrid(); });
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
    openConfirmDialog({
      id: 'wcTtClearDlg',
      title: '确认清空全部课程？',
      messageHtml: `将清空当前课表中的 <strong>${memoryTimetable.length}</strong> 门课程，<strong>清空后无法恢复</strong>。`,
      caveatHtml: '如已开启本机暂存，也会同步清除本机保存的课表数据。',
      confirmLabel: '确认清空',
      busyLabel: '清空中…',
      onConfirm() {
        memoryTimetable = [];
        syncStorage();
        showToast('已清空课表', 'info');
        renderGrid();
      }
    });
  });
  host.querySelector('#ttImportBtn')?.addEventListener('click', () => {
    openSheetDialog({
      id: 'wcTtImportDlg',
      title: '从课表截图导入（AI 视觉识别）',
      bodyHtml: `
        <div class="stack-sm"><div class="community-notice-bar"><span>截图只用于本次识别，不会保存到服务器。导入前请逐条核对周次，尤其是只上 1–2 周的短课。</span> </div><input type="file" id="ttShotInput" accept="image/*" class="field"><div id="ttShotPreview" style="display:none;border:1px solid var(--border);border-radius:var(--radius-sm);overflow:hidden;max-height:240px;">
            <img id="ttShotImg" style="width:100%;height:auto;display:block;" alt="课表截图预览"></div><div id="ttImportStatus" class="caption-4"></div><div id="ttImportDraft"></div></div>
      `,
      footerHtml: renderDialogFooterHtml({ cancelLabel: '关闭', submitId: 'ttRecognizeBtn', submitLabel: '开始识别', submitIcon: 'sparkles', submitDisabled: true }),
      onMount(dlg) {
        const fileEl = dlg.querySelector('#ttShotInput');
        const preview = dlg.querySelector('#ttShotPreview');
        const imgEl = dlg.querySelector('#ttShotImg');
        const statusEl = dlg.querySelector('#ttImportStatus');
        const draftEl = dlg.querySelector('#ttImportDraft');
        const recognizeBtn = dlg.querySelector('#ttRecognizeBtn');
        let dataUrl = '';
        let draft = [];
        const setStatus = (text, isError = false) => { statusEl.textContent = text || ''; statusEl.className = isError ? 'caption-4 text-danger' : 'caption-4'; };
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
          } catch { setStatus('图片读取失败，请换一张 JPG/PNG 截图。', true); }
        });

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
            const parsed = parseAiCourseJson(content);
            draft = buildAiCourseDrafts(parsed);
            if (!draft.length) {
              setStatus('没有识别到课程。可以换一张更清晰的截图，或手动添加。', true);
              draftEl.innerHTML = '';
              return;
            }
            setStatus(`识别到 ${draft.length} 条课程，请核对周次后再导入。`);
            draftEl.innerHTML = `
              <div class="stack-xs"><div class="caption-3 text-primary"><strong>识别结果（可修改周次，取消勾选不导入）</strong></div><div class="stack-xs" style="max-height:280px;overflow:auto;padding-right:4px;">
                  ${draft.map((c, i) => `
                    <label class="surface-flat" style="display:grid;grid-template-columns:auto 1fr;gap:8px;align-items:start;"><input type="checkbox" data-tt-imp-check="${i}" checked style="margin-top:4px;"><div class="min-w-0 stack-xs"><strong class="title-4">${esc(c.name)}</strong>
                        <span class="caption-5">${esc(DAYS[c.day - 1])} · ${esc(c.slot)} · ${esc(c.room)}</span> <input class="field" data-tt-imp-weeks="${i}" value="${esc(c.weeksText)}" placeholder="周次：1-16 / 1-2,5-7 / 3-4">
                        ${c.note ? `<span class="caption-5">备注：${esc(c.note)}</span>` : ''}
                      </div></label>
                  `).join('')}
                </div><button type="button" class="btn primary sm" id="ttImportConfirmBtn">导入选中的课程</button> </div>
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
