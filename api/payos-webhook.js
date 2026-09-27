import { PayOS } from '@payos/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Phương thức không được hỗ trợ' });
  }

  const clientId = process.env.PAYOS_CLIENT_ID;
  const apiKey = process.env.PAYOS_API_KEY;
  const checksumKey = process.env.PAYOS_CHECKSUM_KEY;

  if (!clientId || !apiKey || !checksumKey) {
    return res.status(400).json({ error: 'Chưa cấu hình payOS trong biến môi trường' });
  }

  try {
    const payos = new PayOS({ clientId, apiKey, checksumKey });
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (e) {
        body = {};
      }
    }

    let webhookData = null;
    if (payos.webhooks && typeof payos.webhooks.verify === 'function') {
      webhookData = payos.webhooks.verify(body);
    } else if (typeof payos.verifyPaymentWebhookData === 'function') {
      webhookData = payos.verifyPaymentWebhookData(body);
    }

    if (!webhookData) {
      return res.status(400).json({ error: 'Dữ liệu webhook không hợp lệ' });
    }

    // Nếu thanh toán thành công (code '00' hoặc success = true)
    if (webhookData.code === '00' || body?.success === true) {
      const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_HOST;
      const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

      if (supabaseUrl && supabaseKey) {
        const supabase = createClient(supabaseUrl, supabaseKey);
        
        // Cập nhật trạng thái payment paid = true dựa trên description (chứa group_id) hoặc orderCode
        const desc = webhookData.description || '';
        // description thường chứa 'TOHE <group_id>'
        const matched = desc.match(/TOHE\s*([A-Za-z0-9]+)/i);
        const targetGroup = matched ? matched[1] : null;

        if (targetGroup) {
          // Lấy registration theo group_id để suy ra payment hoặc cập nhật payment
          const { data: regList } = await supabase
            .from('registration')
            .select('id, group_id')
            .eq('group_id', targetGroup)
            .limit(1);

          if (regList && regList.length > 0) {
            // Tìm payment tương ứng
            await supabase
              .from('payment')
              .update({ paid: true })
              .ilike('buyer_name', `%${webhookData.buyerName || ''}%`);
          }
        }
      }
    }

    return res.status(200).json({ success: true, data: webhookData });
  } catch (err) {
    console.error('Lỗi xử lý webhook payOS:', err);
    return res.status(400).json({ error: err.message || 'Lỗi xác thực webhook' });
  }
}
