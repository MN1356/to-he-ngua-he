import React, { useState, useEffect, useMemo, useRef, useCallback, memo } from 'react';
import { supabase } from '../supabaseClient';
import { triggerAutoCleanupThrottled } from '../utils/orderCleanup';
import {
  Tag,
  CreditCard,
  Layers,
  UserCheck,
  TrendingUp,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  Sparkles,
  Sliders,
  Mail,
  MailCheck
} from 'lucide-react';
import {
  triggerAutoEmailScanThrottled,
  scanAndSendUnsentPayments
} from '../utils/emailAutoScanner';

function AdminDashboard({ onNavigateToSection }) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastUpdated, setLastUpdated] = useState(new Date());

  // Raw data from tables
  const [coupons, setCoupons] = useState([]);
  const [plans, setPlans] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [payments, setPayments] = useState([]);
  const [posts, setPosts] = useState([]);
  const [checkins, setCheckins] = useState([]);

  // Trạng thái quét & gửi bù email tự động
  const [isScanningEmails, setIsScanningEmails] = useState(false);
  const [scanMessage, setScanMessage] = useState('');

  // Time range filter for chart: 'all' | '30days' | '7days'
  const [chartRange, setChartRange] = useState('all');
  const [activeTooltip, setActiveTooltip] = useState(null);

  // Fetch all data from Supabase / proxy
  const fetchAllStats = async () => {
    try {
      setErrorMsg('');
      const [
        couponRes,
        planRes,
        regRes,
        payRes,
        postRes,
        checkinRes
      ] = await Promise.allSettled([
        supabase.from('coupon').select('id, active, expiry_date, remaining'),
        supabase.from('plan').select('id, price'),
        supabase.from('registration').select('id, created_at'),
        supabase.from('payment').select('id, group_id, amount, coupon_id, paid, email_sent, buyer_name, buyer_phone, buyer_email, created_at'),
        supabase.from('post').select('id, featured'),
        supabase.from('checkin').select('user_id')
      ]);

      // Helper an toàn lấy dữ liệu hoặc fallback khi có lỗi kết nối Supabase
      const parseResult = async (res, endpoint) => {
        if (res.status === 'fulfilled' && !res.value?.error && Array.isArray(res.value?.data)) {
          return res.value.data;
        }
        // Chỉ khi Supabase báo lỗi mới thử qua proxy nội bộ
        try {
          const proxy = await fetch(`/api/supabase/rest/v1/${endpoint}`);
          if (proxy.ok) {
            const json = await proxy.json();
            if (Array.isArray(json)) return json;
          }
        } catch (e) {}
        return [];
      };

      const [cData, pData, rData, pyData, rawPostData, ckData] = await Promise.all([
        parseResult(couponRes, 'coupon?select=id,active,expiry_date,remaining'),
        parseResult(planRes, 'plan?select=id,price'),
        parseResult(regRes, 'registration?select=id,created_at'),
        parseResult(payRes, 'payment?select=id,group_id,amount,coupon_id,paid,email_sent,buyer_name,buyer_phone,buyer_email,created_at'),
        parseResult(postRes, 'post?select=id,featured'),
        parseResult(checkinRes, 'checkin?select=user_id')
      ]);

      // Posts: hỗ trợ fallback localStorage
      let poData = rawPostData;
      if (poData.length === 0) {
        const local = localStorage.getItem('tohe_media_posts');
        if (local) {
          try {
            poData = JSON.parse(local);
          } catch (e) {}
        }
      }

      setCoupons(cData);
      setPlans(pData);
      setRegistrations(rData);
      setPayments(pyData);
      setPosts(poData);
      setCheckins(ckData);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Lỗi khi tải thống kê Dashboard:', err);
      setErrorMsg('Không thể tải một số dữ liệu thống kê từ hệ thống.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAllStats();
    triggerAutoCleanupThrottled(3);
    triggerAutoEmailScanThrottled(30);

    const emailScanInterval = setInterval(() => {
      triggerAutoEmailScanThrottled(30);
    }, 30 * 60 * 1000);

    return () => clearInterval(emailScanInterval);
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchAllStats();
  };

  const handleScanEmailsNow = async () => {
    try {
      setIsScanningEmails(true);
      setScanMessage('Đang quét và gửi bù vé...');
      const res = await scanAndSendUnsentPayments();
      if (res.total === 0) {
        setScanMessage('Tất cả các đơn đã thanh toán đều đã được gửi email vé.');
      } else {
        setScanMessage(`Đã gửi vé thành công cho ${res.sent}/${res.total} đơn hàng${res.failed > 0 ? ` (${res.failed} thất bại)` : ''}!`);
        await fetchAllStats();
      }
    } catch (e) {
      setScanMessage(`Lỗi quét email: ${e.message}`);
    } finally {
      setIsScanningEmails(false);
      setTimeout(() => setScanMessage(''), 5000);
    }
  };

  // Calculations
  const stats = useMemo(() => {
    // 1. Coupons
    const totalCoupons = coupons.length;
    const now = new Date();
    const activeCoupons = coupons.filter((c) => {
      const isAct = c.active !== false;
      const notExpired = !c.expiry_date || new Date(c.expiry_date) > now;
      const hasRemaining = (c.remaining ?? 1) > 0;
      return isAct && notExpired && hasRemaining;
    }).length;
    const disabledCoupons = totalCoupons - activeCoupons;
    const totalRemainingUses = coupons.reduce((sum, c) => sum + (Number(c.remaining) || 0), 0);

    // 2. Plans
    const totalPlans = plans.length;
    const prices = plans.map((p) => Number(p.price) || 0);
    const minPrice = prices.length ? Math.min(...prices) : 0;
    const maxPrice = prices.length ? Math.max(...prices) : 0;

    // 3. Registrations
    const totalRegistrations = registrations.length;

    // 4. Payments
    const totalPayments = payments.length;
    const paidPayments = payments.filter((p) => p.paid === true);
    const pendingPayments = payments.filter((p) => p.paid === false);
    const sentPayments = paidPayments.filter((p) => p.email_sent === true);
    const unsentPayments = paidPayments.filter((p) => p.email_sent !== true);

    // Doanh thu chỉ tính các đơn đã thanh toán thành công (hoặc toàn bộ nếu chưa có phân biệt cũ)
    const totalRevenue = paidPayments.length > 0
      ? paidPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
      : payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const paymentsWithCoupon = payments.filter((p) => Boolean(p.coupon_id)).length;

    // 5. Media Posts
    const totalPosts = posts.length;
    const featuredPosts = posts.filter((p) => p.featured === true).length;

    // 6. Check-ins
    const totalCheckins = checkins.length;
    const checkinRate = totalRegistrations > 0
      ? Math.round((totalCheckins / totalRegistrations) * 100)
      : 0;

    return {
      totalCoupons,
      activeCoupons,
      disabledCoupons,
      totalRemainingUses,
      totalPlans,
      minPrice,
      maxPrice,
      totalRegistrations,
      totalPayments,
      totalRevenue,
      paymentsWithCoupon,
      totalPosts,
      featuredPosts,
      totalCheckins,
      checkinRate,
      paidPaymentsCount: paidPayments.length,
      sentPaymentsCount: sentPayments.length,
      unsentPaymentsCount: unsentPayments.length
    };
  }, [coupons, plans, registrations, payments, posts, checkins]);

  // Generate Cumulative Registration Timeline for Chart
  const chartData = useMemo(() => {
    // Sort registrations by created_at ascending
    let sorted = [...registrations].sort((a, b) => {
      const da = new Date(a.created_at || Date.now()).getTime();
      const db = new Date(b.created_at || Date.now()).getTime();
      return da - db;
    });

    // If no real registration yet, create a baseline demo curve leading up to current count
    if (sorted.length === 0) {
      const points = [];
      const now = new Date();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        const dayLabel = `${d.getDate()}/${d.getMonth() + 1}`;
        points.push({
          date: dayLabel,
          fullDate: d.toLocaleDateString('vi-VN'),
          count: 0,
          newCount: 0
        });
      }
      return { points, isDemo: true, maxVal: 5 };
    }

    // Filter by range
    if (chartRange === '7days') {
      const limit = Date.now() - 7 * 24 * 60 * 60 * 1000;
      sorted = sorted.filter((r) => new Date(r.created_at || 0).getTime() >= limit);
    } else if (chartRange === '30days') {
      const limit = Date.now() - 30 * 24 * 60 * 60 * 1000;
      sorted = sorted.filter((r) => new Date(r.created_at || 0).getTime() >= limit);
    }

    // Group by date (DD/MM)
    const dateMap = new Map();
    sorted.forEach((r) => {
      const d = new Date(r.created_at || Date.now());
      const key = `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      dateMap.set(key, (dateMap.get(key) || 0) + 1);
    });

    // Compute cumulative sum
    let cumulative = 0;
    const points = [];
    dateMap.forEach((dailyNew, key) => {
      cumulative += dailyNew;
      points.push({
        date: key,
        count: cumulative,
        newCount: dailyNew
      });
    });

    // Ensure at least 2 points for a line
    if (points.length === 1) {
      points.unshift({
        date: 'Bắt đầu',
        count: 0,
        newCount: 0
      });
    }

    const maxVal = Math.max(...points.map((p) => p.count), 5);
    return { points, isDemo: false, maxVal };
  }, [registrations, chartRange]);

  // Responsive SVG Chart Dimensions
  const chartWrapperRef = useRef(null);
  const [containerWidth, setContainerWidth] = useState(720);

  useEffect(() => {
    if (!chartWrapperRef.current) return;
    const updateWidth = () => {
      if (chartWrapperRef.current) {
        const w = chartWrapperRef.current.clientWidth;
        if (w > 0) setContainerWidth(Math.round(w));
      }
    };
    updateWidth();
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect?.width || chartWrapperRef.current?.clientWidth;
        if (w > 0) setContainerWidth(Math.round(w));
      }
    });
    observer.observe(chartWrapperRef.current);
    return () => observer.disconnect();
  }, []);

  const chartWidth = containerWidth > 0 ? containerWidth : 720;
  const isMobile = chartWidth < 600;
  const chartHeight = isMobile ? 210 : 250;
  const padLeft = isMobile ? 36 : 45;
  const padRight = isMobile ? 18 : 25;
  const padTop = isMobile ? 18 : 24;
  const padBottom = isMobile ? 28 : 34;
  const plotW = Math.max(chartWidth - padLeft - padRight, 10);
  const plotH = Math.max(chartHeight - padTop - padBottom, 10);

  // Hiển thị nhãn ngày thông minh tránh chồng chéo khi màn hình nhỏ
  const showDateLabel = (idx, total) => {
    if (total <= 6) return true;
    if (isMobile) {
      const step = Math.ceil(total / 4);
      return idx === 0 || idx === total - 1 || idx % step === 0;
    }
    if (chartWidth < 850) {
      const step = Math.ceil(total / 7);
      return idx === 0 || idx === total - 1 || idx % step === 0;
    }
    if (total > 20) {
      return idx === 0 || idx === total - 1 || idx % 2 === 0;
    }
    return true;
  };

  const svgCoords = useMemo(() => {
    const { points, maxVal } = chartData;
    if (!points || points.length === 0) return { pathD: '', areaD: '', circleCoords: [] };

    const n = points.length;
    const coords = points.map((p, idx) => {
      const x = padLeft + (idx / Math.max(n - 1, 1)) * plotW;
      const y = padTop + plotH - (p.count / (maxVal || 1)) * plotH;
      return { x, y, point: p };
    });

    // Generate straight line SVG path (các đoạn thẳng trực tiếp)
    let pathD = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 1; i < coords.length; i++) {
      pathD += ` L ${coords[i].x} ${coords[i].y}`;
    }

    // Area closed path
    const last = coords[coords.length - 1];
    const areaD = `${pathD} L ${last.x} ${padTop + plotH} L ${coords[0].x} ${padTop + plotH} Z`;

    return { pathD, areaD, circleCoords: coords };
  }, [chartData, plotW, plotH, padLeft, padTop]);

  // Touch / Mouse Scrubbing Handlers (Rê ngón tay hoặc chuột mượt mà trên biểu đồ)
  const isPointerDownRef = useRef(false);

  const handlePointerAction = useCallback((clientX) => {
    if (!chartWrapperRef.current || !svgCoords.circleCoords || svgCoords.circleCoords.length === 0) return;
    const rect = chartWrapperRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relX = clientX - rect.left;
    const svgX = (relX / rect.width) * chartWidth;

    let closest = svgCoords.circleCoords[0];
    let minDist = Math.abs(closest.x - svgX);
    for (let i = 1; i < svgCoords.circleCoords.length; i++) {
      const dist = Math.abs(svgCoords.circleCoords[i].x - svgX);
      if (dist < minDist) {
        minDist = dist;
        closest = svgCoords.circleCoords[i];
      }
    }
    setActiveTooltip(closest);
  }, [svgCoords.circleCoords, chartWidth]);

  const onTouchStartChart = (e) => {
    isPointerDownRef.current = true;
    if (e.touches && e.touches[0]) {
      handlePointerAction(e.touches[0].clientX);
    }
  };

  const onTouchMoveChart = (e) => {
    if (e.touches && e.touches[0]) {
      handlePointerAction(e.touches[0].clientX);
    }
  };

  const onTouchEndChart = () => {
    isPointerDownRef.current = false;
  };

  const onPointerDownChart = (e) => {
    isPointerDownRef.current = true;
    handlePointerAction(e.clientX);
  };

  const onPointerMoveChart = (e) => {
    if (e.pointerType === 'mouse' || isPointerDownRef.current) {
      handlePointerAction(e.clientX);
    }
  };

  const onPointerUpChart = () => {
    isPointerDownRef.current = false;
  };

  const onPointerLeaveChart = (e) => {
    isPointerDownRef.current = false;
    if (e.pointerType === 'mouse') {
      setActiveTooltip(null);
    }
  };

  // Đóng tooltip khi bấm ra ngoài vùng biểu đồ
  useEffect(() => {
    const handleOutsidePointer = (e) => {
      if (chartWrapperRef.current && !chartWrapperRef.current.contains(e.target)) {
        setActiveTooltip(null);
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointer);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer);
    };
  }, []);

  return (
    <div className="admin-dashboard-wrapper">
      {/* Header Bar */}
      <div className="admin-subpage-header">
        <div>
          <h2 className="admin-subpage-title">Dashboard</h2>
        </div>

        <div className="subpage-header-actions">
          <button
            type="button"
            className="btn-sync-refresh"
            onClick={handleScanEmailsNow}
            disabled={isScanningEmails || refreshing}
            title="Tự động quét bảng payment và gửi bù vé cho đơn chưa có mail (chu kỳ 30 phút)"
            style={{
              borderColor: 'rgba(16, 185, 129, 0.4)',
              color: '#10b981',
              background: 'rgba(16, 185, 129, 0.08)'
            }}
          >
            {isScanningEmails ? (
              <RefreshCw size={15} className="spin-icon" />
            ) : (
              <MailCheck size={15} />
            )}
            <span>{isScanningEmails ? 'Đang quét mail...' : 'Quét & Gửi vé'}</span>
          </button>

          <button
            type="button"
            className={`btn-sync-refresh ${refreshing ? 'spinning' : ''}`}
            onClick={handleRefresh}
            disabled={refreshing}
            title="Làm mới"
          >
            <RefreshCw size={15} />
            <span>{refreshing ? 'Đang tải...' : 'Làm mới'}</span>
          </button>
        </div>
      </div>

      {scanMessage && (
        <div className="alert alert-success" style={{ marginBottom: '1.25rem' }}>
          <CheckCircle2 size={18} />
          <span>{scanMessage}</span>
        </div>
      )}

      {stats.unsentPaymentsCount > 0 && (
        <div
          className="alert"
          style={{
            marginBottom: '1.25rem',
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            color: '#fbbf24',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            borderRadius: 'var(--radius-sm, 10px)',
            padding: '0.75rem 1rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Mail size={18} />
            <span>
              Có <strong>{stats.unsentPaymentsCount}</strong> đơn hàng đã thanh toán chưa được gửi vé qua email.
            </span>
          </div>
          <button
            type="button"
            onClick={handleScanEmailsNow}
            disabled={isScanningEmails}
            style={{
              background: '#f59e0b',
              color: '#000',
              fontWeight: '600',
              border: 'none',
              borderRadius: '6px',
              padding: '0.35rem 0.8rem',
              cursor: 'pointer',
              fontSize: '0.82rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem'
            }}
          >
            {isScanningEmails ? <RefreshCw size={14} className="spin-icon" /> : <MailCheck size={14} />}
            <span>{isScanningEmails ? 'Đang gửi bù...' : 'Gửi bù vé ngay'}</span>
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="alert alert-error" style={{ marginBottom: '1.5rem' }}>
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI Stats Grid - Thống kê số lượng theo yêu cầu */}
      <div className="admin-stats-grid">
        {/* 1. Mã Coupon */}
        <div className="stat-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper icon-gold">
              <Tag size={22} />
            </div>
            <div className="stat-metric-group">
              <span className="stat-value">{stats.totalCoupons}</span>
              <span className="stat-label">Mã Giảm Giá</span>
            </div>
          </div>
          <div className="stat-sub-info">
            <span>Đã bật: <strong>{stats.activeCoupons}</strong></span>
            <span className="dot-sep">•</span>
            <span>Đã tắt: <strong>{stats.disabledCoupons}</strong></span>
            <span className="dot-sep">•</span>
            <span>Còn: <strong>{stats.totalRemainingUses}</strong> lượt</span>
          </div>
        </div>

        {/* 2. Gói Dịch Vụ */}
        <div className="stat-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper icon-teal">
              <Layers size={22} />
            </div>
            <div className="stat-metric-group">
              <span className="stat-value">{stats.totalPlans}</span>
              <span className="stat-label">Gói Dịch Vụ</span>
            </div>
          </div>
          <div className="stat-sub-info">
            {stats.totalPlans > 0 ? (
              <span>Từ <strong>{stats.minPrice.toLocaleString('vi-VN')}đ</strong> - <strong>{stats.maxPrice.toLocaleString('vi-VN')}đ</strong></span>
            ) : (
              <span>Chưa có gói dịch vụ nào</span>
            )}
          </div>
        </div>

        {/* 3. Người Đăng Ký */}
        <div className="stat-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper icon-blue">
              <UserCheck size={22} />
            </div>
            <div className="stat-metric-group">
              <span className="stat-value">{stats.totalRegistrations}</span>
              <span className="stat-label">Người Đăng Ký</span>
            </div>
          </div>
          <div className="stat-sub-info">
            <span>Đã check-in: <strong>{stats.totalCheckins}</strong></span>
            <span className="dot-sep">•</span>
            <span>Tỷ lệ: <strong>{stats.checkinRate}%</strong></span>
          </div>
        </div>

        {/* 4. Giao Dịch Thanh Toán */}
        <div className="stat-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper icon-green">
              <CreditCard size={22} />
            </div>
            <div className="stat-metric-group">
              <span className="stat-value">{stats.totalPayments}</span>
              <span className="stat-label">Giao Dịch Thanh Toán</span>
            </div>
          </div>
          <div className="stat-sub-info">
            <span>Doanh thu: <strong>{stats.totalRevenue.toLocaleString('vi-VN')} đ</strong></span>
            <span className="dot-sep">•</span>
            <span>Đã gửi mail: <strong style={{ color: '#10b981' }}>{stats.sentPaymentsCount}</strong></span>
            {stats.unsentPaymentsCount > 0 && (
              <>
                <span className="dot-sep">•</span>
                <span>Chưa gửi: <strong style={{ color: '#f87171' }}>{stats.unsentPaymentsCount}</strong></span>
              </>
            )}
          </div>
        </div>
        {/* 5. Khách Đã Check-in */}
        <div className="stat-card highlight-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper icon-gold">
              <CheckCircle2 size={22} />
            </div>
            <div className="stat-metric-group">
              <span className="stat-value">{stats.totalCheckins}</span>
              <span className="stat-label">Khách Đã Check-in Thực Tế</span>
            </div>
          </div>
          <div className="stat-sub-info">
            <span>Trên tổng số: <strong>{stats.totalRegistrations} khách đăng ký</strong></span>
          </div>
        </div>
      </div>

      {/* Registration Growth Chart Section */}
      <div className="admin-chart-card">
        <div className="chart-card-header">
          <div className="chart-title-box">
            <div className="chart-title-icon">
              <TrendingUp size={20} />
            </div>
            <div>
              <h3 className="chart-title">Thống kê số lượng người đã đăng ký</h3>
            </div>
          </div>

          <div className="chart-actions">
            <div className="chart-filter-pills">
              <button
                type="button"
                className={`chart-pill ${chartRange === 'all' ? 'active' : ''}`}
                onClick={() => setChartRange('all')}
              >
                Tất cả
              </button>
              <button
                type="button"
                className={`chart-pill ${chartRange === '30days' ? 'active' : ''}`}
                onClick={() => setChartRange('30days')}
              >
                30 ngày qua
              </button>
              <button
                type="button"
                className={`chart-pill ${chartRange === '7days' ? 'active' : ''}`}
                onClick={() => setChartRange('7days')}
              >
                7 ngày qua
              </button>
            </div>
          </div>
        </div>

        {/* Interactive SVG Chart */}
        <div className="chart-canvas-container">
          {chartData.isDemo && (
            <div className="chart-empty-notice">
              <Sparkles size={16} />
              <span>Chưa có dữ liệu đăng ký thực tế. Biểu đồ sẽ tự động vẽ ngay khi có khách đăng ký đầu tiên.</span>
            </div>
          )}

          <div className="svg-wrapper" ref={chartWrapperRef} style={{ position: 'relative', width: '100%' }}>
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              style={{ width: '100%', height: `${chartHeight}px`, display: 'block' }}
              className="growth-svg"
            >
              <defs>
                {/* Area Gradient under curve */}
                <linearGradient id="chartAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.28" />
                  <stop offset="55%" stopColor="#14b8a6" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.0" />
                </linearGradient>

                {/* Main Stroke Line Gradient */}
                <linearGradient id="chartLineGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#14b8a6" />
                  <stop offset="50%" stopColor="#06b6d4" />
                  <stop offset="100%" stopColor="#f59e0b" />
                </linearGradient>

                <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* Horizontal Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padTop + plotH * (1 - ratio);
                const val = Math.round(chartData.maxVal * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartWidth - padRight}
                      y2={y}
                      stroke="var(--card-border)"
                      strokeDasharray={ratio === 0 ? 'none' : '3 3'}
                      strokeOpacity={0.4}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="var(--text-muted)"
                      fontSize={isMobile ? '10.5' : '11.5'}
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Filled Area under curve */}
              {svgCoords.areaD && (
                <path d={svgCoords.areaD} fill="url(#chartAreaGrad)" />
              )}

              {/* Curve Line with Gradient */}
              {svgCoords.pathD && (
                <path
                  d={svgCoords.pathD}
                  fill="none"
                  stroke="url(#chartLineGrad)"
                  strokeWidth={isMobile ? '2.5' : '3.2'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#glow)"
                />
              )}

              {/* Data points & X axis labels */}
              {svgCoords.circleCoords.map((pt, i) => (
                <g key={i}>
                  {/* Vertical dotted guide */}
                  <line
                    x1={pt.x}
                    y1={pt.y}
                    x2={pt.x}
                    y2={padTop + plotH}
                    stroke="var(--card-border)"
                    strokeDasharray="2 2"
                    strokeOpacity={0.25}
                  />

                  {/* Point Circle */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isMobile ? 3.5 : 4.5}
                    fill="var(--card-bg)"
                    stroke="#f0cb5b"
                    strokeWidth={isMobile ? 1.8 : 2.2}
                    className="chart-dot"
                  />

                  {/* Date label at bottom */}
                  {showDateLabel(i, svgCoords.circleCoords.length) && (
                    <text
                      x={pt.x}
                      y={chartHeight - (isMobile ? 7 : 9)}
                      textAnchor="middle"
                      fill="var(--text-muted)"
                      fontSize={isMobile ? '10.5' : '11.5'}
                      fontWeight="500"
                    >
                      {pt.point.date}
                    </text>
                  )}
                </g>
              ))}

              {/* Active Scrubbing Indicator (Vertical Guide Line & Highlighted Dot) */}
              {activeTooltip && (
                <g className="chart-active-scrub-group" pointerEvents="none">
                  {/* Vertical guide line from top to bottom of plot area */}
                  <line
                    x1={activeTooltip.x}
                    y1={padTop}
                    x2={activeTooltip.x}
                    y2={padTop + plotH}
                    stroke="#f0cb5b"
                    strokeWidth={isMobile ? 1.5 : 2}
                    strokeDasharray="3 3"
                    opacity={0.9}
                  />

                  {/* Outer glowing ripple ring */}
                  <circle
                    cx={activeTooltip.x}
                    cy={activeTooltip.y}
                    r={isMobile ? 9 : 12}
                    fill="rgba(240, 203, 91, 0.25)"
                  />

                  {/* Highlighted active circle */}
                  <circle
                    cx={activeTooltip.x}
                    cy={activeTooltip.y}
                    r={isMobile ? 5.5 : 7}
                    fill="#f0cb5b"
                    stroke="var(--card-bg)"
                    strokeWidth={isMobile ? 2.5 : 3}
                  />
                </g>
              )}

              {/* Full Interactive Scrubbing Overlay Rect */}
              <rect
                x={0}
                y={0}
                width={chartWidth}
                height={chartHeight}
                fill="transparent"
                style={{ cursor: 'crosshair', touchAction: 'none' }}
                onPointerDown={onPointerDownChart}
                onPointerMove={onPointerMoveChart}
                onPointerUp={onPointerUpChart}
                onPointerLeave={onPointerLeaveChart}
                onPointerCancel={onPointerLeaveChart}
                onTouchStart={onTouchStartChart}
                onTouchMove={onTouchMoveChart}
                onTouchEnd={onTouchEndChart}
              />
            </svg>

            {/* Interactive Floating Tooltip */}
            {activeTooltip && (() => {
              const xPercent = (activeTooltip.x / chartWidth) * 100;
              const isUpperHalf = activeTooltip.y < (chartHeight * 0.45);

              let translateX = '-50%';
              if (xPercent < 22) translateX = '-8%';
              else if (xPercent > 78) translateX = '-92%';

              const translateY = isUpperHalf ? '14px' : 'calc(-100% - 14px)';

              return (
                <div
                  className="chart-tooltip"
                  style={{
                    position: 'absolute',
                    left: `${xPercent}%`,
                    top: `${activeTooltip.y}px`,
                    transform: `translate(${translateX}, ${translateY})`,
                    pointerEvents: 'none',
                    transition: 'left 0.06s ease-out, top 0.06s ease-out',
                    zIndex: 60
                  }}
                >
                  <div className="tooltip-title">Ngày: {activeTooltip.point.date}</div>
                  <div className="tooltip-value">
                    Tổng tích lũy: <strong>{activeTooltip.point.count} khách</strong>
                  </div>
                  {activeTooltip.point.newCount > 0 && (
                    <div className="tooltip-sub">
                      +{activeTooltip.point.newCount} khách mới trong ngày
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Quick Summary Cards below chart */}
        <div className="chart-bottom-summary">
          <div className="summary-item">
            <span className="summary-label">Tổng khách đăng ký</span>
            <span className="summary-val">{stats.totalRegistrations} người</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Tỷ lệ Check-in</span>
            <span className="summary-val highlight-val">{stats.checkinRate}%</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Mã coupon đang bật</span>
            <span className="summary-val">{stats.activeCoupons} / {stats.totalCoupons}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Tổng doanh thu thanh toán</span>
            <span className="summary-val gold-val">{stats.totalRevenue.toLocaleString('vi-VN')} đ</span>
          </div>
        </div>
      </div>

      {/* Quick Navigation Cards */}
      <div className="admin-quick-links">
        <div className="quick-link-card" onClick={() => onNavigateToSection('checkin')}>
          <div className="quick-link-icon icon-blue">
            <UserCheck size={24} />
          </div>
          <div className="quick-link-content">
            <h4>Xem Danh Sách Check-in</h4>
            <p>Kiểm tra danh sách {stats.totalCheckins} người đã check-in tại sự kiện.</p>
          </div>
          <ArrowUpRight size={20} className="quick-link-arrow" />
        </div>

        <div className="quick-link-card" onClick={() => onNavigateToSection('edit')}>
          <div className="quick-link-icon icon-gold">
            <Sliders size={24} />
          </div>
          <div className="quick-link-content">
            <h4>Chỉnh Sửa & Quản Lý Dữ Liệu</h4>
            <p>Quản lý chi tiết Coupon, Gói dịch vụ, Đăng ký, Thanh toán, Bài viết.</p>
          </div>
          <ArrowUpRight size={20} className="quick-link-arrow" />
        </div>
      </div>
    </div>
  );
}

export default memo(AdminDashboard);
