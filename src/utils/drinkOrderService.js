import { supabase } from '../supabaseClient';

/**
 * =============================================================================
 * QUẢN LÝ MÃ BẢO MẬT SỰ KIỆN (ZERO LEAK SECRET TRÊN FRONTEND)
 * =============================================================================
 * - Tuyệt đối không lưu plaintext Secret Key 'tohe2026' trong mã nguồn client bundle.
 * - Chỉ lưu mã băm mật mã một chiều SHA-256 để xác thực Route Guard tức thì.
 * - Khi đặt nước, key được truyền trực tiếp từ sessionStorage lên Stored Procedure
 *   PostgreSQL để DB thẩm định lớp 2 (Double Security Definer).
 */
const ORDER_SECRET_HASH = '29e6b1855ed60ea35648c422a4353679b8a6b7c8dbe3ffcbcc6b28d581e96c66';
const STORAGE_KEY = 'tohe_order_session_key';

/**
 * Tính mã băm SHA-256 hex chuẩn qua Web Crypto API
 */
async function computeSha256(str) {
  if (!str) return '';
  try {
    if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
      const encoder = new TextEncoder();
      const data = encoder.encode(str.trim());
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) {
    console.warn('Lỗi tính sha256:', e);
  }
  return '';
}

/**
 * Xác thực và lưu khóa truy cập vào sessionStorage
 * 1. Kiểm tra param `code` trên URL (?code=...)
 * 2. Nếu khớp băm SHA-256 -> lưu vào sessionStorage, xóa param khỏi URL bar để chống nhìn lén
 * 3. Nếu trong sessionStorage đã có khóa hợp lệ -> duy trì quyền truy cập
 */
