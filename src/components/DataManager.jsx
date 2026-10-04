import React, { useState, useEffect, useMemo, useRef, memo } from 'react';
import { supabase } from '../supabaseClient';
import { TABLE_CONFIGS } from '../tableConfig';
import EditModal from './EditModal';
import DeleteConfirmModal from './DeleteConfirmModal';
import ToggleCouponModal from './ToggleCouponModal';
import TogglePlanModal from './TogglePlanModal';
import {
  Tag,
  CreditCard,
  Layers,
  UserCheck,
  Plus,
  RefreshCw,
  Search,
  Edit2,
  Trash2,
  Ban,
  CheckCircle,
  AlertCircle,
  CheckCircle2,
  Calendar,
  LogOut,
  Home,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Mail,
  MailCheck,
  RotateCcw
} from 'lucide-react';
import {
  sendEmailWithRetry,
  scanAndSendUnsentPayments,
  triggerAutoEmailScanThrottled
} from '../utils/emailAutoScanner';

const TAB_ICONS = {
  coupon: Tag,
  payment: CreditCard,
  plan: Layers,
  registration: UserCheck
};

const TAB_SHORT_LABELS = {
  coupon: 'Mã Giảm Giá',
  plan: 'Gói Dịch Vụ',
  registration: 'Đăng Ký',
  payment: 'Thanh Toán'
};

// Helper xác định một bản ghi có trạng thái đang hoạt động hay đã hủy
export const checkRecordStatus = (tableId, row) => {
  if (!row) return 'active';
  if (tableId === 'coupon') {
    const isAct = row.active !== false;
    const notExpired = !row.expiry_date || new Date(row.expiry_date) > new Date();
    const hasRemaining = row.remaining === null || row.remaining === undefined || Number(row.remaining) > 0;
    return (isAct && notExpired && hasRemaining) ? 'active' : 'cancelled';
  }
  if ('active' in row) {
    return row.active !== false ? 'active' : 'cancelled';
  }
  if ('is_active' in row) {
    return row.is_active !== false ? 'active' : 'cancelled';
  }
  if ('status' in row) {
    const s = String(row.status).toLowerCase();
    if (['cancelled', 'canceled', 'huy', 'da_huy', 'inactive', 'disabled'].includes(s)) {
      return 'cancelled';
    }
    return 'active';
  }
  return 'active';
};

