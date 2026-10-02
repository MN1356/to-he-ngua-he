import { createClient } from '@supabase/supabase-js';
import { sendTicketConfirmationEmail } from './send-email.js';

/**
 * Vercel Cron / API Quét tự động bảng payment định kỳ mỗi 30 phút - 1 giờ:
 * - Quét các đơn hàng đã thanh toán (paid = true) nhưng chưa gửi được email (email_sent = false hoặc null)
 * - Tự động kích hoạt gửi vé với cơ chế retry (thử lại tối đa 3 lần nếu lỗi mạng/timeout)
 */
export default async function handler(req, res) {
  // CORS & Security headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const supabaseUrl = process.env.SUPABASE_HOST || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_API_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ error: 'Chưa cấu hình Supabase trong biến môi trường' });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Quét các đơn đã thanh toán (paid = true) nhưng chưa gửi mail vé (email_sent is null or false)
    const { data: unsentPayments, error: fetchErr } = await supabase
      .from('payment')
      .select('id, group_id, buyer_name, buyer_phone, buyer_email, amount, paid, email_sent, created_at')
      .eq('paid', true)
      .or('email_sent.is.null,email_sent.eq.false')
      .order('created_at', { ascending: false });

    if (fetchErr) {
      console.error('[cron-scan-emails] Lỗi truy vấn bảng payment:', fetchErr);
      return res.status(500).json({ error: fetchErr.message || 'Lỗi truy vấn bảng payment' });
    }

    if (!unsentPayments || unsentPayments.length === 0) {
      return res.status(200).json({
        success: true,
        scanned: 0,
        sent: 0,
        failed: 0,
        message: 'Tất cả các đơn đã thanh toán đều đã được gửi email vé thành công.'
      });
    }

    console.log(`[cron-scan-emails] Tìm thấy ${unsentPayments.length} đơn hàng đã thanh toán chưa có email vé. Bắt đầu gửi bù...`);

    const results = [];
    let sentCount = 0;
    let failedCount = 0;

    // 2. Duyệt qua từng đơn hàng và thực hiện gửi kèm cơ chế RETRY tối đa 3 lần
    for (const payment of unsentPayments) {
      const MAX_RETRIES = 3;
      let attempt = 0;
      let lastResult = null;
      let isSuccess = false;

      while (attempt < MAX_RETRIES && !isSuccess) {
        attempt++;
        try {
          lastResult = await sendTicketConfirmationEmail({
            supabase,
            groupId: payment.group_id,
            paymentId: payment.id,
            force: true
          });

          if (lastResult?.success) {
            isSuccess = true;
            break;
          }
        } catch (sendErr) {
          lastResult = { success: false, error: sendErr.message };
        }

        // Nếu thất bại và vẫn còn lượt thử, chờ 1.5 giây trước khi retry
        if (!isSuccess && attempt < MAX_RETRIES) {
          console.warn(`[cron-scan-emails] Gửi thất bại đơn #${payment.group_id} (lần ${attempt}/${MAX_RETRIES}). Thử lại sau 1.5s...`);
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
      }

      if (isSuccess) {
        sentCount++;
        results.push({
          groupId: payment.group_id,
          buyerName: payment.buyer_name,
          buyerEmail: payment.buyer_email,
          status: 'success',
          attempts: attempt
        });
      } else {
        failedCount++;
        results.push({
          groupId: payment.group_id,
          buyerName: payment.buyer_name,
          buyerEmail: payment.buyer_email,
          status: 'failed',
          attempts: attempt,
          error: lastResult?.error || 'Không thể gửi email'
        });
      }

      // Giãn cách 300ms giữa các đơn hàng để tránh nghẽn GAS Web App
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    console.log(`[cron-scan-emails] Hoàn tất quét: Tổng ${unsentPayments.length} | Gửi thành công: ${sentCount} | Thất bại: ${failedCount}`);

    return res.status(200).json({
      success: true,
      scanned: unsentPayments.length,
      sent: sentCount,
      failed: failedCount,
      results
    });
  } catch (err) {
    console.error('[cron-scan-emails] Lỗi không mong muốn:', err);
    return res.status(500).json({ error: err.message || 'Lỗi xử lý quét email' });
  }
}
