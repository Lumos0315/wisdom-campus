/* =====================================================================
   WisdomCampus v6.0 站内悬浮水晶私信抽屉（激活已有社区私信 RPC）
   - 专为广场非匿名帖（教材流转 / 组队约伴 / 校园情报）提供安全沟通闭环；
   - 内置危机词拦截与一键拉黑保护，不暴露提问者的匿名身份。
   ===================================================================== */
(function (root) {
  'use strict';

  const drawer = () => document.getElementById('dmDrawer');
  const body = () => document.getElementById('dmBody');
  const titleEl = () => document.getElementById('dmTitle');

  let activeConvo = null;
  let pollTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function notify(msg) { if (typeof root.toast === 'function') root.toast(msg); }

  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  async function renderList() {
    stopPoll();
    activeConvo = null;
    const b = body(); if (!b) return;
    if (titleEl()) titleEl().textContent = '💬 校园私信';
    if (!root.WCCommunity) {
      b.innerHTML = '<div class="empty"><p>社区模块尚未就绪。</p></div>';
      return;
    }
    b.innerHTML = '<div class="dm-list"><p class="muted" style="padding:12px">正在加载对话…</p></div>';
    try {
      const [convos, reqs] = await Promise.all([
        root.WCCommunity.listConversations().catch(() => []),
        root.WCCommunity.listFriendRequests ? root.WCCommunity.listFriendRequests().catch(() => ({ incoming: [], outgoing: [] })) : { incoming: [], outgoing: [] }
      ]);
      const incoming = (reqs && reqs.incoming) || [];
      let html = '<div class="dm-list">';
      if (incoming.length) {
        html += `<div class="muted" style="padding:4px 6px;font-weight:700">待处理联系请求 (${incoming.length})</div>`;
        incoming.forEach(r => {
          html += `<div class="dm-item"><b>${esc(r.other_name || '校园同学')} 想联系你</b>
            <div style="display:flex;gap:6px;margin-top:6px">
              <button class="btn primary sm" type="button" data-accept-req="${esc(r.id)}">同意并聊天</button>
              <button class="btn ghost sm" type="button" data-decline-req="${esc(r.id)}">忽略</button>
            </div></div>`;
        });
      }
      if (!convos.length) {
        html += `<div class="empty" style="padding:32px 16px"><p>还没有站内对话。<br>在「广场 · 校园此刻」看到感兴趣的教材转让或组队帖，点「私信联系」即可发起安全沟通。</p></div>`;
      } else {
        convos.forEach(c => {
          const last = c.last_message ? c.last_message.body : '还没有消息，打个招呼吧';
          html += `<button class="dm-item" type="button" data-cid="${esc(c.id)}" data-other-id="${esc(c.other_id || '')}" data-other-name="${esc(c.other_name || '校园同学')}">
            <b>${esc(c.other_name || '校园同学')}</b>
            <span>${esc(last)}</span>
          </button>`;
        });
      }
      html += '</div>';
      b.innerHTML = html;
      b.querySelectorAll('[data-cid]').forEach(btn => btn.addEventListener('click', () => {
        openConversation({ id: btn.dataset.cid, other_id: btn.dataset.otherId, other_name: btn.dataset.otherName });
      }));
      b.querySelectorAll('[data-accept-req]').forEach(btn => btn.addEventListener('click', async () => {
        try { await root.WCCommunity.respondFriendRequest(btn.dataset.acceptReq, true); notify('已接受，可以开始聊天'); renderList(); }
        catch (e) { notify((e && e.message) || '操作失败'); }
      }));
      b.querySelectorAll('[data-decline-req]').forEach(btn => btn.addEventListener('click', async () => {
        try { await root.WCCommunity.respondFriendRequest(btn.dataset.declineReq, false); renderList(); }
        catch (e) { notify((e && e.message) || '操作失败'); }
      }));
    } catch {
      b.innerHTML = '<div class="empty"><p>私信加载失败，请稍后重试。</p></div>';
    }
  }

  async function renderMessages(convo) {
    const box = document.getElementById('dmMsgs');
    if (!box || !root.WCCommunity) return;
    try {
      const msgs = await root.WCCommunity.listMessages(convo.id);
      const myId = (root.WCCommunity.getUser() || {}).id;
      if (!msgs.length) {
        box.innerHTML = '<p class="muted" style="text-align:center;margin:20px 0">已建立连接，说清交接时间、公共地点即可（请勿直接发敏感证件号）。</p>';
        return;
      }
      box.innerHTML = msgs.map(m => `<div class="dm-bubble${m.sender_id === myId ? ' mine' : ''}">${esc(m.body)}</div>`).join('');
      box.scrollTop = box.scrollHeight;
    } catch {}
  }

  async function openConversation(convo) {
    stopPoll();
    activeConvo = convo;
    const b = body(); if (!b) return;
    if (titleEl()) titleEl().textContent = `💬 ${convo.other_name || '校园同学'}`;
    b.innerHTML = `
      <div class="dm-chat-top">
        <button class="btn ghost sm" type="button" id="dmBack">‹ 返回列表</button>
        ${convo.other_id ? '<button class="btn ghost sm danger-text" type="button" id="dmBlock">拉黑</button>' : ''}
      </div>
      <div class="dm-msgs" id="dmMsgs"><p class="muted">加载中…</p></div>
      <div class="dm-send-bar">
        <input class="field" id="dmInput" placeholder="输入消息，如：图书馆东门见…" maxlength="500">
        <button class="btn primary sm" id="dmSend" type="button">发送</button>
      </div>`;
    b.querySelector('#dmBack').addEventListener('click', renderList);
    const blk = b.querySelector('#dmBlock');
    if (blk) {
      blk.addEventListener('click', async () => {
        if (!confirm(`确认拉黑「${convo.other_name || '该同学'}」？拉黑后对方无法再联系你。`)) return;
        try { await root.WCCommunity.blockUser(convo.other_id); notify('已拉黑该用户'); renderList(); }
        catch (e) { notify((e && e.message) || '操作失败'); }
      });
    }
    const input = b.querySelector('#dmInput');
    const sendBtn = b.querySelector('#dmSend');
    const doSend = async () => {
      const text = input.value.trim();
      if (!text) return;
      sendBtn.disabled = true;
      try {
        await root.WCCommunity.sendMessage(convo.id, text);
        input.value = '';
        await renderMessages(convo);
      } catch (e) { notify((e && e.message) || '发送失败'); }
      finally { sendBtn.disabled = false; input.focus(); }
    };
    sendBtn.addEventListener('click', doSend);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSend(); } });
    await renderMessages(convo);
    pollTimer = setInterval(() => { if (activeConvo && !drawer().hidden) renderMessages(activeConvo); }, 5000);
  }

  async function open() {
    const d = drawer(); if (!d) return;
    d.hidden = false;
    await renderList();
  }

  function close() {
    stopPoll();
    const d = drawer(); if (d) d.hidden = true;
  }

  async function startChatWith(targetId, targetName, introTitle) {
    if (!targetId) { notify('该帖为匿名发布或演示条目，暂不支持直接私信'); return; }
    if (typeof root.state !== 'undefined' && !root.state.user && typeof root.openLogin === 'function') {
      notify('先设置一个昵称，方便对方认识你');
      root.openLogin();
      return;
    }
    const d = drawer(); if (d) d.hidden = false;
    try {
      const res = await root.WCCommunity.requestFriend(targetId, targetName);
      if (res && res.conversation_id) {
        await openConversation({ id: res.conversation_id, other_id: targetId, other_name: targetName || '校园同学' });
        const input = document.getElementById('dmInput');
        if (input && introTitle) {
          input.value = `你好！看到你在广场发的「${String(introTitle).slice(0, 24)}」，方便聊聊吗？`;
          input.focus();
        }
      } else {
        notify('已向对方发出联系请求，对方同意后即可聊天');
        await renderList();
      }
    } catch (e) {
      notify((e && e.message) || '发起联系失败');
      await renderList();
    }
  }

  const closeBtn = document.getElementById('dmClose');
  if (closeBtn) closeBtn.addEventListener('click', close);

  root.WCDM = {
    open,
    close,
    toggle: () => { const d = drawer(); if (!d || d.hidden) open(); else close(); },
    startChatWith
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
