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
  Loader2
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import {
  fetchAdminDrinkOrders,
  updateOrderStatus,
  fetchAllDrinksAdmin,
  toggleDrinkAvailability,
  fetchAllTablesAdmin,
  computeTableSignature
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
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'preparing' | 'delivered'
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
  const handleUpdateStatus = async (orderId, newStatus) => {
    const res = await updateOrderStatus(orderId, newStatus);
    if (res.success) {
      setOrders((prev) =>
        prev.map((ord) => (ord.id === orderId ? { ...ord, status: newStatus } : ord))
      );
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

  // Danh sách đơn món thường
  const regularOrders = useMemo(() => {
    return orders.filter((ord) => !ord.is_premium);
  }, [orders]);

  // Lọc theo trạng thái
  const filteredRegularOrders = useMemo(() => {
    if (statusFilter === 'all') return regularOrders;
    return regularOrders.filter((ord) => ord.status === statusFilter);
  }, [regularOrders, statusFilter]);

  // Gom đơn tổng (Kitchen Quick Summary): Đếm tổng số ly cần pha chế của các đơn pending + preparing
  const kitchenSummary = useMemo(() => {
    const counts = {};
    let totalPendingCups = 0;

    regularOrders.forEach((ord) => {
      if (ord.status === 'pending' || ord.status === 'preparing') {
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
  }, [regularOrders]);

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
                {Object.entries(kitchenSummary.counts).map(([name, count]) => (
                  <div key={name} className="kitchen-chip">
                    <span className="kitchen-chip-name">{name}</span>
                    <span className="kitchen-chip-badge">{count}</span>
                  </div>
                ))}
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
            {/* Bộ lọc trạng thái */}
            <div className="admin-table-filters">
              <button
                type="button"
                className={`admin-filter-btn ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                Tất cả ({regularOrders.length})
              </button>
              <button
                type="button"
                className={`admin-filter-btn ${statusFilter === 'pending' ? 'active' : ''}`}
                onClick={() => setStatusFilter('pending')}
              >
                Chờ báo cơ sở ({regularOrders.filter((o) => o.status === 'pending').length})
              </button>
              <button
                type="button"
                className={`admin-filter-btn ${statusFilter === 'preparing' ? 'active' : ''}`}
                onClick={() => setStatusFilter('preparing')}
              >
                Đang pha ({regularOrders.filter((o) => o.status === 'preparing').length})
              </button>
              <button
                type="button"
                className={`admin-filter-btn ${statusFilter === 'delivered' ? 'active' : ''}`}
                onClick={() => setStatusFilter('delivered')}
              >
                Đã giao ({regularOrders.filter((o) => o.status === 'delivered').length})
              </button>
            </div>

            {/* Danh sách đơn hàng */}
            {filteredRegularOrders.length === 0 ? (
              <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                Không có đơn hàng nào trong mục này.
              </div>
            ) : (
              <div className="admin-orders-list">
                {filteredRegularOrders.map((ord) => {
                  const createdAt = ord.created_at
                    ? new Date(ord.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                    : '';

                  return (
                    <div key={ord.id} className="admin-order-row">
                      <div className="admin-order-main">
                        <div className="admin-order-table-title">
                          <span>{ord.table?.name || `Bàn ${ord.table_id}`}</span>
                          <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                            • {ord.payment?.buyer_name || 'Khách'} ({ord.group_id})
                          </span>
                          <span className="admin-order-time">{createdAt}</span>
                        </div>

                        {/* Chi tiết từng ly trong đơn */}
                        <div className="admin-order-items-detail">
                          {Array.isArray(ord.items) &&
                            ord.items.map((it, idx) => (
                              <div key={idx}>
                                <strong>🥤 {it.drink_name}</strong>
                                <span className="admin-order-customization">
                                  {' '}({it.sugar || '100%'} đường, {it.ice || 'Bình thường'})
                                </span>
                                {it.note && (
                                  <span style={{ color: 'var(--primary)', marginLeft: '0.4rem', fontSize: '0.8rem' }}>
                                    [Ghi chú: {it.note}]
                                  </span>
                                )}
                              </div>
                            ))}
                        </div>
                      </div>

                      {/* Nút thao tác nhanh 1 chạm */}
                      <div className="admin-order-actions">
                        {ord.status === 'pending' && (
                          <button
                            type="button"
                            className="admin-btn-action prepare"
                            onClick={() => handleUpdateStatus(ord.id, 'preparing')}
                          >
                            Đã báo cơ sở
                          </button>
                        )}

                        {ord.status === 'preparing' && (
                          <button
                            type="button"
                            className="admin-btn-action deliver"
                            onClick={() => handleUpdateStatus(ord.id, 'delivered')}
                          >
                            <Check size={14} />
                            Đã giao bàn
                          </button>
                        )}

                        {ord.status === 'delivered' && (
                          <span style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: 600 }}>
                            ✓ Đã hoàn tất
                          </span>
                        )}

                        {ord.status !== 'delivered' && ord.status !== 'cancelled' && (
                          <button
                            type="button"
                            className="admin-btn-action cancel"
                            onClick={() => handleUpdateStatus(ord.id, 'cancelled')}
                          >
                            Hủy
                          </button>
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
            {drinks.map((drink) => (
              <div
                key={drink.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.85rem 1rem',
                  background: 'var(--box-secondary-bg)',
                  border: '1px solid var(--card-border)',
                  borderRadius: 'var(--radius-md)'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{drink.name}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{drink.description}</div>
                </div>

                <button
                  type="button"
                  className="admin-btn-action"
                  style={{
                    background: drink.is_available ? 'rgba(54, 124, 37, 0.15)' : 'rgba(185, 28, 28, 0.15)',
                    color: drink.is_available ? 'var(--success)' : 'var(--error)',
                    border: `1px solid ${drink.is_available ? 'var(--success)' : 'var(--error)'}`,
                    padding: '0.45rem 0.95rem'
                  }}
                  onClick={() => handleToggleDrink(drink)}
                >
                  {drink.is_available ? '✓ Đang phục vụ' : '✕ Đã hết món'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: BỘ MÃ QR CHO TỪNG BÀN */}
      {activeTab === 'qr' && (
        <div className="drink-card-panel">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                Bộ mã QR Order nước theo từng bàn
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                Mỗi bàn có một mã QR kèm chữ ký số HMAC riêng biệt. Bạn có thể in ra dán lên bàn.
              </p>
            </div>

            <button
              type="button"
              className="drink-btn-primary"
              style={{ width: 'auto', padding: '0.5rem 1rem', fontSize: '0.85rem' }}
              onClick={() => window.print()}
            >
              <Printer size={15} />
              <span>In toàn bộ mã QR</span>
            </button>
          </div>

          <div className="qr-export-grid">
            {tables.map((tbl) => {
              const sig = tableSignatures[tbl.code] || '';
              const origin = typeof window !== 'undefined' ? window.location.origin : '';
              const targetUrl = `${origin}/order?table=${encodeURIComponent(tbl.code)}&sig=${encodeURIComponent(sig)}`;
              const qrBase64 = qrDataUrls[tbl.code];

              return (
                <div key={tbl.id} className="qr-table-card">
                  <div className="qr-table-name">{tbl.name}</div>
                  {qrBase64 ? (
                    <img src={qrBase64} alt={tbl.name} className="qr-table-img" />
                  ) : (
                    <div className="qr-table-img" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 140 }}>
                      <Loader2 size={24} className="lookup-spin" style={{ color: 'var(--accent-gold)' }} />
                    </div>
                  )}
                  <div className="qr-table-code">Code: {tbl.code} • sig: {sig}</div>
                  <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.35rem' }}>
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
