import React, { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
import {
  Coffee,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Volume2,
  VolumeX,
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
  RotateCcw,
  Search,
  Users,
  Copy,
  Layers,
  List
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import {
  fetchAdminDrinkOrders,
  updateOrderStatus,
  updateBatchOrderStatus,
  fetchAllDrinksAdmin,
  toggleDrinkAvailability,
  deleteCancelledDrinkOrder,
  getDrinkVisualMeta,
  clusterOrders,
  fetchOrderSecretForAdmin
} from '../utils/drinkOrderService';
import '../drinkOrder.css';

// Phát âm thanh chuông báo Web Audio API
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
  const [loading, setLoading] = useState(true);

  // Tab & Filters: 'live' | 'menu' | 'qr'
  const [activeTab, setActiveTab] = useState('live');
  // Chế độ xem đơn: 'clusters' (Gom cụm 5-10 khách) | 'list' (Danh sách chi tiết)
  const [viewMode, setViewMode] = useState('clusters');
  // Kích thước cụm mặc định (5 đến 10 khách)
  const [clusterSize, setClusterSize] = useState(8);

  // Bộ lọc trạng thái & Tìm kiếm
  const [statusFilter, setStatusFilter] = useState('active'); // 'active' | 'pending' | 'preparing' | 'delivered' | 'cancelled' | 'all'
  const [searchQuery, setSearchQuery] = useState('');

  // Âm thanh chuông báo
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem('tohe_admin_sound') !== 'false';
    } catch (e) {
      return true;
    }
  });

  // Mã QR Đặt Nước Duy Nhất
  const [secretCode, setSecretCode] = useState('');
  const [singleQrDataUrl, setSingleQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Loading trạng thái từng đơn hoặc cụm
  const [updatingId, setUpdatingId] = useState(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [deleteLoadingId, setDeleteLoadingId] = useState(null);

  // Tải dữ liệu ban đầu
  const loadData = async () => {
    setLoading(true);
    const [ordersData, drinksData, secCode] = await Promise.all([
      fetchAdminDrinkOrders(),
      fetchAllDrinksAdmin(),
      fetchOrderSecretForAdmin()
    ]);
    setOrders(ordersData);
    setDrinks(drinksData);
    setSecretCode(secCode);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  // Sinh 1 mã QR duy nhất cho toàn bộ quán/sự kiện
  useEffect(() => {
    if (!secretCode) return;
    const generateSingleQR = async () => {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const targetUrl = `${origin}/order?code=${encodeURIComponent(secretCode)}`;
      try {
        const qr = await QRCode.toDataURL(targetUrl, {
          width: 480,
          margin: 2,
          errorCorrectionLevel: 'H',
          color: {
            dark: '#1c1510',
            light: '#ffffff'
          }
        });
        setSingleQrDataUrl(qr);
      } catch (err) {
        console.error('Lỗi khi sinh mã QR duy nhất:', err);
      }
    };
    generateSingleQR();
  }, [secretCode]);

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
          if (payload.eventType === 'INSERT') {
            if (soundEnabled) {
              playNotificationChime();
            }
          }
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

  // Cập nhật trạng thái một đơn lẻ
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

  // Cập nhật toàn bộ đơn trong 1 Cụm (5-10 khách)
  const handleClusterUpdateStatus = async (cluster, newStatus) => {
    const actionLabel =
      newStatus === 'preparing'
        ? `Báo quán Cụm #${cluster.clusterNumber} (${cluster.totalGuests} khách • ${cluster.totalCups} ly)?`
        : `Xác nhận đã giao nước cho toàn bộ Cụm #${cluster.clusterNumber}?`;

    if (!window.confirm(actionLabel)) return;

    setBatchLoading(true);
    const res = await updateBatchOrderStatus(cluster.orderIds, newStatus);
    setBatchLoading(false);

    if (res.success) {
      setOrders((prev) =>
        prev.map((ord) =>
          cluster.orderIds.includes(ord.id) ? { ...ord, status: newStatus } : ord
        )
      );
    } else {
      alert(res.message || 'Không thể cập nhật cụm đơn.');
    }
  };

  // Xóa đơn đã hủy
  const handleDeleteCancelledOrder = async (orderId) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa vĩnh viễn đơn đã hủy này không?')) {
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

  // Bật/tắt còn món hay hết món
  const handleToggleDrink = async (drink) => {
    const newAvail = !drink.is_available;
    const res = await toggleDrinkAvailability(drink.id, newAvail);
    if (res.success) {
      setDrinks((prev) =>
        prev.map((d) => (d.id === drink.id ? { ...d, is_available: newAvail } : d))
      );
    }
  };

  // Tách riêng danh sách đơn VIP / Premium
  const vipCalls = useMemo(() => {
    return orders.filter(
      (ord) => ord.is_premium && ord.status !== 'cancelled' && ord.status !== 'delivered'
    );
  }, [orders]);

  // Danh sách các đơn thường
  const regularOrders = useMemo(() => {
    return orders.filter((ord) => !ord.is_premium);
  }, [orders]);

  // Các đơn đang chờ pending (chưa báo quán)
  const pendingOrders = useMemo(() => {
    return regularOrders.filter((ord) => ord.status === 'pending');
  }, [regularOrders]);

  // Gom các đơn pending thành các cụm 5-10 khách
  const pendingClusters = useMemo(() => {
    return clusterOrders(pendingOrders, clusterSize);
  }, [pendingOrders, clusterSize]);

  // Gom đơn tổng toàn bộ đang cần pha (pending + preparing)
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

  // Danh sách đơn lọc theo filter và thanh tìm kiếm
  const filteredOrders = useMemo(() => {
    let list = regularOrders;
    if (statusFilter === 'active') {
      list = regularOrders.filter((ord) => ord.status === 'pending' || ord.status === 'preparing');
    } else if (statusFilter === 'pending') {
      list = regularOrders.filter((ord) => ord.status === 'pending');
    } else if (statusFilter === 'preparing') {
      list = regularOrders.filter((ord) => ord.status === 'preparing');
    } else if (statusFilter === 'delivered') {
      list = regularOrders.filter((ord) => ord.status === 'delivered');
    } else if (statusFilter === 'cancelled') {
      list = regularOrders.filter((ord) => ord.status === 'cancelled');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((ord) => {
        const name = (ord.customer_name || ord.payment?.buyer_name || '').toLowerCase();
        const phone = (ord.customer_phone || ord.payment?.buyer_phone || '').toLowerCase();
        const grp = (ord.group_id || '').toLowerCase();
        return name.includes(q) || phone.includes(q) || grp.includes(q);
      });
    }

    return list;
  }, [regularOrders, statusFilter, searchQuery]);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const orderTargetUrl = `${originUrl}/order?code=${encodeURIComponent(secretCode || 'tohe2026')}`;

  return (
    <div className="admin-drinks-wrap">
      {/* Header Điều Phối */}
      <div className="admin-drinks-header">
        <div className="admin-drinks-title-group">
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
            Điều Phối Gọi Nước (Quản lý theo Mã Vé)
          </h2>
          <div className="admin-drinks-live-indicator">
            <div className="admin-live-dot" />
            <span>Realtime Live</span>
          </div>
        </div>

        {/* Toolbar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {/* Bật/Tắt chuông báo */}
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

          {/* Làm mới */}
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

      {/* Tabs chính */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--card-border)', paddingBottom: '0.5rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`admin-filter-btn ${activeTab === 'live' ? 'active' : ''}`}
          onClick={() => setActiveTab('live')}
        >
          <Coffee size={14} style={{ display: 'inline', marginRight: '0.35rem' }} />
          Đơn gọi nước ({orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length})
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
          Mã QR Order Duy Nhất
        </button>
      </div>

      {/* =========================================================================
          TAB 1: MÀN HÌNH ĐIỀU PHỐI LIVE
         ========================================================================= */}
      {activeTab === 'live' && (
        <>
          {/* 1. THANH TỔNG HỢP GOM ĐƠN BÁO QUÁN (KITCHEN QUICK SUMMARY) */}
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

          {/* 2. YÊU CẦU PHỤC VỤ KHÁCH PREMIUM (NẾU CÓ) */}
          {vipCalls.length > 0 && (
            <div className="admin-vip-calls-section">
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-gold)' }}>
                Yêu cầu phục vụ khách VIP / Premium ({vipCalls.length})
              </span>
              {vipCalls.map((vip) => (
                <div key={vip.id} className="admin-vip-card">
                  <div className="admin-vip-left">
                    <span className="admin-vip-badge">VIP</span>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.95rem' }}>
                        Khách: <strong>{vip.customer_name || vip.payment?.buyer_name || 'Khách VIP'}</strong>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        SĐT: {vip.customer_phone || vip.payment?.buyer_phone} • Mã vé: <code style={{ color: 'var(--accent-gold)' }}>{vip.group_id}</code>
                      </div>
                    </div>
                  </div>

                  <div className="admin-order-actions">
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

          {/* 3. KHU VỰC QUẢN LÝ ĐƠN HÀNG: CỤM BÁO QUÁN 5-10 KHÁCH & TÌM KIẾM */}
          <div className="admin-orders-table-card">
            {/* Thanh công cụ tìm kiếm và chọn chế độ xem */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem', borderBottom: '1px solid var(--card-border)', paddingBottom: '0.85rem' }}>
              {/* Ô tìm kiếm nhanh theo Mã vé / Tên / SĐT */}
              <div style={{ position: 'relative', flex: 1, minWidth: '220px', maxWidth: '420px' }}>
                <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  className="drink-input"
                  style={{ paddingLeft: '2.2rem', paddingRight: '2rem', height: '38px', fontSize: '0.85rem' }}
                  placeholder="Tìm theo Mã vé THNH, Tên, hoặc SĐT..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    style={{ position: 'absolute', right: '0.5rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                    onClick={() => setSearchQuery('')}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Chuyển đổi chế độ xem: Cụm gom món vs Danh sách */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{ display: 'flex', background: 'var(--box-secondary-bg)', padding: '0.2rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--card-border)' }}>
                  <button
                    type="button"
                    className={`admin-filter-btn ${viewMode === 'clusters' ? 'active' : ''}`}
                    style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                    onClick={() => setViewMode('clusters')}
                    title="Gom các đơn chờ thành từng cụm từ 5-10 khách để báo quán"
                  >
                    <Layers size={13} style={{ display: 'inline', marginRight: 4 }} />
                    Cụm Báo Quán ({pendingOrders.length} chờ)
                  </button>
                  <button
                    type="button"
                    className={`admin-filter-btn ${viewMode === 'list' ? 'active' : ''}`}
                    style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                    onClick={() => setViewMode('list')}
                    title="Xem chi tiết từng đơn hàng riêng biệt"
                  >
                    <List size={13} style={{ display: 'inline', marginRight: 4 }} />
                    Tất cả đơn ({filteredOrders.length})
                  </button>
                </div>

                {/* Tùy chỉnh kích thước cụm (5, 8, 10 khách) */}
                {viewMode === 'clusters' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    <span>Cụm:</span>
                    {[5, 8, 10].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        className={`admin-filter-btn ${clusterSize === sz ? 'active' : ''}`}
                        style={{ padding: '0.2rem 0.45rem', fontSize: '0.75rem' }}
                        onClick={() => setClusterSize(sz)}
                      >
                        {sz} khách
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* CHẾ ĐỘ XEM 1: CÁC CỤM BÁO QUÁN (5-10 KHÁCH / CỤM) */}
            {viewMode === 'clusters' && !searchQuery && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <Layers size={17} style={{ color: 'var(--accent-gold)' }} />
                    <span style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      Các Cụm Chờ Báo Quán ({pendingOrders.length} khách đang đợi • {pendingClusters.length} cụm)
                    </span>
                  </div>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Cứ 5-10 khách gom thành 1 cụm để đọc số lượng cho quầy pha chế
                  </span>
                </div>

                {pendingClusters.length === 0 ? (
                  <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem', background: 'var(--box-secondary-bg)', borderRadius: 'var(--radius-md)' }}>
                    <Coffee size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
                    <p style={{ margin: 0 }}>Hiện không có đơn nào đang chờ báo quán.</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {pendingClusters.map((cluster) => {
                      return (
                        <div
                          key={cluster.id}
                          style={{
                            background: 'var(--box-secondary-bg)',
                            border: '1.5px solid var(--accent-gold)',
                            borderRadius: 'var(--radius-md)',
                            padding: '1rem',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.06)'
                          }}
                        >
                          {/* Tiêu đề cụm */}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', borderBottom: '1px solid var(--card-border)', paddingBottom: '0.65rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                              <span style={{ background: 'var(--primary)', color: '#ffffff', fontWeight: 800, fontSize: '0.85rem', padding: '0.25rem 0.65rem', borderRadius: 'var(--radius-sm)' }}>
                                CỤM #{cluster.clusterNumber}
                              </span>
                              <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>
                                {cluster.totalGuests} khách • {cluster.totalCups} ly nước
                              </strong>
                              {cluster.isFull && (
                                <span style={{ fontSize: '0.72rem', background: 'rgba(34,197,94,0.15)', color: '#16a34a', fontWeight: 700, padding: '0.15rem 0.4rem', borderRadius: 'var(--radius-sm)' }}>
                                  ✓ Đủ cụm {clusterSize} khách
                                </span>
                              )}
                            </div>

                            {/* Nút hành động báo toàn bộ cụm */}
                            <button
                              type="button"
                              className="admin-btn-action prepare"
                              style={{ fontSize: '0.85rem', padding: '0.45rem 1rem' }}
                              disabled={batchLoading}
                              onClick={() => handleClusterUpdateStatus(cluster, 'preparing')}
                              title="Báo quầy pha chế làm toàn bộ cụm này"
                            >
                              <Coffee size={14} />
                              <span>Báo Quán Cụm #{cluster.clusterNumber} ({cluster.totalCups} ly)</span>
                            </button>
                          </div>

                          {/* Tóm tắt các món trong cụm */}
                          <div style={{ margin: '0.75rem 0', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                            {Object.entries(cluster.drinkCounts).map(([drinkName, count]) => {
                              const meta = getDrinkVisualMeta(drinkName);
                              return (
                                <span key={drinkName} className={`drink-item-badge ${meta.className}`} style={{ padding: '0.3rem 0.65rem', fontSize: '0.85rem', fontWeight: 700 }}>
                                  <span>{meta.icon}</span>
                                  <span>{drinkName}: <strong>{count} ly</strong></span>
                                </span>
                              );
                            })}
                          </div>

                          {/* Danh sách các khách trong cụm */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.5rem' }}>
                            {cluster.orders.map((ord, idx) => {
                              const timeStr = ord.created_at
                                ? new Date(ord.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                                : '';
                              return (
                                <div
                                  key={ord.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: '0.5rem',
                                    padding: '0.45rem 0.75rem',
                                    background: 'var(--card-bg)',
                                    borderRadius: 'var(--radius-sm)',
                                    border: '1px solid var(--card-border)',
                                    fontSize: '0.85rem'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>#{idx + 1}</span>
                                    <code className="admin-order-group-code">{ord.group_id || 'THNH-GUEST'}</code>
                                    <strong style={{ color: 'var(--text-main)' }}>
                                      {ord.customer_name || ord.payment?.buyer_name || 'Khách'}
                                    </strong>
                                    {(ord.customer_phone || ord.payment?.buyer_phone) && (
                                      <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                                        • {ord.customer_phone || ord.payment?.buyer_phone}
                                      </span>
                                    )}
                                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                                      ({timeStr})
                                    </span>
                                  </div>

                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                    {Array.isArray(ord.items) &&
                                      ord.items.map((it, itIdx) => (
                                        <span key={itIdx} style={{ fontSize: '0.8rem', background: 'var(--tag-bg)', padding: '0.15rem 0.4rem', borderRadius: 'var(--radius-sm)' }}>
                                          {it.drink_name} ({it.sugar || '100%'}, {it.ice || 'Đá'})
                                          {it.note && <span style={{ color: 'var(--primary)' }}> [{it.note}]</span>}
                                        </span>
                                      ))}
                                    <button
                                      type="button"
                                      className="admin-btn-action prepare"
                                      style={{ fontSize: '0.72rem', padding: '0.2rem 0.45rem' }}
                                      onClick={() => handleUpdateStatus(ord.id, 'preparing')}
                                      title="Báo riêng đơn này"
                                    >
                                      Báo lẻ
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* CHẾ ĐỘ XEM 2: DANH SÁCH TẤT CẢ ĐƠN / TÌM KIẾM */}
            {(viewMode === 'list' || searchQuery) && (
              <>
                {/* Bộ lọc trạng thái */}
                <div className="admin-table-filters" style={{ marginBottom: '0.85rem' }}>
                  <button
                    type="button"
                    className={`admin-filter-btn ${statusFilter === 'active' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('active')}
                  >
                    🔥 Cần phục vụ ({regularOrders.filter((o) => o.status === 'pending' || o.status === 'preparing').length})
                  </button>
                  <button
                    type="button"
                    className={`admin-filter-btn ${statusFilter === 'pending' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('pending')}
                  >
                    ☕ Chờ báo quán ({regularOrders.filter((o) => o.status === 'pending').length})
                  </button>
                  <button
                    type="button"
                    className={`admin-filter-btn ${statusFilter === 'preparing' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('preparing')}
                  >
                    🍵 Đang pha ({regularOrders.filter((o) => o.status === 'preparing').length})
                  </button>
                  <button
                    type="button"
                    className={`admin-filter-btn ${statusFilter === 'delivered' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('delivered')}
                  >
                    ✓ Đã giao ({regularOrders.filter((o) => o.status === 'delivered').length})
                  </button>
                  <button
                    type="button"
                    className={`admin-filter-btn ${statusFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('all')}
                  >
                    Tất cả ({regularOrders.length})
                  </button>
                  <button
                    type="button"
                    className={`admin-filter-btn ${statusFilter === 'cancelled' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('cancelled')}
                  >
                    Đã hủy ({regularOrders.filter((o) => o.status === 'cancelled').length})
                  </button>
                </div>

                {/* Danh sách các đơn */}
                {filteredOrders.length === 0 ? (
                  <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                    {searchQuery ? `Không tìm thấy đơn nào khớp với "${searchQuery}".` : 'Không có đơn hàng nào trong mục này.'}
                  </div>
                ) : (
                  <div className="admin-orders-list">
                    {filteredOrders.map((ord) => {
                      const createdAt = ord.created_at
                        ? new Date(ord.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                        : '';

                      return (
                        <div key={ord.id} className="admin-order-row">
                          <div className="admin-order-main">
                            <div className="admin-order-card-top-row">
                              {/* HUY HIỆU MÃ VÉ GROUP_ID TO RÕ */}
                              <div
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: '0.4rem 0.75rem',
                                  background: 'linear-gradient(135deg, #c2410c 0%, #b45309 100%)',
                                  color: '#ffffff',
                                  borderRadius: 'var(--radius-sm)',
                                  minWidth: '110px'
                                }}
                              >
                                <span style={{ fontSize: '0.62rem', fontWeight: 800, letterSpacing: '0.06em', opacity: 0.9 }}>
                                  MÃ VÉ
                                </span>
                                <span style={{ fontSize: '0.95rem', fontWeight: 800, fontFamily: 'monospace' }}>
                                  {ord.group_id ? ord.group_id.slice(-9) : 'GUEST'}
                                </span>
                              </div>

                              <div className="admin-order-customer-details">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>
                                    {ord.customer_name || ord.payment?.buyer_name || 'Khách tại quầy'}
                                  </strong>
                                  {(ord.customer_phone || ord.payment?.buyer_phone) && (
                                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                      • {ord.customer_phone || ord.payment?.buyer_phone}
                                    </span>
                                  )}
                                  {ord.group_id && (
                                    <code className="admin-order-group-code">{ord.group_id}</code>
                                  )}
                                  <span className="admin-order-time">{createdAt}</span>
                                </div>
                              </div>
                            </div>

                            {/* Chi tiết từng ly trong đơn */}
                            {Array.isArray(ord.items) && ord.items.length > 0 && (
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
                            )}
                          </div>

                          {/* Nút thao tác chuyển trạng thái */}
                          <div className="admin-order-actions">
                            {/* 1. NÚT CHUYỂN SANG ĐANG BÁO QUÁN */}
                            {ord.status !== 'cancelled' &&
                              (ord.status === 'preparing' ? (
                                <span className="admin-status-preparing-badge">
                                  <Coffee size={14} />
                                  Đang pha
                                </span>
                              ) : ord.status !== 'delivered' && (
                                <button
                                  type="button"
                                  className="admin-btn-action prepare"
                                  title="Chuyển trạng thái sang Đang pha chế"
                                  disabled={updatingId === ord.id}
                                  onClick={() => handleUpdateStatus(ord.id, 'preparing')}
                                >
                                  {updatingId === ord.id ? (
                                    <Loader2 size={13} className="lookup-spin" />
                                  ) : (
                                    <Coffee size={13} />
                                  )}
                                  <span>Báo quán</span>
                                </button>
                              ))}

                            {/* 2. NÚT ĐÃ GIAO NƯỚC (HOÀN THÀNH) */}
                            {ord.status !== 'cancelled' &&
                              (ord.status === 'delivered' ? (
                                <span className="admin-status-delivered-badge">
                                  <CheckCircle2 size={14} />
                                  Đã giao nước
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="admin-btn-action deliver-and-collect-btn"
                                  title="Xác nhận đã giao nước cho khách"
                                  disabled={updatingId === ord.id}
                                  onClick={() => handleUpdateStatus(ord.id, 'delivered')}
                                >
                                  {updatingId === ord.id ? (
                                    <Loader2 size={14} className="lookup-spin" />
                                  ) : (
                                    <Check size={16} strokeWidth={2.6} />
                                  )}
                                  <span>ĐÃ GIAO NƯỚC</span>
                                </button>
                              ))}

                            {/* 3. NÚT HOÀN TÁC VỀ CHỜ XỬ LÝ */}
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

                            {/* 5. NÚT XÓA ĐƠN ĐÃ HỦY */}
                            {ord.status === 'cancelled' && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <button
                                  type="button"
                                  className="admin-btn-action prepare"
                                  style={{ fontSize: '0.76rem', padding: '0.35rem 0.55rem' }}
                                  title="Khôi phục lại đơn"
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
              </>
            )}
          </div>
        </>
      )}

      {/* =========================================================================
          TAB 2: QUẢN LÝ BẬT/TẮT MÓN
         ========================================================================= */}
      {activeTab === 'menu' && (
        <div className="drink-card-panel">
          <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
            Quản lý tình trạng đồ uống tại sự kiện
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
            Nếu quán thông báo hết món nào, bạn hãy gạt tắt món đó để khách không thể đặt trên app.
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
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                      {drink.description}
                    </div>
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

      {/* =========================================================================
          TAB 3: MÃ QR ORDER DUY NHẤT (STAND-ALONE STANDEE)
         ========================================================================= */}
      {activeTab === 'qr' && (
        <div className="drink-card-panel">
          <div className="qr-header-bar qr-no-print" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                Mã QR Gọi Nước Duy Nhất (Standee Sự Kiện)
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.2rem 0 0' }}>
                Không cần in 20 mã riêng cho 20 bàn nữa. Chỉ cần in 1 mẫu standee này đặt tại bàn hoặc quầy bar.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              {/* Nút copy link */}
              <button
                type="button"
                className="drink-btn-secondary"
                style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem' }}
                onClick={() => {
                  navigator.clipboard.writeText(orderTargetUrl);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
              >
                {copiedLink ? <Check size={14} color="#16a34a" /> : <Copy size={14} />}
                <span>{copiedLink ? 'Đã chép link!' : 'Chép link URL'}</span>
              </button>

              {/* Mở link trực tiếp */}
              <a
                href={orderTargetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="drink-btn-secondary"
                style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem' }}
              >
                <span>Mở trang order</span>
                <ExternalLink size={14} />
              </a>

              {/* Tải ảnh PNG */}
              {singleQrDataUrl && (
                <a
                  href={singleQrDataUrl}
                  download="QR_ToHe_GoiNuoc_Secret.png"
                  className="drink-btn-secondary"
                  style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem' }}
                >
                  <Download size={14} />
                  <span>Tải ảnh PNG</span>
                </a>
              )}

              {/* In Standee A4/A5 */}
              <button
                type="button"
                className="drink-btn-primary"
                style={{ width: 'auto', padding: '0.5rem 1.1rem', fontSize: '0.85rem' }}
                onClick={() => window.print()}
              >
                <Printer size={15} />
                <span>In Standee để bàn</span>
              </button>
            </div>
          </div>

          {/* Standee Preview Box */}
          <div style={{ display: 'flex', justifyContent: 'center', padding: '1rem 0' }}>
            <div
              className="qr-standee-card"
              style={{
                width: '100%',
                maxWidth: '420px',
                background: '#ffffff',
                border: '2px solid #b88219',
                borderRadius: '16px',
                padding: '2rem 1.5rem',
                textAlign: 'center',
                boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
                color: '#1c1510'
              }}
            >
              <img
                src="/to-he-mascot-run.webp"
                alt="Tò He"
                style={{ width: '64px', height: '64px', objectFit: 'contain', margin: '0 auto 0.5rem' }}
              />
              <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#c2410c', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Workshop Tò He Ngựa Hé
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#1c1510', margin: '0.35rem 0 0.85rem' }}>
                QUÉT MÃ GỌI NƯỚC
              </div>

              {/* Ảnh QR */}
              <div style={{ margin: '1rem auto', padding: '0.75rem', background: '#f8fafc', borderRadius: '12px', display: 'inline-block', border: '1px solid #e2e8f0' }}>
                {singleQrDataUrl ? (
                  <img
                    src={singleQrDataUrl}
                    alt="Mã QR Gọi Nước"
                    style={{ width: '240px', height: '240px', display: 'block', borderRadius: '8px' }}
                  />
                ) : (
                  <div style={{ width: '240px', height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Loader2 size={32} className="lookup-spin" style={{ color: 'var(--accent-gold)' }} />
                  </div>
                )}
              </div>

              {/* Hướng dẫn 3 bước */}
              <div style={{ textAlign: 'left', background: 'rgba(184, 130, 25, 0.08)', borderRadius: '10px', padding: '0.85rem 1rem', marginTop: '1rem', fontSize: '0.85rem', lineHeight: 1.6 }}>
                <div style={{ fontWeight: 700, color: '#b45309', marginBottom: '0.3rem' }}>
                  📌 Hướng dẫn gọi nước:
                </div>
                <div>1. Mở camera điện thoại quét mã QR ở trên</div>
                <div>2. Nhập Số điện thoại hoặc Mã vé để nhận diện vé</div>
                <div>3. Chọn món nước và nhận tại quầy bar khi có chuông báo!</div>
              </div>

              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '1rem' }}>
                Chúc bạn có trải nghiệm thật vui tại sự kiện!
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
