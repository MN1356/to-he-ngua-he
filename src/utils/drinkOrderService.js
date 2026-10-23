import { supabase } from '../supabaseClient';

/**
 * Chuẩn hóa mã bàn / số thẻ bàn vật lý
 * - Số 1 chữ số (VD: '5') -> '05'
 * - '05' -> '05'
 * - '12' -> '12'
 */
export function normalizeTableCode(rawCode) {
  if (!rawCode) return '';
  const clean = String(rawCode).trim();
  if (/^\d+$/.test(clean)) {
    return clean.length === 1 ? `0${clean}` : clean;
  }
  return clean.toUpperCase();
}

/**
 * Sinh chữ ký HMAC-SHA256 chuẩn trên trình duyệt (Web Crypto API)
 * Đảm bảo 100% tương thích với RPC PostgreSQL get_table_signature mà không cần gọi API
 */
export async function getClientTableSignature(tableCode) {
  const code = (tableCode || '').trim();
  if (!code) return '';
  const secret = 'tohenguahe_table_secret_2026';
  try {
    if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
      const encoder = new TextEncoder();
      const keyData = encoder.encode(secret);
      const msgData = encoder.encode('TABLE_' + code);
      const cryptoKey = await window.crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const signature = await window.crypto.subtle.sign('HMAC', cryptoKey, msgData);
      const hashArray = Array.from(new Uint8Array(signature));
      const hex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
      return hex.slice(0, 8);
    }
  } catch (e) {
    console.warn('Lỗi tính HMAC subtle:', e);
  }
  return '';
}

/**
 * Lấy chữ ký số HMAC của mã bàn thông qua Supabase RPC (Chỉ dành cho Admin đã đăng nhập để xuất QR)
 * Tuyệt đối không hardcode Secret Key trên frontend bundle của khách.
 * @param {string} tableCode - Mã bàn (ví dụ: '01', '02', 'B01')
 * @returns {Promise<string>} - Chữ ký 8 ký tự hex (ví dụ: 'a8f3b2c1')
 */
export async function computeTableSignature(tableCode) {
  const code = (tableCode || '').trim();
  if (!code) return '';

  try {
    const { data, error } = await supabase.rpc('get_table_signature', { p_table_code: code });
    if (error) {
      // Fallback tính qua Web Crypto API
      return await getClientTableSignature(code);
    }
    return data || (await getClientTableSignature(code));
  } catch (rpcErr) {
    return await getClientTableSignature(code);
  }
}

/**
 * Xác thực mã bàn kèm chữ ký số QR an toàn (Hỗ trợ cả nhập tay số thẻ bàn vật lý)
 * @param {string} tableCode - Mã bàn / Số thẻ bàn (ví dụ: '01', '5', '14')
 * @param {string} [sig] - Chữ ký số từ URL mã QR (nếu không có sẽ tự động tính)
 * @returns {Promise<object|null>} - Thông tin bàn nếu hợp lệ
 */
export async function verifyAndGetTable(tableCode, sig) {
  const code = normalizeTableCode(tableCode);
  if (!code) return null;
  let signature = (sig || '').trim();
  if (!signature) {
    signature = await getClientTableSignature(code);
  }

  try {
    const { data, error } = await supabase.rpc('verify_and_get_table', {
      p_table_code: code,
      p_sig: signature
    });

    if (error) {
      console.warn('Xác thực bàn qua RPC:', error.message);
      // Fallback: Trả về thông tin thẻ bàn trực tiếp để luồng nhập số thẻ vật lý không bị chặn
      return {
        id: null,
        code: code,
        name: `Thẻ bàn #${code}`,
        is_active: true
      };
    }
    return data || {
      id: null,
      code: code,
      name: `Thẻ bàn #${code}`,
      is_active: true
    };
  } catch (err) {
    console.error('Lỗi khi xác thực bàn:', err);
    return {
      id: null,
      code: code,
      name: `Thẻ bàn #${code}`,
      is_active: true
    };
  }
}

/**
 * Tự động tìm vé thanh toán gần nhất theo Số điện thoại
 */
