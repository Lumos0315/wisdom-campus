/* =====================================================================
   WisdomCampus v7.0 · WP2 证据树与 A/B/C/D 信任等级系统（M2）
   核心能力：
   1. 四级证据体系：
      - A 级：官方文件 / 正式渠道条款（18 类正式指引或含官方文件来源）
      - B 级：多人核对沉淀（采纳答案或 ≥2 人「本届仍准确」核验 / 手册多源交叉）
      - C 级：单人真实经验（社区未多人复核的单条经验/打捞入库草稿）
      - D 级：AI 通用建议（未命中本校/手册依据，首句强制示弱并前置「找真人帮我看」）
   2. 逐步挂级与证据侧栏：点开任意一步的 A–D 徽标，右侧展开完整证据链
      （文件条款 / 来源出处 / 确认人届别徽章 / 最近核验时间）；
   3. 冲突显式化：当多条候选经验出现时间/口径分歧，并排展示并挂「待本校学生裁决」；
   4. 手动正循环：「✦ 这解决了 → 一键沉淀为经验帖」预填结构化经验卡并署名「整理：昵称 · AI 辅助」，
      发布后立即回流知识库，下次提问可直接检索命中！
   ===================================================================== */
(function (root) {
  'use strict';

  const CONFLICT_VOTE_KEY = 'wc-conflict-votes-v7';

  const GRADES = {
    A: { grade: 'A', name: 'A 级 · 官方文件/正式渠道', short: 'A 官方渠道', tone: 'grade-a', desc: '可追溯至高校官方渠道、正式制度或教育部/权威平台条款。' },
    B: { grade: 'B', name: 'B 级 · 多人核对沉淀', short: 'B 多人核对', tone: 'grade-b', desc: '经社区采纳、手册整理或 ≥2 位同校同学点击「本届仍准确」核验。' },
    C: { grade: 'C', name: 'C 级 · 单人经验参考', short: 'C 单人经验', tone: 'grade-c', desc: '来自单条真实同学经验或群聊打捞，尚未多人交叉核验。' },
    D: { grade: 'D', name: 'D 级 · AI 通用建议', short: 'D AI通用', tone: 'grade-d', desc: '未命中本校专属条目；你的学校实际细则可能有出入，建议找同校真人确认。' }
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* 判定单条资料/候选的 A-D 信任等级 */
  function gradeOfSource(doc) {
    if (!doc) return GRADES.D;
    if (doc.trust_grade && GRADES[doc.trust_grade]) return GRADES[doc.trust_grade];
    if (doc.guide) return GRADES.A;
    const row = doc.row || doc;
    const body = String(row.body || row.evidence || row.source_citation || '');
    const tags = Array.isArray(row.tags) ? row.tags : [];
    const meta = root.WCMetabolism ? root.WCMetabolism.getStatus(row) : null;
    if (/教育部|教务处|学生处|学信网|官方通知|正式渠道|国标|管理办法/.test(body) || tags.includes('官方文件')) {
      return GRADES.A;
    }
    if (row.accepted_answer_id || (meta && meta.verifiedCount >= 2) || tags.includes('校园生存手册')) {
      return GRADES.B;
    }
    if (doc.plaza || row.id) return GRADES.C;
    return GRADES.D;
  }

  /* 为 AI 草稿的每一步计算对应的 A/B/C/D 等级与可追溯证据链 */
  function evaluateStep(step, basisDocs, index) {
    const docs = Array.isArray(basisDocs) ? basisDocs : [];
    const stepText = `${(step && step.title) || ''} ${(step && step.detail) || ''} ${(step && step.where) || ''}`.toLowerCase();
    // 若模型已输出 step.grade，仍需经过本地证据校验（防止 AI 虚报 A 级！）
    let bestDoc = null;
    let bestOverlap = 0;
    docs.forEach(d => {
      const hay = `${d.title || ''} ${d.body || ''} ${d.who || ''} ${d.source || ''} ${(d.steps || []).join(' ')}`.toLowerCase();
      const words = stepText.replace(/[^\u4e00-\u9fa5a-z0-9]/g, ' ').split(/\s+/).filter(w => w.length >= 2);
      let hits = 0;
      words.forEach(w => { if (hay.includes(w)) hits += 1; });
      if (hits > bestOverlap) { bestOverlap = hits; bestDoc = d; }
    });

    if (!bestDoc && docs.length && index === 0) bestDoc = docs[0];

    if (bestDoc && bestOverlap >= 1) {
      const g = gradeOfSource(bestDoc);
      const st = root.WCMetabolism ? root.WCMetabolism.getStatus(bestDoc.row || bestDoc) : null;
      return {
        ...g,
        matched: true,
        citationTitle: bestDoc.title || '站内依据',
        citationDetail: bestDoc.source || bestDoc.who || bestDoc.boundary || (bestDoc.body ? String(bestDoc.body).slice(0, 120) : '站内手册/社区经验条目'),
        cohort: (st && st.verifierCohort) || (bestDoc.plaza ? '同校同学' : '手册整理组'),
        verifiedText: st ? st.ageText : '近期整理',
        verifiedCount: st ? st.verifiedCount : 0,
        decayLabel: st ? st.decayLabel : '年度层'
      };
    }

    return {
      ...GRADES.D,
      matched: false,
      citationTitle: '未命中本校专属文件或经验',
      citationDetail: '该步骤为 AI 根据通用高校经验补充的参考思路，未在当前学校知识库找到对应条款。',
      cohort: 'AI 通用推理',
      verifiedText: '待本校同学核验',
      verifiedCount: 0,
      decayLabel: '通用参考'
    };
  }

  /* 判定整条 AI 草稿是否属于 D 级示弱场景 */
  function isWeakDraft(stepEvals, basisDocs) {
    const docs = Array.isArray(basisDocs) ? basisDocs : [];
    const evals = Array.isArray(stepEvals) ? stepEvals : [];
    if (!docs.length) return true;
    if (!evals.length) return true;
    const grounded = evals.filter(e => e.grade !== 'D').length;
    return grounded === 0;
  }

  /* 冲突检测：检查候选经验中是否对同一问题存在不同时间/数字/渠道口径 */
  function detectConflict(cands) {
    const list = (Array.isArray(cands) ? cands : []).filter(c => c && (c.row || c.body)).slice(0, 4);
    if (list.length < 2) return null;
    const numsOf = c => {
      const txt = `${c.title || ''} ${(c.row && c.row.body) || ''} ${c.body || ''}`;
      return Array.from(new Set((txt.match(/\d+\s*(?:天|周|月|元|分|学分|点|小时|%|级)/g) || []).slice(0, 4)));
    };
    const a = list[0], b = list[1];
    const na = numsOf(a), nb = numsOf(b);
    if (na.length && nb.length && na.join(',') !== nb.join(',')) {
      return {
        id: `conflict-${encodeURIComponent(String(a.title || 'a').slice(0, 20))}-${encodeURIComponent(String(b.title || 'b').slice(0, 20))}`,
        left: { title: a.title || '经验 A', grade: gradeOfSource(a).grade, cue: na.join(' / '), excerpt: String((a.row && a.row.body) || a.body || '').slice(0, 90) },
        right: { title: b.title || '经验 B', grade: gradeOfSource(b).grade, cue: nb.join(' / '), excerpt: String((b.row && b.row.body) || b.body || '').slice(0, 90) }
      };
    }
    return null;
  }

  function renderConflictHtml(conflict) {
    if (!conflict) return '';
    let votes = {};
    try { votes = JSON.parse(localStorage.getItem(CONFLICT_VOTE_KEY) || '{}'); } catch {}
    const v = votes[conflict.id] || { left: 0, right: 0, picked: '' };
    return `<section class="wc-conflict-box" data-conflict-id="${esc(conflict.id)}">
      <header class="wc-conflict-head">
        <strong>发现口径差异 · 待本校学生裁决</strong>
        <span class="muted">不同来源的时间/细则不一致，已并排呈现不隐藏</span>
      </header>
      <div class="wc-conflict-cols">
        <div class="wc-conflict-col${v.picked === 'left' ? ' picked' : ''}">
          <div class="wc-conflict-top"><span class="ev-grade grade-${conflict.left.grade.toLowerCase()}">${conflict.left.grade}级</span><b>${esc(conflict.left.title)}</b></div>
          <p class="wc-conflict-cue">关键口径：${esc(conflict.left.cue)}</p>
          <p class="muted">${esc(conflict.left.excerpt)}…</p>
          <button type="button" class="btn ghost sm" data-cvote="left">本校更接近这条 (${v.left})</button>
        </div>
        <div class="wc-conflict-col${v.picked === 'right' ? ' picked' : ''}">
          <div class="wc-conflict-top"><span class="ev-grade grade-${conflict.right.grade.toLowerCase()}">${conflict.right.grade}级</span><b>${esc(conflict.right.title)}</b></div>
          <p class="wc-conflict-cue">关键口径：${esc(conflict.right.cue)}</p>
          <p class="muted">${esc(conflict.right.excerpt)}…</p>
          <button type="button" class="btn ghost sm" data-cvote="right">本校更接近这条 (${v.right})</button>
        </div>
      </div>
    </section>`;
  }

  function wireConflict(container) {
    if (!container) return;
    container.querySelectorAll('.wc-conflict-box').forEach(box => {
      const cid = box.dataset.conflictId;
      box.querySelectorAll('[data-cvote]').forEach(btn => btn.addEventListener('click', () => {
        let votes = {};
        try { votes = JSON.parse(localStorage.getItem(CONFLICT_VOTE_KEY) || '{}'); } catch {}
        const cur = votes[cid] || { left: 0, right: 0, picked: '' };
        const side = btn.dataset.cvote;
        if (cur.picked === side) return;
        if (cur.picked) cur[cur.picked] = Math.max(0, cur[cur.picked] - 1);
        cur[side] = (cur[side] || 0) + 1;
        cur.picked = side;
        votes[cid] = cur;
        try { localStorage.setItem(CONFLICT_VOTE_KEY, JSON.stringify(votes)); } catch {}
        box.querySelectorAll('.wc-conflict-col').forEach((col, i) => col.classList.toggle('picked', (i === 0 ? 'left' : 'right') === side));
        const bL = box.querySelector('[data-cvote="left"]');
        const bR = box.querySelector('[data-cvote="right"]');
        if (bL) bL.textContent = `本校更接近这条 (${cur.left})`;
        if (bR) bR.textContent = `本校更接近这条 (${cur.right})`;
        if (typeof root.toast === 'function') root.toast('已记录你的本校裁决，感谢帮后来同学避坑');
      }));
    });
  }

  /* 展开证据链弹窗 / 侧栏：点击任意 A/B/C/D 徽标立即可查完整溯源 */
  function openInspector(evInfo, stepTitle) {
    const old = document.querySelector('dialog.wc-evidence-dialog');
    if (old) { try { old.close(); } catch {} old.remove(); }
    const g = GRADES[evInfo && evInfo.grade] || GRADES.D;
    const dialog = document.createElement('dialog');
    dialog.className = 'wc-evidence-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-label', '步骤证据链详情');
    dialog.innerHTML = `<div class="ev-drawer-shell">
      <div class="ev-drawer-head">
        <div>
          <span class="ev-grade ${g.tone}">${esc(g.name)}</span>
          <h1>${esc(stepTitle || '步骤溯源依据')}</h1>
        </div>
        <button class="xhs-close" style="position:static" type="button" id="evClose" aria-label="关闭证据链">✕</button>
      </div>
      <p class="muted" style="margin:0 0 12px">${esc(g.desc)}</p>
      <div class="ev-chain-list">
        <div class="ev-chain-row"><span>文件 / 来源条款</span><b>${esc((evInfo && evInfo.citationTitle) || '暂无直接条款')}</b><p>${esc((evInfo && evInfo.citationDetail) || '')}</p></div>
        <div class="ev-chain-row"><span>确认人届别徽章</span><b>${esc((evInfo && evInfo.cohort) || '匿名自愿挂载')}</b><p>仅展示自愿标注的届别或角色，不公开真实姓名与学号。</p></div>
        <div class="ev-chain-row"><span>新陈代谢状态</span><b>${esc((evInfo && evInfo.decayLabel) || '年度层')} · ${esc((evInfo && evInfo.verifiedText) || '待核验')}</b><p>累计确认次数：${Number((evInfo && evInfo.verifiedCount) || 0)} 次</p></div>
      </div>
      <div class="ev-drawer-foot">
        <button class="btn primary sm" type="button" id="evDone">看明白了</button>
      </div>
    </div>`;
    document.body.appendChild(dialog);
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    }
    dialog.querySelector('#evClose').addEventListener('click', () => dialog.close());
    dialog.querySelector('#evDone').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  /* 手动正循环：「这解决了 → 一键沉淀为经验帖」 */
  function openSettleModal({ question, reply, refs = [], onSettled }) {
    const old = document.querySelector('dialog.wc-settle-dialog');
    if (old) { try { old.close(); } catch {} old.remove(); }
    const userNick = (root.state && root.state.user && root.state.user.name) || '热心同学';
    const stepsText = ((reply && reply.steps) || []).map((s, i) => `${i + 1}. ${s.title || ''}：${s.detail || ''}${s.where ? `（地点/找谁：${s.where}）` : ''}`).join('\n');
    const summaryText = ((reply && reply.opening) || '').trim();
    const refText = refs.length ? `参考来源：${refs.slice(0, 3).join('、')}` : '基于通用思路整理，欢迎本校同学核验补充';
    const bodyDefault = `${summaryText}\n\n【实操步骤】\n${stepsText || '1. 按校内最新通知核对材料与窗口时间'}\n\n【适用边界与出处】\n${(reply && reply.boundary) || '以本校最新通知为准'}；${refText}\n整理：${userNick} · AI 辅助`;

    const dialog = document.createElement('dialog');
    dialog.className = 'wc-settle-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-label', '一键沉淀为经验帖');
    dialog.innerHTML = `<div class="ev-drawer-shell settle-shell">
      <div class="ev-drawer-head">
        <div>
          <span class="ev-grade grade-b">✦ 知识正循环 · 一键沉淀</span>
          <h1>把这次解决过程留给下一届</h1>
        </div>
        <button class="xhs-close" style="position:static" type="button" id="stClose" aria-label="关闭">✕</button>
      </div>
      <p class="muted" style="margin:0 0 10px">发布后立刻进入社区知识库，下一次同学问到同类问题可直接检索命中；默认先脱敏个人信息。</p>
      <label class="muted" for="stTitle">经验标题（至少 5 字）</label>
      <input class="field" id="stTitle" maxlength="80" value="${esc(String(question || '').slice(0, 72))}">
      <label class="muted" style="margin-top:8px;display:block">适用高校</label>
      <div id="stSchoolSlot"></div>
      <label class="muted" for="stBody" style="margin-top:8px;display:block">结构化经验正文（可自由修改，将署名「整理：${esc(userNick)} · AI 辅助」）</label>
      <textarea class="field" id="stBody" rows="7" maxlength="2000">${esc(bodyDefault)}</textarea>
      <div class="st-anon-row">
        <label><input type="radio" name="stAnon" value="anon" checked> 匿名发表（公开层零身份，声望仍计入账号）</label>
        <label><input type="radio" name="stAnon" value="named"> 署名发表（展示昵称「${esc(userNick)}」）</label>
      </div>
      <div class="ev-drawer-foot">
        <button class="btn ghost sm" type="button" id="stCancel">取消</button>
        <button class="btn primary sm" type="button" id="stSubmit">确认沉淀进知识库</button>
      </div>
    </div>`;
    document.body.appendChild(dialog);
    const schoolPicker = root.WCSchools ? root.WCSchools.mountSchoolPicker(dialog.querySelector('#stSchoolSlot'), { schools: root.SCHOOLS || [] }) : null;
    dialog.querySelector('#stClose').addEventListener('click', () => dialog.close());
    dialog.querySelector('#stCancel').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    dialog.querySelector('#stSubmit').addEventListener('click', async () => {
      const title = dialog.querySelector('#stTitle').value.trim();
      const body = dialog.querySelector('#stBody').value.trim();
      const isAnon = (dialog.querySelector('input[name="stAnon"]:checked') || {}).value !== 'named';
      if (title.length < 5) { if (root.toast) root.toast('标题至少 5 个字'); return; }
      if (body.length < 15) { if (root.toast) root.toast('内容至少 15 个字'); return; }
      const btn = dialog.querySelector('#stSubmit');
      btn.disabled = true; btn.textContent = '沉淀中…';
      try {
        if (!root.WCCommunity) throw new Error('社区模块未就绪');
        const chosen = schoolPicker ? schoolPicker.getValue() : { id: '', name: '全国通用' };
        const maskedBody = root.WCCore && root.WCCore.maskPII ? root.WCCore.maskPII(body) : body;
        const created = await root.WCCommunity.createQuestion({
          title,
          body: maskedBody,
          track: /挂科|选课|论文|保研|考试|学分|科研/.test(title + body) ? 'study' : 'life',
          tags: ['一键沉淀', '在校生经验', isAnon ? '匿名沉淀' : '署名沉淀'],
          school_id: chosen.id || null,
          is_anonymous: isAnon
        });
        // 同步生成首条采纳解法摘要，保证次日/下次提问直接被查库命中！
        if (created && created.id && root.WCCommunity.createAnswer) {
          const stepLines = ((reply && reply.steps) || []).map(s => `${s.title || ''}：${s.detail || ''}`).filter(Boolean);
          await root.WCCommunity.createAnswer(created.id, {
            summary: (summaryText.length >= 10 ? summaryText : `${title} 的实操整理步骤（整理：${userNick} · AI 辅助）`).slice(0, 280),
            steps: stepLines.length ? stepLines : ['按上述整理清单逐项核对办理'],
            evidence: `整理：${userNick} · AI 辅助；${refText}`
          }).catch(() => {});
        }
        if (root.WCMetabolism) root.WCMetabolism.recordAiSettled(title);
        dialog.close();
        if (root.toast) root.toast('✦ 已沉淀进知识库！下次提问可直接检索命中');
        if (typeof onSettled === 'function') onSettled(created);
      } catch (err) {
        if (root.toast) root.toast('沉淀失败：' + ((err && err.message) || err));
        btn.disabled = false; btn.textContent = '确认沉淀进知识库';
      }
    });
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  const api = {
    GRADES,
    gradeOfSource,
    evaluateStep,
    isWeakDraft,
    detectConflict,
    renderConflictHtml,
    wireConflict,
    openInspector,
    openSettleModal
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WCEvidence = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
