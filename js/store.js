/**
 * 雲端正式版資料層 (Supabase PostgreSQL + Auth + RLS)
 * 所有方法均為 async，供前台 index.html 與後台 admin.html 共用
 */
window.Store = (() => {
  const { SUPABASE_URL, SUPABASE_KEY } = window.CLOUD_CONFIG;
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  // ---- Events ----
  async function getEvents(includeDraft = false) {
    let q = sb.from('events').select('*').order('event_date', { ascending: false }).order('created_at', { ascending: false });
    if (!includeDraft) {
      q = q.in('status', ['open', 'closed']).eq('is_volunteer_only', false);
    }
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }

  async function getEventById(id) {
    const { data, error } = await sb.from('events').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data || null;
  }

  async function getEventByDirectLink(id) {
    const { data, error } = await sb.rpc('get_event_by_direct_link', { p_event_id: id });
    if (error) throw error;
    return data || null;
  }

  async function verifyVolunteerAccess(eventId, accessCode = '', phone = '') {
    const { data, error } = await sb.rpc('verify_volunteer_access', {
      p_event_id: eventId,
      p_access_code: String(accessCode || '').trim(),
      p_phone: String(phone || '').trim()
    });
    if (error) throw error;
    return data || { ok: false, reason: 'error' };
  }

  async function getEventApprovedCounts() {
    const { data, error } = await sb.rpc('get_event_approved_counts');
    if (error) {
      console.warn('get_event_approved_counts error:', error);
      return {};
    }
    const map = {};
    (data || []).forEach(row => {
      map[row.event_id] = Number(row.approved_count) || 0;
    });
    return map;
  }

  async function createEvent(eventData) {
    const id = Utils.uid();
    const row = {
      id,
      event_type: eventData.event_type,
      title: eventData.title,
      description: eventData.description || '',
      event_date: eventData.event_date,
      registration_deadline: eventData.registration_deadline ? new Date(eventData.registration_deadline).toISOString() : null,
      status: eventData.status || 'open',
      max_participants: eventData.max_participants || null,
      enabled_fields: eventData.enabled_fields || {},
      pickup_options: eventData.pickup_options || [],
      items: eventData.items || [],
      bank_info: eventData.bank_info || '',
      is_volunteer_only: Boolean(eventData.is_volunteer_only),
      access_code: String(eventData.access_code || '').trim(),
      require_volunteer_roster: Boolean(eventData.require_volunteer_roster)
    };
    const { data, error } = await sb.from('events').insert(row).select().single();
    if (error) throw error;
    return data;
  }

  async function updateEvent(id, patch) {
    const clean = { ...patch };
    if ('registration_deadline' in clean) {
      clean.registration_deadline = clean.registration_deadline
        ? new Date(clean.registration_deadline).toISOString()
        : null;
    }
    const { data, error } = await sb.from('events').update(clean).eq('id', id).select().single();
    if (error) throw error;
    return data;
  }

  // ---- Registrations ----
  async function getRegistrationsByEvent(eventId) {
    const { data: regs, error: e1 } = await sb
      .from('registrations')
      .select('*')
      .eq('event_id', eventId)
      .order('created_at', { ascending: true });
    if (e1) throw e1;
    if (!regs || regs.length === 0) return [];

    const regIds = regs.map(r => r.id);
    const { data: members, error: e2 } = await sb
      .from('registration_members')
      .select('*')
      .in('registration_id', regIds)
      .order('created_at', { ascending: true });
    if (e2) throw e2;

    const byReg = new Map();
    (members || []).forEach(m => {
      if (!byReg.has(m.registration_id)) byReg.set(m.registration_id, []);
      byReg.get(m.registration_id).push(m);
    });

    return regs.map(r => ({
      ...r,
      members: byReg.get(r.id) || []
    }));
  }

  async function createRegistration(regPayload, membersPayload, eventObj) {
    const regId = Utils.uid();
    const regCode = Utils.generateRegCode(Math.floor(Math.random() * 9000));

    const newReg = {
      id: regId,
      reg_code: regCode,
      event_id: regPayload.event_id,
      submission_type: regPayload.submission_type || 'normal',
      approval_status: regPayload.approval_status || 'approved',
      rep_name: regPayload.rep_name,
      rep_phone: regPayload.rep_phone,
      total_amount: regPayload.total_amount || 0,
      payment_method: regPayload.payment_method || 'free',
      transfer_last5: regPayload.transfer_last5 || '',
      payment_status: regPayload.payment_status || 'na',
      note: regPayload.note || ''
    };

    // 注意：不加 .select()，讓匿名信徒送出時不會觸發 SELECT RLS 權限阻擋
    const { error: e1 } = await sb.from('registrations').insert(newReg);
    if (e1) throw e1;

    const baseMs = Date.now();
    let preparedMembers = membersPayload.map((m, idx) => ({
      id: Utils.uid(),
      registration_id: regId,
      member_name: m.member_name,
      member_data: { ...(m.member_data || {}), _order: idx },
      selected_items: m.selected_items || {},
      subtotal: m.subtotal || 0,
      sheet_group_id: null,
      is_primary_on_sheet: true,
      queue_number: null,
      created_at: new Date(baseMs + idx * 10).toISOString()
    }));

    if (eventObj && eventObj.event_type === 'banshi') {
      preparedMembers = Utils.assignBanshiSheetGroups(preparedMembers);
    }

    const { error: e2 } = await sb.from('registration_members').insert(preparedMembers);
    if (e2) throw e2;

    return {
      ...newReg,
      created_at: new Date().toISOString(),
      members: preparedMembers
    };
  }

  async function findRegistrationsByPhone(repPhone) {
    const { data, error } = await sb.rpc('lookup_registrations_by_phone', {
      p_phone: String(repPhone || '').trim()
    });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }

  async function updateTransferLast5Public(regId, repPhone, last5) {
    const { data, error } = await sb.rpc('update_transfer_last5', {
      p_reg_id: regId,
      p_phone: String(repPhone || '').trim(),
      p_last5: String(last5 || '').trim()
    });
    if (error) throw error;
    return Boolean(data);
  }

  async function checkDuplicateRegistration(eventId, repPhone, memberNames = []) {
    const { data, error } = await sb.rpc('check_duplicate_registration', {
      p_event_id: eventId,
      p_phone: String(repPhone || '').trim(),
      p_names: memberNames.map(n => String(n || '').trim()).filter(Boolean)
    });
    if (error) {
      console.warn('checkDuplicateRegistration error:', error);
      return { hasDuplicate: false, samePhoneCount: 0, matchedNames: [] };
    }
    return data || { hasDuplicate: false, samePhoneCount: 0, matchedNames: [] };
  }

  async function updateRegistration(regId, patch) {
    const { data, error } = await sb.from('registrations').update(patch).eq('id', regId).select().single();
    if (error) throw error;
    return data;
  }

  // ---- Banshi Sheet Group / Queue Controls (Admin) ----
  async function setSheetQueueNumber(sheetGroupId, queueNum) {
    const val = (queueNum === '' || queueNum === null || isNaN(Number(queueNum))) ? null : Number(queueNum);
    const { error } = await sb
      .from('registration_members')
      .update({ queue_number: val })
      .eq('sheet_group_id', sheetGroupId)
      .eq('is_primary_on_sheet', true);
    if (error) throw error;
  }

  // 同報名人（同 registration_id）的所有獨立問事單共用同一個主號
  async function setRegistrationQueueNumber(registrationId, queueNum) {
    const val = (queueNum === '' || queueNum === null || isNaN(Number(queueNum))) ? null : Number(queueNum);
    const { error } = await sb
      .from('registration_members')
      .update({ queue_number: val })
      .eq('registration_id', registrationId)
      .eq('is_primary_on_sheet', true);
    if (error) throw error;
  }

  // 批次更新多個報名人的主號（拖曳排序／撞號順延／一鍵重排用）
  async function batchSetRegistrationQueueNumbers(pairs) {
    await Promise.all(
      pairs.map(({ registrationId, queueNum }) => setRegistrationQueueNumber(registrationId, queueNum))
    );
  }

  async function splitMemberToOwnSheet(memberId) {
    const { error } = await sb
      .from('registration_members')
      .update({
        sheet_group_id: Utils.uid(),
        is_primary_on_sheet: true,
        queue_number: null
      })
      .eq('id', memberId);
    if (error) throw error;
  }

  async function mergeMemberIntoSheet(memberId, targetSheetGroupId) {
    const { error } = await sb
      .from('registration_members')
      .update({
        sheet_group_id: targetSheetGroupId,
        is_primary_on_sheet: false,
        queue_number: null
      })
      .eq('id', memberId);
    if (error) throw error;
  }

  // ---- Saved Contacts (雲端常用親友庫) ----
  async function lookupSavedContacts(repPhone, pin, isAdminBypass = false) {
    const phone = String(repPhone || '').trim();
    if (isAdminBypass) {
      const { data, error } = await sb
        .from('saved_contacts')
        .select('members_json')
        .eq('rep_phone', phone)
        .maybeSingle();
      if (error) throw error;
      if (!data) return { ok: false, reason: 'not_found' };
      return { ok: true, members: data.members_json || [] };
    }

    const { data, error } = await sb.rpc('lookup_saved_contacts', {
      p_phone: phone,
      p_pin_hash: Utils.simpleHash(pin)
    });
    if (error) throw error;
    return data || { ok: false, reason: 'not_found' };
  }

  async function upsertSavedContacts(repPhone, pin, newMembers) {
    const phone = String(repPhone || '').trim();
    if (!phone || !pin) return;
    const cleanMembers = newMembers.map(m => ({
      member_name: m.member_name,
      lunar_birth: m.member_data?.lunar_birth || '',
      shichen: m.member_data?.shichen || '',
      zodiac: m.member_data?.zodiac || '',
      address: m.member_data?.address || '',
      diet: m.member_data?.diet || '葷食',
      id_number: m.member_data?.id_number || '',
      solar_birth: m.member_data?.solar_birth || ''
    }));
    const { error } = await sb.rpc('upsert_saved_contacts', {
      p_phone: phone,
      p_pin_hash: Utils.simpleHash(pin),
      p_members: cleanMembers
    });
    if (error) console.warn('upsertSavedContacts error:', error);
  }

  // ---- Volunteers (志工名冊管理) ----
  async function getVolunteers() {
    const { data, error } = await sb
      .from('volunteers')
      .select('*')
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function createVolunteer(vol) {
    const row = {
      id: Utils.uid(),
      name: String(vol.name || '').trim(),
      phone: String(vol.phone || '').trim(),
      role: String(vol.role || '').trim(),
      note: String(vol.note || '').trim(),
      is_active: true
    };
    const { data, error } = await sb.from('volunteers').insert(row).select().single();
    if (error) throw error;
    return data;
  }

  async function batchUpsertVolunteers(list) {
    const rows = list
      .filter(v => v.name && v.phone)
      .map(v => ({
        name: String(v.name).trim(),
        phone: String(v.phone).trim(),
        role: String(v.role || '').trim(),
        note: String(v.note || '').trim(),
        is_active: true
      }));
    if (rows.length === 0) return [];
    const { data, error } = await sb.from('volunteers').upsert(rows, { onConflict: 'phone' }).select();
    if (error) throw error;
    return data || [];
  }

  async function updateVolunteer(id, patch) {
    const { data, error } = await sb.from('volunteers').update(patch).eq('id', id).select().single();
    if (error) throw error;
    return data;
  }

  async function deleteVolunteer(id) {
    const { error } = await sb.from('volunteers').delete().eq('id', id);
    if (error) throw error;
  }

  // ---- Admin Auth (Supabase Auth Email + Password) ----
  async function getAdminSession() {
    const { data } = await sb.auth.getSession();
    return data?.session || null;
  }

  async function loginAdmin(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, message: error.message };
    return { ok: true, user: data.user };
  }

  async function logoutAdmin() {
    await sb.auth.signOut();
  }

  return {
    getEvents,
    getEventById,
    getEventByDirectLink,
    verifyVolunteerAccess,
    getEventApprovedCounts,
    createEvent,
    updateEvent,
    getRegistrationsByEvent,
    createRegistration,
    findRegistrationsByPhone,
    updateTransferLast5Public,
    checkDuplicateRegistration,
    updateRegistration,
    setSheetQueueNumber,
    setRegistrationQueueNumber,
    batchSetRegistrationQueueNumbers,
    splitMemberToOwnSheet,
    mergeMemberIntoSheet,
    lookupSavedContacts,
    upsertSavedContacts,
    getVolunteers,
    createVolunteer,
    batchUpsertVolunteers,
    updateVolunteer,
    deleteVolunteer,
    getAdminSession,
    loginAdmin,
    logoutAdmin
  };
})();
