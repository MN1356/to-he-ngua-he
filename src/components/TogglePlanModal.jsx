import React from 'react';
import { Ban, CheckCircle } from 'lucide-react';

export default function TogglePlanModal({ isOpen, onClose, onConfirm, plan, loading }) {
  if (!isOpen || !plan) return null;

  const isDeactivated = plan.active === false;

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm(plan.id, isDeactivated ? true : false);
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

        <h3>{isDeactivated ? 'Kích hoạt lại Gói Dịch Vụ' : 'Vô hiệu hóa Gói Dịch Vụ'}</h3>

        <p className="confirm-text" style={{ marginTop: '0.5rem' }}>
          Gói dịch vụ: <strong style={{ color: 'var(--accent-gold)' }}>{plan.name}</strong>
          <br />
          {isDeactivated ? (
            <span>
              Gói này sẽ được <strong>kích hoạt trở lại</strong> và hiển thị trên trang chủ để khách hàng có thể tiếp tục xem và đăng ký.
            </span>
          ) : (
            <span>
              Hệ thống sẽ chuyển trạng thái gói sang <strong>Vô hiệu hóa</strong> mà <strong>không xóa bản ghi</strong>, đảm bảo an toàn dữ liệu cho các đơn đăng ký trước đây. Gói này sẽ tạm thời ẩn khỏi trang chủ.
            </span>
          )}
        </p>

        <form onSubmit={handleSubmit} style={{ width: '100%', marginTop: '1.5rem' }}>
          <div className="modal-actions" style={{ margin: 0, width: '100%' }}>
            <button
              type="button"
              className="secondary-btn"
              style={{ margin: 0 }}
              onClick={onClose}
              disabled={loading}
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              className={isDeactivated ? 'btn-activate' : 'btn-deactivate'}
              disabled={loading}
            >
              {isDeactivated ? <CheckCircle size={16} /> : <Ban size={16} />}
              <span>{loading ? 'Đang xử lý...' : isDeactivated ? 'Kích hoạt lại' : 'Vô hiệu hóa'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
