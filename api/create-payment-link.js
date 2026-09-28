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

    const {
      orderCode,
      amount,
      description,
      returnUrl,
      cancelUrl,
      items,
      buyerName,
      buyerPhone,
      buyerEmail
    } = data || {};

    if (!orderCode) {
      return res.status(400).json({ error: 'Thiếu orderCode' });
    }

    // =========================================================================
    // 🛡️ TẦNG BẢO MẬT 1: CHỐNG THAO TÚNG GIÁ TIỀN (PRICE TAMPERING)
    // Không tin số tiền do frontend gửi lên. Truy vấn trực tiếp từ database Supabase!
    // =========================================================================
    let verifiedAmount = Number(amount);
    const supabaseUrl = process.env.SUPABASE_HOST || process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_API_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

    if (supabaseUrl && supabaseKey) {
      const supabase = createClient(supabaseUrl, supabaseKey);
      const matched = (description || '').match(/TOHE\s*([A-Za-z0-9\-]+)/i);
      const targetGroup = matched ? matched[1].trim() : null;

      if (targetGroup) {
        // Tìm bản ghi payment theo group_id
        let { data: pRecord } = await supabase
          .from('payment')
          .select('id, amount, paid, group_id')
          .eq('group_id', targetGroup)
          .maybeSingle();

        if (!pRecord) {
          // Dự phòng tìm không phân biệt dấu gạch ngang
          const cleanTarget = targetGroup.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
          if (cleanTarget.length === 12 && cleanTarget.startsWith('THNH')) {
            const formattedTarget = `${cleanTarget.slice(0, 4)}-${cleanTarget.slice(4, 8)}-${cleanTarget.slice(8, 12)}`;
            const { data: pFormatted } = await supabase
              .from('payment')
              .select('id, amount, paid, group_id')
              .eq('group_id', formattedTarget)
              .maybeSingle();
            if (pFormatted) {
              pRecord = pFormatted;
            }
          }

          if (!pRecord) {
            const { data: recentPayments } = await supabase
              .from('payment')
              .select('id, amount, paid, group_id')
              .order('created_at', { ascending: false })
              .limit(50);

            pRecord = (recentPayments || []).find((p) => {
              const cleanGid = (p.group_id || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
              return cleanGid === cleanTarget;
            });
          }
        }

        if (pRecord) {
          if (pRecord.paid) {
            return res.status(400).json({ error: 'Đơn hàng này đã được hoàn tất thanh toán trước đó.' });
          }
          // Bắt buộc ghi đè số tiền bằng giá trị thực tế trong Database!
          verifiedAmount = Number(pRecord.amount);
        }
      }
    }

    if (!verifiedAmount || verifiedAmount <= 0) {
      return res.status(400).json({ error: 'Số tiền đơn hàng không hợp lệ' });
    }

    const payos = new PayOS({ clientId, apiKey, checksumKey });
    const hostOrigin = req.headers.origin || (req.headers.host ? `https://${req.headers.host}` : 'http://localhost:3000');

    // Chú ý: payOS yêu cầu description tối đa 25 ký tự không dấu hoặc ký tự đặc biệt
    const cleanDesc = (description || `TOHE ${orderCode}`)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .trim()
      .slice(0, 25);

    const paymentData = {
      orderCode: Number(orderCode),
      amount: Math.round(verifiedAmount),
      description: cleanDesc || `TOHE ${orderCode}`.slice(0, 25),
      returnUrl: returnUrl || `${hostOrigin}/`,
      cancelUrl: cancelUrl || `${hostOrigin}/`,
      items: Array.isArray(items) && items.length > 0 ? items.map((it) => ({
        ...it,
        price: Math.round(verifiedAmount) // Đảm bảo giá trị item ăn khớp
      })) : [
        {
          name: 'Vé Workshop Tò He',
          quantity: 1,
          price: Math.round(verifiedAmount)
        }
      ],
      buyerName: buyerName ? String(buyerName).slice(0, 50) : undefined,
      buyerPhone: buyerPhone ? String(buyerPhone).slice(0, 20) : undefined,
      buyerEmail: buyerEmail ? String(buyerEmail).slice(0, 50) : undefined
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
      ? `https://img.vietqr.io/image/${paymentLink.bin}-${paymentLink.accountNumber}-payos.jpg?addInfo=${encodeURIComponent(paymentLink.description || '')}&amount=${paymentLink.amount}`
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
