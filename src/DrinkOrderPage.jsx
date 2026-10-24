import React, { useState, useEffect, useCallback } from 'react';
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
  cancelDrinkOrderByGuest,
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

  // 2. Thực đơn & Chọn món
  const [drinks, setDrinks] = useState([]);
  const [drinksLoading, setDrinksLoading] = useState(true);
  const [orderItems, setOrderItems] = useState({}); // { [drinkId]: { quantity, sugar, ice, note } }
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // 3. Theo dõi đơn Live
  const [activeOrder, setActiveOrder] = useState(null);
  const [groupDrinkStatus, setGroupDrinkStatus] = useState(null);
  const [isOrderingMore, setIsOrderingMore] = useState(false);

  // Tải danh mục đồ uống
  useEffect(() => {
    fetchAvailableDrinks().then((list) => {
      setDrinks(list);
      setDrinksLoading(false);
    });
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
          getActiveOrderByGroup(effectiveGrp, targetPhone).then((activeRes) => {
            if (activeRes?.has_order && activeRes.order) {
              setActiveOrder(activeRes.order);
              localStorage.setItem('tohe_active_order_id', activeRes.order.id);
            }
          });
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
            getActiveOrderByGroup(effectiveGrp, targetPhone).then((activeRes) => {
              if (activeRes?.has_order && activeRes.order) {
                setActiveOrder(activeRes.order);
                localStorage.setItem('tohe_active_order_id', activeRes.order.id);
              }
            });
          }
        } else {
          setLookupLoading(false);
        }
      }
    },
    [refreshGroupStatus]
  );

  // Tự động tìm và nạp từ localStorage khi mount
  useEffect(() => {
    const saved = getTicketFromLocalStorage();
    if (saved) {
      setCachedInfo(saved);
      applyLoadedTicket(saved);
    }
  }, [getTicketFromLocalStorage, applyLoadedTicket]);

  // Khôi phục đơn hàng đang theo dõi nếu khách F5 trang
  useEffect(() => {
    try {
      const savedOrderId = localStorage.getItem('tohe_active_order_id');
      if (savedOrderId) {
        getOrderStatus(savedOrderId).then((res) => {
          if (res?.success) {
            setActiveOrder(res);
          }
        });
      }
    } catch (e) {}
  }, []);

  // Lắng nghe Realtime WebSocket đơn hàng của khách
  useEffect(() => {
    if (!activeOrder?.id) return;

    const channel = supabase
      .channel(`live-guest-order-${activeOrder.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'drink_orders',
          filter: `id=eq.${activeOrder.id}`
        },
        (payload) => {
          if (payload.new) {
            setActiveOrder((prev) => ({
              ...prev,
              ...payload.new
            }));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeOrder?.id]);

  // Đăng nhập / Kiểm tra vé theo hàm order_lookup (lookupPayment)
  const handleVerifyTicket = async (e) => {
    if (e) e.preventDefault();
    setLookupError('');

    if (!phone) {
      setLookupError('Vui lòng nhập Số điện thoại đã đăng ký vé.');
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
      setTicketData(data);
      if (data.buyer_name && !customerName) {
        setCustomerName(data.buyer_name);
      }
      setHasWorkshopTicket(true);
      await refreshGroupStatus(effectiveGroup, phone);

      // Kiểm tra xem mã vé này có đơn nước nào đang mở không
      getActiveOrderByGroup(effectiveGroup, phone).then((activeRes) => {
        if (activeRes?.has_order && activeRes.order) {
          setActiveOrder(activeRes.order);
          localStorage.setItem('tohe_active_order_id', activeRes.order.id);
        }
      });
    }
  };

  // Đăng xuất vé hiện tại để đổi sang vé khác
  const handleLogoutTicket = () => {
    setTicketData(null);
    setHasWorkshopTicket(false);
    setIsCachedSession(false);
    setCustomerName('');
    setPhone('');
    setGroupId('');
    setActiveOrder(null);
    setGroupDrinkStatus(null);
    setOrderItems({});
    try {
      localStorage.removeItem('cached_payment_lookup');
      localStorage.removeItem('tohe_active_order_id');
    } catch (e) {}
  };

  // Tính toán số ly được phép đặt
  const totalQuota =
    groupDrinkStatus?.total_quota ||
    ticketData?.plan?.drink ||
    ticketData?.registrations?.length ||
    99;
  const orderedCount = groupDrinkStatus?.ordered_count || 0;
  const remainingQuota =
    groupDrinkStatus?.remaining_quota !== undefined
      ? groupDrinkStatus.remaining_quota
      : Math.max(0, totalQuota - orderedCount);
  const allowedDrinks = ticketData ? (isOrderingMore ? remainingQuota : remainingQuota || 1) : 99;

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
    if (!phone && !customerName) {
      setSubmitError('Vui lòng nhập Họ tên hoặc Số điện thoại để nhận nước tại bàn.');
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
      phone: phone || '0900000000',
      groupId: groupId || null,
      code: getStoredOrderKey(),
      items: itemsPayload,
      customerName: customerName || 'Khách tham gia'
    });

    setSubmitLoading(false);

    if (res?.success) {
      const newOrder = {
        id: res.order_id,
        status: 'pending',
        group_id: res.group_id || groupId,
        items: itemsPayload,
        total_quantity: itemsPayload.length,
        customer_name: customerName,
        customer_phone: phone,
        created_at: new Date().toISOString()
      };
      setActiveOrder(newOrder);
      localStorage.setItem('tohe_active_order_id', res.order_id);
      setIsOrderingMore(false);
      setOrderItems({});
      if (groupId) {
        await refreshGroupStatus(groupId, phone);
      }
    } else {
      setSubmitError(res?.message || 'Đã có lỗi xảy ra khi gửi đơn.');
    }
  };

  // Khách bấm hủy đơn khi còn chờ
  const handleCancelOrder = async () => {
    if (!activeOrder?.id) return;
    if (!window.confirm('Bạn có chắc chắn muốn hủy đơn nước này không?')) return;
    const res = await cancelDrinkOrderByGuest({
      orderId: activeOrder.id,
      groupId: groupId || activeOrder.group_id || 'DEFAULT',
      phone: phone || activeOrder.customer_phone || activeOrder.phone || '0900000000'
    });
    if (res?.success) {
      setActiveOrder(null);
      localStorage.removeItem('tohe_active_order_id');
      alert('Đã hủy đơn thành công. Bạn có thể chọn lại món.');
    } else {
      alert(res?.message || 'Không thể hủy đơn.');
    }
  };

  // =============================================================================
  // GIAO DIỆN THEO DÕI ĐƠN LIVE (KHI ĐÃ GỬI ĐƠN)
  // =============================================================================
  if (activeOrder && !isOrderingMore) {
    const currentStatus = activeOrder.status;
    const isCompleted = currentStatus === 'delivered';
    const isPreparing = currentStatus === 'preparing';

    return (
      <div className="drink-order-page">
        <div className="drink-order-container">
          <header className="drink-order-header">
            <img src="/to-he-mascot-run.webp" alt="Tò He" className="drink-order-brand-logo" />
            <h1 className="drink-order-title">Workshop Tò He Ngựa Hé</h1>
            <p className="drink-order-subtitle">Tiến độ pha chế & Nhận nước tại bàn</p>
          </header>

          <div className="drink-tracker-card">
            {/* Hero nhận diện theo Mã vé group_id */}
            <div className="drink-physical-card-hero" style={{ background: 'linear-gradient(135deg, rgba(184, 130, 25, 0.15) 0%, rgba(199, 81, 41, 0.15) 100%)' }}>
              <span className="hero-tag-label">MÃ VÉ ĐẶT NƯỚC</span>
              <span className="hero-tag-number" style={{ fontSize: '1.75rem', fontFamily: 'monospace', letterSpacing: '0.04em' }}>
                {activeOrder.group_id || groupId || 'THNH-GUEST'}
              </span>
              <span className="hero-tag-sub">
                Người nhận: <strong>{customerName || activeOrder.customer_name || 'Khách tham gia'}</strong> {phone && `• ${phone}`}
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
                onClick={() => {
                  if (activeOrder?.id) {
                    getOrderStatus(activeOrder.id).then((res) => {
                      if (res?.success) setActiveOrder((prev) => ({ ...prev, ...res }));
                    });
                  }
                }}
              >
                <RefreshCw size={13} />
                <span>Cập nhật</span>
              </button>
            </div>

            {/* Stepper trạng thái đơn: Tiếp nhận -> Đang pha chế (Đã báo quán) -> Đã giao nước */}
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

            {/* Banner trạng thái chi tiết */}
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

            {/* Chi tiết danh sách món trong đơn */}
            <div className="drink-tracker-items-section">
              <span className="drink-tracker-section-title">Chi tiết món đã đặt</span>
              <div className="drink-tracker-items-list">
                {activeOrder.items?.map((it, idx) => {
                  const meta = getDrinkVisualMeta(it.drink_name);
                  return (
                    <div key={idx} className="drink-tracker-item-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span className={`drink-item-badge ${meta.className}`}>
                          {meta.icon}
                        </span>
                        <div>
                          <span style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '0.9rem' }}>
                            {it.drink_name}
                          </span>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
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

            {/* Thao tác */}
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem', flexWrap: 'wrap' }}>
              {currentStatus === 'pending' && (
                <button
                  type="button"
                  className="drink-btn-secondary"
                  style={{ color: 'var(--error)', borderColor: 'rgba(239, 68, 68, 0.3)', flex: 1 }}
                  onClick={handleCancelOrder}
                >
                  <X size={15} />
                  <span>Hủy đơn</span>
                </button>
              )}
              {isCompleted && (
                <button
                  type="button"
                  className="drink-btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setActiveOrder(null);
                    localStorage.removeItem('tohe_active_order_id');
                  }}
                >
                  <Plus size={16} />
                  <span>Đặt đơn nước mới</span>
                </button>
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
          <p className="drink-order-subtitle">Cổng gọi nước sự kiện • Quản lý theo mã vé</p>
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
                    <span className="admin-status-delivered-badge" style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem' }}>
                      <Check size={12} />
                      Đã xác thực vé
                    </span>
                    <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>
                      {customerName || ticketData.buyer_name}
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

                {/* Badge Hạn mức ly */}
                <div style={{ background: 'rgba(184, 130, 25, 0.12)', border: '1px solid var(--accent-gold)', borderRadius: 'var(--radius-sm)', padding: '0.35rem 0.75rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--accent-gold)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Hạn mức vé
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--primary)' }}>
                    {orderedCount} / {totalQuota} ly
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Còn lại: <strong>{remainingQuota}</strong> ly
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
                    Mã tra cứu vé (Nếu có)
                  </label>
                  <input
                    type="text"
                    className="drink-input"
                    placeholder="THNH-XXXX-XXXX"
                    value={groupId}
                    onChange={(e) => setGroupId(formatOrderCodeInput(e.target.value))}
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
                  disabled={lookupLoading || !phone}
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
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Người nhận nước:</span>
                  <strong style={{ color: 'var(--text-main)' }}>
                    {customerName || ticketData.buyer_name} ({phone || 'Chưa có SĐT'})
                  </strong>
                </div>
                <div className="drink-summary-row">
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Mã nhận diện đơn:</span>
                  <span className="admin-order-group-code" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                    {groupId || ticketData.group_id}
                  </span>
                </div>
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
                onClick={handleSubmitOrder}
                disabled={submitLoading || selectedTotalCount === 0 || remainingQuota === 0}
              >
                {remainingQuota === 0 ? (
                  <span>Vé đã hết hạn mức gọi nước ({orderedCount}/{totalQuota} ly)</span>
                ) : submitLoading ? (
                  <>
                    <Loader2 size={18} className="lookup-spin" />
                    <span>Đang gửi đơn tới quầy...</span>
                  </>
                ) : (
                  <>
                    <span>Xác nhận gửi đơn ({selectedTotalCount} ly nước)</span>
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
      </div>
    </div>
  );
}
