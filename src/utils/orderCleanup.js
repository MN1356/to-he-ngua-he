import { supabase, isSupabaseConfigured } from '../supabaseClient';

/**
 * Tự động xóa các đơn chưa thanh toán quá 24h:
 * 1. Tìm các bản ghi trong bảng `payment` có `paid = false` (hoặc chưa thanh toán) và `created_at < 24 giờ trước`
 * 2. Xóa các bản ghi trong bảng `registration` liên kết với các mã thanh toán này
 * 3. Xóa các bản ghi `payment` đó
 * 4. Đồng thời dọn dẹp các đơn đăng ký mồ côi (không có payment hoặc payment đã bị hủy) quá 24h
 */
export async function cleanupExpiredOrders() {
  if (!isSupabaseConfigured) {
    return { success: false, reason: 'Supabase chưa được cấu hình' };
  }

  try {
    const cutoffTime = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // 1. Lấy danh sách payment chưa thanh toán quá 24h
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
      const paymentIds = expiredPayments.map((p) => p.id);
      const groupIds = expiredPayments.map((p) => p.group_id).filter(Boolean);

      // 2. Xóa registration tương ứng theo group_id
      if (groupIds.length > 0) {
        const { data: delRegData, error: regDelErr } = await supabase
          .from('registration')
          .delete()
          .in('group_id', groupIds)
          .select('id');

        if (!regDelErr && delRegData) {
          deletedRegsCount += delRegData.length;
        }
      }

      // 3. Xóa payment chưa thanh toán
      const { data: delPayData, error: payDelErr } = await supabase
        .from('payment')
        .delete()
        .in('id', paymentIds)
        .select('id');

      if (!payDelErr && delPayData) {
        deletedPaymentsCount = delPayData.length;
      }
    }

    // 4. Dọn dẹp đăng ký mồ côi (không có group_id) quá 24h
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
        `[Auto-Cleanup] Đã dọn dẹp thành công ${deletedPaymentsCount} giao dịch thanh toán và ${deletedRegsCount} đơn đăng ký quá 24h chưa hoàn thành.`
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
 * Mặc định: tối đa 1 lần mỗi 15 phút trên mỗi trình duyệt
 */
export function triggerAutoCleanupThrottled(intervalMinutes = 15) {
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
