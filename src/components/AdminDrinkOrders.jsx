import React, { useState, useEffect, useRef, useMemo } from 'react';
import QRCode from 'qrcode';
import {
  Coffee,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Volume2,
  VolumeX,
  MapPin,
  Check,
  X,
  QrCode,
  Printer,
  ChevronRight,
  ExternalLink,
  Flame,
  User,
  Sliders,
  Filter,
  Download,
  Loader2,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import {
  fetchAdminDrinkOrders,
  updateOrderStatus,
  fetchAllDrinksAdmin,
  toggleDrinkAvailability,
  fetchAllTablesAdmin,
  computeTableSignature,
  deleteCancelledDrinkOrder,
  getDrinkVisualMeta
} from '../utils/drinkOrderService';
import '../drinkOrder.css';

// Phát âm thanh chuông báo Web Audio API (không cần file âm thanh ngoài)
function playNotificationChime() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    const now = ctx.currentTime;
    // Nốt 1 (D5 - 587.33Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.25, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Nốt 2 (A5 - 880Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.12);
    gain2.gain.setValueAtTime(0.3, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.6);
  } catch (e) {
    console.warn('Không thể phát chuông báo:', e);
  }
}

export default function AdminDrinkOrders() {
  // Trạng thái dữ liệu
  const [orders, setOrders] = useState([]);
  const [drinks, setDrinks] = useState([]);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);

  // Tab & Filters: 'live' | 'menu' | 'qr'
  const [activeTab, setActiveTab] = useState('live');
  const [statusFilter, setStatusFilter] = useState('active'); // 'active' (pending+preparing) | 'delivered' | 'all' | 'cancelled'
  const [selectedCardFilter, setSelectedCardFilter] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem('tohe_admin_sound') !== 'false';
    } catch (e) {
      return true;
    }
  });

  // Chữ ký của các bàn cho QR Tool: { [tableCode]: sig }
  const [tableSignatures, setTableSignatures] = useState({});
  // Dữ liệu ảnh QR Base64: { [tableCode]: dataUrl }
  const [qrDataUrls, setQrDataUrls] = useState({});
  // Cấu hình số cột in A4: 3 cột (12 bàn/A4) hoặc 2 cột (6 bàn/A4)
  const [printCols, setPrintCols] = useState(3);

  // Tải dữ liệu ban đầu
  const loadData = async () => {
    setLoading(true);
    const [ordersData, drinksData, tablesData] = await Promise.all([
      fetchAdminDrinkOrders(),
      fetchAllDrinksAdmin(),
      fetchAllTablesAdmin()
    ]);
    setOrders(ordersData);
    setDrinks(drinksData);
    setTables(tablesData);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  // Tính sẵn chữ ký HMAC và sinh ảnh QR Base64 trực tiếp trên client (100% offline, không phụ thuộc API bên ngoài)
  useEffect(() => {
    if (tables.length === 0) return;
    const calculateAllSigsAndQRs = async () => {
      const sigMap = {};
      const qrMap = {};
      const origin = typeof window !== 'undefined' ? window.location.origin : '';

      for (const tbl of tables) {
        const sig = await computeTableSignature(tbl.code);
        sigMap[tbl.code] = sig;

        const targetUrl = `${origin}/order?table=${encodeURIComponent(tbl.code)}&sig=${encodeURIComponent(sig)}`;
        try {
          qrMap[tbl.code] = await QRCode.toDataURL(targetUrl, {
            width: 320,
            margin: 2,
            errorCorrectionLevel: 'M',
            color: {
              dark: '#1c1510',
              light: '#ffffff'
            }
          });
        } catch (e) {
          console.error('Lỗi khi sinh mã QR:', tbl.code, e);
        }
      }
      setTableSignatures(sigMap);
      setQrDataUrls(qrMap);
    };
    calculateAllSigsAndQRs();
  }, [tables]);

  // Lắng nghe Supabase Realtime WebSocket
  useEffect(() => {
    const channel = supabase
      .channel('admin-drink-orders-live-feed')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'drink_orders'
        },
        (payload) => {
          console.log('Realtime drink_orders update:', payload);

          // Phát âm thanh khi có đơn mới được tạo
          if (payload.eventType === 'INSERT') {
            if (soundEnabled) {
              playNotificationChime();
            }
          }

          // Cập nhật lại danh sách đơn hàng
          fetchAdminDrinkOrders().then((updatedList) => {
            setOrders(updatedList);
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [soundEnabled]);

  // Cập nhật trạng thái đơn
  const [updatingId, setUpdatingId] = useState(null);
  const handleUpdateStatus = async (orderId, newStatus) => {
    setUpdatingId(orderId);
    const res = await updateOrderStatus(orderId, newStatus);
    setUpdatingId(null);
    if (res.success) {
      setOrders((prev) =>
        prev.map((ord) => (ord.id === orderId ? { ...ord, status: newStatus } : ord))
      );
    } else {
      alert(res.message || 'Không thể cập nhật trạng thái đơn.');
    }
  };

  // Chuyển toàn bộ đơn pending sang preparing (Đang báo quán)
  const [batchLoading, setBatchLoading] = useState(false);
  const handleBatchSetPreparing = async () => {
    const pendingOrders = orders.filter((o) => !o.is_premium && o.status === 'pending');
    if (pendingOrders.length === 0) return;
    if (!window.confirm(`Chuyển tất cả ${pendingOrders.length} đơn chờ sang "Đang báo quán"?`)) {
      return;
    }
    setBatchLoading(true);
    await Promise.all(pendingOrders.map((o) => updateOrderStatus(o.id, 'preparing')));
    setOrders((prev) =>
      prev.map((ord) =>
        !ord.is_premium && ord.status === 'pending' ? { ...ord, status: 'preparing' } : ord
      )
    );
    setBatchLoading(false);
  };

  // Chuyển toàn bộ đơn preparing sang delivered (Đã giao)
  const handleBatchSetDelivered = async () => {
    const preparingOrders = orders.filter((o) => !o.is_premium && o.status === 'preparing');
    if (preparingOrders.length === 0) return;
    if (!window.confirm(`Chuyển tất cả ${preparingOrders.length} đơn đang báo quán sang "Đã giao"?`)) {
      return;
    }
    setBatchLoading(true);
    await Promise.all(preparingOrders.map((o) => updateOrderStatus(o.id, 'delivered')));
    setOrders((prev) =>
      prev.map((ord) =>
        !ord.is_premium && ord.status === 'preparing' ? { ...ord, status: 'delivered' } : ord
      )
    );
    setBatchLoading(false);
  };

  // Admin xóa vĩnh viễn đơn đã hủy
  const [deleteLoadingId, setDeleteLoadingId] = useState(null);
  const handleDeleteCancelledOrder = async (orderId) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa vĩnh viễn đơn đã hủy này không? Thao tác này không thể hoàn tác.')) {
      return;
    }
    setDeleteLoadingId(orderId);
    const res = await deleteCancelledDrinkOrder(orderId);
    setDeleteLoadingId(null);
    if (res?.success) {
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
    } else {
      alert(res?.message || 'Không thể xóa đơn.');
    }
  };


  // Bật/tắt còn món
  const handleToggleDrink = async (drink) => {
    const newAvail = !drink.is_available;
    const res = await toggleDrinkAvailability(drink.id, newAvail);
    if (res.success) {
      setDrinks((prev) =>
        prev.map((d) => (d.id === drink.id ? { ...d, is_available: newAvail } : d))
      );
    }
  };

  // Tách riêng danh sách yêu cầu Premium
  const vipCalls = useMemo(() => {
    return orders.filter(
      (ord) => ord.is_premium && ord.status !== 'cancelled' && ord.status !== 'delivered'
    );
  }, [orders]);

  // Danh sách các đơn đã bị hủy (cả đơn thường và khách VIP hủy)
  const cancelledOrders = useMemo(() => {
    return orders.filter((ord) => ord.status === 'cancelled');
  }, [orders]);

  // Danh sách đơn món thường (loại trừ các đơn VIP đang chờ trên bảng VIP)
  const regularOrders = useMemo(() => {
    return orders.filter((ord) => !ord.is_premium);
  }, [orders]);

  // Bảng theo dõi 20 Thẻ bàn vật lý tại quầy (Biết được thẻ nào đang ở ngoài bàn, thẻ nào rảnh)
  const cardTracker = useMemo(() => {
    const list = [];
    for (let i = 1; i <= 20; i++) {
      const code = String(i).padStart(2, '0');
      const activeOrder = orders.find((o) => {
        if (o.status === 'cancelled' || o.status === 'delivered') return false;
        const oCode = String(o.table?.code || o.table?.name?.replace(/\D/g, '') || o.table_number || '').padStart(2, '0');
        return oCode === code;
      });
      list.push({
        code,
        inUse: Boolean(activeOrder),
        order: activeOrder
      });
    }
    return list;
  }, [orders]);

  // Lọc theo trạng thái và số thẻ bàn
  const filteredRegularOrders = useMemo(() => {
    let list = regularOrders;
    if (statusFilter === 'active') {
      list = regularOrders.filter((ord) => ord.status === 'pending' || ord.status === 'preparing');
    } else if (statusFilter === 'cancelled') {
      list = cancelledOrders;
    } else if (statusFilter !== 'all') {
      list = regularOrders.filter((ord) => ord.status === statusFilter);
    }

    if (selectedCardFilter) {
      list = list.filter((ord) => {
        const oCode = String(ord.table?.code || ord.table?.name?.replace(/\D/g, '') || ord.table_number || '').padStart(2, '0');
        return oCode === selectedCardFilter;
      });
    }
    return list;
  }, [regularOrders, cancelledOrders, statusFilter, selectedCardFilter]);

  // Gom đơn tổng (Kitchen Quick Summary): Đếm tổng số ly cần pha chế của các đơn pending + preparing
  const kitchenSummary = useMemo(() => {
    const counts = {};
    let totalPendingCups = 0;

    orders.forEach((ord) => {
      if (!ord.is_premium && (ord.status === 'pending' || ord.status === 'preparing')) {
        if (Array.isArray(ord.items)) {
          ord.items.forEach((item) => {
            const name = item.drink_name || 'Món khác';
            counts[name] = (counts[name] || 0) + 1;
            totalPendingCups += 1;
          });
        }
      }
    });

    return { counts, totalPendingCups };
  }, [orders]);


  return (
    <div className="admin-drinks-wrap">
      {/* Header Điều Phối */}
      <div className="admin-drinks-header">
        <div className="admin-drinks-title-group">
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
            Điều Phối Order Nước
          </h2>
          <div className="admin-drinks-live-indicator">
            <div className="admin-live-dot" />
            <span>Realtime Live</span>
          </div>
        </div>

        {/* Action Toolbar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          {/* Nút bật/tắt âm thanh chuông */}
          <button
            type="button"
            className="drink-btn-secondary"
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.82rem' }}
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              localStorage.setItem('tohe_admin_sound', next ? 'true' : 'false');
              if (next) playNotificationChime();
            }}
            title={soundEnabled ? 'Tắt chuông báo' : 'Bật chuông báo'}
          >
            {soundEnabled ? <Volume2 size={15} color="var(--accent-gold)" /> : <VolumeX size={15} />}
            <span>{soundEnabled ? 'Chuông: Bật' : 'Chuông: Tắt'}</span>
          </button>

          {/* Nút reload */}
          <button
            type="button"
            className="drink-btn-secondary"
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.82rem' }}
            onClick={loadData}
          >
            <RefreshCw size={14} className={loading ? 'lookup-spin' : ''} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Tabs chuyển đổi: Đơn Live / Quản lý món / Bộ QR Bàn */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--card-border)', paddingBottom: '0.5rem' }}>
        <button
          type="button"
          className={`admin-filter-btn ${activeTab === 'live' ? 'active' : ''}`}
          onClick={() => setActiveTab('live')}
        >
          <Coffee size={14} style={{ display: 'inline', marginRight: '0.35rem' }} />
          Đơn đặt hàng & Phục vụ ({orders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled').length})
        </button>
        <button
          type="button"
          className={`admin-filter-btn ${activeTab === 'menu' ? 'active' : ''}`}
          onClick={() => setActiveTab('menu')}
        >
          <Sliders size={14} style={{ display: 'inline', marginRight: '0.35rem' }} />
          Bật/Tắt Hết món ({drinks.length})
        </button>
        <button
          type="button"
          className={`admin-filter-btn ${activeTab === 'qr' ? 'active' : ''}`}
          onClick={() => setActiveTab('qr')}
        >
          <QrCode size={14} style={{ display: 'inline', marginRight: '0.35rem' }} />
          Bộ mã QR Bàn ({tables.length})
        </button>
      </div>

      {/* TAB 1: MÀN HÌNH ĐIỀU PHỐI LIVE */}
      {activeTab === 'live' && (
        <>
          {/* 1. THANH GOM ĐƠN TỔNG (KITCHEN QUICK SUMMARY) */}
          <div className="kitchen-summary-bar">
            <div className="kitchen-summary-title">
              <Flame size={16} color="var(--primary)" />
              <span>Gom đơn tổng báo quán (Đang cần pha: {kitchenSummary.totalPendingCups} ly)</span>
            </div>
            {Object.keys(kitchenSummary.counts).length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Hiện không có đơn nào đang chờ pha chế.
              </p>
            ) : (
              <div className="kitchen-summary-chips">
                {Object.entries(kitchenSummary.counts).map(([name, count]) => {
                  const meta = getDrinkVisualMeta(name);
                  return (
                    <div key={name} className={`kitchen-chip ${meta.className}`}>
                      <div className="kitchen-chip-icon-box">
                        <span className="kitchen-chip-icon">{meta.icon}</span>
                      </div>
                      <div className="kitchen-chip-info">
                        <span className="kitchen-chip-name">{name}</span>
                        <span className="kitchen-chip-sub">Đang cần pha</span>
                      </div>
                      <div className="kitchen-chip-badge-box">
                        <span className="kitchen-chip-badge">{count}</span>
                        <span className="kitchen-chip-unit">ly</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. KHU VỰC THÔNG BÁO KHÁCH PREMIUM CẦN ORDER TẠI BÀN */}
          {vipCalls.length > 0 && (
            <div className="admin-vip-calls-section">
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-gold)' }}>
                Yêu cầu phục vụ khách Premium ({vipCalls.length})
              </span>
              {vipCalls.map((vip) => (
                <div key={vip.id} className="admin-vip-card">
                  <div className="admin-vip-left">
                    <span className="admin-vip-badge">Premium</span>
                    <div>
                      <div className="admin-vip-table">
                        {vip.table?.name || `Bàn ${vip.table_id}`}
                      </div>
                      <div className="admin-vip-buyer">
                        Khách: <strong>{vip.payment?.buyer_name || 'Khách Premium'}</strong> • SĐT: {vip.payment?.buyer_phone} • Mã: {vip.group_id}
                      </div>
                    </div>
                  </div>

                  <div className="admin-order-actions">
                    {vip.status === 'premium_call' && (
                      <button
                        type="button"
                        className="admin-btn-action prepare"
                        onClick={() => handleUpdateStatus(vip.id, 'attending')}
                      >
                        Đang qua phục vụ
                      </button>
                    )}
                    <button
                      type="button"
                      className="admin-btn-action deliver"
                      onClick={() => handleUpdateStatus(vip.id, 'delivered')}
                    >
                      <Check size={14} />
                      Đã phục vụ xong
                    </button>
                    <button
                      type="button"
                      className="admin-btn-action cancel"
                      onClick={() => handleUpdateStatus(vip.id, 'cancelled')}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 3. BẢNG DANH SÁCH ĐƠN MÓN THƯỜNG */}
          <div className="admin-orders-table-card">
            {/* BẢNG GIÁM SÁT VÒNG QUAY THẺ BÀN VẬT LÝ TẠI QUẦY */}
            <div className="admin-physical-card-tray">
              <div className="admin-card-tray-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <MapPin size={16} style={{ color: 'var(--accent-gold)' }} />
                  <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)' }}>
                    Trạng thái 20 Thẻ bàn vật lý ({cardTracker.filter((c) => c.inUse).length} thẻ đang có khách cầm • {cardTracker.filter((c) => !c.inUse).length} thẻ rảnh tại quầy)
                  </span>
                </div>
                {selectedCardFilter && (
                  <button
                    type="button"
                    className="drink-btn-link"
                    style={{ fontSize: '0.78rem' }}
                    onClick={() => setSelectedCardFilter(null)}
                  >
                    Xem tất cả bàn (Bỏ lọc thẻ #{selectedCardFilter})
                  </button>
                )}
              </div>

              <div className="admin-card-chips-scroll">
                {cardTracker.map((card) => {
                  const isSelected = selectedCardFilter === card.code;
                  return (
                    <button
                      key={card.code}
                      type="button"
                      className={`admin-card-chip ${card.inUse ? 'in-use' : 'available'} ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedCardFilter(isSelected ? null : card.code);
                      }}
                      title={
                        card.inUse
                          ? `Thẻ #${card.code}: Đang chờ phục vụ nước (${card.order?.customer_name || card.order?.payment?.buyer_name || 'Khách'})`
                          : `Thẻ #${card.code}: Đang rảnh tại quầy - sẵn sàng phát cho khách mới`
                      }
                    >
                      <span className="card-chip-num">#{card.code}</span>
                      <span className="card-chip-state">
                        {card.inUse ? 'Chờ nước' : 'Rảnh quầy'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bộ lọc trạng thái & Thao tác hàng loạt */}
            <div className="admin-table-filters" style={{ alignItems: 'center' }}>
              <button
                type="button"
                className={`admin-filter-btn ${statusFilter === 'active' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('active');
                  setSelectedCardFilter(null);
                }}
              >
                🔥 Cần phục vụ ({regularOrders.filter((o) => o.status === 'pending' || o.status === 'preparing').length})
              </button>
              <button
                type="button"
                className={`admin-filter-btn ${statusFilter === 'delivered' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('delivered');
                  setSelectedCardFilter(null);
                }}
              >
                ✓ Đã giao & Thu thẻ ({regularOrders.filter((o) => o.status === 'delivered').length})
              </button>
              <button
                type="button"
                className={`admin-filter-btn ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('all');
                  setSelectedCardFilter(null);
                }}
              >
                Tất cả ({regularOrders.length})
              </button>
              <button
                type="button"
                className={`admin-filter-btn ${statusFilter === 'cancelled' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('cancelled');
                  setSelectedCardFilter(null);
                }}
              >
                Đã hủy ({cancelledOrders.length})
              </button>

              {/* Nút hành động nhanh hàng loạt (Báo tất cả / Giao tất cả) */}
              <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                {regularOrders.filter((o) => o.status === 'pending').length > 0 && (
                  <button
                    type="button"
                    className="admin-btn-action prepare"
                    style={{ fontSize: '0.78rem', padding: '0.35rem 0.65rem' }}
                    title="Chuyển toàn bộ đơn chờ sang Đang báo quán"
                    disabled={batchLoading}
                    onClick={handleBatchSetPreparing}
                  >
                    {batchLoading ? <Loader2 size={13} className="lookup-spin" /> : <Coffee size={13} />}
                    <span>Báo quán tất cả ({regularOrders.filter((o) => o.status === 'pending').length})</span>
                  </button>
                )}

                {regularOrders.filter((o) => o.status === 'preparing').length > 0 && (
                  <button
                    type="button"
                    className="admin-btn-action deliver"
                    style={{ fontSize: '0.78rem', padding: '0.35rem 0.65rem' }}
                    title="Chuyển toàn bộ đơn đang báo quán sang Đã giao & Thu thẻ"
                    disabled={batchLoading}
                    onClick={handleBatchSetDelivered}
                  >
                    {batchLoading ? <Loader2 size={13} className="lookup-spin" /> : <Check size={13} />}
                    <span>Giao tất cả ({regularOrders.filter((o) => o.status === 'preparing').length})</span>
                  </button>
                )}
              </div>
            </div>

            {/* Danh sách đơn hàng */}
            {filteredRegularOrders.length === 0 ? (
              <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                {selectedCardFilter
                  ? `Không có đơn nào cho Thẻ bàn #${selectedCardFilter}.`
                  : 'Không có đơn hàng nào trong mục này.'}
              </div>
            ) : (
              <div className="admin-orders-list">
                {filteredRegularOrders.map((ord) => {
                  const createdAt = ord.created_at
                    ? new Date(ord.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                    : '';
                  const cardCode = String(ord.table?.code || ord.table?.name?.replace(/\D/g, '') || ord.table_number || '01').padStart(2, '0');

                  return (
                    <div key={ord.id} className="admin-order-row">
                      <div className="admin-order-main">
                        <div className="admin-order-card-top-row">
                          {/* HUY HIỆU SỐ THẺ BÀN VẬT LÝ SIÊU TO */}
                          <div className="admin-physical-card-pill">
                            <span className="card-pill-label">THẺ BÀN</span>
                            <span className="card-pill-num">#{cardCode}</span>
                          </div>

                          <div className="admin-order-customer-details">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>
                                {ord.customer_name || ord.payment?.buyer_name || 'Khách tại quầy'}
                              </strong>
                              {(ord.customer_phone || ord.payment?.buyer_phone) && (
                                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                  • {ord.customer_phone || ord.payment?.buyer_phone}
                                </span>
                              )}
                              {ord.group_id && (
                                <span className="admin-order-group-code">{ord.group_id}</span>
                              )}
                              {ord.is_premium && (
                                <span className="admin-vip-badge">Premium</span>
                              )}
                            </div>
                            <span className="admin-order-time">{createdAt}</span>
                          </div>
                        </div>

                        {/* Chi tiết từng ly trong đơn */}
                        {Array.isArray(ord.items) && ord.items.length > 0 ? (
                          <div className="admin-order-items-detail" style={{ marginTop: '0.65rem' }}>
                            {ord.items.map((it, idx) => {
                              const meta = getDrinkVisualMeta(it.drink_name);
                              return (
                                <div key={idx} className="admin-order-item-line">
                                  <span className={`drink-item-badge ${meta.className}`}>
                                    <span>{meta.icon}</span>
                                    <span>{it.drink_name}</span>
                                  </span>
                                  <span className="admin-order-customization">
                                    ({it.sugar || '100%'} đường, {it.ice || 'Bình thường'})
                                  </span>
                                  {it.note && (
                                    <span style={{ color: 'var(--primary)', marginLeft: '0.4rem', fontSize: '0.8rem', fontWeight: 600 }}>
                                      [Ghi chú: {it.note}]
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '0.2rem' }}>
                            {ord.is_premium ? 'Yêu cầu phục vụ tại bàn' : 'Không có chi tiết món'}
                          </div>
                        )}
                      </div>

                      {/* Nút thao tác chuyển trạng thái */}
                      <div className="admin-order-actions">
                        {/* 1. NÚT CHUYỂN SANG ĐANG BÁO QUÁN */}
                        {ord.status !== 'cancelled' && (
                          ord.status === 'preparing' ? (
                            <span className="admin-status-preparing-badge">
                              <Coffee size={14} />
                              Đang pha
                            </span>
                          ) : ord.status !== 'delivered' && (
                            <button
                              type="button"
                              className="admin-btn-action prepare"
                              title="Chuyển trạng thái đơn sang Đang báo quán"
                              disabled={updatingId === ord.id}
                              onClick={() => handleUpdateStatus(ord.id, 'preparing')}
                            >
                              {updatingId === ord.id ? (
                                <Loader2 size={13} className="lookup-spin" />
                              ) : (
                                <Coffee size={13} />
                              )}
                              <span>Đang pha</span>
                            </button>
                          )
                        )}

                        {/* 2. NÚT ĐÃ GIAO & THU THẺ (HOÀN THÀNH) */}
                        {ord.status !== 'cancelled' && (
                          ord.status === 'delivered' ? (
                            <span className="admin-status-delivered-badge">
                              <CheckCircle2 size={14} />
                              Đã giao & Thu thẻ
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="admin-btn-action deliver-and-collect-btn"
                              title="Xác nhận đã mang nước ra bàn và thu lại thẻ bàn vật lý"
                              disabled={updatingId === ord.id}
                              onClick={() => handleUpdateStatus(ord.id, 'delivered')}
                            >
                              {updatingId === ord.id ? (
                                <Loader2 size={14} className="lookup-spin" />
                              ) : (
                                <Check size={16} strokeWidth={2.6} />
                              )}
                              <span>ĐÃ GIAO & THU THẺ</span>
                            </button>
                          )
                        )}

                        {/* 3. NÚT HOÀN TÁC VỀ CHỜ XỬ LÝ (NẾU BẤM NHẦM KHI ĐANG BÁO QUÁN HOẶC ĐÃ GIAO) */}
                        {(ord.status === 'preparing' || ord.status === 'delivered') && (
                          <button
                            type="button"
                            className="admin-btn-action cancel"
                            style={{ fontSize: '0.76rem', padding: '0.35rem 0.55rem' }}
                            title="Hoàn tác về Chờ báo quán"
                            disabled={updatingId === ord.id}
                            onClick={() => handleUpdateStatus(ord.id, 'pending')}
                          >
                            <RotateCcw size={12} />
                            <span>Về chờ</span>
                          </button>
                        )}

                        {/* 4. NÚT HỦY ĐƠN */}
                        {ord.status !== 'cancelled' && (
                          <button
                            type="button"
                            className="admin-btn-action cancel"
                            title="Hủy đơn nước này"
                            disabled={updatingId === ord.id}
                            onClick={() => handleUpdateStatus(ord.id, 'cancelled')}
                          >
                            <X size={13} />
                            <span>Hủy</span>
                          </button>
                        )}

                        {/* 5. CÁC NÚT KHI ĐƠN ĐÃ HỦY: KHÔI PHỤC HOẶC XÓA ĐƠN */}
                        {ord.status === 'cancelled' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            <button
                              type="button"
                              className="admin-btn-action prepare"
                              style={{ fontSize: '0.76rem', padding: '0.35rem 0.55rem' }}
                              title="Khôi phục lại đơn hàng này về Chờ báo quán"
                              disabled={updatingId === ord.id}
                              onClick={() => handleUpdateStatus(ord.id, 'pending')}
                            >
                              <RotateCcw size={12} />
                              <span>Khôi phục</span>
                            </button>
                            <button
                              type="button"
                              className="admin-btn-action cancel"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                padding: '0.35rem 0.65rem',
                                background: 'rgba(229, 62, 62, 0.12)',
                                borderColor: 'var(--error, #e53e3e)',
                                color: 'var(--error, #e53e3e)',
                                fontWeight: 600,
                                cursor: 'pointer'
                              }}
                              title="Xóa vĩnh viễn đơn đã hủy này"
                              disabled={deleteLoadingId === ord.id}
                              onClick={() => handleDeleteCancelledOrder(ord.id)}
                            >
                              {deleteLoadingId === ord.id ? (
                                <Loader2 size={13} className="lookup-spin" />
                              ) : (
                                <Trash2 size={13} />
                              )}
                              <span>Xóa đơn</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}


          </div>
        </>
      )}

      {/* TAB 2: QUẢN LÝ BẬT/TẮT MÓN (HẾT MÓN / CÒN MÓN) */}
      {activeTab === 'menu' && (
        <div className="drink-card-panel">
          <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
            Quản lý tình trạng đồ uống tại sự kiện
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
            Nếu quán nước thông báo hết món nào, bạn hãy gạt tắt món đó để khách không thể đặt trên app.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.5rem' }}>
            {drinks.map((drink) => {
              const meta = getDrinkVisualMeta(drink.name);
              return (
                <div
                  key={drink.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.85rem 1rem',
                    background: 'var(--box-secondary-bg)',
                    border: '1px solid var(--card-border)',
                    borderRadius: 'var(--radius-md)',
                    opacity: drink.is_available ? 1 : 0.75,
                    transition: 'opacity 0.2s ease'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span className={`drink-item-badge ${meta.className}`}>
                        {meta.icon}
                      </span>
                      <span>{drink.name}</span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>{drink.description}</div>
                  </div>

                <label
                  className="drink-switch-label"
                  title={drink.is_available ? 'Đang phục vụ (Gạt để tắt món)' : 'Đã hết món (Gạt để bật món)'}
                >
                  <span className={`drink-switch-text ${drink.is_available ? 'active' : 'inactive'}`}>
                    {drink.is_available ? 'Đang phục vụ' : 'Đã hết món'}
                  </span>
                  <div className="drink-switch">
                    <input
                      type="checkbox"
                      checked={!!drink.is_available}
                      onChange={() => handleToggleDrink(drink)}
                      aria-label={`Trạng thái phục vụ của ${drink.name}`}
                    />
                    <span className="drink-switch-slider"></span>
                  </div>
                </label>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* TAB 3: BỘ MÃ QR CHO TỪNG BÀN */}
      {activeTab === 'qr' && (
        <div className="drink-card-panel">
          <div className="qr-header-bar qr-no-print" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                Bộ mã QR Order nước theo từng bàn
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                Mỗi bàn có một mã QR kèm chữ ký số HMAC riêng biệt. Bạn có thể in ra dán lên bàn.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              {/* Lựa chọn bố cục in A4 */}
              <div style={{ display: 'flex', alignItems: 'center', background: 'var(--box-secondary-bg)', padding: '0.2rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--card-border)' }}>
                <button
                  type="button"
                  className={`admin-filter-btn ${printCols === 3 ? 'active' : ''}`}
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                  onClick={() => setPrintCols(3)}
                  title="3 cột (12 thẻ/trang A4) - Tiết kiệm giấy, vừa vặn cắt dán"
                >
                  3 Cột (12 bàn/A4)
                </button>
                <button
                  type="button"
                  className={`admin-filter-btn ${printCols === 2 ? 'active' : ''}`}
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                  onClick={() => setPrintCols(2)}
                  title="2 cột (6 thẻ/trang A4) - Thẻ bàn cỡ to"
                >
                  2 Cột (6 bàn/A4)
                </button>
              </div>

              <button
                type="button"
                className="drink-btn-primary"
                style={{ width: 'auto', padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                onClick={() => window.print()}
              >
                <Printer size={15} />
                <span>In toàn bộ mã QR (A4)</span>
              </button>
            </div>
          </div>

          <div className={`qr-export-grid print-cols-${printCols}`}>
            {tables.map((tbl) => {
              const sig = tableSignatures[tbl.code] || '';
              const origin = typeof window !== 'undefined' ? window.location.origin : '';
              const targetUrl = `${origin}/order?table=${encodeURIComponent(tbl.code)}&sig=${encodeURIComponent(sig)}`;
              const qrBase64 = qrDataUrls[tbl.code];

              return (
                <div key={tbl.id} className="qr-table-card">
                  <div className="qr-card-brand">Tò He Ngựa Hé</div>
                  <div className="qr-table-name">{tbl.name}</div>
                  {qrBase64 ? (
                    <img src={qrBase64} alt={tbl.name} className="qr-table-img" />
                  ) : (
                    <div className="qr-table-img" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 140 }}>
                      <Loader2 size={24} className="lookup-spin" style={{ color: 'var(--accent-gold)' }} />
                    </div>
                  )}
                  <div className="qr-card-instruct">Quét mã gọi nước tại bàn</div>
                  <div className="qr-table-code">Code: {tbl.code} • sig: {sig}</div>
                  <div className="qr-card-actions qr-no-print" style={{ display: 'flex', gap: '0.4rem', marginTop: '0.35rem' }}>
                    {qrBase64 && (
                      <a
                        href={qrBase64}
                        download={`QR_${tbl.code}_${tbl.name}.png`}
                        className="drink-btn-secondary"
                        style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
                        title="Tải ảnh QR về máy"
                      >
                        <Download size={12} />
                        <span>Tải ảnh</span>
                      </a>
                    )}
                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="drink-btn-secondary"
                      style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
                    >
                      <span>Mở link</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
}
