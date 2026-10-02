import { supabase } from '../supabaseClient';
import { lookupPayment, isValidOrderCode, isValidPhone, CACHE_KEY } from './lookupService';

// ============================================================================
// HỆ THỐNG ÂM THANH HIỆU ỨNG (WEB AUDIO SYNTHESIZER)
// ============================================================================
let audioCtx = null;

const getAudioContext = () => {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
};

export const playAudioBeep = (type = 'success', enabled = true) => {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (type === 'success') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.frequency.setValueAtTime(659.25, now); // E5
      osc.frequency.setValueAtTime(880, now + 0.1); // A5

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc.start(now);
      osc.stop(now + 0.35);
    } else if (type === 'warning' || type === 'error') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.frequency.setValueAtTime(260, now);
      osc.frequency.setValueAtTime(180, now + 0.12);

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

      osc.start(now);
      osc.stop(now + 0.4);
    } else if (type === 'undo') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.25);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      osc.start(now);
      osc.stop(now + 0.25);
    }
  } catch (e) {
    console.warn('Không thể phát âm thanh hiệu ứng:', e);
  }
};

// ============================================================================
// TRỢ LÝ TRÍCH XUẤT MÃ TỪ QR HOẶC CHUỖI NHẬP
// ============================================================================
export const parseScanContent = (rawText) => {
  if (!rawText || typeof rawText !== 'string') return '';
  const text = rawText.trim();

  // 1. Nếu là URL (ví dụ: https://.../lookup?groupId=THNH-1234-5678 hoặc ?phone=0912...)
  if (text.startsWith('http://') || text.startsWith('https://')) {
    try {
      const url = new URL(text);
      const groupId = url.searchParams.get('groupId') || url.searchParams.get('group_id') || url.searchParams.get('code');
      const regId = url.searchParams.get('id') || url.searchParams.get('ticket');
      const phone = url.searchParams.get('phone');
      if (regId) return regId;
      if (groupId) return groupId;
      if (phone) return phone;
    } catch (e) {}
  }

  // 2. Định dạng UUID (36 ký tự phân tách bằng gạch ngang)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(text)) {
    return text.toLowerCase();
  }

  // 2b. Tìm UUID nhúng trong chuỗi văn bản dài
  const embeddedUuid = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (embeddedUuid) {
    return embeddedUuid[0].toLowerCase();
  }

  // 3. Trích xuất mã THNH-XXXX-XXXX
  const groupMatch = text.match(/THNH-[0-9]{4}-[0-9]{4}/i);
  if (groupMatch) {
    return groupMatch[0].toUpperCase();
  }

  // 4. Nếu có dạng THNH-XXXX-XXXX-YY
  const ticketSubMatch = text.match(/THNH-[0-9]{4}-[0-9]{4}-[0-9]{1,2}/i);
  if (ticketSubMatch) {
    return ticketSubMatch[0].toUpperCase();
  }

  return text;
};

// ============================================================================
// LẤY ĐƠN HÀNG VỪA THAO TÁC TRÊN TRANG CHÍNH (LOCAL SESSION DETECTOR)
// ============================================================================
export const getPendingOrderFromMainPage = () => {
  if (typeof window === 'undefined') return null;
  try {
    // 1. Kiểm tra đơn pending đặt vé trên trang chính
    const pendingRaw = localStorage.getItem('tohe_pending_order');
    if (pendingRaw) {
      const parsed = JSON.parse(pendingRaw);
      if (parsed?.orderCode || parsed?.groupId || parsed?.group_id) {
        const code = parsed.orderCode || parsed.groupId || parsed.group_id;
        return {
          source: 'pending_order',
          code: String(code).startsWith('THNH-') ? String(code) : `THNH-${code}`,
          buyerName: parsed.buyerName || parsed.buyer_name || 'Khách đặt vé',
          phone: parsed.buyerPhone || parsed.buyer_phone || '',
          planName: parsed.plan?.name || parsed.planName || 'Vé Workshop'
        };
      }
    }

    // 2. Kiểm tra bộ nhớ tra cứu gần nhất
    const lookupRaw = localStorage.getItem(CACHE_KEY);
    if (lookupRaw) {
      const parsed = JSON.parse(lookupRaw);
      const data = parsed.data || parsed;
      if (data?.group_id || data?.id) {
        return {
          source: 'cached_lookup',
          code: data.group_id || data.id,
          buyerName: data.buyer_name || 'Khách tra cứu',
          phone: data.buyer_phone || parsed.phone || '',
          planName: data.plan?.name || 'Vé Workshop'
        };
      }
    }
  } catch (e) {}
  return null;
};

