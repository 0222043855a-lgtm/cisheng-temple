/**
 * 雲端正式版 — 廟方管理後台 (Supabase Auth + Async PostgreSQL)
 */
window.Admin = (() => {
  let adminView = 'events'; // 'events' | 'volunteers'
  let selectedEventId = null;
  let banshiSubTab = 'sheets';
  let generalFilter = 'all';
  let generalSearch = '';
  let volSearch = '';
  let cachedEvents = [];
  let cachedRegs = [];
  let cachedVolunteers = [];

  async function render(container) {
    try {
      const session = await Store.getAdminSession();
      if (!session) {
        renderLogin(container);
        return;
      }

      container.innerHTML = `<div class="card" style="text-align:center; padding:32px;"><p class="muted">正在同步雲端資料...</p></div>`;
      const events = await Store.getEvents(true);
      cachedEvents = events;

      if (!selectedEventId || !events.some(e => e.id === selectedEventId)) {
        selectedEventId = events[0]?.id || null;
      }
      const currentEvent = selectedEventId ? events.find(e => e.id === selectedEventId) : null;

      container.innerHTML = `
        <div class="section-heading">
          <span>廟方管理後台 <span class="muted" style="font-size:13px;">(${Utils.esc(session.user?.email || '')})</span></span>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn ${adminView === 'events' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="Admin.setAdminView('events')">活動管理</button>
            <button class="btn ${adminView === 'volunteers' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="Admin.setAdminView('volunteers')">志工名冊</button>
            <button class="btn btn-gold btn-sm" onclick="Admin.openNewEventModal()">＋ 新增活動</button>
            <button class="btn btn-outline btn-sm" onclick="Admin.render(document.getElementById('main-content'))">重新整理</button>
            <button class="btn btn-danger-outline btn-sm" onclick="Admin.logout()">登出</button>
          </div>
        </div>
        <div id="admin-view-root"></div>
      `;

      const viewRoot = document.getElementById('admin-view-root');
      if (adminView === 'volunteers') {
        cachedVolunteers = await Store.getVolunteers();
        renderVolunteersView(viewRoot, cachedVolunteers);
        return;
      }

      viewRoot.innerHTML = `
        ${events.length === 0 ? `
          <div class="card" style="text-align:center; padding:32px;">
            <h3 style="margin-top:0;">尚未建立任何活動</h3>
            <p class="muted">雲端資料庫已連線成功！點擊下方按鈕即可建立第一場「辦事」或「一般活動」。</p>
            <button class="btn btn-primary" onclick="Admin.openNewEventModal()">＋ 建立第一場活動</button>
          </div>
        ` : `
          <div class="card" style="padding:16px 20px;">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
              <div style="flex:1; min-width:240px;">
                <label class="field-label" style="display:block; margin-bottom:4px;">切換管理活動：</label>
                <select onchange="Admin.selectEvent(this.value)">
                  ${events.map(ev => `
                    <option value="${ev.id}" ${ev.id === selectedEventId ? 'selected' : ''}>
                      ${ev.is_volunteer_only ? '[志工限定] ' : ''}[${ev.event_type === 'banshi' ? '辦事' : '一般'}] ${Utils.esc(ev.title)}（${ev.status === 'open' ? '開放中' : '已關閉'}）
                    </option>
                  `).join('')}
                </select>
              </div>
              ${currentEvent ? `
                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:flex-end;">
                  ${currentEvent.is_volunteer_only ? `
                    <button class="btn btn-gold btn-sm" onclick="Admin.copyVolunteerLink('${currentEvent.id}')">複製志工專屬連結</button>
                  ` : ''}
                  <button class="btn btn-outline btn-sm" onclick="Admin.openEditDeadlineModal('${currentEvent.id}')">調整截止時間</button>
                  <button class="btn btn-outline btn-sm" onclick="Admin.toggleEventStatus('${currentEvent.id}')">
                    ${currentEvent.status === 'open' ? '關閉報名' : '重新開放'}
                  </button>
                </div>
              ` : ''}
            </div>
            ${currentEvent && currentEvent.is_volunteer_only ? `
              <div class="sub-box" style="margin-top:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div style="font-size:14px;">
                  <span class="badge badge-general">志工限定（已隱藏於公開首頁）</span>
                  <span class="muted">
                    密語：<strong>${currentEvent.access_code ? Utils.esc(currentEvent.access_code) : '免密語'}</strong>
                    ｜ 志工名冊驗證：<strong>${currentEvent.require_volunteer_roster ? '已開啟' : '未開啟'}</strong>
                  </span>
                </div>
                <button class="btn btn-outline btn-sm" onclick="Admin.copyVolunteerLink('${currentEvent.id}')">複製連結貼至志工群組</button>
              </div>
            ` : ''}
          </div>

          <div id="admin-event-panel"><div class="card"><p class="muted">載入報名名單中...</p></div></div>
        `}
      `;

      if (currentEvent) {
        cachedRegs = await Store.getRegistrationsByEvent(currentEvent.id);
        const panel = document.getElementById('admin-event-panel');
        if (currentEvent.event_type === 'banshi') {
          renderBanshiPanel(panel, currentEvent, cachedRegs);
        } else {
          renderGeneralPanel(panel, currentEvent, cachedRegs);
        }
      }
    } catch (err) {
      console.error(err);
      container.innerHTML = `<div class="alert alert-danger">載入後台失敗：${Utils.esc(err.message || '')}</div>`;
    }
  }

  function renderLogin(container) {
    container.innerHTML = `
      <div class="card" style="max-width:440px; margin:32px auto;">
        <div class="card-title">廟方管理後台登入</div>
        <p class="muted" style="margin-top:0;">請使用於 Supabase 建立的管理員 Email 與密碼登入。</p>
        <div class="form-group">
          <label class="field-label">管理員 Email</label>
          <input type="text" id="admin-email" placeholder="例：admin@cisheng.org" />
        </div>
        <div class="form-group">
          <label class="field-label">密碼</label>
          <input type="password" id="admin-pwd" placeholder="請輸入密碼" onkeydown="if(event.key==='Enter') Admin.doLogin()" />
        </div>
        <button class="btn btn-primary btn-block" id="admin-login-btn" onclick="Admin.doLogin()">登入後台</button>
      </div>
    `;
  }

  async function doLogin() {
    const email = document.getElementById('admin-email').value.trim();
    const pwd = document.getElementById('admin-pwd').value;
    if (!email || !pwd) {
      App.toast('請輸入管理員 Email 與密碼');
      return;
    }
    const btn = document.getElementById('admin-login-btn');
    if (btn) { btn.disabled = true; btn.textContent = '驗證中...'; }
    const res = await Store.loginAdmin(email, pwd);
    if (res.ok) {
      App.toast('登入成功！歡迎進入慈聖宮管理後台');
      render(document.getElementById('main-content'));
    } else {
      App.toast('登入失敗：' + (res.message || '帳號或密碼錯誤'));
      if (btn) { btn.disabled = false; btn.textContent = '登入後台'; }
    }
  }

  async function logout() {
    await Store.logoutAdmin();
    App.toast('已登出後台');
    render(document.getElementById('main-content'));
  }

  function setAdminView(view) {
    adminView = view;
    render(document.getElementById('main-content'));
  }

  function copyVolunteerLink(eventId) {
    const baseUrl = window.location.href.split('?')[0].replace(/admin\.html$/i, 'index.html');
    const url = `${baseUrl}?event=${eventId}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => App.toast('已複製志工專屬報名連結！可直接貼至志工 LINE 群組'))
        .catch(() => prompt('請複製以下志工專屬連結：', url));
    } else {
      prompt('請複製以下志工專屬連結：', url);
    }
  }

  // ============================================================
  // 志工名冊管理視圖
  // ============================================================
  function renderVolunteersView(container, list) {
    const activeCount = list.filter(v => v.is_active).length;
    const filtered = list.filter(v => {
      if (!volSearch.trim()) return true;
      const kw = volSearch.trim().toLowerCase();
      return `${v.name} ${v.phone} ${v.role || ''} ${v.note || ''}`.toLowerCase().includes(kw);
    });

    container.innerHTML = `
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-value">${activeCount}</div><div class="stat-label">啟用中志工</div></div>
        <div class="stat-card"><div class="stat-value">${list.length}</div><div class="stat-label">名冊總人數</div></div>
      </div>

      <div class="card">
        <div class="card-title">新增志工</div>
        <div class="form-grid">
          <div class="form-group">
            <label class="field-label">志工姓名<span class="req">*</span></label>
            <input type="text" id="vol-name" placeholder="例：王大明" />
          </div>
          <div class="form-group">
            <label class="field-label">手機號碼<span class="req">*</span></label>
            <input type="tel" id="vol-phone" placeholder="例：0912345678" />
          </div>
          <div class="form-group">
            <label class="field-label">組別／職稱（選填）</label>
            <input type="text" id="vol-role" placeholder="例：服務組、誦經團、機動組" />
          </div>
          <div class="form-group">
            <label class="field-label">備註（選填）</label>
            <input type="text" id="vol-note" placeholder="選填備註" />
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" onclick="Admin.addVolunteer()">＋ 加入名冊</button>
          <button class="btn btn-outline btn-sm" onclick="Admin.openBatchVolunteerModal()">批次貼上匯入</button>
          <button class="btn btn-outline btn-sm" onclick="Admin.exportVolunteersCSV()">匯出名冊 CSV</button>
        </div>
      </div>

      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <strong style="font-size:17px;">志工名冊清單（${filtered.length} 人）</strong>
          <input type="text" style="width:240px;" placeholder="搜尋姓名／手機／組別" value="${Utils.esc(volSearch)}"
            oninput="Admin.setVolSearch(this.value)" />
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>姓名</th>
                <th>手機號碼</th>
                <th>組別／職稱</th>
                <th>狀態</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `<tr><td colspan="5" class="muted">目前名冊內尚無符合條件的志工</td></tr>` : ''}
              ${filtered.map(v => `
                <tr>
                  <td><strong>${Utils.esc(v.name)}</strong>${v.note ? `<div class="muted">${Utils.esc(v.note)}</div>` : ''}</td>
                  <td>${Utils.esc(v.phone)}</td>
                  <td>${Utils.esc(v.role || '—')}</td>
                  <td>${v.is_active ? '<span class="badge badge-open">啟用中</span>' : '<span class="badge badge-gray">已停用</span>'}</td>
                  <td>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                      <button class="btn btn-outline btn-sm" onclick="Admin.toggleVolunteerActive('${v.id}', ${!v.is_active})">${v.is_active ? '停用' : '啟用'}</button>
                      <button class="btn btn-danger-outline btn-sm" onclick="Admin.removeVolunteer('${v.id}', '${Utils.esc(v.name)}')">刪除</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function setVolSearch(v) {
    volSearch = v;
    const root = document.getElementById('admin-view-root');
    if (root) renderVolunteersView(root, cachedVolunteers);
  }

  async function addVolunteer() {
    const name = document.getElementById('vol-name').value.trim();
    const phone = document.getElementById('vol-phone').value.trim();
    const role = document.getElementById('vol-role').value.trim();
    const note = document.getElementById('vol-note').value.trim();
    if (!name || !phone) {
      App.toast('請輸入志工姓名與手機號碼');
      return;
    }
    try {
      await Store.createVolunteer({ name, phone, role, note });
      App.toast(`已將「${name}」加入志工名冊`);
      render(document.getElementById('main-content'));
    } catch (err) {
      App.toast('新增失敗：' + (err.message || '手機號碼可能已重複'));
    }
  }

  function openBatchVolunteerModal() {
    App.openModal(
      '批次匯入志工名冊',
      `
        <p class="muted" style="margin-top:0;">每行一位志工，格式為：<code>姓名,手機號碼,組別(選填)</code>（若手機已存在將自動更新姓名與組別）</p>
        <div class="form-group">
          <textarea id="batch-vol-text" rows="7" placeholder="王大明,0912345678,服務組&#10;林小美,0922333444,誦經團&#10;陳志豪,0933444555"></textarea>
        </div>
        <div style="display:flex; gap:8px; justify-content:flex-end;">
          <button class="btn btn-outline" onclick="App.closeModal()">取消</button>
          <button class="btn btn-primary" onclick="Admin.submitBatchVolunteers()">開始匯入 ✓</button>
        </div>
      `
    );
  }

  async function submitBatchVolunteers() {
    const raw = document.getElementById('batch-vol-text').value.trim();
    if (!raw) {
      App.toast('請貼上志工名單');
      return;
    }
    const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
    const list = lines.map(line => {
      const [name, phone, role] = line.split(/[,，\t]+/);
      return { name: (name || '').trim(), phone: (phone || '').trim(), role: (role || '').trim() };
    }).filter(v => v.name && v.phone);

    if (list.length === 0) {
      App.toast('格式不正確，請確認每行皆包含姓名與手機');
      return;
    }
    try {
      await Store.batchUpsertVolunteers(list);
      App.closeModal();
      App.toast(`已成功匯入 ${list.length} 位志工！`);
      render(document.getElementById('main-content'));
    } catch (err) {
      App.toast('匯入失敗：' + (err.message || ''));
    }
  }

  async function toggleVolunteerActive(id, nextActive) {
    await Store.updateVolunteer(id, { is_active: nextActive });
    App.toast(nextActive ? '已重新啟用該志工' : '已停用該志工');
    render(document.getElementById('main-content'));
  }

  async function removeVolunteer(id, name) {
    if (!confirm(`確定要從志工名冊刪除「${name}」嗎？`)) return;
    await Store.deleteVolunteer(id);
    App.toast(`已刪除「${name}」`);
    render(document.getElementById('main-content'));
  }

  function exportVolunteersCSV() {
    const headers = ['姓名', '手機號碼', '組別／職稱', '狀態', '備註'];
    const rows = cachedVolunteers.map(v => [v.name, v.phone, v.role || '', v.is_active ? '啟用中' : '已停用', v.note || '']);
    Utils.downloadCSV('新莊慈聖宮_志工名冊.csv', headers, rows);
    App.toast('已匯出志工名冊 CSV');
  }

  function selectEvent(id) {
    selectedEventId = id;
    banshiSubTab = 'sheets';
    render(document.getElementById('main-content'));
  }

  async function toggleEventStatus(id) {
    const ev = cachedEvents.find(e => e.id === id);
    if (!ev) return;
    const next = ev.status === 'open' ? 'closed' : 'open';
    await Store.updateEvent(id, { status: next });
    App.toast(next === 'open' ? '已重新開放報名' : '已關閉此活動報名');
    render(document.getElementById('main-content'));
  }

  function openEditDeadlineModal(id) {
    const ev = cachedEvents.find(e => e.id === id);
    if (!ev) return;
    const localVal = ev.registration_deadline
      ? new Date(new Date(ev.registration_deadline).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : '';
    App.openModal(
      '調整正式報名截止時間',
      `
        <p class="muted" style="margin-top:0;">超過此時間後，信徒於原表單送出的報名將自動標記為<strong>「逾期加單候補」</strong>，須由後台審核。</p>
        <div class="form-group">
          <label class="field-label">正式報名截止時間</label>
          <input type="datetime-local" id="edit-deadline-input" value="${Utils.esc(localVal)}" />
        </div>
        <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:14px;">
          <button class="btn btn-outline" onclick="App.closeModal()">取消</button>
          <button class="btn btn-primary" onclick="Admin.saveDeadline('${ev.id}')">儲存截止時間</button>
        </div>
      `
    );
  }

  async function saveDeadline(id) {
    const val = document.getElementById('edit-deadline-input').value;
    await Store.updateEvent(id, { registration_deadline: val || null });
    App.closeModal();
    App.toast('已更新正式報名截止時間');
    render(document.getElementById('main-content'));
  }

  // ============================================================
  // 辦事（問事）專屬後台面板（含同報名人共用主號與 1-1 / 1-2 子編號）
  // ============================================================
  function buildApprovedRegGroups(regs) {
    const approvedRegs = regs.filter(r => r.approval_status === 'approved');
    const regGroups = [];

    approvedRegs.forEach(reg => {
      const sheetMap = new Map();
      (reg.members || []).forEach(m => {
        const gid = m.sheet_group_id || m.id;
        if (!sheetMap.has(gid)) {
          sheetMap.set(gid, {
            sheet_group_id: gid,
            registration: reg,
            primaryMember: null,
            mergedMembers: []
          });
        }
        const entry = sheetMap.get(gid);
        if (m.is_primary_on_sheet || !entry.primaryMember) {
          if (entry.primaryMember && m.is_primary_on_sheet) {
            entry.mergedMembers.push(entry.primaryMember);
          }
          entry.primaryMember = m;
        } else {
          entry.mergedMembers.push(m);
        }
      });

      const sheets = Array.from(sheetMap.values());
      if (sheets.length === 0) return;

      // 確保同報名人的「主問事人／代表人原主單」永遠排第一張 (X-1)，不會因拆單 UPDATE 而跳位
      const repNameTrim = String(reg.rep_name || '').trim();
      sheets.sort((a, b) => {
        const aIsRep = String(a.primaryMember?.member_name || '').trim() === repNameTrim ? 0 : 1;
        const bIsRep = String(b.primaryMember?.member_name || '').trim() === repNameTrim ? 0 : 1;
        if (aIsRep !== bIsRep) return aIsRep - bIsRep;

        const aOrd = a.primaryMember?.member_data?._order;
        const bOrd = b.primaryMember?.member_data?._order;
        if (typeof aOrd === 'number' && typeof bOrd === 'number' && aOrd !== bOrd) return aOrd - bOrd;

        const aTime = new Date(a.primaryMember?.created_at || 0).getTime();
        const bTime = new Date(b.primaryMember?.created_at || 0).getTime();
        if (aTime !== bTime) return aTime - bTime;

        return String(a.primaryMember?.id || '').localeCompare(String(b.primaryMember?.id || ''));
      });

      // 同一報名人共用同一個主號（取任一已編號之主單號碼）
      let baseQueue = null;
      for (const sh of sheets) {
        const q = sh.primaryMember?.queue_number;
        if (q !== null && q !== undefined && !isNaN(Number(q))) {
          baseQueue = Number(q);
          break;
        }
      }

      regGroups.push({
        registration: reg,
        baseQueue,
        sheets
      });
    });

    // 依主號由小到大排序（未編號排在後面，依報名時間）
    regGroups.sort((a, b) => {
      const ha = a.baseQueue !== null;
      const hb = b.baseQueue !== null;
      if (ha && hb) {
        if (a.baseQueue !== b.baseQueue) return a.baseQueue - b.baseQueue;
        return new Date(a.registration.created_at) - new Date(b.registration.created_at);
      }
      if (ha) return -1;
      if (hb) return 1;
      return new Date(a.registration.created_at) - new Date(b.registration.created_at);
    });

    // 計算每張問事單的列印編號（單張為 "1"，同報名人多張為 "1-1"、"1-2"）
    regGroups.forEach((grp, gIdx) => {
      const multi = grp.sheets.length > 1;
      grp.sheets.forEach((sh, sIdx) => {
        sh.base_queue_number = grp.baseQueue;
        sh.reg_group_index = gIdx;
        sh.reg_group_total = regGroups.length;
        sh.reg_sheet_count = grp.sheets.length;
        sh.sub_index = sIdx + 1;
        sh.display_queue_number =
          grp.baseQueue === null
            ? ''
            : multi
              ? `${grp.baseQueue}-${sIdx + 1}`
              : String(grp.baseQueue);
      });
    });

    return regGroups;
  }

  function buildApprovedSheets(regs) {
    return buildApprovedRegGroups(regs).flatMap(g => g.sheets);
  }

  function renderBanshiPanel(container, event, regs) {
    const pendingRegs = regs.filter(r => r.approval_status === 'pending_review');
    const approvedSheets = buildApprovedSheets(regs);
    const totalApprovedPeople = regs
      .filter(r => r.approval_status === 'approved')
      .reduce((s, r) => s + (r.members || []).length, 0);

    container.innerHTML = `
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-value">${approvedSheets.length}</div><div class="stat-label">已核准問事單（張）</div></div>
        <div class="stat-card"><div class="stat-value">${totalApprovedPeople}</div><div class="stat-label">已核准總人數</div></div>
        <div class="stat-card"><div class="stat-value" style="color:${pendingRegs.length ? 'var(--warn)' : 'var(--success)'};">${pendingRegs.length}</div><div class="stat-label">逾期待審核加單</div></div>
        <div class="stat-card"><div class="stat-value">${Math.ceil(approvedSheets.length / 2)}</div><div class="stat-label">預估 A4 列印張數</div></div>
      </div>

      <div class="card" style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-gold" onclick="Admin.openOnsiteAddModal('${event.id}')">現場快速加單</button>
          <button class="btn btn-primary" onclick="Admin.previewAllSheets('${event.id}')">預覽／下載問事單 PDF（A4 2張/頁）</button>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" onclick="Admin.renumberAllSequential('${event.id}')">依目前順序重新連號</button>
          <button class="btn btn-outline btn-sm" onclick="Admin.autoFillQueueNumbers('${event.id}')">＋ 補齊空編號</button>
          <button class="btn btn-outline btn-sm" onclick="Admin.exportBanshiCSV('${event.id}')">匯出名單 CSV</button>
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${banshiSubTab === 'sheets' ? 'active' : ''}" onclick="Admin.setBanshiTab('sheets')">
          問事單排程與拆合（${approvedSheets.length} 張）
        </button>
        <button class="tab-btn ${banshiSubTab === 'pending' ? 'active' : ''}" onclick="Admin.setBanshiTab('pending')">
          逾期待審核加單 ${pendingRegs.length ? `(${pendingRegs.length})` : ''}
        </button>
      </div>

      <div id="banshi-tab-body"></div>
    `;

    const body = document.getElementById('banshi-tab-body');
    if (banshiSubTab === 'sheets') {
      renderBanshiSheetsTab(body, event, approvedSheets);
    } else {
      renderBanshiPendingTab(body, event, pendingRegs);
    }
  }

  function setBanshiTab(tab) {
    banshiSubTab = tab;
    const ev = cachedEvents.find(e => e.id === selectedEventId);
    if (ev) renderBanshiPanel(document.getElementById('admin-event-panel'), ev, cachedRegs);
  }

  let draggingRegId = null;

  function renderBanshiSheetsTab(container, event, sheets) {
    if (sheets.length === 0) {
      container.innerHTML = `<div class="card"><p class="muted">目前尚無已核准的問事單。</p></div>`;
      return;
    }

    container.innerHTML = `
      <div class="alert alert-info" style="font-size:14px; padding:10px 14px;">
        <strong>排號小技巧：</strong>可直接<strong>拖曳卡片</strong>或按 <strong>▲／▼</strong> 調整順序；手打編號若撞號會<strong>自動往後順延</strong>。同一報名人的多張問事單會自動共用主號並標示為 <code>1-1</code>、<code>1-2</code>。
      </div>
    ` + sheets.map((sh, idx) => {
      const p = sh.primaryMember;
      const md = p.member_data || {};
      const banshi = p.selected_items || {};
      const topics = Utils.formatTopicsShort(banshi);
      const talismans = Utils.formatTalismanLines(banshi.talisman || {});
      const metrics = PrintEngine.estimateSummaryMetrics(sh);
      const regId = sh.registration.id;
      const isMulti = sh.reg_sheet_count > 1;

      const srcBadge =
        sh.registration.submission_type === 'onsite'
          ? '<span class="badge badge-general">現場加單</span>'
          : sh.registration.submission_type === 'late'
            ? '<span class="badge badge-late">逾期核准</span>'
            : '<span class="badge badge-open">正式報名</span>';

      const mainSameRegSheet = sheets.find(other => other.registration.id === regId);
      const canMergeBack = sh.sub_index > 1 && mainSameRegSheet && mainSameRegSheet.sheet_group_id !== sh.sheet_group_id && sh.mergedMembers.length === 0;

      return `
        <div class="sheet-admin-card draggable-card" draggable="true"
          data-reg-id="${regId}"
          ondragstart="Admin.onDragStart(event, '${regId}')"
          ondragover="Admin.onDragOver(event)"
          ondragleave="Admin.onDragLeave(event)"
          ondrop="Admin.onDrop(event, '${regId}')"
          ondragend="Admin.onDragEnd(event)">
          <div class="sheet-admin-top">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="drag-handle" title="按住拖曳調整順序">⠿</span>
              <div style="display:inline-flex; gap:4px;">
                <button type="button" class="btn btn-outline btn-sm" style="padding:4px 8px;" title="往前移一位"
                  ${sh.reg_group_index === 0 ? 'disabled' : ''}
                  onclick="Admin.moveRegGroup('${regId}', -1)">▲</button>
                <button type="button" class="btn btn-outline btn-sm" style="padding:4px 8px;" title="往後移一位"
                  ${sh.reg_group_index >= sh.reg_group_total - 1 ? 'disabled' : ''}
                  onclick="Admin.moveRegGroup('${regId}', 1)">▼</button>
              </div>
              <label style="font-weight:700; font-size:14px;">編號：</label>
              <input type="number" min="1" class="queue-input" placeholder="手動"
                value="${sh.base_queue_number ?? ''}"
                onchange="Admin.updateQueueNumber('${regId}', this.value)" />
              ${isMulti && sh.display_queue_number ? `<span class="sub-queue-tag">印出：${Utils.esc(sh.display_queue_number)}</span>` : ''}
              <strong style="font-size:18px;">${Utils.esc(p.member_name)}</strong>
              ${srcBadge}
              <span class="badge badge-gray">字級：${metrics.sizeLabel}</span>
              <span class="muted">（代表人：${Utils.esc(sh.registration.rep_name)} ${Utils.esc(sh.registration.rep_phone)}）</span>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${canMergeBack ? `
                <button class="btn btn-outline btn-sm" onclick="Admin.mergeToSheet('${p.id}', '${mainSameRegSheet.sheet_group_id}')">
                  合併回主單「${Utils.esc(mainSameRegSheet.primaryMember.member_name)}」
                </button>
              ` : ''}
              <button class="btn btn-primary btn-sm" onclick="Admin.previewSingleSheet('${event.id}', '${sh.sheet_group_id}')">
                單張預覽／下載 PDF
              </button>
            </div>
          </div>

          ${metrics.isOvercrowded ? `
            <div class="alert alert-warn" style="padding:10px 12px; margin-bottom:10px; font-size:14px;">
              <strong>本單合併內容偏多</strong>：為維持 A5 大小不跑版，列印時已自動縮字；建議點擊下方「拆成獨立問事單」。
            </div>
          ` : ''}

          <div style="font-size:15px; display:flex; flex-direction:column; gap:4px;">
            <div><strong>農曆生辰／生肖：</strong>${Utils.esc(md.lunar_birth || '')}${Utils.esc(md.shichen || '')}（${Utils.esc(md.zodiac || '')}） ｜ <strong>地址：</strong>${Utils.esc(md.address || '')}</div>
            <div>
              <strong>請示事項：</strong>${topics.length ? Utils.esc(topics.join('、')) : '<span class="muted">（僅換符令 → 自動勾選其他）</span>'}
              ${talismans.length ? ` ｜ <strong>換線／換符：</strong>${Utils.esc(talismans.join('、'))}` : ''}
            </div>
            ${Utils.getBanshiSummaryLines(banshi).length ? `<div><strong>問事概要：</strong>${Utils.esc(Utils.getBanshiSummaryLines(banshi).join(' ／ '))}</div>` : ''}
          </div>

          ${sh.mergedMembers.length > 0 ? `
            <div style="margin-top:10px;">
              <div class="muted" style="font-weight:700;">合併印於此張問事單「問事概要」內的同行親友：</div>
              ${sh.mergedMembers.map(m => `
                <div class="merged-pill">
                  <span>${Utils.esc(Utils.formatMergedMemberLine(m))}</span>
                  <button class="btn btn-outline btn-sm" onclick="Admin.splitSheet('${m.id}')">拆成獨立問事單</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
  }

  function renderBanshiPendingTab(container, event, pendingRegs) {
    if (pendingRegs.length === 0) {
      container.innerHTML = `<div class="card"><p class="muted">目前沒有待審核的逾期加單申請。</p></div>`;
      return;
    }
    container.innerHTML = pendingRegs.map(reg => `
      <div class="card" style="border-left:5px solid var(--warn);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
          <div>
            <span class="badge badge-late">逾期報名</span>
            <strong style="font-size:18px; margin-left:6px;">${Utils.esc(reg.rep_name)}（${Utils.esc(reg.rep_phone)}）</strong>
            <span class="muted">編號：${Utils.esc(reg.reg_code)} ｜ 送出時間：${Utils.esc(Utils.formatDateTime(reg.created_at))}</span>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-success btn-sm" onclick="Admin.reviewLateReg('${reg.id}', 'approved')">核准加單</button>
            <button class="btn btn-danger-outline btn-sm" onclick="Admin.reviewLateReg('${reg.id}', 'rejected')">婉拒</button>
          </div>
        </div>
        ${reg.note ? `<div class="alert alert-warn" style="padding:8px 12px; margin-bottom:10px;">信徒備註：${Utils.esc(reg.note)}</div>` : ''}
        ${(reg.members || []).map(m => `
          <div class="merged-pill">
            <div>
              <strong>${Utils.esc(m.member_name)}</strong>（${Utils.esc(m.member_data?.lunar_birth || '')}${Utils.esc(m.member_data?.shichen || '')} ${Utils.esc(m.member_data?.zodiac || '')}）<br>
              <span class="muted">請示：${Utils.esc(Utils.formatTopicsShort(m.selected_items).join('、') || '無')} ｜ 換符：${Utils.esc(Utils.formatTalismanLines(m.selected_items?.talisman).join('、') || '無')} ｜ 概要：${Utils.esc(Utils.getBanshiSummaryLines(m.selected_items).join(' ／ ') || '無')}</span>
            </div>
          </div>
        `).join('')}
      </div>
    `).join('');
  }

  // 手動改號：同報名人同步改號；若撞號則自動將原本佔用者往後順延 +1
  async function updateQueueNumber(registrationId, rawVal) {
    const trimmed = String(rawVal ?? '').trim();
    if (trimmed === '') {
      await Store.setRegistrationQueueNumber(registrationId, null);
      App.toast('已清除該組編號');
      render(document.getElementById('main-content'));
      return;
    }

    const targetNum = parseInt(trimmed, 10);
    if (isNaN(targetNum) || targetNum < 1) {
      App.toast('請輸入大於 0 的整數編號');
      render(document.getElementById('main-content'));
      return;
    }

    const groups = buildApprovedRegGroups(cachedRegs);
    const occupied = new Map();
    groups.forEach(g => {
      if (g.registration.id !== registrationId && g.baseQueue !== null) {
        occupied.set(g.baseQueue, g.registration.id);
      }
    });

    const updates = [{ registrationId, queueNum: targetNum }];
    let cur = targetNum;
    let shiftedCount = 0;
    const toShift = [];
    while (occupied.has(cur)) {
      toShift.push({ registrationId: occupied.get(cur), nextNum: cur + 1 });
      cur += 1;
    }
    toShift.forEach(item => {
      updates.push({ registrationId: item.registrationId, queueNum: item.nextNum });
      shiftedCount += 1;
    });

    await Store.batchSetRegistrationQueueNumbers(updates);
    App.toast(shiftedCount > 0 ? `已設為 ${targetNum} 號（原佔用者已自動往後順延 ${shiftedCount} 組）` : `已更新編號為 ${targetNum} 號`);
    render(document.getElementById('main-content'));
  }

  // 一鍵依目前畫面順序重新連號 (1, 2, 3...)
  async function renumberAllSequential() {
    const groups = buildApprovedRegGroups(cachedRegs);
    if (groups.length === 0) return;
    const pairs = groups.map((g, i) => ({
      registrationId: g.registration.id,
      queueNum: i + 1
    }));
    await Store.batchSetRegistrationQueueNumbers(pairs);
    App.toast(`已依目前順序重新連號（共 ${groups.length} 組，多單自動標示子編號）`);
    render(document.getElementById('main-content'));
  }

  // 僅補齊尚未編號的新單／加單（不動已編好的舊號）
  async function autoFillQueueNumbers() {
    const groups = buildApprovedRegGroups(cachedRegs);
    let maxNum = 0;
    groups.forEach(g => {
      if (g.baseQueue !== null && g.baseQueue > maxNum) maxNum = g.baseQueue;
    });
    const pairs = [];
    groups.forEach(g => {
      if (g.baseQueue === null) {
        maxNum += 1;
        pairs.push({ registrationId: g.registration.id, queueNum: maxNum });
      }
    });
    if (pairs.length === 0) {
      App.toast('目前所有問事單皆已編號完成');
      return;
    }
    await Store.batchSetRegistrationQueueNumbers(pairs);
    App.toast(`已自動補齊 ${pairs.length} 組空編號`);
    render(document.getElementById('main-content'));
  }

  // 上下箭頭移動整組報名人並即時重新連號
  async function moveRegGroup(registrationId, delta) {
    const groups = buildApprovedRegGroups(cachedRegs);
    const idx = groups.findIndex(g => g.registration.id === registrationId);
    const targetIdx = idx + delta;
    if (idx === -1 || targetIdx < 0 || targetIdx >= groups.length) return;
    const [moved] = groups.splice(idx, 1);
    groups.splice(targetIdx, 0, moved);

    const pairs = groups.map((g, i) => ({
      registrationId: g.registration.id,
      queueNum: i + 1
    }));
    await Store.batchSetRegistrationQueueNumbers(pairs);
    App.toast('已調整順序並同步更新編號');
    render(document.getElementById('main-content'));
  }

  // 拖曳排序事件
  function onDragStart(e, regId) {
    draggingRegId = regId;
    e.dataTransfer.effectAllowed = 'move';
    e.currentTarget.classList.add('dragging');
  }
  function onDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    e.currentTarget.classList.add('drag-over');
  }
  function onDragLeave(e) {
    e.currentTarget.classList.remove('drag-over');
  }
  function onDragEnd(e) {
    draggingRegId = null;
    document.querySelectorAll('.sheet-admin-card').forEach(el => {
      el.classList.remove('dragging', 'drag-over');
    });
  }
  async function onDrop(e, targetRegId) {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    if (!draggingRegId || draggingRegId === targetRegId) return;

    const groups = buildApprovedRegGroups(cachedRegs);
    const fromIdx = groups.findIndex(g => g.registration.id === draggingRegId);
    const toIdx = groups.findIndex(g => g.registration.id === targetRegId);
    if (fromIdx === -1 || toIdx === -1) return;

    const [moved] = groups.splice(fromIdx, 1);
    groups.splice(toIdx, 0, moved);

    const pairs = groups.map((g, i) => ({
      registrationId: g.registration.id,
      queueNum: i + 1
    }));
    await Store.batchSetRegistrationQueueNumbers(pairs);
    App.toast('已拖曳調整順序並同步更新編號');
    render(document.getElementById('main-content'));
  }

  async function splitSheet(memberId) {
    await Store.splitMemberToOwnSheet(memberId);
    App.toast('已將該位親友拆為獨立一張問事單');
    render(document.getElementById('main-content'));
  }

  async function mergeToSheet(memberId, targetSheetGroupId) {
    await Store.mergeMemberIntoSheet(memberId, targetSheetGroupId);
    App.toast('已合併寫入前一張問事單的問事概要');
    render(document.getElementById('main-content'));
  }

  async function reviewLateReg(regId, decision) {
    await Store.updateRegistration(regId, { approval_status: decision });
    App.toast(decision === 'approved' ? '已核准加單！' : '已婉拒該筆逾期加單');
    render(document.getElementById('main-content'));
  }

  function previewAllSheets(eventId) {
    const event = cachedEvents.find(e => e.id === eventId);
    const sheets = buildApprovedSheets(cachedRegs);
    PrintEngine.previewSheetsModal(event, sheets, `整批 PDF 預覽 — ${event.title}`);
  }

  function previewSingleSheet(eventId, sheetGroupId) {
    const event = cachedEvents.find(e => e.id === eventId);
    const sheets = buildApprovedSheets(cachedRegs).filter(s => s.sheet_group_id === sheetGroupId);
    PrintEngine.previewSheetsModal(event, sheets, '單張問事單補印預覽');
  }

  function exportBanshiCSV(eventId) {
    const event = cachedEvents.find(e => e.id === eventId);
    const sheets = buildApprovedSheets(cachedRegs);
    const headers = ['編號', '報名來源', '代表人', '代表人手機', '問事人姓名', '農曆出生日期', '時辰', '生肖', '地址', '請示事項', '換線／換符', '問事概要', '是否獨立單'];
    const rows = [];
    sheets.forEach(sh => {
      const reg = sh.registration;
      const allInSheet = [sh.primaryMember, ...sh.mergedMembers];
      allInSheet.forEach((m, idx) => {
        const md = m.member_data || {};
        rows.push([
          sh.display_queue_number || '',
          reg.submission_type === 'onsite' ? '現場加單' : reg.submission_type === 'late' ? '逾期核准' : '正式報名',
          reg.rep_name,
          reg.rep_phone,
          m.member_name,
          md.lunar_birth || '',
          md.shichen || '',
          md.zodiac || '',
          md.address || '',
          Utils.formatTopicsShort(m.selected_items).join('、'),
          Utils.formatTalismanLines(m.selected_items?.talisman).join('、'),
          Utils.getBanshiSummaryLines(m.selected_items).join(' / '),
          idx === 0 ? '獨立單' : '合併於主單'
        ]);
      });
    });
    Utils.downloadCSV(`${event.title}_問事名單.csv`, headers, rows);
    App.toast('已匯出問事名單 CSV');
  }

  // ---- 現場快速加單 Modal ----
  function openOnsiteAddModal(eventId) {
    const years = Utils.getRocYearOptions();
    const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
    const days = Array.from({ length: 30 }, (_, i) => String(i + 1).padStart(2, '0'));

    App.openModal(
      '現場快速加單（存檔即核准並可單張下載 PDF）',
      `
        <div class="sub-box" style="margin-top:0; margin-bottom:14px;">
          <label class="field-label">快速帶入舊信徒資料（輸入手機，後台免密碼）</label>
          <div style="display:flex; gap:8px; margin-top:6px;">
            <input type="tel" id="os-search-phone" placeholder="輸入手機號碼搜尋雲端舊資料" />
            <button type="button" class="btn btn-gold btn-sm" onclick="Admin.onsiteLookupPhone()">搜尋帶入</button>
          </div>
          <div id="os-lookup-list" style="margin-top:8px;"></div>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label class="field-label">問事人姓名<span class="req">*</span></label>
            <input type="text" id="os-name" placeholder="請輸入姓名" />
          </div>
          <div class="form-group">
            <label class="field-label">聯絡手機</label>
            <input type="tel" id="os-phone" placeholder="例：0912345678" />
          </div>

          <div class="form-group full">
            <label class="field-label">出生日期（農曆）<span class="req">*</span></label>
            <div class="lunar-select-row">
              <select id="os-roc-year" onchange="Admin.onOnsiteYearChange(this.value)">
                <option value="">請選民國年</option>
                ${years.map(y => `<option value="${y.value}">${y.label}</option>`).join('')}
              </select>
              <select id="os-month">
                <option value="">請選農曆月</option>
                ${months.map(mm => `<option value="${mm}">${parseInt(mm, 10)} 月</option>`).join('')}
              </select>
              <select id="os-day">
                <option value="">請選農曆日</option>
                ${days.map(dd => `<option value="${dd}">${parseInt(dd, 10)} 日</option>`).join('')}
              </select>
              <label class="leap-toggle">
                <input type="checkbox" id="os-leap" /> 閏月
              </label>
            </div>
          </div>

          <div class="form-group">
            <label class="field-label">出生時辰</label>
            <select id="os-shichen">
              ${Utils.SHICHEN_OPTIONS.map(opt => `<option value="${opt.value}">${opt.label}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="field-label">生肖<span class="req">*</span></label>
            <select id="os-zodiac">
              <option value="">請選擇生肖</option>
              ${Utils.ZODIAC_OPTIONS.map(z => `<option value="${z}">${z}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="field-label">手動指定編號（選填）</label>
            <input type="number" id="os-queue" placeholder="留空可稍後再填" />
          </div>
          <div class="form-group">
            <label class="field-label">地址<span class="req">*</span></label>
            <input type="text" id="os-addr" placeholder="請輸入地址" />
          </div>
        </div>

        <div class="form-group">
          <label class="field-label">請示事項（最多選 2 項）</label>
          <div class="chip-group" id="os-topics">
            ${['事業', '運途', '感情', '身體', '收驚制煞', '其他'].map(t => `
              <label class="chip-label">
                <input type="checkbox" value="${t}" onchange="Admin.enforceOnsiteTopicLimit(this)" /> ${t}
              </label>
            `).join('')}
          </div>
          <div id="os-emo-wrap" class="sub-box" style="display:none;">
            <label class="field-label">感情狀態：</label>
            <label style="margin-right:10px;"><input type="radio" name="os-emo" value="未婚" /> 未婚</label>
            <label style="margin-right:10px;"><input type="radio" name="os-emo" value="已婚" /> 已婚</label>
            <label><input type="radio" name="os-emo" value="離婚" /> 離婚</label>
          </div>
        </div>

        <div class="talisman-box" style="margin-bottom:12px;">
          <div class="talisman-box-title">換符令／換線專區（不計入兩事上限）</div>
          <div class="chip-group">
            <label class="chip-label"><input type="checkbox" id="os-pingan" /> 平安符</label>
            <label class="chip-label"><input type="checkbox" id="os-chefu" onchange="document.getElementById('os-chefu-wrap').style.display=this.checked?'block':'none'" /> 車符</label>
            <label class="chip-label"><input type="checkbox" id="os-xiaoren" /> 小人符</label>
            <label class="chip-label"><input type="checkbox" id="os-bingfu" /> 病符</label>
            <label class="chip-label"><input type="checkbox" id="os-bixie" /> 避邪符</label>
            <label class="chip-label"><input type="checkbox" id="os-hx" onchange="document.getElementById('os-hx-wrap').style.display=this.checked?'block':'none'" /> 換線</label>
          </div>
          <div id="os-chefu-wrap" style="display:none; margin-top:8px;">
            <input type="text" id="os-chefu-plate" placeholder="車牌號碼（選填，例：ABC-1234）" />
          </div>
          <div id="os-hx-wrap" style="display:none; margin-top:8px;">
            <label style="margin-right:12px;"><input type="radio" name="os-hx-type" value="單圈" checked /> 單圈</label>
            <label><input type="radio" name="os-hx-type" value="三圈" /> 三圈</label>
          </div>
          <input type="text" id="os-other-fu" style="margin-top:8px;" placeholder="其他符令（選填）" />
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label class="field-label">問事第一項說明</label>
            <textarea id="os-summary1" rows="2" placeholder="簡述第一件事"></textarea>
          </div>
          <div class="form-group">
            <label class="field-label">問事第二項說明（選填）</label>
            <textarea id="os-summary2" rows="2" placeholder="簡述第二件事"></textarea>
          </div>
        </div>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button class="btn btn-outline" onclick="App.closeModal()">取消</button>
          <button class="btn btn-primary" onclick="Admin.submitOnsiteAdd('${eventId}')">儲存並立即預覽補印 </button>
        </div>
      `,
      { maxWidth: '720px' }
    );
  }

  function onOnsiteYearChange(rocYear) {
    const z = Utils.getZodiacByRocYear(rocYear);
    if (z) document.getElementById('os-zodiac').value = z;
  }

  async function onsiteLookupPhone() {
    const phone = document.getElementById('os-search-phone').value.trim();
    const box = document.getElementById('os-lookup-list');
    box.innerHTML = `<span class="muted">搜尋中...</span>`;
    try {
      const res = await Store.lookupSavedContacts(phone, '', true);
      if (!res.ok || !res.members.length) {
        box.innerHTML = `<span class="muted">查無此手機的歷史資料，請直接於下方填寫。</span>`;
        document.getElementById('os-phone').value = phone;
        return;
      }
      window._osFound = res.members;
      window._osPhone = phone;
      box.innerHTML = res.members.map((m, i) => `
        <button type="button" class="btn btn-outline btn-sm" style="margin:2px;" onclick="Admin.fillOnsiteFromSaved(${i})">
          帶入：${Utils.esc(m.member_name)}（${Utils.esc(m.zodiac || '')}）
        </button>
      `).join('');
    } catch (err) {
      box.innerHTML = `<span class="muted">查詢失敗：${Utils.esc(err.message || '')}</span>`;
    }
  }

  function fillOnsiteFromSaved(idx) {
    const m = window._osFound[idx];
    if (!m) return;
    const lp = Utils.parseLunarString(m.lunar_birth || '');
    document.getElementById('os-name').value = m.member_name || '';
    document.getElementById('os-phone').value = window._osPhone || '';
    document.getElementById('os-roc-year').value = lp.rocYear || '';
    document.getElementById('os-month').value = lp.month || '';
    document.getElementById('os-day').value = lp.day || '';
    document.getElementById('os-leap').checked = Boolean(lp.isLeap);
    document.getElementById('os-shichen').value = m.shichen || '';
    document.getElementById('os-zodiac').value = m.zodiac || Utils.getZodiacByRocYear(lp.rocYear) || '';
    document.getElementById('os-addr').value = m.address || '';
    App.toast(`已帶入 ${m.member_name} 的基本資料`);
  }

  function enforceOnsiteTopicLimit(chk) {
    const all = Array.from(document.querySelectorAll('#os-topics input[type="checkbox"]'));
    const checked = all.filter(c => c.checked);
    if (checked.length > 2) {
      chk.checked = false;
      App.toast('每張問事單限問兩事');
      return;
    }
    const emoChecked = checked.some(c => c.value === '感情');
    document.getElementById('os-emo-wrap').style.display = emoChecked ? 'block' : 'none';
  }

  async function submitOnsiteAdd(eventId) {
    const name = document.getElementById('os-name').value.trim();
    const phone = document.getElementById('os-phone').value.trim();
    const rocYear = document.getElementById('os-roc-year').value;
    const month = document.getElementById('os-month').value;
    const day = document.getElementById('os-day').value;
    const isLeap = document.getElementById('os-leap').checked;
    const shichen = document.getElementById('os-shichen').value;
    const zodiac = document.getElementById('os-zodiac').value;
    const addr = document.getElementById('os-addr').value.trim();
    const qVal = document.getElementById('os-queue').value.trim();

    if (!name || !rocYear || !month || !day || !zodiac || !addr) {
      App.toast('請完整填寫姓名、農曆年月日、生肖與地址');
      return;
    }
    const lunar = Utils.buildLunarString({ rocYear, month, day, isLeap });
    const topics = Array.from(document.querySelectorAll('#os-topics input:checked')).map(c => c.value);
    const emoRadio = document.querySelector('input[name="os-emo"]:checked');
    const hxRadio = document.querySelector('input[name="os-hx-type"]:checked');

    const talisman = {
      pingan: document.getElementById('os-pingan').checked,
      chefu: document.getElementById('os-chefu').checked,
      chefuPlate: document.getElementById('os-chefu-plate').value.trim(),
      xiaoren: document.getElementById('os-xiaoren').checked,
      bingfu: document.getElementById('os-bingfu').checked,
      bixie: document.getElementById('os-bixie').checked,
      huanxian: document.getElementById('os-hx').checked,
      huanxianType: hxRadio ? hxRadio.value : '單圈',
      other: document.getElementById('os-other-fu').value.trim()
    };

    const eventObj = cachedEvents.find(e => e.id === eventId);
    const created = await Store.createRegistration(
      {
        event_id: eventId,
        submission_type: 'onsite',
        approval_status: 'approved',
        rep_name: name,
        rep_phone: phone || '現場登記',
        total_amount: 0,
        payment_method: 'free',
        transfer_last5: '',
        payment_status: 'na',
        note: '後台現場快速加單'
      },
      [
        {
          member_name: name,
          member_data: { lunar_birth: lunar, shichen, zodiac, address: addr },
          selected_items: {
            topics,
            emotionStatus: emoRadio ? emoRadio.value : '',
            talisman,
            summary1: document.getElementById('os-summary1').value.trim(),
            summary2: document.getElementById('os-summary2').value.trim()
          },
          subtotal: 0
        }
      ],
      eventObj
    );

    const gid = created.members[0].sheet_group_id;
    if (qVal !== '') {
      await Store.setSheetQueueNumber(gid, qVal);
    }

    App.closeModal();
    App.toast(`已完成現場加單（${name}）！`);
    await render(document.getElementById('main-content'));
    previewSingleSheet(eventId, gid);
  }

  // ============================================================
  // 一般收費活動後台面板
  // ============================================================
  function renderGeneralPanel(container, event, regs) {
    const paidSum = regs.filter(r => r.payment_status === 'paid').reduce((s, r) => s + (r.total_amount || 0), 0);
    const pendingSum = regs.filter(r => r.payment_status === 'pending').reduce((s, r) => s + (r.total_amount || 0), 0);
    const totalPeople = regs.filter(r => r.payment_status !== 'cancelled').reduce((s, r) => s + (r.members || []).length, 0);

    const itemStats = new Map();
    regs.filter(r => r.payment_status !== 'cancelled').forEach(r => {
      (r.members || []).forEach(m => {
        (Array.isArray(m.selected_items) ? m.selected_items : []).forEach(it => {
          itemStats.set(it.name, (itemStats.get(it.name) || 0) + (it.qty || 1));
        });
      });
    });

    const filtered = regs.filter(r => {
      if (generalFilter === 'pending' && r.payment_status !== 'pending') return false;
      if (generalFilter === 'paid' && r.payment_status !== 'paid') return false;
      if (generalSearch.trim()) {
        const kw = generalSearch.trim().toLowerCase();
        const hay = `${r.reg_code} ${r.rep_name} ${r.rep_phone} ${r.transfer_last5} ${(r.members || []).map(m => m.member_name).join(' ')}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-value">${totalPeople}</div><div class="stat-label">總報名人數</div></div>
        <div class="stat-card"><div class="stat-value" style="color:var(--success);">$${paidSum.toLocaleString()}</div><div class="stat-label">已收款總額</div></div>
        <div class="stat-card"><div class="stat-value" style="color:var(--warn);">$${pendingSum.toLocaleString()}</div><div class="stat-label">待對帳金額</div></div>
        <div class="stat-card"><div class="stat-value">${regs.length}</div><div class="stat-label">報名主單數</div></div>
      </div>

      ${itemStats.size > 0 ? `
        <div class="card" style="padding:14px 18px;">
          <strong>各項目統計：</strong>
          <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:8px;">
            ${Array.from(itemStats.entries()).map(([k, v]) => `<span class="badge badge-general">${Utils.esc(k)}：${v}</span>`).join('')}
          </div>
        </div>
      ` : ''}

      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <input type="text" style="width:240px;" placeholder="搜尋姓名／手機／編號／後五碼" value="${Utils.esc(generalSearch)}"
              oninput="Admin.setGeneralSearch(this.value)" />
            <select style="width:140px;" onchange="Admin.setGeneralFilter(this.value)">
              <option value="all" ${generalFilter === 'all' ? 'selected' : ''}>全部狀態</option>
              <option value="pending" ${generalFilter === 'pending' ? 'selected' : ''}>待對帳</option>
              <option value="paid" ${generalFilter === 'paid' ? 'selected' : ''}>已收款</option>
            </select>
          </div>
          <button class="btn btn-primary btn-sm" onclick="Admin.exportGeneralCSV('${event.id}')">匯出明細 CSV（每人一列）</button>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>編號／代表人</th>
                <th>同行名單</th>
                <th>繳費／後五碼</th>
                <th>總金額</th>
                <th>狀態與對帳</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `<tr><td colspan="5" class="muted">查無符合條件的報名資料</td></tr>` : ''}
              ${filtered.map(r => `
                <tr>
                  <td>
                    <strong>${Utils.esc(r.reg_code)}</strong><br>
                    ${Utils.esc(r.rep_name)}（${Utils.esc(r.rep_phone)}）
                  </td>
                  <td>
                    ${(r.members || []).map(m => `${Utils.esc(m.member_name)}${m.member_data?.diet ? `(${m.member_data.diet})` : ''}`).join('、')}
                  </td>
                  <td>
                    ${r.payment_method === 'cash' ? '現場繳費' : `銀行匯款<br><span class="muted">後五碼：<strong>${Utils.esc(r.transfer_last5 || '未填')}</strong></span>`}
                  </td>
                  <td><strong>NT$ ${Number(r.total_amount || 0).toLocaleString()}</strong></td>
                  <td>
                    ${r.payment_status === 'paid'
                      ? `<span class="badge badge-open">已收款</span><br><button class="btn btn-outline btn-sm" style="margin-top:6px;" onclick="Admin.togglePaid('${r.id}', 'pending')">改回待對帳</button>`
                      : `<span class="badge badge-late">待對帳</span><br><button class="btn btn-success btn-sm" style="margin-top:6px;" onclick="Admin.togglePaid('${r.id}', 'paid')">確認收款</button>`
                    }
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function setGeneralSearch(v) {
    generalSearch = v;
    const ev = cachedEvents.find(e => e.id === selectedEventId);
    if (ev) renderGeneralPanel(document.getElementById('admin-event-panel'), ev, cachedRegs);
  }

  function setGeneralFilter(v) {
    generalFilter = v;
    const ev = cachedEvents.find(e => e.id === selectedEventId);
    if (ev) renderGeneralPanel(document.getElementById('admin-event-panel'), ev, cachedRegs);
  }

  async function togglePaid(regId, nextStatus) {
    await Store.updateRegistration(regId, { payment_status: nextStatus });
    App.toast(nextStatus === 'paid' ? '已標記為「確認收款」' : '已改回「待對帳」');
    render(document.getElementById('main-content'));
  }

  function exportGeneralCSV(eventId) {
    const event = cachedEvents.find(e => e.id === eventId);
    const headers = ['報名編號', '代表人', '代表人手機', '繳費方式', '後五碼', '對帳狀態', '參加者姓名', '葷素', '上車點', '身分證字號', '西元生日', '地址', '所選項目', '個人小計'];
    const rows = [];
    cachedRegs.forEach(r => {
      (r.members || []).forEach(m => {
        const md = m.member_data || {};
        const itemsText = (Array.isArray(m.selected_items) ? m.selected_items : []).map(it => `${it.name}x${it.qty}`).join(' / ');
        rows.push([
          r.reg_code, r.rep_name, r.rep_phone,
          r.payment_method === 'cash' ? '現場繳費' : '銀行匯款',
          r.transfer_last5 || '',
          r.payment_status === 'paid' ? '已收款' : '待對帳',
          m.member_name, md.diet || '', md.pickup_point || '',
          md.id_number || '', md.solar_birth || '', md.address || '',
          itemsText, m.subtotal || 0
        ]);
      });
    });
    Utils.downloadCSV(`${event.title}_報名明細.csv`, headers, rows);
    App.toast('已匯出報名明細 CSV');
  }

  // ---- 新增活動 Modal ----
  function openNewEventModal() {
    const today = new Date().toISOString().slice(0, 10);
    const defaultDeadline = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 16);

    App.openModal(
      '＋ 新增宮廟活動',
      `
        <div class="form-group">
          <label class="field-label">活動類型<span class="req">*</span></label>
          <div class="chip-group">
            <label class="chip-label checked">
              <input type="radio" name="ne-type" value="banshi" checked onchange="Admin.toggleNewEventType('banshi')" /> 辦事（問事專屬模式）
            </label>
            <label class="chip-label">
              <input type="radio" name="ne-type" value="general" onchange="Admin.toggleNewEventType('general')" /> 一般收費活動（進香／法會／點燈）
            </label>
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group full">
            <label class="field-label">活動名稱<span class="req">*</span></label>
            <input type="text" id="ne-title" placeholder="例：115年12月05日 新莊慈聖宮 辦事" />
          </div>
          <div class="form-group">
            <label class="field-label">活動／問事日期<span class="req">*</span></label>
            <input type="date" id="ne-date" value="${today}" />
          </div>
          <div class="form-group">
            <label class="field-label">正式報名截止時間（超過則變逾期候補）</label>
            <input type="datetime-local" id="ne-deadline" value="${defaultDeadline}" />
          </div>
          <div class="form-group full">
            <label class="field-label">活動說明</label>
            <textarea id="ne-desc" rows="2" placeholder="輸入注意事項、集合時間等"></textarea>
          </div>
        </div>

        <div class="sub-box" style="margin-bottom:14px;">
          <label style="display:flex; align-items:center; gap:8px; font-weight:700; cursor:pointer;">
            <input type="checkbox" id="ne-vol-only" style="width:17px; height:17px; accent-color:var(--primary);"
              onchange="document.getElementById('ne-vol-opts').style.display=this.checked?'block':'none'" />
            僅限志工參加（隱藏於公開首頁，產生志工專屬連結）
          </label>
          <div id="ne-vol-opts" style="display:none; margin-top:12px;">
            <div class="form-group" style="margin-bottom:10px;">
              <label class="field-label">通關密語（選填，留空則志工點專屬連結直接報名）</label>
              <input type="text" id="ne-access-code" placeholder="留空表示免密語；亦可設如：1688" />
            </div>
            <label style="display:flex; align-items:center; gap:8px; font-size:14.5px; cursor:pointer;">
              <input type="checkbox" id="ne-req-roster" style="width:16px; height:16px; accent-color:var(--primary);" />
              同時驗證「志工名冊」手機號碼（僅名冊內啟用之志工可報名）
            </label>
          </div>
        </div>

        <div id="ne-general-fields" style="display:none;">
          <div class="sub-box" style="margin-bottom:12px;">
            <label class="field-label">啟用收集欄位（勾選）</label>
            <div class="chip-group" style="margin-top:6px;">
              <label class="chip-label"><input type="checkbox" id="ne-f-lunar" /> 農曆生辰</label>
              <label class="chip-label"><input type="checkbox" id="ne-f-zodiac" /> 生肖</label>
              <label class="chip-label"><input type="checkbox" id="ne-f-addr" checked /> 地址</label>
              <label class="chip-label"><input type="checkbox" id="ne-f-diet" checked /> 葷素</label>
              <label class="chip-label"><input type="checkbox" id="ne-f-id" /> 身分證(保險)</label>
              <label class="chip-label"><input type="checkbox" id="ne-f-solar" /> 西元生日(保險)</label>
            </div>
          </div>

          <div class="form-group">
            <label class="field-label">匯款帳號資訊</label>
            <input type="text" id="ne-bank" placeholder="例：台灣銀行 (004) 帳號 1234-5678-9012 戶名：新莊慈聖宮" />
          </div>

          <div class="form-group">
            <label class="field-label">收費項目（每行一項，格式：項目名稱,金額）</label>
            <textarea id="ne-items" rows="3" placeholder="消災祈福燈,500&#10;贊普桌,1500&#10;隨喜功德,0"></textarea>
          </div>
        </div>

        <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:14px;">
          <button class="btn btn-outline" onclick="App.closeModal()">取消</button>
          <button class="btn btn-primary" onclick="Admin.submitNewEvent()">建立並上架活動 ✓</button>
        </div>
      `,
      { maxWidth: '680px' }
    );
  }

  function toggleNewEventType(type) {
    document.getElementById('ne-general-fields').style.display = type === 'general' ? 'block' : 'none';
  }

  async function submitNewEvent() {
    const type = document.querySelector('input[name="ne-type"]:checked').value;
    const title = document.getElementById('ne-title').value.trim();
    const date = document.getElementById('ne-date').value;
    const deadline = document.getElementById('ne-deadline').value;
    const desc = document.getElementById('ne-desc').value.trim();

    if (!title || !date) {
      App.toast('請填寫活動名稱與活動日期');
      return;
    }

    let enabled_fields = { lunar_birth: true, shichen: true, zodiac: true, address: true };
    let items = [];
    let bank_info = '';

    if (type === 'general') {
      enabled_fields = {
        lunar_birth: document.getElementById('ne-f-lunar').checked,
        zodiac: document.getElementById('ne-f-zodiac').checked,
        address: document.getElementById('ne-f-addr').checked,
        diet: document.getElementById('ne-f-diet').checked,
        id_number: document.getElementById('ne-f-id').checked,
        solar_birth: document.getElementById('ne-f-solar').checked,
        pickup_point: false
      };
      bank_info = document.getElementById('ne-bank').value.trim();
      const rawItems = document.getElementById('ne-items').value.trim().split('\n').filter(Boolean);
      items = rawItems.map(line => {
        const [name, priceStr] = line.split(/[,，]/);
        return {
          id: Utils.uid(),
          name: (name || '報名項目').trim(),
          price: Number(priceStr) || 0,
          allow_multiple: true
        };
      });
    }

    const isVolOnly = document.getElementById('ne-vol-only').checked;
    const accessCode = isVolOnly ? document.getElementById('ne-access-code').value.trim() : '';
    const reqRoster = isVolOnly ? document.getElementById('ne-req-roster').checked : false;

    try {
      const created = await Store.createEvent({
        event_type: type,
        title,
        description: desc || (type === 'banshi' ? '每張問事單限問兩事（換符令不在此限）。本活動為隨喜功德。' : ''),
        event_date: date,
        registration_deadline: deadline || null,
        status: 'open',
        max_participants: null,
        enabled_fields,
        bank_info,
        items,
        is_volunteer_only: isVolOnly,
        access_code: accessCode,
        require_volunteer_roster: reqRoster
      });

      adminView = 'events';
      selectedEventId = created.id;
      App.closeModal();
      App.toast(isVolOnly ? '已建立志工限定活動！可點「複製志工專屬連結」分享至志工群組' : '已成功建立新活動並同步至雲端！');
      render(document.getElementById('main-content'));
    } catch (err) {
      App.toast('建立失敗：' + (err.message || ''));
    }
  }

  return {
    render,
    setAdminView,
    copyVolunteerLink,
    setVolSearch,
    addVolunteer,
    openBatchVolunteerModal,
    submitBatchVolunteers,
    toggleVolunteerActive,
    removeVolunteer,
    exportVolunteersCSV,
    doLogin,
    logout,
    selectEvent,
    toggleEventStatus,
    openEditDeadlineModal,
    saveDeadline,
    setBanshiTab,
    updateQueueNumber,
    renumberAllSequential,
    autoFillQueueNumbers,
    moveRegGroup,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDragEnd,
    onDrop,
    splitSheet,
    mergeToSheet,
    reviewLateReg,
    previewAllSheets,
    previewSingleSheet,
    exportBanshiCSV,
    openOnsiteAddModal,
    onOnsiteYearChange,
    onsiteLookupPhone,
    fillOnsiteFromSaved,
    enforceOnsiteTopicLimit,
    submitOnsiteAdd,
    setGeneralSearch,
    setGeneralFilter,
    togglePaid,
    exportGeneralCSV,
    openNewEventModal,
    toggleNewEventType,
    submitNewEvent
  };
})();
