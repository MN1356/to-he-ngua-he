import { createClient } from '@supabase/supabase-js';

/**
 * Gửi email xác nhận vé và mã QR qua Google Apps Script Web App
 * Được bảo mật bởi Secret Key và kiểm tra trạng thái thanh toán từ Supabase
 * @param {Object} params
 * @param {Object} [params.supabase] - Supabase client instance (tùy chọn)
 * @param {string} [params.groupId] - Mã nhóm / orderCode (VD: THNH-1234-5678 hoặc THNH1234)
 * @param {string} [params.paymentId] - UUID thanh toán (tùy chọn)
 * @param {boolean} [params.force] - Ép gửi lại kể cả khi đã gửi rồi (mặc định false)
 * @returns {Promise<{success: boolean, message?: string, error?: string}>}
 */
export async function sendTicketConfirmationEmail({ supabase, groupId, paymentId, force = false }) {
  const gasWebhookUrl = process.env.GOOGLE_SCRIPT_WEBHOOK_URL;
  if (!gasWebhookUrl) {
    console.warn('[sendTicketConfirmationEmail] Chưa cấu hình GOOGLE_SCRIPT_WEBHOOK_URL trong biến môi trường.');
    return { success: false, error: 'Chưa cấu hình GOOGLE_SCRIPT_WEBHOOK_URL' };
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
  if (!force && paymentRecord.email_sent === true) {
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

  // 5. Chuẩn bị danh sách vé kèm mã QR định danh
  const participants = (registrations && registrations.length > 0)
    ? registrations.map((r, index) => ({
        name: r.name || paymentRecord.buyer_name,
        phone: r.phone || paymentRecord.buyer_phone,
        email: r.email || paymentRecord.buyer_email,
        ticket_code: `${targetGroupId}-${String(index + 1).padStart(2, '0')}`,
        qr_content: r.id // UUID dùng cho check-in
      }))
    : [
        {
          name: paymentRecord.buyer_name,
          phone: paymentRecord.buyer_phone,
          email: paymentRecord.buyer_email,
          ticket_code: `${targetGroupId}-01`,
          qr_content: paymentRecord.id
        }
      ];

  const planDetails = planInfo 
    ? `${planInfo.people || 1} người • ${planInfo.drink || 0} phần nước • ${planInfo.tohe || 0} tò he`
    : '';

  // 6. Kiểm tra email người nhận hợp lệ
  const recipientEmail = paymentRecord.buyer_email;
  if (!recipientEmail || recipientEmail.endsWith('@tohenguahe.vn') || !recipientEmail.includes('@')) {
    console.warn(`[sendTicketConfirmationEmail] Email người mua không hợp lệ: ${recipientEmail}`);
    return { success: false, error: 'Email người mua không hợp lệ để gửi thư.' };
  }

  // 7. Payload gửi tới Google Apps Script
  const orderData = {
    isPaid: true,
    orderCode: targetGroupId,
    buyerName: paymentRecord.buyer_name,
    buyerPhone: paymentRecord.buyer_phone,
    buyerEmail: recipientEmail,
    planName: planInfo?.name || 'Vé Workshop Trải Nghiệm',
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
    participants: participants
  };

  // 8. Gửi POST HTTP sang Google Apps Script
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
      const errMsg = resJson?.error || 'Phản hồi từ Google Apps Script không hợp lệ (có thể dịch vụ chưa triển khai doPost đúng cách).';
      console.error('[sendTicketConfirmationEmail] Google Apps Script không hoàn tất:', errMsg);
      return { success: false, error: errMsg };
    }

    // Đánh dấu email_sent = true trong Supabase để khóa chống gửi lặp
    try {
      await client
        .from('payment')
        .update({ email_sent: true })
        .eq('id', paymentRecord.id);
    } catch (dbErr) {
      console.warn('[sendTicketConfirmationEmail] Không thể cập nhật cột email_sent trong DB:', dbErr.message);
    }

    console.log(`[sendTicketConfirmationEmail] Đã gửi vé thành công tới: ${recipientEmail} cho đơn #${targetGroupId}`);
    return { success: true, data: resJson };
  } catch (err) {
    console.error('[sendTicketConfirmationEmail] Lỗi gọi GAS Web App:', err);
    return { success: false, error: err.message };
  }
}

// API Serverless Handler - BẢO MẬT: Chỉ cho phép Supabase Webhook hoặc Server-to-Server gọi có Secret Key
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

  // KIỂM TRA BẢO MẬT: Chống người ngoài hoặc hacker spam API
  const authHeader = req.headers['authorization'] || '';
  const apiSecretHeader = req.headers['x-api-secret'] || '';
  const serviceRoleKey = process.env.SUPABASE_API_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  const isAuthorized =
    serviceRoleKey &&
    (authHeader === `Bearer ${serviceRoleKey}` || apiSecretHeader === serviceRoleKey);

  if (!isAuthorized) {
    return res.status(401).json({
      error: '401 Unauthorized: Yêu cầu bị từ chối do thiếu hoặc sai mã bảo mật xác thực.'
    });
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

    // Hỗ trợ cả payload trực tiếp lẫn payload do Supabase Database Webhook gửi sang:
    // (Supabase Webhook gửi body dạng { type: 'UPDATE', table: 'payment', record: { ... } })
    const webhookRecord = body?.record || body;
    const groupId = webhookRecord?.group_id || body?.groupId;
    const paymentId = webhookRecord?.id || body?.paymentId;
    const force = Boolean(body?.force);

    if (!groupId && !paymentId) {
      return res.status(400).json({ error: 'Cần cung cấp groupId hoặc paymentId' });
    }

    const result = await sendTicketConfirmationEmail({ groupId, paymentId, force });
    if (!result.success) {
      return res.status(400).json(result);
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error('Lỗi API /api/send-email:', err);
    return res.status(500).json({ error: err.message || 'Lỗi xử lý gửi email' });
  }
}
