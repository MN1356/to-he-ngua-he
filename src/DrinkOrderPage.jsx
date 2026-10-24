import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Coffee,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Sparkles,
  Check,
  RotateCcw,
  Plus,
  Minus,
  Loader2,
  X,
  Users,
  Ticket,
  User,
  Phone,
  LogOut,
  Search,
  Lock,
  Unlock
} from 'lucide-react';
import { supabase } from './supabaseClient';
import {
  lookupPayment,
  isValidPhone,
  isValidOrderCode,
  formatOrderCodeInput
} from './utils/lookupService';
import {
  fetchAvailableDrinks,
  placeDrinkOrder,
  getOrderStatus,
  getActiveOrderByGroup,
  getDrinkVisualMeta,
  checkGroupDrinkStatus,
  getStoredOrderKey,
  findPaymentByPhone
} from './utils/drinkOrderService';
import './drinkOrder.css';

// Tùy chọn đường & đá mặc định
const SUGAR_OPTIONS = ['100%', '50%', '0%'];
const ICE_OPTIONS = ['Bình thường', 'Ít đá', 'Không đá'];

// Helper đọc đồng bộ thông tin vé từ localStorage ngay khi khởi tạo component
function getInitialLocalStorageTicket() {
  if (typeof window === 'undefined') return null;
  try {
    // 1. Kiểm tra cached_payment_lookup
    const rawLookup = localStorage.getItem('cached_payment_lookup');
    if (rawLookup) {
      const parsed = JSON.parse(rawLookup);
      if (parsed && (parsed.phone || parsed.group_id)) {
        return {
          phone: parsed.phone || '',
          groupId: parsed.group_id || parsed.data?.group_id || '',
          customerName: parsed.data?.buyer_name || '',
          data: parsed.data || null,
          source: 'cached_payment_lookup'
        };
      }
    }

    // 2. Kiểm tra tohe_pending_order
    const rawPending = localStorage.getItem('tohe_pending_order');
    if (rawPending) {
      const parsed = JSON.parse(rawPending);
      if (parsed && (parsed.phone || parsed.group_id)) {
        return {
          phone: parsed.phone || '',
          groupId: parsed.group_id || '',
          customerName: parsed.buyer_name || parsed.name || '',
          data: null,
          source: 'tohe_pending_order'
        };
      }
    }

    // 3. Kiểm tra tohe_recent_phone & tohe_recent_group_id
    const recentPhone = localStorage.getItem('tohe_recent_phone');
    const recentGroup = localStorage.getItem('tohe_recent_group_id');
    if (recentPhone || recentGroup) {
      return {
        phone: recentPhone || '',
        groupId: recentGroup || '',
        customerName: '',
        data: null,
        source: 'recent_storage'
      };
    }
  } catch (e) {
    console.warn('Lỗi đọc initial ticket từ localStorage:', e);
  }
  return null;
}

