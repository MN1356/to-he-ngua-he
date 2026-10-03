import React, { useState, useEffect } from 'react';
import {
  Search,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Printer,
  Users,
  CreditCard,
  Calendar,
  Phone,
  Mail,
  RefreshCw,
  AlertCircle,
  Sparkles,
  Sun,
  Moon,
  ExternalLink,
  ChevronRight,
  MapPin,
  Zap,
  Download,
  Smartphone,
  Ticket,
  Loader2
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { lookupPayment, restoreFromLocalStorage, clearCachedLookup, CACHE_KEY } from './utils/lookupService';
import LookupModal from './components/LookupModal';
import './landing.css';
import './lookup.css';

// Helper định dạng tiền tệ Việt Nam
const formatVND = (amount) => {
  if (amount === undefined || amount === null || isNaN(amount)) return '0 đ';
  return Number(amount).toLocaleString('vi-VN') + ' đ';
};

// Helper định dạng ngày giờ
const formatDateTime = (dateStr) => {
  if (!dateStr) return '---';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  } catch (e) {
    return dateStr;
  }
};

export default function LookupPage({
  onGoHome,
  onGoRegister,
  theme = 'light',
  onToggleTheme
}) {
  const [lookupData, setLookupData] = useState(null);
  const [currentPhone, setCurrentPhone] = useState('');
  const [currentGroupId, setCurrentGroupId] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [loadedFromCache, setLoadedFromCache] = useState(false);
  const [refreshToast, setRefreshToast] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [lookupPayTab, setLookupPayTab] = useState('default');
  const [payosData, setPayosData] = useState(() => {
    try {
      const saved = localStorage.getItem('tohe_pending_order');
      if (saved) {
        const p = JSON.parse(saved);
        if (p?.payosPaymentData) return p.payosPaymentData;
      }
    } catch (e) {}
    return null;
  });
  const [payosCheckoutUrl, setPayosCheckoutUrl] = useState(() => {
    try {
      const saved = localStorage.getItem('tohe_pending_order');
      if (saved) {
        const p = JSON.parse(saved);
        if (p?.payosCheckoutUrl) return p.payosCheckoutUrl;
      }
    } catch (e) {}
    return '';
  });
  const [payosLoading, setPayosLoading] = useState(false);

  const handleCopyField = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(String(text)).then(() => {
      setCopiedField(fieldName);
      setTimeout(() => setCopiedField(''), 2000);
    });
  };

  const [downloadingQr, setDownloadingQr] = useState(false);
  const handleDownloadQr = async (imageUrl, codeName) => {
    if (!imageUrl) return;
    try {
      setDownloadingQr(true);
      const res = await fetch(imageUrl);
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `QR-ToHe-${codeName || 'ThanhToan'}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
    } catch (e) {
      window.open(imageUrl, '_blank');
    } finally {
      setTimeout(() => setDownloadingQr(false), 600);
    }
  };

  // Cập nhật tiêu đề trang
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Tra Cứu Thông Tin Vé & Thanh Toán | Tò He Ngựa Hé';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return () => {
      document.title = prevTitle || 'Workshop Tò He Ngựa Hé';
    };
  }, []);

  // Khôi phục dữ liệu từ localStorage hoặc URL search params khi vừa mở trang
  useEffect(() => {
    // 1. Kiểm tra tham số trên URL (?phone=...&groupId=...)
    const params = new URLSearchParams(window.location.search);
    const urlPhone = params.get('phone') || '';
    const urlGroupId = params.get('groupId') || params.get('group_id') || params.get('code') || '';

    if (urlPhone && urlGroupId) {
      setCurrentPhone(urlPhone);
      setCurrentGroupId(urlGroupId);
      handleTriggerLookup(urlPhone, urlGroupId, false);
      return;
    }

    // 2. Khôi phục từ localStorage (Hàm restoreFromLocalStorage như yêu cầu)
    const cachedData = restoreFromLocalStorage();
    if (cachedData) {
      try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.phone) setCurrentPhone(parsed.phone);
          if (parsed.group_id) setCurrentGroupId(parsed.group_id);
        }
      } catch (e) {}
      setLookupData(cachedData?.data || cachedData);
      setLoadedFromCache(true);
    } else {
      // Nếu chưa có dữ liệu nào, tự động mở modal tra cứu để người dùng nhập
      setShowSearchModal(true);
    }
  }, []);

  // Kích hoạt gọi hàm tra cứu
  const handleTriggerLookup = async (phoneToLookup, groupToLookup, showFeedback = true) => {
    try {
      setIsRefreshing(true);
      const res = await lookupPayment(phoneToLookup, groupToLookup, {
        onError: (err) => {
          if (showFeedback) {
            setRefreshToast(err || 'Số điện thoại hoặc mã tra cứu không chính xác.');
            setTimeout(() => setRefreshToast(''), 4000);
          }
        }
      });

      if (res) {
        setLookupData(res?.data || res);
        setCurrentPhone(phoneToLookup);
        setCurrentGroupId(groupToLookup);
        setLoadedFromCache(false);
        if (showFeedback) {
          setRefreshToast('Đã cập nhật dữ liệu mới nhất thành công!');
          setTimeout(() => setRefreshToast(''), 3000);
        }
      }
    } catch (err) {
      console.error('Lỗi khi tra cứu lại:', err);
      if (showFeedback) {
        setRefreshToast('Số điện thoại hoặc mã tra cứu không chính xác.');
        setTimeout(() => setRefreshToast(''), 4000);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  // Sao chép mã tra cứu
  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    });
  };

  // In vé xác nhận (Giao diện web giữ nguyên Dark Mode, chỉ có bản in tự động chuyển sang chế độ sáng rõ nét)
  const handlePrint = () => {
    window.print();
  };

  // Xóa bộ nhớ đệm
  const handleClearCache = () => {
    clearCachedLookup();
    setLookupData(null);
    setLoadedFromCache(false);
    setShowSearchModal(true);
  };

  // Phân tích dữ liệu trả về từ RPC lookup_payment:
  // RPC trả về object gồm: { id, group_id, buyer_name, buyer_phone, amount, paid, plan, created_at, registrations }
  const parseDataDetails = () => {
    if (!lookupData) return null;
    const root = lookupData.data || lookupData;

    let payment = {};
    let participants = [];
    let plan = root.plan || null;

    // Trường hợp 1: Dữ liệu dạng object có payment và participants/registrations
    if (root.payment) {
      payment = root.payment;
      participants = root.participants || root.registrations || root.members || [];
      if (!plan && root.payment.plan) {
        plan = root.payment.plan;
      }
    } else if (Array.isArray(root)) {
      // Trường hợp 2: Dữ liệu là mảng các dòng
      participants = root;
      if (root.length > 0) {
        payment = root[0];
        if (!plan && root[0].plan) plan = root[0].plan;
      }
    } else {
      // Trường hợp 3: Flat object
      payment = root;
      if (root.participants && Array.isArray(root.participants)) {
        participants = root.participants;
      } else if (root.registrations && Array.isArray(root.registrations)) {
        participants = root.registrations;
      } else {
        participants = [root];
      }
      if (!plan && root.plan) {
        plan = root.plan;
      }
    }

    // Trích xuất các trường thông tin chuẩn
    const isPaid = Boolean(
      payment.paid === true ||
      payment.paid === 'true' ||
      payment.status === 'paid' ||
      payment.status === 'success' ||
      root.paid === true
    );

    const code =
      payment.group_id ||
      payment.order_code ||
      payment.orderCode ||
      currentGroupId ||
      'THNH-XXXX-XXXX';

    const buyerName =
      payment.buyer_name ||
      payment.name ||
      payment.customer_name ||
      (participants[0] && participants[0].name) ||
      'Khách hàng';

    const buyerPhone =
      payment.buyer_phone ||
      payment.phone ||
      (participants[0] && participants[0].phone) ||
      currentPhone;

    const buyerEmail =
      payment.buyer_email ||
      payment.email ||
      (participants[0] && participants[0].email) ||
      'Chưa cập nhật';

    const totalAmount =
      payment.amount !== undefined ? payment.amount :
      payment.total_amount !== undefined ? payment.total_amount :
      0;

    const createdAt = payment.created_at || payment.payment_date || payment.createdAt;

    const basePeople = Number(plan?.people) || 1;
    const registeredCount = Array.isArray(participants) ? participants.length : 0;
    const ticketCount = registeredCount > 0 ? registeredCount : (root.quantity ? root.quantity * basePeople : basePeople);
    const packageCount = Math.max(1, Math.round(ticketCount / basePeople));

    return {
      isPaid,
      code,
      buyerName,
      buyerPhone,
      buyerEmail,
      totalAmount,
      createdAt,
      plan,
      participants,
      basePeople,
      ticketCount,
      packageCount,
      participantCount: registeredCount,
      quantity: packageCount
    };
  };

  const parsed = parseDataDetails();

  const hasPayosAccount = Boolean(payosData && (payosData.qrLink || payosData.accountNumber));
  const payosQrUrl = hasPayosAccount
    ? (payosData.qrLink || `https://img.vietqr.io/image/${payosData.bin || '970422'}-${payosData.accountNumber}-payos.jpg?addInfo=${encodeURIComponent(payosData.description || `TOHE ${parsed?.code || ''}`)}&amount=${payosData.amount || parsed?.totalAmount || 0}`)
    : '';

  // Đồng bộ payOS data từ pending_order nếu khớp mã đơn
  useEffect(() => {
    try {
      const saved = localStorage.getItem('tohe_pending_order');
      if (saved) {
        const p = JSON.parse(saved);
        if (p?.orderCode === parsed?.code || p?.group_id === parsed?.code) {
          if (p?.payosPaymentData) setPayosData(p.payosPaymentData);
          if (p?.payosCheckoutUrl) setPayosCheckoutUrl(p.payosCheckoutUrl);
        }
      }
    } catch (e) {}
  }, [parsed?.code]);

  // Tạo hoặc lấy link payOS nếu khách bấm sang tab payOS
  const fetchPayosLink = async () => {
    if (!parsed || parsed.isPaid || payosLoading) return;
    try {
      setPayosLoading(true);
      const numericOrderCode = Number(Date.now().toString().slice(-8) + Math.floor(100 + Math.random() * 900));
      const res = await fetch('/api/create-payment-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode: numericOrderCode,
          amount: parsed.totalAmount,
          description: `TOHE ${parsed.code}`,
          buyerName: parsed.buyerName,
          buyerPhone: parsed.buyerPhone,
          buyerEmail: parsed.buyerEmail
        })
      });
      const data = await res.json();
      if (res.ok && data) {
        setPayosData(data);
        if (data.checkoutUrl) setPayosCheckoutUrl(data.checkoutUrl);
      }
    } catch (e) {
      console.warn('Không thể tạo link payOS trên trang tra cứu:', e);
    } finally {
      setPayosLoading(false);
    }
  };

  // Tự động nạp link payOS nếu đang ở tab Tự động payOS và chưa có dữ liệu payOS
  useEffect(() => {
    if (parsed && !parsed.isPaid && !payosData && lookupPayTab === 'default') {
      fetchPayosLink();
    }
  }, [parsed?.code, parsed?.isPaid, lookupPayTab]);

  // Lắng nghe realtime & Polling dự phòng khi đơn hàng chuyển sang paid = true
  useEffect(() => {
    if (!isSupabaseConfigured || !parsed || parsed.isPaid) return;

    const targetGroupId = parsed.code || currentGroupId;
    if (!targetGroupId) return;

    let channel = null;
    let pollInterval = null;

    // 1. Supabase Realtime: Lắng nghe sự kiện UPDATE
    try {
      channel = supabase
        .channel(`lookup-realtime-${targetGroupId}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'payment',
            filter: `group_id=eq.${targetGroupId}`
          },
          (payload) => {
            if (payload?.new?.paid === true) {
              console.log('[Lookup Realtime] Đã thanh toán thành công:', payload.new);
              handleTriggerLookup(currentPhone, currentGroupId, false);
            }
          }
        )
        .subscribe();
    } catch (e) {
      console.warn('Không thể khởi tạo realtime trên trang lookup:', e);
    }

    // 2. Polling chủ động mỗi 3.5 giây kiểm tra trạng thái qua RPC check_payment_status
    pollInterval = setInterval(async () => {
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('check_payment_status', {
          p_group_id: String(targetGroupId)
        });

        if (!rpcError && rpcData?.paid === true) {
          console.log('[Lookup Poller] Đã nhận thanh toán thành công qua RPC!');
          handleTriggerLookup(currentPhone, currentGroupId, false);
          return;
        }

        if (rpcError) {
          console.warn('[Lookup Poller] Kiểm tra trạng thái thanh toán qua RPC thất bại:', rpcError?.message);
        }
      } catch (pollErr) {
        // Bỏ qua lỗi mạng chập chờn khi polling
      }
    }, 3500);

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
      if (pollInterval) {
        clearInterval(pollInterval);
      }
    };
  }, [parsed?.isPaid, parsed?.code, currentPhone, currentGroupId]);

  return (
    <div className="landing-wrapper lookup-page-wrapper">
      {/* Top Navbar */}
      <nav className="landing-navbar">
        <div className="lookup-nav-left">
          <div
            className="landing-brand"
            onClick={onGoHome}
            style={{ cursor: 'pointer' }}
            title="Về trang chủ Tò He Ngựa Hé"
          >
            <picture>
              <source srcSet="/to-he-title-horizontal.webp" type="image/webp" />
              <img
                src="/to-he-title-horizontal.png"
                alt="Tò He Ngựa Hé"
                className="landing-brand-typo"
                width="210"
                height="40"
                decoding="async"
              />
            </picture>
          </div>
        </div>

        <div className="lookup-page-nav-actions">
          <button
            type="button"
            className="btn-admin-icon btn-lookup-search-btn"
            onClick={() => setShowSearchModal(true)}
            title="Tra cứu mã khác"
            aria-label="Tra cứu mã khác"
          >
            <Search size={17} />
          </button>

          {onToggleTheme && (
            <button
              type="button"
              className="btn-admin-icon theme-toggle-btn"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
              aria-label="Chuyển đổi chế độ sáng tối"
            >
              {theme === 'dark' ? (
                <Sun size={17} className="theme-toggle-icon sun" />
              ) : (
                <Moon size={17} className="theme-toggle-icon moon" />
              )}
            </button>
          )}
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="lookup-page-main">
        {/* Breadcrumb */}
        <div className="lookup-page-breadcrumb">
          <span className="lookup-breadcrumb-link" onClick={onGoHome}>
            Trang chủ
          </span>
          <ChevronRight size={14} />
          <span>Tra cứu thông tin vé & thanh toán</span>
        </div>

        {/* Thông báo cập nhật / lỗi nếu có */}
        {refreshToast && (
          <div
            className="lookup-toast-banner"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.75rem 1.25rem',
              borderRadius: 'var(--radius-md, 12px)',
              marginBottom: '1.25rem',
              background: refreshToast.includes('chính xác')
                ? 'rgba(239, 68, 68, 0.15)'
                : 'rgba(16, 185, 129, 0.15)',
              border: `1px solid ${
                refreshToast.includes('chính xác')
                  ? 'rgba(239, 68, 68, 0.35)'
                  : 'rgba(16, 185, 129, 0.35)'
              }`,
              color: refreshToast.includes('chính xác') ? '#ef4444' : '#10b981',
              fontSize: '0.9rem',
              fontWeight: 500
            }}
          >
            {refreshToast.includes('chính xác') ? (
              <AlertCircle size={18} />
            ) : (
              <CheckCircle2 size={18} />
            )}
            <span>{refreshToast}</span>
          </div>
        )}

        {/* Thông báo dữ liệu được khôi phục từ localStorage */}
        {loadedFromCache && parsed && (
          <div className="lookup-cached-pill-banner">
            <div>
              💡 Đang hiển thị kết quả từ bộ nhớ đệm.
            </div>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <button
                type="button"
                className="lookup-cached-clear-link"
                onClick={() => handleTriggerLookup(currentPhone, currentGroupId, true)}
                disabled={isRefreshing}
              >
                {isRefreshing ? 'Đang làm mới...' : 'Cập nhật trạng thái mới nhất'}
              </button>
              <span>•</span>
              <button
                type="button"
                className="lookup-cached-clear-link"
                onClick={handleClearCache}
              >
                Xóa bộ nhớ đệm
              </button>
            </div>
          </div>
        )}

        {/* Khi chưa có dữ liệu tra cứu */}
        {!parsed ? (
          <div className="lookup-empty-state">
            <div className="lookup-empty-icon">
              <Search size={32} />
            </div>
            <h3 className="lookup-empty-title">Chưa có thông tin tra cứu</h3>
            <p className="lookup-empty-desc">
              Vui lòng nhập Số điện thoại và Mã tra cứu được cấp khi đăng ký để kiểm tra trạng thái vé và thanh toán của bạn.
            </p>
            <button
              type="button"
              className="lookup-btn lookup-btn-primary"
              onClick={() => setShowSearchModal(true)}
            >
              <Search size={18} />
              <span>Mở bảng tra cứu ngay</span>
            </button>
          </div>
        ) : (
          <>
            {/* Status Hero Banner */}
            <div className={`lookup-status-banner ${parsed.isPaid ? 'paid' : 'unpaid'}`}>
              <div className="lookup-status-left">
                <div className="lookup-status-icon-box">
                  {parsed.isPaid ? <CheckCircle2 size={30} /> : <Clock size={30} />}
                </div>
                <div className="lookup-status-info">
                  <h1 className="lookup-status-title">
                    {parsed.isPaid ? 'Đã thanh toán' : 'Chờ thanh toán'}
                  </h1>
                  <p className="lookup-status-desc">
                    {parsed.isPaid
                      ? 'Vé workshop của bạn đã hợp lệ. Vui lòng lưu lại mã tra cứu này để check-in tại bàn lễ tân.'
                      : 'Vui lòng hoàn tất chuyển khoản theo hướng dẫn bên dưới để giữ chỗ chính thức.'}
                  </p>
                </div>
              </div>

              <div className="lookup-status-right">
                <span style={{ fontSize: '0.82rem', opacity: 0.8 }}>Mã tra cứu / Mã nhóm:</span>
                <div
                  className="lookup-code-pill"
                  onClick={() => handleCopyCode(parsed.code)}
                  title="Nhấn để sao chép mã"
                >
                  <span>{parsed.code}</span>
                  <span className="lookup-copy-btn">
                    {copiedCode ? <Check size={16} color="#10b981" /> : <Copy size={16} />}
                  </span>
                </div>
                {copiedCode && (
                  <span style={{ fontSize: '0.78rem', color: '#10b981', fontWeight: 600 }}>
                    Đã sao chép mã vào khay nhớ tạm!
                  </span>
                )}
              </div>
            </div>

            {/* 2 BẢNG THÔNG TIN: THÔNG TIN NGƯỜI MUA & THÔNG TIN ĐƠN HÀNG */}
            <div className="lookup-info-tables-grid">
              {/* BẢNG 1: THÔNG TIN NGƯỜI MUA (Họ tên, SĐT, Email) */}
              <div className="lookup-info-table-panel">
                <div className="lookup-info-table-header">
                  <Users size={18} className="lookup-table-icon" />
                  <h3 className="lookup-info-table-title">Thông tin người mua</h3>
                </div>
                <div className="lookup-info-table-body">
                  <div className="lookup-info-row">
                    <span className="lookup-info-label">
                      <Users size={14} />
                      <span>Họ và tên</span>
                    </span>
                    <span className="lookup-info-value">{parsed.buyerName}</span>
                  </div>
                  <div className="lookup-info-row">
                    <span className="lookup-info-label">
                      <Phone size={14} />
                      <span>Số điện thoại</span>
                    </span>
                    <span className="lookup-info-value">{parsed.buyerPhone}</span>
                  </div>
                  <div className="lookup-info-row">
                    <span className="lookup-info-label">
                      <Mail size={14} />
                      <span>Email liên hệ</span>
                    </span>
                    <span className="lookup-info-value" style={{ fontSize: '0.92rem' }}>
                      {parsed.buyerEmail}
                    </span>
                  </div>
                </div>
              </div>

              {/* BẢNG 2: THÔNG TIN ĐƠN HÀNG & GÓI DỊCH VỤ (Gói dịch vụ, Tổng tiền, Thời gian) */}
              <div className="lookup-info-table-panel">
                <div className="lookup-info-table-header">
                  <CreditCard size={18} className="lookup-table-icon" />
                  <h3 className="lookup-info-table-title">Thông tin đơn hàng & dịch vụ</h3>
                </div>
                <div className="lookup-info-table-body">
                  <div className="lookup-info-row">
                    <span className="lookup-info-label">
                      <Sparkles size={14} />
                      <span>Gói trải nghiệm</span>
                    </span>
                    <div className="lookup-info-value" style={{ textAlign: 'right' }}>
                      <span style={{ color: 'var(--color-primary, #b83a28)', fontWeight: 700 }}>
                        {parsed.plan?.name || 'Vé trải nghiệm'}
                      </span>
                      {(parsed.plan?.people || parsed.plan?.drink || parsed.plan?.tohe) && (
                        <div style={{ fontSize: '0.78rem', opacity: 0.8, marginTop: '2px' }}>
                          {[
                            parsed.plan.people ? `${parsed.plan.people} người` : null,
                            parsed.plan.drink ? `${parsed.plan.drink} nước` : null,
                            parsed.plan.tohe ? `${parsed.plan.tohe} tò he` : null
                          ].filter(Boolean).join(' • ')}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="lookup-info-row">
                    <span className="lookup-info-label">
                      <Ticket size={14} />
                      <span>Số lượng vé</span>
                    </span>
                    <div className="lookup-info-value" style={{ textAlign: 'right' }}>
                      <span style={{ fontWeight: 700, color: 'var(--accent-gold, #f59e0b)' }}>
                        {parsed.ticketCount} vé
                      </span>
                      {parsed.packageCount > 1 && parsed.basePeople === 1 && (
                        <span style={{ fontSize: '0.8rem', opacity: 0.85, marginLeft: '0.35rem' }}>
                          ({parsed.packageCount} vé đơn)
                        </span>
                      )}
                      {parsed.basePeople > 1 && (
                        <span style={{ fontSize: '0.8rem', opacity: 0.85, marginLeft: '0.35rem' }}>
                          (Gói {parsed.basePeople} người)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="lookup-info-row">
                    <span className="lookup-info-label">
                      <CreditCard size={14} />
                      <span>Tổng tiền thanh toán</span>
                    </span>
                    <span className="lookup-info-value amount">
                      {formatVND(parsed.totalAmount)}
                    </span>
                  </div>
                  <div className="lookup-info-row">
                    <span className="lookup-info-label">
                      <Calendar size={14} />
                      <span>Thời gian đăng ký</span>
                    </span>
                    <span className="lookup-info-value" style={{ fontSize: '0.92rem' }}>
                      {formatDateTime(parsed.createdAt)}
                    </span>
                  </div>
                  <div className="lookup-info-row">
                    <span className="lookup-info-label">
                      <MapPin size={14} />
                      <span>Địa điểm tổ chức</span>
                    </span>
                    <a
                      href="https://www.google.com/maps/search/?api=1&query=XVW2%2BVC+Bach+Mai%2C+Ha+Noi%2C+Vietnam"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lookup-info-value"
                      style={{ fontSize: '0.86rem', color: 'var(--color-primary, #b83a28)', fontWeight: 600, textAlign: 'right', textDecoration: 'underline' }}
                      title="Mở vị trí chính xác trên Google Maps"
                    >
                      Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Hướng dẫn thanh toán & Thông tin chuyển khoản nếu chưa thanh toán */}
            {!parsed.isPaid && (
              <div className="lookup-payment-guide-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                  <h3 className="lookup-guide-title" style={{ margin: 0 }}>
                    <CreditCard size={20} />
                    <span>Thông tin thanh toán & Chuyển khoản giữ chỗ</span>
                  </h3>
                  <button
                    type="button"
                    className="lookup-btn lookup-btn-primary"
                    style={{ padding: '0.45rem 0.95rem', fontSize: '0.85rem' }}
                    onClick={() => handleTriggerLookup(currentPhone, currentGroupId, true)}
                    disabled={isRefreshing}
                  >
                    <RefreshCw size={14} className={isRefreshing ? 'lookup-spin' : ''} />
                    <span>{isRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra lại trạng thái'}</span>
                  </button>
                </div>

                {/* Tab chuyển đổi giữa Tự động payOS & Chuyển khoản thủ công */}
                <div
                  style={{
                    display: 'flex',
                    background: 'var(--box-secondary-bg)',
                    padding: '4px',
                    borderRadius: 'var(--radius-md, 12px)',
                    marginBottom: '1.5rem',
                    border: '1px solid var(--card-border)'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setLookupPayTab('default');
                      if (!payosData) fetchPayosLink();
                    }}
                    style={{
                      flex: 1,
                      padding: '0.65rem 1rem',
                      borderRadius: 'var(--radius-sm, 8px)',
                      border: 'none',
                      background: lookupPayTab === 'default' ? 'var(--accent-gold)' : 'transparent',
                      color: lookupPayTab === 'default' ? '#ffffff' : 'var(--text-muted)',
                      fontWeight: lookupPayTab === 'default' ? 700 : 500,
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem'
                    }}
                  >
                    <Zap size={16} />
                    <span>Tự động payOS</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLookupPayTab('manual')}
                    style={{
                      flex: 1,
                      padding: '0.65rem 1rem',
                      borderRadius: 'var(--radius-sm, 8px)',
                      border: 'none',
                      background: lookupPayTab === 'manual' ? 'var(--accent-gold)' : 'transparent',
                      color: lookupPayTab === 'manual' ? '#ffffff' : 'var(--text-muted)',
                      fontWeight: lookupPayTab === 'manual' ? 700 : 500,
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem'
                    }}
                  >
                    <CreditCard size={16} />
                    <span>Chuyển khoản thủ công</span>
                  </button>
                </div>

                {/* ================= TAB 1: TỰ ĐỘNG PAYOS ================= */}
                {lookupPayTab === 'default' && (
                  <div>
                    {payosLoading && !payosData && (
                      <div className="payos-loading-state" style={{ marginBottom: '1.25rem' }}>
                        <div className="payos-spinner" />
                        <span>Đang khởi tạo mã thanh toán payOS, vui lòng đợi trong giây lát...</span>
                      </div>
                    )}

                    <div className="payOS-wrapper">
                      {/* VietQR Code Box */}
                      <div className="qr-box">
                        {hasPayosAccount ? (
                          <>
                            <div className="qr-image-frame">
                              <div className="qr-scan-line" />
                              <img
                                src={payosQrUrl}
                                alt="VietQR Chuyển khoản payOS"
                                className="qr-img"
                                loading="lazy"
                                decoding="async"
                                width="260"
                                height="260"
                              />
                            </div>
                            <div className="qr-instruction">
                              Quét mã QR bằng App Ngân hàng bất kỳ hoặc Ví MoMo/ZaloPay để thanh toán tự động
                            </div>
                          </>
                        ) : (
                          <div
                            className="qr-image-frame qr-loading-frame"
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '260px',
                              padding: '1.75rem 1.25rem',
                              background: 'rgba(0, 0, 0, 0.04)',
                              borderRadius: 'var(--radius-md, 12px)',
                              border: '1px dashed var(--card-border, #ddd)',
                              gap: '0.85rem'
                            }}
                          >
                            <Loader2 size={38} className="lookup-spin" style={{ color: 'var(--accent-gold)' }} />
                            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-main)', textAlign: 'center' }}>
                              {payosLoading ? 'Đang kết nối cổng payOS...' : 'Đang nạp thông tin thanh toán...'}
                            </div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', maxWidth: '240px', lineHeight: 1.45 }}>
                              {payosLoading
                                ? 'Hệ thống đang khởi tạo mã QR thanh toán động cho đơn của bạn'
                                : 'Vui lòng bấm nút bên dưới để thử lại hoặc chuyển sang tab Chuyển khoản thủ công'}
                            </div>
                            {!payosLoading && (
                              <button
                                type="button"
                                className="lookup-btn lookup-btn-primary"
                                style={{ fontSize: '0.82rem', padding: '0.45rem 0.95rem', marginTop: '0.25rem' }}
                                onClick={fetchPayosLink}
                              >
                                <RefreshCw size={13} />
                                <span>Thử tải lại mã QR</span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* Nút hành động tối ưu cho điện thoại */}
                        <div className="qr-mobile-actions">
                          {hasPayosAccount && (
                            <button
                              type="button"
                              className="btn-qr-action btn-download-qr"
                              onClick={() => handleDownloadQr(payosQrUrl, parsed.code)}
                              disabled={downloadingQr}
                            >
                              <Download size={14} />
                              <span>{downloadingQr ? 'Đang lưu ảnh...' : 'Tải mã QR về máy'}</span>
                            </button>
                          )}

                          {payosCheckoutUrl && (
                            <a
                              href={payosCheckoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-qr-action btn-open-banking"
                            >
                              <Smartphone size={14} />
                              <span>Mở App Ngân hàng</span>
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>

                        {hasPayosAccount && (
                          <div className="qr-mobile-hint">
                            💡 <strong>Mẹo trên điện thoại:</strong> Bạn có thể bấm <em>Tải mã QR</em> để lưu vào máy, sau đó mở app ngân hàng chọn <em>Quét QR từ ảnh</em> để thanh toán ngay.
                          </div>
                        )}
                      </div>

                      {/* PayOS Details */}
                      <div className="bank-detail-card">
                        <h4
                          style={{
                            fontSize: '1.05rem',
                            fontWeight: '700',
                            marginBottom: '1rem',
                            color: 'var(--text-main)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem'
                          }}
                        >
                          <Zap size={18} style={{ color: 'var(--accent-gold)' }} />
                          <span>Thanh toán tự động qua payOS</span>
                        </h4>

                        <div className="bank-item-row">
                          <span className="bank-item-label">Cổng thanh toán:</span>
                          <span className="bank-item-val">payOS (VietQR liên ngân hàng)</span>
                        </div>

                        <div className="bank-item-row">
                          <span className="bank-item-label">Số tiền:</span>
                          <div className="bank-item-val-group">
                            <span className="bank-item-val" style={{ color: 'var(--accent-gold)', fontSize: '1.1rem' }}>
                              {formatVND(parsed.totalAmount)}
                            </span>
                            <button
                              type="button"
                              className="btn-copy-chip"
                              onClick={() => handleCopyField(String(parsed.totalAmount), 'amount_payos')}
                            >
                              <Copy size={12} />
                              <span>{copiedField === 'amount_payos' ? 'Đã chép' : 'Sao chép'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="bank-item-row">
                          <span className="bank-item-label">Nội dung CK:</span>
                          <div className="bank-item-val-group">
                            <span className="bank-item-val" style={{ color: 'var(--accent-gold)', letterSpacing: '0.05em' }}>
                              {payosData?.description || `TOHE ${parsed.code}`}
                            </span>
                            <button
                              type="button"
                              className="btn-copy-chip"
                              onClick={() => handleCopyField(payosData?.description || `TOHE ${parsed.code}`, 'content_payos')}
                            >
                              <Copy size={12} />
                              <span>{copiedField === 'content_payos' ? 'Đã chép' : 'Sao chép'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="payOS-tip-box" style={{ marginTop: '1rem' }}>
                           Vui lòng giữ nguyên <strong>số tiền và nội dung chuyển khoản</strong> để hệ thống tự động xác nhận thanh toán, vui lòng không thay đổi thông tin này.
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 2: CHUYỂN KHOẢN THỦ CÔNG ================= */}
                {lookupPayTab === 'manual' && (
                  <div className="payOS-wrapper">
                    {/* VietQR Code Box */}
                    <div className="qr-box">
                      <div className="qr-image-frame">
                        <div className="qr-scan-line" />
                        <img
                          src={`https://img.vietqr.io/image/MB-0349081365-compact2.png?amount=${parsed.totalAmount}&addInfo=${encodeURIComponent(parsed.code || '')}&accountName=${encodeURIComponent('TRAN THI OANH')}`}
                          alt="VietQR Chuyển khoản Thủ Công"
                          className="qr-img"
                          loading="lazy"
                          decoding="async"
                          width="260"
                          height="260"
                        />
                      </div>
                      <div className="qr-instruction">
                        Quét mã QR bằng App Ngân hàng bất kỳ để chuyển khoản trực tiếp
                      </div>

                      {/* Nút tải mã QR trên mobile */}
                      <div className="qr-mobile-actions">
                        <button
                          type="button"
                          className="btn-qr-action btn-download-qr"
                          onClick={() =>
                            handleDownloadQr(
                              `https://img.vietqr.io/image/MB-0349081365-compact2.png?amount=${parsed.totalAmount}&addInfo=${encodeURIComponent(parsed.code || '')}&accountName=${encodeURIComponent('TRAN THI OANH')}`,
                              parsed.code
                            )
                          }
                          disabled={downloadingQr}
                        >
                          <Download size={14} />
                          <span>{downloadingQr ? 'Đang lưu ảnh...' : 'Tải mã QR về máy'}</span>
                        </button>
                      </div>

                      <div className="qr-mobile-hint">
                        💡 <strong>Mẹo trên điện thoại:</strong> Tải mã QR về máy và mở app ngân hàng quét từ thư viện ảnh để không cần nhập thông tin thủ công.
                      </div>
                    </div>

                    {/* Bank Transfer Details Table */}
                    <div className="bank-detail-card">
                      <h4
                        style={{
                          fontSize: '1.05rem',
                          fontWeight: '700',
                          marginBottom: '1rem',
                          color: 'var(--text-main)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem'
                        }}
                      >
                        <CreditCard size={18} style={{ color: 'var(--accent-gold)' }} />
                        <span>Thông tin tài khoản nhận chuyển khoản</span>
                      </h4>

                      <div className="bank-item-row">
                        <span className="bank-item-label">Ngân hàng:</span>
                        <span className="bank-item-val">MB Bank (Ngân hàng TMCP Quân Đội)</span>
                      </div>

                      <div className="bank-item-row">
                        <span className="bank-item-label">Chủ tài khoản:</span>
                        <span className="bank-item-val">TRAN THI OANH</span>
                      </div>

                      <div className="bank-item-row">
                        <span className="bank-item-label">Số tài khoản:</span>
                        <div className="bank-item-val-group">
                          <span className="bank-item-val">0349081365</span>
                          <button
                            type="button"
                            className="btn-copy-chip"
                            onClick={() => handleCopyField('0349081365', 'account_manual')}
                          >
                            <Copy size={12} />
                            <span>{copiedField === 'account_manual' ? 'Đã chép' : 'Sao chép'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="bank-item-row">
                        <span className="bank-item-label">Số tiền:</span>
                        <div className="bank-item-val-group">
                          <span className="bank-item-val" style={{ color: 'var(--accent-gold)', fontSize: '1.1rem' }}>
                            {formatVND(parsed.totalAmount)}
                          </span>
                          <button
                            type="button"
                            className="btn-copy-chip"
                            onClick={() => handleCopyField(String(parsed.totalAmount), 'amount_manual')}
                          >
                            <Copy size={12} />
                            <span>{copiedField === 'amount_manual' ? 'Đã chép' : 'Sao chép'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="bank-item-row">
                        <span className="bank-item-label">Nội dung CK:</span>
                        <div className="bank-item-val-group">
                          <span className="bank-item-val" style={{ color: 'var(--accent-gold)', letterSpacing: '0.05em' }}>
                            {parsed.code}
                          </span>
                          <button
                            type="button"
                            className="btn-copy-chip"
                            onClick={() => handleCopyField(parsed.code, 'content_manual')}
                          >
                            <Copy size={12} />
                            <span>{copiedField === 'content_manual' ? 'Đã chép' : 'Sao chép'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="payOS-tip-box" style={{ marginTop: '1rem' }}>
                        📌 <strong>Lưu ý:</strong> Vui lòng chuyển khoản đúng số tiền và nội dung chuyển khoản là <strong style={{ color: 'var(--accent-gold)' }}>{parsed.code}</strong>. Sau khi chuyển, bạn bấm nút <strong>"Kiểm tra lại trạng thái"</strong> ở trên để hệ thống cập nhật.
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* BẢNG TRA CỨU THÔNG TIN: Danh sách người tham gia */}
            <div className="lookup-table-card">
              <div className="lookup-table-header">
                <div className="lookup-table-title-group">
                  <Sparkles size={20} className="lookup-table-icon" />
                  <h2 className="lookup-table-title">Danh sách người tham gia</h2>
                </div>
                <span className="lookup-participant-count-badge">
                  {parsed.participants.length} người
                </span>
              </div>

              {/* 1. Màn hình Desktop: Bảng danh sách truyền thống */}
              <div className="lookup-table-responsive lookup-desktop-only">
                <table className="lookup-table">
                  <thead>
                    <tr>
                      <th style={{ width: '50px', textAlign: 'center' }}>STT</th>
                      <th>Họ và tên</th>
                      <th>Số điện thoại</th>
                      <th>Email</th>
                      <th style={{ textAlign: 'center', minWidth: '130px' }}>Tình trạng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.participants.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: '2rem' }}>
                          Không có thông tin chi tiết người tham gia.
                        </td>
                      </tr>
                    ) : (
                      parsed.participants.map((person, idx) => {
                        const personName = person.name || person.buyer_name || parsed.buyerName || '---';
                        const personPhone = person.phone || person.buyer_phone || parsed.buyerPhone || '---';
                        const personEmail = person.email || person.buyer_email || parsed.buyerEmail || '---';
                        const isCheckedIn = Boolean(person.checked_in || person.checkedIn);

                        return (
                          <tr key={person.id || idx}>
                            <td style={{ textAlign: 'center', fontWeight: 600, opacity: 0.7 }}>
                              {idx + 1}
                            </td>
                            <td style={{ fontWeight: 600 }}>{personName}</td>
                            <td>{personPhone}</td>
                            <td>{personEmail}</td>
                            <td style={{ textAlign: 'center' }}>
                              {isCheckedIn ? (
                                <div>
                                  <span className="lookup-table-checkin-badge checked-in">
                                    <CheckCircle2 size={13} />
                                    <span>Đã Check-in</span>
                                  </span>
                                  {person.checkin_time && (
                                    <div style={{ fontSize: '0.72rem', opacity: 0.75, marginTop: '2px' }}>
                                      {formatDateTime(person.checkin_time)}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="lookup-table-checkin-badge pending">
                                  <span>{parsed.isPaid ? 'Sẵn sàng tham gia' : 'Chờ thanh toán'}</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* 2. Màn hình Điện thoại (Mobile): Dạng thẻ Card (tham khảo style trang Registration) */}
              <div className="lookup-members-mobile-list lookup-mobile-only">
                {parsed.participants.length === 0 ? (
                  <div className="members-empty-card" style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    Không có thông tin chi tiết người tham gia.
                  </div>
                ) : (
                  parsed.participants.map((person, idx) => {
                    const personName = person.name || person.buyer_name || parsed.buyerName || '---';
                    const personPhone = person.phone || person.buyer_phone || parsed.buyerPhone || '---';
                    const personEmail = person.email || person.buyer_email || parsed.buyerEmail || '---';
                    const isCheckedIn = Boolean(person.checked_in || person.checkedIn);
                    const isBuyerRow = Boolean(
                      (person.name && parsed.buyerName && person.name.trim().toLowerCase() === parsed.buyerName.trim().toLowerCase()) ||
                      (person.phone && parsed.buyerPhone && person.phone.replace(/\D/g, '') === parsed.buyerPhone.replace(/\D/g, '')) ||
                      idx === 0
                    );

                    return (
                      <div key={person.id || idx} className="lookup-info-table-panel member-lookup-card">
                        <div className="lookup-info-table-header member-card-header">
                          <div className="member-card-header-left">
                            <Users size={17} className="lookup-table-icon" />
                            <h4 className="lookup-info-table-title">
                              Thành viên {idx + 1}
                              {isBuyerRow && <span className="buyer-mini-tag">Người mua</span>}
                            </h4>
                          </div>
                        </div>

                        <div className="lookup-info-table-body">
                          <div className="lookup-info-row">
                            <span className="lookup-info-label">
                              <Users size={14} />
                              <span>Họ và tên</span>
                            </span>
                            <span className="lookup-info-value">{personName}</span>
                          </div>

                          <div className="lookup-info-row">
                            <span className="lookup-info-label">
                              <Phone size={14} />
                              <span>Số điện thoại</span>
                            </span>
                            <span className="lookup-info-value">{personPhone}</span>
                          </div>

                          <div className="lookup-info-row">
                            <span className="lookup-info-label">
                              <Mail size={14} />
                              <span>Email</span>
                            </span>
                            <span className="lookup-info-value" style={{ fontSize: '0.92rem' }}>
                              {personEmail}
                            </span>
                          </div>

                          <div className="lookup-info-row">
                            <span className="lookup-info-label">
                              <CheckCircle2 size={14} />
                              <span>Tình trạng</span>
                            </span>
                            <span
                              className={`lookup-info-value lookup-member-status-val ${
                                isCheckedIn ? 'checked-in' : parsed.isPaid ? 'ready' : 'unpaid'
                              }`}
                            >
                              {isCheckedIn
                                ? 'Đã Check-in'
                                : parsed.isPaid
                                ? 'Sẵn sàng tham gia'
                                : 'Chờ thanh toán'}
                            </span>
                          </div>

                          {isCheckedIn && person.checkin_time && (
                            <div className="lookup-info-row">
                              <span className="lookup-info-label">
                                <Clock size={14} />
                                <span>Giờ Check-in</span>
                              </span>
                              <span className="lookup-info-value" style={{ fontSize: '0.86rem', color: '#10b981', fontWeight: 600 }}>
                                {formatDateTime(person.checkin_time)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Bảng cảnh báo liên hệ BTC nếu xóa nhầm hoặc chưa nhận được email */}
            <div className="lookup-alert-notice-box">
              <AlertCircle size={20} className="lookup-alert-notice-icon" />
              <div className="lookup-alert-notice-text">
                <strong>Lưu ý:</strong> Nếu vô tình xóa nhầm hoặc chưa nhận được email vé, vui lòng liên hệ Ban Tổ chức qua hotline{' '}
                <a href="tel:0349081365" className="lookup-alert-notice-phone">0349081365</a> (Ms. Trần Oanh) hoặc{' '}
                <a href="tel:0393029010" className="lookup-alert-notice-phone">0393029010</a> (Ms. Mai Trang) để được hỗ trợ gửi lại.
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="lookup-action-toolbar">
              <div className="lookup-btn-group-left">
                <button
                  type="button"
                  className="lookup-btn lookup-btn-primary"
                  onClick={handlePrint}
                  title="In hoặc lưu dạng PDF để mang theo"
                >
                  <Printer size={16} />
                  <span>In vé / Lưu phiếu xác nhận</span>
                </button>
              </div>

              {onGoRegister && (
                <div className="lookup-btn-group-right">
                  <button
                    type="button"
                    className="lookup-btn lookup-btn-secondary"
                    onClick={() => onGoRegister()}
                  >
                    <span>Đăng ký thêm vé mới</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="footer-inner-4col">
          <div className="footer-col">
            <div
              className="landing-brand"
              style={{ marginBottom: '0.45rem', cursor: 'pointer' }}
              onClick={onGoHome}
            >
              <picture>
                <source srcSet="/to-he-title-horizontal.webp" type="image/webp" />
                <img
                  src="/to-he-title-horizontal.png"
                  alt="Tò He Ngựa Hé"
                  className="landing-brand-typo landing-brand-typo-footer"
                  width="220"
                  height="42"
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
            <p>
              Workshop nặn tò he lấy cảm hứng từ di sản văn hóa Việt. <em>"Một tiếng ngựa hí - Hé chuyện Việt xưa"</em>. Di sản không ở đâu xa, di sản nằm trong tay ta.
            </p>
            <div className="footer-lead-contacts">
              <div className="footer-lead-item">
                <span className="lead-role">Địa điểm:</span>{' '}
                <span className="lead-name">Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội</span>
              </div>
              <div className="footer-lead-item">
                <span className="lead-role">Trưởng Ban Tổ chức:</span>{' '}
                <a href="tel:0349081365" className="lead-phone">0349081365</a>{' '}
                <span className="lead-name">(Ms. Trần Oanh)</span>
              </div>
              <div className="footer-lead-item">
                <span className="lead-role">Trưởng Ban Truyền thông:</span>{' '}
                <a href="tel:0393029010" className="lead-phone">0393029010</a>{' '}
                <span className="lead-name">(Ms. Mai Trang)</span>
              </div>
            </div>
          </div>

          <div className="footer-col footer-col-social">
            <h4>Liên hệ & Kênh truyền thông</h4>
            <div className="social-pill-list">
              <a
                href="https://facebook.com/tohenguahe"
                target="_blank"
                rel="noopener noreferrer"
                className="social-pill-item facebook"
                title="Theo dõi Facebook: Tò He Ngựa Hé"
                aria-label="Trang Fanpage Facebook Tò He Ngựa Hé"
              >
                <span className="social-pill-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                  </svg>
                </span>
                <span className="social-pill-name">Tò He Ngựa Hé</span>
              </a>

              <a
                href="https://www.tiktok.com/@tohenguahe"
                target="_blank"
                rel="noopener noreferrer"
                className="social-pill-item tiktok"
                title="Theo dõi TikTok: @tohenguahe"
                aria-label="Kênh TikTok chính thức @tohenguahe"
              >
                <span className="social-pill-icon">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
                  </svg>
                </span>
                <span className="social-pill-name">@tohenguahe</span>
              </a>

              <a
                href="https://www.threads.net/@_tohenguahe_"
                target="_blank"
                rel="noopener noreferrer"
                className="social-pill-item threads"
                title="Theo dõi Threads: @_tohenguahe_"
                aria-label="Kênh mạng xã hội Threads @_tohenguahe_"
              >
                <span className="social-pill-icon">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543 1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735.798.361 1.348 1.204 1.348 2.47 0 3.387-3.907 5.232-7.22 5.232-4.885 0-8.077-3.207-8.077-8.424 0-6.392 4.223-10.487 9.9-10.487 3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0 6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066 4.878 0 9.809-2.846 9.809-7.716 0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453 0-1.483 1.822-1.934 3.606-1.934.678 0 1.34.045 1.927.173-.422 1.927-1.671 3.215-3.508 3.214Z"/>
                  </svg>
                </span>
                <span className="social-pill-name">@_tohenguahe_</span>
              </a>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <div>© 2026 Tò He Ngựa Hé. Bản quyền thuộc về dự án.</div>
        </div>
      </footer>

      {/* Lookup Popup Modal (Dành cho việc tra cứu mã khác) */}
      <LookupModal
        isOpen={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        onLookupSuccess={({ phone, groupId, data }) => {
          setLookupData(data);
          setCurrentPhone(phone);
          setCurrentGroupId(groupId);
          setLoadedFromCache(false);
          setShowSearchModal(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}
