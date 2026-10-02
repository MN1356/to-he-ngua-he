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
    // Gọi hàm RPC cleanup_expired_bookings bảo mật (chạy SECURITY DEFINER trên server)
    const { data: cleanedCount, error: rpcErr } = await supabase.rpc('cleanup_expired_bookings');

    if (rpcErr) {
      console.warn('[Auto-Cleanup] Lỗi gọi RPC cleanup_expired_bookings:', rpcErr);
      return { success: false, error: rpcErr };
    }

    const count = Number(cleanedCount) || 0;
    if (count > 0) {
      console.log(
        `[Auto-Cleanup] Đã dọn dẹp và hoàn slot thành công cho ${count} đơn quá hạn.`
      );
      // Bắn event để màn hình Admin / DataManager cập nhật nếu đang mở
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('registration-updated'));
        window.dispatchEvent(new CustomEvent('payment-updated'));
      }
    }

    return {
      success: true,
      deletedPayments: count,
      deletedRegistrations: count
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
