import { supabase, isSupabaseConfigured } from '../supabaseClient';

/**
 * Tự động hủy và dọn dẹp các đơn chưa thanh toán quá 30 phút tính từ create_booking:
 * 1. Tìm các bản ghi trong bảng `payment` có `paid = false` và `created_at < 30 phút trước`
 * 2. Gọi RPC `cancel_booking` để tự động hoàn trả slot tồn kho cho `plan` và hoàn lượt dùng cho `coupon`
 * 3. Xóa các bản ghi `payment` và `registration` liên kết
 * 4. Đồng thời dọn dẹp các đơn đăng ký mồ côi quá 30 phút
 */
export async function cleanupExpiredOrders() {
  if (!isSupabaseConfigured) {
    return { success: false, reason: 'Supabase chưa được cấu hình' };
  }

  try {
    // Thời hạn tối đa: 30 phút tính từ thời điểm tạo đơn (create_booking)
    const cutoffTime = new Date(Date.now() - 30 * 60 * 1000).toISOString();

    // 1. Lấy danh sách payment chưa thanh toán quá 30 phút
    const { data: expiredPayments, error: payFetchErr } = await supabase
      .from('payment')
      .select('id, group_id, buyer_name, created_at')
      .eq('paid', false)
      .lt('created_at', cutoffTime);

    if (payFetchErr) {
      console.warn('[Auto-Cleanup] Lỗi truy vấn đơn quá hạn:', payFetchErr);
      return { success: false, error: payFetchErr };
    }

    let deletedPaymentsCount = 0;
    let deletedRegsCount = 0;

    if (expiredPayments && expiredPayments.length > 0) {
      for (const p of expiredPayments) {
        try {
          // Ưu tiên dùng cancel_booking để hoàn lại slot tồn kho cho plan và hoàn lượt dùng coupon
          const { error: cancelErr } = await supabase.rpc('cancel_booking', {
            p_payment_id: p.id,
            p_group_id: p.group_id
          });

          if (!cancelErr) {
            deletedPaymentsCount++;
          } else {
            // Fallback: xóa thủ công nếu chưa có RPC cancel_booking
            if (p.group_id) {
              await supabase.from('registration').delete().eq('group_id', p.group_id);
            }
            await supabase.from('payment').delete().eq('id', p.id);
            deletedPaymentsCount++;
          }
        } catch (itemErr) {
          console.warn('[Auto-Cleanup] Lỗi dọn dẹp đơn #' + p.group_id, itemErr);
        }
      }
    }

    // 4. Dọn dẹp đăng ký mồ côi (không có group_id) quá 30 phút
    try {
      const { data: orphanRegs, error: orphanErr } = await supabase
        .from('registration')
        .delete()
        .is('group_id', null)
        .lt('created_at', cutoffTime)
        .select('id');

      if (!orphanErr && orphanRegs) {
        deletedRegsCount += orphanRegs.length;
      }
    } catch (orphanEx) {
      console.warn('[Auto-Cleanup] Dọn dẹp đăng ký mồ côi note:', orphanEx);
    }

    if (deletedPaymentsCount > 0 || deletedRegsCount > 0) {
      console.log(
        `[Auto-Cleanup] Đã dọn dẹp và hoàn slot thành công cho ${deletedPaymentsCount} giao dịch thanh toán và ${deletedRegsCount} đơn đăng ký quá 30 phút chưa hoàn thành.`
      );
      // Bắn event để màn hình Admin / DataManager cập nhật nếu đang mở
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('registration-updated'));
        window.dispatchEvent(new CustomEvent('payment-updated'));
      }
    }

    return {
      success: true,
      deletedPayments: deletedPaymentsCount,
      deletedRegistrations: deletedRegsCount
    };
  } catch (err) {
    console.warn('[Auto-Cleanup] Lỗi không mong muốn khi dọn dẹp đơn quá hạn:', err);
    return { success: false, error: err };
  }
}

/**
 * Trình kích hoạt tự động với giới hạn tần suất (throttle)
 * Tránh spam request mỗi lần component re-render
 * Mặc định: kiểm tra tối đa 1 lần mỗi 3 phút trên mỗi trình duyệt
 */
export function triggerAutoCleanupThrottled(intervalMinutes = 3) {
  if (typeof window === 'undefined') return;

  try {
    const lastCleanupStr = localStorage.getItem('tohe_last_order_cleanup');
    const now = Date.now();
    const intervalMs = intervalMinutes * 60 * 1000;

    if (!lastCleanupStr || now - Number(lastCleanupStr) > intervalMs) {
      localStorage.setItem('tohe_last_order_cleanup', String(now));
      // Chạy nền không chặn UI
      setTimeout(() => {
        cleanupExpiredOrders().catch(() => {});
      }, 1000);
    }
  } catch (e) {
    console.warn('[Auto-Cleanup] Throttle check note:', e);
  }
}