export default function DrinkOrderPage({ onGoHome }) {
  const initialSaved = getInitialLocalStorageTicket();

  // 1. Thông tin cá nhân & Vé khách hàng (tự điền luôn từ localStorage ngay khi mở trang)
  const [customerName, setCustomerName] = useState(initialSaved?.customerName || '');
  const [phone, setPhone] = useState(initialSaved?.phone || '');
  const [groupId, setGroupId] = useState(initialSaved?.groupId || '');
  const [hasWorkshopTicket, setHasWorkshopTicket] = useState(Boolean(initialSaved?.data || initialSaved?.groupId));
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [ticketData, setTicketData] = useState(initialSaved?.data || null);
  const [isCachedSession, setIsCachedSession] = useState(Boolean(initialSaved?.data));
  const [cachedInfo, setCachedInfo] = useState(initialSaved);

  const hasAutoLoadedRef = useRef(false);
  const isManualChangeTicketRef = useRef(false);

  // 2. Thực đơn & Chọn món
  const [drinks, setDrinks] = useState([]);
  const [drinksLoading, setDrinksLoading] = useState(true);
  const [orderItems, setOrderItems] = useState({}); // { [drinkId]: { quantity, sugar, ice, note } }
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // 3. Theo dõi đơn Live
  const [activeOrder, setActiveOrder] = useState(null);
  const [allGroupItems, setAllGroupItems] = useState([]);
  const [groupDrinkStatus, setGroupDrinkStatus] = useState(null);
  const [groupOrders, setGroupOrders] = useState([]);
  const [isOrderingMore, setIsOrderingMore] = useState(false);

  // 4. Modal xác nhận đơn hàng với Timeout đếm ngược 3s
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmCountdown, setConfirmCountdown] = useState(3);

  // Hiệu ứng đếm ngược 3s khi mở Modal xác nhận
  useEffect(() => {
    if (!showConfirmModal) return;
    setConfirmCountdown(3);
    const timer = setInterval(() => {
      setConfirmCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [showConfirmModal]);

  // Tải danh mục đồ uống
  useEffect(() => {
    fetchAvailableDrinks().then((list) => {
      setDrinks(list);
      setDrinksLoading(false);
    });
  }, []);

  // Helper cập nhật dữ liệu đơn nước của nhóm từ kết quả getActiveOrderByGroup
  const applyActiveOrderResponse = useCallback((activeRes) => {
    if (activeRes?.has_order && activeRes.order) {
      setActiveOrder(activeRes.order);
      localStorage.setItem('tohe_active_order_id', activeRes.order.id);
      if (Array.isArray(activeRes.orders) && activeRes.orders.length > 0) {
        setGroupOrders(activeRes.orders);
      }
      if (Array.isArray(activeRes.all_items) && activeRes.all_items.length > 0) {
        setAllGroupItems(activeRes.all_items);
      } else if (Array.isArray(activeRes.order.items)) {
        setAllGroupItems(activeRes.order.items);
      }
    }
  }, []);

  // Cập nhật tình trạng kiểm tra chéo hạn mức các vé trong nhóm
  const refreshGroupStatus = useCallback(
    async (grpId, ph) => {
      const targetGrp = grpId || groupId;
      const targetPhone = ph || phone;
      if (!targetGrp && !targetPhone) return null;
      const res = await checkGroupDrinkStatus(targetGrp, targetPhone);
      if (res?.success) {
        setGroupDrinkStatus(res);
        if (Array.isArray(res.orders) && res.orders.length > 0) {
          setGroupOrders(res.orders);

          // Cập nhật luôn cho activeOrder từ đơn mới nhất (đảm bảo đơn 1 ly cũng nhảy trạng thái, tránh re-render thừa)
          const latestOrder = res.orders[res.orders.length - 1];
          if (latestOrder) {
            setActiveOrder((prev) => {
              if (prev && prev.id === latestOrder.id && prev.status === latestOrder.status) {
                return prev;
              }
              return prev ? { ...prev, ...latestOrder } : latestOrder;
            });
          }
        }
        if (Array.isArray(res.all_items) && res.all_items.length > 0) {
          setAllGroupItems(res.all_items);
        }
        return res;
      }
      return null;
    },
    [groupId, phone]
  );

  // Helper tìm và đọc thông tin vé từ localStorage (hỗ trợ nhiều khóa lưu trữ khác nhau)
  const getTicketFromLocalStorage = useCallback(() => {
    try {
      // 1. Kiểm tra cached_payment_lookup (nguồn chính từ hàm lookup)
      const rawLookup = localStorage.getItem('cached_payment_lookup');
      if (rawLookup) {
        const parsed = JSON.parse(rawLookup);
        if (parsed && (parsed.phone || parsed.group_id)) {
          return {
            phone: parsed.phone || '',
            groupId: parsed.group_id || parsed.data?.group_id || '',
            customerName: parsed.data?.buyer_name || '',
            data: parsed.data || null,
            source: 'cached_payment_lookup'
          };
        }
      }

      // 2. Kiểm tra tohe_pending_order (nguồn khi vừa thanh toán ở form đăng ký)
      const rawPending = localStorage.getItem('tohe_pending_order');
      if (rawPending) {
        const parsed = JSON.parse(rawPending);
        if (parsed && (parsed.phone || parsed.group_id)) {
          return {
            phone: parsed.phone || '',
            groupId: parsed.group_id || '',
            customerName: parsed.buyer_name || parsed.name || '',
            data: null,
            source: 'tohe_pending_order'
          };
        }
      }

      // 3. Kiểm tra tohe_recent_phone & tohe_recent_group_id
      const recentPhone = localStorage.getItem('tohe_recent_phone');
      const recentGroup = localStorage.getItem('tohe_recent_group_id');
      if (recentPhone || recentGroup) {
        return {
          phone: recentPhone || '',
          groupId: recentGroup || '',
          customerName: '',
          data: null,
          source: 'recent_storage'
        };
      }
    } catch (e) {
      console.warn('Lỗi đọc localStorage:', e);
    }
    return null;
  }, []);

  // Áp dụng thông tin vé nạp từ localStorage
  const applyLoadedTicket = useCallback(
    async (info) => {
      if (!info) return;
      isManualChangeTicketRef.current = false;
      const targetPhone = (info.phone || '').trim();
      const targetGroup = (info.groupId || '').trim();

      if (targetPhone) setPhone(targetPhone);
      if (targetGroup) setGroupId(targetGroup);
      if (info.customerName) setCustomerName(info.customerName);

      // Nếu đã có dữ liệu vé đầy đủ trong cache -> áp dụng ngay lập tức
      if (info.data) {
        setTicketData(info.data);
        if (info.data.buyer_name) setCustomerName(info.data.buyer_name);
        setHasWorkshopTicket(true);
        setIsCachedSession(true);

        const effectiveGrp = targetGroup || info.data.group_id;
        if (effectiveGrp && targetPhone) {
          refreshGroupStatus(effectiveGrp, targetPhone);
          getActiveOrderByGroup(effectiveGrp, targetPhone).then(applyActiveOrderResponse);
        }
        return;
      }

      // Nếu chỉ có SĐT / Mã vé nhưng chưa có data object -> tự động tra cứu để nạp đầy đủ
      if (targetPhone) {
        setLookupLoading(true);
        let effectiveGrp = targetGroup;
        if (!effectiveGrp) {
          const foundPay = await findPaymentByPhone(targetPhone);
          if (foundPay?.group_id) {
            effectiveGrp = foundPay.group_id;
            setGroupId(effectiveGrp);
          }
        }

        if (effectiveGrp) {
          const data = await lookupPayment(targetPhone, effectiveGrp);
          setLookupLoading(false);
          if (data) {
            setTicketData(data);
            if (data.buyer_name) setCustomerName(data.buyer_name);
            setHasWorkshopTicket(true);
            setIsCachedSession(true);
            refreshGroupStatus(effectiveGrp, targetPhone);
            getActiveOrderByGroup(effectiveGrp, targetPhone).then(applyActiveOrderResponse);
          }
        } else {
          setLookupLoading(false);
        }
      }
    },
    [refreshGroupStatus]
  );

  // Tự động tìm và nạp từ localStorage CHỈ MỘT LẦN DUY NHẤT khi mount ban đầu
  useEffect(() => {
    if (hasAutoLoadedRef.current || isManualChangeTicketRef.current) return;
    hasAutoLoadedRef.current = true;
    const saved = getTicketFromLocalStorage();
    if (saved) {
      setCachedInfo(saved);
      applyLoadedTicket(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Khôi phục đơn hàng đang theo dõi nếu khách F5 trang
  useEffect(() => {
    try {
      const savedOrderId = localStorage.getItem('tohe_active_order_id');
      if (savedOrderId) {
        getOrderStatus(savedOrderId).then((res) => {
          if (res?.success) {
            setActiveOrder(res);
            if (res.group_id) {
              getActiveOrderByGroup(res.group_id, res.customer_phone || '').then(applyActiveOrderResponse);
            }
          }
        });
      }
    } catch (e) {}
  }, []);

  // Lắng nghe Realtime WebSocket đơn hàng của khách
  useEffect(() => {
    const cleanGroup = (groupId || activeOrder?.group_id || '').trim();
    const baseGroup = cleanGroup.length > 14 ? cleanGroup.slice(0, 14) : cleanGroup;
    if (!activeOrder?.id && !baseGroup) return;

    const channelName = baseGroup
      ? `live-guest-group-${baseGroup}`
      : `live-guest-order-${activeOrder?.id}`;

    const channelFilter = baseGroup
      ? `group_id=eq.${baseGroup}`
      : `id=eq.${activeOrder?.id}`;

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'drink_orders',
          filter: channelFilter
        },
        (payload) => {
          if (payload.new) {
            setActiveOrder((prev) => {
              if (prev && prev.id === payload.new.id) {
                return { ...prev, ...payload.new };
              }
              return prev;
            });

            setGroupOrders((prev) => {
              if (!prev || prev.length === 0) return [payload.new];
              const exists = prev.some((o) => o.id === payload.new.id);
              if (exists) {
                return prev.map((o) => (o.id === payload.new.id ? { ...o, ...payload.new } : o));
              }
              return [...prev, payload.new];
            });

            if (baseGroup && phone) {
              refreshGroupStatus(baseGroup, phone);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeOrder?.id, activeOrder?.group_id, groupId, phone, refreshGroupStatus]);

  // Smart Polling 5s qua RPC check_group_drink_status
  // - Đảm bảo Zero-Trust: dữ liệu đơn cô lập theo group_id, không làm lộ thông tin cá nhân qua RLS
  // - Hoạt động độc lập và làm lưới an toàn dự phòng kể cả khi WebSocket bị rớt kết nối
  // - Tự động dừng khi đơn đã hoàn thành/hủy hoặc khi khách tắt/thu nhỏ màn hình
  useEffect(() => {
    const isDone = activeOrder?.status === 'delivered' || activeOrder?.status === 'cancelled';
    const effectiveGroup = (groupId || activeOrder?.group_id || '').trim();
    const effectivePhone = (phone || activeOrder?.customer_phone || '').trim();

    if (!activeOrder || isDone || (!effectiveGroup && !effectivePhone)) return;

    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        refreshGroupStatus(effectiveGroup, effectivePhone);
      }
    }, 5000);

    // Kích hoạt cập nhật ngay khi khách bật lại màn hình điện thoại
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshGroupStatus(effectiveGroup, effectivePhone);
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [activeOrder?.id, activeOrder?.status, activeOrder?.group_id, activeOrder?.customer_phone, groupId, phone, refreshGroupStatus]);

  // Đăng nhập / Kiểm tra vé theo hàm order_lookup (lookupPayment)
  const handleVerifyTicket = async (e) => {
    if (e) e.preventDefault();
    setLookupError('');

    if (!phone) {
      setLookupError('Vui lòng nhập Số điện thoại đã đăng ký vé.');
      return;
    }

    if (!groupId) {
      setLookupError('Vui lòng nhập Mã tra cứu vé THNH-XXXX-XXXX.');
      return;
    }

    setLookupLoading(true);

    let effectiveGroup = (groupId || '').trim();
    if (!effectiveGroup) {
      const foundPay = await findPaymentByPhone(phone);
      if (foundPay?.group_id) {
        effectiveGroup = foundPay.group_id;
        setGroupId(effectiveGroup);
      }
    }

    if (!effectiveGroup) {
      setLookupLoading(false);
      setLookupError('Chưa tìm thấy mã vé theo số điện thoại này. Bạn vui lòng nhập thêm Mã vé THNH-XXXX-XXXX.');
      return;
    }

    const data = await lookupPayment(phone, effectiveGroup, {
      onError: (msg) => setLookupError(msg)
    });

    setLookupLoading(false);

    if (data) {
      isManualChangeTicketRef.current = false;
      setTicketData(data);
      if (data.buyer_name && !customerName) {
        setCustomerName(data.buyer_name);
      }
      setHasWorkshopTicket(true);
      await refreshGroupStatus(effectiveGroup, phone);

      // Kiểm tra xem mã vé này có đơn nước nào đang mở không
      getActiveOrderByGroup(effectiveGroup, phone).then(applyActiveOrderResponse);
    }
  };

  // Đổi mã vé: Mở khóa form cho phép nhập / sửa tiếp thông tin vé
  const handleLogoutTicket = () => {
    isManualChangeTicketRef.current = true;
    setTicketData(null);
    setHasWorkshopTicket(false);
    setIsCachedSession(false);
    setCachedInfo(null);
    setActiveOrder(null);
    setGroupDrinkStatus(null);
    setGroupOrders([]);
    setAllGroupItems([]);
    setOrderItems({});
    setLookupError('');
    // Giữ nguyên SĐT và Mã vé hiện tại trong state để khách có thể tiếp tục chỉnh sửa thay vì phải gõ lại từ đầu
    // Đồng thời xóa các key lưu trữ cũ để không bị auto-lookup đè lại
    try {
      localStorage.removeItem('cached_payment_lookup');
      localStorage.removeItem('tohe_active_order_id');
      localStorage.removeItem('tohe_pending_order');
      localStorage.removeItem('tohe_recent_phone');
      localStorage.removeItem('tohe_recent_group_id');
    } catch (e) {}
  };

  // Danh sách toàn bộ các món thực tế đã đặt trong nhóm (kể cả đặt qua nhiều đợt)
  const itemsToDisplay = (allGroupItems && allGroupItems.length > 0)
    ? allGroupItems
    : (activeOrder?.items || []);

  const totalItemsCount = itemsToDisplay.length;

  // Tính toán số ly được phép đặt
  const activeOrderQuantity =
    activeOrder && activeOrder.status !== 'cancelled'
      ? (activeOrder.total_quantity || (Array.isArray(activeOrder.items) ? activeOrder.items.length : 0))
      : 0;

  const totalQuota =
    groupDrinkStatus?.total_quota ||
    ticketData?.plan?.drink ||
    ticketData?.registrations?.length ||
    (ticketData ? 1 : 99);

  // Danh sách từng cốc với đầy đủ thông tin trạng thái & đợt đặt
  const cupsList = useMemo(() => {
    // 1. Nếu có groupOrders từ DB
    if (groupOrders && groupOrders.length > 0) {
      const list = [];
      groupOrders.forEach((ord, orderIdx) => {
        const orderStatus = ord.status || 'pending';
        const items = Array.isArray(ord.items) ? ord.items : [];
        items.forEach((it) => {
          list.push({
            ...it,
            orderId: ord.id,
            orderIndex: orderIdx + 1,
            totalOrders: groupOrders.length,
            status: it.status || orderStatus,
            createdAt: ord.created_at
          });
        });
      });
      if (list.length > 0) return list;
    }

    // 2. Nếu chỉ có activeOrder hoặc allGroupItems
    if (activeOrder) {
      const items = Array.isArray(allGroupItems) && allGroupItems.length > 0
        ? allGroupItems
        : (Array.isArray(activeOrder.items) ? activeOrder.items : []);
      return items.map((it) => ({
        ...it,
        orderId: activeOrder.id,
        orderIndex: 1,
        totalOrders: 1,
        status: it.status || activeOrder.status || 'pending',
        createdAt: activeOrder.created_at
      }));
    }

    return [];
  }, [groupOrders, activeOrder, allGroupItems]);

  // Xác định chế độ 1 cốc: nếu gói vé chỉ có 1 nước VÀ số cốc đã đặt <= 1 -> Giữ nguyên giao diện như hiện tại
  const isSingleCupMode = totalQuota === 1 || (cupsList.length <= 1 && totalQuota <= 1);

  const orderedCount = Math.max(
    groupDrinkStatus?.ordered_cups ?? 0,
    totalItemsCount,
    cupsList.length,
    activeOrderQuantity
  );

  const remainingQuota = ticketData
    ? (groupDrinkStatus?.remaining_quota !== undefined
        ? Math.min(groupDrinkStatus.remaining_quota, Math.max(0, totalQuota - orderedCount))
        : Math.max(0, totalQuota - orderedCount))
    : 99;

  const allowedDrinks = ticketData ? (isOrderingMore ? remainingQuota : remainingQuota || 1) : 99;

  // Helper render badge trạng thái cho từng cốc nước
  const renderCupStatusBadge = (status) => {
    if (status === 'delivered') {
      return (
        <span className="drink-cup-status-badge delivered">
          <CheckCircle2 size={13} />
          <span>Đã giao nước</span>
        </span>
      );
    }
    if (status === 'preparing') {
      return (
        <span className="drink-cup-status-badge preparing">
          <Coffee size={13} />
          <span>Đang pha chế</span>
        </span>
      );
    }
    if (status === 'cancelled') {
      return (
        <span className="drink-cup-status-badge cancelled">
          <span>Đã hủy</span>
        </span>
      );
    }
    return (
      <span className="drink-cup-status-badge pending">
        <Clock size={13} />
        <span>Tiếp nhận</span>
      </span>
    );
  };

  // Tính tổng số ly khách đang chọn trong giỏ
  const selectedTotalCount = Object.values(orderItems).reduce(
    (sum, item) => sum + (item.quantity || 0),
    0
  );

  // Tăng giảm số lượng (Bắt buộc phải đăng nhập vé xong mới được chọn)
  const handleQuantityChange = (drink, delta) => {
    if (!ticketData) {
      setLookupError('Vui lòng đăng nhập vé ở Bước 1 để mở khóa chọn nước.');
      const loginElem = document.getElementById('drink-login-section');
      if (loginElem) loginElem.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    setOrderItems((prev) => {
      const current = prev[drink.id] || {
        drink_id: drink.id,
        drink_name: drink.name,
        quantity: 0,
        sugar: '100%',
        ice: 'Bình thường',
        note: ''
      };
      const newQty = Math.max(0, current.quantity + delta);
      if (delta > 0 && selectedTotalCount >= allowedDrinks) {
        return prev;
      }
      if (newQty === 0) {
        const next = { ...prev };
        delete next[drink.id];
        return next;
      }
      return {
        ...prev,
        [drink.id]: { ...current, quantity: newQty }
      };
    });
  };

  // Đổi tùy chọn đá/đường
  const handleOptionChange = (drinkId, field, value) => {
    if (!ticketData) return;
    setOrderItems((prev) => {
      if (!prev[drinkId]) return prev;
      return {
        ...prev,
        [drinkId]: {
          ...prev[drinkId],
          [field]: value
        }
      };
    });
  };

  // Mở modal xác nhận trước khi gửi đơn (đếm ngược 3s chống bấm nhầm)
  const handleOpenConfirmModal = () => {
    if (!ticketData) {
      setSubmitError('Vui lòng đăng nhập vé của bạn ở Bước 1 trước khi gửi đơn.');
      const loginElem = document.getElementById('drink-login-section');
      if (loginElem) loginElem.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (selectedTotalCount === 0) {
      setSubmitError('Vui lòng chọn ít nhất 1 món nước.');
      return;
    }
    setSubmitError('');
    setShowConfirmModal(true);
  };

  // Gửi đơn đặt nước
  const handleSubmitOrder = async () => {
    if (!ticketData) {
      setSubmitError('Vui lòng đăng nhập vé của bạn ở Bước 1 trước khi gửi đơn.');
      const loginElem = document.getElementById('drink-login-section');
      if (loginElem) loginElem.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (selectedTotalCount === 0) {
      setSubmitError('Vui lòng chọn ít nhất 1 món nước.');
      return;
    }

    setSubmitLoading(true);
    setSubmitError('');

    const itemsPayload = [];
    Object.values(orderItems).forEach((item) => {
      for (let i = 0; i < item.quantity; i++) {
        itemsPayload.push({
          drink_id: item.drink_id,
          drink_name: item.drink_name,
          sugar: item.sugar || '100%',
          ice: item.ice || 'Bình thường',
          note: item.note || ''
        });
      }
    });

    const res = await placeDrinkOrder({
      phone: phone || ticketData?.buyer_phone || '0900000000',
      groupId: groupId || ticketData?.group_id || null,
      code: getStoredOrderKey(),
      items: itemsPayload
    });

    setSubmitLoading(false);

    if (res?.success) {
      const newOrder = {
        id: res.order_id,
        status: 'pending',
        group_id: res.group_id || groupId,
        items: itemsPayload,
        total_quantity: itemsPayload.length,
        created_at: new Date().toISOString()
      };
      setActiveOrder(newOrder);
      setGroupOrders((prev) => {
        const filtered = (prev || []).filter((o) => o.id !== newOrder.id);
        return [...filtered, newOrder];
      });
      setAllGroupItems((prev) => [...prev, ...itemsPayload]);
      localStorage.setItem('tohe_active_order_id', res.order_id);
      setIsOrderingMore(false);
      setOrderItems({});
      setShowConfirmModal(false);

      const effectiveGrp = res.group_id || groupId;
      if (effectiveGrp) {
        refreshGroupStatus(effectiveGrp, phone);
        getActiveOrderByGroup(effectiveGrp, phone).then(applyActiveOrderResponse);
      }
    } else {
      setSubmitError(res?.message || 'Đã có lỗi xảy ra khi gửi đơn.');
    }
  };

  // =============================================================================
  // GIAO DIỆN THEO DÕI ĐƠN LIVE (KHI ĐÃ GỬI ĐƠN)
  // =============================================================================
  if (activeOrder && !isOrderingMore) {
    const currentStatus = activeOrder.status;
    const isCompleted = currentStatus === 'delivered';
    const isPreparing = currentStatus === 'preparing';

    // Thống kê tiến độ cho trường hợp nhiều cốc
    const totalCups = cupsList.length;
    const deliveredCups = cupsList.filter((c) => c.status === 'delivered').length;
    const preparingCups = cupsList.filter((c) => c.status === 'preparing').length;
    const pendingCups = cupsList.filter((c) => c.status === 'pending' || !c.status).length;
    const allDelivered = totalCups > 0 && deliveredCups === totalCups;
    const hasPreparing = preparingCups > 0;
    const progressPercent = totalCups > 0 ? Math.round((deliveredCups / totalCups) * 100) : 0;

    const handleRefreshStatus = async () => {
      const targetGrp = groupId || activeOrder?.group_id;
      const targetPhone = phone;
      if (activeOrder?.id) {
        const res = await getOrderStatus(activeOrder.id);
        if (res?.success) setActiveOrder((prev) => ({ ...prev, ...res }));
      }
      if (targetGrp && targetPhone) {
        refreshGroupStatus(targetGrp, targetPhone);
        getActiveOrderByGroup(targetGrp, targetPhone).then(applyActiveOrderResponse);
      }
    };

    return (
      <div className="drink-order-page">
        <div className="drink-order-container">
          <header className="drink-order-header">
            <img src="/to-he-mascot-run.webp" alt="Tò He" className="drink-order-brand-logo" />
            <h1 className="drink-order-title">Workshop Tò He Ngựa Hé</h1>
            <p className="drink-order-subtitle">Tra cứu tình trạng đơn nước uống</p>
          </header>

          <div className="drink-tracker-card">
            {/* Hero nhận diện theo Mã vé group_id */}
            <div className="drink-physical-card-hero" style={{ background: 'linear-gradient(135deg, rgba(184, 130, 25, 0.15) 0%, rgba(199, 81, 41, 0.15) 100%)' }}>
              <span className="hero-tag-label">MÃ VÉ</span>
              <span className="hero-tag-number" style={{ fontSize: '1.75rem', fontFamily: 'monospace', letterSpacing: '0.04em' }}>
                {activeOrder.group_id || groupId || 'THNH-GUEST'}
              </span>
              <span className="hero-tag-sub">
                Người đặt vé: <strong>{ticketData?.buyer_name || 'Khách tham gia'}</strong> {phone && `• ${phone}`}
              </span>
            </div>

            <div className="drink-tracker-header" style={{ marginTop: '1rem' }}>
              <div>
                <h2 className="drink-tracker-title">Tình Trạng Đơn Nước</h2>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Theo dõi trực tiếp từ quầy pha chế
                </p>
              </div>
              <button
                type="button"
                className="drink-btn-secondary"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                onClick={handleRefreshStatus}
              >
                <RefreshCw size={13} />
                <span>Cập nhật</span>
              </button>
            </div>

            {/* PHÂN NHÁNH 1: NẾU VÉ CHỈ CÓ 1 NƯỚC -> GIỮ NGUYÊN GIAO DIỆN HIỆN TẠI */}
            {isSingleCupMode ? (
              <>
                {/* Stepper trạng thái đơn 1 ly: Tiếp nhận -> Đang pha chế (Đã báo quán) -> Đã giao nước */}
                <div className="drink-status-stepper">
                  <div
                    className={`drink-step-item ${currentStatus !== 'cancelled' ? 'active' : ''} ${
                      ['preparing', 'delivered'].includes(currentStatus) ? 'completed' : ''
                    }`}
                  >
                    <div className="drink-step-circle">
                      {['preparing', 'delivered'].includes(currentStatus) ? <Check size={16} /> : 1}
                    </div>
                    <span className="drink-step-label">Tiếp nhận</span>
                  </div>

                  <div
                    className={`drink-step-item ${isPreparing ? 'active' : ''} ${
                      isCompleted ? 'completed' : ''
                    }`}
                  >
                    <div className="drink-step-circle">
                      {isCompleted ? <Check size={16} /> : 2}
                    </div>
                    <span className="drink-step-label">Đang pha chế</span>
                  </div>

                  <div className={`drink-step-item ${isCompleted ? 'active completed' : ''}`}>
                    <div className="drink-step-circle">
                      {isCompleted ? <Check size={16} /> : 3}
                    </div>
                    <span className="drink-step-label">Đã giao nước</span>
                  </div>
                </div>

                {/* Banner trạng thái chi tiết 1 ly */}
                {isCompleted ? (
                  <div className="drink-tracker-alert success">
                    <CheckCircle2 size={22} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Đã hoàn thành! Mời bạn thưởng thức nước</strong>
                      <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                        Đơn nước của bạn đã được pha chế và giao xong. Chúc bạn có những phút giây thật vui và sáng tạo tại workshop Tò He!
                      </div>
                    </div>
                  </div>
                ) : isPreparing ? (
                  <div className="drink-tracker-alert preparing">
                    <Coffee size={22} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Đơn đã được gom báo quán & Đang pha chế...</strong>
                      <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                        Quầy đang chuẩn bị đồ uống theo cụm đợt. Khi nước pha xong, nhân viên sẽ mang nước tới tận bàn cho bạn!
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="drink-tracker-alert pending">
                    <Clock size={22} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Đã nhận đơn đặt nước!</strong>
                      <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                        Đơn của bạn đang trong hàng chờ gom cụm để báo quầy pha chế. Xin vui lòng đợi trong giây lát!
                      </div>
                    </div>
                  </div>
                )}

                {/* Chi tiết món trong đơn (1 ly giữ nguyên không gắn badge trạng thái lặp lại) */}
                <div className="drink-tracker-items-section">
                  <span className="drink-tracker-section-title">
                    Chi tiết món đã đặt ({itemsToDisplay.length} ly)
                  </span>
                  <div className="drink-tracker-items-list">
                    {itemsToDisplay.map((it, idx) => {
                      const meta = getDrinkVisualMeta(it.drink_name);
                      return (
                        <div key={idx} className="drink-tracker-item-row">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                            <span className={`drink-item-badge ${meta.className}`}>
                              {meta.icon}
                            </span>
                            <div>
                              <span style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '0.9rem' }}>
                                {it.drink_name}
                              </span>
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                                {it.sugar || '100%'} đường • {it.ice || 'Bình thường'}
                                {it.note && ` • [${it.note}]`}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              /* PHÂN NHÁNH 2: VÉ CÓ TỪ 2 NƯỚC TRỞ LÊN -> GẮN TRẠNG THÁI VÀO TỪNG CỐC */
              <>
                {/* Tóm tắt tiến độ các ly nước */}
                <div className="drink-cups-progress-summary">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
                    <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                      Tiến độ: {deliveredCups}/{totalCups} ly đã giao
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                      {preparingCups > 0 ? `${preparingCups} ly đang pha` : `${pendingCups} ly chờ pha`}
                    </span>
                  </div>
                  <div className="drink-cups-progress-bar-wrap">
                    <div
                      className="drink-cups-progress-bar-fill"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>

                {/* Banner trạng thái tổng thể cho nhiều cốc */}
                {allDelivered ? (
                  <div className="drink-tracker-alert success">
                    <CheckCircle2 size={22} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Tất cả {totalCups} ly nước đã hoàn thành!</strong>
                      <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                        Toàn bộ đồ uống của bạn đã được pha chế và mang tới tận bàn. Chúc bạn có những phút giây thật vui và sáng tạo tại workshop Tò He!
                      </div>
                    </div>
                  </div>
                ) : hasPreparing || deliveredCups > 0 ? (
                  <div className="drink-tracker-alert preparing">
                    <Coffee size={22} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Đang pha chế & phục vụ ({deliveredCups}/{totalCups} ly đã giao)...</strong>
                      <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                        Quầy đang chuẩn bị các ly nước. Nhân viên sẽ mang nước tới tận bàn cho bạn ngay khi từng ly hoàn tất!
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="drink-tracker-alert pending">
                    <Clock size={22} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Đã nhận {totalCups} ly nước!</strong>
                      <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                        Các ly nước đang trong hàng chờ gom cụm để báo quầy pha chế. Xin vui lòng đợi trong giây lát!
                      </div>
                    </div>
                  </div>
                )}

                {/* Chi tiết từng ly với badge trạng thái riêng của từng cốc */}
                <div className="drink-tracker-items-section">
                  <span className="drink-tracker-section-title">
                    Chi tiết trạng thái từng ly ({cupsList.length} ly)
                  </span>
                  <div className="drink-tracker-items-list">
                    {cupsList.map((it, idx) => {
                      const meta = getDrinkVisualMeta(it.drink_name);
                      return (
                        <div key={idx} className="drink-tracker-item-row">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                            <span className={`drink-item-badge ${meta.className}`}>
                              {meta.icon}
                            </span>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                <span style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.9rem' }}>
                                  Ly #{idx + 1}: {it.drink_name}
                                </span>
                                {it.totalOrders > 1 && (
                                  <span className="drink-cup-order-tag">
                                    Đợt {it.orderIndex}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                                {it.sugar || '100%'} đường • {it.ice || 'Bình thường'}
                                {it.note && ` • [${it.note}]`}
                              </div>
                            </div>
                          </div>

                          {/* Badge trạng thái riêng cho từng cốc nước */}
                          {renderCupStatusBadge(it.status)}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* Thao tác */}
            <div style={{ display: 'flex', gap: '0.65rem', marginTop: '1.25rem', flexWrap: 'wrap' }}>
              {remainingQuota > 0 && (
                <button
                  type="button"
                  className="drink-btn-primary"
                  style={{ flex: 2, minWidth: '170px' }}
                  onClick={() => {
                    setIsOrderingMore(true);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <Plus size={16} />
                  <span>Đặt tiếp ({remainingQuota} ly còn lại)</span>
                </button>
              )}

              {(isCompleted || allDelivered) && (
                <button
                  type="button"
                  className="drink-btn-primary"
                  style={{ flex: 1, minWidth: '140px' }}
                  onClick={() => {
                    setActiveOrder(null);
                    localStorage.removeItem('tohe_active_order_id');
                  }}
                >
                  <RotateCcw size={15} />
                  <span>Đặt đơn nước mới</span>
                </button>
              )}

              {!(isCompleted || allDelivered) && remainingQuota === 0 && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', width: '100%', padding: '0.4rem 0' }}>
                  🔒 Bạn không thể sửa đơn sau khi đã đặt. Xin cảm ơn!
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =============================================================================
  // GIAO DIỆN CHÍNH: FORM ĐẶT NƯỚC (QUẢN LÝ THEO GROUP_ID, ĐĂNG NHẬP ORDER_LOOKUP)
  // =============================================================================
  return (
    <div className="drink-order-page">
      <div className="drink-order-container">
        {/* Header */}
        <header className="drink-order-header">
          <img src="/to-he-mascot-run.webp" alt="Tò He" className="drink-order-brand-logo" />
          <h1 className="drink-order-title">Workshop Tò He Ngựa Hé</h1>
          <p className="drink-order-subtitle">Đặt nước uống tại sự kiện</p>
        </header>

        {/* 1. ĐĂNG NHẬP & NHẬN DIỆN VÉ (HÀM ORDER_LOOKUP) */}
        <div className="drink-card-panel" id="drink-login-section">
          <div className="drink-section-title-wrap">
            <Ticket size={18} className="drink-section-icon" />
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
              <div>
                <h2 className="drink-section-title">
                  {ticketData ? '1. Thông tin vé & Người nhận' : 'Đăng nhập vé đặt nước'}
                </h2>
                <p className="drink-section-sub">
                  {ticketData
                    ? 'Nhận diện gói đồ uống theo vé tham gia của bạn'
                    : 'Nhập Số điện thoại hoặc Mã vé của bạn để mở khóa chọn đồ uống'}
                </p>
              </div>
              {ticketData && (
                <button
                  type="button"
                  className="drink-btn-link"
                  style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}
                  onClick={handleLogoutTicket}
                  title="Đăng xuất vé để nhập mã vé khác"
                >
                  <LogOut size={13} style={{ display: 'inline', marginRight: 4 }} />
                  Đổi mã vé
                </button>
              )}
            </div>
          </div>

          {ticketData ? (
            /* Khi đã đăng nhập thành công */
            <div className="drink-ticket-verified-card" style={{ background: 'var(--box-secondary-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius-md)', padding: '0.85rem 1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>
                      {ticketData.buyer_name || 'Khách tham gia'}
                    </strong>
                    {phone && (
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        • {phone}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                    Mã vé: <code style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>{groupId || ticketData.group_id}</code> • Gói: <strong>{ticketData.plan?.name || 'Vé tham gia'}</strong>
                  </div>
                </div>

                {/* Badge Số ly chọn / Số ly còn lại */}
                <div style={{ background: 'rgba(184, 130, 25, 0.12)', border: '1px solid var(--accent-gold)', borderRadius: 'var(--radius-sm)', padding: '0.35rem 0.75rem', textAlign: 'center', minWidth: '95px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--accent-gold)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Số ly chọn
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--primary)', marginTop: '0.1rem' }}>
                    {selectedTotalCount} / {remainingQuota} ly
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Form Đăng nhập qua lookupPayment (order_lookup) */
            <form onSubmit={handleVerifyTicket} className="drink-login-box">
              {/* Nút nạp nhanh từ Local Storage */}
              {cachedInfo && (
                <div style={{ marginBottom: '1rem' }}>
                  <button
                    type="button"
                    className="drink-btn-secondary"
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.65rem 0.95rem',
                      background: 'rgba(184, 130, 25, 0.08)',
                      borderColor: 'var(--accent-gold)',
                      color: 'var(--text-main)',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '0.85rem'
                    }}
                    onClick={() => applyLoadedTicket(cachedInfo)}
                    disabled={lookupLoading}
                    title="Bấm để nạp thông tin vé đã lưu trên thiết bị này"
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Sparkles size={16} color="var(--accent-gold)" />
                      <span>
                        Nạp từ bộ nhớ máy: <strong>{cachedInfo.customerName || cachedInfo.phone}</strong>{' '}
                        {cachedInfo.groupId && `(${cachedInfo.groupId})`}
                      </span>
                    </span>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-gold)' }}>
                      {lookupLoading ? 'Đang nạp...' : 'Nạp ngay ⚡'}
                    </span>
                  </button>
                </div>
              )}

              <div className="drink-form-grid">
                <div className="drink-form-group">
                  <label className="drink-form-label">
                    Số điện thoại đặt vé *
                  </label>
                  <input
                    type="tel"
                    className="drink-input"
                    placeholder="Ví dụ: 0912345678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={11}
                    required
                  />
                </div>

                <div className="drink-form-group">
                  <label className="drink-form-label">
                    Mã tra cứu vé *
                  </label>
                  <input
                    type="text"
                    className="drink-input"
                    placeholder="THNH-XXXX-XXXX"
                    value={groupId}
                    onChange={(e) => setGroupId(formatOrderCodeInput(e.target.value))}
                    required
                  />
                </div>
              </div>

              {lookupError && (
                <div style={{ color: 'var(--error)', fontSize: '0.82rem', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <AlertCircle size={14} style={{ flexShrink: 0 }} />
                  <span>{lookupError}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
                <button
                  type="submit"
                  className="drink-btn-primary"
                  style={{ width: 'auto', padding: '0.55rem 1.25rem', fontSize: '0.88rem' }}
                  disabled={lookupLoading || !phone || !groupId}
                >
                  {lookupLoading ? (
                    <>
                      <Loader2 size={15} className="lookup-spin" />
                      <span>Đang tra cứu vé...</span>
                    </>
                  ) : (
                    <>
                      <Search size={15} />
                      <span>Đăng nhập / Tra cứu vé</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Khi chưa đăng nhập vé: Hiển thị card hướng dẫn nhẹ nhàng thay vì để khoảng trống hẫng */}
        {!ticketData && (
          <div style={{ textAlign: 'center', padding: '1.75rem 1.25rem', background: 'var(--box-secondary-bg)', borderRadius: 'var(--radius-lg)', border: '1px dashed var(--card-border)', color: 'var(--text-muted)' }}>
            <Coffee size={32} style={{ margin: '0 auto 0.6rem', opacity: 0.7, color: 'var(--accent-gold)' }} />
            <h3 style={{ margin: '0 0 0.35rem', fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-main)' }}>
              Menu gọi nước đang chờ mở khóa
            </h3>
            <p style={{ margin: 0, fontSize: '0.83rem', maxWidth: '400px', marginInline: 'auto', lineHeight: 1.55 }}>
              Vui lòng nhập Số điện thoại hoặc Mã vé ở Bước 1 để hệ thống nhận diện gói vé và mở khóa menu đồ uống tại sự kiện.
            </p>
          </div>
        )}

        {/* CHỈ KHI ĐĂNG NHẬP VÉ XONG MỚI HIỆN BƯỚC CHỌN MÓN VÀ GỬI ĐƠN */}
        {ticketData && (
          <>
            {/* 2. CHỌN MÓN VÀ SỐ LƯỢNG */}
            <div className="drink-card-panel">
              <div className="drink-section-title-wrap">
                <Coffee size={18} className="drink-section-icon" />
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                  <div>
                    <h2 className="drink-section-title">2. Chọn món & Tùy chỉnh</h2>
                    <p className="drink-section-sub">
                      Chọn đồ uống và tùy chỉnh đường, đá theo sở thích của bạn
                    </p>
                  </div>
                  <span className="drink-selected-count-badge">
                    Đã chọn: <strong>{selectedTotalCount}</strong> ly
                  </span>
                </div>
              </div>

              {remainingQuota === 0 && (
                <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 'var(--radius-md)', padding: '0.75rem 1rem', marginBottom: '1rem', color: 'var(--error)', fontSize: '0.85rem' }}>
                  ⚠️ Vé của bạn đã sử dụng đủ hạn mức ({orderedCount}/{totalQuota} ly). Nếu cần gọi thêm, vui lòng liên hệ nhân viên tại quầy.
                </div>
              )}

              {drinksLoading ? (
                <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--text-muted)' }}>
                  <Loader2 size={24} className="lookup-spin" />
                  <p style={{ fontSize: '0.85rem', marginTop: '0.5rem' }}>Đang tải menu đồ uống...</p>
                </div>
              ) : drinks.length === 0 ? (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  Hiện chưa có món nào sẵn sàng phục vụ.
                </p>
              ) : (
                <div className="drink-menu-list">
                  {drinks.map((drink) => {
                    const itemState = orderItems[drink.id];
                    const qty = itemState?.quantity || 0;
                    const isSelected = qty > 0;
                    const visual = getDrinkVisualMeta(drink.name);

                    return (
                      <div
                        key={drink.id}
                        className={`drink-item-card ${isSelected ? 'selected' : ''}`}
                      >
                        <div className="drink-item-top">
                          <div className="drink-item-info">
                            <span className="drink-item-name" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                              <span className={`drink-item-badge ${visual.className}`} style={{ padding: '0.15rem 0.45rem', fontSize: '0.82rem' }}>
                                {visual.icon}
                              </span>
                              <span>{drink.name}</span>
                            </span>
                            {drink.description && (
                              <span className="drink-item-desc">{drink.description}</span>
                            )}
                          </div>

                          {/* Stepper chọn số lượng: Nút sáng rực rỡ cho chọn món */}
                          <div className="drink-stepper">
                            <button
                              type="button"
                              className="drink-stepper-btn"
                              onClick={() => handleQuantityChange(drink, -1)}
                              disabled={qty === 0}
                              aria-label="Giảm"
                            >
                              <Minus size={14} />
                            </button>
                            <span className="drink-stepper-val">{qty}</span>
                            <button
                              type="button"
                              className={`drink-stepper-btn ${selectedTotalCount < allowedDrinks ? 'active-glow' : ''}`}
                              onClick={() => handleQuantityChange(drink, 1)}
                              disabled={selectedTotalCount >= allowedDrinks}
                              aria-label="Tăng"
                              title={selectedTotalCount >= allowedDrinks ? 'Đã đạt tối đa hạn mức vé' : 'Thêm 1 ly'}
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Tuỳ chọn đường, đá khi món được chọn */}
                        {isSelected && (
                          <div className="drink-options-block">
                            <div className="drink-option-row">
                              <span className="drink-option-title">Mức đường:</span>
                              <div className="drink-chips-group">
                                {SUGAR_OPTIONS.map((sugarVal) => (
                                  <button
                                    key={sugarVal}
                                    type="button"
                                    className={`drink-chip ${itemState.sugar === sugarVal ? 'active' : ''}`}
                                    onClick={() => handleOptionChange(drink.id, 'sugar', sugarVal)}
                                  >
                                    {sugarVal === '100%' ? '100% (Chuẩn)' : sugarVal === '50%' ? '50% (Ít ngọt)' : '0% (Không đường)'}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="drink-option-row">
                              <span className="drink-option-title">Mức đá:</span>
                              <div className="drink-chips-group">
                                {ICE_OPTIONS.map((iceVal) => (
                                  <button
                                    key={iceVal}
                                    type="button"
                                    className={`drink-chip ${itemState.ice === iceVal ? 'active' : ''}`}
                                    onClick={() => handleOptionChange(drink.id, 'ice', iceVal)}
                                  >
                                    {iceVal}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <input
                              type="text"
                              className="drink-note-input"
                              placeholder="Ghi chú thêm (vd: xin thêm ống hút, ít ngọt hơn...)"
                              value={itemState.note || ''}
                              onChange={(e) => handleOptionChange(drink.id, 'note', e.target.value)}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. TỔNG KẾT & XÁC NHẬN ĐẶT NƯỚC (KHÔNG CHIA BÀN) */}
            <div className="drink-card-panel">
              {submitError && (
                <div className="drink-submit-error-banner">
                  <AlertCircle size={16} />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="drink-summary-checkout">
                <div className="drink-summary-row">
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Tổng số ly chọn:</span>
                  <strong style={{ fontSize: '1.05rem', color: 'var(--primary)' }}>
                    {selectedTotalCount} ly
                  </strong>
                </div>
              </div>

              <button
                type="button"
                className="drink-btn-primary drink-btn-large-submit"
                onClick={handleOpenConfirmModal}
                disabled={submitLoading || selectedTotalCount === 0 || remainingQuota === 0}
              >
                {remainingQuota === 0 ? (
                  <span>Vé đã hết hạn mức gọi nước ({orderedCount}/{totalQuota} ly)</span>
                ) : (
                  <>
                    <span>Kiểm tra & Gửi đơn ({selectedTotalCount} ly nước)</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>

              <p style={{ textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0.45rem 0 0' }}>
                Sau khi gửi, đơn của bạn sẽ được quầy gom thành cụm 5-10 khách để báo quán pha chế và mang tới tận bàn cho bạn.
              </p>
            </div>
          </>
        )}

        {/* MODAL XÁC NHẬN ĐƠN NƯỚC (TIMEOUT ĐẾM NGƯỢC 3S) */}
        {showConfirmModal && (
          <div className="drink-confirm-modal-backdrop" onClick={() => !submitLoading && setShowConfirmModal(false)}>
            <div className="drink-confirm-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="drink-confirm-modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Coffee size={20} style={{ color: 'var(--primary)' }} />
                  <h3 className="drink-confirm-modal-title">Xác Nhận Đơn Gọi Nước</h3>
                </div>
                <button
                  type="button"
                  className="drink-confirm-modal-close"
                  onClick={() => !submitLoading && setShowConfirmModal(false)}
                  aria-label="Đóng"
                  disabled={submitLoading}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="drink-confirm-warning-banner">
                <AlertCircle size={18} style={{ color: '#d97706', flexShrink: 0 }} />
                <div>
                  <strong style={{ color: '#b45309' }}>Lưu ý: Không thể hủy đơn sau khi gửi</strong>
                  <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', lineHeight: 1.45, color: 'var(--text-main)' }}>
                    Đơn nước sẽ được chuyển ngay tới quầy Bar để tiến hành pha chế. Quý khách vui lòng kiểm tra kỹ danh sách món.
                  </p>
                </div>
              </div>

              {/* Thông tin xác nhận */}
              <div className="drink-confirm-customer-box">
                <div className="drink-confirm-info-row">
                  <span className="info-label">Tổng số ly:</span>
                  <strong className="info-val" style={{ color: 'var(--primary)', fontSize: '1rem' }}>
                    {selectedTotalCount} ly nước
                  </strong>
                </div>
              </div>

              {/* Chi tiết từng món */}
              <div className="drink-confirm-items-wrap">
                <div className="drink-confirm-items-title">Chi tiết món đã chọn:</div>
                <div className="drink-confirm-items-list">
                  {Object.values(orderItems).map((item) => {
                    const meta = getDrinkVisualMeta(item.drink_name);
                    return (
                      <div key={item.drink_id} className="drink-confirm-item-row">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span className={`drink-item-badge ${meta.className}`} style={{ padding: '0.15rem 0.45rem', fontSize: '0.8rem' }}>
                            {meta.icon}
                          </span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-main)' }}>
                              {item.quantity}x {item.drink_name}
                            </div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              {item.sugar || '100%'} đường • {item.ice || 'Bình thường'}
                              {item.note && ` • [${item.note}]`}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {submitError && (
                <div className="drink-submit-error-banner" style={{ marginTop: '0.5rem' }}>
                  <AlertCircle size={15} />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Thao tác: Hủy xem lại & Xác nhận (countdown 3s) */}
              <div className="drink-confirm-modal-actions">
                <button
                  type="button"
                  className="drink-btn-secondary"
                  style={{ flex: 1, minWidth: '100px' }}
                  onClick={() => setShowConfirmModal(false)}
                  disabled={submitLoading}
                >
                  ← Xem lại
                </button>

                <button
                  type="button"
                  className={`drink-btn-primary ${confirmCountdown > 0 ? 'drink-btn-locked' : ''}`}
                  style={{ flex: 2, minWidth: '180px' }}
                  onClick={handleSubmitOrder}
                  disabled={submitLoading || confirmCountdown > 0}
                >
                  {submitLoading ? (
                    <>
                      <Loader2 size={16} className="lookup-spin" />
                      <span>Đang gửi đơn...</span>
                    </>
                  ) : confirmCountdown > 0 ? (
                    <>
                      <Clock size={16} />
                      <span>Xác nhận gửi ({confirmCountdown}s)...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} />
                      <span>Xác nhận gửi {selectedTotalCount} ly ngay</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
