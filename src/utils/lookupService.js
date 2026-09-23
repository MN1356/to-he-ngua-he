import { supabase } from '../supabaseClient';

export const CACHE_KEY = 'cached_payment_lookup';

/**
 * Gọi hàm tra cứu thông tin thanh toán & người tham gia
 * @param {string} phone - Số điện thoại người mua
 * @param {string} groupId - Mã tra cứu (VD: THNH-1234-5678)
 * @param {object} options - Tùy chọn (silentAlert, onError, onSuccess)
 */
export async function lookupPayment(phone, groupId, options = {}) {
  try {
    const cleanPhone = (phone || '').trim();
    const cleanGroupId = (groupId || '').trim();

    if (!cleanPhone || !cleanGroupId) {
      const msg = 'Vui lòng nhập đầy đủ Số điện thoại và Mã tra cứu.';
      if (!options.silentAlert) alert(msg);
      if (options.onError) options.onError(msg);
      return null;
    }

    // Gọi hàm RPC trong PostgreSQL
    const { data, error } = await supabase.rpc('lookup_payment', {
      p_phone: cleanPhone,
      p_group_id: cleanGroupId
    });

    if (error) {
      // Bắt exception từ PostgreSQL: sai thông tin hoặc bị khóa do rate limit
      const errMsg = error.message || 'Không tìm thấy thông tin phù hợp hoặc yêu cầu bị từ chối.';
      if (!options.silentAlert) alert(errMsg);
      if (options.onError) options.onError(errMsg);
      return null;
    }

    if (!data) {
      const emptyMsg = 'Không tìm thấy dữ liệu đơn hàng tương ứng với thông tin đã nhập.';
      if (!options.silentAlert) alert(emptyMsg);
      if (options.onError) options.onError(emptyMsg);
      return null;
    }

    // Lưu vào localStorage để tránh mất dữ liệu khi lỡ tay F5
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        phone: cleanPhone,
        group_id: cleanGroupId,
        data: data,
        timestamp: new Date().toISOString()
      })
    );

    if (options.onSuccess) {
      options.onSuccess(data);
    }

    return data;
  } catch (err) {
    console.error('Lỗi kết nối:', err);
    const connMsg = 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.';
    if (!options.silentAlert) alert(connMsg);
    if (options.onError) options.onError(connMsg);
    return null;
  }
}

// Hàm tự động khôi phục dữ liệu khi vừa mở lại/F5 trang
export function restoreFromLocalStorage() {
  const saved = localStorage.getItem(CACHE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      console.log('Khôi phục dữ liệu từ bộ nhớ đệm:', parsed.data);
      return parsed;
    } catch (e) {
      localStorage.removeItem(CACHE_KEY);
    }
  }
  return null;
}

// Hàm xóa bộ nhớ đệm tra cứu
export function clearCachedLookup() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch (e) {}
}
