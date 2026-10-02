import { supabase, isSupabaseConfigured } from '../supabaseClient';

/**
 * Gửi email vé với cơ chế RETRY tự động (tối đa 3 lần):
 * @param {Object} params
 * @param {string} params.groupId - Mã đặt chỗ (VD: THNH-xxxx-xxxx)
 * @param {string} [params.paymentId] - UUID thanh toán
 * @param {string} [params.buyerPhone] - Số điện thoại người mua
 * @param {number} [params.maxRetries=3] - Số lần thử lại tối đa
 * @param {Function} [params.onAttempt] - Callback báo cáo tiến độ từng lượt thử (attempt, maxRetries, status, error)
 * @returns {Promise<{success: boolean, data?: any, attempts: number}>}
 */
export async function sendEmailWithRetry({
  groupId,
  paymentId,
  buyerPhone,
  maxRetries = 3,
  onAttempt
}) {
  let attempt = 0;
  let lastError = null;

  // Lấy access token của quản trị viên nếu có phiên đăng nhập
  let token = null;
  try {
    const { data: { session } = {} } = await supabase.auth.getSession();
    token = session?.access_token || null;
  } catch (e) {}

  while (attempt < maxRetries) {
    attempt++;
    if (onAttempt) {
      onAttempt(attempt, maxRetries, 'sending', null);
    }

    try {
      const headers = {
        'Content-Type': 'application/json'
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          groupId,
          paymentId,
          phone: buyerPhone,
          force: true // Bắt buộc gửi lại / gửi bù
        })
      });

      const resJson = await res.json().catch(() => null);

      if (res.ok && resJson && resJson.success) {
        if (onAttempt) {
          onAttempt(attempt, maxRetries, 'success', null);
        }
        return { success: true, data: resJson, attempts: attempt };
      }

      const errMsg = resJson?.error || `Lỗi HTTP ${res.status}: Không thể gửi email`;
      lastError = new Error(errMsg);
    } catch (err) {
      lastError = err;
    }

    if (onAttempt) {
      onAttempt(attempt, maxRetries, 'retrying', lastError.message);
    }

    // Nếu chưa hết số lần thử, chờ delay tăng dần (1.2s -> 2.5s) trước khi retry
    if (attempt < maxRetries) {
      const delayMs = attempt === 1 ? 1200 : 2500;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  if (onAttempt) {
    onAttempt(attempt, maxRetries, 'failed', lastError?.message || 'Gửi thất bại sau các lần thử');
  }

  throw lastError || new Error(`Gửi email thất bại sau ${maxRetries} lần thử.`);
}

/**
 * Quét toàn bộ bảng `payment` tìm các bản ghi đã thanh toán (paid = true)
 * nhưng chưa gửi được email (email_sent != true), tự động gửi với cơ chế retry
 * @param {Object} [options]
 * @param {Function} [options.onProgress] - (current, total, currentItem) => void
 * @returns {Promise<{total: number, sent: number, failed: number, results: Array}>}
 */
export async function scanAndSendUnsentPayments({ onProgress } = {}) {
  if (!isSupabaseConfigured) {
    return { total: 0, sent: 0, failed: 0, results: [], error: 'Supabase chưa được cấu hình' };
  }

  try {
    // 1. Quét các đơn đã thanh toán nhưng chưa gửi được mail
    const { data: unsentList, error } = await supabase
      .from('payment')
      .select('id, group_id, buyer_name, buyer_phone, buyer_email, amount, paid, email_sent, created_at')
      .eq('paid', true)
      .or('email_sent.is.null,email_sent.eq.false')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('[Auto-EmailScanner] Lỗi quét bảng payment:', error);
      return { total: 0, sent: 0, failed: 0, results: [], error: error.message };
    }

    if (!unsentList || unsentList.length === 0) {
      return { total: 0, sent: 0, failed: 0, results: [] };
    }

    console.log(`[Auto-EmailScanner] Phát hiện ${unsentList.length} đơn đã thanh toán chưa có email vé. Bắt đầu gửi tự động...`);

    const results = [];
    let sentCount = 0;
    let failedCount = 0;

    for (let i = 0; i < unsentList.length; i++) {
      const p = unsentList[i];
      if (onProgress) {
        onProgress(i + 1, unsentList.length, p);
      }

      try {
        const sendRes = await sendEmailWithRetry({
          groupId: p.group_id,
          paymentId: p.id,
          buyerPhone: p.buyer_phone,
          maxRetries: 3
        });

        sentCount++;
        results.push({
          id: p.id,
          groupId: p.group_id,
          buyerName: p.buyer_name,
          status: 'success',
          attempts: sendRes.attempts
        });
      } catch (err) {
        failedCount++;
        results.push({
          id: p.id,
          groupId: p.group_id,
          buyerName: p.buyer_name,
          status: 'failed',
          error: err.message
        });
      }

      // Nghỉ ngắn giữa các đơn
      await new Promise((resolve) => setTimeout(resolve, 400));
    }

    // Nếu có đơn gửi thành công, thông báo để Admin cập nhật dữ liệu bảng
    if (sentCount > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('payment-updated'));
    }

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('tohe_last_email_scan_time', String(Date.now()));
      localStorage.setItem('tohe_last_email_scan_summary', JSON.stringify({
        time: new Date().toISOString(),
        total: unsentList.length,
        sent: sentCount,
        failed: failedCount
      }));
    }

    return {
      total: unsentList.length,
      sent: sentCount,
      failed: failedCount,
      results
    };
  } catch (err) {
    console.warn('[Auto-EmailScanner] Lỗi xử lý:', err);
    return { total: 0, sent: 0, failed: 0, results: [], error: err.message };
  }
}

/**
 * Trình kích hoạt tự động quét định kỳ (Throttled):
 * Kiểm tra xem lần quét cuối có cách đây >= intervalMinutes (mặc định 30 phút) không.
 * Nếu có thì chạy quét ngầm.
 * @param {number} [intervalMinutes=30] - Thời gian giãn cách giữa các lần quét (mặc định 30 phút)
 */
export function triggerAutoEmailScanThrottled(intervalMinutes = 30) {
  if (typeof window === 'undefined') return;

  try {
    const lastScanStr = localStorage.getItem('tohe_last_email_scan_time');
    const now = Date.now();
    const intervalMs = intervalMinutes * 60 * 1000;

    if (!lastScanStr || now - Number(lastScanStr) >= intervalMs) {
      localStorage.setItem('tohe_last_email_scan_time', String(now));
      // Chạy ngầm không chặn luồng UI
      setTimeout(() => {
        scanAndSendUnsentPayments().catch((e) => {
          console.warn('[Auto-EmailScanner] Lỗi quét nền:', e);
        });
      }, 1500);
    }
  } catch (e) {
    console.warn('[Auto-EmailScanner] Throttle note:', e);
  }
}