function DataManager({ user, onSignOut, onGoHome, theme = 'dark', onToggleTheme, hideTopHeader = false }) {
  const [activeTab, setActiveTab] = useState('coupon');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Lọc theo trạng thái cho bảng tương ứng: 'active' (Đang hoạt động) | 'cancelled' (Đã hủy) | 'all' (Tất cả)
  const [statusFilter, setStatusFilter] = useState('active');

  // Tự động nhận diện giao diện mobile / màn hình hẹp (<= 768px) để biến bảng thành card
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Relation options for select fields
  const [relationOptions, setRelationOptions] = useState({
    coupon: [],
    plan: [],
    registration: [],
    payment: []
  });
  const relationsLoadedRef = useRef(false);

  // Modal states
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState(null);

  // Toggle coupon modal state
  const [isToggleCouponOpen, setIsToggleCouponOpen] = useState(false);
  const [toggleCouponItem, setToggleCouponItem] = useState(null);

  // Toggle plan modal state
  const [isTogglePlanOpen, setIsTogglePlanOpen] = useState(false);
  const [togglePlanItem, setTogglePlanItem] = useState(null);

  // Gửi email vé đơn lẻ & Quét gửi email hàng loạt
  const [sendingEmailId, setSendingEmailId] = useState(null);
  const [emailRetryInfo, setEmailRetryInfo] = useState({});
  const [isScanningEmails, setIsScanningEmails] = useState(false);
  const [scanProgressText, setScanProgressText] = useState('');

  const currentConfig = TABLE_CONFIGS[activeTab];

  // Fetch relations for dropdowns (chỉ gọi lại khi force = true hoặc chưa từng tải)
  const fetchRelationOptions = async (force = false) => {
    if (relationsLoadedRef.current && !force) return;
    try {
      const [couponRes, planRes, regRes] = await Promise.allSettled([
        supabase.from('coupon').select('id, code, discount, remaining'),
        supabase.from('plan').select('id, name, price'),
        supabase.from('registration').select('id, name, phone')
      ]);

      const parseSafe = async (res, endpoint) => {
        if (res.status === 'fulfilled' && !res.value?.error && Array.isArray(res.value?.data)) {
          return res.value.data;
        }
        try {
          const proxy = await fetch(`/api/supabase/rest/v1/${endpoint}`, {
            headers: { 'ngrok-skip-browser-warning': 'true' }
          });
          if (proxy.ok) {
            const json = await proxy.json();
            if (Array.isArray(json)) return json;
          }
        } catch (e) {}
        return [];
      };

      const [coupons, plans, registrations] = await Promise.all([
        parseSafe(couponRes, 'coupon?select=id,code,discount,remaining'),
        parseSafe(planRes, 'plan?select=id,name,price'),
        parseSafe(regRes, 'registration?select=id,name,phone')
      ]);

      setRelationOptions({
        coupon: coupons,
        plan: plans,
        registration: registrations
      });
      relationsLoadedRef.current = true;
    } catch (e) {
      console.warn('Lỗi tải relation options:', e);
    }
  };

  // Fetch data for current active table
  const fetchData = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const { column, ascending } = currentConfig.defaultSort || { column: 'id', ascending: false };

      let query = supabase.from(activeTab).select('*');
      if (column) {
        query = query.order(column, { ascending });
      }

      const { data: records, error } = await query;
      if (error) {
        // Lấy qua Vite backend proxy nếu Supabase gặp lỗi
        try {
          const proxyRes = await fetch(`/api/supabase/rest/v1/${activeTab}?select=*${column ? `&order=${column}.${ascending ? 'asc' : 'desc'}` : ''}`, {
            headers: {
              'ngrok-skip-browser-warning': 'true',
              'Cache-Control': 'no-cache, no-store'
            }
          });
          if (proxyRes.ok) {
            const proxyData = await proxyRes.json();
            if (Array.isArray(proxyData)) {
              setData(proxyData);
              return;
            }
          }
        } catch (pe) {}
        throw error;
      }
      setData(records || []);
    } catch (error) {
      console.error('Fetch error:', error);
      setErrorMsg(error.message || 'Không thể tải dữ liệu bảng!');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSearchTerm('');
    setCurrentPage(1);
    setStatusFilter('active');
    fetchData();
    fetchRelationOptions();

    // Lắng nghe sự kiện khi có khách đăng ký mới, thanh toán mới, hoặc coupon cập nhật
    const handleSync = () => {
      fetchData();
      fetchRelationOptions();
    };

    window.addEventListener('registration-updated', handleSync);
    window.addEventListener('payment-updated', handleSync);
    window.addEventListener('coupon-updated', handleSync);
    window.addEventListener('storage', handleSync);

    // Lắng nghe Supabase Realtime
    let channel = null;
    try {
      channel = supabase
        .channel(`realtime:datamanager-${activeTab}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: activeTab },
          () => {
            fetchData();
            fetchRelationOptions();
          }
        )
        .subscribe();
    } catch (e) {}

    return () => {
      window.removeEventListener('registration-updated', handleSync);
      window.removeEventListener('payment-updated', handleSync);
      window.removeEventListener('coupon-updated', handleSync);
      window.removeEventListener('storage', handleSync);
      if (channel) supabase.removeChannel(channel);
    };
  }, [activeTab]);

  // Quét ngầm tự động mỗi 30 phút khi trang Admin mở
  useEffect(() => {
    triggerAutoEmailScanThrottled(30);
    const emailScanInterval = setInterval(() => {
      triggerAutoEmailScanThrottled(30);
    }, 30 * 60 * 1000);

    return () => clearInterval(emailScanInterval);
  }, []);

  const showNotification = (msg, isSuccess = true) => {
    if (isSuccess) {
      setSuccessMsg(msg);
      setTimeout(() => setSuccessMsg(''), 4500);
    } else {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(''), 6000);
    }
  };

  // Gửi vé qua email cho 1 đơn thanh toán với cơ chế retry (thử lại tối đa 3 lần)
  const handleSendTicketEmail = async (row) => {
    if (!row || !row.group_id) {
      showNotification('Không tìm thấy mã đơn hàng để gửi vé.', false);
      return;
    }

    if (row.paid !== true) {
      showNotification('Đơn hàng này chưa hoàn tất thanh toán (paid = false). Chỉ gửi vé cho đơn đã thanh toán.', false);
      return;
    }

    try {
      setSendingEmailId(row.id);
      setEmailRetryInfo((prev) => ({
        ...prev,
        [row.id]: { attempt: 1, maxRetries: 3, status: 'sending' }
      }));

      await sendEmailWithRetry({
        groupId: row.group_id,
        paymentId: row.id,
        buyerPhone: row.buyer_phone,
        maxRetries: 3,
        onAttempt: (attempt, maxRetries, status, error) => {
          setEmailRetryInfo((prev) => ({
            ...prev,
            [row.id]: { attempt, maxRetries, status, error }
          }));
        }
      });

      // Cập nhật trạng thái email_sent = true ngay trong state bảng
      setData((prevData) =>
        prevData.map((item) =>
          item.id === row.id ? { ...item, email_sent: true } : item
        )
      );

      showNotification(`✓ Đã gửi vé thành công đến ${row.buyer_email || row.buyer_name || 'khách hàng'} (Mã: #${row.group_id})!`);
    } catch (err) {
      console.error('Lỗi khi gửi email vé:', err);
      showNotification(`✕ Gửi thất bại sau 3 lần thử: ${err.message || 'Lỗi gửi mail'}. Bạn có thể bấm Thử lại.`, false);
    } finally {
      setSendingEmailId(null);
    }
  };

  // Quét và gửi bù email cho toàn bộ các đơn hàng đã thanh toán nhưng chưa có mail
  const handleScanAndSendAllEmails = async () => {
    try {
      setIsScanningEmails(true);
      setScanProgressText('Đang quét đơn chưa có mail...');

      const scanResult = await scanAndSendUnsentPayments({
        onProgress: (current, total, item) => {
          setScanProgressText(`Đang gửi ${current}/${total} (#${item.group_id})...`);
        }
      });

      if (scanResult.total === 0) {
        showNotification('✓ Tuyệt vời! Tất cả các đơn đã thanh toán đều đã được gửi email vé.');
      } else {
        showNotification(
          `✓ Quét xong: Đã gửi vé thành công cho ${scanResult.sent}/${scanResult.total} đơn hàng${scanResult.failed > 0 ? ` (${scanResult.failed} đơn thất bại)` : ''}!`
        );
        fetchData();
      }
    } catch (scanErr) {
      console.error('Lỗi quét email tự động:', scanErr);
      showNotification(`Lỗi khi quét gửi email: ${scanErr.message}`, false);
    } finally {
      setIsScanningEmails(false);
      setScanProgressText('');
    }
  };

  // Save (Create or Update)
  const handleSave = async (payload, id) => {
    try {
      setActionLoading(true);
      setErrorMsg('');

      if (id) {
        // Update
        const { error } = await supabase
          .from(activeTab)
          .update(payload)
          .eq(currentConfig.primaryKey, id);
        if (error) throw error;

        showNotification(`Cập nhật ${currentConfig.singular} thành công!`);
      } else {
        // Insert
        const { error } = await supabase
          .from(activeTab)
          .insert([payload]);
        if (error) throw error;

        showNotification(`Tạo ${currentConfig.singular} mới thành công!`);

        // Nếu admin tạo bản ghi giao dịch mới trong bảng payment có mã coupon_id -> Giảm lượt còn lại của coupon và tự động vô hiệu nếu về 0
        if (activeTab === 'payment' && payload.coupon_id) {
          try {
            let cData = null;
            const { data } = await supabase
              .from('coupon')
              .select('*')
              .eq('id', payload.coupon_id)
              .maybeSingle();
            cData = data;

            if (!cData) {
              const cpRes = await fetch(`/api/supabase/rest/v1/coupon?id=eq.${payload.coupon_id}`);
              if (cpRes.ok) {
                const list = await cpRes.json();
                if (list.length > 0) cData = list[0];
              }
            }

            if (cData) {
              const curRem = Number(cData.remaining ?? 0);
              const nextRem = Math.max(0, curRem - 1);
              const nextActive = nextRem > 0;

              const cUpdate = { remaining: nextRem, active: nextActive };
              const { error: upErr } = await supabase
                .from('coupon')
                .update(cUpdate)
                .eq('id', cData.id);

              if (upErr) {
                await fetch(`/api/supabase/rest/v1/coupon?id=eq.${cData.id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(cUpdate)
                });
              }

              window.dispatchEvent(new CustomEvent('coupon-updated', {
                detail: { id: cData.id, remaining: nextRem, active: nextActive }
              }));
            }
          } catch (cErr) {
            console.warn('Lỗi tự động giảm coupon khi tạo payment:', cErr);
          }
        }
      }

      setIsEditOpen(false);
      setEditItem(null);
      await fetchData();
      fetchRelationOptions(true);

      // Đồng bộ ngay lập tức sang Landing Page nếu đang chỉnh sửa bảng plan
      if (activeTab === 'plan') {
        try {
          localStorage.removeItem('tohe_custom_plans');
        } catch (e) {}
        window.dispatchEvent(new CustomEvent('plan-updated'));
        try {
          const bc = new BroadcastChannel('tohe_plan_sync');
          bc.postMessage({ type: 'plan-updated', time: Date.now() });
          bc.close();
        } catch (e) {}
      }

      return { success: true };
    } catch (error) {
      console.error('Save error:', error);
      // Ném lỗi ra để EditModal hiển thị ngay trong form
      throw error;
    } finally {
      setActionLoading(false);
    }
  };

  // Toggle coupon status (Vô hiệu hóa hoặc Kích hoạt lại)
  const handleToggleCoupon = async (couponId, newExpiryDate, newActive, newRemaining) => {
    try {
      setActionLoading(true);
      setErrorMsg('');

      const updatePayload = {};
      if (newActive !== undefined) updatePayload.active = newActive;
      if (newExpiryDate !== undefined) updatePayload.expiry_date = newExpiryDate;
      if (newRemaining !== undefined && newRemaining !== null) updatePayload.remaining = newRemaining;

      const { error } = await supabase
        .from('coupon')
        .update(updatePayload)
        .eq('id', couponId);

      if (error) {
        await fetch(`/api/supabase/rest/v1/coupon?id=eq.${couponId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatePayload)
        });
      }

      showNotification(
        newActive
          ? 'Đã kích hoạt lại mã coupon thành công!'
          : 'Đã vô hiệu hóa mã coupon thành công!'
      );

      window.dispatchEvent(new CustomEvent('coupon-updated'));
      setIsToggleCouponOpen(false);
      setToggleCouponItem(null);
      await fetchData();
      fetchRelationOptions(true);
    } catch (error) {
      console.error('Toggle coupon error:', error);
      showNotification(error.message || 'Lỗi cập nhật trạng thái coupon!', false);
    } finally {
      setActionLoading(false);
    }
  };

  // Toggle plan status (Vô hiệu hóa hoặc Kích hoạt lại)
  const handleTogglePlan = async (planId, nextActive) => {
    try {
      setActionLoading(true);
      setErrorMsg('');

      const { error } = await supabase
        .from('plan')
        .update({ active: nextActive })
        .eq('id', planId);

      if (error) {
        const patchRes = await fetch(`/api/supabase/rest/v1/plan?id=eq.${planId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: nextActive })
        });
        if (!patchRes.ok) throw error;
      }

      showNotification(
        nextActive
          ? 'Kích hoạt lại gói dịch vụ thành công!'
          : 'Đã chuyển gói dịch vụ sang trạng thái Vô hiệu hóa!'
      );
      setIsTogglePlanOpen(false);
      setTogglePlanItem(null);
      await fetchData();
      fetchRelationOptions(true);

      // Đồng bộ ngay lập tức sang Landing Page và các tab khác
      try {
        localStorage.removeItem('tohe_custom_plans');
      } catch (e) {}

      window.dispatchEvent(new CustomEvent('plan-updated'));
      try {
        const bc = new BroadcastChannel('tohe_plan_sync');
        bc.postMessage({ type: 'plan-updated', time: Date.now() });
        bc.close();
      } catch (e) {}
    } catch (error) {
      console.error('Toggle plan error:', error);
      showNotification(error.message || 'Lỗi cập nhật trạng thái gói dịch vụ!', false);
    } finally {
      setActionLoading(false);
    }
  };

  // Delete
  const handleDelete = async () => {
    if (!deleteItem || activeTab === 'payment') return;
    try {
      setActionLoading(true);
      setErrorMsg('');

      const id = deleteItem[currentConfig.primaryKey];
      const { error } = await supabase
        .from(activeTab)
        .delete()
        .eq(currentConfig.primaryKey, id);
      if (error) throw error;

      showNotification(`Đã xóa ${currentConfig.singular} thành công!`);
      setIsDeleteOpen(false);
      setDeleteItem(null);
      await fetchData();
      fetchRelationOptions(true);

      // Đồng bộ ngay lập tức sang Landing Page nếu xóa gói ở bảng plan
      if (activeTab === 'plan') {
        try {
          localStorage.removeItem('tohe_custom_plans');
        } catch (e) {}

        window.dispatchEvent(new CustomEvent('plan-updated'));
        try {
          const bc = new BroadcastChannel('tohe_plan_sync');
          bc.postMessage({ type: 'plan-updated', time: Date.now() });
          bc.close();
        } catch (e) {}
      }
    } catch (error) {
      console.error('Delete error:', error);
      showNotification(error.message || 'Không thể xóa bản ghi (có thể do ràng buộc dữ liệu)!', false);
    } finally {
      setActionLoading(false);
    }
  };

  const hasStatusFilter = useMemo(() => {
    return Boolean(
      currentConfig?.hasStatusFilter ||
      activeTab === 'coupon' ||
      currentConfig?.columns?.some((c) => ['active', 'status', 'is_active'].includes(c.key))
    );
  }, [currentConfig, activeTab]);

  // Thống kê số lượng Đang hoạt động / Đã hủy / Tất cả
  const statusCounts = useMemo(() => {
    if (!hasStatusFilter) {
      return { active: data.length, cancelled: 0, all: data.length };
    }
    let active = 0;
    let cancelled = 0;
    data.forEach((row) => {
      const s = checkRecordStatus(activeTab, row);
      if (s === 'active') active++;
      else cancelled++;
    });
    return { active, cancelled, all: data.length };
  }, [data, activeTab, hasStatusFilter]);

  // Lọc theo trạng thái trước
  const statusFilteredData = useMemo(() => {
    if (!hasStatusFilter || statusFilter === 'all') return data;
    return data.filter((row) => checkRecordStatus(activeTab, row) === statusFilter);
  }, [data, activeTab, hasStatusFilter, statusFilter]);

  // Lọc tiếp theo từ khóa tìm kiếm
  const filteredData = useMemo(() => {
    if (!searchTerm.trim()) return statusFilteredData;
    const term = searchTerm.toLowerCase();
    return statusFilteredData.filter((row) =>
      Object.entries(row).some(([_, val]) =>
        val !== null && val !== undefined && String(val).toLowerCase().includes(term)
      )
    );
  }, [statusFilteredData, searchTerm]);

  // Phân trang
  const totalPages = Math.max(1, Math.ceil(filteredData.length / pageSize));
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  }, [filteredData, currentPage, pageSize]);

  // Lookup helper for relations
  const renderCellValue = (row, col) => {
    const val = row[col.key];

    // Đặc biệt cho bảng coupon: hiển thị trạng thái của expiry_date
    if (activeTab === 'coupon' && col.key === 'expiry_date') {
      if (!val) {
        return (
          <span className="cell-date" title="Mã không có hạn sử dụng, luôn có hiệu lực">
            Vô thời hạn
          </span>
        );
      }
      try {
        const d = new Date(val);
        const isExpired = d < new Date();
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <span className="cell-date">
              <Calendar size={13} style={{ marginRight: 4, verticalAlign: 'middle', opacity: 0.7 }} />
              {d.toLocaleString('vi-VN', {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
            {isExpired && (
              <span className="cell-badge cell-disabled">
                Hết hạn
              </span>
            )}
          </div>
        );
      } catch (e) {
        return String(val);
      }
    }

    if (val === null || val === undefined || val === '') {
      return <span className="cell-empty">—</span>;
    }

    if (col.type === 'datetime' || col.type === 'datetime-local') {
      try {
        const d = new Date(val);
        return (
          <span className="cell-date">
            <Calendar size={13} style={{ marginRight: 4, verticalAlign: 'middle', opacity: 0.7 }} />
            {d.toLocaleString('vi-VN', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit'
            })}
          </span>
        );
      } catch (e) {
        return String(val);
      }
    }

    if (col.type === 'number' && (col.key.includes('price') || col.key.includes('amount') || col.key.includes('discount'))) {
      return (
        <span className="cell-badge cell-price">
          {Number(val).toLocaleString('vi-VN')} đ
        </span>
      );
    }

    if (col.key === 'remaining') {
      const num = Number(val);
      return (
        <span className={`cell-badge ${num > 0 ? 'cell-relation' : 'cell-disabled'}`}>
          {num > 0 ? `${num} lượt` : 'Đã hết lượt'}
        </span>
      );
    }

    if (col.key === 'paid') {
      const isPaid = val === true;
      return (
        <span
          className="cell-badge"
          style={{
            background: isPaid ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
            color: isPaid ? '#10b981' : '#fbbf24',
            border: `1px solid ${isPaid ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`
          }}
        >
          {isPaid ? '✓ Đã thanh toán' : 'Chờ thanh toán'}
        </span>
      );
    }

    if (col.key === 'email_sent') {
      const isSent = val === true;
      return (
        <span
          className="cell-badge"
          style={{
            background: isSent ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.12)',
            color: isSent ? '#10b981' : '#f87171',
            border: `1px solid ${isSent ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.3)'}`
          }}
        >
          {isSent ? '✓ Đã gửi' : '✕ Chưa gửi'}
        </span>
      );
    }

    if (col.key === 'active' || col.type === 'boolean') {
      const isActive = val !== false;
      return (
        <span className={`cell-badge ${isActive ? 'cell-relation' : 'cell-disabled'}`}>
          {isActive ? '✓ Đang hoạt động' : '✕ Đã hủy'}
        </span>
      );
    }

    if (col.type === 'relation') {
      const opts = relationOptions[col.relationTable] || [];
      const matched = opts.find((o) => o.id === val);
      if (matched) {
        let displayVal = matched[col.relationDisplay] || matched.name || matched.code || val;
        if (col.relationTable === 'registration' && matched.phone) {
          displayVal = `${matched.name || 'Không tên'} | ${matched.phone}`;
        }
        if (col.relationTable === 'coupon') {
          const disc = matched.discount ?? matched.amount;
          if (disc !== undefined && disc !== null) {
            displayVal = `${matched.code || val} | Giảm ${Number(disc).toLocaleString('vi-VN')} đ`;
          }
        }
        return (
          <span className="cell-badge cell-relation">
            {displayVal}
          </span>
        );
      }
      return <span className="cell-code" title={val}>{val.slice(0, 8)}...</span>;
    }

    if (col.key === 'code' || col.key === 'group_id') {
      return <span className="cell-badge cell-code-tag">{val}</span>;
    }

    return String(val);
  };

  return (
    <div className="admin-container" style={hideTopHeader ? { padding: 0, gap: '1.25rem' } : {}}>
      {/* Top Navbar */}
      {!hideTopHeader && (
        <header className="admin-header">
          <div className="admin-brand">
            <div className="brand-logo">
              <img
                src="/to-he-mascot-run.webp"
                alt="Tò He Ngựa Hé"
                style={{ width: '28px', height: '28px', objectFit: 'contain' }}
              />
            </div>
            <div>
              <h1 className="brand-title">Tò He Ngựa Hé - Quản Trị</h1>
              <p className="brand-subtitle">Hệ thống cơ sở dữ liệu Supabase Realtime</p>
            </div>
          </div>

          <div className="admin-user-info">
            {onGoHome && (
              <button 
                type="button" 
                className="btn btn-home" 
                onClick={onGoHome} 
                title="Quay về xem Landing Page"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.45rem 0.85rem',
                  borderRadius: 'var(--radius-sm, 8px)',
                  background: 'var(--tag-bg)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--tag-border)',
                  cursor: 'pointer',
                  fontSize: '0.82rem',
                  fontWeight: '600',
                  transition: 'all 0.2s'
                }}
              >
                <Home size={15} style={{ color: 'var(--accent-gold)' }} />
                <span className="hide-mobile">Trang Chủ</span>
              </button>
            )}
            {onToggleTheme && (
              <button
                type="button"
                className="btn btn-theme-toggle"
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.45rem 0.85rem',
                  borderRadius: 'var(--radius-sm, 8px)',
                  background: 'var(--tag-bg)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--tag-border)',
                  cursor: 'pointer',
                  fontSize: '0.82rem',
                  fontWeight: '600',
                  transition: 'all 0.2s'
                }}
              >
                {theme === 'dark' ? (
                  <>
                    <Sun size={15} style={{ color: 'var(--accent-gold)' }} />
                    <span className="hide-mobile">Sáng</span>
                  </>
                ) : (
                  <>
                    <Moon size={15} style={{ color: 'var(--accent-teal)' }} />
                    <span className="hide-mobile">Tối</span>
                  </>
                )}
              </button>
            )}
            <div className="user-pill">
              <div className="user-dot" />
              <span className="user-email-text">{user?.email || 'Quản trị viên'}</span>
            </div>
            <button className="btn btn-logout" onClick={onSignOut} title="Đăng xuất">
              <LogOut size={16} />
              <span className="hide-mobile">Đăng xuất</span>
            </button>
          </div>
        </header>
      )}

      {/* Global Alerts */}
      {errorMsg && (
        <div className="alert alert-error" style={{ margin: '1rem 0' }}>
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="alert alert-success" style={{ margin: '1rem 0' }}>
          <CheckCircle2 size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Table Navigation Tabs */}
      <nav className="table-nav-tabs">
        {Object.values(TABLE_CONFIGS).map((cfg) => {
          const IconComp = TAB_ICONS[cfg.id] || Layers;
          const isActive = activeTab === cfg.id;
          return (
            <button
              key={cfg.id}
              type="button"
              className={`nav-tab-btn ${isActive ? 'active' : ''}`}
              onClick={() => setActiveTab(cfg.id)}
              title={cfg.label}
            >
              <IconComp size={16} />
              <span className="tab-label">{TAB_SHORT_LABELS[cfg.id] || cfg.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content Area */}
      <div className="admin-card">
        {/* Table Action Toolbar */}
        <div className="table-toolbar">
          <div className="toolbar-left">
            <h2 className="table-title">{currentConfig.label}</h2>
            <span className="row-counter">
              {loading ? 'Đang tải...' : `${filteredData.length} bản ghi`}
            </span>

            {/* Các nút tách Đang hoạt động / Đã hủy cho bảng tương ứng */}
            {hasStatusFilter && (
              <div className="status-subnav-group">
                <button
                  type="button"
                  className={`status-subnav-btn tab-active ${statusFilter === 'active' ? 'active' : ''}`}
                  onClick={() => {
                    setStatusFilter('active');
                    setCurrentPage(1);
                  }}
                  title={`Đang hoạt động (${statusCounts.active})`}
                >
                  <CheckCircle2 size={14} />
                  <span>Đang hoạt động</span>
                  <span className="status-count-pill">{statusCounts.active}</span>
                </button>

                <button
                  type="button"
                  className={`status-subnav-btn tab-cancelled ${statusFilter === 'cancelled' ? 'active' : ''}`}
                  onClick={() => {
                    setStatusFilter('cancelled');
                    setCurrentPage(1);
                  }}
                  title={`Đã hủy (${statusCounts.cancelled})`}
                >
                  <Ban size={14} />
                  <span>Đã hủy</span>
                  <span className="status-count-pill">{statusCounts.cancelled}</span>
                </button>

                <button
                  type="button"
                  className={`status-subnav-btn tab-all ${statusFilter === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    setStatusFilter('all');
                    setCurrentPage(1);
                  }}
                  title={`Tất cả (${statusCounts.all})`}
                >
                  <Layers size={14} />
                  <span>Tất cả</span>
                  <span className="status-count-pill">{statusCounts.all}</span>
                </button>
              </div>
            )}
          </div>

          <div className="toolbar-actions">
            <div className="search-bar">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                placeholder="Tìm kiếm nhanh..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>

            <button
              className="btn btn-secondary-action"
              onClick={fetchData}
              disabled={loading}
              title="Làm mới"
            >
              <RefreshCw size={16} className={loading ? 'spin-icon' : ''} />
              <span className="hide-mobile">Làm mới</span>
            </button>

            {activeTab === 'payment' && (
              <button
                type="button"
                className="btn btn-secondary-action"
                onClick={handleScanAndSendAllEmails}
                disabled={isScanningEmails || loading}
                title="Tự động quét bảng payment và gửi bù vé cho các đơn đã thanh toán nhưng chưa có email (quét định kỳ 30p-1h)"
                style={{
                  borderColor: 'rgba(16, 185, 129, 0.4)',
                  color: '#10b981',
                  background: 'rgba(16, 185, 129, 0.08)'
                }}
              >
                {isScanningEmails ? (
                  <RefreshCw size={16} className="spin-icon" />
                ) : (
                  <MailCheck size={16} />
                )}
                <span className="hide-mobile">
                  {isScanningEmails ? (scanProgressText || 'Đang quét...') : 'Quét & Gửi bù vé'}
                </span>
              </button>
            )}

            <button
              className="btn btn-primary-action"
              onClick={() => {
                setEditItem(null);
                setIsEditOpen(true);
              }}
              title={`Thêm ${currentConfig.singular}`}
            >
              <Plus size={18} />
              <span className="hide-mobile">{`Thêm ${currentConfig.singular}`}</span>
            </button>
          </div>
        </div>

        {/* Tự động chuyển đổi sang dạng Card trên màn hình mobile / hẹp */}
        {isMobile ? (
          <div className="admin-cards-container">
            {loading ? (
              <div className="cards-loading-state">
                <RefreshCw size={24} className="spin-icon" />
                <span>Đang tải dữ liệu từ Supabase...</span>
              </div>
            ) : filteredData.length === 0 ? (
              <div className="cards-empty-state">
                <div className="empty-icon-circle">
                  {hasStatusFilter && statusFilter === 'active' ? (
                    <CheckCircle2 size={28} style={{ color: '#10b981' }} />
                  ) : hasStatusFilter && statusFilter === 'cancelled' ? (
                    <Ban size={28} style={{ color: '#ef4444' }} />
                  ) : (
                    React.createElement(TAB_ICONS[activeTab] || Layers, { size: 28 })
                  )}
                </div>
                <h4>
                  {hasStatusFilter && statusFilter === 'active'
                    ? `Không có ${currentConfig.singular.toLowerCase()} nào đang hoạt động`
                    : hasStatusFilter && statusFilter === 'cancelled'
                    ? `Không có ${currentConfig.singular.toLowerCase()} nào đã bị hủy`
                    : `Chưa có dữ liệu nào trong bảng ${currentConfig.id}`}
                </h4>
                <p>
                  {hasStatusFilter && statusFilter === 'active'
                    ? `Các ${currentConfig.singular.toLowerCase()} có thể đã hết hạn, hết lượt dùng hoặc đang ở mục "Đã hủy".`
                    : hasStatusFilter && statusFilter === 'cancelled'
                    ? `Tất cả các ${currentConfig.singular.toLowerCase()} hiện đều đang trong trạng thái hoạt động tốt.`
                    : `Nhấn vào nút "Thêm ${currentConfig.singular}" bên trên để tạo bản ghi đầu tiên.`}
                </p>
              </div>
            ) : (
              paginatedData.map((row, index) => {
                const isCouponExpired = Boolean(
                  row.active === false ||
                  (row.remaining !== null && row.remaining !== undefined && Number(row.remaining) <= 0) ||
                  (row.expiry_date && new Date(row.expiry_date) < new Date())
                );
                const isPlanDisabled = Boolean(row.active === false);
                const isItemDisabled = activeTab === 'coupon' ? isCouponExpired : (activeTab === 'plan' ? isPlanDisabled : false);
                const rowNumber = (currentPage - 1) * pageSize + index + 1;

                return (
                  <div className="admin-data-card" key={row[currentConfig.primaryKey] || index}>
                    {/* Header Card: STT, Mã/Tên, Giá/Trạng thái */}
                    <div className="data-card-header">
                      <div className="data-card-header-left">
                        <span className="data-card-stt">#{rowNumber}</span>
                        <div className="data-card-main-title">
                          {activeTab === 'coupon' && (
                            <span className="cell-badge cell-code-tag" style={{ fontSize: '0.9rem', padding: '0.22rem 0.6rem' }}>
                              {row.code || 'MÃ COUPON'}
                            </span>
                          )}
                          {activeTab === 'plan' && (
                            <strong className="data-card-title-text">{row.name || 'Gói dịch vụ'}</strong>
                          )}
                          {activeTab === 'registration' && (
                            <strong className="data-card-title-text">{row.name || 'Khách đăng ký'}</strong>
                          )}
                          {activeTab === 'payment' && (
                            <strong className="data-card-title-text">{row.buyer_name || 'Khách thanh toán'}</strong>
                          )}
                        </div>
                      </div>

                      <div className="data-card-header-right">
                        {activeTab === 'coupon' && (
                          <span className={`cell-badge ${isCouponExpired ? 'cell-disabled' : 'cell-active'}`} style={{ fontSize: '0.76rem' }}>
                            {isCouponExpired ? '✕ Đã hủy' : '✓ Hoạt động'}
                          </span>
                        )}
                        {activeTab === 'plan' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            <span className={`cell-badge ${isPlanDisabled ? 'cell-disabled' : 'cell-active'}`} style={{ fontSize: '0.76rem' }}>
                              {isPlanDisabled ? '✕ Đã hủy' : '✓ Hoạt động'}
                            </span>
                            {row.price && (
                              <span className="cell-badge cell-price" style={{ fontSize: '0.82rem' }}>
                                {Number(row.price).toLocaleString('vi-VN')} đ
                              </span>
                            )}
                          </div>
                        )}
                        {activeTab === 'payment' && row.amount !== undefined && (
                          <span className="cell-badge cell-price" style={{ fontSize: '0.82rem' }}>
                            {Number(row.amount).toLocaleString('vi-VN')} đ
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Danh sách các trường dữ liệu hiển thị gọn gàng */}
                    <div className="data-card-fields-grid">
                      {currentConfig.columns
                        .filter((c) => !c.hideInTable && !(activeTab === 'coupon' && c.key === 'code'))
                        .map((col) => (
                          <div className="data-card-field-row" key={col.key}>
                            <span className="data-card-field-key">{col.label}:</span>
                            <span className="data-card-field-val">{renderCellValue(row, col)}</span>
                          </div>
                        ))}
                    </div>

                    {/* Nút hành động to, dễ ấn trên cảm ứng điện thoại */}
                    <div className="data-card-actions">
                      {activeTab === 'payment' && (
                        <button
                          type="button"
                          className={`data-card-action-btn ${row.email_sent ? 'card-resend-email-btn' : 'card-send-email-btn'}`}
                          disabled={sendingEmailId === row.id || row.paid !== true}
                          title={
                            row.paid !== true
                              ? 'Đơn chưa thanh toán'
                              : row.email_sent
                              ? 'Gửi lại email vé xác nhận'
                              : 'Gửi email vé xác nhận'
                          }
                          onClick={() => handleSendTicketEmail(row)}
                        >
                          {sendingEmailId === row.id ? (
                            <>
                              <RefreshCw size={16} className="spin-icon" />
                              <span>
                                {emailRetryInfo[row.id]?.status === 'retrying'
                                  ? `Thử lại (${emailRetryInfo[row.id]?.attempt}/3)...`
                                  : `Đang gửi (${emailRetryInfo[row.id]?.attempt || 1}/3)...`}
                              </span>
                            </>
                          ) : row.email_sent ? (
                            <>
                              <RotateCcw size={16} />
                              <span>Gửi lại vé</span>
                            </>
                          ) : (
                            <>
                              <Mail size={16} />
                              <span>Gửi vé mail</span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        className="data-card-action-btn card-edit-btn"
                        title="Chỉnh sửa bản ghi"
                        onClick={() => {
                          setEditItem(row);
                          setIsEditOpen(true);
                        }}
                      >
                        <Edit2 size={16} />
                        <span>Chỉnh sửa</span>
                      </button>

                      {activeTab === 'coupon' || activeTab === 'plan' ? (
                        <button
                          type="button"
                          className={`data-card-action-btn ${isItemDisabled ? 'card-activate-btn' : 'card-deactivate-btn'}`}
                          title={
                            isItemDisabled
                              ? (activeTab === 'coupon' ? 'Kích hoạt lại mã coupon' : 'Kích hoạt lại gói dịch vụ')
                              : (activeTab === 'coupon' ? 'Vô hiệu hóa mã coupon' : 'Vô hiệu hóa gói dịch vụ')
                          }
                          onClick={() => {
                            if (activeTab === 'coupon') {
                              setToggleCouponItem(row);
                              setIsToggleCouponOpen(true);
                            } else {
                              setTogglePlanItem(row);
                              setIsTogglePlanOpen(true);
                            }
                          }}
                        >
                          {isItemDisabled ? <CheckCircle size={16} /> : <Ban size={16} />}
                          <span>{isItemDisabled ? 'Kích hoạt' : 'Vô hiệu'}</span>
                        </button>
                      ) : activeTab === 'payment' ? null : (
                        <button
                          type="button"
                          className="data-card-action-btn card-delete-btn"
                          title="Xóa bản ghi"
                          onClick={() => {
                            setDeleteItem(row);
                            setIsDeleteOpen(true);
                          }}
                        >
                          <Trash2 size={16} />
                          <span>Xóa</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          /* Chế độ xem dạng Bảng truyền thống (Desktop / Màn hình rộng) */
          <div className="data-table-wrapper">
            <table className="custom-table">
              <thead>
                <tr>
                  <th style={{ width: '60px', textAlign: 'center' }}>STT</th>
                  {currentConfig.columns
                    .filter((c) => !c.hideInTable)
                    .map((col) => (
                      <th key={col.key}>{col.label}</th>
                    ))}
                  <th
                    style={{
                      width: activeTab === 'coupon' ? '220px' : (activeTab === 'payment' ? '200px' : '165px'),
                      minWidth: activeTab === 'coupon' ? '220px' : (activeTab === 'payment' ? '200px' : '165px'),
                      textAlign: 'center',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={currentConfig.columns.filter((c) => !c.hideInTable).length + 2}
                      className="table-state-cell"
                    >
                      <div className="loading-state">
                        <RefreshCw size={24} className="spin-icon" />
                        <span>Đang tải dữ liệu từ Supabase...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredData.length === 0 ? (
                  <tr>
                    <td
                      colSpan={currentConfig.columns.filter((c) => !c.hideInTable).length + 2}
                      className="table-state-cell"
                    >
                      <div className="empty-state">
                        <div className="empty-icon-circle">
                          {hasStatusFilter && statusFilter === 'active' ? (
                            <CheckCircle2 size={28} style={{ color: '#10b981' }} />
                          ) : hasStatusFilter && statusFilter === 'cancelled' ? (
                            <Ban size={28} style={{ color: '#ef4444' }} />
                          ) : (
                            React.createElement(TAB_ICONS[activeTab] || Layers, { size: 28 })
                          )}
                        </div>
                        <h4>
                          {hasStatusFilter && statusFilter === 'active'
                            ? `Không có ${currentConfig.singular.toLowerCase()} nào đang hoạt động`
                            : hasStatusFilter && statusFilter === 'cancelled'
                            ? `Không có ${currentConfig.singular.toLowerCase()} nào đã bị hủy`
                            : `Chưa có dữ liệu nào trong bảng ${currentConfig.id}`}
                        </h4>
                        <p>
                          {hasStatusFilter && statusFilter === 'active'
                            ? `Các ${currentConfig.singular.toLowerCase()} có thể đã hết hạn, hết lượt dùng hoặc đang ở mục "Đã hủy".`
                            : hasStatusFilter && statusFilter === 'cancelled'
                            ? `Tất cả các ${currentConfig.singular.toLowerCase()} hiện đều đang trong trạng thái hoạt động tốt.`
                            : `Nhấn vào nút "Thêm ${currentConfig.singular}" bên trên để tạo bản ghi đầu tiên.`}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedData.map((row, index) => {
                    const isCouponExpired = Boolean(
                      row.active === false ||
                      (row.remaining !== null && row.remaining !== undefined && Number(row.remaining) <= 0) ||
                      (row.expiry_date && new Date(row.expiry_date) < new Date())
                    );
                    const isPlanDisabled = Boolean(row.active === false);
                    const isItemDisabled = activeTab === 'coupon' ? isCouponExpired : (activeTab === 'plan' ? isPlanDisabled : false);
                    const rowNumber = (currentPage - 1) * pageSize + index + 1;

                    return (
                      <tr key={row[currentConfig.primaryKey] || index}>
                        <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                          {rowNumber}
                        </td>
                        {currentConfig.columns
                          .filter((c) => !c.hideInTable)
                          .map((col) => (
                            <td key={col.key}>{renderCellValue(row, col)}</td>
                          ))}
                        <td style={{ textAlign: 'center' }}>
                          <div className="action-buttons-group">
                            {activeTab === 'payment' && (
                              <button
                                type="button"
                                className={`action-btn ${row.email_sent ? 'resend-email-btn' : 'send-email-btn'}`}
                                disabled={sendingEmailId === row.id || row.paid !== true}
                                title={
                                  row.paid !== true
                                    ? 'Đơn chưa thanh toán'
                                    : row.email_sent
                                    ? 'Gửi lại email vé xác nhận'
                                    : 'Gửi email vé xác nhận'
                                }
                                onClick={() => handleSendTicketEmail(row)}
                              >
                                {sendingEmailId === row.id ? (
                                  <>
                                    <RefreshCw size={14} className="spin-icon" />
                                    <span className="btn-text">
                                      {emailRetryInfo[row.id]?.status === 'retrying'
                                        ? `Thử lại (${emailRetryInfo[row.id]?.attempt}/3)...`
                                        : `Đang gửi (${emailRetryInfo[row.id]?.attempt || 1}/3)...`}
                                    </span>
                                  </>
                                ) : row.email_sent ? (
                                  <>
                                    <RotateCcw size={14} />
                                    <span className="btn-text">Gửi lại</span>
                                  </>
                                ) : (
                                  <>
                                    <Mail size={14} />
                                    <span className="btn-text">Gửi vé</span>
                                  </>
                                )}
                              </button>
                            )}

                            <button
                              className="action-btn edit-btn"
                              title="Chỉnh sửa bản ghi"
                              onClick={() => {
                                setEditItem(row);
                                setIsEditOpen(true);
                              }}
                            >
                              <Edit2 size={15} />
                              <span className="btn-text">Sửa</span>
                            </button>

                            {activeTab === 'coupon' || activeTab === 'plan' ? (
                              /* Riêng bảng coupon và plan: Nút Vô hiệu hóa / Kích hoạt lại tránh lỗi khóa ngoại */
                              <button
                                className={`action-btn ${isItemDisabled ? 'activate-btn' : 'deactivate-btn'}`}
                                title={
                                  isItemDisabled
                                    ? (activeTab === 'coupon' ? 'Kích hoạt lại mã coupon' : 'Kích hoạt lại gói dịch vụ')
                                    : (activeTab === 'coupon' ? 'Vô hiệu hóa mã coupon' : 'Vô hiệu hóa gói dịch vụ')
                                }
                                onClick={() => {
                                  if (activeTab === 'coupon') {
                                    setToggleCouponItem(row);
                                    setIsToggleCouponOpen(true);
                                  } else {
                                    setTogglePlanItem(row);
                                    setIsTogglePlanOpen(true);
                                  }
                                }}
                              >
                                {isItemDisabled ? <CheckCircle size={15} /> : <Ban size={15} />}
                                <span className="btn-text">
                                  {isItemDisabled ? 'Kích hoạt' : 'Vô hiệu'}
                                </span>
                              </button>
                            ) : activeTab === 'payment' ? null : (
                              /* Các bảng khác (registration): Nút Xóa thông thường */
                              <button
                                className="action-btn delete-btn"
                                title="Xóa bản ghi"
                                onClick={() => {
                                  setDeleteItem(row);
                                  setIsDeleteOpen(true);
                                }}
                              >
                                <Trash2 size={15} />
                                <span className="btn-text">Xóa</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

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
              Hiển thị {(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, filteredData.length)} / {filteredData.length} bản ghi
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn"
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: 'var(--radius-xs, 6px)',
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
                  borderRadius: 'var(--radius-xs, 6px)',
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

      {/* Popout Edit / Add Modal */}
      <EditModal
        isOpen={isEditOpen}
        onClose={() => {
          setIsEditOpen(false);
          setEditItem(null);
        }}
        onSave={handleSave}
        config={currentConfig}
        initialData={editItem}
        relationOptions={relationOptions}
        loading={actionLoading}
      />

      {/* Toggle Coupon Modal (Vô hiệu hóa / Kích hoạt lại) */}
      <ToggleCouponModal
        isOpen={isToggleCouponOpen}
        onClose={() => {
          setIsToggleCouponOpen(false);
          setToggleCouponItem(null);
        }}
        onConfirm={handleToggleCoupon}
        coupon={toggleCouponItem}
        loading={actionLoading}
      />

      {/* Toggle Plan Modal (Vô hiệu hóa / Kích hoạt lại) */}
      <TogglePlanModal
        isOpen={isTogglePlanOpen}
        onClose={() => {
          setIsTogglePlanOpen(false);
          setTogglePlanItem(null);
        }}
        onConfirm={handleTogglePlan}
        plan={togglePlanItem}
        loading={actionLoading}
      />

      {/* Confirm Delete Dialog (Cho bảng registration) */}
      <DeleteConfirmModal
        isOpen={isDeleteOpen}
        onClose={() => {
          setIsDeleteOpen(false);
          setDeleteItem(null);
        }}
        onConfirm={handleDelete}
        itemTitle={
          deleteItem
            ? deleteItem.title ||
              deleteItem.name ||
              deleteItem.code ||
              (deleteItem.amount ? `${deleteItem.amount.toLocaleString()} đ` : deleteItem.id)
            : ''
        }
        loading={actionLoading}
      />
    </div>
  );
}

export default memo(DataManager);
