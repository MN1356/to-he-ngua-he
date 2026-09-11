import React, { useState, useEffect } from 'react';
import { Ban, CheckCircle, X, Calendar } from 'lucide-react';

export default function ToggleCouponModal({ isOpen, onClose, onConfirm, coupon, loading }) {
  const [newExpiry, setNewExpiry] = useState('');

  const isExpired = Boolean(coupon?.expiry_date && new Date(coupon.expiry_date) < new Date());

  useEffect(() => {
    if (isOpen && coupon) {
      if (isExpired) {
        // Gợi ý gia hạn thêm 30 ngày kể từ hiện tại
        const d = new Date();
        d.setDate(d.getDate() + 30);
        setNewExpiry(d.toISOString().slice(0, 16));
      } else {
        setNewExpiry('');
      }
    }
  }, [isOpen, coupon, isExpired]);

  if (!isOpen || !coupon) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isExpired) {
      // Kích hoạt lại: đổi ngày hết hạn thành ngày trong tương lai
      onConfirm(coupon.id, newExpiry ? new Date(newExpiry).toISOString() : null);
    } else {
      // Vô hiệu hóa: set ngày hết hạn thành quá khứ (ngày hôm qua)
      const past = new Date();
      past.setDate(past.getDate() - 1);
      onConfirm(coupon.id, past.toISOString());
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div
          className="confirm-icon-box"
          style={{
            background: isExpired ? 'rgba(16, 185, 129, 0.15)' : 'rgba(234, 179, 8, 0.15)'
          }}
        >
          {isExpired ? (
            <CheckCircle size={32} color="#10b981" />
          ) : (
            <Ban size={32} color="#eab308" />
          )}
        </div>

        <h3>{isExpired ? 'Kích hoạt lại Mã Coupon' : 'Vô hiệu hóa Mã Coupon'}</h3>

        <p className="confirm-text" style={{ marginTop: '0.5rem' }}>
          Mã coupon: <strong style={{ color: 'var(--accent-gold)' }}>{coupon.code}</strong>
          <br />
          {isExpired ? (
            <span>Mã này hiện đang hết hạn. Bạn có thể chọn ngày hết hạn mới để kích hoạt lại.</span>
          ) : (
            <span>Hệ thống sẽ đặt ngày hết hạn về quá khứ để ngừng áp dụng mà <strong>không xóa bản ghi</strong>, giúp an toàn tuyệt đối cho các giao dịch liên kết.</span>
          )}
        </p>

        <form onSubmit={handleSubmit} style={{ width: '100%', marginTop: '1.25rem' }}>
          {isExpired && (
            <div className="form-group" style={{ textAlign: 'left', marginBottom: '1.25rem' }}>
              <label htmlFor="newExpiry">
                Chọn ngày hết hạn mới <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                id="newExpiry"
                type="datetime-local"
                className="form-input"
                value={newExpiry}
                onChange={(e) => setNewExpiry(e.target.value)}
                required
              />
            </div>
          )}

          <div className="modal-actions" style={{ margin: 0, width: '100%' }}>
            <button
              type="button"
              className="secondary-btn"
              onClick={onClose}
              disabled={loading}
              style={{ margin: 0 }}
            >
              Hủy
            </button>
            <button
              type="submit"
              className={`btn ${isExpired ? 'btn-activate' : 'btn-deactivate'}`}
              disabled={loading}
            >
              {isExpired ? <CheckCircle size={16} /> : <Ban size={16} />}
              {loading ? 'Đang xử lý...' : isExpired ? 'Kích hoạt lại' : 'Vô hiệu hóa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
