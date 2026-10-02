import { createClient } from '@supabase/supabase-js';

/**
 * Gửi email xác nhận vé và mã QR qua Google Apps Script Web App
 * Hỗ trợ cả Vé Đơn Lẻ lẫn Vé Nhóm / Đoàn Đông Người (gửi cho cả Trưởng nhóm và các thành viên)
 * @param {Object} params
 * @param {Object} [params.supabase] - Supabase client instance (tùy chọn)
 * @param {string} [params.groupId] - Mã nhóm / orderCode (VD: THNH-1234-5678 hoặc THNH1234)
 * @param {string} [params.paymentId] - UUID thanh toán (tùy chọn)
 * @param {boolean} [params.force] - Ép gửi lại kể cả khi đã gửi rồi (mặc định false)
 * @param {string} [params.sendMode] - Chế độ gửi: 'all' | 'leader_only' | 'members_only' | 'single_member' (mặc định 'all')
 * @param {string} [params.targetMemberId] - ID của thành viên muốn gửi lại vé (khi sendMode = 'single_member')
 * @param {string} [params.targetEmail] - Email của thành viên muốn gửi lại vé (khi sendMode = 'single_member')
 * @returns {Promise<{success: boolean, message?: string, error?: string, data?: any}>}
 */
export async function sendTicketConfirmationEmail({
  supabase,
  groupId,
  paymentId,
  force = false,
  sendMode = 'all',
  targetMemberId = null,
  targetEmail = null
}) {
  const gasWebhookUrl = process.env.GOOGLE_SCRIPT_WEBHOOK_URL;
  if (!gasWebhookUrl) {
    console.warn('[sendTicketConfirmationEmail] Chưa cấu hình GOOGLE_SCRIPT_WEBHOOK_URL trong biến môi trường.');
    return { success: false, error: 'Chưa cấu hình GOOGLE_SCRIPT_WEBHOOK_URL trong biến môi trường hệ thống.' };
  }

  // Khởi tạo Supabase client nếu chưa truyền vào
  let client = supabase;
  if (!client) {
    const supabaseUrl = process.env.SUPABASE_HOST || process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_API_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) {
      return { success: false, error: 'Thiếu cấu hình kết nối Supabase' };
    }
    client = createClient(supabaseUrl, supabaseKey);
  }

  // 1. Tìm bản ghi payment từ Supabase
  let paymentRecord = null;
  if (paymentId) {
    const { data: pById } = await client
      .from('payment')
      .select('*')
      .eq('id', paymentId)
      .maybeSingle();
    paymentRecord = pById;
  }

  if (!paymentRecord && groupId) {
    // Tìm chính xác theo group_id
    const { data: pByGroup } = await client
      .from('payment')
      .select('*')
      .eq('group_id', groupId)
      .maybeSingle();

    if (pByGroup) {
      paymentRecord = pByGroup;
    } else {
      // Dự phòng: Tìm theo group_id bỏ ký tự đặc biệt (VD: THNH1234 so với THNH-1234)
      const cleanTarget = groupId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (cleanTarget.length === 12 && cleanTarget.startsWith('THNH')) {
        const formattedTarget = `${cleanTarget.slice(0, 4)}-${cleanTarget.slice(4, 8)}-${cleanTarget.slice(8, 12)}`;
        const { data: pFormatted } = await client
          .from('payment')
          .select('*')
          .eq('group_id', formattedTarget)
          .maybeSingle();
        if (pFormatted) {
          paymentRecord = pFormatted;
        }
      }

      if (!paymentRecord) {
        const { data: recentPayments } = await client
          .from('payment')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50);

        paymentRecord = (recentPayments || []).find((p) => {
          const cleanGid = (p.group_id || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
          return cleanGid === cleanTarget;
        });
      }
    }
  }

  if (!paymentRecord) {
    return { success: false, error: `Không tìm thấy đơn hàng với mã: ${groupId || paymentId}` };
  }

  // 2. BẢO MẬT & CHỐNG SPAM:
  // - Đơn hàng BẮT BUỘC phải có trạng thái paid = true mới gửi vé
  if (paymentRecord.paid !== true) {
    console.warn(`[sendTicketConfirmationEmail] Đơn hàng #${paymentRecord.group_id} chưa thanh toán (paid=false). Từ chối gửi vé.`);
    return { success: false, error: 'Đơn hàng chưa hoàn tất thanh toán, không thể cấp vé.' };
  }

  // - Chống gửi trùng lặp nếu đã gửi trước đó (trừ khi có cờ force)
  if (!force && paymentRecord.email_sent === true && sendMode === 'all') {
    console.log(`[sendTicketConfirmationEmail] Đơn hàng #${paymentRecord.group_id} đã được gửi email trước đó. Bỏ qua.`);
    return { success: true, message: 'Email vé đã được gửi trước đó.' };
  }

  // 3. Lấy danh sách thành viên (registration) của đơn hàng
  const targetGroupId = paymentRecord.group_id;
  const { data: registrations } = await client
    .from('registration')
    .select('id, name, phone, email, plan_id, created_at')
    .eq('group_id', targetGroupId)
    .order('created_at', { ascending: true });

  // 4. Lấy thông tin gói dịch vụ (plan)
  let planInfo = null;
  const planId = registrations?.[0]?.plan_id;
  if (planId) {
    const { data: planData } = await client
      .from('plan')
      .select('*')
      .eq('id', planId)
      .maybeSingle();
    planInfo = planData;
  }

  // 5. Xác định đơn hàng là Vé nhóm hay Vé lẻ
  const memberCount = registrations ? registrations.length : 1;
  const planPeople = Number(planInfo?.people) || 1;
  const isGroup = memberCount > 1 || planPeople > 1;

  // 6. Chuẩn bị danh sách thành viên kèm mã QR định danh và lọc email hợp lệ
  const participants = (registrations && registrations.length > 0)
    ? registrations.map((r, index) => {
        const ticketCode = `${targetGroupId}-${String(index + 1).padStart(2, '0')}`;
        const rawEmail = (r.email || '').trim();
        const isValid = rawEmail && !rawEmail.endsWith('@tohenguahe.vn') && rawEmail.includes('@');
        return {
          id: r.id,
          name: r.name || (index === 0 ? paymentRecord.buyer_name : `Thành viên ${index + 1}`),
          phone: r.phone || paymentRecord.buyer_phone,
          email: isValid ? rawEmail : '',
          ticket_code: ticketCode,
          qr_content: r.id, // UUID trong bảng registration dùng để check-in độc lập
          isLeader: index === 0
        };
      })
    : [
        {
          id: paymentRecord.id,
          name: paymentRecord.buyer_name,
          phone: paymentRecord.buyer_phone,
          email: paymentRecord.buyer_email,
          ticket_code: `${targetGroupId}-01`,
          qr_content: paymentRecord.id,
          isLeader: true
        }
      ];

  const planDetails = planInfo 
    ? `${planInfo.people || 1} người • ${planInfo.drink || 0} phần nước • ${planInfo.tohe || 0} tò he mang về`
    : '';

  // 7. Kiểm tra email người đại diện / người mua
  const recipientEmail = (paymentRecord.buyer_email || '').trim();
  const isLeaderEmailValid = recipientEmail && !recipientEmail.endsWith('@tohenguahe.vn') && recipientEmail.includes('@');

  // Đếm số lượng thành viên có email hợp lệ riêng
  const validMemberEmails = participants.filter((p) => p.email && p.email !== recipientEmail);

  if (!isLeaderEmailValid && validMemberEmails.length === 0) {
    console.warn(`[sendTicketConfirmationEmail] Không tìm thấy bất kỳ email người nhận hợp lệ nào cho đơn #${targetGroupId}`);
    return { success: false, error: 'Không tìm thấy địa chỉ email hợp lệ nào trong đơn hàng để gửi vé.' };
  }

  // 8. Payload gửi tới Google Apps Script
  const orderData = {
    isPaid: true,
    isGroup: isGroup,
    orderCode: targetGroupId,
    buyerName: paymentRecord.buyer_name,
    buyerPhone: paymentRecord.buyer_phone,
    buyerEmail: isLeaderEmailValid ? recipientEmail : (validMemberEmails[0]?.email || ''),
    planName: planInfo?.name || (isGroup ? 'Gói Trải Nghiệm Nhóm Tò He Ngựa Hé' : 'Vé Workshop Trải Nghiệm Tò He Ngựa Hé'),
    planDetails: planDetails,
    totalAmountFormatted: `${Number(paymentRecord.amount || 0).toLocaleString('vi-VN')} đ`,
    createdAtFormatted: new Date(paymentRecord.created_at || Date.now()).toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }),
    lookupWebUrl: `https://tohenguahe.vercel.app/lookup?phone=${encodeURIComponent(paymentRecord.buyer_phone)}&groupId=${encodeURIComponent(targetGroupId)}`,
    venue: 'Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội',
    venueMapUrl: 'https://www.google.com/maps/search/?api=1&query=XVW2%2BVC+Bach+Mai%2C+Ha+Noi%2C+Vietnam',
    participants: participants,
    sendMode: sendMode,
    targetMemberId: targetMemberId,
    targetEmail: targetEmail
  };

  // 9. Gửi POST HTTP sang Google Apps Script
  try {
    const res = await fetch(gasWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(orderData)
    });

    const resJson = await res.json().catch(() => null);

    if (!resJson || resJson.success !== true) {
      const errMsg = resJson?.error || 'Phản hồi từ Google Apps Script không hợp lệ (hãy kiểm tra xem Web App đã được triển khai quyền "Anyone" chưa).';
      console.error('[sendTicketConfirmationEmail] Google Apps Script không hoàn tất:', errMsg);
      return { success: false, error: errMsg };
    }

    // Đánh dấu email_sent = true trong Supabase để lưu trạng thái
    try {
      await client
        .from('payment')
        .update({ email_sent: true })
        .eq('id', paymentRecord.id);
    } catch (dbErr) {
      console.warn('[sendTicketConfirmationEmail] Không thể cập nhật cột email_sent trong DB:', dbErr.message);
    }

    console.log(`[sendTicketConfirmationEmail] Đã gửi vé thành công cho đơn #${targetGroupId}. Kết quả GAS:`, resJson);
    return { success: true, isGroup, memberCount, data: resJson };
  } catch (err) {
    console.error('[sendTicketConfirmationEmail] Lỗi gọi GAS Web App:', err);
    return { success: false, error: err.message };
  }
}

