import { PayOS } from '@payos/node';
import { createClient } from '@supabase/supabase-js';
import { sendTicketConfirmationEmail } from './send-email.js';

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
      webhookData = await payos.webhooks.verify(body);
    } else if (typeof payos.verifyPaymentWebhookData === 'function') {
      webhookData = await payos.verifyPaymentWebhookData(body);
    }

    if (!webhookData) {
      return res.status(400).json({ error: 'Dữ liệu webhook không hợp lệ' });
    }

    // Nếu thanh toán thành công (code '00' hoặc success = true)
    if (webhookData.code === '00' || body?.code === '00' || body?.success === true) {
      const supabaseUrl = process.env.SUPABASE_HOST || process.env.VITE_SUPABASE_URL;
      const supabaseKey = process.env.SUPABASE_API_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

      if (supabaseUrl && supabaseKey) {
        const supabase = createClient(supabaseUrl, supabaseKey);
        
        // Trích xuất mã nhóm/đơn hàng từ description (thường có dạng 'TOHE <group_id>')
        const desc = webhookData.description || body?.data?.description || '';
        const matched = desc.match(/TOHE\s*([A-Za-z0-9\-]+)/i);
        const targetGroup = matched ? matched[1].trim() : null;

        let paymentRecord = null;
        if (targetGroup) {
          // 1. Tìm chính xác theo group_id
          const { data: pExact } = await supabase
            .from('payment')
            .select('*')
            .eq('group_id', targetGroup)
            .maybeSingle();

          if (pExact) {
            paymentRecord = pExact;
          } else {
            // 2. Thử format lại định dạng THNH-XXXX-YYYY nếu payOS đã loại bỏ dấu gạch ngang
            const cleanTarget = targetGroup.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
            if (cleanTarget.length === 12 && cleanTarget.startsWith('THNH')) {
              const formattedTarget = `${cleanTarget.slice(0, 4)}-${cleanTarget.slice(4, 8)}-${cleanTarget.slice(8, 12)}`;
              const { data: pFormatted } = await supabase
                .from('payment')
                .select('*')
                .eq('group_id', formattedTarget)
                .maybeSingle();
              if (pFormatted) {
                paymentRecord = pFormatted;
              }
            }

            // 3. Dự phòng quét các đơn gần đây
            if (!paymentRecord) {
              const { data: recentPayments } = await supabase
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

        // Cập nhật payment paid = true và gửi email xác nhận
        if (paymentRecord) {
          // 🛡️ TẦNG BẢO MẬT 2: ĐỐI SOÁT SỐ TIỀN THỰC CHUYỂN
          const paidAmount = Number(webhookData.amount || body?.data?.amount || 0);
          const requiredAmount = Number(paymentRecord.amount || 0);

          if (paidAmount < requiredAmount) {
            console.error(`[payOS Webhook] CẢNH BÁO GIAN LẬN: Số tiền thanh toán (${paidAmount} đ) nhỏ hơn giá trị đơn hàng (${requiredAmount} đ)!`);
            return res.status(400).json({ error: 'Gian lận: Số tiền chuyển khoản không đủ giá trị đơn hàng' });
          }

          if (!paymentRecord.paid) {
            await supabase
              .from('payment')
              .update({ paid: true })
              .eq('id', paymentRecord.id);
          }

          // Kích hoạt gửi email xác nhận kèm mã QR qua Google Apps Script
          try {
            await sendTicketConfirmationEmail({
              supabase,
              groupId: paymentRecord.group_id,
              paymentId: paymentRecord.id
            });
          } catch (emailErr) {
            console.error('Lỗi khi gửi email sau webhook payOS:', emailErr);
          }
        } else {
          console.warn(`[payOS Webhook] Không tìm thấy payment phù hợp cho description: "${desc}"`);
        }
      }
    }

    return res.status(200).json({ success: true, data: webhookData });
  } catch (err) {
    console.error('Lỗi xử lý webhook payOS:', err);
    return res.status(400).json({ error: err.message || 'Lỗi xác thực webhook' });
  }
}
