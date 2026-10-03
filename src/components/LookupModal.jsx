import React, { useState, useEffect, useRef } from 'react';
import { Search, Phone, Tag, X, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import {
  lookupPayment,
  restoreFromLocalStorage,
  isValidPhone,
  isValidOrderCode
} from '../utils/lookupService';
import '../lookup.css';

export default function LookupModal({
  isOpen,
  onClose,
  onLookupSuccess
}) {
  const [phone, setPhone] = useState('');
  const [groupId, setGroupId] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(false);
  const [recentOrderSuggestion, setRecentOrderSuggestion] = useState(null);

  // Khai báo toàn bộ hooks ở đầu component (tuân thủ tuyệt đối quy tắc của React)
  const phoneInputRef = useRef(null);
  const groupInputRef = useRef(null);
  const isBackdropMouseDownRef = useRef(false);

  // Khôi phục gợi ý từ localStorage khi mở modal
  useEffect(() => {
    if (isOpen) {
      setPhoneError('');
      setCodeError('');
      setGeneralError('');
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

  const handleApplySuggestion = () => {
    if (recentOrderSuggestion) {
      if (recentOrderSuggestion.phone) setPhone(recentOrderSuggestion.phone);
      if (recentOrderSuggestion.groupId) setGroupId(recentOrderSuggestion.groupId);
      setPhoneError('');
      setCodeError('');
      setGeneralError('');
    }
  };

  const validatePhoneField = (val) => {
    const clean = (val || '').trim();
    if (!clean) {
      setPhoneError('Vui lòng nhập số điện thoại người mua.');
      return false;
    }
    if (!isValidPhone(clean)) {
      setPhoneError('Số điện thoại không đúng định dạng (gồm 10 chữ số, VD: 0912345678).');
      return false;
    }
    setPhoneError('');
    return true;
  };

  const validateCodeField = (val) => {
    const clean = (val || '').trim().toUpperCase();
    if (!clean || clean === 'THNH' || clean === 'THNH-') {
      setCodeError('Vui lòng nhập mã tra cứu (VD: THNH-1234-5678).');
      return false;
    }
    if (!isValidOrderCode(clean)) {
      setCodeError('Mã code THNH-XXXX-XXXX không đúng định dạng (VD: THNH-1234-5678).');
      return false;
    }
    setCodeError('');
    return true;
  };

  const PREFIX = 'THNH-';

  // Khi focus vào ô nhập: tự động gắn cứng chữ THNH- ở đầu và đưa con trỏ chuột ra sau
  const handleGroupFocus = () => {
    if (!groupId || groupId === 'THNH' || groupId === 'THNH-') {
      setGroupId(PREFIX);
      // Đừng hiện cảnh báo khi vừa focus mà người dùng chưa gõ
      setCodeError('');
      setTimeout(() => {
        if (groupInputRef.current) {
          groupInputRef.current.setSelectionRange(PREFIX.length, PREFIX.length);
        }
      }, 10);
    }
  };

  // Khi blur ra ngoài: nếu chỉ còn chữ THNH- mà chưa nhập gì thêm thì trả về rỗng và KHÔNG báo lỗi vì ô trống
  const handleGroupBlur = () => {
    const current = (groupId || '').trim();
    if (!current || current === PREFIX || current === 'THNH' || current === 'THNH-') {
      setGroupId('');
      setCodeError('');
    } else {
      validateCodeField(current);
    }
  };

  // Ngăn chặn xoá lùi đè vào chữ THNH-
  const handleGroupKeyDown = (e) => {
    const input = e.target;
    const selStart = input.selectionStart;
    const selEnd = input.selectionEnd;

    // Chặn xoá Backspace vào chữ THNH-
    if (e.key === 'Backspace' && selStart <= PREFIX.length && selEnd <= PREFIX.length) {
      e.preventDefault();
      return;
    }

    // Chặn xoá Delete vào chữ THNH-
    if (e.key === 'Delete' && selStart < PREFIX.length) {
      e.preventDefault();
      return;
    }

    // Chặn mũi tên trái vượt qua THNH-
    if (e.key === 'ArrowLeft' && selStart <= PREFIX.length) {
      e.preventDefault();
      input.setSelectionRange(PREFIX.length, PREFIX.length);
      return;
    }

    // Phím Home đưa về sau THNH-
    if (e.key === 'Home') {
      e.preventDefault();
      input.setSelectionRange(PREFIX.length, PREFIX.length);
      return;
    }
  };

  // Xử lý khi người dùng click chuột vào chữ THNH- thì tự động đẩy con trỏ ra sau dấu gạch nối
  const handleGroupClick = (e) => {
    const input = e.target;
    if (input && input.selectionStart < PREFIX.length && groupId.startsWith(PREFIX)) {
      input.setSelectionRange(PREFIX.length, PREFIX.length);
    }
  };

  // Hàm xử lý và chuẩn hóa chuỗi mã đơn (dùng cho cả khi gõ và khi dán)
  const formatAndSetGroupId = (inputValue) => {
    if (!inputValue) {
      setGroupId('');
      setCodeError('');
      return '';
    }

    const upperText = String(inputValue).trim().toUpperCase();

    // Nếu người dùng vừa xoá hoặc ô chỉ còn THNH hoặc THNH-
    if (upperText === 'THNH' || upperText === 'THNH-') {
      setGroupId(PREFIX);
      setCodeError('');
      return PREFIX;
    }

    let suffix = '';

    // 1. Kiểm tra nếu có pattern THNH kèm 2 cụm 4 ký tự (ví dụ: THNH-1234-5678, THNH 1234 5678, THNH_1234_5678, THNH12345678, hoặc dán kèm văn bản khác)
    const matchFull = upperText.match(/THNH[\s\-_]*([A-Z0-9]{4})[\s\-_]*([A-Z0-9]{4})/);
    if (matchFull) {
      suffix = `${matchFull[1]}-${matchFull[2]}`;
    } else {
      // 2. Lọc sạch ký tự, loại bỏ tất cả các tiền tố THNH lặp lại ở đầu
      let clean = upperText.replace(/[^A-Z0-9]/g, '');
      while (clean.startsWith('THNH')) {
        clean = clean.slice(4);
      }

      // Giới hạn 8 ký tự cho phần đuôi
      const suffixClean = clean.slice(0, 8);
      if (suffixClean.length <= 4) {
        suffix = suffixClean;
      } else {
        suffix = `${suffixClean.slice(0, 4)}-${suffixClean.slice(4)}`;
      }
    }

    const formatted = suffix ? `${PREFIX}${suffix}` : PREFIX;
    setGroupId(formatted);
    if (generalError) setGeneralError('');

    // VALIDATION REAL-TIME KHI ĐANG NHẬP / DÁN:
    const cleanSuffix = suffix.replace(/[^A-Z0-9]/g, '');
    if (cleanSuffix.length === 0) {
      setCodeError('');
    } else if (cleanSuffix.length < 8) {
      setCodeError(`Mã chưa đủ 8 ký tự (đã nhập ${cleanSuffix.length}/8 ký tự).`);
    } else if (cleanSuffix.length === 8) {
      if (isValidOrderCode(formatted)) {
        setCodeError(''); // Hợp lệ chuẩn 100%!
      } else {
        setCodeError('Mã code THNH-XXXX-XXXX không đúng định dạng (VD: THNH-1234-5678).');
      }
    }

    return formatted;
  };

  // Xử lý khi dán (Paste) vào ô mã đơn
  const handleGroupPaste = (e) => {
    e.preventDefault();
    const clipData = (e.clipboardData || window.clipboardData)?.getData('text') || '';
    if (!clipData) return;

    const formatted = formatAndSetGroupId(clipData);

    setTimeout(() => {
      if (groupInputRef.current) {
        const len = (formatted || '').length;
        groupInputRef.current.setSelectionRange(len, len);
      }
    }, 10);
  };

  // Xử lý khi gõ ký tự vào ô mã đơn: luôn giữ cố định THNH-, tự chèn gạch ngang và VALIDATE TỨC THÌ
  const handleGroupChange = (e) => {
    formatAndSetGroupId(e.target.value);
  };

  // Chặn hoàn toàn các phím không phải là chữ số trên bàn phím máy tính
  const handlePhoneKeyDown = (e) => {
    // Cho phép các phím chức năng điều hướng và thao tác
    const allowedKeys = [
      'Backspace',
      'Delete',
      'Tab',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
      'Enter',
      'Escape'
    ];

    if (allowedKeys.includes(e.key)) return;

    // Cho phép tổ hợp phím tắt (Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+X, Ctrl+Z,...)
    if (e.ctrlKey || e.metaKey) return;

    // Chặn mọi ký tự không phải là chữ số từ 0 đến 9
    if (!/^[0-9]$/.test(e.key)) {
      e.preventDefault();
    }
  };

  // Xử lý khi gõ số điện thoại: CHỈ GIỮ LẠI SỐ & VALIDATE TỨC THÌ TRÊN TỪNG KÝ TỰ
  const handlePhoneChange = (e) => {
    let raw = e.target.value.trim();

    // Hỗ trợ nếu người dùng paste số có định dạng +84... hoặc 84...
    if (raw.startsWith('+84')) {
      raw = '0' + raw.slice(3);
    } else if (raw.startsWith('84') && raw.length > 10) {
      raw = '0' + raw.slice(2);
    }

    // Lọc triệt để chỉ giữ lại các chữ số và giới hạn 10 chữ số
    const clean = raw.replace(/\D/g, '').slice(0, 10);
    setPhone(clean);
    if (generalError) setGeneralError('');

    // Nếu ô bị xoá rỗng / chưa nhập gì: không hiện cảnh báo khi đang gõ
    if (!clean) {
      setPhoneError('');
      return;
    }

    // Kiểm tra ký tự bắt đầu: bắt buộc số 0
    if (!clean.startsWith('0')) {
      setPhoneError('Số điện thoại phải bắt đầu bằng số 0.');
      return;
    }

    // Kiểm tra đầu số di động Việt Nam nếu bắt đầu bằng 0
    if (clean.length >= 2) {
      const prefix2 = clean.slice(0, 2);
      if (!['03', '05', '07', '08', '09'].includes(prefix2)) {
        setPhoneError('Đầu số không hợp lệ (hỗ trợ các đầu số: 03, 05, 07, 08, 09).');
        return;
      }
    }

    // Kiểm tra số lượng chữ số
    if (clean.length < 10) {
      setPhoneError(`Số điện thoại cần đủ 10 chữ số (đã nhập ${clean.length}/10 số).`);
      return;
    }

    if (clean.length === 10) {
      if (isValidPhone(clean)) {
        setPhoneError(''); // Hợp lệ chuẩn 100%!
      } else {
        setPhoneError('Số điện thoại không đúng định dạng.');
      }
      return;
    }
  };

  // Xử lý khi dán (Paste) vào ô số điện thoại
  const handlePhonePaste = (e) => {
    e.preventDefault();
    const clipData = (e.clipboardData || window.clipboardData)?.getData('text') || '';
    if (!clipData) return;

    let raw = clipData.trim();
    if (raw.startsWith('+84')) {
      raw = '0' + raw.slice(3);
    } else if (raw.startsWith('84') && raw.length > 10) {
      raw = '0' + raw.slice(2);
    }

    const clean = raw.replace(/\D/g, '').slice(0, 10);
    setPhone(clean);
    if (generalError) setGeneralError('');

    if (!clean) {
      setPhoneError('');
      return;
    }
    if (!clean.startsWith('0')) {
      setPhoneError('Số điện thoại phải bắt đầu bằng số 0.');
      return;
    }
    if (clean.length >= 2) {
      const prefix2 = clean.slice(0, 2);
      if (!['03', '05', '07', '08', '09'].includes(prefix2)) {
        setPhoneError('Đầu số không hợp lệ (hỗ trợ các đầu số: 03, 05, 07, 08, 09).');
        return;
      }
    }
    if (clean.length < 10) {
      setPhoneError(`Số điện thoại cần đủ 10 chữ số (đã nhập ${clean.length}/10 số).`);
      return;
    }
    if (clean.length === 10) {
      if (isValidPhone(clean)) {
        setPhoneError('');
      } else {
        setPhoneError('Số điện thoại không đúng định dạng.');
      }
    }
  };

  // Kiểm tra tính hợp lệ toàn diện để bật/tắt nút Tra cứu
  const isFormValid = Boolean(
    phone.trim() &&
    groupId.trim() &&
    isValidPhone(phone) &&
    isValidOrderCode(groupId) &&
    !phoneError &&
    !codeError
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setGeneralError('');

    const isPhoneValid = validatePhoneField(phone);
    const isCodeValid = validateCodeField(groupId);

    // Chặn triệt để không cho gửi nếu người dùng vi phạm validation
    if (!isPhoneValid || !isCodeValid) {
      if (!isPhoneValid && phoneInputRef.current) {
        phoneInputRef.current.focus();
      } else if (!isCodeValid && groupInputRef.current) {
        groupInputRef.current.focus();
      }
      return;
    }

    const cleanPhone = phone.trim();
    const cleanGroupId = groupId.trim().toUpperCase();

    try {
      setLoading(true);
      const data = await lookupPayment(cleanPhone, cleanGroupId, {
        onError: (err) => setGeneralError(err || 'Số điện thoại hoặc mã tra cứu không chính xác.')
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
      setGeneralError('Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  const handleBackdropMouseDown = (e) => {
    isBackdropMouseDownRef.current = e.target === e.currentTarget;
  };

  const handleBackdropMouseUp = (e) => {
    // Chỉ đóng modal khi cả mousedown và mouseup đều thực sự xảy ra trên nền backdrop
    if (isBackdropMouseDownRef.current && e.target === e.currentTarget) {
      onClose();
    }
    isBackdropMouseDownRef.current = false;
  };

  // Chỉ return null sau khi tất cả hooks đã được đăng ký xong
  if (!isOpen) return null;

  return (
    <div
      className="lookup-modal-backdrop"
      onMouseDown={handleBackdropMouseDown}
      onMouseUp={handleBackdropMouseUp}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lookup-modal-title"
    >
      <div 
        className="lookup-modal-container"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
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
        <form className="lookup-form" onSubmit={handleSubmit} noValidate>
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
                ref={phoneInputRef}
                id="lookup-phone"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                className={`lookup-input ${phoneError ? 'input-error' : ''}`}
                placeholder="VD: 0912345678"
                value={phone}
                maxLength={10}
                onKeyDown={handlePhoneKeyDown}
                onChange={handlePhoneChange}
                onPaste={handlePhonePaste}
                onBlur={(e) => {
                  const val = (e.target.value || '').trim();
                  if (!val) {
                    setPhoneError('');
                  } else {
                    validatePhoneField(val);
                  }
                }}
                required
              />
            </div>
            {phoneError && (
              <div className="lookup-field-error" role="alert">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{phoneError}</span>
              </div>
            )}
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
                ref={groupInputRef}
                id="lookup-group-id"
                type="text"
                className={`lookup-input code-input ${codeError ? 'input-error' : ''}`}
                placeholder="VD: THNH-1234-5678"
                value={groupId}
                maxLength={14}
                onFocus={handleGroupFocus}
                onBlur={handleGroupBlur}
                onKeyDown={handleGroupKeyDown}
                onClick={handleGroupClick}
                onChange={handleGroupChange}
                onPaste={handleGroupPaste}
                autoComplete="off"
                spellCheck="false"
                required
              />
            </div>
            {codeError ? (
              <div className="lookup-field-error" role="alert">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{codeError}</span>
              </div>
            ) : (
              <div className="lookup-form-hint">
                Định dạng chuẩn: <span className="lookup-format-badge">THNH-XXXX-XXXX</span> (VD: THNH-1234-5678)
              </div>
            )}
          </div>

          {/* Lỗi chung từ máy chủ / không tìm thấy */}
          {generalError && (
            <div className="lookup-error-banner" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>{generalError}</div>
            </div>
          )}

          {/* Nút gửi */}
          <button
            type="submit"
            className="lookup-btn-submit"
            disabled={loading || !isFormValid}
            title={
              !isFormValid
                ? 'Vui lòng nhập đúng số điện thoại (10 số) và mã THNH-XXXX-XXXX để tra cứu'
                : 'Bấm để tra cứu thông tin vé'
            }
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
