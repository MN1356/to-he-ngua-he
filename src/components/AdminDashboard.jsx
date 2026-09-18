import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import {
  Tag,
  CreditCard,
  Layers,
  UserCheck,
  Newspaper,
  TrendingUp,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  DollarSign,
  ArrowUpRight,
  Sparkles,
  Sliders,
  Calendar
} from 'lucide-react';

export default function AdminDashboard({ onNavigateToSection }) {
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
        supabase.from('coupon').select('*'),
        supabase.from('plan').select('*'),
        supabase.from('registration').select('*'),
        supabase.from('payment').select('*'),
        supabase.from('post').select('*'),
        supabase.from('checkin').select('*')
      ]);

      // Coupons
      let cData = couponRes.status === 'fulfilled' ? couponRes.value.data || [] : [];
      if (cData.length === 0) {
        try {
          const res = await fetch('/api/supabase/rest/v1/coupon?select=*');
          if (res.ok) cData = await res.json();
        } catch (e) {}
      }
      setCoupons(cData);

      // Plans
      let pData = planRes.status === 'fulfilled' ? planRes.value.data || [] : [];
      if (pData.length === 0) {
        try {
          const res = await fetch('/api/supabase/rest/v1/plan?select=*');
          if (res.ok) pData = await res.json();
        } catch (e) {}
      }
      setPlans(pData);

      // Registrations
      let rData = regRes.status === 'fulfilled' ? regRes.value.data || [] : [];
      if (rData.length === 0) {
        try {
          const res = await fetch('/api/supabase/rest/v1/registration?select=*');
          if (res.ok) rData = await res.json();
        } catch (e) {}
      }
      setRegistrations(rData);

      // Payments
      let pyData = payRes.status === 'fulfilled' ? payRes.value.data || [] : [];
      if (pyData.length === 0) {
        try {
          const res = await fetch('/api/supabase/rest/v1/payment?select=*');
          if (res.ok) pyData = await res.json();
        } catch (e) {}
      }
      setPayments(pyData);

      // Posts (with localStorage fallback)
      let poData = postRes.status === 'fulfilled' ? postRes.value.data || [] : [];
      if (poData.length === 0) {
        const local = localStorage.getItem('tohe_media_posts');
        if (local) {
          try {
            poData = JSON.parse(local);
          } catch (e) {}
        }
      }
      setPosts(poData);

      // Checkins
      let ckData = checkinRes.status === 'fulfilled' ? checkinRes.value.data || [] : [];
      if (ckData.length === 0) {
        try {
          const res = await fetch('/api/supabase/rest/v1/checkin?select=*');
          if (res.ok) ckData = await res.json();
        } catch (e) {}
      }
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
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchAllStats();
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
    const totalRevenue = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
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
      checkinRate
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

  // SVG Chart Dimensions
  const chartWidth = 720;
  const chartHeight = 240;
  const padLeft = 45;
  const padRight = 25;
  const padTop = 25;
  const padBottom = 35;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const svgCoords = useMemo(() => {
    const { points, maxVal } = chartData;
    if (!points || points.length === 0) return { pathD: '', areaD: '', circleCoords: [] };

    const n = points.length;
    const coords = points.map((p, idx) => {
      const x = padLeft + (idx / Math.max(n - 1, 1)) * plotW;
      const y = padTop + plotH - (p.count / (maxVal || 1)) * plotH;
      return { x, y, point: p };
    });

    // Generate smooth or direct SVG path
    let pathD = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 1; i < coords.length; i++) {
      // Bézier curve smoothing
      const prev = coords[i - 1];
      const cur = coords[i];
      const cx1 = prev.x + (cur.x - prev.x) / 2;
      const cy1 = prev.y;
      const cx2 = prev.x + (cur.x - prev.x) / 2;
      const cy2 = cur.y;
      pathD += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${cur.x} ${cur.y}`;
    }

    // Area closed path
    const last = coords[coords.length - 1];
    const areaD = `${pathD} L ${last.x} ${padTop + plotH} L ${coords[0].x} ${padTop + plotH} Z`;

    return { pathD, areaD, circleCoords: coords };
  }, [chartData]);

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
            <span className="stat-badge badge-active">
              {stats.activeCoupons} Đã bật
            </span>
          </div>
          <div className="stat-value">{stats.totalCoupons}</div>
          <div className="stat-label">Mã Giảm Giá</div>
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
            <span className="stat-badge badge-neutral">
              {stats.totalPlans} Gói
            </span>
          </div>
          <div className="stat-value">{stats.totalPlans}</div>
          <div className="stat-label">Gói Dịch Vụ</div>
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
            <span className="stat-badge badge-success">
              {stats.totalRegistrations} Khách
            </span>
          </div>
          <div className="stat-value">{stats.totalRegistrations}</div>
          <div className="stat-label">Người Đăng Ký</div>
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
            <span className="stat-badge badge-success">
              {stats.totalPayments} Đã thực hiện
            </span>
          </div>
          <div className="stat-value">{stats.totalPayments}</div>
          <div className="stat-label">Giao Dịch Thanh Toán</div>
          <div className="stat-sub-info">
            <span>Doanh thu: <strong>{stats.totalRevenue.toLocaleString('vi-VN')} đ</strong></span>
            <span className="dot-sep">•</span>
            <span>Có Coupon: <strong>{stats.paymentsWithCoupon}</strong></span>
          </div>
        </div>

        {/* 5. Bài Viết Truyền Thông */}
        <div className="stat-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper icon-purple">
              <Newspaper size={22} />
            </div>
            <span className="stat-badge badge-neutral">
              {stats.featuredPosts} Nổi bật
            </span>
          </div>
          <div className="stat-value">{stats.totalPosts}</div>
          <div className="stat-label">Bài Viết Truyền Thông</div>
          <div className="stat-sub-info">
            <span>Nổi bật: <strong>{stats.featuredPosts}</strong></span>
            <span className="dot-sep">•</span>
            <span>Bài thường: <strong>{Math.max(0, stats.totalPosts - stats.featuredPosts)}</strong></span>
          </div>
        </div>

        {/* 6. Khách Đã Check-in */}
        <div className="stat-card highlight-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper icon-gold">
              <CheckCircle2 size={22} />
            </div>
            <span className="stat-badge badge-gold">
              {stats.checkinRate}% Có mặt
            </span>
          </div>
          <div className="stat-value">{stats.totalCheckins}</div>
          <div className="stat-label">Khách Đã Check-in Thực Tế</div>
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

          <div className="svg-wrapper" style={{ position: 'relative' }}>
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              preserveAspectRatio="xMidYMid meet"
              className="growth-svg"
            >
              <defs>
                <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3ba3b8" stopOpacity="0.45" />
                  <stop offset="60%" stopColor="#f0cb5b" stopOpacity="0.15" />
                  <stop offset="100%" stopColor="#f0cb5b" stopOpacity="0.0" />
                </linearGradient>
                <linearGradient id="lineGradient" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#3ba3b8" />
                  <stop offset="50%" stopColor="#5bc6db" />
                  <stop offset="100%" stopColor="#f0cb5b" />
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
                      x={padLeft - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill="var(--text-muted)"
                      fontSize="11"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Filled Area under curve */}
              {svgCoords.areaD && (
                <path d={svgCoords.areaD} fill="url(#areaGradient)" />
              )}

              {/* Curve Line */}
              {svgCoords.pathD && (
                <path
                  d={svgCoords.pathD}
                  fill="none"
                  stroke="url(#lineGradient)"
                  strokeWidth="3.5"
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
                    r="5"
                    fill="var(--card-bg)"
                    stroke="#f0cb5b"
                    strokeWidth="2.5"
                    className="chart-dot"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setActiveTooltip(pt)}
                    onMouseLeave={() => setActiveTooltip(null)}
                  />

                  {/* Date label at bottom */}
                  <text
                    x={pt.x}
                    y={chartHeight - 10}
                    textAnchor="middle"
                    fill="var(--text-muted)"
                    fontSize="11"
                    fontWeight="500"
                  >
                    {pt.point.date}
                  </text>
                </g>
              ))}
            </svg>

            {/* Interactive Floating Tooltip */}
            {activeTooltip && (
              <div
                className="chart-tooltip"
                style={{
                  position: 'absolute',
                  left: `${(activeTooltip.x / chartWidth) * 100}%`,
                  top: `${(activeTooltip.y / chartHeight) * 100}%`,
                  transform: 'translate(-50%, -125%)'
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
            )}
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
            <p>Kiểm tra danh sách {stats.totalCheckins} người đã check-in thực tế (chế độ chỉ xem).</p>
          </div>
          <ArrowUpRight size={20} className="quick-link-arrow" />
        </div>

        <div className="quick-link-card" onClick={() => onNavigateToSection('edit')}>
          <div className="quick-link-icon icon-gold">
            <Sliders size={24} />
          </div>
          <div className="quick-link-content">
            <h4>Chỉnh Sửa & Quản Lý Dữ Liệu</h4>
            <p>Quản lý chi tiết 5 bảng dữ liệu: Coupon, Gói dịch vụ, Đăng ký, Thanh toán, Bài viết.</p>
          </div>
          <ArrowUpRight size={20} className="quick-link-arrow" />
        </div>
      </div>
    </div>
  );
}