// ============================================================================
// TÌM KIẾM ĐƠN HÀNG VÀ DANH SÁCH VÉ (TÍCH HỢP DATA TRANG CHÍNH)
// ============================================================================
export const searchBooking = async (inputQuery) => {
  const cleanInput = parseScanContent(inputQuery);
  if (!cleanInput) return { success: false, message: 'Vui lòng nhập từ khóa tìm kiếm' };

  try {
    // 0. ƯU TIÊN GỌI HÀM RPC TOÀN DIỆN get_checkin_booking (Chạy SECURITY DEFINER)
    // Giúp hoạt động chuẩn xác ngay cả khi Supabase bật RLS nghiêm ngặt
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('get_checkin_booking', {
      p_query: cleanInput
    });

    if (!rpcErr && rpcRes) {
      return rpcRes;
    }

    if (rpcErr) {
      console.warn('[CheckinService] Lỗi gọi get_checkin_booking:', rpcErr);
      return { success: false, message: rpcErr.message || 'Lỗi tra cứu đơn hàng từ hệ thống' };
    }

    return { success: false, message: `Không tìm thấy đơn vé nào với thông tin: "${cleanInput}"` };
  } catch (err) {
    console.error('Lỗi khi tra cứu đơn check-in:', err);
    return { success: false, message: 'Đã xảy ra lỗi khi tìm kiếm dữ liệu.' };
  }
};

// ============================================================================
// CHECK-IN MỘT VÉ
// ============================================================================
export const checkinTicket = async (registrationId) => {
  if (!registrationId) return { success: false, message: 'Thiếu ID vé' };

  // 1. Thử gọi RPC checkin_ticket (SECURITY DEFINER an toàn)
  try {
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('checkin_ticket', {
      p_ticket_id: registrationId
    });
    if (!rpcErr && rpcRes && rpcRes.success) {
      return { success: true, checkinTime: rpcRes.checkin_time };
    }
  } catch (e) {}

  // 2. Thao tác trực tiếp bảng checkin
  try {
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('checkin')
      .upsert({ user_id: registrationId, checkin_time: nowIso }, { onConflict: 'user_id' });

    if (!error) {
      return { success: true, checkinTime: nowIso };
    }
  } catch (err) {}

  // 3. Fallback sang Vite localhost API nếu có
  try {
    const res = await fetch('/api/localhost-checkin/checkin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success) return data;
    }
  } catch (e) {}

  return { success: false, message: 'Không thể ghi nhận check-in vào cơ sở dữ liệu' };
};

// ============================================================================
// HỦY / HOÀN TÁC CHECK-IN (UNDO)
// ============================================================================
export const undoCheckinTicket = async (registrationId) => {
  if (!registrationId) return { success: false, message: 'Thiếu ID vé' };

  // 1. Thử gọi RPC undo_checkin_ticket
  try {
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('undo_checkin_ticket', {
      p_ticket_id: registrationId
    });
    if (!rpcErr && rpcRes && rpcRes.success) {
      return { success: true };
    }
  } catch (e) {}

  // 2. Thao tác trực tiếp
  try {
    const { error } = await supabase
      .from('checkin')
      .delete()
      .eq('user_id', registrationId);

    if (!error) return { success: true };
  } catch (err) {}

  // 3. Fallback localhost API
  try {
    const res = await fetch('/api/localhost-checkin/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success) return data;
    }
  } catch (e) {}

  return { success: false, message: 'Không thể hủy check-in' };
};

// ============================================================================
// CHECK-IN TOÀN BỘ THÀNH VIÊN TRONG ĐƠN
// ============================================================================
export const checkinAllGroup = async (registrationIds = [], groupId = '') => {
  if (!Array.isArray(registrationIds) || registrationIds.length === 0) {
    return { success: false, message: 'Danh sách vé trống' };
  }

  // 1. Thử gọi RPC checkin_all_group nếu có groupId
  if (groupId) {
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('checkin_all_group', {
        p_group_id: groupId
      });
      if (!rpcErr && rpcRes && rpcRes.success) {
        return { success: true, count: rpcRes.count, checkinTime: rpcRes.checkin_time };
      }
    } catch (e) {}
  }

  // 2. Thao tác trực tiếp
  try {
    const nowIso = new Date().toISOString();
    const rows = registrationIds.map((id) => ({
      user_id: id,
      checkin_time: nowIso
    }));

    const { error } = await supabase
      .from('checkin')
      .upsert(rows, { onConflict: 'user_id' });

    if (!error) {
      return { success: true, count: rows.length, checkinTime: nowIso };
    }
  } catch (err) {}

  // 3. Fallback localhost API
  try {
    const res = await fetch('/api/localhost-checkin/checkin-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationIds, groupId })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success) return data;
    }
  } catch (e) {}

  return { success: false, message: 'Lỗi check-in toàn bộ nhóm' };
};

