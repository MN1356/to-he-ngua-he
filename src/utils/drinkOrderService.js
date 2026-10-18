import { supabase } from '../supabaseClient';

export const TABLE_SECRET_KEY = 'tohenguahe_table_secret_2026';

/**
 * Tính chữ ký số HMAC-SHA256 cho mã bàn (cắt lấy 8 ký tự hex đầu)
 * Hoạt động trực tiếp trên trình duyệt bằng Web Crypto API
 * @param {string} tableCode - Mã bàn (ví dụ: '01', '02', 'B01')
 * @returns {Promise<string>} - Chữ ký 8 ký tự hex (ví dụ: 'a8f3b2c1')
 */
export async function computeTableSignature(tableCode) {
  const code = (tableCode || '').trim();
  if (!code) return '';

  const message = `TABLE_${code}`;

  try {
    if (window?.crypto?.subtle) {
      const enc = new TextEncoder();
      const keyData = enc.encode(TABLE_SECRET_KEY);
      const msgData = enc.encode(message);

      const cryptoKey = await window.crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );

      const signature = await window.crypto.subtle.sign('HMAC', cryptoKey, msgData);
      const hashArray = Array.from(new Uint8Array(signature));
      const hashHex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
      return hashHex.slice(0, 8);
    }
  } catch (err) {
    console.warn('Lỗi Web Crypto API khi tính HMAC, fallback gọi Supabase RPC:', err);
  }

  // Fallback gọi hàm SQL RPC trên Supabase
  try {
    const { data } = await supabase.rpc('get_table_signature', { p_table_code: code });
    return data || '';
  } catch (rpcErr) {
    console.error('Lỗi khi lấy chữ ký số bàn:', rpcErr);
    return '';
  }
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
  return data || [];
}

/**
 * Lấy thông tin bàn theo mã code (ví dụ: '01')
 */
export async function fetchTableByCode(tableCode) {
  if (!tableCode) return null;
  const { data, error } = await supabase
    .from('event_table')
    .select('*')
    .eq('code', tableCode.trim())
    .single();

  if (error) {
    console.warn('Không tìm thấy bàn:', tableCode, error);
    return null;
  }
  return data;
}

/**
 * Gọi Stored Procedure đặt nước an toàn (món thường)
 */
export async function placeDrinkOrder({ phone, groupId, tableCode, sig, items }) {
  const { data, error } = await supabase.rpc('place_drink_order', {
    p_phone: phone,
    p_group_id: groupId,
    p_table_code: tableCode,
    p_sig: sig,
    p_items: items
  });

  if (error) {
    console.error('Lỗi RPC place_drink_order:', error);
    return {
      success: false,
      message: error.message || 'Không thể gửi đơn đặt nước. Vui lòng thử lại.'
    };
  }

  return data;
}

/**
 * Gọi Stored Procedure phục vụ tại bàn cho khách Premium
 */
export async function requestPremiumService({ phone, groupId, tableCode, sig }) {
  const { data, error } = await supabase.rpc('request_premium_service', {
    p_phone: phone,
    p_group_id: groupId,
    p_table_code: tableCode,
    p_sig: sig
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
  return data || [];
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


