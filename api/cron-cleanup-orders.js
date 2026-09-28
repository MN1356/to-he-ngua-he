import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  // CORS & Security headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');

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

    // 1. Thử gọi hàm RPC cleanup_expired_bookings trên database
    try {
      const { data: rpcCount, error: rpcErr } = await supabase.rpc('cleanup_expired_bookings');
      if (!rpcErr) {
        return res.status(200).json({
          success: true,
          method: 'rpc_cleanup_expired_bookings',
          cleaned: rpcCount || 0,
          message: `Đã dọn dẹp và hoàn slot thành công cho ${rpcCount || 0} đơn quá 30 phút.`
        });
      }
    } catch (rpcEx) {
      console.warn('Lỗi gọi RPC cleanup_expired_bookings, chuyển sang fallback:', rpcEx.message);
    }

    // 2. Fallback thủ công nếu Database chưa tạo hàm RPC:
    // Quét các đơn chưa thanh toán quá 30 phút tính từ created_at
    const cutoffTime = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: expiredPayments, error: fetchErr } = await supabase
      .from('payment')
      .select('id, group_id')
      .eq('paid', false)
      .lt('created_at', cutoffTime);

    if (fetchErr) {
      throw fetchErr;
    }

    let cleanedCount = 0;
    if (expiredPayments && expiredPayments.length > 0) {
      for (const p of expiredPayments) {
        try {
          const { error: cancelErr } = await supabase.rpc('cancel_booking', {
            p_payment_id: p.id,
            p_group_id: p.group_id
          });

          if (!cancelErr) {
            cleanedCount++;
          } else {
            // Xóa thủ công nếu cancel_booking lỗi
            if (p.group_id) {
              await supabase.from('registration').delete().eq('group_id', p.group_id);
            }
            await supabase.from('payment').delete().eq('id', p.id);
            cleanedCount++;
          }
        } catch (itemErr) {
          console.warn('Lỗi dọn dẹp đơn #' + p.group_id, itemErr.message);
        }
      }
    }

    // Dọn dẹp đăng ký mồ côi
    try {
      await supabase
        .from('registration')
        .delete()
        .is('group_id', null)
        .lt('created_at', cutoffTime);
    } catch (e) {}

    return res.status(200).json({
      success: true,
      method: 'fallback_loop',
      cleaned: cleanedCount,
      message: `Đã dọn dẹp và hoàn slot thành công cho ${cleanedCount} đơn quá 30 phút.`
    });
  } catch (err) {
    console.error('Lỗi khi chạy cron dọn dẹp đơn quá hạn:', err);
    return res.status(500).json({ error: err.message || 'Lỗi server khi dọn dẹp đơn' });
  }
}