// ============================================================================
// XÁC NHẬN ĐÃ THANH TOÁN (MARK PAID) TẠI QUẦY
// ============================================================================
export const markPaymentPaid = async (groupId, paymentId) => {
  // 1. Gọi RPC confirm_payment của trang chính (SECURITY DEFINER)
  try {
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('confirm_payment', {
      p_payment_id: paymentId || null,
      p_group_id: groupId || null
    });
    if (!rpcErr && (rpcRes?.success || rpcRes === true)) {
      return { success: true };
    }
    if (rpcRes?.message) {
      return { success: false, message: rpcRes.message };
    }
  } catch (e) {
    console.warn('[markPaymentPaid] Lỗi gọi confirm_payment RPC:', e);
  }

  return { success: false, message: 'Không thể cập nhật trạng thái thanh toán qua RPC' };
};

// ============================================================================
// TẠO ĐƠN ĐẶT VÉ MẪU CHO MÔI TRƯỜNG LOCALHOST
// Sử dụng các gói plan thật của trang chính và gọi RPC create_booking chuẩn
// ============================================================================
export const seedSampleBooking = async () => {
  try {
    // 1. Lấy danh sách các gói plan thật từ database
    const { data: plans = [], error: planErr } = await supabase
      .from('plan')
      .select('id, name, price, people')
      .eq('active', true)
      .limit(5);

    if (planErr || plans.length === 0) {
      throw new Error('Chưa tìm thấy gói dịch vụ nào trong bảng plan');
    }

    // Chọn gói đầu tiên hoặc ngẫu nhiên
    const selectedPlan = plans[Math.floor(Math.random() * plans.length)];
    const peopleCount = Number(selectedPlan.people) || 1;

    // Sinh tên khách mẫu
    const sampleNames = ['Nguyễn Hoàng Nam', 'Trần Thảo Linh', 'Lê Minh Quân', 'Phạm Hương Giang', 'Vũ Quốc Anh'];
    const buyerName = sampleNames[Math.floor(Math.random() * sampleNames.length)] + ' (Khách Localhost)';
    const randPhoneSuffix = Math.floor(100000 + Math.random() * 900000);
    const buyerPhone = `0988${randPhoneSuffix}`;
    const buyerEmail = `khach.${randPhoneSuffix}@tohenguahe.vn`;

    // Tạo danh sách thành viên theo số người của gói
    const members = [];
    for (let i = 0; i < peopleCount; i++) {
      members.push({
        name: i === 0 ? buyerName : `Thành viên ${i + 1} (${buyerName.split(' ')[0]})`,
        phone: buyerPhone,
        email: buyerEmail
      });
    }

    // 2. Gọi hàm create_booking chuẩn của trang chính
    const { data: bookingResult, error: bookingErr } = await supabase.rpc('create_booking', {
      p_buyer_name: buyerName,
      p_buyer_phone: buyerPhone,
      p_plan_id: selectedPlan.id,
      p_buyer_email: buyerEmail,
      p_coupon_id: null,
      p_members: members,
      p_quantity: 1
    });

    if (bookingErr) throw bookingErr;

    return {
      success: true,
      groupId: bookingResult?.group_id,
      paymentId: bookingResult?.payment_id,
      amount: bookingResult?.amount,
      buyerName,
      buyerPhone,
      planName: selectedPlan.name
    };
  } catch (err) {
    console.error('Lỗi khi tạo đơn vé mẫu:', err);
    return { success: false, message: err.message || 'Không thể tạo đơn đặt vé mẫu' };
  }
};

