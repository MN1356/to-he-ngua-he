import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Coffee,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  QrCode,
  ArrowRight,
  Sparkles,
  ChevronRight,
  Check,
  RotateCcw,
  Plus,
  Minus,
  MapPin,
  Loader2,
  X,
  Users,
  Ticket,
  User,
  Phone
} from 'lucide-react';
import { supabase } from './supabaseClient';
import {
  lookupPayment,
  restoreFromLocalStorage,
  isValidPhone,
  isValidOrderCode,
  formatOrderCodeInput
} from './utils/lookupService';
import {
  fetchAvailableDrinks,
  verifyAndGetTable,
  placeDrinkOrder,
  requestPremiumService,
  getOrderStatus,
  getActiveOrderByGroup,
  cancelDrinkOrderByGuest,
  getDrinkVisualMeta,
  checkGroupDrinkStatus,
  normalizeTableCode,
  findPaymentByPhone,
  getClientTableSignature
} from './utils/drinkOrderService';
import './drinkOrder.css';

// Tùy chọn đường & đá mặc định
const SUGAR_OPTIONS = ['100%', '50%', '0%'];
const ICE_OPTIONS = ['Bình thường', 'Ít đá', 'Không đá'];
const QUICK_TABLE_NUMBERS = [
  '01', '02', '03', '04', '05', '06', '07', '08', '09', '10',
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '20'
];