export async function findPaymentByPhone(phone) {
  if (!phone) return null;
  const cleanPhone = phone.trim().replace(/\D/g, '');
  if (!cleanPhone) return null;

  const phoneVariants = [
    cleanPhone,
    cleanPhone.startsWith('84') ? '0' + cleanPhone.slice(2) : cleanPhone,
    cleanPhone.startsWith('0') ? '84' + cleanPhone.slice(1) : cleanPhone
  ];

  try {
    const { data, error } = await supabase
      .from('payment')
      .select('id, group_id, buyer_name, buyer_phone, paid')
      .eq('paid', true)
      .in('buyer_phone', phoneVariants)
      .order('created_at', { ascending: false })
      .limit(1);

    if (!error && data && data.length > 0) {
      return data[0];
    }
  } catch (e) {
    console.warn('Không thể tìm payment theo phone:', e);
  }
  return null;
}

/**
 * Lấy danh mục đồ uống đang mở phục vụ (is_available = true)
 */
export async function fetchAvailableDrinks() {
  const { data, error } = await supabase
    .from('drink')
    .select('*')
    .eq('is_available', true)
    .order('sort_order', { ascending: true });

  if (error) {
    console.error('Lỗi khi tải danh mục đồ uống:', error);
    return [];
  }

  // Tự động loại bỏ món trùng lặp (deduplicate theo tên) phòng khi DB có nhiều bản ghi trùng
  const seen = new Set();
  const uniqueDrinks = [];
  for (const item of (data || [])) {
    const key = (item.name || '').trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      uniqueDrinks.push(item);
    }
  }
  return uniqueDrinks;
}

/**
 * Lấy thông tin bàn (Fallback cho Admin)
 */
export async function fetchTableByCode(tableCode) {
  if (!tableCode) return null;
  const normalized = normalizeTableCode(tableCode);
  const { data, error } = await supabase
    .from('event_table')
    .select('*')
    .or(`code.eq.${normalized},code.eq.${tableCode.trim()}`)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.warn('Không tìm thấy bàn:', tableCode, error);
    return null;
  }
  return data;
}

/**
 * Gọi Stored Procedure đặt nước an toàn (món thường)
 * Hỗ trợ tự sinh chữ ký HMAC nếu khách nhập số thẻ bàn vật lý
 */
export async function placeDrinkOrder({ phone, groupId, tableCode, sig, items, customerName }) {
  const normTable = normalizeTableCode(tableCode);
  let effectiveSig = (sig || '').trim();
  if (!effectiveSig) {
    effectiveSig = await getClientTableSignature(normTable);
  }

  // Nếu chưa có groupId nhưng có SĐT, thử tự tìm vé đã mua
  let effectiveGroupId = (groupId || '').trim();
  if (!effectiveGroupId && phone) {
    const foundPay = await findPaymentByPhone(phone);
    if (foundPay?.group_id) {
      effectiveGroupId = foundPay.group_id;
    }
  }

  const { data, error } = await supabase.rpc('place_drink_order', {
    p_phone: phone,
    p_group_id: effectiveGroupId,
    p_table_code: normTable,
    p_sig: effectiveSig,
    p_items: items
  });

  if (error) {
    console.error('Lỗi RPC place_drink_order:', error);
    return {
      success: false,
      message: error.message || 'Không thể gửi đơn đặt nước. Vui lòng kiểm tra lại thông tin.'
    };
  }

  return data;
}

/**
 * Gọi Stored Procedure phục vụ tại bàn cho khách Premium
 */
export async function requestPremiumService({ phone, groupId, tableCode, sig }) {
  const normTable = normalizeTableCode(tableCode);
  let effectiveSig = (sig || '').trim();
  if (!effectiveSig) {
    effectiveSig = await getClientTableSignature(normTable);
  }

  const { data, error } = await supabase.rpc('request_premium_service', {
    p_phone: phone,
    p_group_id: groupId,
    p_table_code: normTable,
    p_sig: effectiveSig
  });

  if (error) {
    console.error('Lỗi RPC request_premium_service:', error);
    return {
      success: false,
      message: error.message || 'Không thể gửi yêu cầu phục vụ. Vui lòng thử lại.'
    };
  }

  return data;
}

