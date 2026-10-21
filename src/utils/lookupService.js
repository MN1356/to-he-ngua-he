import { supabase } from '../supabaseClient.js';

export const CACHE_KEY = 'cached_payment_lookup';

/**
 * Kiểm tra định dạng số điện thoại Việt Nam hợp lệ
 * (Chấp nhận 10 chữ số, đầu 03, 05, 07, 08, 09 hoặc +84)
 */
export function isValidPhone(phone) {
  if (!phone) return false;
  const clean = phone.trim().replace(/[\s.-]/g, '');
  return /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/.test(clean) || /^0[0-9]{9}$/.test(clean);
}

/**
 * Kiểm tra định dạng mã code THNH-XXXX-XXXX
 * (Bắt đầu bằng THNH-, theo sau 4 ký tự, gạch nối, 4 ký tự)
 */
export function isValidOrderCode(code) {
  if (!code) return false;
  const clean = code.trim().toUpperCase();
  return /^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}(-[0-9]{2})?$/.test(clean);
}

/**
 * Kiểm tra định dạng phần đuôi mã XXXX-XXXX (khi tiền tố THNH- đã cố định)
 */
export function isValidOrderSuffix(suffix) {
  if (!suffix) return false;
  const clean = suffix.trim().toUpperCase();
  return /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(clean);
}

/**
 * Tách lấy phần đuôi mã (bỏ THNH hoặc THNH- nếu có)
 */
export function extractOrderSuffix(code) {
  if (!code) return '';
  let clean = code.trim().toUpperCase().replace(/[^A-Za-z0-9-]/g, '');
  if (clean.startsWith('THNH-')) {
    return clean.slice(5);
  }
  if (clean.startsWith('THNH')) {
    return clean.slice(4);
  }
  return clean;
}

/**
 * Tự động định dạng phần đuôi mã thành XXXX-XXXX khi người dùng gõ hoặc dán
 * Tự động loại bỏ THNH hoặc THNH- nếu người dùng dán cả mã đầy đủ
 */
export function formatOrderSuffixInput(val) {
  if (!val) return '';
  let clean = val.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

  // Nếu người dùng dán cả cụm có chữ THNH ở đầu thì cắt bỏ
  if (clean.startsWith('THNH')) {
    clean = clean.slice(4);
  }

  // Giới hạn tối đa 8 ký tự (XXXX + XXXX)
  if (clean.length > 8) {
    clean = clean.slice(0, 8);
  }

  // Tự động chèn dấu gạch ngang ở giữa
  if (clean.length <= 4) {
    return clean;
  }
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}

/**
 * Hỗ trợ tự động định dạng mã theo mẫu THNH-XXXX-XXXX khi người dùng nhập đầy đủ
 */
export function formatOrderCodeInput(val) {
  if (!val) return '';
  let clean = val.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

  if (clean.length > 14) {
    clean = clean.slice(0, 14);
  }

  if (clean.length <= 4) {
    return clean;
  }
  if (clean.length <= 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  if (clean.length <= 12) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8)}`;
  }
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}-${clean.slice(12)}`;
}

/**
 * Gọi hàm tra cứu thông tin thanh toán & người tham gia
 * @param {string} phone - Số điện thoại người mua
 * @param {string} groupId - Mã tra cứu (Định dạng: THNH-XXXX-XXXX hoặc THNH-XXXX-XXXX-XX)
 * @param {object} options - Tùy chọn (onError, onSuccess)
 */
export async function lookupPayment(phone, groupId, options = {}) {
  try {
    const rawPhone = (phone || '').trim();
    const rawGroupId = (groupId || '').trim();

    // 1. Kiểm tra rỗng
    if (!rawPhone || !rawGroupId) {
      const msg = 'Vui lòng nhập đầy đủ Số điện thoại và Mã tra cứu.';
      if (options.onError) options.onError(msg);
      return null;
    }

    // 2. Ràng buộc định dạng Số điện thoại
    if (!isValidPhone(rawPhone)) {
      const msg = 'Số điện thoại không đúng định dạng (gồm 10 chữ số, VD: 0912345678).';
      if (options.onError) options.onError(msg);
      return null;
    }

    // 3. Ràng buộc định dạng Mã tra cứu
    const cleanGroupId = rawGroupId.toUpperCase();
    if (!isValidOrderCode(cleanGroupId)) {
      const msg = 'Mã tra cứu không đúng định dạng THNH-XXXX-XXXX (VD: THNH-1234-5678).';
      if (options.onError) options.onError(msg);
      return null;
    }

    const cleanPhone = rawPhone.replace(/[\s.-]/g, '');

    // Nếu là mã vé con có hậu tố -01, -02..., tách lấy baseGroupId để tra cứu payment
    const lookupGroupId = cleanGroupId.length > 14 ? cleanGroupId.slice(0, 14) : cleanGroupId;

    // 4. Gọi hàm RPC trong PostgreSQL
    const { data, error } = await supabase.rpc('lookup_payment', {
      p_phone: cleanPhone,
      p_group_id: lookupGroupId
    });

    if (error) {
      // Xử lý lỗi từ PostgreSQL: sai thông tin hoặc bị khóa rate limit
      let errMsg = 'Số điện thoại hoặc mã tra cứu không chính xác.';
      const rawMsg = (error.message || '').toLowerCase();

      if (rawMsg.includes('rate') || rawMsg.includes('khóa') || rawMsg.includes('quá nhiều')) {
        errMsg = error.message;
      }

      console.warn('Lỗi RPC lookup_payment:', error);
      if (options.onError) options.onError(errMsg);
      return null;
    }

    // Nếu RPC trả về object chứa lỗi
    if (data && data.error) {
      const errMsg = data.message || 'Số điện thoại hoặc mã tra cứu không chính xác.';
      if (options.onError) options.onError(errMsg);
      return null;
    }

    // Kiểm tra dữ liệu rỗng
    const isEmpty =
      !data ||
      (Array.isArray(data) && data.length === 0) ||
      (typeof data === 'object' && Object.keys(data).length === 0);

    if (isEmpty) {
      const emptyMsg = 'Số điện thoại hoặc mã tra cứu không chính xác.';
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
    console.error('Lỗi kết nối máy chủ:', err);
    const connMsg = 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.';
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
      return parsed.data;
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
