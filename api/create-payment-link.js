import { PayOS } from '@payos/node';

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

    if (!orderCode || !amount) {
      return res.status(400).json({ error: 'Thiếu orderCode hoặc amount' });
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
      amount: Math.round(Number(amount)),
      description: cleanDesc || `TOHE ${orderCode}`.slice(0, 25),
      returnUrl: returnUrl || `${hostOrigin}/`,
      cancelUrl: cancelUrl || `${hostOrigin}/`,
      items: Array.isArray(items) && items.length > 0 ? items : [
        {
          name: 'Vé Workshop Tò He',
          quantity: 1,
          price: Math.round(Number(amount))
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

    return res.status(200).json(paymentLink);
  } catch (error) {
    console.error('Lỗi khi tạo payment link payOS:', error);
    return res.status(500).json({
      error: error.message || 'Không thể tạo link thanh toán qua payOS'
    });
  }
}