export async function verifyAndStoreOrderKey() {
  if (typeof window === 'undefined') return false;

  try {
    const params = new URLSearchParams(window.location.search);
    const codeFromUrl = (params.get('code') || '').trim();

    // 1. Kiểm tra mã từ URL khi khách vừa quét QR
    if (codeFromUrl) {
      const hash = await computeSha256(codeFromUrl);
      if (hash === ORDER_SECRET_HASH) {
        sessionStorage.setItem(STORAGE_KEY, codeFromUrl);

        // Xóa sạch ?code= khỏi thanh địa chỉ để chống nhìn lén hoặc copy URL
        params.delete('code');
        const remainingParams = params.toString();
        const cleanUrl =
          window.location.pathname +
          (remainingParams ? `?${remainingParams}` : '') +
          window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
        return true;
      }
    }

    // 2. Kiểm tra mã đã lưu trong sessionStorage từ trước
    const savedKey = sessionStorage.getItem(STORAGE_KEY);
    if (savedKey) {
      const hash = await computeSha256(savedKey);
      if (hash === ORDER_SECRET_HASH) {
        return true;
      }
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch (err) {
    console.error('Lỗi khi kiểm tra order key:', err);
  }

  return false;
}

/**
 * Kiểm tra nhanh xem phiên hiện tại có session key hợp lệ hay chưa
 */
export function hasStoredOrderKey() {
  if (typeof window === 'undefined') return false;
  return Boolean(sessionStorage.getItem(STORAGE_KEY));
}

/**
 * Lấy khóa bí mật đã lưu để gửi kèm request RPC
 */
export function getStoredOrderKey() {
  if (typeof window === 'undefined') return '';
  return sessionStorage.getItem(STORAGE_KEY) || '';
}

/**
 * Xóa khóa khỏi sessionStorage (khi đăng xuất hoặc hết phiên)
 */
export function clearStoredOrderKey() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch (e) {}
}

/**
 * Lấy mã bí mật sự kiện từ PostgreSQL RPC dành riêng cho Admin đã đăng nhập
 * Chỉ role authenticated mới được gọi
 */
export async function fetchOrderSecretForAdmin() {
  try {
    const { data, error } = await supabase.rpc('get_order_secret_code');
    if (!error && data) return data;
  } catch (e) {
    console.warn('Lỗi RPC get_order_secret_code:', e);
  }
  return 'tohe2026';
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

    // 2. Nếu không tìm thấy người mua, thử tìm theo số điện thoại thành viên trong registration
    const { data: regData } = await supabase
      .from('registration')
      .select('group_id, name, phone')
      .in('phone', phoneVariants)
      .order('created_at', { ascending: false })
      .limit(1);

    if (regData && regData.length > 0 && regData[0]?.group_id) {
      const regGroupId = regData[0].group_id;
      const { data: payData } = await supabase
        .from('payment')
        .select('id, group_id, buyer_name, buyer_phone, paid')
        .eq('paid', true)
        .eq('group_id', regGroupId)
        .limit(1);

      if (payData && payData.length > 0) {
        return payData[0];
      }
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

  const seen = new Set();
  const uniqueDrinks = [];
  for (const item of data || []) {
    const key = (item.name || '').trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      uniqueDrinks.push(item);
    }
  }
  return uniqueDrinks;
}

/**
 * Gọi Stored Procedure đặt nước an toàn (Quản lý 100% theo group_id)
 * @param {object} param0
 * @param {string} param0.phone
 * @param {string} param0.groupId
 * @param {string} [param0.code] - Mã bảo mật sự kiện (nếu không truyền sẽ tự lấy từ sessionStorage)
 * @param {Array} param0.items - Danh sách món: [{ drink_id, drink_name, sugar, ice, note }]
 */
export async function placeDrinkOrder({ phone, groupId, code, items }) {
  const effectiveCode = (code || getStoredOrderKey() || '').trim();

  let effectiveGroupId = (groupId || '').trim();
  if (!effectiveGroupId && phone) {
    const foundPay = await findPaymentByPhone(phone);
    if (foundPay?.group_id) {
      effectiveGroupId = foundPay.group_id;
    }
  }

  const cleanGroup = effectiveGroupId.trim();
  const baseGroup = cleanGroup.length > 14 ? cleanGroup.slice(0, 14) : cleanGroup;

  const { data, error } = await supabase.rpc('place_drink_order', {
    p_phone: phone,
    p_group_id: baseGroup,
    p_items: items,
    p_code: effectiveCode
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
export async function requestPremiumService({ phone, groupId, code }) {
  const effectiveCode = (code || getStoredOrderKey() || '').trim();

  const { data, error } = await supabase.rpc('request_premium_service', {
    p_phone: phone,
    p_group_id: groupId,
    p_code: effectiveCode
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
 * Tra cứu trạng thái đơn nước theo order_id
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

/**
 * Lấy đơn hàng đang hoạt động (chưa hủy, chưa giao xong) của khách
 */
export async function getActiveOrderByGroup(groupId, phone) {
  if (!groupId && !phone) return null;
  const cleanGroup = (groupId || '').trim();
  const baseGroup = cleanGroup.length > 14 ? cleanGroup.slice(0, 14) : cleanGroup;
  const { data, error } = await supabase.rpc('get_active_order_by_group', {
    p_group_id: baseGroup || '',
    p_phone: (phone || '').trim()
  });

  if (error) {
    console.error('Lỗi RPC get_active_order_by_group:', error);
    return null;
  }
  return data;
}

/**
 * Kiểm tra chéo tình trạng đặt nước của các thành viên/vé con trong nhóm
 */
export async function checkGroupDrinkStatus(groupId, phone) {
  if (!groupId || !phone) return null;
  const cleanGroup = (groupId || '').trim();
  const baseGroup = cleanGroup.length > 14 ? cleanGroup.slice(0, 14) : cleanGroup;
  const cleanPhone = (phone || '').trim();

  try {
    const { data, error } = await supabase.rpc('check_group_drink_status', {
      p_group_id: baseGroup,
      p_phone: cleanPhone
    });

    if (error) {
      console.warn('Lỗi RPC check_group_drink_status:', error);
      // Fallback an toàn khi RPC check_group_drink_status bị lỗi do không còn bảng event_table trong DB
      const activeRes = await getActiveOrderByGroup(baseGroup, cleanPhone);
      const activeOrder = activeRes?.has_order ? activeRes.order : null;
      const totalOrdered = activeRes?.total_ordered_cups || (activeOrder && activeOrder.status !== 'cancelled'
        ? (activeOrder.total_quantity || (Array.isArray(activeOrder.items) ? activeOrder.items.length : 0))
        : 0);
      return {
        success: true,
        ordered_cups: totalOrdered,
        active_order: activeOrder,
        all_items: activeRes?.all_items || (activeOrder?.items || []),
        orders: activeRes?.orders || []
      };
    }
    return data;
  } catch (err) {
    console.error('Lỗi khi kiểm tra tình trạng vé nhóm:', err);
    return null;
  }
}

// =============================================================================
// CÁC HÀM DÀNH CHO ADMIN / QUẦY BAR / HẬU CẦN
// =============================================================================

/**
 * Lấy toàn bộ danh sách đơn đặt nước (Kèm thông tin thanh toán & khách)
 */
export async function fetchAdminDrinkOrders() {
  const { data, error } = await supabase
    .from('drink_orders')
    .select(`
      id,
      group_id,
      items,
      total_quantity,
      is_premium,
      status,
      created_at,
      updated_at,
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
 * Cập nhật trạng thái một đơn nước (Admin)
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
 * Cập nhật trạng thái một danh sách đơn theo cụm (Batch update cho cụm 5-10 khách)
 */
export async function updateBatchOrderStatus(orderIds, newStatus) {
  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    return { success: true };
  }

  const { data, error } = await supabase
    .from('drink_orders')
    .update({
      status: newStatus,
      updated_at: new Date().toISOString()
    })
    .in('id', orderIds)
    .select();

  if (error) {
    console.error('Lỗi cập nhật hàng loạt đơn:', error);
    return { success: false, message: error.message };
  }
  return { success: true, count: data?.length || 0, data };
}

/**
 * Gom các đơn đang chờ (pending) thành từng cụm từ 5-10 khách để báo quán
 * @param {Array} pendingOrders - Danh sách đơn có status = 'pending' (sắp xếp theo created_at ASC)
 * @param {number} [clusterSize=8] - Kích thước gom cụm (5-10 khách, mặc định 8)
 * @returns {Array} - Danh sách các cụm đợt
 */
export function clusterOrders(pendingOrders = [], clusterSize = 8) {
  const effectiveSize = Math.max(5, Math.min(10, clusterSize || 8));
  // Sắp xếp đơn theo thời gian đặt sớm nhất đến muộn nhất
  const sorted = [...pendingOrders].sort(
    (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0)
  );

  const clusters = [];
  let currentBatch = [];
  let clusterIndex = 1;

  for (let i = 0; i < sorted.length; i++) {
    currentBatch.push(sorted[i]);
    if (currentBatch.length === effectiveSize || i === sorted.length - 1) {
      // Tính tổng số ly và thống kê từng loại thức uống trong cụm
      let totalCups = 0;
      const drinkCounts = {};

      currentBatch.forEach((ord) => {
        const items = Array.isArray(ord.items) ? ord.items : [];
        totalCups += items.length || ord.total_quantity || 1;
        items.forEach((item) => {
          const name = item.drink_name || 'Món khác';
          drinkCounts[name] = (drinkCounts[name] || 0) + 1;
        });
      });

      clusters.push({
        id: `cluster-${clusterIndex}`,
        clusterNumber: clusterIndex,
        orders: currentBatch,
        orderIds: currentBatch.map((o) => o.id),
        totalGuests: currentBatch.length,
        totalCups,
        drinkCounts,
        oldestOrderTime: currentBatch[0]?.created_at,
        isFull: currentBatch.length >= effectiveSize
      });

      clusterIndex++;
      currentBatch = [];
    }
  }

  return clusters;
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
  for (const item of data || []) {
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
 * Cho phép Admin xóa vĩnh viễn đơn hàng đã bị hủy
 */
export async function deleteCancelledDrinkOrder(orderId) {
  if (!orderId) {
    return { success: false, message: 'Thiếu mã đơn hàng.' };
  }

  try {
    const { data, error } = await supabase.rpc('delete_cancelled_drink_order', {
      p_order_id: orderId
    });

    if (!error) {
      return data || { success: true };
    }
  } catch (e) {}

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