// ============================================================================
// LẤY THỐNG KÊ CHECK-IN TỔNG QUAN
// ============================================================================
export const loadCheckinStats = async () => {
  try {
    const [cRes, rRes, pRes] = await Promise.allSettled([
      supabase.from('checkin').select('user_id, checkin_time', { count: 'exact' }),
      supabase.from('registration').select('id', { count: 'exact' }),
      supabase.from('payment').select('paid', { count: 'exact' })
    ]);

    const checkins = cRes.status === 'fulfilled' ? cRes.value.data || [] : [];
    const totalRegistrations = rRes.status === 'fulfilled' ? rRes.value.count || (rRes.value.data?.length ?? 0) : 0;
    const totalPayments = pRes.status === 'fulfilled' ? pRes.value.count || 0 : 0;

    const checkedInCount = checkins.length;
    const remainingCount = Math.max(0, totalRegistrations - checkedInCount);
    const rate = totalRegistrations > 0 ? Math.round((checkedInCount / totalRegistrations) * 100) : 0;

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayCheckins = checkins.filter((c) => {
      if (!c.checkin_time) return false;
      return new Date(c.checkin_time) >= todayStart;
    }).length;

    return {
      success: true,
      stats: {
        totalRegistrations,
        checkedInCount,
        remainingCount,
        rate,
        totalPayments,
        todayCheckins
      }
    };
  } catch (err) {
    return {
      success: false,
      stats: {
        totalRegistrations: 0,
        checkedInCount: 0,
        remainingCount: 0,
        rate: 0,
        todayCheckins: 0
      }
    };
  }
};

// ============================================================================
// LẤY NHẬT KÝ CHECK-IN GẦN ĐÂY (LIVE FEED)
// ============================================================================
export const loadRecentCheckins = async (limit = 20) => {
  try {
    const { data: checkinRows = [], error } = await supabase
      .from('checkin')
      .select('user_id, checkin_time')
      .order('checkin_time', { ascending: false })
      .limit(limit);

    if (error) throw error;
    if (!checkinRows || checkinRows.length === 0) return [];

    const userIds = checkinRows.map((c) => c.user_id);
    const { data: regRows = [] } = await supabase
      .from('registration')
      .select('id, name, phone, email, plan_id, group_id')
      .in('id', userIds);

    const regMap = new Map();
    regRows.forEach((r) => regMap.set(r.id, r));

    const planIds = [...new Set(regRows.map((r) => r.plan_id).filter(Boolean))];
    let planMap = new Map();
    if (planIds.length > 0) {
      const { data: pRows = [] } = await supabase
        .from('plan')
        .select('id, name')
        .in('id', planIds);
      (pRows || []).forEach((p) => planMap.set(p.id, p.name));
    }

    return checkinRows.map((c, idx) => {
      const reg = regMap.get(c.user_id) || {};
      return {
        id: c.user_id,
        index: idx + 1,
        name: reg.name || 'Khách vãng lai',
        phone: reg.phone || '—',
        email: reg.email || '—',
        groupId: reg.group_id || '—',
        planName: planMap.get(reg.plan_id) || 'Vé tham dự',
        checkinTime: c.checkin_time
      };
    });
  } catch (err) {
    return [];
  }
};

// ============================================================================
// LẤY TOÀN BỘ DANH SÁCH NGƯỜI THAM GIA (ROSTER)
// ============================================================================
export const loadAllAttendees = async () => {
  try {
    const [cRes, rRes, pRes] = await Promise.allSettled([
      supabase.from('checkin').select('user_id, checkin_time'),
      supabase.from('registration').select('id, name, phone, email, plan_id, group_id, created_at').order('created_at', { ascending: false }),
      supabase.from('plan').select('id, name')
    ]);

    const checkinMap = new Map();
    if (cRes.status === 'fulfilled' && Array.isArray(cRes.value.data)) {
      cRes.value.data.forEach((c) => checkinMap.set(c.user_id, c.checkin_time));
    }

    const planMap = new Map();
    if (pRes.status === 'fulfilled' && Array.isArray(pRes.value.data)) {
      pRes.value.data.forEach((p) => planMap.set(p.id, p.name));
    }

    const registrations = rRes.status === 'fulfilled' ? rRes.value.data || [] : [];

    return registrations.map((r) => {
      const isCheckedIn = checkinMap.has(r.id);
      return {
        id: r.id,
        name: r.name || 'Khách tham quan',
        phone: r.phone || '—',
        email: r.email || '—',
        groupId: r.group_id || '—',
        planName: planMap.get(r.plan_id) || 'Vé tham dự',
        createdAt: r.created_at,
        isCheckedIn,
        checkinTime: checkinMap.get(r.id) || null
      };
    });
  } catch (err) {
    return [];
  }
};