export default function DrinkOrderPage({ onGoHome }) {
  // 1. Quản lý Thẻ bàn vật lý
  const [tableCode, setTableCode] = useState('');
  const [tableSig, setTableSig] = useState('');
  const [tableInfo, setTableInfo] = useState(null);
  const [tableLoading, setTableLoading] = useState(false);

  // 2. Thông tin cá nhân khách hàng
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [groupId, setGroupId] = useState('');
  const [hasWorkshopTicket, setHasWorkshopTicket] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [ticketData, setTicketData] = useState(null);
  const [isCachedSession, setIsCachedSession] = useState(false);

  // 3. Thực đơn & Chọn món
  const [drinks, setDrinks] = useState([]);
  const [drinksLoading, setDrinksLoading] = useState(true);
  const [orderItems, setOrderItems] = useState({}); // { [drinkId]: { quantity, sugar, ice, note } }
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // 4. Theo dõi đơn Live
  const [activeOrder, setActiveOrder] = useState(null);
  const [groupDrinkStatus, setGroupDrinkStatus] = useState(null);
  const [isOrderingMore, setIsOrderingMore] = useState(false);

  // Khởi tạo số bàn khi mount (từ URL nếu có quét QR trước đó)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tbl = (params.get('table') || params.get('ban') || '').trim();
    const sig = (params.get('sig') || params.get('s') || '').trim();

    if (tbl) {
      const norm = normalizeTableCode(tbl);
      setTableCode(norm);
      setTableSig(sig);
      verifyAndGetTable(norm, sig).then((info) => {
        setTableInfo(info || { code: norm, name: `Thẻ bàn #${norm}` });
      });
    }
  }, []);

  // Thay đổi số thẻ bàn vật lý
  const handleTableCodeChange = async (val) => {
    const raw = String(val).trim();
    setTableCode(raw);
    if (!raw) {
      setTableInfo(null);
      setTableSig('');
      return;
    }
    const norm = normalizeTableCode(raw);
    const sig = await getClientTableSignature(norm);
    setTableSig(sig);
    const info = await verifyAndGetTable(norm, sig);
    setTableInfo(info || { code: norm, name: `Thẻ bàn #${norm}` });
  };

  // Tải danh mục đồ uống
  useEffect(() => {
    fetchAvailableDrinks().then((list) => {
      setDrinks(list);
      setDrinksLoading(false);
    });
  }, []);

  // Cập nhật tình trạng kiểm tra chéo các vé con trong nhóm
  const refreshGroupStatus = useCallback(async (grpId, ph) => {
    const targetGrp = grpId || groupId;
    const targetPhone = ph || phone;
    if (!targetGrp || !targetPhone) return null;
    const res = await checkGroupDrinkStatus(targetGrp, targetPhone);
    if (res?.success) {
      setGroupDrinkStatus(res);
      return res;
    }
    return null;
  }, [groupId, phone]);

  // Khôi phục session từ localStorage
  useEffect(() => {
    try {
      const rawStored = localStorage.getItem('cached_payment_lookup');
      if (rawStored) {
        const parsed = JSON.parse(rawStored);
        if (parsed?.phone && parsed?.group_id && parsed?.data) {
          setPhone(parsed.phone);
          setGroupId(parsed.group_id);
          setCustomerName(parsed.data?.buyer_name || '');
          setTicketData(parsed.data);
          setHasWorkshopTicket(true);
          setIsCachedSession(true);

          refreshGroupStatus(parsed.group_id, parsed.phone);

          getActiveOrderByGroup(parsed.group_id, parsed.phone).then((activeRes) => {
            if (activeRes?.has_order && activeRes.order) {
              setActiveOrder(activeRes.order);
              localStorage.setItem('tohe_active_order_id', activeRes.order.id);
            }
          });
        }
      }
    } catch (e) {
      console.warn('Không thể đọc cached lookup:', e);
    }
  }, [refreshGroupStatus]);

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
              ...payload.new,
              table_name: prev?.table_name || `Thẻ bàn #${normalizeTableCode(tableCode)}`
            }));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeOrder?.id, tableCode]);

  // Kiểm tra vé Workshop (khi khách nhập mã hoặc tự động tìm qua SĐT)
  const handleVerifyTicket = async (e) => {
    if (e) e.preventDefault();
    setLookupError('');

    if (!phone) {
      setLookupError('Vui lòng nhập Số điện thoại.');
      return;
    }

    setLookupLoading(true);

    let effectiveGroup = groupId;
    if (!effectiveGroup) {
      const foundPay = await findPaymentByPhone(phone);
      if (foundPay?.group_id) {
        effectiveGroup = foundPay.group_id;
        setGroupId(effectiveGroup);
      }
    }

    if (!effectiveGroup) {
      setLookupLoading(false);
      setLookupError('Chưa tìm thấy mã vé theo số điện thoại này. Bạn có thể tự gõ Mã vé hoặc tiếp tục đặt nước.');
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
    }
  };

  // Tính toán số ly được phép đặt
  const totalQuota = groupDrinkStatus?.total_quota || ticketData?.plan?.drink || ticketData?.registrations?.length || 99;
  const orderedCount = groupDrinkStatus?.ordered_count || 0;
  const remainingQuota = groupDrinkStatus?.remaining_quota !== undefined
    ? groupDrinkStatus.remaining_quota
    : Math.max(0, totalQuota - orderedCount);
  const allowedDrinks = ticketData ? (isOrderingMore ? remainingQuota : (remainingQuota || 1)) : 99;

  // Tính tổng số ly khách đang chọn trong giỏ
  const selectedTotalCount = Object.values(orderItems).reduce((sum, item) => sum + (item.quantity || 0), 0);

  // Tăng giảm số lượng
  const handleQuantityChange = (drink, delta) => {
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
      if (delta > 0 && ticketData && selectedTotalCount >= allowedDrinks) {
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
    if (selectedTotalCount === 0) {
      setSubmitError('Vui lòng chọn ít nhất 1 món nước.');
      return;
    }
    const normTable = normalizeTableCode(tableCode);
    if (!normTable) {
      setSubmitError('Vui lòng nhận thẻ bàn vật lý từ quầy và nhập số thẻ vào ô bên dưới.');
      return;
    }
    if (!phone && !customerName) {
      setSubmitError('Vui lòng điền Họ tên hoặc Số điện thoại để nhân viên quầy tiện nhận diện.');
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
      tableCode: normTable,
      sig: tableSig,
      items: itemsPayload,
      customerName: customerName || 'Khách tại quầy'
    });

    setSubmitLoading(false);

    if (res?.success) {
      const newOrder = {
        id: res.order_id,
        status: 'pending',
        table_name: res.table_name || `Thẻ bàn #${normTable}`,
        table_code: normTable,
        items: itemsPayload,
        total_quantity: itemsPayload.length,
        customer_name: customerName,
        phone: phone,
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
      phone: phone || activeOrder.phone || '0900000000'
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
    const displayTable = activeOrder.table_name || `Thẻ bàn #${normalizeTableCode(tableCode || activeOrder.table_code)}`;

    return (
      <div className="drink-order-page">
        <div className="drink-order-container">
          <header className="drink-order-header">
            <img src="/to-he-mascot-run.webp" alt="Tò He" className="drink-order-brand-logo" />
            <h1 className="drink-order-title">Workshop Tò He Ngựa Hé</h1>
            <div className="drink-table-badge live-active-badge">
              <MapPin size={15} />
              <span>{displayTable}</span>
            </div>
          </header>

          <div className="drink-tracker-card">
            {/* Huy hiệu Thẻ bàn vật lý cực lớn */}
            <div className="drink-physical-card-hero">
              <span className="hero-tag-label">SỐ THẺ BÀN VẬT LÝ</span>
              <span className="hero-tag-number">
                #{normalizeTableCode(tableCode || activeOrder.table_code || '01')}
              </span>
              <span className="hero-tag-sub">
                {isCompleted ? '✓ Đã giao nước & Quầy đã thu thẻ' : '📌 Giữ thẻ này tại bàn - Quán mang nước tới sẽ thu lại'}
              </span>
            </div>

            <div className="drink-tracker-header" style={{ marginTop: '1rem' }}>
              <div>
                <h2 className="drink-tracker-title">Tình Trạng Đơn Nước</h2>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Người nhận: <strong>{customerName || activeOrder.customer_name || 'Khách tham gia'}</strong> {phone && `• ${phone}`}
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

            {/* Stepper trạng thái đơn */}
            <div className="drink-status-stepper">
              <div className={`drink-step-item ${currentStatus !== 'cancelled' ? 'active' : ''} ${['preparing', 'delivered'].includes(currentStatus) ? 'completed' : ''}`}>
                <div className="drink-step-circle">
                  {['preparing', 'delivered'].includes(currentStatus) ? <Check size={16} /> : 1}
                </div>
                <span className="drink-step-label">Tiếp nhận</span>
              </div>

              <div className={`drink-step-item ${isPreparing ? 'active' : ''} ${isCompleted ? 'completed' : ''}`}>
                <div className="drink-step-circle">
                  {isCompleted ? <Check size={16} /> : 2}
                </div>
                <span className="drink-step-label">Đang pha chế</span>
              </div>

              <div className={`drink-step-item ${isCompleted ? 'active completed' : ''}`}>
                <div className="drink-step-circle">
                  {isCompleted ? <Check size={16} /> : 3}
                </div>
                <span className="drink-step-label">Đã giao & Thu thẻ</span>
              </div>
            </div>

            {/* Banner trạng thái chi tiết */}
            {isCompleted ? (
              <div className="drink-tracker-alert success">
                <CheckCircle2 size={22} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Đã hoàn thành & Thu lại thẻ bàn!</strong>
                  <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                    Nhân viên đã giao đủ nước tới bàn và thu lại thẻ vật lý. Chúc bạn có trải nghiệm tuyệt vời tại workshop Tò He!
                  </div>
                </div>
              </div>
            ) : isPreparing ? (
              <div className="drink-tracker-alert preparing">
                <Coffee size={22} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Quầy đang pha chế món cho bạn...</strong>
                  <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                    Đồ uống đang được chuẩn bị. Bạn chỉ cần ngồi tại bàn và giữ thẻ số, nước sẽ được mang tới tận nơi!
                  </div>
                </div>
              </div>
            ) : (
              <div className="drink-tracker-alert pending">
                <Clock size={22} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Đã nhận đơn đặt nước!</strong>
                  <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                    Đơn hàng đã được gửi tới quầy Bar. Vui lòng giữ thẻ số <strong>#{normalizeTableCode(tableCode || activeOrder.table_code)}</strong> tại bàn của bạn nhé.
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
  // GIAO DIỆN CHÍNH: FORM ĐẶT NƯỚC (THEO FLOW THẺ BÀN VẬT LÝ)
  // =============================================================================
  return (
    <div className="drink-order-page">
      <div className="drink-order-container">
        {/* Header */}
        <header className="drink-order-header">
          <img src="/to-he-mascot-run.webp" alt="Tò He" className="drink-order-brand-logo" />
          <h1 className="drink-order-title">Workshop Tò He Ngựa Hé</h1>
          <p className="drink-order-subtitle">Đặt đồ uống tại quầy & Nhận thẻ bàn phục vụ</p>
        </header>

        {/* 1. THÔNG TIN CÁ NHÂN NGƯỜI NHẬN */}
        <div className="drink-card-panel">
          <div className="drink-section-title-wrap">
            <User size={18} className="drink-section-icon" />
            <div>
              <h2 className="drink-section-title">1. Thông tin cá nhân</h2>
              <p className="drink-section-sub">Điền tên & số điện thoại để nhân viên quầy phục vụ đúng người</p>
            </div>
          </div>

          <div className="drink-form-grid">
            <div className="drink-form-group">
              <label className="drink-form-label">Họ và tên của bạn</label>
              <input
                type="text"
                className="drink-input"
                placeholder="Ví dụ: Nguyễn Văn A"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>

            <div className="drink-form-group">
              <label className="drink-form-label">Số điện thoại *</label>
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
          </div>

          {/* Toggle kiểm tra vé Workshop */}
          <div className="drink-ticket-toggle-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Ticket size={16} style={{ color: 'var(--accent-gold)' }} />
                <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-main)' }}>
                  {ticketData ? `Vé Workshop: ${ticketData.plan?.name || ticketData.group_id}` : 'Bạn đã mua vé Workshop trước đó?'}
                </span>
              </div>
              {!ticketData && (
                <button
                  type="button"
                  className="drink-btn-link"
                  onClick={() => setHasWorkshopTicket(!hasWorkshopTicket)}
                >
                  {hasWorkshopTicket ? 'Ẩn mã vé' : 'Nhập mã vé'}
                </button>
              )}
            </div>

            {hasWorkshopTicket && !ticketData && (
              <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="drink-input"
                  style={{ flex: 1, minWidth: '180px' }}
                  placeholder="Mã đơn THNH-XXXX-XXXX (nếu có)"
                  value={groupId}
                  onChange={(e) => setGroupId(formatOrderCodeInput(e.target.value))}
                />
                <button
                  type="button"
                  className="drink-btn-secondary"
                  style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}
                  onClick={handleVerifyTicket}
                  disabled={lookupLoading || !phone}
                >
                  {lookupLoading ? <Loader2 size={14} className="lookup-spin" /> : <Check size={14} />}
                  <span>Kiểm tra vé</span>
                </button>
              </div>
            )}

            {lookupError && (
              <div style={{ color: 'var(--error)', fontSize: '0.8rem', marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <AlertCircle size={13} />
                <span>{lookupError}</span>
              </div>
            )}
          </div>
        </div>

        {/* 2. CHỌN MÓN VÀ SỐ LƯỢNG */}
        <div className="drink-card-panel">
          <div className="drink-section-title-wrap">
            <Coffee size={18} className="drink-section-icon" />
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
              <div>
                <h2 className="drink-section-title">2. Chọn món & Số lượng</h2>
                <p className="drink-section-sub">Chọn đồ uống và tùy chỉnh đường, đá theo sở thích</p>
              </div>
              <span className="drink-selected-count-badge">
                Đã chọn: <strong>{selectedTotalCount}</strong> ly
              </span>
            </div>
          </div>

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

                      {/* Stepper chọn số lượng */}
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
                          className="drink-stepper-btn"
                          onClick={() => handleQuantityChange(drink, 1)}
                          aria-label="Tăng"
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

        {/* 3. NHẬP SỐ THẺ BÀN VẬT LÝ */}
        <div className="drink-card-panel drink-table-picker-highlight">
          <div className="drink-section-title-wrap">
            <MapPin size={20} style={{ color: 'var(--accent-gold)' }} />
            <div>
              <h2 className="drink-section-title">3. Nhập số thẻ bàn vật lý bạn nhận tại quầy</h2>
              <p className="drink-section-sub">
                Sau khi chọn món, nhận 1 thẻ số mica/gỗ từ nhân viên quầy và nhập số thẻ vào đây
              </p>
            </div>
          </div>

          <div className="drink-table-input-container">
            <div className="drink-table-input-big-wrap">
              <span className="drink-table-tag-prefix">THẺ SỐ:</span>
              <input
                type="text"
                inputMode="numeric"
                className="drink-table-input-large"
                placeholder="VD: 05"
                value={tableCode}
                onChange={(e) => handleTableCodeChange(e.target.value)}
                maxLength={4}
              />
            </div>

            {tableCode && (
              <div className="drink-table-badge-confirmed">
                <Check size={16} />
                <span>Thẻ bàn #{normalizeTableCode(tableCode)} đã sẵn sàng</span>
              </div>
            )}
          </div>

          {/* Dải số chọn nhanh 01 đến 20 */}
          <div className="drink-quick-select-wrap">
            <span className="drink-quick-select-title">Hoặc chạm để chọn nhanh thẻ số:</span>
            <div className="drink-quick-chips-grid">
              {QUICK_TABLE_NUMBERS.map((num) => (
                <button
                  key={num}
                  type="button"
                  className={`drink-quick-table-btn ${normalizeTableCode(tableCode) === num ? 'active' : ''}`}
                  onClick={() => handleTableCodeChange(num)}
                >
                  {num}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4. TỔNG KẾT & GỬI ĐƠN */}
        <div className="drink-card-panel">
          {submitError && (
            <div className="drink-submit-error-banner">
              <AlertCircle size={16} />
              <span>{submitError}</span>
            </div>
          )}

          <div className="drink-summary-checkout">
            <div className="drink-summary-row">
              <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Khách nhận:</span>
              <strong style={{ color: 'var(--text-main)' }}>{customerName || 'Khách tại quầy'} ({phone || 'Chưa nhập SĐT'})</strong>
            </div>
            <div className="drink-summary-row">
              <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Thẻ bàn phục vụ:</span>
              <span className="drink-summary-table-badge">
                #{normalizeTableCode(tableCode) || 'Chưa nhập số thẻ'}
              </span>
            </div>
            <div className="drink-summary-row">
              <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Tổng số ly nước:</span>
              <strong style={{ fontSize: '1.05rem', color: 'var(--primary)' }}>{selectedTotalCount} ly</strong>
            </div>
          </div>

          <button
            type="button"
            className="drink-btn-primary drink-btn-large-submit"
            onClick={handleSubmitOrder}
            disabled={submitLoading || selectedTotalCount === 0 || !normalizeTableCode(tableCode)}
          >
            {submitLoading ? (
              <>
                <Loader2 size={18} className="lookup-spin" />
                <span>Đang gửi đơn tới quầy...</span>
              </>
            ) : (
              <>
                <span>Xác nhận đặt {selectedTotalCount} ly • Thẻ bàn #{normalizeTableCode(tableCode) || '...'}</span>
                <ArrowRight size={18} />
              </>
            )}
          </button>

          <p style={{ textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0.35rem 0 0' }}>
            Sau khi bấm gửi, hãy giữ thẻ bàn tại chỗ ngồi. Quán sẽ mang nước tới và thu lại thẻ!
          </p>
        </div>
      </div>
    </div>
  );
}
