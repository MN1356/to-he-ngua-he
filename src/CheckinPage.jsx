import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  UserCheck,
  Search,
  Camera,
  CameraOff,
  Barcode,
  Users,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Home,
  ShieldAlert,
  ArrowRight,
  X,
  CreditCard,
  Ticket,
  ChevronRight,
  ChevronDown,
  Zap,
  RotateCcw,
  Sparkles,
  Layers,
  Phone,
  Mail,
  User,
  ExternalLink,
  LogOut,
  ShieldCheck,
  Copy,
  Check
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import Login from './Login';
import LoadingScreen from './components/LoadingScreen';
import CheckinQrScanner from './components/CheckinQrScanner';
import {
  searchBooking,
  checkinTicket,
  undoCheckinTicket,
  checkinAllGroup,
  markPaymentPaid,
  loadCheckinStats,
  loadRecentCheckins,
  loadAllAttendees,
  playAudioBeep,
  parseScanContent,
  getPendingOrderFromMainPage,
  seedSampleBooking
} from './utils/checkinService';
import './index.css';
import './checkin.css';

// Helper định dạng tiền tệ VNĐ
const formatVND = (val) => {
  if (!val || isNaN(val)) return '0 đ';
  return Number(val).toLocaleString('vi-VN') + ' đ';
};

