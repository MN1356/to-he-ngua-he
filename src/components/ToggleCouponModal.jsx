import React, { useState, useEffect } from 'react';
import { Ban, CheckCircle, X, Calendar } from 'lucide-react';

export default function ToggleCouponModal({ isOpen, onClose, onConfirm, coupon, loading }) {
  const [newExpiry, setNewExpiry] = useState('');
  const [newRemaining, setNewRemaining] = useState(50);

  const isDeactivated = Boolean(
    coupon?.active === false ||
    (coupon?.remaining !== null && coupon?.remaining !== undefined && Number(coupon.remaining) <= 0) ||
    (coupon?.expiry_date && new Date(coupon.expiry_date) < new Date())
  );

  const isRemainingZero = Boolean(coupon?.remaining !== null && coupon?.remaining !== undefined && Number(coupon.remaining) <= 0);
  const isDateExpired = Boolean(coupon?.expiry_date && new Date(coupon.expiry_date) < new Date());

  useEffect(() => {
    if (isOpen && coupon) {
      if (isDateExpired) {
        // Gợi ý gia hạn thêm 30 ngày kể từ hiện tại
        const d = new Date();
        d.setDate(d.getDate() + 30);
        setNewExpiry(d.toISOString().slice(0, 16));
      } else if (coupon.expiry_date) {
        try {
          setNewExpiry(new Date(coupon.expiry_date).toISOString().slice(0, 16));
        } catch (e) {
          setNewExpiry('');
        }
      } else {
        setNewExpiry('');
      }

      setNewRemaining(Number(coupon.remaining) > 0 ? Number(coupon.remaining) : 50);
    }
  }, [isOpen, coupon, isDateExpired]);

  if (!isOpen || !coupon) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isDeactivated) {
      // Kích hoạt lại: active = true, cập nhật số lượt mới (nếu lượt cũ <= 0) và ngày hết hạn mới
      const finalExpiry = newExpiry ? new Date(newExpiry).toISOString() : (coupon.expiry_date || null);
      const finalRemaining = Math.max(1, parseInt(newRemaining, 10) || 50);
      onConfirm(coupon.id, finalExpiry, true, finalRemaining);
    } else {
      // Vô hiệu hóa: active = false (giữ nguyên ngày hết hạn và số lượt để an toàn dữ liệu)
      onConfirm(coupon.id, coupon.expiry_date, false, coupon.remaining);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div
          className="confirm-icon-box"
          style={{
            background: isDeactivated ? 'rgba(16, 185, 129, 0.15)' : 'rgba(234, 179, 8, 0.15)'
          }}
        >
          {isDeactivated ? (
            <CheckCircle size={32} color="#10b981" />
          ) : (
            <Ban size={32} color="#eab308" />
          )}
        </div>

        <h3>{isDeactivated ? 'Kích hoạt lại Mã Coupon' : 'Vô hiệu hóa Mã Coupon'}</h3>

        <p className="confirm-text" style={{ marginTop: '0.5rem' }}>
          Mã coupon: <strong style={{ color: 'var(--accent-gold)' }}>{coupon.code}</strong>
          <br />
          {isDeactivated ? (
            <span>
              Mã này hiện đang bị tạm khóa hoặc hết lượt sử dụng. Bạn có thể kích hoạt lại và bổ sung lượt dùng để khách hàng tiếp tục sử dụng.
            </span>
          ) : (
            <span>
              Hệ thống sẽ chuyển trạng thái sang <strong>Vô hiệu hóa</strong> mà <strong>không xóa bản ghi</strong>, đảm bảo an toàn tuyệt đối cho các giao dịch lịch sử.
            </span>
          )}
        </p>

        <form onSubmit={handleSubmit} style={{ width: '100%', marginTop: '1.25rem' }}>
          {isDeactivated && (
            <>
              {isRemainingZero && (
                <div className="form-group" style={{ textAlign: 'left', marginBottom: '1rem' }}>
                  <label htmlFor="newRemaining">
                    Số lượt sử dụng bổ sung <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    id="newRemaining"
                    type="number"
                    min="1"
                    className="form-input"
                    value={newRemaining}
                    onChange={(e) => setNewRemaining(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    required
                  />
                </div>
              )}

              {isDateExpired && (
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
            </>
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
              className={`btn ${isDeactivated ? 'btn-activate' : 'btn-deactivate'}`}
              disabled={loading}
            >
              {isDeactivated ? <CheckCircle size={16} /> : <Ban size={16} />}
              {loading ? 'Đang xử lý...' : isDeactivated ? 'Kích hoạt lại' : 'Vô hiệu hóa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
