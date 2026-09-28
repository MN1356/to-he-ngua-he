import React, { useState, useEffect } from 'react';
import {
  Search,
  CheckCircle2,
  Clock,
  ArrowLeft,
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
  Ticket
} from 'lucide-react';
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
      'THNH-XXXX';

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

  return (
    <div className="landing-wrapper lookup-page-wrapper">
      {/* Top Navbar */}
      <nav className="landing-navbar">
        <div className="lookup-nav-left">
          <button
            type="button"
            className="btn-lookup-back"
            onClick={onGoHome}
            title="Quay lại"
            aria-label="Quay lại"
          >
            <ArrowLeft size={16} />
            <span className="btn-lookup-back-text">Quay lại</span>
          </button>

          <div
            className="landing-brand"
            onClick={onGoHome}
            style={{ cursor: 'pointer' }}
            title="Về trang chủ Tò He Ngựa Hé"
          >
            <img
              src="/to-he-title-horizontal.png"
              alt="Tò He Ngựa Hé"
              className="landing-brand-typo"
              height="40"
            />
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
              💡 Đang hiển thị kết quả từ bộ nhớ đệm (F5 không mất dữ liệu).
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
                <div>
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
                  <h3 className="lookup-info-table-title">Thông Tin Người Mua</h3>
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
                  <h3 className="lookup-info-table-title">Thông Tin Đơn Hàng & Dịch Vụ</h3>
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
                </div>
              </div>
            </div>

            {/* Hướng dẫn thanh toán nếu chưa thanh toán */}
            {!parsed.isPaid && (
              <div className="lookup-payment-guide-box">
                <h3 className="lookup-guide-title">
                  <AlertCircle size={20} />
                  <span>Hướng dẫn hoàn tất thanh toán</span>
                </h3>
                <div className="lookup-guide-steps">
                  <div>
                    1. Chuyển khoản số tiền{' '}
                    <strong>{formatVND(parsed.totalAmount)}</strong> với cú pháp nội dung chuyển khoản là:{' '}
                    <span className="lookup-transfer-syntax-code">{parsed.code}</span>
                  </div>
                  <div>
                    2. Hệ thống sẽ tự động quét đối soát qua cổng thanh toán trong vòng 1 - 3 phút kể từ khi nhận tiền.
                  </div>
                  <div>
                    3. Sau khi chuyển tiền, bạn có thể bấm nút{' '}
                    <strong>"Kiểm tra lại trạng thái"</strong> dưới đây để hệ thống cập nhật tức thì.
                  </div>
                </div>
                <div style={{ marginTop: '1.25rem' }}>
                  <button
                    type="button"
                    className="lookup-btn lookup-btn-primary"
                    onClick={() => handleTriggerLookup(currentPhone, currentGroupId, true)}
                    disabled={isRefreshing}
                  >
                    <RefreshCw size={16} className={isRefreshing ? 'lookup-spin' : ''} />
                    <span>{isRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra lại trạng thái thanh toán'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* BẢNG TRA CỨU THÔNG TIN: Danh sách người tham gia */}
            <div className="lookup-table-card">
              <div className="lookup-table-header">
                <div className="lookup-table-title-group">
                  <Sparkles size={20} className="lookup-table-icon" />
                  <h2 className="lookup-table-title">Bảng Thông Tin Người Tham Gia Workshop</h2>
                </div>
                <span className="lookup-participant-count-badge">
                  {parsed.participants.length} người tham gia
                </span>
              </div>

              <div className="lookup-table-responsive">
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

                <button
                  type="button"
                  className="lookup-btn lookup-btn-secondary"
                  onClick={() => setShowSearchModal(true)}
                >
                  <Search size={16} />
                  <span>Tra cứu đơn khác</span>
                </button>
              </div>

              <div className="lookup-btn-group-right">
                {onGoRegister && (
                  <button
                    type="button"
                    className="lookup-btn lookup-btn-secondary"
                    onClick={() => onGoRegister()}
                  >
                    <span>Đăng ký thêm vé mới</span>
                  </button>
                )}

                <button
                  type="button"
                  className="lookup-btn lookup-btn-secondary"
                  onClick={onGoHome}
                >
                  <ArrowLeft size={16} />
                  <span>Về trang chủ</span>
                </button>
              </div>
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
              <img
                src="/to-he-title-horizontal.png"
                alt="Tò He Ngựa Hé"
                className="landing-brand-typo landing-brand-typo-footer"
                height="42"
              />
            </div>
            <p>
              Workshop nặn tò he lấy cảm hứng từ di sản văn hóa Việt. <em>"Một tiếng ngựa hí - Hé chuyện Việt xưa"</em>. Di sản không ở đâu xa, di sản nằm trong tay ta.
            </p>
            <div className="footer-lead-contacts">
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
            <h4>Liên hệ & Hỗ trợ</h4>
            <div className="social-pill-list">
              <a
                href="https://facebook.com/tohenguahe"
                target="_blank"
                rel="noopener noreferrer"
                className="social-pill-item facebook"
                title="Facebook: Tò He Ngựa Hé"
              >
                <span className="social-pill-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                  </svg>
                </span>
                <span className="social-pill-name">Tò He Ngựa Hé</span>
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