// API Serverless Handler - Hỗ trợ cả Server-to-Server lẫn Tra cứu / Gửi lại vé
export default async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization, x-api-secret'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Chỉ chấp nhận phương thức POST' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (e) {
        body = {};
      }
    }

    const authHeader = req.headers['authorization'] || '';
    const apiSecretHeader = req.headers['x-api-secret'] || '';
    const serviceRoleKey = process.env.SUPABASE_API_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

    const supabaseUrl = process.env.SUPABASE_HOST || process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_API_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
    const client = createClient(supabaseUrl, supabaseKey);

    // Phân loại nguồn gọi:
    // 1. Quản trị viên / Server-to-Server (Auth bằng Secret Key hoặc Supabase Auth Session)
    let isServerAuthorized = Boolean(
      serviceRoleKey &&
      (authHeader === `Bearer ${serviceRoleKey}` || apiSecretHeader === serviceRoleKey)
    );

    if (!isServerAuthorized && authHeader.startsWith('Bearer ')) {
      const userToken = authHeader.replace('Bearer ', '').trim();
      if (userToken && userToken !== serviceRoleKey) {
        try {
          const { data: { user } } = await client.auth.getUser(userToken);
          if (user) {
            isServerAuthorized = true;
          }
        } catch (e) {
          // Token không hợp lệ hoặc hết hạn
        }
      }
    }

    const webhookRecord = body?.record || body;
    const groupId = (webhookRecord?.group_id || body?.groupId || '').trim();
    const paymentId = (webhookRecord?.id || body?.paymentId || '').trim();
    const buyerPhone = (body?.phone || webhookRecord?.buyer_phone || '').trim();
    const force = Boolean(body?.force);
    const sendMode = body?.sendMode || 'all'; // 'all' | 'leader_only' | 'members_only' | 'single_member'
    const targetMemberId = body?.targetMemberId || null;
    const targetEmail = body?.targetEmail || null;

    if (!groupId && !paymentId) {
      return res.status(400).json({ error: 'Cần cung cấp groupId hoặc paymentId' });
    }

    // 2. Nếu không có Server/Admin Auth (ví dụ người dùng bấm "Gửi lại vé" trên trang Lookup):
    // Xác thực an toàn bằng cặp: Số điện thoại + Mã đặt chỗ (Group ID) đã thanh toán
    if (!isServerAuthorized) {
      if (!buyerPhone || !groupId) {
        return res.status(401).json({
          error: 'Yêu cầu bị từ chối: Cần cung cấp đầy đủ Số điện thoại và Mã đặt chỗ để gửi lại vé.'
        });
      }

      // Kiểm tra trong database xem số điện thoại và groupId có khớp nhau và đã thanh toán chưa
      const cleanPhone = buyerPhone.replace(/[^0-9]/g, '');
      const { data: pRecord } = await client
        .from('payment')
        .select('id, group_id, buyer_phone, paid')
        .eq('group_id', groupId)
        .maybeSingle();

      const dbCleanPhone = (pRecord?.buyer_phone || '').replace(/[^0-9]/g, '');
      if (!pRecord || (cleanPhone && dbCleanPhone !== cleanPhone)) {
        return res.status(403).json({
          error: 'Thông tin xác thực không khớp: Số điện thoại không trùng khớp với mã đơn hàng này.'
        });
      }

      if (pRecord.paid !== true) {
        return res.status(400).json({
          error: 'Đơn hàng này chưa hoàn tất thanh toán. Vui lòng thanh toán trước khi nhận vé.'
        });
      }
    }

    const result = await sendTicketConfirmationEmail({
      supabase: client,
      groupId,
      paymentId,
      force,
      sendMode,
      targetMemberId,
      targetEmail
    });

    if (!result.success) {
      return res.status(400).json(result);
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error('Lỗi API /api/send-email:', err);
    return res.status(500).json({ error: err.message || 'Lỗi xử lý gửi email' });
  }
}
