import { PayOS } from '@payos/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Phương thức không được hỗ trợ (chỉ chấp nhận POST)' });
  }

  const clientId = process.env.PAYOS_CLIENT_ID;
  const apiKey = process.env.PAYOS_API_KEY;
  const checksumKey = process.env.PAYOS_CHECKSUM_KEY;

  if (!clientId || !apiKey || !checksumKey) {
    return res.status(400).json({
      error: 'Chưa cấu hình thông tin kết nối payOS. Vui lòng thêm PAYOS_CLIENT_ID, PAYOS_API_KEY và PAYOS_CHECKSUM_KEY vào biến môi trường (.env).'
    });
  }

  try {
    let data = req.body;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch (e) {
        data = {};
      }
    }

    // 1. Nhận mã đơn hàng (groupId) từ client
    const rawGroupId =
      data?.groupId ||
      data?.group_id ||
      (typeof data?.orderCode === 'string' && data.orderCode.toUpperCase().startsWith('THNH') ? data.orderCode : null);

    let targetGroup = rawGroupId ? String(rawGroupId).trim() : null;

    if (!targetGroup && data?.description) {
      const matched = String(data.description).match(/TOHE\s*([A-Za-z0-9\-]+)/i);
      if (matched) targetGroup = matched[1].trim();
    }

    if (!targetGroup) {
      return res.status(400).json({ error: 'Thiếu mã đơn hàng hợp lệ (groupId)' });
    }

    const supabaseUrl = process.env.SUPABASE_HOST || process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_API_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ error: 'Chưa cấu hình Supabase trên máy chủ.' });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // =========================================================================
    // 🛡️ TẦNG BẢO MẬT: 100% DỮ LIỆU ĐƯỢC LẤY TRỰC TIẾP TỪ DATABASE SUPABASE
    // Tuyệt đối không nhận amount hay thông tin thanh toán từ Client!
    // =========================================================================
    let { data: pRecord } = await supabase
      .from('payment')
      .select('id, amount, paid, group_id, buyer_name, buyer_phone, buyer_email, created_at')
      .eq('group_id', targetGroup)
      .maybeSingle();

    if (!pRecord) {
      // Dự phòng tìm không phân biệt dấu gạch ngang
      const cleanTarget = targetGroup.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (cleanTarget.length === 12 && cleanTarget.startsWith('THNH')) {
        const formattedTarget = `${cleanTarget.slice(0, 4)}-${cleanTarget.slice(4, 8)}-${cleanTarget.slice(8, 12)}`;
        const { data: pFormatted } = await supabase
          .from('payment')
          .select('id, amount, paid, group_id, buyer_name, buyer_phone, buyer_email, created_at')
          .eq('group_id', formattedTarget)
          .maybeSingle();
        if (pFormatted) {
          pRecord = pFormatted;
        }
      }

      if (!pRecord) {
        const { data: recentPayments } = await supabase
          .from('payment')
          .select('id, amount, paid, group_id, buyer_name, buyer_phone, buyer_email, created_at')
          .order('created_at', { ascending: false })
          .limit(50);

        pRecord = (recentPayments || []).find((p) => {
          const cleanGid = (p.group_id || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
          return cleanGid === cleanTarget;
        });
      }
    }

    // Nếu đơn hàng không tồn tại trong DB (hoặc đã quá 30 phút bị hủy) -> CHẶN ĐỨNG NGAY!
    if (!pRecord) {
      return res.status(404).json({
        error: 'Đơn hàng không tồn tại hoặc đã hết hạn thanh toán (quá 30 phút). Vui lòng đặt lại vé!'
      });
    }

    if (pRecord.paid) {
      return res.status(400).json({
        error: 'Đơn hàng này đã được hoàn tất thanh toán trước đó.'
      });
    }

    const verifiedAmount = Number(pRecord.amount);
    if (!verifiedAmount || verifiedAmount <= 0) {
      return res.status(400).json({ error: 'Số tiền thanh toán của đơn hàng trong hệ thống không hợp lệ.' });
    }

    // Lấy thông tin người mua chuẩn xác từ Database
    const cleanBuyerName = (pRecord.buyer_name || '').trim().slice(0, 50);
    const cleanBuyerPhone = (pRecord.buyer_phone || '').trim().replace(/\D/g, '').slice(0, 20);
    const cleanBuyerEmail = (pRecord.buyer_email || '').trim().slice(0, 50);

    const payos = new PayOS({ clientId, apiKey, checksumKey });
    const hostOrigin = req.headers.origin || (req.headers.host ? `https://${req.headers.host}` : 'http://localhost:3000');

    // Tự sinh orderCode số nguyên ngẫu nhiên duy nhất cho payOS (PayOS yêu cầu orderCode kiểu integer)
    const numericOrderCode = Number(Date.now().toString().slice(-8) + Math.floor(100 + Math.random() * 900));

    // Description tối đa 25 ký tự không dấu theo chuẩn payOS
    const cleanDesc = `TOHE ${pRecord.group_id}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .trim()
      .slice(0, 25);

    const paymentData = {
      orderCode: numericOrderCode,
      amount: Math.round(verifiedAmount),
      description: cleanDesc,
      returnUrl: data?.returnUrl || `${hostOrigin}/`,
      cancelUrl: data?.cancelUrl || `${hostOrigin}/`,
      items: [
        {
          name: 'Vé Workshop Tò He',
          quantity: 1,
          price: Math.round(verifiedAmount)
        }
      ],
      buyerName: cleanBuyerName || undefined,
      buyerPhone: cleanBuyerPhone || undefined,
      buyerEmail: cleanBuyerEmail || undefined
    };

    let paymentLink;
    if (payos.paymentRequests && typeof payos.paymentRequests.create === 'function') {
      paymentLink = await payos.paymentRequests.create(paymentData);
    } else if (typeof payos.createPaymentLink === 'function') {
      paymentLink = await payos.createPaymentLink(paymentData);
    } else {
      throw new Error('Không tìm thấy phương thức tạo link thanh toán trên SDK payOS');
    }

    const qrLink = paymentLink?.bin && paymentLink?.accountNumber
      ? `https://img.vietqr.io/image/${paymentLink.bin}-${paymentLink.accountNumber}-payos.jpg?addInfo=${encodeURIComponent(paymentLink.description || cleanDesc)}&amount=${paymentLink.amount}`
      : null;

    return res.status(200).json({
      ...paymentLink,
      qrLink
    });
  } catch (error) {
    console.error('Lỗi khi tạo payment link payOS:', error);
    return res.status(500).json({
      error: error.message || 'Không thể tạo link thanh toán qua payOS'
    });
  }
}
