import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import {
  UserCheck,
  Search,
  RefreshCw,
  Download,
  Calendar,
  Phone,
  Mail,
  Layers,
  AlertCircle,
  Clock,
  Shield,
  CheckCircle2,
  Users
} from 'lucide-react';

export default function AdminCheckin() {
  const [checkinList, setCheckinList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastSync, setLastSync] = useState(new Date());

  // Fetch checkin records and join with registration & plan
  const fetchCheckinData = async () => {
    try {
      setErrorMsg('');

      // 1. Lấy dữ liệu checkin
      let checkins = [];
      const { data: cData, error: cErr } = await supabase
        .from('checkin')
        .select('*')
        .order('checkin_time', { ascending: false });

      if (!cErr && cData) {
        checkins = cData;
      } else {
        // Proxy fallback
        try {
          const res = await fetch('/api/supabase/rest/v1/checkin?select=*&order=checkin_time.desc');
          if (res.ok) checkins = await res.json();
        } catch (e) {}
      }

      // 2. Lấy dữ liệu registration
      let registrations = [];
      const { data: rData, error: rErr } = await supabase
        .from('registration')
        .select('*');

      if (!rErr && rData) {
        registrations = rData;
      } else {
        try {
          const res = await fetch('/api/supabase/rest/v1/registration?select=*');
          if (res.ok) registrations = await res.json();
        } catch (e) {}
      }

      // 3. Lấy dữ liệu plan
      let plans = [];
      const { data: pData, error: pErr } = await supabase
        .from('plan')
        .select('*');

      if (!pErr && pData) {
        plans = pData;
      } else {
        try {
          const res = await fetch('/api/supabase/rest/v1/plan?select=*');
          if (res.ok) plans = await res.json();
        } catch (e) {}
      }

      const planMap = new Map();
      plans.forEach((p) => planMap.set(p.id, p));

      const regMap = new Map();
      registrations.forEach((r) => regMap.set(r.id, r));

      // Kết hợp các bảng lại thành danh sách check-in đầy đủ
      const enriched = (checkins || []).map((item, idx) => {
        const reg = regMap.get(item.user_id) || {};
        const pl = planMap.get(reg.plan_id) || {};
        return {
          id: item.id || `ck_${idx}`,
          userId: item.user_id,
          name: reg.name || 'Khách vãng lai (Chưa đặt tên)',
          phone: reg.phone || '—',
          email: reg.email || '—',
          planName: pl.name || (reg.plan_id ? `Gói #${String(reg.plan_id).slice(0, 6)}` : 'Chưa chọn gói'),
          planPrice: pl.price ? Number(pl.price) : null,
          checkinTime: item.checkin_time || item.created_at || null,
          rawCheckin: item,
          rawReg: reg
        };
      });

      setCheckinList(enriched);
      setLastSync(new Date());
    } catch (err) {
      console.error('Lỗi khi tải danh sách check-in:', err);
      setErrorMsg('Không thể tải danh sách check-in từ hệ thống.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchCheckinData();

    // Lắng nghe Realtime checkin
    let channel = null;
    try {
      channel = supabase
        .channel('realtime:checkin-table')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'checkin' },
          () => {
            fetchCheckinData();
          }
        )
        .subscribe();
    } catch (e) {}

    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchCheckinData();
  };

  // Filtered by search term
  const filteredCheckins = useMemo(() => {
    if (!searchTerm.trim()) return checkinList;
    const term = searchTerm.toLowerCase();
    return checkinList.filter((item) => {
      const n = (item.name || '').toLowerCase();
      const p = (item.phone || '').toLowerCase();
      const e = (item.email || '').toLowerCase();
      const pl = (item.planName || '').toLowerCase();
      const u = (item.userId || '').toLowerCase();
      return n.includes(term) || p.includes(term) || e.includes(term) || pl.includes(term) || u.includes(term);
    });
  }, [checkinList, searchTerm]);

  // Export CSV function (read-only utility)
  const handleExportCSV = () => {
    if (filteredCheckins.length === 0) return;
    const headers = ['STT', 'Họ Tên Khách', 'Số Điện Thoại', 'Email', 'Gói Đăng Ký', 'Thời Gian Check-in', 'ID Đăng Ký'];
    const rows = filteredCheckins.map((item, idx) => [
      idx + 1,
      `"${(item.name || '').replace(/"/g, '""')}"`,
      `"${item.phone}"`,
      `"${item.email}"`,
      `"${(item.planName || '').replace(/"/g, '""')}"`,
      `"${item.checkinTime ? new Date(item.checkinTime).toLocaleString('vi-VN') : ''}"`,
      `"${item.userId || ''}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `danh_sach_checkin_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="admin-checkin-wrapper">
      {/* Subpage Header */}
      <div className="admin-subpage-header">
        <div>
          <h2 className="admin-subpage-title">Check-in (Chỉ xem)</h2>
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

      {/* Overview Stat Cards */}
      <div className="checkin-summary-cards">
        <div className="checkin-stat-box">
          <div className="checkin-stat-icon">
            <UserCheck size={26} color="#34d399" />
          </div>
          <div>
            <div className="checkin-stat-num">{checkinList.length}</div>
            <div className="checkin-stat-title">Đã Check-in</div>
          </div>
        </div>

        <div className="checkin-stat-box">
          <div className="checkin-stat-icon" style={{ background: 'rgba(59, 163, 184, 0.15)', color: '#3ba3b8' }}>
            <Users size={26} />
          </div>
          <div>
            <div className="checkin-stat-num">{filteredCheckins.length}</div>
            <div className="checkin-stat-title">Tìm thấy</div>
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="admin-card">
        {/* Table Toolbar */}
        <div className="table-toolbar">
          <div className="toolbar-left">
            <h3 className="table-title">Bảng Ghi Nhận Check-in</h3>
            <span className="row-counter">
              {loading ? 'Đang tải dữ liệu...' : `${filteredCheckins.length} người`}
            </span>
          </div>

          <div className="toolbar-actions">
            <div className="search-bar">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                placeholder="Tìm theo tên, SĐT, email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="btn btn-export"
              onClick={handleExportCSV}
              disabled={filteredCheckins.length === 0}
              title="Tải danh sách check-in dưới dạng file CSV"
            >
              <Download size={16} />
              <span className="hide-mobile">Xuất CSV</span>
            </button>
          </div>
        </div>

        {/* Checkin Table */}
        <div className="table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th style={{ width: '60px', textAlign: 'center' }}>STT</th>
                <th>Khách Hàng</th>
                <th>Số Điện Thoại</th>
                <th>Email</th>
                <th>Gói Đăng Ký</th>
                <th>Thời Gian Check-in</th>
                <th style={{ textAlign: 'center' }}>Trạng Thái</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="table-empty">
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', padding: '2rem 0' }}>
                      <div className="status-dot" style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} />
                      <span>Đang kiểm tra dữ liệu từ bảng checkin...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredCheckins.length === 0 ? (
                <tr>
                  <td colSpan={7} className="table-empty">
                    <div style={{ padding: '2.5rem 1rem', textAlign: 'center' }}>
                      <UserCheck size={38} style={{ opacity: 0.35, marginBottom: '0.75rem', color: 'var(--text-muted)' }} />
                      <p style={{ fontWeight: 600, fontSize: '1rem', marginBottom: '0.35rem' }}>
                        {searchTerm ? 'Không tìm thấy kết quả phù hợp' : 'Chưa có người nào check-in'}
                      </p>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        {searchTerm
                          ? 'Vui lòng thử lại với từ khóa tìm kiếm khác'
                          : 'Khi khách hàng thực hiện check-in tại sự kiện, danh sách sẽ tự động hiển thị tại đây.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredCheckins.map((item, index) => {
                  const checkinDate = item.checkinTime ? new Date(item.checkinTime) : null;
                  return (
                    <tr key={item.id || index}>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {index + 1}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <div className="user-avatar-circle">
                            {(item.name[0] || 'K').toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                              {item.name}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              ID: {String(item.userId || '').slice(0, 10)}...
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {item.phone && item.phone !== '—' ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <Phone size={13} style={{ opacity: 0.6 }} />
                            <span>{item.phone}</span>
                          </div>
                        ) : (
                          <span className="cell-empty">—</span>
                        )}
                      </td>
                      <td>
                        {item.email && item.email !== '—' ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <Mail size={13} style={{ opacity: 0.6 }} />
                            <span style={{ fontSize: '0.88rem' }}>{item.email}</span>
                          </div>
                        ) : (
                          <span className="cell-empty">—</span>
                        )}
                      </td>
                      <td>
                        <span className="cell-badge cell-relation">
                          <Layers size={13} style={{ marginRight: 4, verticalAlign: 'middle', opacity: 0.7 }} />
                          {item.planName}
                          {item.planPrice ? ` (${item.planPrice.toLocaleString('vi-VN')} đ)` : ''}
                        </span>
                      </td>
                      <td>
                        {checkinDate ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <Calendar size={13} style={{ opacity: 0.6 }} />
                            <span className="cell-date">
                              {checkinDate.toLocaleString('vi-VN', {
                                year: 'numeric',
                                month: '2-digit',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit'
                              })}
                            </span>
                          </div>
                        ) : (
                          <span className="cell-empty">Chưa có mốc giờ</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="cell-badge cell-active" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', borderColor: 'rgba(52, 211, 153, 0.3)' }}>
                          <CheckCircle2 size={13} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                          Đã Check-in
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
