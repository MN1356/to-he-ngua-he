import React, { useState, useEffect } from 'react';
import { X, Save, AlertCircle } from 'lucide-react';

export default function EditModal({
  isOpen,
  onClose,
  onSave,
  config,
  initialData,
  relationOptions = {},
  loading
}) {
  const [formData, setFormData] = useState({});
  const [errorMsg, setErrorMsg] = useState('');

  const isEdit = Boolean(initialData && initialData[config.primaryKey]);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      if (initialData) {
        const cloned = { ...initialData };
        // Format datetime-local if present
        config.columns.forEach((col) => {
          if (col.type === 'datetime-local' && cloned[col.key]) {
            try {
              const dt = new Date(cloned[col.key]);
              cloned[col.key] = dt.toISOString().slice(0, 16);
            } catch (e) {}
          }
        });
        setFormData(cloned);
      } else {
        // Default empty form
        const def = {};
        config.columns.forEach((col) => {
          if (!col.readOnly) {
            def[col.key] = col.type === 'number' ? '' : col.type === 'boolean' ? true : '';
          }
        });
        setFormData(def);
      }
    }
  }, [isOpen, initialData, config]);

  if (!isOpen) return null;

  const handleChange = (key, value) => {
    setFormData((prev) => ({
      ...prev,
      [key]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    // 1. Validate required fields
    for (const col of config.columns) {
      if (col.required && !formData[col.key] && formData[col.key] !== 0) {
        setErrorMsg(`Vui lòng nhập trường "${col.label}"`);
        return;
      }
    }

    // 2. Validate integer fields (chặn số thập phân)
    for (const col of config.columns) {
      if (col.type === 'number' && (col.dataType === 'int' || col.key === 'remaining' || col.key === 'discount' || col.key === 'price' || col.key === 'amount' || col.key === 'people' || col.key === 'drink' || col.key === 'tohe')) {
        const valStr = String(formData[col.key] ?? '').trim();
        if (valStr !== '') {
          // Kiểm tra xem có chứa dấu thập phân . hoặc , không
          if (valStr.includes('.') || valStr.includes(',') || !Number.isInteger(Number(valStr))) {
            setErrorMsg(`Trường "${col.label}" phải là số nguyên, không được nhập số thập phân!`);
            return;
          }
          if (Number(valStr) < 0) {
            setErrorMsg(`Trường "${col.label}" không được là số âm!`);
            return;
          }
        }
      }
    }

    // 3. Validate phone fields (buyer_phone, phone: đúng 10 chữ số, chỉ gồm 0-9)
    for (const col of config.columns) {
      if (col.key === 'buyer_phone' || col.key === 'phone') {
        const valStr = String(formData[col.key] ?? '').trim();
        if (valStr !== '') {
          if (!/^[0-9]{10}$/.test(valStr)) {
            setErrorMsg(`Trường "${col.label}" phải gồm đúng 10 chữ số (0-9), không chứa khoảng trắng hay ký tự lạ!`);
            return;
          }
        }
      }
    }

    // 4. Prepare payload
    const payload = {};
    config.columns.forEach((col) => {
      if (col.autoGen && !isEdit) return; // skip auto generated columns for new rows
      if (col.readOnly && !isEdit) return;

      let val = formData[col.key];
      if (col.type === 'number') {
        val = val === '' || val === null || val === undefined ? 0 : Math.round(Number(val));
      } else if (col.type === 'boolean') {
        val = val !== false;
      } else if (val === '') {
        val = null;
      }
      payload[col.key] = val;
    });

    // 4. Gọi onSave và bắt lỗi hiển thị trực tiếp trong Form
    try {
      await onSave(payload, isEdit ? initialData[config.primaryKey] : null);
    } catch (err) {
      console.error('Modal caught save error:', err);
      setErrorMsg(err.message || 'Lỗi lưu dữ liệu từ hệ thống!');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="modal-header">
          <div className="modal-title-wrap">
            <div className="modal-indicator" />
            <div>
              <h3>{isEdit ? `Chỉnh sửa ${config.singular}` : `Thêm ${config.singular} mới`}</h3>
              <p className="modal-sub">Bảng dữ liệu: {config.label}</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Đóng">
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="modal-body-form">
          {errorMsg && (
            <div className="alert alert-error" style={{ marginBottom: '1rem', wordBreak: 'break-word' }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="form-fields-grid">
            {config.columns.map((col) => {
              if (col.autoGen) return null;
              if (col.readOnly && !isEdit) return null;

              const isPkReadOnly = col.readOnly || (col.key === config.primaryKey && isEdit);
              const isIntField = col.type === 'number' && (col.dataType === 'int' || col.key === 'remaining' || col.key === 'discount' || col.key === 'price' || col.key === 'amount' || col.key === 'people' || col.key === 'drink' || col.key === 'tohe');

              return (
                <div key={col.key} className="form-group">
                  <label htmlFor={col.key}>
                    {col.label} {col.required && <span style={{ color: '#ef4444' }}>*</span>}
                  </label>

                  {col.type === 'relation' ? (
                    <select
                      id={col.key}
                      className="form-input custom-select"
                      value={formData[col.key] || ''}
                      onChange={(e) => handleChange(col.key, e.target.value || null)}
                      disabled={isPkReadOnly}
                    >
                      <option value="">{col.placeholder || 'Chọn...'}</option>
                      {(relationOptions[col.relationTable] || []).map((opt) => {
                        let labelText = opt[col.relationDisplay] || opt.name || opt.code || opt.id;
                        // Đối với bảng registration (Người mua), hiển thị Tên | Số điện thoại
                        if (col.relationTable === 'registration') {
                          labelText = opt.phone ? `${opt.name || 'Không tên'} | ${opt.phone}` : opt.name || opt.id;
                        }
                        // Đối với bảng coupon (Mã giảm giá), hiển thị Mã | Giảm ...đ
                        if (col.relationTable === 'coupon') {
                          const disc = opt.discount ?? opt.amount;
                          labelText = disc !== undefined && disc !== null
                            ? `${opt.code || opt.id} | Giảm ${Number(disc).toLocaleString('vi-VN')} đ`
                            : opt.code || opt.id;
                        }
                        return (
                          <option key={opt.id} value={opt.id}>
                            {labelText}
                          </option>
                        );
                      })}
                    </select>
                  ) : col.type === 'textarea' ? (
                    <textarea
                      id={col.key}
                      className="form-input form-textarea"
                      rows={3}
                      placeholder={col.placeholder || ''}
                      value={formData[col.key] || ''}
                      onChange={(e) => handleChange(col.key, e.target.value)}
                      disabled={isPkReadOnly}
                    />
                  ) : col.type === 'boolean' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', padding: '0.4rem 0' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer' }}>
                        <input
                          id={col.key}
                          type="checkbox"
                          checked={formData[col.key] !== false}
                          onChange={(e) => handleChange(col.key, e.target.checked)}
                          style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#10b981' }}
                          disabled={isPkReadOnly}
                        />
                        <span style={{ fontSize: '0.92rem', fontWeight: '600', color: formData[col.key] !== false ? '#10b981' : '#ef4444' }}>
                          {formData[col.key] !== false ? 'Kích hoạt (Đang bật)' : 'Vô hiệu hóa (Đang khóa)'}
                        </span>
                      </label>
                    </div>
                  ) : (
                    <input
                      id={col.key}
                      type={col.type || 'text'}
                      className="form-input"
                      placeholder={col.placeholder || ''}
                      value={formData[col.key] ?? ''}
                      step={isIntField ? '1' : undefined}
                      onKeyDown={(e) => {
                        // Chặn gõ phím dấu chấm '.' và phẩy ',' nếu là trường số nguyên
                        if (isIntField && (e.key === '.' || e.key === ',' || e.key === 'e' || e.key === 'E')) {
                          e.preventDefault();
                        }
                      }}
                      onChange={(e) => {
                        let v = e.target.value;
                        if (isIntField && (v.includes('.') || v.includes(','))) {
                          v = v.replace(/[.,].*$/, '');
                        }
                        handleChange(col.key, v);
                      }}
                      disabled={isPkReadOnly}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Modal Actions */}
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={onClose}
              disabled={loading}
            >
              Đóng
            </button>
            <button
              type="submit"
              className="submit-btn"
              disabled={loading}
              style={{ marginTop: 0 }}
            >
              <Save size={18} />
              {loading ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo mới'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
