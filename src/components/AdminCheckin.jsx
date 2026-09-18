import React, { useState, useEffect, useMemo, memo } from 'react';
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
  Users,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

function AdminCheckin() {
  const [checkinList, setCheckinList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastSync, setLastSync] = useState(new Date());
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Fetch checkin records and join with registration & plan
  const fetchCheckinData = async () => {
    try {
      setErrorMsg('');

      // Lấy song song (parallel) cả 3 bảng với các cột cần thiết
      const [cRes, rRes, pRes] = await Promise.allSettled([
        supabase
          .from('checkin')
          .select('id, user_id, checkin_time, created_at')
          .order('checkin_time', { ascending: false }),
        supabase
          .from('registration')
          .select('id, name, phone, email, plan_id'),
        supabase
          .from('plan')
          .select('id, name, price')
      ]);

      const parseOrFallback = async (res, endpoint) => {
        if (res.status === 'fulfilled' && !res.value?.error && Array.isArray(res.value?.data)) {
          return res.value.data;
        }
        try {
          const proxy = await fetch(`/api/supabase/rest/v1/${endpoint}`);
          if (proxy.ok) {
            const data = await proxy.json();
            if (Array.isArray(data)) return data;
          }
        } catch (e) {}
        return [];
      };

      const [checkins, registrations, plans] = await Promise.all([
        parseOrFallback(cRes, 'checkin?select=id,user_id,checkin_time,created_at&order=checkin_time.desc'),
        parseOrFallback(rRes, 'registration?select=id,name,phone,email,plan_id'),
        parseOrFallback(pRes, 'plan?select=id,name,price')
      ]);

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

  // Phân trang
  const totalPages = Math.max(1, Math.ceil(filteredCheckins.length / pageSize));
  const paginatedCheckins = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredCheckins.slice(start, start + pageSize);
  }, [filteredCheckins, currentPage, pageSize]);

  const handleSearchChange = (e) => {
    setSearchTerm(e.target.value);
    setCurrentPage(1);
  };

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
          <div className="checkin-stat-icon">
            <Clock size={26} color="#f0cb5b" />
          </div>
          <div>
            <div className="checkin-stat-num">
              {lastSync ? lastSync.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—'}
            </div>
            <div className="checkin-stat-title">Đồng Bộ Lúc</div>
          </div>
        </div>

        <div className="checkin-stat-box">
          <div className="checkin-stat-icon">
            <Shield size={26} color="#3ba3b8" />
          </div>
          <div>
            <div className="checkin-stat-num">Realtime</div>
            <div className="checkin-stat-title">Tự Động Cập Nhật</div>
          </div>
        </div>
      </div>

      {/* Main Checkin Table Card */}
      <div className="admin-card">
        <div className="table-card-toolbar">
          <div className="toolbar-title-wrap">
            <h3 className="toolbar-card-title">Danh Sách Khách Đã Check-in</h3>
            <span className="count-badge">
              {filteredCheckins.length} khách
            </span>
          </div>

          <div className="toolbar-actions">
            <div className="search-bar">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                placeholder="Tìm theo tên, SĐT, email..."
                value={searchTerm}
                onChange={handleSearchChange}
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
                paginatedCheckins.map((item, index) => {
                  const checkinDate = item.checkinTime ? new Date(item.checkinTime) : null;
                  const itemIndex = (currentPage - 1) * pageSize + index + 1;
                  return (
                    <tr key={item.id || index}>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {itemIndex}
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

        {/* Phân trang */}
        {totalPages > 1 && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem 1.25rem',
            borderTop: '1px solid var(--card-border)',
            fontSize: '0.85rem',
            color: 'var(--text-muted)'
          }}>
            <div>
              Hiển thị {(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, filteredCheckins.length)} / {filteredCheckins.length} mục
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn"
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: '6px',
                  background: 'var(--box-secondary-bg)',
                  border: '1px solid var(--card-border)',
                  color: 'var(--text-main)',
                  cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                  opacity: currentPage === 1 ? 0.5 : 1
                }}
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
              </button>
              <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                className="btn"
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: '6px',
                  background: 'var(--box-secondary-bg)',
                  border: '1px solid var(--card-border)',
                  color: 'var(--text-main)',
                  cursor: currentPage === totalPages ? 'not-allowed' : 'pointer',
                  opacity: currentPage === totalPages ? 0.5 : 1
                }}
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(AdminCheckin);
