/**
 * 雲端正式版 — 純信徒前台 (Supabase Async)
 */
window.Frontend = (() => {
  let formState = null;
  let cachedEvents = [];

  function isPastDeadline(event) {
    if (!event.registration_deadline) return false;
    return Date.now() > new Date(event.registration_deadline).getTime();
  }

  // ---- 1. 活動列表首頁 ----
  async function renderHome(container) {
    container.innerHTML = `<div class="card" style="text-align:center; padding:32px;"><p class="muted">正在載入近期活動...</p></div>`;
    try {
      const [events, countsMap] = await Promise.all([
        Store.getEvents(false),
        Store.getEventApprovedCounts()
      ]);
      cachedEvents = events;

      container.innerHTML = `
        <div class="section-heading">
          <span>近期開放活動</span>
          <button class="btn btn-outline btn-sm" onclick="App.navigate('lookup')">查詢報名／補填後五碼</button>
        </div>
        ${events.length === 0 ? `<div class="card"><p class="muted">目前尚未開放任何活動，敬請期待。</p></div>` : ''}
        ${events.map(ev => {
          const isBanshi = ev.event_type === 'banshi';
          const pastDeadline = isPastDeadline(ev);
          const count = countsMap[ev.id] || 0;
          const isClosed = ev.status === 'closed';
          const isFull = !isBanshi && ev.max_participants && count >= ev.max_participants;

          return `
            <div class="card event-card">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
                <div>
                  <span class="badge ${isBanshi ? 'badge-banshi' : 'badge-general'}">
                    ${isBanshi ? '辦事（問事）' : '宮廟活動'}
                  </span>
                  ${isClosed
                    ? `<span class="badge badge-gray">已關閉報名</span>`
                    : pastDeadline
                      ? `<span class="badge badge-late">超過截止日（開放逾期加單候補）</span>`
                      : `<span class="badge badge-open">正式報名中</span>`
                  }
                </div>
                <span class="muted">活動日期：<strong>${Utils.esc(Utils.toRocDate(ev.event_date))}</strong></span>
              </div>

              <h3 style="margin:4px 0; font-size:21px;">${Utils.esc(ev.title)}</h3>
              <p style="margin:0; color:#443e3a;">${Utils.esc(ev.description)}</p>

              <div class="event-meta">
                <span>正式截止：${Utils.esc(Utils.formatDateTime(ev.registration_deadline))}</span>
                ${!isBanshi ? `
                  <span>目前已確認人次：${count}${ev.max_participants ? ' / ' + ev.max_participants : ''}</span>
                  <span>費用：依所選項目自動計價</span>
                ` : ''}
              </div>

              <div style="margin-top:8px;">
                ${isClosed || isFull
                  ? `<button class="btn btn-outline btn-block" disabled>${isFull ? '名額已滿' : '已結束報名'}</button>`
                  : `<button class="btn ${pastDeadline ? 'btn-gold' : 'btn-primary'} btn-block" onclick="Frontend.openRegister('${ev.id}')">
                      ${pastDeadline ? '填寫逾期加單候補表單 →' : '立即線上報名 →'}
                    </button>`
                }
              </div>
            </div>
          `;
        }).join('')}
      `;
    } catch (err) {
      console.error(err);
      container.innerHTML = `<div class="alert alert-danger">無法載入活動資料，請檢查網路連線或稍後再試。（${Utils.esc(err.message || '')}）</div>`;
    }
  }

  function createEmptyMember(event, prefill = {}, options = {}) {
    const parsedLunar = Utils.parseLunarString(prefill.lunar_birth || '');
    const autoZodiac = prefill.zodiac || (parsedLunar.rocYear ? Utils.getZodiacByRocYear(parsedLunar.rocYear) : '');
    return {
      _uid: Utils.uid(),
      member_name: prefill.member_name || '',
      sameAddressAsPrimary: Boolean(options.sameAddressAsPrimary),
      lunarParts: parsedLunar,
      member_data: {
        lunar_birth: prefill.lunar_birth || Utils.buildLunarString(parsedLunar),
        shichen: prefill.shichen || '',
        zodiac: autoZodiac,
        address: prefill.address || '',
        diet: prefill.diet || '葷食',
        id_number: prefill.id_number || '',
        solar_birth: prefill.solar_birth || '',
        pickup_point: prefill.pickup_point || (event.pickup_options?.[0] || '')
      },
      banshi: {
        topics: [],
        emotionStatus: '',
        talisman: {
          huanxian: false,
          huanxianType: '單圈',
          pingan: false,
          chefu: false,
          chefuPlate: '',
          xiaoren: false,
          bingfu: false,
          bixie: false,
          other: ''
        },
        summary1: '',
        summary2: ''
      },
      generalQty: {}
    };
  }

  async function openDirectEvent(eventId) {
    const main = document.getElementById('main-content');
    main.innerHTML = `<div class="card" style="text-align:center; padding:32px;"><p class="muted">正在載入活動資料...</p></div>`;
    try {
      const event = await Store.getEventByDirectLink(eventId);
      if (!event) {
        main.innerHTML = `
          <div class="card" style="text-align:center; padding:32px;">
            <h3 style="margin-top:0;">找不到此活動</h3>
            <p class="muted">此專屬連結可能已失效或活動尚未開放。</p>
            <button class="btn btn-primary" onclick="App.navigate('home')">前往公開活動列表</button>
          </div>
        `;
        return;
      }
      if (event.status === 'closed') {
        main.innerHTML = `
          <div class="card" style="text-align:center; padding:32px;">
            <span class="badge badge-gray">已關閉報名</span>
            <h3 style="margin:10px 0 6px;">${Utils.esc(event.title)}</h3>
            <p class="muted">本活動目前已結束報名，感謝您的參與。</p>
            <button class="btn btn-outline" onclick="App.navigate('home')">前往公開活動列表</button>
          </div>
        `;
        return;
      }

      const needsVerify = Boolean(event.has_access_code || event.require_volunteer_roster);
      if (needsVerify) {
        renderVolunteerGate(main, event);
      } else {
        startRegisterWithEvent(event);
      }
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">載入專屬活動失敗：${Utils.esc(err.message || '')}</div>`;
    }
  }

  function renderVolunteerGate(container, event) {
    window._pendingVolunteerEvent = event;
    container.innerHTML = `
      <div class="card" style="max-width:520px; margin:20px auto;">
        <div style="margin-bottom:8px;">
          <span class="badge badge-general">志工限定活動</span>
          <span class="badge ${event.event_type === 'banshi' ? 'badge-banshi' : 'badge-gray'}">${event.event_type === 'banshi' ? '辦事（問事）' : '宮廟活動'}</span>
        </div>
        <h2 style="margin:6px 0 8px;">${Utils.esc(event.title)}</h2>
        <p class="muted" style="margin:0 0 18px;">活動日期：${Utils.esc(Utils.toRocDate(event.event_date))}。本活動僅限慈聖宮志工參加，請完成下方驗證後進入報名。</p>

        ${event.has_access_code ? `
          <div class="form-group">
            <label class="field-label">通關密語<span class="req">*</span></label>
            <input type="password" id="vg-code" placeholder="請輸入廟方提供之通關密語" onkeydown="if(event.key==='Enter') Frontend.submitVolunteerGate()" />
          </div>
        ` : ''}

        ${event.require_volunteer_roster ? `
          <div class="form-group">
            <label class="field-label">志工登記手機號碼<span class="req">*</span></label>
            <input type="tel" id="vg-phone" placeholder="請輸入志工名冊內登記之手機" onkeydown="if(event.key==='Enter') Frontend.submitVolunteerGate()" />
          </div>
        ` : ''}

        <div id="vg-err"></div>
        <button class="btn btn-primary btn-block" id="vg-btn" onclick="Frontend.submitVolunteerGate()">驗證並進入報名 →</button>
      </div>
    `;
  }

  async function submitVolunteerGate() {
    const event = window._pendingVolunteerEvent;
    if (!event) return;
    const codeEl = document.getElementById('vg-code');
    const phoneEl = document.getElementById('vg-phone');
    const errBox = document.getElementById('vg-err');
    const btn = document.getElementById('vg-btn');

    const code = codeEl ? codeEl.value.trim() : '';
    const phone = phoneEl ? phoneEl.value.trim() : '';

    if (event.has_access_code && !code) {
      errBox.innerHTML = `<div class="alert alert-warn">請輸入通關密語</div>`;
      return;
    }
    if (event.require_volunteer_roster && !phone) {
      errBox.innerHTML = `<div class="alert alert-warn">請輸入志工登記手機號碼</div>`;
      return;
    }

    if (btn) { btn.disabled = true; btn.textContent = '驗證中...'; }
    try {
      const res = await Store.verifyVolunteerAccess(event.id, code, phone);
      if (!res.ok) {
        const msg =
          res.reason === 'wrong_code'
            ? '通關密語不正確，請重新確認。'
            : res.reason === 'not_volunteer'
              ? '查無此手機號碼，本活動僅限慈聖宮志工名冊內啟用之志工參加。如需建檔請洽廟方。'
              : '驗證失敗，請稍後再試。';
        errBox.innerHTML = `<div class="alert alert-danger">${msg}</div>`;
        if (btn) { btn.disabled = false; btn.textContent = '驗證並進入報名 →'; }
        return;
      }
      App.toast(res.volunteer ? `歡迎志工 ${res.volunteer.name}！` : '驗證通過！');
      startRegisterWithEvent(event, res.volunteer || null);
    } catch (err) {
      errBox.innerHTML = `<div class="alert alert-danger">驗證過程發生錯誤：${Utils.esc(err.message || '')}</div>`;
      if (btn) { btn.disabled = false; btn.textContent = '驗證並進入報名 →'; }
    }
  }

  function startRegisterWithEvent(event, volunteerPrefill = null) {
    const firstMember = createEmptyMember(event, volunteerPrefill ? { member_name: volunteerPrefill.name } : {});
    formState = {
      event,
      rep_name: volunteerPrefill ? volunteerPrefill.name : '',
      rep_phone: volunteerPrefill ? volunteerPrefill.phone : '',
      payment_method: event.event_type === 'banshi' ? 'free' : 'cash',
      transfer_last5: '',
      note: '',
      saveContacts: true,
      savePin: '',
      members: [firstMember]
    };
    App.navigate('register');
  }

  async function openRegister(eventId) {
    let event = cachedEvents.find(e => e.id === eventId);
    if (!event) event = await Store.getEventById(eventId);
    if (!event) {
      App.toast('找不到該活動');
      return;
    }
    startRegisterWithEvent(event);
  }

  function renderRegister(container) {
    if (!formState || !formState.event) {
      App.navigate('home');
      return;
    }
    const event = formState.event;
    const isBanshi = event.event_type === 'banshi';
    const pastDeadline = isPastDeadline(event);
    const totalAmount = computeTotalAmount(event);

    container.innerHTML = `
      <div style="margin-bottom:12px;">
        <button class="btn btn-outline btn-sm" onclick="App.navigate('home')">← 返回活動列表</button>
      </div>

      <div class="card">
        ${event.is_volunteer_only ? `<span class="badge badge-general">志工限定活動</span>` : ''}
        <span class="badge ${isBanshi ? 'badge-banshi' : 'badge-general'}">${isBanshi ? '辦事（問事）報名' : '活動報名'}</span>
        <h2 style="margin:8px 0 6px;">${Utils.esc(event.title)}</h2>
        <p class="muted" style="margin:0;">活動日期：${Utils.esc(Utils.toRocDate(event.event_date))} ｜ 正式截止：${Utils.esc(Utils.formatDateTime(event.registration_deadline))}</p>
      </div>

      ${pastDeadline ? `
        <div class="alert alert-warn">
          <strong>目前已超過正式報名截止時間</strong><br>
          您仍可填寫送出，系統將自動標記為<strong>「逾期報名／候補加單」</strong>，須經廟方後台人員審核核准後方算加單成功。
        </div>
      ` : ''}

      <div class="card">
        <div class="card-title">1. 代表人聯絡資料</div>
        <div class="alert alert-info" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <strong>曾經報名過？</strong> 可從雲端一鍵帶入全家人資料，免重新選擇！
          </div>
          <button type="button" class="btn btn-gold btn-sm" onclick="Frontend.openCloudImportModal()">帶入歷史親友資料</button>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label class="field-label">代表人姓名<span class="req">*</span></label>
            <input type="text" id="rep_name" value="${Utils.esc(formState.rep_name)}" placeholder="請輸入代表人姓名"
              oninput="Frontend.updateRep('rep_name', this.value)" />
          </div>
          <div class="form-group">
            <label class="field-label">代表人手機<span class="req">*</span></label>
            <input type="tel" id="rep_phone" value="${Utils.esc(formState.rep_phone)}" placeholder="例：0912345678"
              oninput="Frontend.updateRep('rep_phone', this.value)" />
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title" style="justify-content:space-between;">
          <span>2. 參加人員資料（共 ${formState.members.length} 位）</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="Frontend.addMember()">＋ 新增一位親友</button>
        </div>
        ${isBanshi ? `
          <div class="alert alert-info" style="font-size:14px;">
            <strong>辦事規則提醒：</strong>每張問事單<strong>限問兩事</strong>（換符令不在此限）。若同行親友僅問 1 件事（含或不含換符令），廟方系統將自動合併列於主問事單的「問事概要」中。
          </div>
        ` : ''}

        <div id="members-list">
          ${formState.members.map((m, idx) => renderMemberCard(event, m, idx)).join('')}
        </div>

        <button type="button" class="btn btn-outline btn-block" onclick="Frontend.addMember()">＋ 再新增一位同行家人／親友</button>
      </div>

      <div class="card">
        <div class="card-title">3. ${isBanshi ? '備註與常用資料保存' : '繳費方式與常用資料保存'}</div>

        ${!isBanshi ? `
          <div class="form-group">
            <label class="field-label">繳費方式<span class="req">*</span></label>
            <div class="chip-group">
              <label class="chip-label ${formState.payment_method === 'cash' ? 'checked' : ''}">
                <input type="radio" name="pay_method" value="cash" ${formState.payment_method === 'cash' ? 'checked' : ''}
                  onchange="Frontend.updateRep('payment_method', 'cash', true)" /> 現場繳費
              </label>
              <label class="chip-label ${formState.payment_method === 'transfer' ? 'checked' : ''}">
                <input type="radio" name="pay_method" value="transfer" ${formState.payment_method === 'transfer' ? 'checked' : ''}
                  onchange="Frontend.updateRep('payment_method', 'transfer', true)" /> 銀行匯款
              </label>
            </div>
          </div>

          ${formState.payment_method === 'transfer' ? `
            <div class="sub-box" style="margin-bottom:14px;">
              <div><strong>廟方匯款資訊：</strong>${Utils.esc(event.bank_info || '請洽廟方人員')}</div>
              <div class="form-group" style="margin-top:10px; margin-bottom:0;">
                <label class="field-label">匯款帳號後五碼（可先送出報名，匯款後再回來輸入手機補填）</label>
                <input type="text" maxlength="5" value="${Utils.esc(formState.transfer_last5)}" placeholder="若已匯款請填 5 碼數字，尚未匯款可留空"
                  oninput="Frontend.updateRep('transfer_last5', this.value)" />
              </div>
            </div>
          ` : ''}
        ` : `
          <div class="alert alert-success" style="margin-bottom:14px;">
            <strong>本辦事活動為隨喜功德</strong>，無須線上繳費或匯款對帳。
          </div>
        `}

        <div class="form-group">
          <label class="field-label">給廟方的備註（選填）</label>
          <textarea rows="2" placeholder="${isBanshi ? '若有特殊需求請填寫於此（如偏好時間等，廟方會盡量安排）' : '若有特殊需求請填寫於此'}" oninput="Frontend.updateRep('note', this.value)">${Utils.esc(formState.note)}</textarea>
        </div>

        <div class="sub-box">
          <label style="display:flex; align-items:center; gap:8px; font-weight:700; cursor:pointer;">
            <input type="checkbox" style="width:18px; height:18px; accent-color:var(--primary);"
              ${formState.saveContacts ? 'checked' : ''}
              onchange="Frontend.updateRep('saveContacts', this.checked, true)" />
            將本次填寫的親友資料儲存至雲端（下次換手機也能一鍵帶入，免重選）
          </label>
          ${formState.saveContacts ? `
            <div class="form-group" style="margin-top:10px; margin-bottom:0;">
              <label class="field-label">設定 4 碼查詢密碼（或您的出生月日，供下次帶入驗證用）</label>
              <input type="text" maxlength="8" value="${Utils.esc(formState.savePin)}" placeholder="例：1234 或 0728"
                oninput="Frontend.updateRep('savePin', this.value)" />
            </div>
          ` : ''}
        </div>
      </div>

      <div class="sticky-summary">
        <div>
          <div style="font-size:14px; opacity:0.85;">共 <strong>${formState.members.length}</strong> 位報名</div>
          <div style="font-size:20px; font-weight:800;">
            ${isBanshi ? '隨喜功德' : `總計金額：NT$ ${totalAmount.toLocaleString()}`}
          </div>
        </div>
        <button type="button" id="submit-reg-btn" class="btn ${pastDeadline ? 'btn-gold' : 'btn-primary'}" onclick="Frontend.submitForm()">
          ${pastDeadline ? '送出逾期加單申請 ✓' : '確認送出報名 ✓'}
        </button>
      </div>
    `;
  }

  function renderLunarSelectHTML(idx, m, required) {
    const lp = m.lunarParts || { rocYear: '', month: '', day: '', isLeap: false };
    const years = Utils.getRocYearOptions();
    const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
    const days = Array.from({ length: 30 }, (_, i) => String(i + 1).padStart(2, '0'));

    return `
      <div class="form-group full">
        <label class="field-label">出生日期（農曆）${required ? '<span class="req">*</span>' : ''}</label>
        <div class="lunar-select-row">
          <select onchange="Frontend.updateLunarPart(${idx}, 'rocYear', this.value)">
            <option value="">請選民國年</option>
            ${years.map(y => `<option value="${y.value}" ${lp.rocYear === y.value ? 'selected' : ''}>${y.label}</option>`).join('')}
          </select>
          <select onchange="Frontend.updateLunarPart(${idx}, 'month', this.value)">
            <option value="">請選農曆月</option>
            ${months.map(mm => `<option value="${mm}" ${lp.month === mm ? 'selected' : ''}>${parseInt(mm, 10)} 月</option>`).join('')}
          </select>
          <select onchange="Frontend.updateLunarPart(${idx}, 'day', this.value)">
            <option value="">請選農曆日</option>
            ${days.map(dd => `<option value="${dd}" ${lp.day === dd ? 'selected' : ''}>${parseInt(dd, 10)} 日</option>`).join('')}
          </select>
          <label class="leap-toggle">
            <input type="checkbox" ${lp.isLeap ? 'checked' : ''} onchange="Frontend.updateLunarPart(${idx}, 'isLeap', this.checked)" />
            閏月
          </label>
        </div>
      </div>
    `;
  }

  function renderMemberCard(event, m, idx) {
    const isBanshi = event.event_type === 'banshi';
    const f = event.enabled_fields || {};
    const topics = m.banshi.topics || [];
    const atLimit = topics.length >= 2;
    const allTopics = ['事業', '運途', '感情', '身體', '收驚制煞', '其他'];

    return `
      <div class="member-card">
        <div class="member-card-header">
          <h4>${idx === 0 ? '第 1 位（代表人／主問事人）' : `第 ${idx + 1} 位（同行親友）`}</h4>
          <div style="display:flex; gap:8px;">
            ${idx === 0 ? `<button type="button" class="btn btn-outline btn-sm" onclick="Frontend.copyRepNameToFirst()">同代表人姓名</button>` : ''}
            ${formState.members.length > 1 ? `<button type="button" class="btn btn-danger-outline btn-sm" onclick="Frontend.removeMember(${idx})">移除</button>` : ''}
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group full">
            <label class="field-label">姓名<span class="req">*</span></label>
            <input type="text" value="${Utils.esc(m.member_name)}" placeholder="請輸入真實姓名"
              oninput="Frontend.updateMember(${idx}, 'member_name', this.value)" />
          </div>

          ${(isBanshi || f.lunar_birth) ? renderLunarSelectHTML(idx, m, isBanshi) : ''}

          ${(isBanshi || f.shichen) ? `
            <div class="form-group">
              <label class="field-label">出生時辰</label>
              <select onchange="Frontend.updateMemberData(${idx}, 'shichen', this.value)">
                ${Utils.SHICHEN_OPTIONS.map(opt => `
                  <option value="${opt.value}" ${m.member_data.shichen === opt.value ? 'selected' : ''}>${opt.label}</option>
                `).join('')}
              </select>
            </div>
          ` : ''}

          ${(isBanshi || f.zodiac) ? `
            <div class="form-group">
              <label class="field-label">生肖${isBanshi ? '<span class="req">*</span>' : ''} <span class="muted" style="font-weight:400;">（選年自動預選，可微調）</span></label>
              <select onchange="Frontend.updateMemberData(${idx}, 'zodiac', this.value)">
                <option value="">請選擇生肖</option>
                ${Utils.ZODIAC_OPTIONS.map(z => `<option value="${z}" ${m.member_data.zodiac === z ? 'selected' : ''}>${z}</option>`).join('')}
              </select>
            </div>
          ` : ''}

          ${(!isBanshi && f.solar_birth) ? `
            <div class="form-group">
              <label class="field-label">西元出生日期（保險用）</label>
              <input type="date" value="${Utils.esc(m.member_data.solar_birth)}"
                oninput="Frontend.updateMemberData(${idx}, 'solar_birth', this.value)" />
            </div>
          ` : ''}

          ${(!isBanshi && f.id_number) ? `
            <div class="form-group">
              <label class="field-label">身分證字號（保險用）</label>
              <input type="text" value="${Utils.esc(m.member_data.id_number)}" placeholder="例：F123456789"
                oninput="Frontend.updateMemberData(${idx}, 'id_number', this.value)" />
            </div>
          ` : ''}

          ${(!isBanshi && f.diet) ? `
            <div class="form-group">
              <label class="field-label">飲食習慣</label>
              <select onchange="Frontend.updateMemberData(${idx}, 'diet', this.value)">
                <option value="葷食" ${m.member_data.diet === '葷食' ? 'selected' : ''}>葷食</option>
                <option value="素食" ${m.member_data.diet === '素食' ? 'selected' : ''}>素食</option>
              </select>
            </div>
          ` : ''}

          ${(!isBanshi && f.pickup_point && event.pickup_options?.length) ? `
            <div class="form-group">
              <label class="field-label">上車地點</label>
              <select onchange="Frontend.updateMemberData(${idx}, 'pickup_point', this.value)">
                ${event.pickup_options.map(opt => `<option value="${Utils.esc(opt)}" ${m.member_data.pickup_point === opt ? 'selected' : ''}>${Utils.esc(opt)}</option>`).join('')}
              </select>
            </div>
          ` : ''}

          ${(isBanshi || f.address) ? `
            <div class="form-group full">
              <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                <label class="field-label">現居地址${isBanshi ? '<span class="req">*</span>' : ''}</label>
                ${idx > 0 ? `
                  <label style="display:inline-flex; align-items:center; gap:6px; font-size:14px; font-weight:700; color:var(--primary); cursor:pointer;">
                    <input type="checkbox" style="width:16px; height:16px; accent-color:var(--primary);"
                      ${m.sameAddressAsPrimary ? 'checked' : ''}
                      onchange="Frontend.toggleSameAddress(${idx}, this.checked)" />
                    同主問人地址
                  </label>
                ` : ''}
              </div>
              <input type="text" id="member-addr-${idx}"
                value="${Utils.esc(idx > 0 && m.sameAddressAsPrimary ? (formState.members[0]?.member_data?.address || '') : m.member_data.address)}"
                placeholder="${idx > 0 && m.sameAddressAsPrimary ? '將自動同步主問人地址' : '例：新北市新莊區中正路...'}"
                ${idx > 0 && m.sameAddressAsPrimary ? 'disabled style="background:#f5efe6; color:#5f5853;"' : ''}
                oninput="Frontend.updateMemberData(${idx}, 'address', this.value)" />
            </div>
          ` : ''}
        </div>

        ${isBanshi ? renderBanshiFields(m, idx, allTopics, topics, atLimit) : renderGeneralItemsFields(event, m, idx)}
      </div>
    `;
  }

  function renderBanshiFields(m, idx, allTopics, topics, atLimit) {
    const t = m.banshi.talisman;
    return `
      <div style="margin-top:8px;">
        <label class="field-label">請示事項（最多勾選 2 項，已選 <strong style="color:var(--primary);">${topics.length}/2</strong>）</label>
        <div class="chip-group" style="margin-top:6px;">
          ${allTopics.map(topic => {
            const checked = topics.includes(topic);
            const disabled = !checked && atLimit;
            return `
              <label class="chip-label ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}">
                <input type="checkbox" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}
                  onchange="Frontend.toggleBanshiTopic(${idx}, '${topic}')" />
                ${topic}
              </label>
            `;
          }).join('')}
        </div>

        ${topics.includes('感情') ? `
          <div class="sub-box">
            <label class="field-label">感情狀態（必填）<span class="req">*</span></label>
            <div class="chip-group" style="margin-top:6px;">
              ${['未婚', '已婚', '離婚'].map(st => `
                <label class="chip-label ${m.banshi.emotionStatus === st ? 'checked' : ''}">
                  <input type="radio" name="emo_${idx}" value="${st}" ${m.banshi.emotionStatus === st ? 'checked' : ''}
                    onchange="Frontend.setEmotionStatus(${idx}, '${st}')" />
                  ${st}
                </label>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="talisman-box">
          <div class="talisman-box-title">換符令／換線專區（不計入「限問兩事」上限，可自由加勾）</div>
          <div class="chip-group">
            <label class="chip-label ${t.pingan ? 'checked' : ''}">
              <input type="checkbox" ${t.pingan ? 'checked' : ''} onchange="Frontend.toggleTalisman(${idx}, 'pingan', this.checked)" /> 平安符
            </label>
            <label class="chip-label ${t.chefu ? 'checked' : ''}">
              <input type="checkbox" ${t.chefu ? 'checked' : ''} onchange="Frontend.toggleTalisman(${idx}, 'chefu', this.checked)" /> 車符
            </label>
            <label class="chip-label ${t.xiaoren ? 'checked' : ''}">
              <input type="checkbox" ${t.xiaoren ? 'checked' : ''} onchange="Frontend.toggleTalisman(${idx}, 'xiaoren', this.checked)" /> 小人符
            </label>
            <label class="chip-label ${t.bingfu ? 'checked' : ''}">
              <input type="checkbox" ${t.bingfu ? 'checked' : ''} onchange="Frontend.toggleTalisman(${idx}, 'bingfu', this.checked)" /> 病符
            </label>
            <label class="chip-label ${t.bixie ? 'checked' : ''}">
              <input type="checkbox" ${t.bixie ? 'checked' : ''} onchange="Frontend.toggleTalisman(${idx}, 'bixie', this.checked)" /> 避邪符
            </label>
            <label class="chip-label ${t.huanxian ? 'checked' : ''}">
              <input type="checkbox" ${t.huanxian ? 'checked' : ''} onchange="Frontend.toggleTalisman(${idx}, 'huanxian', this.checked)" /> 換線
            </label>
          </div>

          ${t.chefu ? `
            <div class="sub-box" style="background:#fff; margin-top:8px;">
              <label class="field-label">車符 — 車牌號碼（選填，多台可用頓號分隔）：</label>
              <input type="text" style="margin-top:6px;" value="${Utils.esc(t.chefuPlate || '')}" placeholder="例：ABC-1234"
                oninput="Frontend.updateTalismanField(${idx}, 'chefuPlate', this.value)" />
            </div>
          ` : ''}

          ${t.huanxian ? `
            <div class="sub-box" style="background:#fff; margin-top:8px;">
              <label class="field-label">換線樣式：</label>
              <div class="chip-group" style="margin-top:4px;">
                ${['單圈', '三圈'].map(ht => `
                  <label class="chip-label ${t.huanxianType === ht ? 'checked' : ''}">
                    <input type="radio" name="hx_${idx}" value="${ht}" ${t.huanxianType === ht ? 'checked' : ''}
                      onchange="Frontend.setHuanxianType(${idx}, '${ht}')" />
                    ${ht}
                  </label>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div class="form-group" style="margin-top:10px; margin-bottom:0;">
            <input type="text" value="${Utils.esc(t.other)}" placeholder="其他符令（選填，如：生意符、鎮宅符）"
              oninput="Frontend.updateTalismanOther(${idx}, this.value)" />
          </div>
        </div>

        <div class="form-grid" style="margin-top:12px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="field-label">問事第一項說明${topics[0] ? `（${topics[0]}）` : ''}</label>
            <textarea rows="2" placeholder="簡述第一件想請示的內容（列印時自動合併於問事概要）"
              oninput="Frontend.updateBanshiSummaryField(${idx}, 'summary1', this.value)">${Utils.esc(m.banshi.summary1 || '')}</textarea>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="field-label">問事第二項說明${topics[1] ? `（${topics[1]}）` : '（選填）'}</label>
            <textarea rows="2" placeholder="若有第二件事請填寫於此（列印時自動合併於問事概要）"
              oninput="Frontend.updateBanshiSummaryField(${idx}, 'summary2', this.value)">${Utils.esc(m.banshi.summary2 || '')}</textarea>
          </div>
        </div>
      </div>
    `;
  }

  function renderGeneralItemsFields(event, m, idx) {
    const items = event.items || [];
    if (items.length === 0) return '';
    return `
      <div style="margin-top:10px;">
        <label class="field-label">選擇報名項目（可複選）<span class="req">*</span></label>
        <div style="display:flex; flex-direction:column; gap:8px; margin-top:6px;">
          ${items.map(it => {
            const qty = m.generalQty[it.id] || 0;
            return `
              <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 12px; border:1.5px solid ${qty > 0 ? 'var(--primary)' : '#d6ccbc'}; border-radius:10px; background:${qty > 0 ? 'var(--primary-light)' : '#fff'};">
                <div>
                  <div style="font-weight:700;">${Utils.esc(it.name)}</div>
                  <div class="muted">NT$ ${Number(it.price).toLocaleString()}</div>
                </div>
                ${it.allow_multiple ? `
                  <div style="display:flex; align-items:center; gap:8px;">
                    <button type="button" class="btn btn-outline btn-sm" onclick="Frontend.changeGeneralQty(${idx}, '${it.id}', -1)">－</button>
                    <strong style="min-width:24px; text-align:center;">${qty}</strong>
                    <button type="button" class="btn btn-outline btn-sm" onclick="Frontend.changeGeneralQty(${idx}, '${it.id}', 1)">＋</button>
                  </div>
                ` : `
                  <label class="chip-label ${qty > 0 ? 'checked' : ''}" style="padding:6px 12px;">
                    <input type="checkbox" ${qty > 0 ? 'checked' : ''} onchange="Frontend.toggleGeneralItem(${idx}, '${it.id}', this.checked)" />
                    ${qty > 0 ? '已選擇' : '選擇'}
                  </label>
                `}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function computeTotalAmount(event) {
    if (event.event_type === 'banshi') return 0;
    const itemMap = new Map((event.items || []).map(it => [it.id, Number(it.price) || 0]));
    return formState.members.reduce((sum, m) => {
      let sub = 0;
      Object.entries(m.generalQty || {}).forEach(([id, qty]) => {
        sub += (itemMap.get(id) || 0) * (qty || 0);
      });
      return sum + sub;
    }, 0);
  }

  function updateRep(key, val, rerender = false) {
    formState[key] = val;
    if (rerender) renderRegister(document.getElementById('main-content'));
  }

  function copyRepNameToFirst() {
    if (!formState.rep_name.trim()) {
      App.toast('請先填寫上方代表人姓名');
      return;
    }
    formState.members[0].member_name = formState.rep_name.trim();
    renderRegister(document.getElementById('main-content'));
  }

  function addMember(prefill = {}) {
    const primaryAddr = formState.members[0]?.member_data?.address || '';
    const isCompanion = formState.members.length > 0;
    const mergedPrefill = isCompanion && !prefill.address ? { ...prefill, address: primaryAddr } : prefill;
    formState.members.push(createEmptyMember(formState.event, mergedPrefill, { sameAddressAsPrimary: isCompanion }));
    renderRegister(document.getElementById('main-content'));
  }

  function removeMember(idx) {
    formState.members.splice(idx, 1);
    if (formState.members[0]) {
      formState.members[0].sameAddressAsPrimary = false;
    }
    renderRegister(document.getElementById('main-content'));
  }

  function updateMember(idx, key, val) {
    formState.members[idx][key] = val;
  }

  function updateMemberData(idx, key, val) {
    formState.members[idx].member_data[key] = val;
    if (idx === 0 && key === 'address') {
      formState.members.forEach((m, i) => {
        if (i > 0 && m.sameAddressAsPrimary) {
          m.member_data.address = val;
          const el = document.getElementById(`member-addr-${i}`);
          if (el) el.value = val;
        }
      });
    }
  }

  function toggleSameAddress(idx, checked) {
    const m = formState.members[idx];
    if (!m) return;
    m.sameAddressAsPrimary = checked;
    if (checked) {
      m.member_data.address = formState.members[0]?.member_data?.address || '';
    }
    renderRegister(document.getElementById('main-content'));
  }

  function updateLunarPart(idx, part, val) {
    const m = formState.members[idx];
    m.lunarParts[part] = val;
    m.member_data.lunar_birth = Utils.buildLunarString(m.lunarParts);
    if (part === 'rocYear' && val) {
      m.member_data.zodiac = Utils.getZodiacByRocYear(val);
      renderRegister(document.getElementById('main-content'));
    }
  }

  function toggleBanshiTopic(idx, topic) {
    const list = formState.members[idx].banshi.topics;
    const pos = list.indexOf(topic);
    if (pos >= 0) {
      list.splice(pos, 1);
      if (topic === '感情') formState.members[idx].banshi.emotionStatus = '';
    } else {
      if (list.length >= 2) {
        App.toast('每張問事單限問兩事（換符令請勾選下方專區）');
        return;
      }
      list.push(topic);
    }
    renderRegister(document.getElementById('main-content'));
  }

  function setEmotionStatus(idx, val) {
    formState.members[idx].banshi.emotionStatus = val;
    renderRegister(document.getElementById('main-content'));
  }

  function toggleTalisman(idx, key, checked) {
    formState.members[idx].banshi.talisman[key] = checked;
    renderRegister(document.getElementById('main-content'));
  }

  function setHuanxianType(idx, val) {
    formState.members[idx].banshi.talisman.huanxianType = val;
    renderRegister(document.getElementById('main-content'));
  }

  function updateTalismanOther(idx, val) {
    formState.members[idx].banshi.talisman.other = val;
  }

  function updateTalismanField(idx, key, val) {
    formState.members[idx].banshi.talisman[key] = val;
  }

  function updateBanshiSummaryField(idx, key, val) {
    formState.members[idx].banshi[key] = val;
  }

  function toggleGeneralItem(idx, itemId, checked) {
    formState.members[idx].generalQty[itemId] = checked ? 1 : 0;
    renderRegister(document.getElementById('main-content'));
  }

  function changeGeneralQty(idx, itemId, delta) {
    const cur = formState.members[idx].generalQty[itemId] || 0;
    formState.members[idx].generalQty[itemId] = Math.max(0, cur + delta);
    renderRegister(document.getElementById('main-content'));
  }

  // ---- 雲端常用親友帶入 ----
  function openCloudImportModal() {
    App.openModal(
      '帶入雲端歷史親友資料',
      `
        <p class="muted" style="margin-top:0;">輸入上次登記的<strong>代表人手機</strong>與<strong>查詢密碼</strong>，即可跨手機帶入全家人資料。</p>
        <div class="form-grid">
          <div class="form-group">
            <label class="field-label">代表人手機</label>
            <input type="tel" id="imp-phone" value="${Utils.esc(formState.rep_phone)}" placeholder="例：0912345678" />
          </div>
          <div class="form-group">
            <label class="field-label">查詢密碼</label>
            <input type="password" id="imp-pin" placeholder="請輸入上次設定的密碼" />
          </div>
        </div>
        <button class="btn btn-primary btn-block" onclick="Frontend.doCloudLookup()">查詢親友名單</button>
        <div id="imp-result" style="margin-top:16px;"></div>
      `
    );
  }

  async function doCloudLookup() {
    const phone = document.getElementById('imp-phone').value.trim();
    const pin = document.getElementById('imp-pin').value.trim();
    const resBox = document.getElementById('imp-result');
    resBox.innerHTML = `<p class="muted">查詢中...</p>`;
    try {
      const res = await Store.lookupSavedContacts(phone, pin);
      if (!res.ok) {
        resBox.innerHTML = `<div class="alert alert-danger">${res.reason === 'not_found' ? '查無此手機號碼的雲端資料' : '查詢密碼不正確，請重新確認'}</div>`;
        return;
      }
      if (!res.members || !res.members.length) {
        resBox.innerHTML = `<div class="alert alert-warn">此帳號目前沒有已儲存的親友資料。</div>`;
        return;
      }
      window._cloudFoundMembers = res.members;
      window._cloudFoundPhone = phone;
      window._cloudFoundPin = pin;
      resBox.innerHTML = `
        <div class="alert alert-success">找到 <strong>${res.members.length}</strong> 位常用親友，請勾選本次要報名的人員：</div>
        <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;">
          ${res.members.map((m, i) => `
            <label class="chip-label checked" style="justify-content:flex-start;">
              <input type="checkbox" class="imp-chk" value="${i}" checked />
              <div>
                <strong>${Utils.esc(m.member_name)}</strong>
                <span class="muted">（${Utils.esc(m.lunar_birth || '')}${Utils.esc(m.shichen || '')} ${Utils.esc(m.zodiac || '')}）</span>
              </div>
            </label>
          `).join('')}
        </div>
        <button class="btn btn-success btn-block" onclick="Frontend.applyCloudImport()">一鍵帶入勾選人員</button>
      `;
    } catch (err) {
      resBox.innerHTML = `<div class="alert alert-danger">查詢失敗：${Utils.esc(err.message || '')}</div>`;
    }
  }

  function applyCloudImport() {
    const chks = Array.from(document.querySelectorAll('.imp-chk:checked')).map(el => Number(el.value));
    if (chks.length === 0) {
      App.toast('請至少勾選一位親友');
      return;
    }
    const isReplacingEmpty = formState.members.length === 1 && !formState.members[0].member_name.trim();
    const existingPrimaryAddr = isReplacingEmpty
      ? (window._cloudFoundMembers[chks[0]]?.address || '').trim()
      : (formState.members[0]?.member_data?.address || '').trim();

    const picked = chks.map((i, orderIdx) => {
      const saved = window._cloudFoundMembers[i];
      const isPrimary = isReplacingEmpty && orderIdx === 0;
      const savedAddr = (saved.address || '').trim();
      const sameAsPrimary = !isPrimary && (!savedAddr || savedAddr === existingPrimaryAddr);
      const prefill = sameAsPrimary ? { ...saved, address: existingPrimaryAddr } : saved;
      return createEmptyMember(formState.event, prefill, { sameAddressAsPrimary: sameAsPrimary });
    });

    if (isReplacingEmpty) {
      formState.members = picked;
    } else {
      formState.members.push(...picked);
    }
    if (!formState.rep_phone) formState.rep_phone = window._cloudFoundPhone;
    if (!formState.rep_name && picked[0]) formState.rep_name = picked[0].member_name;
    formState.savePin = window._cloudFoundPin;
    App.closeModal();
    App.toast(`已成功帶入 ${picked.length} 位親友資料！`);
    renderRegister(document.getElementById('main-content'));
  }

  // ---- 送出報名（含雲端重複報名確認） ----
  async function submitForm(forceDuplicate = false) {
    const event = formState.event;
    const isBanshi = event.event_type === 'banshi';

    if (!formState.rep_name.trim() || !formState.rep_phone.trim()) {
      App.toast('請填寫代表人姓名與手機號碼');
      return;
    }

    for (let i = 0; i < formState.members.length; i++) {
      const m = formState.members[i];
      if (i > 0 && m.sameAddressAsPrimary) {
        m.member_data.address = formState.members[0]?.member_data?.address || '';
      }
      if (!m.member_name.trim()) {
        App.toast(`請填寫第 ${i + 1} 位參加者姓名`);
        return;
      }
      if (isBanshi) {
        const lp = m.lunarParts || {};
        if (!lp.rocYear || !lp.month || !lp.day) {
          App.toast(`第 ${i + 1} 位（${m.member_name}）請選擇完整的農曆出生「民國年、月、日」`);
          return;
        }
        m.member_data.lunar_birth = Utils.buildLunarString(lp);
        if (!m.member_data.zodiac.trim() || !m.member_data.address.trim()) {
          App.toast(`第 ${i + 1} 位（${m.member_name}）請選擇生肖並填寫現居地址`);
          return;
        }
        const hasTopic = m.banshi.topics.length > 0;
        const hasTalisman = Utils.formatTalismanLines(m.banshi.talisman).length > 0;
        if (!hasTopic && !hasTalisman) {
          App.toast(`第 ${i + 1} 位（${m.member_name}）請至少勾選一項「請示事項」或「換符令」`);
          return;
        }
        if (m.banshi.topics.includes('感情') && !m.banshi.emotionStatus) {
          App.toast(`第 ${i + 1} 位（${m.member_name}）勾選感情時，請選擇未婚／已婚／離婚`);
          return;
        }
      } else {
        if (event.enabled_fields?.lunar_birth && m.lunarParts) {
          m.member_data.lunar_birth = Utils.buildLunarString(m.lunarParts);
        }
        const chosen = Object.values(m.generalQty || {}).some(q => q > 0);
        if ((event.items || []).length > 0 && !chosen) {
          App.toast(`第 ${i + 1} 位（${m.member_name}）請至少選擇一個報名項目`);
          return;
        }
      }
    }

    const btn = document.getElementById('submit-reg-btn');
    if (btn) { btn.disabled = true; btn.textContent = '處理中...'; }

    try {
      if (!forceDuplicate) {
        const memberNames = formState.members.map(m => m.member_name.trim());
        const dup = await Store.checkDuplicateRegistration(event.id, formState.rep_phone.trim(), memberNames);
        if (dup.hasDuplicate) {
          if (btn) { btn.disabled = false; btn.textContent = isPastDeadline(event) ? '送出逾期加單申請 ✓' : '確認送出報名 ✓'; }
          const reasons = [];
          if (dup.samePhoneCount > 0) {
            reasons.push(`手機號碼 <strong>${Utils.esc(formState.rep_phone.trim())}</strong> 在本場活動已有 <strong>${dup.samePhoneCount}</strong> 筆報名紀錄`);
          }
          if (dup.matchedNames && dup.matchedNames.length > 0) {
            reasons.push(`姓名 <strong>${Utils.esc(dup.matchedNames.join('、'))}</strong> 已出現在本場活動的報名名單中`);
          }
          App.openModal(
            '偵測到可能重複報名',
            `
              <div class="alert alert-warn">
                系統偵測到以下重複資訊：
                <ul style="margin:8px 0 0; padding-left:20px;">
                  ${reasons.map(r => `<li>${r}</li>`).join('')}
                </ul>
              </div>
              <p>請問您是否仍要送出這筆報名？若不確定，可先取消並至「查詢／補件」輸入手機號碼查看原紀錄。</p>
              <div style="display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap; margin-top:16px;">
                <button class="btn btn-outline" onclick="App.closeModal()">返回檢查／取消送出</button>
                <button class="btn btn-primary" onclick="App.closeModal(); Frontend.submitForm(true);">確認仍要送出報名 ✓</button>
              </div>
            `
          );
          return;
        }
      }

      const pastDeadline = isPastDeadline(event);
      const totalAmount = computeTotalAmount(event);
      const itemMap = new Map((event.items || []).map(it => [it.id, it]));

      const membersPayload = formState.members.map(m => {
        if (isBanshi) {
          return {
            member_name: m.member_name.trim(),
            member_data: m.member_data,
            selected_items: m.banshi,
            subtotal: 0
          };
        } else {
          const selectedArr = [];
          let sub = 0;
          Object.entries(m.generalQty || {}).forEach(([id, qty]) => {
            if (qty > 0 && itemMap.has(id)) {
              const it = itemMap.get(id);
              selectedArr.push({ item_id: id, name: it.name, price: Number(it.price), qty });
              sub += Number(it.price) * qty;
            }
          });
          return {
            member_name: m.member_name.trim(),
            member_data: m.member_data,
            selected_items: selectedArr,
            subtotal: sub
          };
        }
      });

      const created = await Store.createRegistration(
        {
          event_id: event.id,
          submission_type: pastDeadline ? 'late' : 'normal',
          approval_status: pastDeadline ? 'pending_review' : 'approved',
          rep_name: formState.rep_name.trim(),
          rep_phone: formState.rep_phone.trim(),
          total_amount: totalAmount,
          payment_method: isBanshi ? 'free' : formState.payment_method,
          transfer_last5: formState.transfer_last5.trim(),
          payment_status: isBanshi ? 'na' : 'pending',
          note: formState.note.trim()
        },
        membersPayload,
        event
      );

      if (formState.saveContacts && formState.savePin.trim()) {
        await Store.upsertSavedContacts(formState.rep_phone.trim(), formState.savePin.trim(), membersPayload);
      }

      renderSuccess(document.getElementById('main-content'), event, created);
    } catch (err) {
      console.error(err);
      App.toast('送出失敗：' + (err.message || '請稍後再試'));
      if (btn) { btn.disabled = false; btn.textContent = isPastDeadline(event) ? '送出逾期加單申請 ✓' : '確認送出報名 ✓'; }
    }
  }

  function renderSuccess(container, event, reg) {
    const isLate = reg.submission_type === 'late';
    const isBanshi = event.event_type === 'banshi';
    container.innerHTML = `
      <div class="card" style="text-align:center;">
        <div style="font-size:46px;">${isLate ? '' : ''}</div>
        <h2 style="margin:8px 0; color:${isLate ? 'var(--warn)' : 'var(--success)'};">
          ${isLate ? '已送出「逾期加單候補」申請' : '報名成功！'}
        </h2>
        <p>${Utils.esc(event.title)}</p>
        ${isLate ? `
          <div class="alert alert-warn" style="text-align:left;">
            因已超過正式報名截止時間，您的資料已進入<strong>廟方審核名單</strong>。您可隨時至「查詢／補件」輸入手機號碼查看審核進度。
          </div>
        ` : ''}

        ${!isBanshi ? `
          <div class="reg-code-box">
            <div class="muted">報名編號（日後只要至「查詢／補件」輸入代表人手機號碼即可查詢）</div>
            <div class="reg-code-text">${Utils.esc(reg.reg_code)}</div>
            <button class="btn btn-outline btn-sm" style="margin-top:8px;" onclick="Frontend.copyRegCode('${reg.reg_code}')">複製報名編號</button>
          </div>
        ` : `
          <p class="muted" style="margin:12px 0 16px;">日後只要至「查詢／補件」輸入代表人手機號碼，即可查詢報名狀態。</p>
        `}

        <div style="text-align:left; background:#faf7f2; padding:14px; border-radius:10px; margin-bottom:16px;">
          <div><strong>代表人：</strong>${Utils.esc(reg.rep_name)}（${Utils.esc(reg.rep_phone)}）</div>
          <div><strong>報名人數：</strong>${reg.members.length} 位（${reg.members.map(m => Utils.esc(m.member_name)).join('、')}）</div>
          ${!isBanshi ? `
            <div><strong>應繳總金額：</strong>NT$ ${reg.total_amount.toLocaleString()}（${reg.payment_method === 'cash' ? '現場繳費' : '銀行匯款'}）</div>
            ${reg.payment_method === 'transfer' ? `<div><strong>匯款後五碼：</strong>${Utils.esc(reg.transfer_last5 || '尚未填寫（可稍後至「查詢／補件」補填）')}</div>` : ''}
          ` : `<div><strong>費用說明：</strong>隨喜功德</div>`}
        </div>

        <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
          <button class="btn btn-primary" onclick="App.navigate('home')">返回活動首頁</button>
          <button class="btn btn-outline" onclick="App.navigate('lookup')">前往查詢／補件頁</button>
        </div>
      </div>
    `;
  }

  // ---- 4. 查詢報名與補填後五碼（只需手機號碼） ----
  function renderLookup(container) {
    container.innerHTML = `
      <div class="card">
        <div class="card-title">查詢報名狀態 ／ 補填匯款後五碼</div>
        <p class="muted" style="margin-top:0;">只要輸入您的<strong>代表人手機號碼</strong>，即可查詢所有報名紀錄。</p>
        <div class="form-group">
          <label class="field-label">代表人手機號碼</label>
          <input type="tel" id="lk-phone" placeholder="例：0912345678" onkeydown="if(event.key==='Enter') Frontend.doLookup()" />
        </div>
        <button class="btn btn-primary btn-block" onclick="Frontend.doLookup()">查詢報名紀錄</button>
      </div>
      <div id="lk-result"></div>
    `;
  }

  async function doLookup() {
    const phone = document.getElementById('lk-phone').value.trim();
    const out = document.getElementById('lk-result');
    if (!phone) {
      out.innerHTML = `<div class="alert alert-warn">請輸入手機號碼。</div>`;
      return;
    }
    out.innerHTML = `<div class="card"><p class="muted">查詢雲端紀錄中...</p></div>`;
    try {
      const list = await Store.findRegistrationsByPhone(phone);
      if (!list.length) {
        out.innerHTML = `<div class="alert alert-danger">查無此手機號碼（${Utils.esc(phone)}）的報名紀錄，請確認是否輸入正確。</div>`;
        return;
      }

      const approvalMap = {
        approved: '<span class="badge badge-open">正式報名／已核准</span>',
        pending_review: '<span class="badge badge-late">逾期加單待廟方審核</span>',
        rejected: '<span class="badge badge-danger">未通過加單審核</span>'
      };
      const payMap = {
        na: '',
        pending: '<span class="badge badge-late">待對帳／未收款</span>',
        paid: '<span class="badge badge-open">已確認收款</span>',
        cancelled: '<span class="badge badge-danger">已取消</span>'
      };

      out.innerHTML = `
        <div class="muted" style="margin-bottom:10px;">共找到 <strong>${list.length}</strong> 筆報名紀錄：</div>
        ${list.map(rec => {
          const isBanshi = rec.event?.event_type === 'banshi';
          return `
            <div class="card">
              <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                <strong>${Utils.esc(rec.event?.title || '')}</strong>
                <div>${approvalMap[rec.approval_status] || ''} ${payMap[rec.payment_status] || ''}</div>
              </div>
              <div style="margin-bottom:12px;">
                ${!isBanshi ? `<div><strong>報名編號：</strong>${Utils.esc(rec.reg_code)} ｜ <span class="muted">${Utils.esc(Utils.formatDateTime(rec.created_at))}</span></div>` : `<div><strong>報名時間：</strong><span class="muted">${Utils.esc(Utils.formatDateTime(rec.created_at))}</span></div>`}
                <div><strong>代表人：</strong>${Utils.esc(rec.rep_name)}（${Utils.esc(rec.rep_phone)}）</div>
                <div><strong>參加人員：</strong>${(rec.members || []).map(m => Utils.esc(m.member_name)).join('、')}</div>
                ${!isBanshi ? `<div><strong>應繳金額：</strong>NT$ ${Number(rec.total_amount || 0).toLocaleString()}</div>` : ''}
              </div>

              ${!isBanshi && rec.payment_method === 'transfer' && rec.payment_status === 'pending' ? `
                <div class="sub-box">
                  <label class="field-label">補填／更新匯款帳號後五碼</label>
                  <div style="display:flex; gap:8px; margin-top:6px;">
                    <input type="text" id="lk-last5-${rec.id}" maxlength="5" value="${Utils.esc(rec.transfer_last5 || '')}" placeholder="請輸入匯款後 5 碼" />
                    <button class="btn btn-primary" onclick="Frontend.saveLast5('${rec.id}', '${Utils.esc(phone)}')">儲存後五碼</button>
                  </div>
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      `;
    } catch (err) {
      out.innerHTML = `<div class="alert alert-danger">查詢失敗：${Utils.esc(err.message || '')}</div>`;
    }
  }

  function copyRegCode(code) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code)
        .then(() => App.toast('已複製報名編號！'))
        .catch(() => fallbackCopy(code));
    } else {
      fallbackCopy(code);
    }
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      App.toast('已複製報名編號！');
    } catch (e) {
      App.toast('請直接長按編號或截圖保存');
    }
  }

  async function saveLast5(regId, phone) {
    const val = document.getElementById(`lk-last5-${regId}`).value.trim();
    if (!val || val.length < 4) {
      App.toast('請輸入正確的匯款帳號後五碼');
      return;
    }
    try {
      await Store.updateTransferLast5Public(regId, phone, val);
      App.toast('已成功更新匯款後五碼！');
      doLookup();
    } catch (err) {
      App.toast('更新失敗：' + (err.message || ''));
    }
  }

  return {
    renderHome,
    openDirectEvent,
    submitVolunteerGate,
    openRegister,
    renderRegister,
    updateRep,
    copyRepNameToFirst,
    addMember,
    removeMember,
    updateMember,
    updateMemberData,
    toggleSameAddress,
    updateLunarPart,
    toggleBanshiTopic,
    setEmotionStatus,
    toggleTalisman,
    setHuanxianType,
    updateTalismanOther,
    updateTalismanField,
    updateBanshiSummaryField,
    toggleGeneralItem,
    changeGeneralQty,
    openCloudImportModal,
    doCloudLookup,
    applyCloudImport,
    submitForm,
    renderLookup,
    doLookup,
    copyRegCode,
    saveLast5
  };
})();