// Helper định dạng giờ
const formatTimeOnly = (isoStr) => {
  if (!isoStr) return '—';
  try {
    const d = new Date(isoStr);
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch (e) {
    return isoStr;
  }
};

export default function CheckinPage({
  onGoHome,
  onGoAdmin,
  theme = 'light',
  onToggleTheme
}) {
  // 0. Quản lý phiên đăng nhập Quản Trị Viên (Admin Authentication)
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    supabase.auth.getSession()
      .then(({ data: { session } = {} }) => {
        setSession(session);
        setAuthLoading(false);
      })
      .catch((err) => {
        console.error('Lỗi khi lấy phiên đăng nhập quản trị:', err);
        setAuthLoading(false);
      });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setAuthLoading(false);
    });

    return () => subscription?.unsubscribe?.();
  }, []);

  // 1. Quản lý trạng thái giao diện & chế độ
  const [isCameraActive, setIsCameraActive] = useState(true); // Song song 2 tùy chọn Camera & Súng mã vạch
  const [activeFeedTab, setActiveFeedTab] = useState('live'); // 'live' | 'roster'
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [activeBooking, setActiveBooking] = useState(null);
  const [searchError, setSearchError] = useState('');
  const [matchedRegId, setMatchedRegId] = useState(null);

  // 2. Thống kê & Dữ liệu
  const [stats, setStats] = useState({
    totalRegistrations: 0,
    checkedInCount: 0,
    remainingCount: 0,
    rate: 0,
    todayCheckins: 0
  });
  const [recentCheckins, setRecentCheckins] = useState([]);
  const [allAttendees, setAllAttendees] = useState([]);
  const [isFeedRefreshing, setIsFeedRefreshing] = useState(false);

  // 3. Roster Filter
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState('all'); // 'all' | 'checked' | 'pending'

  // 4. Đồng hồ, Âm thanh & Dropdown Menu
  const [currentTime, setCurrentTime] = useState(new Date());
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem('tohe_checkin_sound') !== 'false';
    } catch (e) {
      return true;
    }
  });
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);

  // Đóng dropdown menu khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };
    if (userMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [userMenuOpen]);

  // 5. Đồng bộ đơn hàng từ trang chính & Đơn mẫu
  const [pendingMainOrder, setPendingMainOrder] = useState(null);
  const [isSeeding, setIsSeeding] = useState(false);

  // 6. Toast Thông báo
  const [toast, setToast] = useState(null);
  const toastTimeoutRef = useRef(null);
  const searchInputRef = useRef(null);

  const showToast = (message, type = 'success') => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToast({ message, type });
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tohe_checkin_sound', String(next));
      } catch (e) {}
      return next;
    });
  };

  // Cập nhật đồng hồ thời gian thực
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Tự động nhận diện đơn hàng vừa thao tác trên trang chính
  useEffect(() => {
    const detectOrder = () => {
      setPendingMainOrder(getPendingOrderFromMainPage());
    };
    detectOrder();
    window.addEventListener('storage', detectOrder);
    window.addEventListener('registration-updated', detectOrder);
    window.addEventListener('payment-updated', detectOrder);
    return () => {
      window.removeEventListener('storage', detectOrder);
      window.removeEventListener('registration-updated', detectOrder);
      window.removeEventListener('payment-updated', detectOrder);
    };
  }, []);

  const activeBookingRef = useRef(null);

  // Tự động focus ô tìm kiếm khi mount (chỉ trên máy tính, tránh giật màn hình trên điện thoại)
  useEffect(() => {
    const isMobileDevice = /Android|iPhone|iPad|iPod|webOS/i.test(navigator.userAgent || '');
    if (!isMobileDevice && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, []);

  // Tự động cuộn êm đến kết quả đơn vé trên màn hình điện thoại
  useEffect(() => {
    if (activeBooking && activeBookingRef.current) {
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        setTimeout(() => {
          activeBookingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    }
  }, [activeBooking?.groupId]);

  // Tải dữ liệu ban đầu
  const refreshAllData = useCallback(async () => {
    setIsFeedRefreshing(true);
    try {
      const [statsRes, recents, attendees] = await Promise.all([
        loadCheckinStats(),
        loadRecentCheckins(25),
        loadAllAttendees()
      ]);

      if (statsRes.success) setStats(statsRes.stats);
      setRecentCheckins(recents);
      setAllAttendees(attendees);
    } catch (e) {
      console.warn('Lỗi cập nhật dữ liệu checkin:', e);
    } finally {
      setIsFeedRefreshing(false);
    }
  }, []);

  // Lắng nghe thay đổi Realtime đa bảng: checkin, registration, payment từ trang chính
  useEffect(() => {
    if (!session?.user) return;
    refreshAllData();

    let channel = null;
    try {
      channel = supabase
        .channel('realtime:checkin-station-sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'checkin' },
          () => refreshAllData()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'registration' },
          () => refreshAllData()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'payment' },
          () => refreshAllData()
        )
        .subscribe();
    } catch (e) {}

    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [session, refreshAllData]);

  // Xử lý tạo đơn vé mẫu nhanh từ các gói dịch vụ thật của trang chính
  const handleSeedSampleBooking = async () => {
    try {
      setIsSeeding(true);
      showToast('Đang kết nối trang chính để tạo đơn vé mẫu...', 'info');
      const res = await seedSampleBooking();
      if (res.success && res.groupId) {
        playAudioBeep('success', soundEnabled);
        showToast(`Đã tạo thành công đơn ${res.groupId} (${res.buyerName})!`);
        setSearchQuery(res.groupId);
        await executeSearch(res.groupId);
        refreshAllData();
      } else {
        showToast(res.message || 'Không thể tạo đơn mẫu', 'error');
      }
    } catch (e) {
      showToast('Lỗi khi tạo đơn mẫu', 'error');
    } finally {
      setIsSeeding(false);
    }
  };

  // ============================================================================
  // XỬ LÝ TÌM KIẾM / QUÉT MÃ
  // ============================================================================
  const executeSearch = async (rawInput) => {
    const query = (rawInput !== undefined ? rawInput : searchQuery).trim();
    if (!query) {
      setSearchError('Vui lòng nhập số điện thoại, mã đơn hoặc quét QR.');
      return;
    }

    setIsSearching(true);
    setSearchError('');

    try {
      const res = await searchBooking(query);
      if (res.success && res.booking) {
        setActiveBooking(res.booking);
        setMatchedRegId(res.matchedRegId || null);

        // Nếu đơn hàng chưa thanh toán, phát chuông cảnh báo
        if (!res.booking.paid) {
          playAudioBeep('warning', soundEnabled);
          showToast(`Đơn hàng ${res.booking.groupId} chưa thanh toán!`, 'error');
        } else {
          // Nếu tất cả vé trong đơn đã check-in rồi
          const allChecked = res.booking.participants.every((p) => p.isCheckedIn);
          if (allChecked) {
            playAudioBeep('warning', soundEnabled);
            showToast('Tất cả vé trong đơn này đều đã check-in trước đó!', 'info');
          } else {
            // Nếu có vé khớp đích danh (ví dụ quét QR vé của 1 người cụ thể)
            if (res.matchedRegId) {
              const target = res.booking.participants.find((p) => p.id === res.matchedRegId);
              if (target && !target.isCheckedIn) {
                // Tự động check-in vé này ngay lập tức!
                handleCheckinSingleTicket(target.id, target.name, false);
                return;
              }
            }
            playAudioBeep('success', soundEnabled);
            showToast(`Đã tìm thấy đơn hàng ${res.booking.groupId}`);
          }
        }
      } else {
        setSearchError(res.message || 'Không tìm thấy thông tin đăng ký.');
        playAudioBeep('error', soundEnabled);
        showToast(res.message || 'Không tìm thấy dữ liệu', 'error');
      }
    } catch (err) {
      setSearchError('Lỗi kết nối cơ sở dữ liệu.');
      playAudioBeep('error', soundEnabled);
    } finally {
      setIsSearching(false);
    }
  };

  const handleScanSuccess = (decodedText) => {
    const clean = parseScanContent(decodedText);
    if (!clean) return;

    // Chống nhảy loạn: Nếu mã vừa quét thuộc về chính đơn hàng / vé đang mở -> BỎ QUA NGAY
    if (activeBooking) {
      const isSameGroup = activeBooking.groupId && activeBooking.groupId.toUpperCase() === clean.toUpperCase();
      const isSameParticipant = activeBooking.participants?.some(
        (p) =>
          (p.id && p.id.toLowerCase() === clean.toLowerCase()) ||
          (p.ticketCode && p.ticketCode.toUpperCase() === clean.toUpperCase())
      );
      if (isSameGroup || isSameParticipant) {
        return; // Không quét lại đơn đang hiển thị
      }
    }

    setSearchQuery(clean);
    executeSearch(clean);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeSearch();
    } else if (e.key === 'Escape') {
      handleClearActive();
    }
  };

  const handleClearActive = () => {
    setSearchQuery('');
    setActiveBooking(null);
    setSearchError('');
    setMatchedRegId(null);
    const isMobileDevice = /Android|iPhone|iPad|iPod|webOS/i.test(navigator.userAgent || '');
    if (!isMobileDevice && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  };

  // ============================================================================
  // CHECK-IN / HOÀN TÁC MỘT VÉ
  // ============================================================================
  const handleCheckinSingleTicket = async (regId, guestName, needConfirmWarning = true) => {
    if (!regId) return;

    // Kiểm tra nếu đơn chưa thanh toán và có cảnh báo
    if (activeBooking && !activeBooking.paid && needConfirmWarning) {
      const ok = window.confirm(
        `CẢNH BÁO: Đơn hàng này CHƯA THANH TOÁN (${formatVND(activeBooking.amount)}).\nBạn có chắc chắn muốn cho khách check-in không?`
      );
      if (!ok) return;
    }

    try {
      const res = await checkinTicket(regId);
      if (res.success) {
        playAudioBeep('success', soundEnabled);
        showToast(`Check-in thành công: ${guestName || 'Khách tham quan'}!`);

        // Cập nhật trạng thái trong activeBooking
        setActiveBooking((prev) => {
          if (!prev) return prev;
          const updatedParts = prev.participants.map((p) =>
            p.id === regId
              ? { ...p, isCheckedIn: true, checkinTime: res.checkinTime || new Date().toISOString() }
              : p
          );
          return {
            ...prev,
            participants: updatedParts,
            checkedInCount: updatedParts.filter((p) => p.isCheckedIn).length
          };
        });

        refreshAllData();
      } else {
        playAudioBeep('error', soundEnabled);
        showToast(res.message || 'Không thể check-in vé', 'error');
      }
    } catch (e) {
      playAudioBeep('error', soundEnabled);
      showToast('Lỗi khi ghi nhận check-in', 'error');
    }
  };

  const handleUndoSingleTicket = async (regId, guestName) => {
    if (!regId) return;
    try {
      const res = await undoCheckinTicket(regId);
      if (res.success) {
        playAudioBeep('undo', soundEnabled);
        showToast(`Đã hủy check-in cho: ${guestName || 'Khách'}`, 'info');

        setActiveBooking((prev) => {
          if (!prev) return prev;
          const updatedParts = prev.participants.map((p) =>
            p.id === regId
              ? { ...p, isCheckedIn: false, checkinTime: null }
              : p
          );
          return {
            ...prev,
            participants: updatedParts,
            checkedInCount: updatedParts.filter((p) => p.isCheckedIn).length
          };
        });

        refreshAllData();
      } else {
        showToast(res.message || 'Không thể hủy check-in', 'error');
      }
    } catch (e) {
      showToast('Lỗi khi hủy check-in', 'error');
    }
  };

  // ============================================================================
  // CHECK-IN TẤT CẢ VÉ TRONG ĐƠN
  // ============================================================================
  const handleCheckinAll = async () => {
    if (!activeBooking || !activeBooking.participants) return;

    if (!activeBooking.paid) {
      const ok = window.confirm(
        `CẢNH BÁO: Đơn hàng này CHƯA THANH TOÁN (${formatVND(activeBooking.amount)}).\nBạn có chắc chắn muốn cho toàn bộ khách check-in không?`
      );
      if (!ok) return;
    }

    const pendingIds = activeBooking.participants
      .filter((p) => !p.isCheckedIn)
      .map((p) => p.id);

    if (pendingIds.length === 0) {
      showToast('Tất cả khách trong nhóm này đều đã check-in rồi!', 'info');
      return;
    }

    try {
      const res = await checkinAllGroup(pendingIds, activeBooking.groupId);
      if (res.success) {
        playAudioBeep('success', soundEnabled);
        showToast(`Đã check-in thành công cả nhóm (${pendingIds.length} người)!`);

        setActiveBooking((prev) => {
          if (!prev) return prev;
          const updatedParts = prev.participants.map((p) => ({
            ...p,
            isCheckedIn: true,
            checkinTime: p.checkinTime || res.checkinTime || new Date().toISOString()
          }));
          return {
            ...prev,
            participants: updatedParts,
            checkedInCount: updatedParts.length
          };
        });

        refreshAllData();
      } else {
        showToast(res.message || 'Lỗi khi check-in nhóm', 'error');
      }
    } catch (e) {
      showToast('Lỗi check-in toàn bộ', 'error');
    }
  };

  // ============================================================================
  // XÁC NHẬN ĐÃ THANH TOÁN TẠI QUẦY
  // ============================================================================
  const handleMarkAsPaid = async () => {
    if (!activeBooking) return;
    const ok = window.confirm(
      `Xác nhận đã nhận đủ ${formatVND(activeBooking.amount)} tiền mặt/chuyển khoản từ khách "${activeBooking.buyerName}"?`
    );
    if (!ok) return;

    try {
      const res = await markPaymentPaid(activeBooking.groupId, activeBooking.paymentId);
      if (res.success) {
        playAudioBeep('success', soundEnabled);
        showToast('Đã xác nhận thanh toán thành công!');
        setActiveBooking((prev) => (prev ? { ...prev, paid: true } : prev));
        refreshAllData();
      } else {
        showToast(res.message || 'Không thể cập nhật thanh toán', 'error');
      }
    } catch (e) {
      showToast('Lỗi cập nhật trạng thái thanh toán', 'error');
    }
  };

  // ============================================================================
  // LỌC DANH SÁCH ROSTER
  // ============================================================================
  const filteredAttendees = useMemo(() => {
    return allAttendees.filter((item) => {
      // Bộ lọc trạng thái
      if (rosterFilter === 'checked' && !item.isCheckedIn) return false;
      if (rosterFilter === 'pending' && item.isCheckedIn) return false;

      // Bộ lọc từ khóa
      if (!rosterSearch.trim()) return true;
      const term = rosterSearch.toLowerCase();
      const n = (item.name || '').toLowerCase();
      const p = (item.phone || '').toLowerCase();
      const g = (item.groupId || '').toLowerCase();
      const pl = (item.planName || '').toLowerCase();
      return n.includes(term) || p.includes(term) || g.includes(term) || pl.includes(term);
    });
  }, [allAttendees, rosterFilter, rosterSearch]);

  if (authLoading) {
    return <LoadingScreen message="Đang kiểm tra quyền quản trị trạm check-in..." />;
  }

  // Yêu cầu bắt buộc phải đăng nhập Admin mới truy cập được trạm check-in
  if (!session?.user) {
    return (
      <main
        className="login-wrapper"
        data-theme={theme}
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-main)',
          padding: '1.5rem'
        }}
      >
        <div style={{ maxWidth: '440px', width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                background: 'rgba(168, 37, 24, 0.12)',
                padding: '0.35rem 0.85rem',
                borderRadius: '9999px',
                color: 'var(--primary, #a82518)',
                fontWeight: 700,
                fontSize: '0.8rem',
                marginBottom: '0.75rem',
                border: '1px solid rgba(168, 37, 24, 0.25)'
              }}
            >
              <ShieldCheck size={16} />
              <span>YÊU CẦU QUYỀN QUẢN TRỊ VIÊN</span>
            </div>
            <h2
              style={{
                fontSize: '1.5rem',
                fontWeight: 800,
                color: 'var(--text-main, #1c1510)',
                marginBottom: '0.45rem'
              }}
            >
              Trạm Check-in Sự Kiện
            </h2>
            <p style={{ color: 'var(--text-muted, #7a6e64)', fontSize: '0.88rem', lineHeight: '1.5' }}>
              Trang điểm danh chỉ mở cho tài khoản Quản trị viên. Vui lòng đăng nhập để bắt đầu phiên soát vé.
            </p>
          </div>

          <Login
            onSuccess={(authData) => {
              if (!authData) return;
              setSession(authData.user ? authData : { user: authData });
            }}
            onBack={onGoHome}
          />
        </div>
      </main>
    );
  }

  return (
    <div className="checkin-station-wrapper" data-theme={theme}>
      {/* 1. TOP NAVBAR */}
      <header className="checkin-station-nav">
        <div className="checkin-brand-group">
          <img
            src="/to-he-mascot-run.webp"
            alt="Tò He Ngựa Hé"
            className="checkin-brand-logo"
          />
          <div className="checkin-brand-text">
            <div className="checkin-brand-title">
              <span>Quản lý tham gia sự kiện</span>
            </div>
            <span className="checkin-brand-subtitle hide-mobile">
              Workshop Nghệ Thuật Nặn Tò He Truyền Thống
            </span>
          </div>
        </div>

        <div className="checkin-nav-actions">
          {/* Live Clock (Giữ lại trên thanh chính) */}
          <div className="live-clock-badge" title="Thời gian hiện tại">
            <Clock size={15} style={{ color: 'var(--primary, #a82518)' }} />
            <span>{currentTime.toLocaleTimeString('vi-VN')}</span>
          </div>

          {/* Cụm điều khiển & Tài khoản gom gọn trong menu dropdown */}
          <div className="checkin-user-menu-wrapper" ref={userMenuRef}>
            <button
              type="button"
              className={`checkin-user-menu-trigger ${userMenuOpen ? 'active' : ''}`}
              onClick={() => setUserMenuOpen((prev) => !prev)}
              title={`Tài khoản: ${session?.user?.email || 'Quản trị viên'}`}
              aria-label="Menu tài khoản và cài đặt trạm"
              aria-expanded={userMenuOpen}
            >
              <div className="checkin-user-avatar">
                {(session?.user?.email?.[0] || 'A').toUpperCase()}
              </div>
              <span className="checkin-user-name hide-mobile">
                {session?.user?.email ? session.user.email.split('@')[0] : 'Admin'}
              </span>
              <ChevronDown size={14} className={`checkin-menu-chevron ${userMenuOpen ? 'rotated' : ''}`} />
            </button>

            {userMenuOpen && (
              <div className="checkin-user-popup">
                {/* 1. Thông tin Tài Khoản */}
                <div className="checkin-popup-header">
                  <div className="checkin-popup-avatar">
                    {(session?.user?.email?.[0] || 'A').toUpperCase()}
                  </div>
                  <div className="checkin-popup-info">
                    <span className="checkin-popup-role">Trạm Check-in</span>
                    <span className="checkin-popup-email" title={session?.user?.email}>
                      {session?.user?.email || 'admin@tohe.vn'}
                    </span>
                  </div>
                </div>

                <div className="checkin-popup-divider" />

                {/* 2. Tiện ích & Cài đặt trạm */}
                <div className="checkin-popup-section">
                  <span className="checkin-popup-section-label">Cài đặt trạm</span>

                  {/* Bật/Tắt Âm thanh */}
                  <button
                    type="button"
                    className="checkin-popup-item"
                    onClick={toggleSound}
                    title={soundEnabled ? 'Click để tắt âm thanh quét QR' : 'Click để bật âm thanh quét QR'}
                  >
                    <div className="checkin-popup-item-left">
                      {soundEnabled ? (
                        <Volume2 size={16} style={{ color: 'var(--accent-jade, #4a822f)' }} />
                      ) : (
                        <VolumeX size={16} style={{ color: 'var(--text-muted, #7a6e64)' }} />
                      )}
                      <span>Âm thanh quét QR</span>
                    </div>
                    <span className={`checkin-popup-badge ${soundEnabled ? 'active-green' : 'inactive'}`}>
                      {soundEnabled ? 'Bật' : 'Tắt'}
                    </span>
                  </button>

                  {/* Chuyển Giao diện Sáng/Tối */}
                  <button
                    type="button"
                    className="checkin-popup-item"
                    onClick={onToggleTheme}
                    title={`Chuyển giao diện ${theme === 'dark' ? 'Sáng' : 'Tối'}`}
                  >
                    <div className="checkin-popup-item-left">
                      {theme === 'dark' ? (
                        <Sun size={16} style={{ color: 'var(--accent-gold, #f0cb5b)' }} />
                      ) : (
                        <Moon size={16} style={{ color: 'var(--accent-teal, #1f7a8c)' }} />
                      )}
                      <span>Chế độ giao diện</span>
                    </div>
                    <span className="checkin-popup-badge theme-badge">
                      {theme === 'dark' ? 'Tối' : 'Sáng'}
                    </span>
                  </button>
                </div>

                {/* 3. Điều hướng (Trang Quản Trị & Trang Chủ) */}
                {(onGoAdmin || onGoHome) && (
                  <>
                    <div className="checkin-popup-divider" />
                    <div className="checkin-popup-section">
                      <span className="checkin-popup-section-label">Điều hướng</span>

                      {onGoAdmin && (
                        <button
                          type="button"
                          className="checkin-popup-item"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onGoAdmin();
                          }}
                          title="Chuyển sang Trang Quản Trị hệ thống"
                        >
                          <div className="checkin-popup-item-left">
                            <ShieldAlert size={16} style={{ color: 'var(--primary, #a82518)' }} />
                            <span>Trang Quản Trị</span>
                          </div>
                        </button>
                      )}

                      {onGoHome && (
                        <button
                          type="button"
                          className="checkin-popup-item"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onGoHome();
                          }}
                          title="Quay lại Trang Chủ Landing Page"
                        >
                          <div className="checkin-popup-item-left">
                            <Home size={16} style={{ color: 'var(--accent-gold, #966810)' }} />
                            <span>Về Trang Chủ</span>
                          </div>
                        </button>
                      )}
                    </div>
                  </>
                )}

                <div className="checkin-popup-divider" />

                {/* 4. Đăng xuất */}
                <button
                  type="button"
                  className="checkin-popup-logout-btn"
                  onClick={async () => {
                    setUserMenuOpen(false);
                    await supabase.auth.signOut();
                    setSession(null);
                  }}
                  title="Đăng xuất khỏi trạm check-in"
                >
                  <LogOut size={16} />
                  <span>Đăng xuất</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 2. METRICS STRIP */}
      <section className="checkin-metrics-strip">
        <div className="metric-pill-card">
          <div className="metric-icon-box total">
            <Users size={22} />
          </div>
          <div className="metric-content">
            <span className="metric-label">Tổng vé đăng ký</span>
            <div className="metric-value-row">
              <span className="metric-main-number">{stats.totalRegistrations}</span>
              <span className="metric-sub-text">khách</span>
            </div>
          </div>
        </div>

        <div className="metric-pill-card">
          <div className="metric-icon-box checked">
            <CheckCircle2 size={22} />
          </div>
          <div className="metric-content">
            <span className="metric-label">Đã điểm danh</span>
            <div className="metric-value-row">
              <span className="metric-main-number" style={{ color: 'var(--accent-jade, #4a822f)' }}>
                {stats.checkedInCount}
              </span>
              <span className="metric-sub-text">({stats.rate}%)</span>
            </div>
          </div>
        </div>

        <div className="metric-pill-card">
          <div className="metric-icon-box remaining">
            <Clock size={22} />
          </div>
          <div className="metric-content">
            <span className="metric-label">Chưa đến</span>
            <div className="metric-value-row">
              <span className="metric-main-number" style={{ color: 'var(--error, #b91c1c)' }}>
                {stats.remainingCount}
              </span>
              <span className="metric-sub-text">khách</span>
            </div>
          </div>
        </div>

        <div className="metric-pill-card">
          <div className="metric-icon-box rate">
            <Sparkles size={22} />
          </div>
          <div className="metric-content">
            <span className="metric-label">Điểm danh hôm nay</span>
            <div className="metric-value-row">
              <span className="metric-main-number">{stats.todayCheckins}</span>
              <span className="metric-sub-text">lượt</span>
            </div>
          </div>
        </div>
      </section>

      {/* Progress Bar Track với thông số trực quan */}
      <div className="checkin-progress-bar-wrapper">
        <div className="progress-bar-header">
          <span className="progress-info-text">
            Tiến độ check-in: <strong>{stats.checkedInCount}</strong> / {stats.totalRegistrations} vé
            <span className="progress-remaining-hint">• Còn lại {stats.remainingCount} khách</span>
          </span>
          <span className="progress-percentage-badge">{stats.rate}%</span>
        </div>
        <div className="checkin-progress-bar-track">
          <div
            className="checkin-progress-bar-fill"
            style={{ width: `${Math.min(100, Math.max(0, stats.rate))}%` }}
          />
        </div>
      </div>

      {/* 3. MAIN WORKSPACE (2 CỘT) */}
      <main className="checkin-main-body">
        {/* CỘT TRÁI: KHU VỰC THAO TÁC CHECK-IN */}
        <div className="checkin-console-panel">

          {/* Option 1: Khung Camera Quét Mã QR */}
          {isCameraActive ? (
            <div className="scanner-section-wrapper">
              <CheckinQrScanner
                isScanningActive={true}
                onScanSuccess={handleScanSuccess}
                onToggleCamera={() => setIsCameraActive(false)}
              />
            </div>
          ) : (
            <div className="scanner-minimized-card">
              <div className="scanner-minimized-info">
                <CameraOff size={18} className="scanner-minimized-icon" />
                <span>Camera đang tắt, vui lòng tra cứu thủ công</span>
              </div>
              <button
                type="button"
                className="btn-enable-camera"
                onClick={() => setIsCameraActive(true)}
              >
                <Camera size={15} />
                <span>Bật lại Camera</span>
              </button>
            </div>
          )}

          {/* Ô Nhập Tìm Kiếm / Tra Cứu Vé */}
          <div className="fast-search-card">
            {/* Banner phát hiện đơn hàng vừa thao tác trên trang chính */}
            {pendingMainOrder && !activeBooking && (
              <div className="pending-order-banner">
                <div className="pending-banner-left">
                  <Sparkles size={16} className="pending-sparkle-icon" />
                  <span>
                    Đơn hàng từ trang chính: <strong>{pendingMainOrder.code}</strong>{' '}
                    <span className="pending-sub">({pendingMainOrder.buyerName} - {pendingMainOrder.planName})</span>
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-load-pending-order"
                  onClick={() => {
                    setSearchQuery(pendingMainOrder.code);
                    executeSearch(pendingMainOrder.code);
                  }}
                >
                  Nạp & Soát vé
                </button>
              </div>
            )}

            <div className="fast-search-label">
              <span>Tìm kiếm & Tra cứu vé</span>
              <span className="scanner-hint-badge">
                <span className="live-dot-mini" />
                <span className="hide-mobile">Sẵn sàng nhận tín hiệu</span>
                <span className="show-mobile">Sẵn sàng</span>
              </span>
            </div>

            <div className="search-input-box">
              <Search size={18} className="search-leading-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="fast-search-input"
                placeholder="Quét mã QR, nhập SĐT, mã đơn..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
              />

              <div className="search-action-btns">
                {searchQuery && (
                  <button
                    type="button"
                    className="btn-clear-search"
                    onClick={handleClearActive}
                    title="Xóa trắng (Esc)"
                  >
                    <X size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="btn-submit-search"
                  onClick={() => executeSearch()}
                  disabled={isSearching}
                >
                  {isSearching ? 'Đang tra...' : (
                    <>
                      <span>Tìm vé</span>
                      <span className="hide-mobile"> (Enter)</span>
                    </>
                  )}
                </button>
              </div>
            </div>


            {searchError && (
              <div className="search-error-box">
                <AlertCircle size={16} />
                <span>{searchError}</span>
              </div>
            )}
          </div>

          {/* CARD KẾT QUẢ ĐƠN HÀNG & DANH SÁCH VÉ */}
          {activeBooking && (
            <div ref={activeBookingRef} className="active-booking-card">
              {/* Header đơn */}
              <div className="booking-header-row">
                <div className="booking-code-group">
                  <span className="booking-badge-tag">Mã đơn hàng</span>
                  <div className="booking-code-copy-row">
                    <span className="booking-group-code">{activeBooking.groupId}</span>
                    <button
                      type="button"
                      className="btn-copy-booking-code"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeBooking.groupId);
                        showToast(`Đã sao chép mã ${activeBooking.groupId}!`);
                      }}
                      title="Sao chép mã đơn"
                    >
                      <Copy size={13} />
                    </button>
                  </div>
                </div>

                <div className="booking-plan-pill">
                  <Ticket size={14} />
                  <span>{activeBooking.plan?.name || 'Gói Tham Gia'}</span>
                  {activeBooking.plan?.people && (
                    <span className="plan-people-badge">• {activeBooking.plan.people} người</span>
                  )}
                </div>
              </div>

              {/* Banner trạng thái thanh toán */}
              <div className={`payment-alert-banner ${activeBooking.paid ? 'paid' : 'unpaid'}`}>
                <div className="alert-left-info">
                  {activeBooking.paid ? (
                    <>
                      <CheckCircle2 size={20} />
                      <span>ĐÃ THANH TOÁN ĐỦ ({formatVND(activeBooking.amount)})</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle size={20} />
                      <span>
                        CHƯA THANH TOÁN: <strong>{formatVND(activeBooking.amount)}</strong>
                      </span>
                    </>
                  )}
                </div>

                {!activeBooking.paid && (
                  <button
                    type="button"
                    className="btn-collect-cash"
                    onClick={handleMarkAsPaid}
                    title="Xác nhận khách đã nộp tiền tại bàn"
                  >
                    <CreditCard size={14} />
                    <span>Thu tiền & Xác nhận</span>
                  </button>
                )}
              </div>

              {/* Thông tin người mua */}
              <div className="buyer-info-grid">
                <div className="buyer-info-item">
                  <span className="buyer-info-label">
                    <User size={12} /> Người mua vé
                  </span>
                  <span className="buyer-info-val" title={activeBooking.buyerName}>
                    {activeBooking.buyerName}
                  </span>
                </div>
                <div className="buyer-info-item">
                  <span className="buyer-info-label">
                    <Phone size={12} /> Số điện thoại
                  </span>
                  <span className="buyer-info-val">{activeBooking.buyerPhone || '—'}</span>
                </div>
                <div className="buyer-info-item">
                  <span className="buyer-info-label">
                    <Mail size={12} /> Email
                  </span>
                  <span className="buyer-info-val" title={activeBooking.buyerEmail}>
                    {activeBooking.buyerEmail || '—'}
                  </span>
                </div>
              </div>

              {/* Danh sách người tham gia / vé */}
              <div className="participants-section-header">
                <span className="participants-title">
                  <Users size={16} />
                  <span>
                    Danh sách vé tham dự ({activeBooking.checkedInCount}/{activeBooking.totalTickets} đã đến)
                  </span>
                </span>

                {activeBooking.totalTickets > 1 && (
                  <button
                    type="button"
                    className="btn-checkin-all-group"
                    onClick={handleCheckinAll}
                    disabled={activeBooking.checkedInCount === activeBooking.totalTickets}
                  >
                    <Zap size={14} />
                    <span>Điểm danh TẤT CẢ ({activeBooking.totalTickets} vé)</span>
                  </button>
                )}
              </div>

              <div className="participant-cards-list">
                {activeBooking.participants.map((p, idx) => {
                  const isScanned = matchedRegId === p.id;
                  return (
                    <div
                      key={p.id || idx}
                      className={`participant-ticket-card ${p.isCheckedIn ? 'is-checked' : ''} ${
                        isScanned ? 'is-matched' : ''
                      }`}
                    >
                      <div className="participant-left">
                        <div className="ticket-index-badge">
                          {p.isCheckedIn ? '✓' : idx + 1}
                        </div>
                        <div className="participant-meta">
                          <div className="participant-name-row">
                            <span className="participant-name">{p.name}</span>
                            {p.isLeader && <span className="leader-badge">Trưởng đoàn</span>}
                            {isScanned && (
                              <span className="leader-badge" style={{ background: 'var(--primary)', color: '#fff' }}>
                                Mã vừa quét
                              </span>
                            )}
                          </div>
                          <div className="participant-sub-info">
                            <span className="ticket-code-mono">{p.ticketCode}</span>
                            {p.phone && <span>• {p.phone}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="participant-right">
                        <div className="checkin-status-badge">
                          {p.isCheckedIn ? (
                            <>
                              <span className="status-tag checked">
                                <CheckCircle2 size={13} />
                                <span>Đã Check-in</span>
                              </span>
                              <span className="status-time">
                                lúc {formatTimeOnly(p.checkinTime)}
                              </span>
                            </>
                          ) : (
                            <span className="status-tag pending">Chưa Check-in</span>
                          )}
                        </div>

                        {p.isCheckedIn ? (
                          <button
                            type="button"
                            className="btn-action-undo"
                            onClick={() => handleUndoSingleTicket(p.id, p.name)}
                            title="Hủy lượt check-in nếu bấm nhầm"
                          >
                            <RotateCcw size={13} />
                            <span>Hoàn tác</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-action-checkin"
                            onClick={() => handleCheckinSingleTicket(p.id, p.name)}
                          >
                            <CheckCircle2 size={15} />
                            <span>Check-in</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Nút hoàn tất lượt khách */}
              <div className="booking-card-footer">
                <button
                  type="button"
                  className="btn-next-guest"
                  onClick={handleClearActive}
                >
                  <span>Chuyển khách tiếp theo</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* CỘT PHẢI: NHẬT KÝ VỪA CHECK-IN & DANH SÁCH TẤT CẢ KHÁCH */}
        <aside className="checkin-feed-panel">
          {/* Header Tabs */}
          <div className="feed-header-tabs">
            <div className="feed-tab-list">
              <button
                type="button"
                className={`feed-tab-btn ${activeFeedTab === 'live' ? 'active' : ''}`}
                onClick={() => setActiveFeedTab('live')}
              >
                <Clock size={14} />
                <span>Vừa Check-in</span>
                <span className="feed-tab-badge">{recentCheckins.length}</span>
              </button>
              <button
                type="button"
                className={`feed-tab-btn ${activeFeedTab === 'roster' ? 'active' : ''}`}
                onClick={() => setActiveFeedTab('roster')}
              >
                <Users size={14} />
                <span>Tất cả khách</span>
                <span className="feed-tab-badge">{allAttendees.length}</span>
              </button>
            </div>

            <button
              type="button"
              className={`btn-refresh-feed ${isFeedRefreshing ? 'spinning' : ''}`}
              onClick={refreshAllData}
              title="Làm mới danh sách"
            >
              <RefreshCw size={14} />
            </button>
          </div>

          {/* Tab Content */}
          <div className="feed-content-body">
            {activeFeedTab === 'live' ? (
              /* TAB 1: NHẬT KÝ VỪA CHECK-IN */
              recentCheckins.length === 0 ? (
                <div className="feed-empty-state">
                  <UserCheck size={36} className="feed-empty-icon" />
                  <p>Chưa có lượt check-in nào được ghi nhận hôm nay.</p>
                </div>
              ) : (
                <div className="live-feed-list">
                  {recentCheckins.map((item) => (
                    <div key={item.id} className="feed-item-card">
                      <div className="feed-item-left">
                        <div className="feed-item-check-icon">
                          <CheckCircle2 size={15} />
                        </div>
                        <div className="feed-item-info">
                          <span className="feed-guest-name">{item.name}</span>
                          <span className="feed-guest-sub">
                            <span>{item.groupId}</span>
                            <span>•</span>
                            <span>{item.planName}</span>
                          </span>
                        </div>
                      </div>

                      <div className="feed-item-right">
                        <span className="feed-time-text">
                          {formatTimeOnly(item.checkinTime)}
                        </span>
                        <button
                          type="button"
                          className="btn-action-undo btn-icon-only"
                          onClick={() => handleUndoSingleTicket(item.id, item.name)}
                          title="Hủy lượt check-in này"
                        >
                          <RotateCcw size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              /* TAB 2: DANH SÁCH TẤT CẢ KHÁCH (ROSTER) */
              <div>
                <div className="roster-filter-bar">
                  <div className="roster-search-box">
                    <Search size={15} className="roster-search-icon" />
                    <input
                      type="text"
                      className="roster-search-input"
                      placeholder="Lọc tên, SĐT, mã đơn..."
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                    />
                    {rosterSearch && (
                      <button
                        type="button"
                        className="btn-clear-roster"
                        onClick={() => setRosterSearch('')}
                        title="Xóa lọc"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  <div className="roster-segmented-tabs">
                    <button
                      type="button"
                      className={`roster-pill ${rosterFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setRosterFilter('all')}
                    >
                      Tất cả ({allAttendees.length})
                    </button>
                    <button
                      type="button"
                      className={`roster-pill checked ${rosterFilter === 'checked' ? 'active' : ''}`}
                      onClick={() => setRosterFilter('checked')}
                    >
                      Đã đến ({stats.checkedInCount})
                    </button>
                    <button
                      type="button"
                      className={`roster-pill pending ${rosterFilter === 'pending' ? 'active' : ''}`}
                      onClick={() => setRosterFilter('pending')}
                    >
                      Chưa đến ({stats.remainingCount})
                    </button>
                  </div>
                </div>

                {filteredAttendees.length === 0 ? (
                  <div className="feed-empty-state">
                    <Search size={32} className="feed-empty-icon" />
                    <p>Không tìm thấy khách nào phù hợp bộ lọc.</p>
                  </div>
                ) : (
                  <div className="live-feed-list">
                    {filteredAttendees.slice(0, 50).map((att) => (
                      <div key={att.id} className="feed-item-card">
                        <div className="feed-item-left">
                          <div
                            className="feed-item-check-icon"
                            style={{
                              background: att.isCheckedIn ? 'rgba(74, 130, 47, 0.15)' : 'rgba(0,0,0,0.06)',
                              color: att.isCheckedIn ? 'var(--accent-jade, #4a822f)' : 'var(--text-muted)'
                            }}
                          >
                            {att.isCheckedIn ? <CheckCircle2 size={15} /> : <User size={15} />}
                          </div>
                          <div className="feed-item-info">
                            <span className="feed-guest-name">{att.name}</span>
                            <span className="feed-guest-sub">
                              <span>{att.phone}</span>
                              <span>•</span>
                              <span>{att.groupId}</span>
                            </span>
                          </div>
                        </div>

                        <div className="feed-item-right">
                          {att.isCheckedIn ? (
                            <button
                              type="button"
                              className="btn-action-undo btn-sm"
                              onClick={() => handleUndoSingleTicket(att.id, att.name)}
                              title="Hủy check-in"
                            >
                              <RotateCcw size={12} />
                              <span>Hủy</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn-action-checkin btn-sm"
                              onClick={() => {
                                handleCheckinSingleTicket(att.id, att.name, false);
                              }}
                            >
                              <CheckCircle2 size={13} />
                              <span>Vào</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* TOAST POPUP */}
      {toast && (
        <div className={`checkin-toast ${toast.type}`}>
          {toast.type === 'success' && <CheckCircle2 size={18} />}
          {toast.type === 'error' && <AlertCircle size={18} />}
          {toast.type === 'info' && <Sparkles size={18} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
