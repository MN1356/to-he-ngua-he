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
  Users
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
  checkGroupDrinkStatus
} from './utils/drinkOrderService';
import './drinkOrder.css';

// Tùy chọn đường & đá mặc định
const SUGAR_OPTIONS = ['100%', '50%', '0%'];
const ICE_OPTIONS = ['Bình thường', 'Ít đá', 'Không đá'];

export default function DrinkOrderPage({ onGoHome }) {
  // 1. Phân tích tham số trên URL (?table=01&sig=a8f3b2c1)
  const [tableCode, setTableCode] = useState('');
  const [tableSig, setTableSig] = useState('');
  const [tableInfo, setTableInfo] = useState(null);
  const [tableLoading, setTableLoading] = useState(true);

  // 2. Trạng thái xác thực vé
  const [phone, setPhone] = useState('');
  const [groupId, setGroupId] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [ticketData, setTicketData] = useState(null);
  const [isCachedSession, setIsCachedSession] = useState(false);

  // 3. Trạng thái thực đơn & chọn món
  const [drinks, setDrinks] = useState([]);
  const [drinksLoading, setDrinksLoading] = useState(true);
  const [orderItems, setOrderItems] = useState({}); // { [drinkId]: { quantity, sugar, ice, note } }
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // 4. Trạng thái đơn hiện tại (Live tracking)
  const [activeOrder, setActiveOrder] = useState(null);
  const [premiumRequested, setPremiumRequested] = useState(false);
  const [premiumLoading, setPremiumLoading] = useState(false);

  // 5. Trạng thái kiểm tra chéo vé nhiều người & đặt thêm
  const [groupDrinkStatus, setGroupDrinkStatus] = useState(null);
  const [isOrderingMore, setIsOrderingMore] = useState(false);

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

  // Lấy params từ URL khi mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tbl = (params.get('table') || params.get('ban') || '').trim();
    const sig = (params.get('sig') || params.get('s') || '').trim();

    setTableCode(tbl);
    setTableSig(sig);

    // BẢO MẬT: Bắt buộc phải có cả mã bàn VÀ chữ ký số hợp lệ mới lấy được thông tin bàn
    if (tbl && sig) {
      verifyAndGetTable(tbl, sig).then((info) => {
        setTableInfo(info);
        setTableLoading(false);
      });
    } else {
      setTableInfo(null);
      setTableLoading(false);
    }
  }, []);

  // Tải danh mục món
  useEffect(() => {
    fetchAvailableDrinks().then((list) => {
      setDrinks(list);
      setDrinksLoading(false);
    });
  }, []);

  // Tự động khôi phục dữ liệu vé từ localStorage nếu khách đã từng tra cứu
  useEffect(() => {
    try {
      const rawStored = localStorage.getItem('cached_payment_lookup');
      if (rawStored) {
        const parsed = JSON.parse(rawStored);
        if (parsed?.phone && parsed?.group_id && parsed?.data) {
          setPhone(parsed.phone);
          setGroupId(parsed.group_id);
          setTicketData(parsed.data);
          setIsCachedSession(true);

          // Kiểm tra chéo vé nhóm và đơn hàng
          refreshGroupStatus(parsed.group_id, parsed.phone);

          // Kiểm tra xem mã đặt hàng này đã có đơn nước nào được ghi nhận chưa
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

  // Lắng nghe Realtime thay đổi trạng thái đơn của khách
  useEffect(() => {
    if (!activeOrder?.id) return;

    const channel = supabase
      .channel(`live-order-${activeOrder.id}`)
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
              status: payload.new.status
            }));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeOrder?.id]);

  // Xử lý gửi tra cứu vé thủ công
  const handleVerifyTicket = async (e) => {
    if (e) e.preventDefault();
    setLookupError('');

    if (!isValidPhone(phone)) {
      setLookupError('Số điện thoại không hợp lệ (gồm 10 chữ số).');
      return;
    }
    if (!isValidOrderCode(groupId)) {
      setLookupError('Mã đặt hàng không đúng định dạng THNH-XXXX-XXXX.');
      return;
    }

    setLookupLoading(true);
    const res = await lookupPayment(phone, groupId, {
      onError: (msg) => setLookupError(msg),
      onSuccess: async (data) => {
        setTicketData(data);
        setIsCachedSession(false);

        // Kiểm tra chéo trạng thái đồ uống của các vé con trong nhóm
        await refreshGroupStatus(groupId, phone);

        // Kiểm tra xem mã vé này đã có đơn nước nào chưa
        const activeRes = await getActiveOrderByGroup(groupId, phone);
        if (activeRes?.has_order && activeRes.order) {
          setActiveOrder(activeRes.order);
          localStorage.setItem('tohe_active_order_id', activeRes.order.id);
        }
      }
    });
    setLookupLoading(false);
  };

  // Người đặt tự hủy đơn khi đơn còn ở pending hoặc premium_call
  const [cancelLoading, setCancelLoading] = useState(false);
  const handleGuestCancelOrder = async () => {
    if (!activeOrder?.id) return;
    if (!window.confirm('Bạn có chắc chắn muốn hủy đơn nước này để đặt lại không?')) {
      return;
    }

    setCancelLoading(true);
    const res = await cancelDrinkOrderByGuest({
      orderId: activeOrder.id,
      groupId: groupId || activeOrder.group_id,
      phone: phone
    });
    setCancelLoading(false);

    if (res?.success) {
      localStorage.removeItem('tohe_active_order_id');
      setActiveOrder(null);
      setOrderItems({});
      setSubmitError('');
      await refreshGroupStatus(groupId, phone);
      alert('Đã hủy đơn thành công. Bạn có thể tiến hành chọn và đặt lại đồ uống.');
    } else {
      alert(res?.message || 'Không thể hủy đơn. Có thể đơn đang được pha chế hoặc đã giao.');
    }
  };

  // Đổi vé khác (xóa phiên hiện tại)
  const handleChangeTicket = () => {
    setTicketData(null);
    setGroupDrinkStatus(null);
    setIsOrderingMore(false);
    setIsCachedSession(false);
    setGroupId('');
    setOrderItems({});
    setSubmitError('');
    localStorage.removeItem('tohe_active_order_id');
    setActiveOrder(null);
  };

  // Kiểm tra gói vé
  const planInfo = ticketData?.plan;
  const isPremium = (planInfo?.name || '').toLowerCase().includes('premium');
  
  // Hạn mức số ly được chọn: Nếu là vé nhóm nhiều người, hạn mức đặt thêm chính là số suất chưa đặt (remaining_quota)
  const allowedDrinks = groupDrinkStatus?.is_multi_ticket
    ? Math.max(0, groupDrinkStatus.remaining_quota ?? 1)
    : Math.max(1, Number(planInfo?.drink) || 1);

  // Tính tổng số ly khách đang chọn trong giỏ
  const selectedTotalCount = Object.values(orderItems).reduce(
    (sum, item) => sum + (item.quantity || 0),
    0
  );

  // Thay đổi số lượng món
  const handleQuantityChange = (drink, delta) => {
    setOrderItems((prev) => {
      const current = prev[drink.id] || {
        quantity: 0,
        sugar: '100%',
        ice: 'Bình thường',
        note: ''
      };
      const newQty = Math.max(0, current.quantity + delta);

      // Kiểm tra không cho chọn vượt quota
      if (delta > 0 && selectedTotalCount + 1 > allowedDrinks) {
        setSubmitError(`Gói vé của bạn chỉ được chọn tối đa ${allowedDrinks} ly nước.`);
        return prev;
      }
      setSubmitError('');

      if (newQty === 0) {
        const next = { ...prev };
        delete next[drink.id];
        return next;
      }

      return {
        ...prev,
        [drink.id]: {
          ...current,
          quantity: newQty,
          drink_id: drink.id,
          drink_name: drink.name
        }
      };
    });
  };

  // Thay đổi đá / đường / note
  const handleOptionChange = (drinkId, key, value) => {
    setOrderItems((prev) => {
      if (!prev[drinkId]) return prev;
      return {
        ...prev,
        [drinkId]: {
          ...prev[drinkId],
          [key]: value
        }
      };
    });
  };

  // Khách Premium bấm xác nhận yêu cầu phục vụ tại bàn
  const handleConfirmPremiumService = async () => {
    if (!tableInfo || !tableCode || !tableSig) {
      setSubmitError('Mã bàn hoặc chữ ký QR không hợp lệ. Vui lòng quét đúng mã QR tại bàn.');
      return;
    }
    setPremiumLoading(true);
    setSubmitError('');

    const res = await requestPremiumService({
      phone,
      groupId,
      tableCode,
      sig: tableSig
    });

    setPremiumLoading(false);
    if (res?.success) {
      setPremiumRequested(true);
      if (res.order_id) {
        localStorage.setItem('tohe_active_order_id', res.order_id);
        setActiveOrder({
          id: res.order_id,
          status: 'premium_call',
          table_name: res.table_name || tableInfo?.name || `Bàn ${tableCode}`,
          is_premium: true
        });
      }
    } else {
      setSubmitError(res?.message || 'Không thể gửi yêu cầu phục vụ.');
    }
  };

  // Khách thường gửi đơn đặt nước
  const handleSubmitOrder = async () => {
    if (selectedTotalCount === 0) {
      setSubmitError('Vui lòng chọn ít nhất 1 món nước.');
      return;
    }
    if (!tableInfo || !tableCode || !tableSig) {
      setSubmitError('Mã bàn hoặc chữ ký QR không hợp lệ. Vui lòng quét lại mã QR tại bàn.');
      return;
    }

    setSubmitLoading(true);
    setSubmitError('');

    // Chuyển orderItems object thành array cho từng ly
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
      phone,
      groupId,
      tableCode,
      sig: tableSig,
      items: itemsPayload
    });

    setSubmitLoading(false);

    if (res?.success) {
      const newOrder = {
        id: res.order_id,
        status: 'pending',
        table_name: res.table_name || tableInfo?.name || `Bàn ${tableCode}`,
        items: itemsPayload,
        total_quantity: itemsPayload.length,
        created_at: new Date().toISOString()
      };
      setActiveOrder(newOrder);
      localStorage.setItem('tohe_active_order_id', res.order_id);
      setIsOrderingMore(false);
      setOrderItems({});
      await refreshGroupStatus(groupId, phone);
    } else {
      setSubmitError(res?.message || 'Đã có lỗi xảy ra khi gửi đơn.');
    }
  };

  // Helper render bảng kiểm tra chéo các vé con trong nhóm nhiều người
  const renderGroupTicketsPanel = () => {
    if (!groupDrinkStatus || !groupDrinkStatus.is_multi_ticket) return null;

    const { total_members, total_people, tickets, remaining_quota, can_order_more } = groupDrinkStatus;
    const memberCount = total_members || total_people || tickets?.length || 0;

    return (
      <div className="drink-group-check-panel">
        <div className="drink-group-check-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Users size={16} style={{ color: 'var(--accent-gold)' }} />
            <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)' }}>
              Kiểm tra chéo thành viên nhóm ({memberCount} người)
            </span>
          </div>
          <span className="drink-group-badge">
            {remaining_quota > 0 ? `Còn ${remaining_quota} suất chưa đặt` : 'Đã nhận đủ nước'}
          </span>
        </div>

        <div className="drink-group-members-list">
          {tickets?.map((t, idx) => {
            const hasOrdered = Boolean(t.has_ordered ?? t.ordered);
            const ticketCode = t.ticket_code || t.code || t.sub_code || '';
            const orderInfo = t.order || (t.items ? t : null);
            return (
              <div
                key={ticketCode || idx}
                className={`drink-group-member-item ${hasOrdered ? 'ordered' : 'pending'}`}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                      {t.name || `Thành viên ${ticketCode || idx + 1}`}
                    </span>
                    {t.is_leader && (
                      <span className="drink-leader-tag">Chủ vé</span>
                    )}
                  </div>
                  {ticketCode && <span className="drink-subcode">{ticketCode}</span>}
                </div>

                <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.2rem' }}>
                  {hasOrdered ? (
                    <>
                      <span className="drink-status-pill success">
                        Đã đặt {orderInfo?.items?.length ? `(${orderInfo.items.map((i) => i.drink_name).join(', ')})` : ''}
                      </span>
                      {orderInfo?.table_name && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {orderInfo.table_name}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="drink-status-pill pending">Chưa đặt nước</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {can_order_more ? (
          <div className="drink-group-alert-box info">
            💡 Có <strong>{remaining_quota}</strong> suất nước chưa đặt. Chủ vé có thể chọn đặt thêm ngay bên dưới!
          </div>
        ) : (
          <div className="drink-group-alert-box success">
            ✅ Tất cả {memberCount} thành viên trong nhóm đều đã nhận/đặt phần nước!
          </div>
        )}
      </div>
    );
  };

  // =============================================================================
  // RENDER: GIAO DIỆN THEO DÕI ĐƠN LIVE
  // =============================================================================
  if (activeOrder && !isOrderingMore) {
    const isVipCall = activeOrder.is_premium;
    const currentStatus = activeOrder.status;

    return (
      <div className="drink-order-page">
        <div className="drink-order-container">
          <header className="drink-order-header">
            <img src="/to-he-mascot-run.webp" alt="Tò He" className="drink-order-brand-logo" />
            <h1 className="drink-order-title">Workshop Tò He Ngựa Hé</h1>
            <div className="drink-table-badge">
              <MapPin size={14} />
              <span>{activeOrder.table_name || `Bàn ${tableCode}`}</span>
            </div>
          </header>

          <div className="drink-tracker-card">
            <div className="drink-tracker-header">
              <h2 className="drink-tracker-title">
                {isVipCall ? 'Yêu cầu phục vụ tại bàn' : 'Đơn nước của bạn'}
              </h2>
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

            {/* Stepper trạng thái */}
            {isVipCall ? (
              <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                {currentStatus === 'delivered' ? (
                  <div style={{ color: 'var(--success)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                    <CheckCircle2 size={42} />
                    <strong>Đã phục vụ hoàn tất</strong>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      Chúc bạn có một buổi trải nghiệm workshop tuyệt vời!
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem' }}>
                    <div className="status-dot" style={{ width: 14, height: 14, background: 'var(--accent-gold)' }} />
                    <strong style={{ fontSize: '1.05rem', color: 'var(--text-main)' }}>
                      Đã báo Hậu cần
                    </strong>
                    <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)', maxWidth: 360 }}>
                      Nhân viên sẽ tới {activeOrder.table_name || `Bàn ${tableCode}`} để lấy order nước cho bạn trong giây lát.
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="drink-status-stepper">
                  <div className={`drink-step-item ${currentStatus !== 'cancelled' ? 'active' : ''} ${['preparing', 'delivered'].includes(currentStatus) ? 'completed' : ''}`}>
                    <div className="drink-step-circle">
                      {['preparing', 'delivered'].includes(currentStatus) ? <Check size={16} /> : 1}
                    </div>
                    <span className="drink-step-label">Tiếp nhận</span>
                  </div>

                  <div className={`drink-step-item ${currentStatus === 'preparing' ? 'active' : ''} ${currentStatus === 'delivered' ? 'completed' : ''}`}>
                    <div className="drink-step-circle">
                      {currentStatus === 'delivered' ? <Check size={16} /> : 2}
                    </div>
                    <span className="drink-step-label">Đang pha chế</span>
                  </div>

                  <div className={`drink-step-item ${currentStatus === 'delivered' ? 'completed' : ''}`}>
                    <div className="drink-step-circle">
                      {currentStatus === 'delivered' ? <Check size={16} /> : 3}
                    </div>
                    <span className="drink-step-label">Đã giao</span>
                  </div>
                </div>

                {/* Danh sách món trong đơn */}
                {Array.isArray(activeOrder.items) && activeOrder.items.length > 0 && (
                  <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                      Các món đã đặt ({activeOrder.items.length} ly):
                    </span>
                    {activeOrder.items.map((it, idx) => {
                      const meta = getDrinkVisualMeta(it.drink_name);
                      return (
                        <div key={idx} style={{ fontSize: '0.88rem', display: 'flex', justifyContent: 'space-between', color: 'var(--text-main)', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <span className={`drink-item-badge ${meta.className}`}>
                              <span>{meta.icon}</span>
                              <span>{it.drink_name}</span>
                            </span>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              ({it.sugar || '100%'} đường, {it.ice || 'Bình thường'})
                            </span>
                          </span>
                          {it.note && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>"{it.note}"</span>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* Panel kiểm tra chéo vé nhóm nhiều người */}
            {renderGroupTicketsPanel()}

            <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {/* Nút cho phép chủ vé đặt thêm cho thành viên chưa nhận */}
              {groupDrinkStatus?.is_multi_ticket && groupDrinkStatus?.can_order_more && (
                <button
                  type="button"
                  className="drink-btn-primary"
                  onClick={() => {
                    setOrderItems({});
                    setSubmitError('');
                    setIsOrderingMore(true);
                  }}
                >
                  <Plus size={16} />
                  <span>Đặt thêm cho thành viên chưa nhận ({groupDrinkStatus.remaining_quota} ly)</span>
                </button>
              )}

              {/* Nếu đơn đang ở pending hoặc premium_call, cho phép khách hủy để đặt lại */}
              {['pending', 'premium_call'].includes(currentStatus) && (
                <button
                  type="button"
                  className="drink-btn-secondary"
                  style={{
                    color: 'var(--error, #e53e3e)',
                    borderColor: 'rgba(229, 62, 62, 0.35)',
                    background: 'rgba(229, 62, 62, 0.05)'
                  }}
                  disabled={cancelLoading}
                  onClick={handleGuestCancelOrder}
                >
                  {cancelLoading ? (
                    <Loader2 size={14} className="lookup-spin" />
                  ) : (
                    <X size={14} />
                  )}
                  <span>Hủy đơn này để chọn lại</span>
                </button>
              )}

              {/* Nếu đơn bị hủy từ admin hoặc khách */}
              {currentStatus === 'cancelled' ? (
                <div style={{ textAlign: 'center', padding: '0.5rem 0' }}>
                  <p style={{ fontSize: '0.88rem', color: 'var(--error, #e53e3e)', fontWeight: 600, marginBottom: '0.5rem' }}>
                    Đơn nước này đã được hủy.
                  </p>
                  <button
                    type="button"
                    className="drink-btn-primary"
                    onClick={() => {
                      localStorage.removeItem('tohe_active_order_id');
                      setActiveOrder(null);
                      setOrderItems({});
                    }}
                  >
                    <RotateCcw size={14} />
                    <span>Đặt lại đồ uống</span>
                  </button>
                </div>
              ) : (
                <div style={{ textAlign: 'center', paddingTop: '0.25rem' }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {groupDrinkStatus?.is_multi_ticket
                      ? (groupDrinkStatus?.can_order_more
                          ? 'ℹ️ Nhóm vẫn còn suất nước chưa đặt. Bạn có thể bấm "Đặt thêm" ở trên.'
                          : 'ℹ️ Tất cả các thành viên trong nhóm đã được đặt đủ nước.')
                      : 'ℹ️ Mỗi vé chỉ đặt nước 1 lần duy nhất trong suốt buổi workshop.'}
                  </span>
                </div>
              )}
            </div>

          </div>
        </div>
      </div>
    );
  }

  // =============================================================================
  // RENDER: MÀN HÌNH CHÍNH (XÁC THỰC & CHỌN MÓN)
  // =============================================================================
  return (
    <div className="drink-order-page">
      <div className="drink-order-container">
        {/* Header */}
        <header className="drink-order-header">
          <img src="/to-he-mascot-run.webp" alt="Tò He" className="drink-order-brand-logo" />
          <h1 className="drink-order-title">Workshop Tò He Ngựa Hé</h1>
          <p className="drink-order-subtitle">Gọi nước tại bàn qua mã QR</p>

          {/* Badge bàn */}
          {tableLoading ? (
            <div className="drink-table-badge">
              <Loader2 size={13} className="lookup-spin" />
              <span>Đang nhận diện bàn...</span>
            </div>
          ) : tableInfo ? (
            <div className="drink-table-badge">
              <MapPin size={14} />
              <span>{tableInfo.name}</span>
            </div>
          ) : (
            <div className="drink-table-badge invalid">
              <AlertCircle size={14} />
              <span>{tableCode ? 'Mã bàn hoặc chữ ký QR không hợp lệ' : 'Vui lòng quét đúng mã QR tại bàn'}</span>
            </div>
          )}
        </header>

        {/* BƯỚC 1: XÁC THỰC THÔNG TIN VÉ */}
        {!ticketData ? (
          <div className="drink-card-panel">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                Xác thực người tham gia
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                Nhập Số điện thoại và Mã đặt hàng (trên vé hoặc email xác nhận)
              </p>
            </div>

            <form onSubmit={handleVerifyTicket} className="drink-auth-form">
              <div className="drink-form-group">
                <label className="drink-form-label">Số điện thoại</label>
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
                <label className="drink-form-label">Mã đặt hàng (Mã tra cứu)</label>
                <input
                  type="text"
                  className="drink-input"
                  placeholder="Ví dụ: THNH-1234-5678"
                  value={groupId}
                  onChange={(e) => setGroupId(formatOrderCodeInput(e.target.value))}
                  required
                />
              </div>

              {lookupError && (
                <div style={{ color: 'var(--error)', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <AlertCircle size={14} />
                  <span>{lookupError}</span>
                </div>
              )}

              <button
                type="submit"
                className="drink-btn-primary"
                disabled={lookupLoading || !phone || !groupId}
              >
                {lookupLoading ? (
                  <>
                    <Loader2 size={16} className="lookup-spin" />
                    <span>Đang kiểm tra vé...</span>
                  </>
                ) : (
                  <>
                    <span>Tiếp tục chọn nước</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          </div>
        ) : (
          <>
            {/* THÔNG TIN VÉ ĐÃ XÁC THỰC (TỰ ĐỘNG HOẶC GÕ TAY) */}
            <div className="drink-cached-badge">
              <div className="drink-cached-info">
                <span className="drink-cached-name">
                  {ticketData.buyer_name || 'Khách tham gia'}
                </span>
                <span className="drink-cached-sub">
                  Mã đơn: <strong>{ticketData.group_id}</strong> • {ticketData.plan?.name || 'Gói vé'}
                </span>
              </div>
              <button
                type="button"
                className="drink-btn-secondary"
                style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                onClick={handleChangeTicket}
              >
                Đổi vé khác
              </button>
            </div>

            {/* BƯỚC 2A: NẾU LÀ GÓI PREMIUM -> HIỆN CARD ĐƠN GIẢN VỚI NÚT XÁC NHẬN */}
            {isPremium ? (
              <div className="drink-premium-card">
                <span className="drink-premium-tag">Gói Premium</span>
                <h2 className="drink-premium-title">Phục vụ nước tại bàn</h2>
                <p className="drink-premium-desc">
                  Bạn đang ngồi tại <strong>{tableInfo?.name || 'bàn chưa xác thực'}</strong>.
                  Nhân viên sẽ tới bàn lấy yêu cầu đồ uống cho bạn.
                </p>

                {submitError && (
                  <div style={{ color: 'var(--error)', fontSize: '0.85rem' }}>
                    {submitError}
                  </div>
                )}

                <button
                  type="button"
                  className="drink-premium-btn"
                  onClick={handleConfirmPremiumService}
                  disabled={premiumLoading || !tableInfo}
                >
                  {premiumLoading ? (
                    <>
                      <Loader2 size={16} className="lookup-spin" />
                      <span>Đang gửi yêu cầu...</span>
                    </>
                  ) : (
                    <>
                      <span>Yêu cầu phục vụ nước tại bàn</span>
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </div>
            ) : (
              /* BƯỚC 2B: NẾU LÀ VÉ TIÊU CHUẨN -> MỞ MENU CHỌN MÓN ĐÁ/ĐƯỜNG */
              <div className="drink-card-panel">
                {/* Banner khi đang ở chế độ đặt thêm nước */}
                {isOrderingMore && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(184, 130, 25, 0.1)', border: '1px solid var(--accent-gold)', borderRadius: 'var(--radius-md)', padding: '0.75rem 1rem', marginBottom: '0.75rem', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Sparkles size={18} style={{ color: 'var(--accent-gold)' }} />
                      <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-main)' }}>
                        Đang đặt thêm cho thành viên chưa nhận ({allowedDrinks} ly còn lại)
                      </span>
                    </div>
                    <button
                      type="button"
                      className="drink-btn-secondary"
                      style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
                      onClick={() => setIsOrderingMore(false)}
                    >
                      Quay lại xem đơn hiện tại
                    </button>
                  </div>
                )}

                {/* Bảng kiểm tra chéo vé nhóm */}
                {renderGroupTicketsPanel()}

                {/* Thanh hiển thị hạn mức số ly */}
                <div className="drink-quota-box">
                  <span className="drink-quota-text">
                    {isOrderingMore ? 'Số ly được đặt thêm đợt này:' : 'Gói của bạn được chọn:'} <strong>{allowedDrinks} ly nước</strong>
                  </span>
                  <span className="drink-quota-count">
                    Đã chọn: {selectedTotalCount}/{allowedDrinks}
                  </span>
                </div>

                {/* Danh mục món */}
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

                      return (
                        <div
                          key={drink.id}
                          className={`drink-item-card ${isSelected ? 'selected' : ''}`}
                        >
                          <div className="drink-item-top">
                            <div className="drink-item-info">
                              <span className="drink-item-name" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <span className={`drink-item-badge ${getDrinkVisualMeta(drink.name).className}`} style={{ padding: '0.12rem 0.45rem', fontSize: '0.8rem' }}>
                                  {getDrinkVisualMeta(drink.name).icon}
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
                                disabled={selectedTotalCount >= allowedDrinks}
                                aria-label="Tăng"
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                          </div>

                          {/* Tuỳ chọn đường, đá khi món được chọn */}
                          {isSelected && (
                            <div className="drink-options-block">
                              {/* Chọn mức đường */}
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

                              {/* Chọn mức đá */}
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

                              {/* Ghi chú riêng */}
                              <input
                                type="text"
                                className="drink-note-input"
                                placeholder="Ghi chú thêm (ví dụ: xin thêm ống hút...)"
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

                {/* Thông báo lỗi */}
                {submitError && (
                  <div style={{ color: 'var(--error)', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <AlertCircle size={15} />
                    <span>{submitError}</span>
                  </div>
                )}

                {/* Nút gửi đơn */}
                <button
                  type="button"
                  className="drink-btn-primary"
                  onClick={handleSubmitOrder}
                  disabled={submitLoading || selectedTotalCount === 0 || !tableInfo}
                >
                  {submitLoading ? (
                    <>
                      <Loader2 size={16} className="lookup-spin" />
                      <span>Đang gửi đơn...</span>
                    </>
                  ) : (
                    <>
                      <span>Xác nhận đặt {selectedTotalCount} ly nước</span>
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
