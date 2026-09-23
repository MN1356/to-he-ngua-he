import React, { useState, useEffect } from 'react';
import { Search, Phone, Tag, X, AlertCircle, Loader2, Sparkles, ArrowRight } from 'lucide-react';
import { lookupPayment, restoreFromLocalStorage } from '../utils/lookupService';
import '../lookup.css';

export default function LookupModal({
  isOpen,
  onClose,
  onLookupSuccess
}) {
  const [phone, setPhone] = useState('');
  const [groupId, setGroupId] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recentOrderSuggestion, setRecentOrderSuggestion] = useState(null);

  // Khôi phục gợi ý từ localStorage khi mở modal
  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      setLoading(false);

      // 1. Kiểm tra cache tra cứu trước đó
      const cached = restoreFromLocalStorage();
      const savedLookupRaw = localStorage.getItem('cached_payment_lookup');
      if (savedLookupRaw) {
        try {
          const parsed = JSON.parse(savedLookupRaw);
          if (parsed?.phone && parsed?.group_id) {
            setRecentOrderSuggestion({
              phone: parsed.phone,
              groupId: parsed.group_id,
              source: 'lần tra cứu trước'
            });
          }
        } catch (e) {}
      }

      // 2. Nếu chưa có, kiểm tra đơn hàng vừa đăng ký
      if (!recentOrderSuggestion) {
        try {
          const pendingOrder = localStorage.getItem('tohe_pending_order');
          if (pendingOrder) {
            const parsed = JSON.parse(pendingOrder);
            const draft = localStorage.getItem('tohe_registration_draft');
            const draftParsed = draft ? JSON.parse(draft) : null;
            if (parsed?.orderCode) {
              setRecentOrderSuggestion({
                phone: draftParsed?.phone || '',
                groupId: parsed.orderCode,
                source: 'đơn đăng ký gần nhất'
              });
            }
          }
        } catch (e) {}
      }
    }
  }, [isOpen]);

  // Đóng bằng phím Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApplySuggestion = () => {
    if (recentOrderSuggestion) {
      if (recentOrderSuggestion.phone) setPhone(recentOrderSuggestion.phone);
      if (recentOrderSuggestion.groupId) setGroupId(recentOrderSuggestion.groupId);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanPhone = phone.trim();
    const cleanGroupId = groupId.trim().toUpperCase();

    if (!cleanPhone || !cleanGroupId) {
      setErrorMsg('Vui lòng nhập đầy đủ Số điện thoại và Mã tra cứu.');
      alert('Vui lòng nhập đầy đủ Số điện thoại và Mã tra cứu.');
      return;
    }

    try {
      setLoading(true);
      const data = await lookupPayment(cleanPhone, cleanGroupId, {
        silentAlert: false,
        onError: (err) => setErrorMsg(err)
      });

      if (data) {
        // Tra cứu thành công -> Đóng popup và chuyển hướng sang trang riêng
        onClose();
        if (onLookupSuccess) {
          onLookupSuccess({
            phone: cleanPhone,
            groupId: cleanGroupId,
            data
          });
        }
      }
    } catch (err) {
      console.error('Lỗi khi tra cứu:', err);
      setErrorMsg('Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="lookup-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lookup-modal-title"
    >
      <div className="lookup-modal-container">
        {/* Nút đóng modal */}
        <button
          type="button"
          className="lookup-modal-close-btn"
          onClick={onClose}
          aria-label="Đóng cửa sổ tra cứu"
        >
          <X size={18} />
        </button>

        {/* Header Modal */}
        <div className="lookup-modal-header">
          <div className="lookup-modal-icon-badge">
            <Search size={26} />
          </div>
          <h2 id="lookup-modal-title" className="lookup-modal-title">
            Tra Cứu Thông Tin Vé
          </h2>
          <p className="lookup-modal-subtitle">
            Nhập số điện thoại và mã đăng ký của bạn để kiểm tra trạng thái thanh toán & thông tin người tham gia workshop.
          </p>
        </div>

        {/* Form Tra Cứu */}
        <form className="lookup-form" onSubmit={handleSubmit}>
          {/* Số điện thoại */}
          <div className="lookup-form-group">
            <label className="lookup-form-label" htmlFor="lookup-phone">
              <span>
                Số điện thoại người mua
                <span className="lookup-form-label-required">*</span>
              </span>
            </label>
            <div className="lookup-input-wrapper">
              <Phone size={17} className="lookup-input-icon" />
              <input
                id="lookup-phone"
                type="tel"
                className="lookup-input"
                placeholder="VD: 0912345678"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoFocus
                required
              />
            </div>
          </div>

          {/* Mã tra cứu / Group ID */}
          <div className="lookup-form-group">
            <div className="lookup-form-label">
              <span>
                Mã tra cứu đơn hàng
                <span className="lookup-form-label-required">*</span>
              </span>
              {recentOrderSuggestion && (
                <button
                  type="button"
                  className="lookup-quick-fill-tag"
                  onClick={handleApplySuggestion}
                  title={`Điền từ ${recentOrderSuggestion.source}`}
                >
                  Gợi ý: {recentOrderSuggestion.groupId}
                </button>
              )}
            </div>
            <div className="lookup-input-wrapper">
              <Tag size={17} className="lookup-input-icon" />
              <input
                id="lookup-group-id"
                type="text"
                className="lookup-input code-input"
                placeholder="VD: THNH-1234-5678 hoặc THNH1234"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value.toUpperCase())}
                required
              />
            </div>
            <div className="lookup-form-hint">
              Mã được cấp sau khi bạn hoàn tất bước đăng ký hoặc nhận qua thông báo.
            </div>
          </div>

          {/* Lỗi nếu có */}
          {errorMsg && (
            <div className="lookup-error-banner" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>{errorMsg}</div>
            </div>
          )}

          {/* Nút gửi */}
          <button
            type="submit"
            className="lookup-btn-submit"
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 size={18} className="lookup-spin" />
                <span>Đang tra cứu dữ liệu...</span>
              </>
            ) : (
              <>
                <Search size={18} />
                <span>Tra cứu & Xem chi tiết</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
