/* =====================================================================
   WisdomCampus v7.0 · 论坛 · 经验传承馆（WP1 / WP2 / WP3 / WP5 / WP8 / WP10）
   - 零 SVG、零旧版黑底厚重贴图，全面换用纯 CSS 极简现代几何晶体角标；
   - 四大子视图无缝切换：
     1) 传承版块（6 大传承专区 + 置顶图文指路示范 + 匿名/署名双选项发帖 + 举报）
     2) 待核验队列（WP1 新陈代谢队列 + 「✓ 本届仍准确」一键核验 + S1「报告过期/有误」）
     3) 服务时刻表（WP1 运营层首类实例：快递/食堂/澡堂/校车/图书馆 + 支持现场新增与核验）
     4) 毕业交接（WP3 离校 90 天倒计时 + 「给下一届的三封信」+ 传承人认领与永久徽章）
   - 顶部一键打开 WP5「群聊经验打捞器」，切校即显「本校专属：手册 N · 传承 N · 待帮 M」。
   ===================================================================== */
(function () {
  'use strict';

  const hasMedia = q => (Array.isArray(q.media_urls) && q.media_urls.length > 0) || !!q.cover_data_url || (q.answers || []).some(a => Array.isArray(a.media_urls) && a.media_urls.length > 0);
  const tagHas = (q, re) => (q.tags || []).some(t => re.test(String(t)));
  const textHas = (q, re) => re.test(`${q.title || ''} ${q.body || ''}`);

  const FORUMS = [
    {
      id: 'maps', name: '校园指路与实拍地图', desc: '行政楼/教务窗口/图书馆插座/报到动线实拍与手绘路线',
      glyph: '指', tone: 'sky', track: 'life', defaultTag: '学长指路图',
      test: q => hasMedia(q) || tagHas(q, /指路|地图|实拍|路线/) || textHas(q, /怎么走|指路|路线|地图|几楼|行政楼|图书馆/)
    },
    {
      id: 'study', name: '选课、科研与保研攻略', desc: '专业避坑、论文指导、实验复现、复习与保研经验',
      glyph: '学', tone: 'violet', track: 'study', defaultTag: '在校生经验',
      test: q => q.track === 'study'
    },
    {
      id: 'life', name: '宿舍、报修与校园办事', desc: '宿舍公约、后勤报修、资助流程与校内日常生存锦囊',
      glyph: '行', tone: 'emerald', track: 'life', defaultTag: '在校生经验',
      test: q => q.track === 'life' || q.track === '公益'
    },
    {
      id: 'grad', name: '毕业生留校清单', desc: '大四学长学姐离校前留下的档案、求职与四年生存地图',
      glyph: '届', tone: 'amber', track: 'life', defaultTag: '毕业生留存',
      test: q => tagHas(q, /毕业/) || textHas(q, /毕业|档案|离校|派遣/)
    },
    {
      id: 'teacher', name: '教师在场寄语', desc: '任课教师与辅导员留下的课程入门、论文规范与科研建议',
      glyph: '师', tone: 'rose', track: 'study', defaultTag: '教师寄语',
      test: q => tagHas(q, /教师/) || textHas(q, /指导教师|导师|开题|论文/)
    },
    {
      id: 'fresh', name: '新生第一问（待帮区）', desc: '新生匿名求助专区，欢迎老生带着截图和指路图来解答',
      glyph: '问', tone: 'orange', track: 'life', defaultTag: '新生求助',
      test: q => tagHas(q, /新生/) || !(q.answers && q.answers.length)
    }
  ];

  const state = {
    mode: 'boards', // boards | review | schedules | graduation
    level: 'list',  // list | posts | thread
    forum: null,
    post: null,
    questions: [],
    schools: [],
    myIds: new Set(),
    schoolFilter: 'all',
    pendingOnly: false,
    composerOpen: false,
    presetTag: ''
  };

  let filterPickerMounted = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso), diff = Date.now() - d.getTime();
    if (diff < 3600e3) return Math.max(1, Math.floor(diff / 60e3)) + ' 分钟前';
    if (diff < 86400e3) return Math.floor(diff / 3600e3) + ' 小时前';
    return d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
  }
  function notify(msg) { if (typeof window.toast === 'function') window.toast(msg); }

  function schoolLabel(q) {
    return window.WCSchools ? window.WCSchools.schoolNameOf(q, state.schools) : '全国通用';
  }
  function mediaOfQuestion(q) {
    const arr = Array.isArray(q && q.media_urls) ? q.media_urls.filter(Boolean) : [];
    if (!arr.length && q && q.cover_data_url) return [q.cover_data_url];
    return arr;
  }
  function mediaOfAnswer(a) {
    return Array.isArray(a && a.media_urls) ? a.media_urls.filter(Boolean) : [];
  }
  function heritageTagOf(q) {
    const tags = Array.isArray(q.tags) ? q.tags : [];
    return tags.find(t => ['学长指路图', '教师寄语', '毕业生留存', '在校生经验', '新生求助', '一键沉淀', '群聊打捞'].includes(t)) || '';
  }
  function gradeBadgeHtml(q) {
    if (!window.WCEvidence) return '';
    const g = window.WCEvidence.gradeOfSource({ row: q });
    return `<span class="ev-grade ${g.tone}" title="${esc(g.desc)}">${g.grade}级</span>`;
  }
  function demoTagHtml() {
    return '';
  }
  /* WP0：浏览量低于阈值（<5）不显示，避免冷启动尴尬 */
  function viewsText(q) {
    const v = Number(q && q.view_count || 0);
    return v >= 5 ? `${v} 浏览` : '';
  }

  async function loadData() {
    if (!window.WCCommunity) return;
    try {
      const [qs, schools, myIds] = await Promise.all([
        window.WCCommunity.listQuestions({ kind: 'qa', schoolId: state.schoolFilter }),
        window.WCCommunity.listSchools().catch(() => []),
        window.WCCommunity.listMyQuestionIds ? window.WCCommunity.listMyQuestionIds().catch(() => []) : []
      ]);
      state.questions = (qs || []).filter(q => q.status === 'published' && (!q.kind || q.kind === 'qa') && !(q.tags || []).includes('校园生存手册'));
      state.schools = schools || [];
      state.myIds = new Set((myIds || []).map(String));
    } catch {}
    updateSchoolBanner();
  }

  /* WP8 切校即时感知条 */
  function updateSchoolBanner() {
    const banner = document.getElementById('forumSchoolBanner');
    if (!banner) return;
    if (!state.schoolFilter || state.schoolFilter === 'all') {
      banner.hidden = true;
      return;
    }
    const sObj = state.schools.find(s => s.id === state.schoolFilter);
    const sName = state.schoolFilter === 'general' ? '全国通用' : ((sObj && sObj.name) || '当前高校');
    const hbCount = (window.WCHandbookSeed && window.WCHandbookSeed.rows) ? window.WCHandbookSeed.rows.length : 247;
    const totalHere = state.questions.length;
    const pendingHere = state.questions.filter(q => !(q.answers && q.answers.length)).length;
    banner.hidden = false;
    banner.innerHTML = `<b>${esc(sName)}专属视图</b> · 通用生存手册 ${hbCount} 条 · 本校传承 ${totalHere} 篇 · 待帮新生 ${pendingHere} 条`;
  }

  function filteredAll() {
    let rows = state.questions.slice();
    if (state.pendingOnly) rows = rows.filter(q => !(q.answers && q.answers.length));
    return rows;
  }

  function postsOf(forum) {
    return filteredAll().filter(forum.test).sort((a, b) => {
      const sa = window.WCMetabolism ? window.WCMetabolism.getStatus(a).freshness : 1;
      const sb = window.WCMetabolism ? window.WCMetabolism.getStatus(b).freshness : 1;
      return Number(hasMedia(b)) - Number(hasMedia(a)) || (sb - sa) || (new Date(b.created_at) - new Date(a.created_at));
    });
  }

  function repliesOf(q) {
    return (q.answers || []).slice().sort((a, b) => Number(b.id === q.accepted_answer_id) - Number(a.id === q.accepted_answer_id) || Number(b.useful_count || 0) - Number(a.useful_count || 0));
  }

  function ensureFilterBar() {
    const slot = document.getElementById('forumSchoolPicker');
    if (slot && !filterPickerMounted && window.WCSchools) {
      filterPickerMounted = true;
      window.WCSchools.mountSchoolPicker(slot, {
        schools: state.schools,
        allowAll: true,
        allowCustom: false,
        value: state.schoolFilter,
        onChange: async val => {
          state.schoolFilter = val.id || 'all';
          await loadData();
          renderCurrent();
        }
      });
    }
    const modeTabs = document.getElementById('forumModeTabs');
    if (modeTabs && !modeTabs.dataset.wired) {
      modeTabs.dataset.wired = '1';
      modeTabs.querySelectorAll('[data-fmode]').forEach(btn => btn.addEventListener('click', () => {
        state.mode = btn.dataset.fmode;
        state.level = 'list';
        state.post = null;
        modeTabs.querySelectorAll('[data-fmode]').forEach(x => x.classList.toggle('on', x === btn));
        renderCurrent();
      }));
    }
    const pendingBtn = document.getElementById('forumPendingToggle');
    if (pendingBtn && !pendingBtn.dataset.wired) {
      pendingBtn.dataset.wired = '1';
      pendingBtn.addEventListener('click', () => {
        state.pendingOnly = !state.pendingOnly;
        pendingBtn.classList.toggle('on', state.pendingOnly);
        pendingBtn.setAttribute('aria-pressed', state.pendingOnly ? 'true' : 'false');
        renderCurrent();
      });
    }
    const quickBtn = document.getElementById('forumQuickNew');
    if (quickBtn && !quickBtn.dataset.wired) {
      quickBtn.dataset.wired = '1';
      quickBtn.addEventListener('click', () => {
        state.mode = 'boards';
        syncModeTabUI();
        if (!state.forum) state.forum = FORUMS[0];
        state.level = 'posts';
        state.composerOpen = true;
        renderPosts();
      });
    }
    const salvageBtn = document.getElementById('forumSalvageBtn');
    if (salvageBtn && !salvageBtn.dataset.wired) {
      salvageBtn.dataset.wired = '1';
      salvageBtn.addEventListener('click', () => {
        if (window.WCLiving) {
          window.WCLiving.openSalvageModal(async () => {
            await loadData();
            renderCurrent();
          });
        }
      });
    }
  }

  function syncModeTabUI() {
    document.querySelectorAll('#forumModeTabs [data-fmode]').forEach(x => x.classList.toggle('on', x.dataset.fmode === state.mode));
  }

  function wireMetabolismButtons(rootEl, itemLookup) {
    if (!rootEl || !window.WCMetabolism) return;
    rootEl.querySelectorAll('[data-wc-verify]').forEach(btn => btn.addEventListener('click', async e => {
      e.stopPropagation();
      const key = decodeURIComponent(btn.dataset.wcVerify || '');
      const item = itemLookup(key);
      if (!item) return;
      btn.disabled = true;
      await window.WCMetabolism.verifyFresh(item);
      notify('✓ 已确认「本届仍准确」，新鲜度已刷新 (+2 声望)');
      await loadData();
      renderCurrent();
    }));
    rootEl.querySelectorAll('[data-wc-stale]').forEach(btn => btn.addEventListener('click', async e => {
      e.stopPropagation();
      const key = decodeURIComponent(btn.dataset.wcStale || '');
      const item = itemLookup(key);
      if (!item) return;
      btn.disabled = true;
      await window.WCMetabolism.reportStale(item, '同学随手报告可能变化');
      notify('已送入「待核验队列」，感谢帮下一届及时排雷');
      await loadData();
      renderCurrent();
    }));
  }

  function postRowHtml(q) {
    const pics = mediaOfQuestion(q).length + (q.answers || []).reduce((n, a) => n + mediaOfAnswer(a).length, 0);
    const htag = heritageTagOf(q);
    const metaStrip = window.WCMetabolism ? window.WCMetabolism.badgeHtml(q, { actions: false }) : '';
    const vTxt = viewsText(q);
    return `<button class="forum-post" type="button" data-pid="${esc(q.id)}">
      <span class="p-main">
        <span class="p-title-row">
          ${gradeBadgeHtml(q)}
          <b>${esc(q.title)}</b>
          ${pics ? `<span class="forum-has-pic">含图(${pics})</span>` : ''}
          ${q.accepted_answer_id ? '<span class="pill solved">已沉淀</span>' : ''}
          ${htag ? `<span class="tag">${esc(htag)}</span>` : ''}
          ${demoTagHtml(q)}
          <span class="forum-school-tag">${esc(schoolLabel(q))}</span>
        </span>
        <i>${esc(q.author_name || '匿名同学')} · ${fmtTime(q.created_at)} · ${(q.answers || []).length} 条回复</i>
        ${metaStrip}
      </span>
      <span class="p-meta">${vTxt ? `<em>${vTxt}</em>` : ''}</span>
    </button>`;
  }

  /* ---------- 模式 1：6 大传承专区 + 精选图文指路 ---------- */
  function renderList() {
    const host = document.getElementById('forumBody'); if (!host) return;
    state.level = 'list';
    const visibleAll = filteredAll();
    const featured = visibleAll.filter(q => hasMedia(q)).slice(0, 3);
    const featuredHtml = featured.length ? `
      <section class="forum-featured-block">
        <div class="forum-sec-head">
          <h3>置顶图文指路与传承示范</h3>
          <span class="muted">点击直接看实拍/路线大图、保鲜时间戳与分步做法</span>
        </div>
        <div class="forum-posts">${featured.map(postRowHtml).join('')}</div>
      </section>` : '';

    const gridHtml = `<div class="forum-grid">${FORUMS.map(f => {
      const list = postsOf(f);
      const latest = list[0];
      const picCount = list.filter(hasMedia).length;
      return `<button class="forum-card" type="button" data-fid="${f.id}">
        <span class="board-glyph tone-${f.tone}" aria-hidden="true">${f.glyph}</span>
        <span class="f-info">
          <b>${esc(f.name)}</b>
          <i>${esc(f.desc)}</i>
          <em>${list.length} 篇传承${picCount ? ` · ${picCount} 篇含图` : ''}${latest ? ' · 更新 ' + fmtTime(latest.created_at) : ''}</em>
        </span>
        <span class="f-arrow" aria-hidden="true">›</span>
      </button>`;
    }).join('')}</div>`;

    host.innerHTML = featuredHtml + gridHtml;
    host.querySelectorAll('.forum-card').forEach(btn => {
      btn.addEventListener('click', () => {
        state.forum = FORUMS.find(f => f.id === btn.dataset.fid) || FORUMS[0];
        state.composerOpen = false;
        renderPosts();
      });
    });
    host.querySelectorAll('[data-pid]').forEach(btn => {
      btn.addEventListener('click', () => {
        const post = state.questions.find(q => String(q.id) === String(btn.dataset.pid));
        if (post) {
          state.forum = FORUMS.find(f => f.test(post)) || FORUMS[0];
          renderThread(post);
        }
      });
    });
  }

  /* ---------- 模式 2：WP1 待核验队列（知识新陈代谢工作台） ---------- */
  function renderReviewQueue() {
    const host = document.getElementById('forumBody'); if (!host) return;
    const hbRows = (window.WCHandbookSeed && Array.isArray(window.WCHandbookSeed.rows)) ? window.WCHandbookSeed.rows : [];
    const schedules = window.WCMetabolism ? window.WCMetabolism.listSchedules(state.schoolFilter) : [];
    const pool = state.questions.concat(schedules).concat(hbRows.slice(0, 60));
    const queue = window.WCMetabolism ? window.WCMetabolism.getReviewQueue(pool) : [];

    host.innerHTML = `<section class="crystal-panel review-queue-head" style="margin-top:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div>
          <h3 style="margin:0 0 4px">WP1 待核验队列（剩余 ${queue.length} 条待复核）</h3>
          <p class="muted" style="margin:0">临期、超期或被同学点过「报告过期/有误」的经验自动汇集于此；确认无误点「✓ 本届仍准确」立即刷新保鲜期并计入 +2 声望。</p>
        </div>
        <a class="btn ghost sm" href="transparency/" target="_blank" rel="noopener">查看公开透明账本 ↗</a>
      </div>
    </section>
    <div class="review-list" style="margin-top:12px;display:flex;flex-direction:column;gap:10px">
      ${queue.length ? queue.slice(0, 24).map(({ item }) => {
        const title = item.title || item.name || '未命名条目';
        const body = item.hours ? `${item.hours} · ${item.location || ''}` : String(item.body || '').slice(0, 110);
        return `<article class="forum-floor">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            ${gradeBadgeHtml(item)}
            <b>${esc(title)}</b>
          </div>
          <p class="muted" style="margin:0 0 8px">${esc(body)}</p>
          ${window.WCMetabolism.badgeHtml(item, { actions: true })}
        </article>`;
      }).join('') : '<div class="crystal-empty-card"><b>太棒了，当前待核验队列已清零</b><p class="muted">所有活跃经验均处于新鲜保质期内。</p></div>'}
    </div>`;

    wireMetabolismButtons(host, key => pool.find(x => String(x.id || x.title) === key));
  }

  /* ---------- 模式 3：WP1 校园服务时刻表（运营层首类落地实例） ---------- */
  function renderSchedules() {
    const host = document.getElementById('forumBody'); if (!host) return;
    const list = window.WCMetabolism ? window.WCMetabolism.listSchedules(state.schoolFilter) : [];
    host.innerHTML = `<section class="crystal-panel" style="margin-top:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div>
          <h3 style="margin:0 0 4px">校园服务时刻表（运营层 · 45 天动态保鲜）</h3>
          <p class="muted" style="margin:0">覆盖快递驿站、食堂、澡堂热水、校园巴士与图书馆；首页提问「快递几点关门」「食堂几点开饭」直接命中这里。</p>
        </div>
        <button class="btn primary sm" type="button" id="addScheduleToggle">＋ 录入本校时刻卡</button>
      </div>
      <div id="scheduleFormWrap" hidden style="margin-top:12px">
        <div class="inline-form" style="margin:0">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px">
            <select class="field" id="scCat">
              <option value="express">快递驿站</option>
              <option value="canteen">校园食堂</option>
              <option value="bath">澡堂热水</option>
              <option value="shuttle">校园巴士</option>
              <option value="library">图书馆/自习室</option>
              <option value="other">其他校园服务</option>
            </select>
            <input class="field" id="scName" placeholder="名称，如：东区菜鸟驿站" maxlength="40">
            <input class="field" id="scHours" placeholder="开放时间，如：09:00–20:30" maxlength="100">
            <input class="field" id="scLoc" placeholder="位置，如：北门商业街一层" maxlength="70">
          </div>
          <input class="field" id="scNote" placeholder="避坑补充（可选），如：19:30 后排队最少" maxlength="120" style="margin-top:8px">
          <div style="margin-top:8px;display:flex;gap:8px">
            <button class="btn primary sm" type="button" id="scSubmit">保存时刻卡</button>
            <button class="btn ghost sm" type="button" id="scCancel">取消</button>
          </div>
        </div>
      </div>
    </section>
    <div class="schedule-grid" style="margin-top:12px">
      ${list.map(s => `<article class="forum-floor schedule-card">
        <div class="schedule-card-head">
          <span class="tag">${esc(s.catLabel || '校园服务')}</span>
          <b>${esc(s.name)}</b>
          ${s.is_demo ? '<span class="demo-pill">演示种子</span>' : '<span class="pill solved">本校实录</span>'}
        </div>
        <p class="schedule-hours">${esc(s.hours)}</p>
        ${s.location ? `<p class="muted" style="margin:4px 0">地点：${esc(s.location)}</p>` : ''}
        ${s.note ? `<p class="muted" style="margin:4px 0 8px">提示：${esc(s.note)}</p>` : ''}
        ${window.WCMetabolism.badgeHtml(s, { actions: true })}
      </article>`).join('')}
    </div>`;

    const wrap = host.querySelector('#scheduleFormWrap');
    host.querySelector('#addScheduleToggle').addEventListener('click', () => { wrap.hidden = !wrap.hidden; });
    host.querySelector('#scCancel').addEventListener('click', () => { wrap.hidden = true; });
    host.querySelector('#scSubmit').addEventListener('click', () => {
      try {
        window.WCMetabolism.addSchedule({
          category: host.querySelector('#scCat').value,
          name: host.querySelector('#scName').value,
          hours: host.querySelector('#scHours').value,
          location: host.querySelector('#scLoc').value,
          note: host.querySelector('#scNote').value,
          school_id: state.schoolFilter !== 'all' && state.schoolFilter !== 'general' ? state.schoolFilter : null
        });
        notify('已录入校园服务时刻卡，首页提问即可直接命中');
        renderSchedules();
      } catch (e) { notify(e.message || '录入失败'); }
    });
    wireMetabolismButtons(host, key => list.find(x => String(x.id) === key));
  }

  /* ---------- 模式 4：WP3 毕业交接仪式（倒计时 + 三封信 + 传承人认领） ---------- */
  function renderGraduation() {
    const host = document.getElementById('forumBody'); if (!host || !window.WCLiving) return;
    const daysLeft = window.WCLiving.daysToGraduation();
    const letters = window.WCLiving.listGradLetters();
    const claimedCount = letters.filter(l => l.claimed_by_name).length;

    host.innerHTML = `<section class="crystal-panel grad-hero" style="margin-top:14px">
      <div class="grad-hero-top">
        <div>
          <span class="ev-grade grade-b">WP3 · 届别毕业交接仪式</span>
          <h3 style="margin:6px 0 4px">离校倒计时 ${daysLeft} 天 · 给下一届留下「三封信」</h3>
          <p class="muted" style="margin:0">把四年的学业避坑、生活锦囊和真实遗憾装进交接档案；学弟学妹点击「认领传承」即点亮双方永久传承人徽章。</p>
        </div>
        <div class="grad-kpis">
          <div><b>${letters.length}</b><span>交接档案</span></div>
          <div><b>${claimedCount}</b><span>已认领传承</span></div>
        </div>
      </div>
      <div style="margin-top:12px">
        <button class="btn primary sm" type="button" id="gradWriteToggle">写下我的「三封信」</button>
      </div>
      <div id="gradFormWrap" hidden style="margin-top:12px">
        <div class="inline-form" style="margin:0">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-bottom:8px">
            <input class="field" id="glCohort" value="2026届" placeholder="届别，如 2026届" maxlength="12">
            <input class="field" id="glAuthor" value="${esc((window.state && window.state.user && window.state.user.name) || '2026届毕业生')}" placeholder="署名或匿名称呼" maxlength="24">
          </div>
          <label class="muted">第一封信 · 学业与专业避坑</label>
          <textarea class="field" id="glStudy" rows="2" placeholder="哪门硬课一定要提前学？论文或求职最值得早做的准备是什么？"></textarea>
          <label class="muted" style="margin-top:6px;display:block">第二封信 · 校园生活锦囊</label>
          <textarea class="field" id="glLife" rows="2" placeholder="办事时间、食堂窗口、宿舍相处或省钱小窍门…"></textarea>
          <label class="muted" style="margin-top:6px;display:block">第三封信 · 我的遗憾（提醒下一届别重演）</label>
          <textarea class="field" id="glRegret" rows="2" placeholder="如果重来一次大一，你最想提醒自己的一件事…"></textarea>
          <div style="margin-top:10px;display:flex;gap:8px">
            <button class="btn primary sm" type="button" id="glSubmit">封存并发布到届别档案</button>
            <button class="btn ghost sm" type="button" id="glCancel">取消</button>
          </div>
        </div>
      </div>
    </section>
    <div class="grad-list" style="margin-top:12px;display:flex;flex-direction:column;gap:12px">
      ${letters.map(l => `<article class="forum-floor grad-letter-card">
        <header>
          <span class="fl-ava">${esc((l.cohort || '届').slice(0, 2))}</span>
          <b>${esc(l.author_name)}</b>
          <span class="forum-school-tag">${esc(l.school_name || '全国通用')}</span>
          ${l.claimed_by_name
            ? `<span class="pill solved" style="margin-left:auto">✦ 传承人徽章 · ${esc(l.claimed_by_name)} 已认领</span>`
            : `<button class="btn primary sm" style="margin-left:auto" type="button" data-claim-grad="${esc(l.id)}">认领传承 · 点亮徽章</button>`}
        </header>
        <div class="grad-tri-grid">
          <div class="grad-letter-col"><span>一 · 学业避坑</span><p>${esc(l.study || '—')}</p></div>
          <div class="grad-letter-col"><span>二 · 生活锦囊</span><p>${esc(l.life || '—')}</p></div>
          <div class="grad-letter-col"><span>三 · 真实遗憾</span><p>${esc(l.regret || '—')}</p></div>
        </div>
      </article>`).join('')}
    </div>`;

    const wrap = host.querySelector('#gradFormWrap');
    host.querySelector('#gradWriteToggle').addEventListener('click', () => { wrap.hidden = !wrap.hidden; });
    host.querySelector('#glCancel').addEventListener('click', () => { wrap.hidden = true; });
    host.querySelector('#glSubmit').addEventListener('click', () => {
      try {
        const mySchool = (window.WCSchools && window.WCSchools.getMySchool()) ? window.WCSchools.getMySchool().name : '全国通用';
        window.WCLiving.saveGradLetter({
          cohort: host.querySelector('#glCohort').value,
          author_name: host.querySelector('#glAuthor').value,
          school_name: mySchool,
          study: host.querySelector('#glStudy').value,
          life: host.querySelector('#glLife').value,
          regret: host.querySelector('#glRegret').value
        });
        notify('✦ 你的毕业「三封信」已归档，静候下一届学弟学妹认领');
        renderGraduation();
      } catch (e) { notify(e.message || '保存失败'); }
    });
    host.querySelectorAll('[data-claim-grad]').forEach(btn => btn.addEventListener('click', () => {
      const claimer = (window.state && window.state.user && window.state.user.name) || '新一代校园传承同学';
      window.WCLiving.claimGradLetter(btn.dataset.claimGrad, claimer);
      notify('✦ 认领成功！你与学长已点亮永久「传承人徽章」');
      renderGraduation();
    }));
  }

  /* ---------- 第二层：某传承专区内的帖子列表 + 图文发帖 ---------- */
  function renderPosts() {
    const host = document.getElementById('forumBody'); if (!host) return;
    state.level = 'posts';
    const f = state.forum || FORUMS[0];
    const list = postsOf(f);
    const presetTag = state.presetTag || f.defaultTag || '在校生经验';
    const composerHtml = state.composerOpen ? `
      <div class="inline-form forum-composer">
        <div class="fc-head"><b>在「${esc(f.name)}」留下经验或发起提问</b><span class="muted">最多附 3 张图，支持点「标路线」在图上画箭头和编号地标</span></div>
        <label for="fcSchool">所属高校（支持全国 130 所高校快搜，也可自定义添加）</label>
        <div id="fcSchoolSlot"></div>
        <label for="fcTag">传承类型标签</label>
        <select class="field" id="fcTag">
          ${['学长指路图', '在校生经验', '毕业生留存', '教师寄语', '新生求助'].map(t => `<option value="${t}"${t === presetTag ? ' selected' : ''}>${t}</option>`).join('')}
        </select>
        <label for="fcDecay">知识腐朽保鲜类别（WP1 新陈代谢）</label>
        <select class="field" id="fcDecay">
          <option value="annual">年度层（180天 · 选课/奖学金/转专业/办事规则）</option>
          <option value="operational">运营层（45天 · 快递/食堂/窗口时间/插座实拍）</option>
          <option value="cohort">届别层（270天 · 报到动线/毕业清单）</option>
          <option value="permanent">永久层（365天 · 学习方法/沟通经验）</option>
        </select>
        <label for="fcTitle">标题（至少 5 字）</label>
        <input class="field" id="fcTitle" placeholder="例如：行政楼二楼教务处盖章实拍路线 / 图书馆插座分布图" maxlength="80">
        <label for="fcBody">正文说明（至少 10 字；提交前自动脱敏手机号/学号）</label>
        <textarea class="field" id="fcBody" rows="4" placeholder="写清适用年级、具体地点、开放时间或踩过的坑…"></textarea>
        <label>实拍图 / 校园指路图（可选，最多 3 张；传图后点「标路线」可画箭头和编号 ①②③）</label>
        <div id="fcMediaSlot"></div>
        <div class="st-anon-row">
          <label><input type="radio" name="fcAnon" value="anon" checked> 匿名发表（公开层零身份，声望仍计入账号）</label>
          <label><input type="radio" name="fcAnon" value="named"> 署名发表（展示社区昵称）</label>
        </div>
        <div class="row">
          <button class="btn primary sm" id="fcSubmit" type="button">发布到传承馆</button>
          <button class="btn ghost sm" id="fcCancel" type="button">收起</button>
        </div>
      </div>` : '';

    const rowsHtml = list.length ? list.map(postRowHtml).join('') : `<div class="crystal-empty-card"><b>该专区在当前筛选下还没有帖子</b><p class="muted">点右上角「发一条图文经验」留下你的第一份校园传承吧。</p></div>`;

    host.innerHTML = `<div class="forum-crumb">
      <button type="button" id="forumBack">‹ 全部传承专区</button>
      <span class="board-glyph sm tone-${f.tone}" aria-hidden="true">${f.glyph}</span>
      <b>${esc(f.name)}</b>
      <span>${list.length} 篇</span>
      <button type="button" class="btn primary sm forum-new-btn" id="forumOpenNew">${state.composerOpen ? '收起表单' : '＋ 发一条图文经验'}</button>
    </div>${composerHtml}<div class="forum-posts">${rowsHtml}</div>`;

    host.querySelector('#forumBack').addEventListener('click', () => { state.composerOpen = false; renderList(); });
    host.querySelector('#forumOpenNew').addEventListener('click', () => { state.composerOpen = !state.composerOpen; renderPosts(); });

    if (state.composerOpen) {
      const schoolPicker = window.WCSchools ? window.WCSchools.mountSchoolPicker(host.querySelector('#fcSchoolSlot'), { schools: state.schools }) : null;
      const mediaPicker = window.WCMedia ? window.WCMedia.mountPicker(host.querySelector('#fcMediaSlot'), { max: 3, label: '＋ 传校园实拍 / 指路图', caption: '传承附图' }) : null;
      host.querySelector('#fcCancel').addEventListener('click', () => { state.composerOpen = false; renderPosts(); });
      host.querySelector('#fcSubmit').addEventListener('click', async () => {
        const title = host.querySelector('#fcTitle').value.trim();
        const body = host.querySelector('#fcBody').value.trim();
        const htag = host.querySelector('#fcTag').value;
        const decayType = host.querySelector('#fcDecay').value;
        const isAnon = (host.querySelector('input[name="fcAnon"]:checked') || {}).value !== 'named';
        if (title.length < 5) { notify('标题至少 5 个字'); return; }
        if (body.length < 10) { notify('正文至少 10 个字'); return; }
        let commitRate = null;
        try { if (window.WCLiving) commitRate = window.WCLiving.checkPostGuard(title); }
        catch (err) { notify(err.message); return; }
        const chosenSchool = schoolPicker ? schoolPicker.getValue() : { id: '', name: '全国通用' };
        const mediaUrls = mediaPicker ? mediaPicker.getImages() : [];
        const btn = host.querySelector('#fcSubmit'); btn.disabled = true; btn.textContent = '发布中…';
        try {
          const tags = [htag];
          if (f.id === 'maps' || mediaUrls.length) tags.push('校园指路');
          const created = await window.WCCommunity.createQuestion({
            title,
            body,
            track: f.track || 'life',
            tags,
            school_id: chosenSchool.id || null,
            decay_type: decayType,
            trust_grade: 'C',
            is_anonymous: isAnon,
            media_urls: mediaUrls,
            cover_data_url: mediaUrls[0] || null
          });
          if (commitRate) commitRate();
          state.composerOpen = false;
          state.presetTag = '';
          notify('已发布到「论坛 · 经验传承馆」');
          await loadData();
          const fresh = state.questions.find(q => String(q.id) === String(created && created.id));
          if (fresh) renderThread(fresh); else renderPosts();
        } catch (err) {
          notify('发布失败：' + ((err && err.message) || err));
          btn.disabled = false; btn.textContent = '发布到传承馆';
        }
      });
    }

    host.querySelectorAll('.forum-post').forEach(btn => {
      btn.addEventListener('click', () => {
        const post = state.questions.find(q => String(q.id) === String(btn.dataset.pid));
        if (post) renderThread(post);
      });
    });
  }

  /* ---------- 第三层：楼层详情（新鲜度核验 + 过期遮罩 + 多图灯箱 + 举报 + 带图回复） ---------- */
  async function renderThread(post) {
    const host = document.getElementById('forumBody'); if (!host) return;
    state.level = 'thread';
    state.post = post;
    let detail = post;
    try {
      if (window.WCCommunity && window.WCCommunity.getQuestion && post.id) {
        const latest = await window.WCCommunity.getQuestion(post.id);
        if (latest) detail = latest;
        if (window.WCCommunity.incrementView) window.WCCommunity.incrementView(post.id).catch(() => {});
      }
    } catch {}

    const replies = repliesOf(detail);
    const isMine = state.myIds.has(String(detail.id));
    const opMedia = mediaOfQuestion(detail);
    const htag = heritageTagOf(detail);
    const metaStatus = window.WCMetabolism ? window.WCMetabolism.getStatus(detail) : null;
    const votedList = await Promise.all(replies.map(r => (window.WCCommunity && window.WCCommunity.hasVoted) ? window.WCCommunity.hasVoted('answer', r.id).catch(() => false) : false));

    const floorsHtml = replies.map((r, i) => {
      const isAcc = detail.accepted_answer_id && String(r.id) === String(detail.accepted_answer_id);
      const rMedia = mediaOfAnswer(r);
      return `<article class="forum-floor${isAcc ? ' is-accepted' : ''}">
        <header>
          <span class="fl-ava">${esc((r.author_name || '答').slice(0, 1))}</span>
          <b>${esc(r.author_name || '校园答主')}</b>
          <i>${i + 1} 楼 · ${fmtTime(r.created_at)}</i>
          ${isAcc ? '<span class="pill solved" style="margin-left:auto">✦ 已采纳 · 已沉淀词条</span>' : ''}
        </header>
        <p class="fl-summary">${esc(r.summary || '')}</p>
        ${(r.steps || []).map((s, j) => `<p class="fl-step">${j + 1}. ${esc(s)}</p>`).join('')}
        ${r.evidence ? `<p class="muted" style="margin-top:8px;font-size:12px">适用边界 / 依据：${esc(r.evidence)}</p>` : ''}
        ${window.WCMedia ? window.WCMedia.galleryHtml(rMedia, `${r.author_name || '学长'} 的指路/实拍附图`) : ''}
        <div class="xc-actions" style="margin-top:10px">
          <button class="useful${votedList[i] ? ' on' : ''}" type="button" data-fvote="${esc(r.id)}">有用 <span>${Number(r.useful_count || 0)}</span></button>
          ${isMine && !isAcc ? `<button class="btn ghost sm accept-btn" type="button" data-faccept="${esc(r.id)}">✦ 采纳沉淀</button>` : ''}
          <button class="btn ghost sm" type="button" data-freport-a="${esc(r.id)}">举报</button>
        </div>
      </article>`;
    }).join('');

    const opBodyHtml = (metaStatus && metaStatus.needsMask)
      ? `<div class="stale-mask-box"><b>该条经验已严重超期或被同学报告可能变化</b><p class="muted">我们保留原文不做删除，参考前请务必核对本校最新通知。</p><button type="button" class="btn ghost sm" id="revealStaleBody">展开原文查看</button><p class="fl-body" id="maskedOpBody" hidden style="margin-top:8px">${esc(detail.body || '')}</p></div>`
      : `<p class="fl-body">${esc(detail.body || '')}</p>`;

    host.innerHTML = `<div class="forum-crumb">
      <button type="button" id="forumBackList">‹ 全部专区</button>
      <button type="button" id="forumBackBoard">‹ ${esc((state.forum && state.forum.name) || '传承专区')}</button>
      <b>${esc(detail.title)}</b>
      <span>${replies.length} 条经验回复</span>
    </div>
    <div class="forum-thread">
      <article class="forum-floor floor-op">
        <header>
          <span class="fl-ava">${esc((detail.author_name || '匿').slice(0, 1))}</span>
          <b>${esc(detail.author_name || '匿名同学')}</b>
          <i>楼主 · ${fmtTime(detail.created_at)}</i>
          ${gradeBadgeHtml(detail)}
          <span class="forum-school-tag">${esc(schoolLabel(detail))}</span>
          ${htag ? `<span class="tag">${esc(htag)}</span>` : ''}
          ${demoTagHtml(detail)}
          ${detail.accepted_answer_id ? '<span class="pill solved" style="margin-left:auto">✦ 已采纳沉淀进知识库</span>' : ''}
        </header>
        ${opBodyHtml}
        ${window.WCMedia ? window.WCMedia.galleryHtml(opMedia, detail.title) : ''}
        <div style="margin-top:12px">
          ${window.WCMetabolism ? window.WCMetabolism.badgeHtml(detail, { actions: true }) : ''}
        </div>
        <div class="xc-actions" style="margin-top:8px">
          <button class="btn ghost sm" type="button" id="forumReportOp">举报内容</button>
        </div>
      </article>
      ${floorsHtml || '<div class="forum-empty-line">还没有学长学姐来回复。欢迎在下方写下你的实操步骤，并附上实拍或手绘指路图！</div>'}
      <div class="inline-form forum-reply-form">
        <label for="frSummary">补充一条经验或实景指路回复（至少 10 字）</label>
        <input class="field" id="frSummary" placeholder="一句话概括最省时间的做法（至少 10 字）…" maxlength="200">
        <label for="frSteps" style="margin-top:8px">分步指南（每行一步，选填）</label>
        <textarea class="field" id="frSteps" rows="3" placeholder="1. 从东门进校直行 120 米…&#10;2. 一楼右侧自助机先打印…&#10;3. 二楼 204 窗口盖章（避开午休）"></textarea>
        <label style="margin-top:8px">附实拍 / 指路标注图（最多 3 张；传图后点「标路线」可画暖橙箭头和地标 ①②③）</label>
        <div id="frMediaSlot"></div>
        <div class="row" style="margin-top:10px">
          <button class="btn primary sm" id="frSubmit" type="button">发布带图回复</button>
          <span class="muted">署名展示用于累计社区传承声望</span>
        </div>
      </div>
    </div>`;

    if (window.WCMedia) window.WCMedia.wireGalleries(host);
    const replyPicker = window.WCMedia ? window.WCMedia.mountPicker(host.querySelector('#frMediaSlot'), { max: 3, label: '＋ 附实拍 / 指路图', caption: '回复指路图' }) : null;
    wireMetabolismButtons(host, () => detail);

    const revBtn = host.querySelector('#revealStaleBody');
    if (revBtn) revBtn.addEventListener('click', () => { const b = host.querySelector('#maskedOpBody'); if (b) b.hidden = false; revBtn.remove(); });

    host.querySelector('#forumBackList').addEventListener('click', renderList);
    host.querySelector('#forumBackBoard').addEventListener('click', renderPosts);
    host.querySelector('#forumReportOp').addEventListener('click', async () => {
      const reason = prompt('请简述举报原因（如：包含隐私、测试垃圾帖、虚假信息）：', '内容与事实不符或需要审核');
      if (!reason) return;
      try {
        await window.WCCommunity.reportContent('question', detail.id, reason);
        notify('已提交举报，进入「我的档案 → 社区审核队列」处理');
      } catch (e) { notify((e && e.message) || '举报提交失败'); }
    });
    host.querySelectorAll('[data-freport-a]').forEach(btn => btn.addEventListener('click', async () => {
      const reason = prompt('请简述举报该回复的原因：', '回复包含错误信息或广告');
      if (!reason) return;
      try {
        await window.WCCommunity.reportContent('answer', btn.dataset.freportA, reason);
        notify('已提交回复举报至审核队列');
      } catch (e) { notify((e && e.message) || '举报提交失败'); }
    }));

    host.querySelectorAll('[data-fvote]').forEach(btn => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const res = await window.WCCommunity.toggleVote('answer', btn.dataset.fvote);
        btn.classList.toggle('on', !!res.voted);
        btn.querySelector('span').textContent = String(res.useful_count ?? 0);
        notify(res.voted ? '已点赞「有用」' : '已取消点赞');
      } catch (err) { notify((err && err.message) || '投票失败'); }
      finally { btn.disabled = false; }
    }));

    host.querySelectorAll('[data-faccept]').forEach(btn => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await window.WCCommunity.acceptAnswer(detail.id, btn.dataset.faccept);
        notify('✦ 已采纳并沉淀进全站知识库');
        await loadData();
        renderThread(detail);
      } catch (err) { notify((err && err.message) || '采纳失败'); btn.disabled = false; }
    }));

    host.querySelector('#frSubmit').addEventListener('click', async () => {
      const summary = host.querySelector('#frSummary').value.trim();
      const stepsRaw = host.querySelector('#frSteps').value.trim();
      if (summary.length < 10) { notify('回复核心做法请至少写 10 个字'); return; }
      const mediaUrls = replyPicker ? replyPicker.getImages() : [];
      const steps = stepsRaw ? stepsRaw.split(/\n+/).map(x => x.trim()).filter(Boolean) : [summary];
      const btn = host.querySelector('#frSubmit'); btn.disabled = true; btn.textContent = '发布中…';
      try {
        await window.WCCommunity.createAnswer(detail.id, {
          summary,
          steps,
          evidence: mediaUrls.length ? '学长实拍/指路附图回复，具体以本校现场为准' : '校园传承回复，具体以本校通知为准',
          media_urls: mediaUrls
        });
        notify('经验回复已发布');
        await loadData();
        renderThread(detail);
      } catch (err) {
        notify('回复失败：' + ((err && err.message) || err));
        btn.disabled = false; btn.textContent = '发布带图回复';
      }
    });
  }

  function renderCurrent() {
    syncModeTabUI();
    if (state.mode === 'review') { renderReviewQueue(); return; }
    if (state.mode === 'schedules') { renderSchedules(); return; }
    if (state.mode === 'graduation') { renderGraduation(); return; }
    if (state.level === 'thread' && state.post) { renderThread(state.post); return; }
    if (state.level === 'posts' && state.forum) { renderPosts(); return; }
    renderList();
  }

  async function renderForum() {
    await loadData();
    ensureFilterBar();
    renderCurrent();
  }

  window.openForumComposer = async function (forumId, presetTag) {
    if (typeof window.switchView === 'function') window.switchView('forum');
    state.mode = 'boards';
    await loadData();
    ensureFilterBar();
    state.forum = FORUMS.find(f => f.id === forumId) || FORUMS[0];
    state.presetTag = presetTag || state.forum.defaultTag || '';
    state.composerOpen = true;
    renderPosts();
  };

  window.openForumMode = async function (mode) {
    if (typeof window.switchView === 'function') window.switchView('forum');
    state.mode = ['boards', 'review', 'schedules', 'graduation'].includes(mode) ? mode : 'boards';
    state.level = 'list';
    await loadData();
    ensureFilterBar();
    renderCurrent();
  };

  window.openForumPostById = async function (id) {
    if (typeof window.switchView === 'function') window.switchView('forum');
    state.mode = 'boards';
    await loadData();
    ensureFilterBar();
    const target = state.questions.find(q => String(q.id) === String(id));
    if (target) {
      state.forum = FORUMS.find(f => f.test(target)) || FORUMS[0];
      renderThread(target);
    } else {
      renderList();
    }
  };

  window.renderForum = renderForum;
})();