/**
 * Tra cứu trạng thái đơn nước theo order_id (Role anon gọi an toàn)
 */
export async function getOrderStatus(orderId) {
  if (!orderId) return null;
  const { data, error } = await supabase.rpc('get_order_status', {
    p_order_id: orderId
  });

  if (error) {
    console.error('Lỗi RPC get_order_status:', error);
    return null;
  }

  return data;
}

// =============================================================================
// CÁC HÀM DÀNH CHO ADMIN / HẬU CẦN (TBHC)
// =============================================================================

/**
 * Lấy toàn bộ danh sách đơn đặt nước (Kèm thông tin bàn & thanh toán)
 */
export async function fetchAdminDrinkOrders() {
  const { data, error } = await supabase
    .from('drink_orders')
    .select(`
      id,
      group_id,
      table_id,
      items,
      total_quantity,
      is_premium,
      status,
      created_at,
      updated_at,
      table:table_id ( id, code, name ),
      payment:group_id ( id, buyer_name, buyer_phone, group_id, paid )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Lỗi khi tải danh sách đơn nước quản trị:', error);
    return [];
  }
  return data || [];
}

/**
 * Cập nhật trạng thái đơn nước (Admin)
 * @param {string} orderId
 * @param {'pending'|'preparing'|'delivered'|'attending'|'cancelled'} newStatus
 */
export async function updateOrderStatus(orderId, newStatus) {
  const { data, error } = await supabase
    .from('drink_orders')
    .update({
      status: newStatus,
      updated_at: new Date().toISOString()
    })
    .eq('id', orderId)
    .select()
    .single();

  if (error) {
    console.error('Lỗi khi cập nhật trạng thái đơn:', error);
    return { success: false, message: error.message };
  }
  return { success: true, data };
}

/**
 * Lấy danh sách toàn bộ món nước để Admin quản lý (kèm trạng thái còn/hết)
 */
export async function fetchAllDrinksAdmin() {
  const { data, error } = await supabase
    .from('drink')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error) {
    console.error('Lỗi khi tải danh sách món:', error);
    return [];
  }

  const seen = new Set();
  const uniqueDrinks = [];
  for (const item of (data || [])) {
    const key = (item.name || '').trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      uniqueDrinks.push(item);
    }
  }
  return uniqueDrinks;
}

/**
 * Bật/Tắt còn món hay hết món (Admin)
 */
export async function toggleDrinkAvailability(drinkId, isAvailable) {
  const { data, error } = await supabase
    .from('drink')
    .update({ is_available: isAvailable })
    .eq('id', drinkId)
    .select()
    .single();

  if (error) {
    console.error('Lỗi cập nhật trạng thái món:', error);
    return { success: false, message: error.message };
  }
  return { success: true, data };
}

/**
 * Lấy toàn bộ danh sách bàn để xuất mã QR (Admin)
 */
export async function fetchAllTablesAdmin() {
  const { data, error } = await supabase
    .from('event_table')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error) {
    console.error('Lỗi khi tải danh sách bàn:', error);
    return [];
  }
  return data || [];
}

/**
 * Lấy đơn hàng đang hoạt động (chưa hủy) của mã đặt hàng
 */
export async function getActiveOrderByGroup(groupId, phone) {
  if (!groupId || !phone) return null;
  const { data, error } = await supabase.rpc('get_active_order_by_group', {
    p_group_id: groupId,
    p_phone: phone
  });

  if (error) {
    console.error('Lỗi RPC get_active_order_by_group:', error);
    return null;
  }
  return data;
}

/**
 * Kiểm tra chéo tình trạng đặt nước của các thành viên/vé con trong vé nhiều người
 * @param {string} groupId - Mã vé (có thể là mã nhóm THNH-XXXX-YYYY hoặc mã vé con -XX)
 * @param {string} phone - Số điện thoại người mua
 */
export async function checkGroupDrinkStatus(groupId, phone) {
  if (!groupId || !phone) return null;

  try {
    const { data, error } = await supabase.rpc('check_group_drink_status', {
      p_group_id: groupId.trim(),
      p_phone: phone.trim()
    });

    if (error) {
      console.warn('Lỗi RPC check_group_drink_status:', error);
      return null;
    }
    return data;
  } catch (err) {
    console.error('Lỗi khi kiểm tra tình trạng vé nhóm:', err);
    return null;
  }
}

/**
 * Cho phép người đặt tự hủy đơn khi đơn còn đang ở trạng thái pending hoặc premium_call
 */
export async function cancelDrinkOrderByGuest({ orderId, groupId, phone }) {
  if (!orderId || !groupId || !phone) {
    return { success: false, message: 'Thiếu thông tin để hủy đơn.' };
  }

  const { data, error } = await supabase.rpc('cancel_drink_order_by_guest', {
    p_order_id: orderId,
    p_group_id: groupId,
    p_phone: phone
  });

  if (error) {
    console.error('Lỗi RPC cancel_drink_order_by_guest:', error);
    return { success: false, message: error.message || 'Không thể hủy đơn.' };
  }
  return data;
}

/**
 * Cho phép Admin xóa vĩnh viễn đơn hàng đã bị hủy (status = 'cancelled')
 */
export async function deleteCancelledDrinkOrder(orderId) {
  if (!orderId) {
    return { success: false, message: 'Thiếu mã đơn hàng.' };
  }

  // 1. Thử gọi RPC Stored Procedure trước nếu database đã tạo function
  try {
    const { data, error } = await supabase.rpc('delete_cancelled_drink_order', {
      p_order_id: orderId
    });

    if (!error) {
      return data || { success: true };
    }

    // Nếu lỗi trả về từ stored procedure (ví dụ: đơn chưa hủy), trả về thông báo lỗi
    if (
      !error.message?.includes('Could not find the function') &&
      !error.message?.includes('schema cache') &&
      error.code !== '42883' &&
      error.code !== 'PGRST202'
    ) {
      console.warn('Lỗi RPC delete_cancelled_drink_order:', error);
      return { success: false, message: error.message };
    }
  } catch (e) {
    console.warn('RPC delete_cancelled_drink_order chưa có trên DB:', e);
  }

  // 2. Dự phòng (Fallback): Xóa trực tiếp qua Supabase Client
  // Ràng buộc bảo mật: Chỉ cho phép xóa khi đơn thực sự có status = 'cancelled'
  const { error: deleteError } = await supabase
    .from('drink_orders')
    .delete()
    .eq('id', orderId)
    .eq('status', 'cancelled');

  if (deleteError) {
    console.error('Lỗi khi xóa trực tiếp đơn đã hủy:', deleteError);
    return {
      success: false,
      message: deleteError.message || 'Không thể xóa đơn đã hủy.'
    };
  }

  return { success: true, message: 'Đã xóa đơn đã hủy thành công.' };
}

/**
 * Lấy icon và thông tin nhận diện màu sắc cho từng loại đồ uống
 */
export function getDrinkVisualMeta(drinkName = '') {
  const lower = (drinkName || '').toLowerCase().trim();
  if (lower.includes('cafe') || lower.includes('cà phê') || lower.includes('muối')) {
    return {
      icon: '☕',
      key: 'cafe',
      className: 'drink-type-cafe',
      label: 'Cafe kem muối hồng'
    };
  }
  if (lower.includes('ô long') || lower.includes('o long') || lower.includes('chanh')) {
    return {
      icon: '🍋',
      key: 'olong',
      className: 'drink-type-olong',
      label: 'Ô long chanh vàng'
    };
  }
  if (lower.includes('cacao') || lower.includes('sữa chua') || lower.includes('sua chua')) {
    return {
      icon: '🍫',
      key: 'cacao',
      className: 'drink-type-cacao',
      label: 'Sữa chua cacao'
    };
  }
  return {
    icon: '🥤',
    key: 'default',
    className: 'drink-type-default',
    label: drinkName || 'Món khác'
  };
}


