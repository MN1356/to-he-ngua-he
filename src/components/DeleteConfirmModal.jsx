import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export default function DeleteConfirmModal({ isOpen, onClose, onConfirm, itemTitle, loading }) {
  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="confirm-icon-box">
          <AlertTriangle size={32} color="#ef4444" />
        </div>
        <h3>Xác nhận xóa bản ghi</h3>
        <p className="confirm-text">
          Bạn có chắc chắn muốn xóa <strong>{itemTitle || 'mục này'}</strong> không?
          <br />
          <span style={{ fontSize: '0.8rem', color: '#ef4444' }}>
            Hành động này không thể hoàn tác sau khi thực hiện.
          </span>
        </p>

        <div className="modal-actions" style={{ marginTop: '1.5rem', width: '100%' }}>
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
            type="button"
            className="btn btn-danger"
            onClick={onConfirm}
            disabled={loading}
          >
            <Trash2 size={16} />
            {loading ? 'Đang xóa...' : 'Đồng ý xóa'}
          </button>
        </div>
      </div>
    </div>
  );
}
