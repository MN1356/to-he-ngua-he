import React, { useState, useEffect, useRef } from 'react';
import { supabase, isSupabaseConfigured } from '../supabaseClient';
import { triggerAutoCleanupThrottled } from '../utils/orderCleanup';
import { parsePlanDescLines, sortWorkshopPlans } from './LandingPage';
import {
  User,
  Users,
  Check,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Clock,
  Tag,
  CreditCard,
  Copy,
  RefreshCw,
  Zap,
  Plus,
  Trash2,
  Edit3,
  RotateCcw,
  Phone,
  Mail,
  ReceiptText,
  ExternalLink,
  ChevronDown,
  Info,
  Download,
  Smartphone
} from 'lucide-react';

const DRAFT_STORAGE_KEY = 'tohe_registration_draft';
const PENDING_ORDER_KEY = 'tohe_pending_order';

// Regex chuẩn kiểm tra định dạng email: ten@ten-mien.phan-mo-rong (tối thiểu 2 ký tự TLD)
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/;
export const isValidEmail = (val) => {
  if (!val || !val.trim()) return true; // Tùy chọn nên để trống là hợp lệ
  return EMAIL_REGEX.test(val.trim());
};

// Regex chuẩn kiểm tra tên: tối thiểu 1 ký tự, cấm mọi ký tự khác ngoài chữ cái a-z (hỗ trợ có dấu tiếng Việt) và khoảng trắng
const NAME_REGEX = /^[\p{L}\p{M}\s]+$/u;
export const isValidName = (val) => {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  return trimmed.length >= 1 && NAME_REGEX.test(trimmed);
};

export default function RegistrationForm({
  plans = [],
  selectedPlanId = '',
  onSelectPlan,
  scrollToSection,
  isStandalonePage = false,
  onGoLookup,
  onGoHome
}) {
  // 1. Phục hồi thông tin nháp từ localStorage (nếu khách đã điền trước đó)
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [currentPlanId, setCurrentPlanId] = useState(selectedPlanId || '');
  const [couponInput, setCouponInput] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [appliedCouponId, setAppliedCouponId] = useState(null);
  const [couponMsg, setCouponMsg] = useState({ text: '', type: '' });
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  // Số lượng gói / vé đăng ký (mặc định là 1)
  const [quantity, setQuantity] = useState(1);

  // Quản lý danh sách thành viên (khi mua vé nhiều người)
  const [members, setMembers] = useState([]);
  const [memberModal, setMemberModal] = useState({
    isOpen: false,
    mode: 'add', // 'add' | 'edit'
    editIndex: null
  });
  const [memberForm, setMemberForm] = useState({
    name: '',
    phone: '',
    email: ''
  });
  const [memberFormError, setMemberFormError] = useState('');

  // Đồng bộ selectedPlanId từ ngoài truyền vào (ví dụ chọn gói từ URL hoặc trang chủ)
  useEffect(() => {
    if (selectedPlanId) {
      setCurrentPlanId(selectedPlanId);
    }
  }, [selectedPlanId]);

  useEffect(() => {
    if (!currentPlanId && plans && plans.length > 0) {
      setCurrentPlanId(plans[0].id);
    }
  }, [plans, currentPlanId]);

  // Trạng thái đơn hàng đang chờ (pending) trong database
  const [pendingOrder, setPendingOrder] = useState(() => {
    try {
      const saved = localStorage.getItem(PENDING_ORDER_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });

  // Stepper: 1 (Điền thông tin & Gói) | 2 (Xác nhận) | 3 (Thanh toán payOS)
  const [currentTab, setCurrentTab] = useState(() => {
    try {
      const saved = localStorage.getItem(PENDING_ORDER_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.paymentId && parsed?.createdAt) {
          const age = Date.now() - new Date(parsed.createdAt).getTime();
          // Nếu đơn hàng còn hạn thanh toán (tạo chưa quá 30 phút), tự động mở lại Tab 3 để khách tiếp tục thanh toán
          if (age > 0 && age < 30 * 60 * 1000) {
            return 3;
          } else {
            // Quá 30 phút tính từ create_booking: Đơn đã hết hạn
            localStorage.removeItem(PENDING_ORDER_KEY);
          }
        }
      }
    } catch (e) {}
    return 1;
  });

  const [orderCode, setOrderCode] = useState(() => {
    try {
      const saved = localStorage.getItem(PENDING_ORDER_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.orderCode) return parsed.orderCode;
      }
    } catch (e) {}
    return '';
  });

  const [submitting, setSubmitting] = useState(false);
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [cancelingOrder, setCancelingOrder] = useState(false);
  const [regError, setRegError] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [payOSReceived, setpayOSReceived] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isPlanDropdownOpen, setIsPlanDropdownOpen] = useState(false);
  const planDropdownRef = useRef(null);

  useEffect(() => {
    if (!isPlanDropdownOpen) return;
    const handleClickOutside = (e) => {
      if (planDropdownRef.current && !planDropdownRef.current.contains(e.target)) {
        setIsPlanDropdownOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsPlanDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPlanDropdownOpen]);

  // 2 Tab phương thức ở Bước 3: 'default' (Mặc định - Tự động payOS) vs 'manual' (Duyệt thủ công)
  const [paymentSubTab, setPaymentSubTab] = useState('default');
  const [payosPaymentData, setPayosPaymentData] = useState(() => {
    try {
      const saved = localStorage.getItem(PENDING_ORDER_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.payosPaymentData) return parsed.payosPaymentData;
      }
    } catch (e) {}
    return null;
  });

  // Trạng thái cho cổng thanh toán payOS
  const [payosCheckoutUrl, setPayosCheckoutUrl] = useState(() => {
    try {
      const saved = localStorage.getItem(PENDING_ORDER_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.payosCheckoutUrl) return parsed.payosCheckoutUrl;
      }
    } catch (e) {}
    return '';
  });
  const [loadingPayos, setLoadingPayos] = useState(false);
  const [payosError, setPayosError] = useState('');
  const payosInstanceRef = useRef(null);

  // Thời gian đếm 5 phút (300 giây) để chỉ hiển thị chuyển khoản thủ công sau 5 phút
  const [tab3EnteredAt, setTab3EnteredAt] = useState(() => {
    try {
      const saved = localStorage.getItem(PENDING_ORDER_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.createdAt) return new Date(parsed.createdAt).getTime();
      }
    } catch (e) {}
    return Date.now();
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Thời hạn đơn hàng: 30 phút (1800 giây) tính từ lúc tạo đơn (create_booking)
  const ORDER_LIFETIME_SECONDS = 30 * 60; // 1800s
  const isOrderExpired = elapsedSeconds >= ORDER_LIFETIME_SECONDS;
  const orderRemainingSecs = Math.max(0, ORDER_LIFETIME_SECONDS - elapsedSeconds);
  const orderMm = Math.floor(orderRemainingSecs / 60);
  const orderSs = orderRemainingSecs % 60;
  const orderExpiryDisplay = `${orderMm.toString().padStart(2, '0')}:${orderSs.toString().padStart(2, '0')}`;

  // Tính toán thời gian 5 phút cho chuyển khoản thủ công
  const isManualAllowed = elapsedSeconds >= 300;
  const remainingSeconds = Math.max(0, 300 - elapsedSeconds);
  const mm = Math.floor(remainingSeconds / 60);
  const ss = remainingSeconds % 60;
  const timerDisplay = `${mm.toString().padStart(2, '0')}:${ss.toString().padStart(2, '0')}`;

  // Đếm thời gian kể từ khi tạo đơn / vào bước 3
  useEffect(() => {
    if (currentTab !== 3 || paymentConfirmed || payOSReceived) return;

    const tick = () => {
      let start = tab3EnteredAt;
      if (pendingOrder?.createdAt) {
        const parsed = new Date(pendingOrder.createdAt).getTime();
        if (!isNaN(parsed)) start = parsed;
      }
      const diff = Math.max(0, Math.floor((Date.now() - start) / 1000));
      setElapsedSeconds(diff);
    };

    tick();
    const intervalId = setInterval(tick, 1000);
    return () => clearInterval(intervalId);
  }, [currentTab, paymentConfirmed, payOSReceived, tab3EnteredAt, pendingOrder?.createdAt]);

  // Khởi tạo và nạp dữ liệu bản nháp từ localStorage một lần khi mount
  useEffect(() => {
    try {
      const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (parsed.name) setName(parsed.name);
        if (parsed.phone) setPhone(parsed.phone);
        if (parsed.email) setEmail(parsed.email);
        if (parsed.currentPlanId) setCurrentPlanId(parsed.currentPlanId);
        if (parsed.couponInput) setCouponInput(parsed.couponInput);
        if (parsed.appliedCoupon) setAppliedCoupon(parsed.appliedCoupon);
        if (parsed.appliedCouponId) setAppliedCouponId(parsed.appliedCouponId);
        if (parsed.couponDiscount) setCouponDiscount(Number(parsed.couponDiscount) || 0);
        if (parsed.quantity) setQuantity(Math.max(1, Number(parsed.quantity)));
        if (Array.isArray(parsed.members)) setMembers(parsed.members);
      }
    } catch (e) {
      console.warn('Lỗi đọc form draft từ localStorage:', e);
    } finally {
      setDraftLoaded(true);
    }

    // Tự động kiểm tra và dọn dẹp các đơn chưa thanh toán quá 30 phút tính từ create_booking
    triggerAutoCleanupThrottled(3);
  }, []);

  // Đồng bộ selectedPlanId từ bên ngoài (khi khách click "Đăng ký ngay" từ mục các gói)
  useEffect(() => {
    if (selectedPlanId) {
      setCurrentPlanId(selectedPlanId);
    }
  }, [selectedPlanId]);

  // Tự động lưu form draft vào localStorage mỗi khi khách thay đổi thông tin
  useEffect(() => {
    if (!draftLoaded || paymentConfirmed) return;
    try {
      const draftData = {
        name,
        phone,
        email,
        currentPlanId,
        quantity,
        couponInput,
        appliedCoupon,
        appliedCouponId,
        couponDiscount,
        members
      };
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftData));
    } catch (e) {
      console.warn('Lỗi lưu form draft vào localStorage:', e);
    }
  }, [
    draftLoaded,
    name,
    phone,
    email,
    currentPlanId,
    quantity,
    couponInput,
    appliedCoupon,
    appliedCouponId,
    couponDiscount,
    members,
    paymentConfirmed
  ]);

  // Xóa toàn bộ form và đặt lại bản nháp trong localStorage
  const handleClearWholeForm = () => {
    if (window.confirm('Bạn có chắc chắn muốn xóa toàn bộ thông tin đã nhập trên form và đặt lại từ đầu không?')) {
      setName('');
      setPhone('');
      setEmail('');
      setQuantity(1);
      setCouponInput('');
      setCouponDiscount(0);
      setAppliedCoupon('');
      setAppliedCouponId(null);
      setCouponMsg({ text: '', type: '' });
      setMembers([]);
      setRegError('');
      setNameError('');
      setPhoneError('');
      setEmailError('');
      setOrderCode('');
      setCurrentTab(1);
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch (e) {}
    }
  };

  // Copy / Gán nhanh thông tin người mua vào danh sách thành viên (ở Bước 2)
  const handleCopyBuyerToMembers = () => {
    if (!name.trim()) {
      setRegError('Vui lòng điền họ và tên người mua ở bước 1 trước!');
      return;
    }
    const cleanPhone = phone.trim().replace(/\D/g, '');
    const buyerObj = {
      id: 'mem-' + Date.now(),
      name: name.trim(),
      phone: cleanPhone,
      email: email.trim() || ''
    };

    setMembers((prev) => {
      if (prev.length === 0) {
        return [buyerObj];
      }
      // Ghi đè vào dòng đầu tiên (người mua đi cùng)
      const next = [...prev];
      next[0] = { ...next[0], ...buyerObj };
      return next;
    });
    setRegError('');
  };

  // Mở modal thêm thành viên mới
  const handleOpenAddMember = () => {
    const maxPeople = (Number(currentPlan?.people) || 1) * quantity;
    if (members.length >= maxPeople) {
      setRegError(`Gói này tối đa ${maxPeople} người tham gia!`);
      return;
    }
    setMemberForm({
      name: '',
      phone: '',
      email: ''
    });
    setMemberFormError('');
    setMemberModal({
      isOpen: true,
      mode: 'add',
      editIndex: null
    });
  };

  // Mở modal sửa thông tin thành viên
  const handleOpenEditMember = (index) => {
    const target = members[index];
    if (!target) return;
    setMemberForm({
      name: target.name || '',
      phone: target.phone || '',
      email: target.email || ''
    });
    setMemberFormError('');
    setMemberModal({
      isOpen: true,
      mode: 'edit',
      editIndex: index
    });
  };

  // Đóng modal
  const handleCloseMemberModal = () => {
    setMemberModal({ isOpen: false, mode: 'add', editIndex: null });
    setMemberFormError('');
  };

  // Dán nhanh thông tin người mua vào modal form
  const handlePasteBuyerToForm = () => {
    setMemberForm({
      name: name.trim(),
      phone: phone.trim().replace(/\D/g, ''),
      email: email.trim() || ''
    });
    setMemberFormError('');
  };

  // Lưu thành viên từ modal (thêm mới hoặc sửa)
  const handleSaveMember = () => {
    const trimmedMemName = (memberForm.name || '').trim();
    if (!trimmedMemName) {
      setMemberFormError('Vui lòng nhập họ và tên của thành viên (tối thiểu 1 ký tự)!');
      return;
    }
    if (!isValidName(trimmedMemName)) {
      setMemberFormError('Họ và tên thành viên chỉ được chứa chữ cái (a-z), không được chứa số hoặc ký tự đặc biệt!');
      return;
    }
    const cleanP = (memberForm.phone || '').trim().replace(/\D/g, '');
    if (!cleanP) {
      setMemberFormError('Vui lòng nhập số điện thoại của thành viên!');
      return;
    }
    if (cleanP.length < 10) {
      setMemberFormError(`Số điện thoại thành viên chưa đủ 10 chữ số (mới nhập ${cleanP.length}/10 số)!`);
      return;
    }
    if (!cleanP.startsWith('0')) {
      setMemberFormError('Số điện thoại thành viên phải bắt đầu bằng số 0 (VD: 0987654321)!');
      return;
    }
    if (memberForm.email && memberForm.email.trim() && !isValidEmail(memberForm.email)) {
      setMemberFormError('Địa chỉ email của thành viên không đúng định dạng (VD: an.nguyen@gmail.com)!');
      return;
    }

    const memberData = {
      id: memberModal.editIndex !== null && members[memberModal.editIndex]?.id
        ? members[memberModal.editIndex].id
        : 'mem-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      name: memberForm.name.trim(),
      phone: cleanP,
      email: memberForm.email.trim()
    };

    if (memberModal.mode === 'add') {
      const maxPeople = (Number(currentPlan?.people) || 1) * quantity;
      if (members.length >= maxPeople) {
        setMemberFormError(`Đã đủ số lượng tối đa ${maxPeople} người của gói!`);
        return;
      }
      setMembers([...members, memberData]);
    } else if (memberModal.mode === 'edit' && memberModal.editIndex !== null) {
      const next = [...members];
      next[memberModal.editIndex] = memberData;
      setMembers(next);
    }

    handleCloseMemberModal();
  };

  // Xóa thành viên khỏi danh sách
  const handleDeleteMember = (index) => {
    setMembers((prev) => prev.filter((_, i) => i !== index));
  };

  // Lắng nghe tín hiệu thanh toán tự động (payOS Realtime + Polling RPC dự phòng)
  useEffect(() => {
    if (!isSupabaseConfigured || currentTab !== 3 || paymentConfirmed) return;

    const currentPaymentId = pendingOrder?.paymentId;
    const currentGroupId = orderCode || pendingOrder?.orderCode;
    let pollInterval = null;

    const onPaymentSuccessDetected = () => {
      setpayOSReceived(true);
      setPaymentConfirmed(true);
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
        localStorage.removeItem(PENDING_ORDER_KEY);
        const pPhone = (phone ? phone.trim().replace(/\D/g, '') : '') || pendingOrder?.phone || '';
        const pGroup = currentGroupId || '';
        if (pPhone && pGroup) {
          localStorage.setItem(
            'cached_payment_lookup',
            JSON.stringify({
              phone: pPhone,
              group_id: pGroup,
              timestamp: new Date().toISOString()
            })
          );
          localStorage.setItem('tohe_recent_phone', pPhone);
          localStorage.setItem('tohe_recent_group_id', pGroup);
        }
      } catch (e) {}
      window.dispatchEvent(new CustomEvent('payment-updated'));
      window.dispatchEvent(new CustomEvent('registration-updated'));
    };

    if ((currentPaymentId && !String(currentPaymentId).startsWith('mock-')) || currentGroupId) {
      // Cơ chế Polling chủ động mỗi 3 giây kiểm tra trạng thái thanh toán qua RPC bảo mật
      // Sử dụng hàm RPC check_payment_status (không cần mở RLS bảng payment)
      pollInterval = setInterval(async () => {
        try {
          const lookupTarget = currentGroupId || currentPaymentId;
          if (lookupTarget) {
            const { data: rpcData, error: rpcError } = await supabase.rpc('check_payment_status', {
              p_group_id: String(lookupTarget)
            });

            if (!rpcError && rpcData?.paid === true) {
              console.log('[Payment Poller] Đã nhận thanh toán thành công qua RPC!');
              onPaymentSuccessDetected();
              return;
            }

            if (rpcError) {
              console.warn('[Payment Poller] Kiểm tra trạng thái thanh toán qua RPC thất bại:', rpcError?.message);
            }
          }
        } catch (pollErr) {
          // Bỏ qua lỗi mạng chập chờn khi polling
        }
      }, 3000);
    }

    const handlepayOSEvent = () => {
      onPaymentSuccessDetected();
    };
    window.addEventListener('payOS-payment-received', handlepayOSEvent);

    return () => {
      if (pollInterval) clearInterval(pollInterval);
      window.removeEventListener('payOS-payment-received', handlepayOSEvent);
    };
  }, [currentTab, pendingOrder?.paymentId, pendingOrder?.orderCode, orderCode, paymentConfirmed]);

  // Sắp xếp các gói theo đúng thứ tự: Early Bird -> 3 gói Regular (Đơn -> Couple -> Nhóm) -> Premium
  const sortedPlans = React.useMemo(() => sortWorkshopPlans(plans), [plans]);

  // Gói dịch vụ hiện tại (không dùng mock fallback)
  const currentPlan =
    sortedPlans.find((p) => p.id === currentPlanId) ||
    (sortedPlans && sortedPlans.length > 0 ? sortedPlans[0] : null);

  const maxPerOrder = Number(currentPlan?.max_per_order) || 1;
  const remainingSlots =
    currentPlan?.remaining !== undefined && currentPlan?.remaining !== null
      ? Number(currentPlan.remaining)
      : 9999;
  const isSoldOut = remainingSlots <= 0;
  const maxAllowedQuantity = Math.max(1, Math.min(maxPerOrder, Math.max(1, remainingSlots)));

  // Tự động kiểm tra và clamp lại quantity nếu vượt quá giới hạn khi đổi gói
  useEffect(() => {
    if (quantity > maxAllowedQuantity) {
      setQuantity(maxAllowedQuantity);
    } else if (quantity < 1) {
      setQuantity(1);
    }
  }, [maxAllowedQuantity, currentPlanId]);

  const planPrice = currentPlan ? (Number(currentPlan.price) || 0) : 0;
  const totalPlanPrice = planPrice * quantity;
  const finalPrice = Math.max(0, totalPlanPrice - couponDiscount);

  // Xử lý áp dụng mã coupon
  const handleApplyCoupon = async () => {
    const rawCode = couponInput.trim();
    if (!rawCode) {
      setCouponMsg({ text: 'Vui lòng nhập mã ưu đãi!', type: 'error' });
      return;
    }

    const code = rawCode.toUpperCase();
    setCheckingCoupon(true);
    setCouponMsg({ text: '', type: '' });

    try {
      let rpcRes = null;

      // 1. Ưu tiên gọi hàm RPC `validate_coupon` an toàn qua Supabase Client
      // Hàm chạy SECURITY DEFINER trên Postgres, ngăn chặn triệt để nguy cơ Coupon Enumeration
      if (isSupabaseConfigured) {
        try {
          const { data, error } = await supabase.rpc('validate_coupon', {
            p_code: code
          });

          if (!error && data && typeof data === 'object') {
            rpcRes = data;
          }
        } catch (rpcEx) {
          console.warn('Lỗi gọi supabase.rpc validate_coupon:', rpcEx);
        }
      }

      // 2. Dự phòng gọi RPC qua endpoint REST: POST /api/supabase/rest/v1/rpc/validate_coupon
      // Tuyệt đối KHÔNG SELECT trực tiếp bảng coupon từ client
      if (!rpcRes) {
        try {
          const res = await fetch('/api/supabase/rest/v1/rpc/validate_coupon', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ p_code: code })
          });

          if (res.ok) {
            const data = await res.json();
            if (data && typeof data === 'object') {
              rpcRes = data;
            }
          }
        } catch (fetchRpcErr) {
          console.warn('Lỗi gọi REST RPC validate_coupon:', fetchRpcErr);
        }
      }

      // 3. Xử lý kết quả trả về từ RPC validate_coupon
      if (rpcRes && typeof rpcRes === 'object') {
        if (rpcRes.valid) {
          const discountAmount = Number(rpcRes.discount) || 0;
          setCouponDiscount(discountAmount);
          setAppliedCoupon(rpcRes.code || code);
          setAppliedCouponId(rpcRes.id || null);
          setCouponMsg({
            text: rpcRes.message || `Áp dụng thành công! Giảm ${discountAmount.toLocaleString('vi-VN')} đ cho đơn của bạn.`,
            type: 'success'
          });
          return;
        } else {
          setCouponMsg({
            text: rpcRes.message || `Mã ưu đãi "${code}" không hợp lệ!`,
            type: 'error'
          });
          setCouponDiscount(0);
          setAppliedCoupon('');
          setAppliedCouponId(null);
          return;
        }
      }

      // Trường hợp không có dữ liệu trả về từ RPC
      setCouponMsg({
        text: `Mã ưu đãi "${code}" không hợp lệ hoặc không tồn tại trên hệ thống!`,
        type: 'error'
      });
      setCouponDiscount(0);
      setAppliedCoupon('');
      setAppliedCouponId(null);
    } catch (err) {
      console.warn('Lỗi kiểm tra coupon:', err);
      setCouponMsg({ text: `Không thể kết nối cơ sở dữ liệu để kiểm tra mã ưu đãi "${code}"!`, type: 'error' });
      setCouponDiscount(0);
      setAppliedCoupon('');
      setAppliedCouponId(null);
    } finally {
      setCheckingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setCouponInput('');
    setCouponDiscount(0);
    setAppliedCoupon('');
    setAppliedCouponId(null);
    setCouponMsg({ text: '', type: '' });
  };

  // Bước 1 -> Bước 2: Kiểm tra dữ liệu hợp lệ
  const handleProceedToConfirm = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setRegError('');

    if (!plans || plans.length === 0 || !currentPlan) {
      setRegError('Sự kiện chưa đến thời điểm mở bán vé!');
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Vui lòng nhập họ và tên của bạn (tối thiểu 1 ký tự)!');
      setRegError('Vui lòng nhập họ và tên của bạn!');
      return;
    }
    if (!isValidName(trimmedName)) {
      setNameError('Họ và tên chỉ được chứa chữ cái (a-z), không được chứa số hoặc ký tự đặc biệt!');
      setRegError('Họ và tên không hợp lệ. Chỉ được chứa chữ cái (a-z) và không chứa số hay ký tự đặc biệt!');
      return;
    }
    setNameError('');
    const cleanPhone = phone.trim().replace(/\D/g, '');
    if (!cleanPhone) {
      setPhoneError('Vui lòng nhập số điện thoại liên hệ!');
      setRegError('Vui lòng nhập số điện thoại liên hệ!');
      return;
    }
    if (cleanPhone.length < 10) {
      setPhoneError(`Số điện thoại chưa đủ 10 số (hiện có ${cleanPhone.length}/10 số)!`);
      setRegError(`Số điện thoại chưa đủ 10 chữ số (hiện mới có ${cleanPhone.length}/10 số: ${cleanPhone}). Vui lòng nhập đủ 10 chữ số!`);
      return;
    }
    if (!cleanPhone.startsWith('0')) {
      setPhoneError('Số điện thoại phải bắt đầu bằng số 0 (VD: 0987654321)!');
      setRegError('Số điện thoại không hợp lệ, phải bắt đầu bằng số 0 (VD: 0987654321)!');
      return;
    }
    setPhoneError('');

    if (email.trim() && !isValidEmail(email)) {
      setEmailError('Địa chỉ email không đúng định dạng (VD: an.nguyen@gmail.com)');
      setRegError('Địa chỉ email không hợp lệ. Vui lòng nhập đúng định dạng (VD: an.nguyen@gmail.com) hoặc để trống!');
      return;
    }

    setEmailError('');

    if (isSoldOut) {
      setRegError(`Gói "${currentPlan?.name}" hiện đã hết chỗ (Sold Out). Vui lòng chọn gói khác!`);
      return;
    }
    if (quantity > maxAllowedQuantity) {
      setRegError(`Số lượng đặt (${quantity} gói) vượt quá giới hạn cho phép (${maxAllowedQuantity} gói) của gói này!`);
      return;
    }

    // Nếu là gói nhiều người và chưa có thành viên nào trong danh sách,
    // tự động lấy thông tin người mua đưa vào thành viên 1 để người mua không phải gõ lại
    const maxPeople = (Number(currentPlan?.people) || 1) * quantity;
    if (maxPeople > 1 && members.length === 0) {
      setMembers([
        {
          id: 'mem-' + Date.now(),
          name: name.trim(),
          phone: cleanPhone,
          email: email.trim() || ''
        }
      ]);
    }

    setCurrentTab(2);
    scrollToFormTop();
  };

  const scrollToFormTop = () => {
    if (scrollToSection) {
      scrollToSection(null, 'register');
    } else {
      const regElem = document.getElementById('register');
      if (regElem) {
        const navOffset = window.innerWidth <= 768 ? 60 : 80;
        const pos = regElem.getBoundingClientRect().top + window.pageYOffset - navOffset;
        window.scrollTo({ top: pos, behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  // Tạo link thanh toán qua payOS (chỉ gửi mã đơn hàng groupId, backend tự lấy thông tin từ DB)
  const createPayosPaymentLink = async (targetGroupId) => {
    const activeGroupId = targetGroupId || orderCode;
    if (!activeGroupId) return;

    try {
      setLoadingPayos(true);
      setPayosError('');

      const res = await fetch('/api/create-payment-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groupId: activeGroupId,
          returnUrl: window.location.href,
          cancelUrl: window.location.href
        })
      });

      const resData = await res.json();
      if (res.ok && (resData.checkoutUrl || resData.accountNumber)) {
        if (resData.checkoutUrl) setPayosCheckoutUrl(resData.checkoutUrl);
        setPayosPaymentData(resData);
        try {
          const saved = localStorage.getItem(PENDING_ORDER_KEY);
          if (saved) {
            const parsed = JSON.parse(saved);
            if (resData.checkoutUrl) parsed.payosCheckoutUrl = resData.checkoutUrl;
            parsed.payosPaymentData = resData;
            localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(parsed));
          }
        } catch (e) {}
        return resData.checkoutUrl || resData;
      } else {
        console.warn('payOS API warning:', resData);
        setPayosError(resData.error || 'Chưa khởi tạo được cổng thanh toán payOS.');
        return null;
      }
    } catch (err) {
      console.warn('Lỗi gọi API create-payment-link:', err);
      setPayosError(err.message || 'Lỗi kết nối tới dịch vụ thanh toán payOS.');
      return null;
    } finally {
      setLoadingPayos(false);
    }
  };

  // Quản lý nhúng iframe payOS Embedded Form khi ở Tab 3
  useEffect(() => {
    if (currentTab !== 3 || !payosCheckoutUrl || paymentConfirmed) {
      return;
    }

    let timer = null;
    let pollInterval = null;

    const initEmbeddedPayOS = () => {
      if (!window.PayOSCheckout) return;
      const container = document.getElementById('payos-checkout-container');
      if (!container) return;

      // Tránh duplicate iframe nếu đã mở
      if (container.querySelector('iframe')) return;

      try {
        const payosConfig = {
          RETURN_URL: window.location.href,
          ELEMENT_ID: 'payos-checkout-container',
          CHECKOUT_URL: payosCheckoutUrl,
          embedded: true,
          onSuccess: (event) => {
            console.log('payOS: Thanh toán thành công', event);
            setpayOSReceived(true);
            handlePaymentSuccessConfirm();
          },
          onExit: (event) => {
            console.log('payOS: Thoát màn hình thanh toán', event);
          },
          onCancel: (event) => {
            console.log('payOS: Người dùng hủy thanh toán', event);
            setRegError('Giao dịch payOS đã bị hủy.');
          }
        };

        if (window.PayOSCheckout && typeof window.PayOSCheckout.usePayOS === 'function') {
          const payos = window.PayOSCheckout.usePayOS(payosConfig);
          payos.open();
          payosInstanceRef.current = payos;
        } else {
          // Fallback chèn iframe trực tiếp nếu SDK khởi tạo chậm
          const iframe = document.createElement('iframe');
          iframe.src = `${payosCheckoutUrl.replace('/web/', '/embedded/')}?redirect_uri=${encodeURIComponent(window.location.href)}`;
          iframe.style.width = '100%';
          iframe.style.height = '600px';
          iframe.style.border = 'none';
          iframe.allow = 'clipboard-write';
          container.appendChild(iframe);
        }
      } catch (err) {
        console.error('Lỗi khi mở form payOS:', err);
        // Fallback khẩn cấp nếu có ngoại lệ
        try {
          const container = document.getElementById('payos-checkout-container');
          if (container && !container.querySelector('iframe')) {
            const iframe = document.createElement('iframe');
            iframe.src = `${payosCheckoutUrl.replace('/web/', '/embedded/')}?redirect_uri=${encodeURIComponent(window.location.href)}`;
            iframe.style.width = '100%';
            iframe.style.height = '600px';
            iframe.style.border = 'none';
            iframe.allow = 'clipboard-write';
            container.appendChild(iframe);
          }
        } catch (fallbackErr) {}
      }
    };

    if (window.PayOSCheckout) {
      timer = setTimeout(initEmbeddedPayOS, 150);
    } else {
      pollInterval = setInterval(() => {
        if (window.PayOSCheckout) {
          clearInterval(pollInterval);
          initEmbeddedPayOS();
        }
      }, 200);
    }

    return () => {
      if (timer) clearTimeout(timer);
      if (pollInterval) clearInterval(pollInterval);
    };
  }, [currentTab, payosCheckoutUrl, paymentConfirmed]);

  // Dọn dẹp iframe payOS khi unmount
  useEffect(() => {
    return () => {
      if (payosInstanceRef.current && typeof payosInstanceRef.current.exit === 'function') {
        try {
          payosInstanceRef.current.exit();
        } catch (e) {}
      }
    };
  }, []);

  // Tự động nạp dữ liệu thanh toán payOS khi vào Bước 3 nếu chưa có
  useEffect(() => {
    if (currentTab === 3 && !payosPaymentData && !loadingPayos && orderCode && !isOrderExpired && !paymentConfirmed) {
      createPayosPaymentLink(orderCode);
    }
  }, [currentTab, payosPaymentData, loadingPayos, orderCode, isOrderExpired, paymentConfirmed]);

  // Bước 2 -> Bước 3: Đăng ký thì THÊM LUÔN THÔNG TIN VÀO CẢ 2 BẢNG (payment, registration)
  const handleConfirmAndPay = async () => {
    try {
      if (!isConfirmed) {
        throw new Error('Vui lòng tích chọn xác nhận đã kiểm tra thông tin trước khi tiếp tục!');
      }

      setSubmitting(true);
      setRegError('');

      const trimmedName = name.trim();
      if (!trimmedName) {
        throw new Error('Họ và tên không được để trống!');
      }
      if (!isValidName(trimmedName)) {
        throw new Error('Họ và tên không hợp lệ. Chỉ được chứa chữ cái (a-z) và không chứa số hay ký tự đặc biệt!');
      }

      const cleanPhone = phone.trim().replace(/\D/g, '');
      if (!cleanPhone) {
        throw new Error('Số điện thoại không được để trống!');
      }
      if (cleanPhone.length < 10) {
        throw new Error(`Số điện thoại chưa đủ 10 chữ số (hiện mới có ${cleanPhone.length}/10 số: ${cleanPhone}). Vui lòng nhập đủ 10 chữ số!`);
      }
      if (!cleanPhone.startsWith('0')) {
        throw new Error('Số điện thoại không hợp lệ, phải bắt đầu bằng số 0 (VD: 0987654321)!');
      }
      if (email.trim() && !isValidEmail(email)) {
        throw new Error('Địa chỉ email không đúng định dạng (VD: an.nguyen@gmail.com)! Vui lòng kiểm tra lại hoặc để trống.');
      }
      const validEmail = email.trim() || `${cleanPhone || 'khach'}@tohenguahe.vn`;
      const validPlanId = currentPlan && !String(currentPlan.id).startsWith('default') ? currentPlan.id : null;

      const maxPeople = (Number(currentPlan?.people) || 1) * quantity;
      const isMulti = maxPeople > 1;

      // Kiểm tra danh sách thành viên nếu là gói nhiều người
      if (isMulti) {
        if (members.length === 0) {
          throw new Error('Vui lòng thêm thông tin thành viên tham gia hoặc bấm "Copy thông tin người mua"!');
        }
        if (members.length < maxPeople) {
          throw new Error(
            `Gói "${currentPlan.name}" yêu cầu đủ ${maxPeople} người tham gia. Bạn hiện mới nhập ${members.length}/${maxPeople} người. Vui lòng bấm "Thêm thành viên" để điền đủ thông tin trước khi tiếp tục!`
          );
        }
        if (members.length > maxPeople) {
          throw new Error(
            `Gói "${currentPlan.name}" chỉ dành cho tối đa ${maxPeople} người. Danh sách hiện tại có ${members.length} người. Vui lòng xóa bớt thành viên dư thừa!`
          );
        }
        for (let i = 0; i < members.length; i++) {
          const mem = members[i];
          const trimmedMemName = (mem.name || '').trim();
          if (!trimmedMemName) {
            throw new Error(`Thành viên thứ ${i + 1} chưa có họ và tên!`);
          }
          if (!isValidName(trimmedMemName)) {
            throw new Error(`Họ và tên của thành viên thứ ${i + 1} (${trimmedMemName}) không hợp lệ! Chỉ được chứa chữ cái.`);
          }
          const memPhone = (mem.phone || '').trim().replace(/\D/g, '');
          if (!memPhone) {
            throw new Error(`Số điện thoại của thành viên thứ ${i + 1} (${mem.name}) chưa được nhập!`);
          }
          if (memPhone.length < 10) {
            throw new Error(`Số điện thoại của thành viên thứ ${i + 1} (${mem.name}) chưa đủ 10 chữ số (hiện có ${memPhone.length}/10 số)!`);
          }
          if (!memPhone.startsWith('0')) {
            throw new Error(`Số điện thoại của thành viên thứ ${i + 1} (${mem.name}) phải bắt đầu bằng số 0!`);
          }
          if (mem.email && mem.email.trim() && !isValidEmail(mem.email)) {
            throw new Error(`Địa chỉ email của thành viên thứ ${i + 1} (${mem.name}) không đúng định dạng!`);
          }
        }
      }

      // 1. Chuẩn bị danh sách thành viên (nếu có)
      let memberPayloads = [];
      if (isMulti && members.length > 0) {
        memberPayloads = members.map((mem) => {
          const mPhone = (mem.phone || '').trim().replace(/\D/g, '');
          const mEmail = mem.email?.trim() || `${mPhone || 'khach'}@tohenguahe.vn`;
          return {
            name: (mem.name || '').trim(),
            phone: mPhone,
            email: mEmail
          };
        });
      }

      let createdPaymentId = null;
      let createdGroupId = null;

      // 2. Gọi hàm Database Function RPC `create_booking` trên Supabase:
      // Client KHÔNG tự sinh group_id. Database tự sinh group_id thông qua trigger
      // generate_payment_group_id và trả về cho client.
      if (isSupabaseConfigured && validPlanId) {
        const { data: bookingResult, error: bookingErr } = await supabase.rpc('create_booking', {
          p_buyer_name: trimmedName,
          p_buyer_phone: cleanPhone,
          p_plan_id: validPlanId,
          p_buyer_email: validEmail,
          p_coupon_id: appliedCouponId || null,
          p_members: memberPayloads,
          p_quantity: quantity
        });

        if (bookingErr) {
          throw new Error(bookingErr.message || 'Không thể tạo đơn đăng ký trên hệ thống!');
        }

        if (!bookingResult || !bookingResult.payment_id) {
          throw new Error('Không nhận được mã giao dịch hợp lệ từ hệ thống!');
        }

        createdPaymentId = bookingResult.payment_id;
        createdGroupId = bookingResult.group_id;
        if (!createdGroupId) {
          // Fallback dự phòng đồng bộ đúng 8 số nếu database chưa trả về group_id
          const p1 = String(Math.floor(1000 + Math.random() * 9000));
          const p2 = String(Math.floor(1000 + Math.random() * 9000));
          createdGroupId = `THNH-${p1}-${p2}`;
        }
        setOrderCode(createdGroupId);
      } else {
        // Fallback cho môi trường dev/mock khi chưa cấu hình Supabase (chuẩn 8 số THNH-XXXX-XXXX)
        createdPaymentId = 'mock-' + Date.now();
        const p1 = String(Math.floor(1000 + Math.random() * 9000));
        const p2 = String(Math.floor(1000 + Math.random() * 9000));
        createdGroupId = `THNH-${p1}-${p2}`;
        setOrderCode(createdGroupId);
      }

      // 3. LẬP TỨC LƯU SĐT VÀ MÃ NHÓM VÀO LOCALSTORAGE KỂ TỪ BƯỚC CREATE BOOKING
      const pendingData = {
        paymentId: createdPaymentId,
        orderCode: createdGroupId,
        phone: cleanPhone,
        buyerName: trimmedName,
        couponId: appliedCouponId || null,
        createdAt: new Date().toISOString()
      };
      setPendingOrder(pendingData);
      try {
        localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(pendingData));
        // Lưu ngay vào cached_payment_lookup để trang Tra cứu (Lookup) tự động nhận diện
        localStorage.setItem(
          'cached_payment_lookup',
          JSON.stringify({
            phone: cleanPhone,
            group_id: createdGroupId,
            timestamp: new Date().toISOString()
          })
        );
        localStorage.setItem('tohe_recent_phone', cleanPhone);
        localStorage.setItem('tohe_recent_group_id', createdGroupId);
      } catch (e) {
        console.warn('Lỗi lưu thông tin vào localStorage:', e);
      }

      // 4. Phát sự kiện cập nhật để DataManager/Admin realtime
      window.dispatchEvent(new CustomEvent('registration-updated'));
      window.dispatchEvent(new CustomEvent('payment-updated'));
      if (appliedCouponId) {
        window.dispatchEvent(new CustomEvent('coupon-updated'));
      }

      setpayOSReceived(false);
      setTab3EnteredAt(Date.now());
      setElapsedSeconds(0);
      setCurrentTab(3);
      scrollToFormTop();

      // 5. Khởi tạo link thanh toán payOS Embedded cho đơn hàng
      createPayosPaymentLink(createdGroupId);
    } catch (err) {
      console.error('Lỗi khi đăng ký và tạo đơn thanh toán:', err);
      setRegError(err.message || 'Có lỗi xảy ra khi lưu thông tin đơn đăng ký. Vui lòng thử lại!');
    } finally {
      setSubmitting(false);
    }
  };

  // Bước 3 -> Khi chuẩn bị thanh toán cần sửa thông tin thì XÓA ĐI trong DB
  // nhưng web vẫn lưu lại trong localStorage để khách có thể điền tiếp
  const handleCancelAndEditInfo = async () => {
    try {
      setCancelingOrder(true);
      setRegError('');
      setTab3EnteredAt(Date.now());
      setElapsedSeconds(0);

      if (payosInstanceRef.current && typeof payosInstanceRef.current.exit === 'function') {
        try {
          payosInstanceRef.current.exit();
        } catch (e) {}
      }
      setPayosCheckoutUrl('');
      setPayosError('');

      if (pendingOrder) {
        const { paymentId, orderCode: codeToClean } = pendingOrder;
        const targetGroup = codeToClean || orderCode;

        // Gọi Database Function RPC `cancel_booking` trên Supabase:
        // Database sẽ tự động:
        // 1. Kiểm tra đơn chưa thanh toán (paid = false)
        // 2. Tự lấy mã coupon từ bản ghi payment để hoàn lại +1 lượt (bảo mật tuyệt đối, client không thể can thiệp)
        // 3. Xóa registration và payment trong 1 Transaction nguyên tử
        if (isSupabaseConfigured && paymentId && !String(paymentId).startsWith('mock-')) {
          try {
            const { error: cancelErr } = await supabase.rpc('cancel_booking', {
              p_payment_id: paymentId,
              p_group_id: targetGroup
            });
            if (cancelErr) {
              console.warn('Lỗi gọi RPC cancel_booking:', cancelErr);
            }
          } catch (rpcErr) {
            console.warn('Lỗi kết nối khi hủy đơn pending:', rpcErr);
          }
        }

        // Bắn event để màn hình admin cập nhật
        window.dispatchEvent(new CustomEvent('registration-updated'));
        window.dispatchEvent(new CustomEvent('payment-updated'));
        window.dispatchEvent(new CustomEvent('coupon-updated'));
      }

      // Xóa thông tin đơn pending khỏi state và localStorage
      setPendingOrder(null);
      setOrderCode('');
      try {
        localStorage.removeItem(PENDING_ORDER_KEY);
      } catch (e) {}

      // Quay lại Bước 1 để khách sửa thông tin
      // Toàn bộ form input (name, phone, email, coupon, plan, members) vẫn giữ nguyên trong state và tohe_registration_draft
      setCurrentTab(1);
      scrollToFormTop();
    } catch (err) {
      console.error('Lỗi khi hủy đơn để sửa thông tin:', err);
      // Vẫn cho khách quay lại sửa thông tin
      setCurrentTab(1);
    } finally {
      setCancelingOrder(false);
    }
  };

  // Hủy triệt để đơn hàng đang chờ (kể cả khi bị kẹt do quy tắc chống găm slot 10 phút)
  const handleCancelExistingPendingOrder = async () => {
    try {
      setCancelingOrder(true);
      const cleanPhone = phone.trim().replace(/\D/g, '');
      const pId = pendingOrder?.paymentId;
      const gId = orderCode || pendingOrder?.orderCode;

      if (payosInstanceRef.current && typeof payosInstanceRef.current.exit === 'function') {
        try { payosInstanceRef.current.exit(); } catch (e) {}
      }

      if (isSupabaseConfigured) {
        await supabase.rpc('cancel_booking', {
          p_payment_id: pId || null,
          p_group_id: gId || null,
          p_buyer_phone: cleanPhone || null
        });
      }

      setPendingOrder(null);
      setOrderCode('');
      setPayosCheckoutUrl('');
      setRegError('');
      localStorage.removeItem(PENDING_ORDER_KEY);
      setCurrentTab(1);
    } catch (err) {
      console.warn('Lỗi khi hủy đơn cũ:', err);
      setRegError('Không thể hủy đơn cũ: ' + (err.message || 'Lỗi kết nối'));
    } finally {
      setCancelingOrder(false);
    }
  };

  // Bước 3 -> Khách bấm "Hoàn tất" -> Cập nhật payment.paid = true
  const handlePaymentSuccessConfirm = async () => {
    try {
      setConfirmingPayment(true);
      setRegError('');

      const paymentId = pendingOrder?.paymentId;
      if (!paymentId) {
        throw new Error('Không tìm thấy mã giao dịch thanh toán để cập nhật!');
      }

      // 1. Cập nhật payment.paid = true qua RPC confirm_payment (SECURITY DEFINER bảo mật)
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('confirm_payment', {
        p_payment_id: paymentId,
        p_group_id: orderCode || pendingOrder?.orderCode || null
      });

      if (rpcErr || (rpcRes && rpcRes.success === false)) {
        throw new Error(rpcRes?.message || rpcErr?.message || 'Không thể cập nhật trạng thái thanh toán.');
      }

      // 2. Coupon đã được kiểm tra và trừ tự động trong RPC create_booking ở Bước 2,
      // nên không cần trừ lần thứ hai ở đây.

      // 3. Đã thanh toán thành công -> Xóa draft và pending order, nhưng tiếp tục duy trì thông tin tra cứu
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
        localStorage.removeItem(PENDING_ORDER_KEY);
        const pPhone = (phone ? phone.trim().replace(/\D/g, '') : '') || pendingOrder?.phone || '';
        const pGroup = orderCode || pendingOrder?.orderCode || '';
        if (pPhone && pGroup) {
          localStorage.setItem(
            'cached_payment_lookup',
            JSON.stringify({
              phone: pPhone,
              group_id: pGroup,
              timestamp: new Date().toISOString()
            })
          );
          localStorage.setItem('tohe_recent_phone', pPhone);
          localStorage.setItem('tohe_recent_group_id', pGroup);
        }
      } catch (e) {}

      // 4. Phát sự kiện để màn hình Admin đồng bộ dữ liệu
      window.dispatchEvent(new CustomEvent('payment-updated'));
      window.dispatchEvent(new CustomEvent('registration-updated'));

      // 5. Hiển thị vé thành công
      setPaymentConfirmed(true);
    } catch (err) {
      console.error('Lỗi khi xác nhận thanh toán hoàn tất:', err);
      setRegError(err.message || 'Có lỗi xảy ra khi xác nhận thanh toán. Vui lòng thử lại!');
    } finally {
      setConfirmingPayment(false);
    }
  };

  // Xem chi tiết đơn hàng (Chuyển sang trang Tra Cứu với đúng SĐT và Mã nhóm)
  const handleViewOrderDetails = () => {
    const targetPhone =
      (phone ? phone.trim().replace(/\D/g, '') : '') ||
      pendingOrder?.phone ||
      localStorage.getItem('tohe_recent_phone') ||
      '';
    const targetGroup =
      orderCode ||
      pendingOrder?.orderCode ||
      localStorage.getItem('tohe_recent_group_id') ||
      '';

    const lookupUrl = `/lookup?phone=${encodeURIComponent(targetPhone)}&groupId=${encodeURIComponent(targetGroup)}`;

    if (onGoLookup) {
      onGoLookup(lookupUrl);
    } else {
      window.location.href = lookupUrl;
    }
  };

  // Copy helper
  const handleCopy = (text, fieldName) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(''), 2500);
  };

  // Tải ảnh mã QR về máy (hỗ trợ mobile mở app ngân hàng quét từ thư viện ảnh)
  const [downloadingQr, setDownloadingQr] = useState(false);
  const handleDownloadQr = async (imageUrl, codeName) => {
    if (!imageUrl) return;
    try {
      setDownloadingQr(true);
      const res = await fetch(imageUrl);
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `QR-Thanh-Toan-${codeName || 'ToHe'}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
    } catch (e) {
      // Fallback mở tab mới nếu bị chặn
      window.open(imageUrl, '_blank');
    } finally {
      setTimeout(() => setDownloadingQr(false), 600);
    }
  };

  // Reset khi đặt vé mới sau khi đã thanh toán thành công
  const handleResetForm = () => {
    if (payosInstanceRef.current && typeof payosInstanceRef.current.exit === 'function') {
      try {
        payosInstanceRef.current.exit();
      } catch (e) {}
    }
    setPayosCheckoutUrl('');
    setPayosError('');
    setTab3EnteredAt(Date.now());
    setElapsedSeconds(0);
    setCurrentTab(1);
    setName('');
    setPhone('');
    setEmail('');
    setCouponInput('');
    setCouponDiscount(0);
    setAppliedCoupon('');
    setAppliedCouponId(null);
    setCouponMsg({ text: '', type: '' });
    setMembers([]);
    setOrderCode('');
    setPendingOrder(null);
    setPaymentConfirmed(false);
    setConfirmingPayment(false);
    setpayOSReceived(false);
    setRegError('');
    setNameError('');
    setPhoneError('');
    setEmailError('');
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      localStorage.removeItem(PENDING_ORDER_KEY);
    } catch (e) {}
  };

  // Xử lý vuốt mobile
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);

  const handleTouchStart = (e) => {
    if (e.touches && e.touches.length === 1) {
      touchStartX.current = e.touches[0].clientX;
      touchStartY.current = e.touches[0].clientY;
    }
  };

  const handleTouchEnd = (e) => {
    if (!e.changedTouches || e.changedTouches.length === 0) return;
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const deltaX = endX - touchStartX.current;
    const deltaY = endY - touchStartY.current;

    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 48) {
      if (deltaX < 0) {
        // Vuốt sang Trái: Tiến bước
        if (currentTab === 1) {
          const trimmedName = name.trim();
          const isNameValid = isValidName(trimmedName);
          const cleanP = phone.trim().replace(/\D/g, '');
          const isPhoneValid = cleanP.length === 10 && cleanP.startsWith('0');
          const isEmailValid = isValidEmail(email);
          if (isNameValid && isPhoneValid && isEmailValid) {
            handleProceedToConfirm(e);
          } else if (!isNameValid) {
            if (!trimmedName) {
              setNameError('Vui lòng nhập họ và tên của bạn (tối thiểu 1 ký tự)!');
              setRegError('Vui lòng nhập họ và tên của bạn!');
            } else {
              setNameError('Họ và tên chỉ được chứa chữ cái (a-z), không được chứa số hoặc ký tự đặc biệt!');
              setRegError('Họ và tên không hợp lệ. Chỉ được chứa chữ cái, không chứa số hoặc ký tự đặc biệt!');
            }
          } else if (!isPhoneValid) {
            if (!cleanP) {
              setPhoneError('Vui lòng nhập số điện thoại liên hệ!');
              setRegError('Vui lòng nhập số điện thoại liên hệ!');
            } else if (cleanP.length < 10) {
              setPhoneError(`Số điện thoại chưa đủ 10 số (hiện có ${cleanP.length}/10 số)!`);
              setRegError(`Số điện thoại chưa đủ 10 chữ số (hiện mới có ${cleanP.length}/10 số)!`);
            } else {
              setPhoneError('Số điện thoại phải bắt đầu bằng số 0 (VD: 0987654321)!');
              setRegError('Số điện thoại phải bắt đầu bằng số 0 (VD: 0987654321)!');
            }
          } else if (!isEmailValid) {
            setEmailError('Địa chỉ email không đúng định dạng (VD: an.nguyen@gmail.com)');
            setRegError('Địa chỉ email không hợp lệ (VD: an.nguyen@gmail.com)!');
          }
        } else if (currentTab === 2) {
          handleConfirmAndPay();
        }
      } else {
        // Vuốt sang Phải: Quay lại
        if (currentTab === 2) {
          setCurrentTab(1);
          setRegError('');
        } else if (currentTab === 3 && !paymentConfirmed) {
          handleCancelAndEditInfo();
        }
      }
    }
  };


  return (
    <section
      id="register"
      className={`landing-section ${isStandalonePage ? 'standalone-reg-section' : ''}`}
      style={{
        borderTop: isStandalonePage ? 'none' : '1px solid var(--card-border)',
        paddingTop: isStandalonePage ? '1.5rem' : undefined,
        paddingBottom: '2.5rem'
      }}
    >
      <div className="section-header">
        <span className="section-badge">Đặt chỗ trực tuyến</span>
        <h2 className="section-title">Đăng Ký Tham Gia Workshop</h2>
        <div className="section-divider-ornament" aria-hidden="true">
          <span className="ornament-line" />
          <span className="ornament-diamond">❖</span>
          <span className="ornament-line" />
        </div>
        <p className="section-desc">
          Quy trình đăng kí 3 bước đơn giản: Chọn gói trải nghiệm, xác nhận thông tin và thanh toán nhanh chóng
        </p>
      </div>

      {/* Stepper Header (Đẩy ra ngoài form đăng ký) */}
      <div className="reg-stepper-wrapper">
        <div className="reg-stepper">
          <button
            type="button"
            className={`step-item ${currentTab === 1 ? 'active' : ''} ${currentTab > 1 ? 'completed' : ''}`}
            onClick={() => {
              if (currentTab === 3 && !paymentConfirmed) {
                handleCancelAndEditInfo();
              } else if (!paymentConfirmed) {
                setCurrentTab(1);
              }
            }}
          >
            <div className="step-bubble">
              {currentTab > 1 ? <Check size={18} /> : 1}
            </div>
            <span className="step-title">
              <span className="step-title-full">Thông tin</span>
              <span className="step-title-short">Thông tin</span>
            </span>
          </button>

          <div className={`step-connector-line ${currentTab >= 2 ? 'active' : ''}`} />

          <button
            type="button"
            className={`step-item ${currentTab === 2 ? 'active' : ''} ${currentTab > 2 ? 'completed' : ''}`}
            onClick={() => {
              if (name && phone && !paymentConfirmed && currentTab === 1) {
                setCurrentTab(2);
              }
            }}
          >
            <div className="step-bubble">
              {currentTab > 2 ? <Check size={18} /> : 2}
            </div>
            <span className="step-title">
              <span className="step-title-full">Xác nhận</span>
              <span className="step-title-short">Xác nhận</span>
            </span>
          </button>

          <div className={`step-connector-line ${currentTab >= 3 ? 'active' : ''}`} />

          <button
            type="button"
            className={`step-item ${currentTab === 3 ? 'active' : ''} ${paymentConfirmed ? 'completed' : ''}`}
          >
            <div className="step-bubble">
              {paymentConfirmed ? <Check size={18} /> : 3}
            </div>
            <span className="step-title">
              <span className="step-title-full">Thanh toán</span>
              <span className="step-title-short">Thanh toán</span>
            </span>
          </button>
        </div>
      </div>

      <div
        className="registration-container"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {regError && (
          <div className="alert alert-error" style={{ marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
              <AlertCircle size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span style={{ flex: 1, lineHeight: '1.5' }}>{regError}</span>
            </div>
            {regError.includes('đang có một đơn hàng chờ thanh toán') && (
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', paddingLeft: '1.85rem' }}>
                <button
                  type="button"
                  className="btn-copy-chip"
                  style={{ color: 'var(--accent-gold)', borderColor: 'var(--accent-gold)', padding: '0.45rem 1rem', fontSize: '0.85rem' }}
                  onClick={() => {
                    setRegError('');
                    setCurrentTab(3);
                    scrollToFormTop();
                  }}
                >
                  <CreditCard size={14} />
                  <span>Tiếp tục thanh toán đơn này</span>
                </button>
                <button
                  type="button"
                  className="btn-copy-chip"
                  style={{ color: '#ef4444', borderColor: '#ef4444', padding: '0.45rem 1rem', fontSize: '0.85rem' }}
                  onClick={handleCancelExistingPendingOrder}
                  disabled={cancelingOrder}
                >
                  <Trash2 size={14} />
                  <span>{cancelingOrder ? 'Đang hủy...' : 'Hủy đơn cũ để đặt lại ngay'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Thông báo nhắc nhở nếu đang có đơn chờ thanh toán khi khách ở Bước 1 */}
        {pendingOrder && pendingOrder.orderCode && currentTab === 1 && !regError && (
          <div style={{
            background: 'rgba(245, 158, 11, 0.08)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            borderRadius: 'var(--radius-md, 12px)',
            padding: '0.85rem 1.15rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            fontSize: '0.88rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#f59e0b' }}>
              <Clock size={18} style={{ flexShrink: 0 }} />
              <span>Bạn đang có đơn hàng chờ thanh toán: <strong style={{ color: 'var(--accent-gold)' }}>{pendingOrder.orderCode}</strong></span>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-copy-chip"
                style={{ color: 'var(--accent-gold)', borderColor: 'var(--accent-gold)' }}
                onClick={() => {
                  setCurrentTab(3);
                  scrollToFormTop();
                }}
              >
                <CreditCard size={13} />
                <span>Tiếp tục thanh toán</span>
              </button>
              <button
                type="button"
                className="btn-copy-chip"
                onClick={handleCancelExistingPendingOrder}
                disabled={cancelingOrder}
              >
                <Trash2 size={13} />
                <span>{cancelingOrder ? 'Đang hủy...' : 'Hủy đơn này'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= TAB 1: THÔNG TIN & GÓI ================= */}
        {currentTab === 1 && (
          <form id="reg-info-form" className="tab-pane-fade" onSubmit={handleProceedToConfirm}>
            {/* 2-Column Split: Trái (Họ tên, SĐT, Email) - Phải (Gói & Quyền lợi) */}
            <div className="tab1-split-grid">
              {/* Cột 1 (Bên trái): Thông tin người đặt */}
              <div className="tab1-col-left">
                <h4 className="tab1-col-title">
                  <span>Thông tin người đặt</span>
                </h4>

                <div style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.6rem',
                  padding: '0.7rem 0.85rem',
                  background: 'rgba(217, 119, 6, 0.08)',
                  border: '1px solid rgba(217, 119, 6, 0.22)',
                  borderRadius: '10px',
                  marginBottom: '1rem',
                  fontSize: '0.84rem',
                  lineHeight: '1.45',
                  color: 'var(--text-main)'
                }}>
                  <Info size={16} style={{ color: 'var(--accent-gold)', flexShrink: 0, marginTop: '2px' }} />
                  <span>
                    Vui lòng kiểm tra kĩ các thông tin để đảm bảo quyền lợi của bạn
                  </span>
                </div>

                <div className="form-group">
                  <label>Họ và tên <span className="req">*</span></label>
                  <div className="input-wrapper">
                    <User size={16} className="input-icon" />
                    <input
                      type="text"
                      required
                      placeholder="VD: Nguyễn Văn An"
                      className={`form-input ${nameError ? 'input-error' : ''}`}
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (nameError) setNameError('');
                        if (regError) setRegError('');
                      }}
                      onBlur={() => {
                        const trimmed = name.trim();
                        if (!trimmed) {
                          setNameError('Vui lòng nhập họ và tên của bạn (tối thiểu 1 ký tự)!');
                        } else if (!isValidName(trimmed)) {
                          setNameError('Họ và tên chỉ được chứa chữ cái (a-z), không được chứa số hoặc ký tự đặc biệt!');
                        } else {
                          setNameError('');
                        }
                      }}
                    />
                  </div>
                  {nameError && (
                    <div className="form-field-error">
                      <AlertCircle size={14} />
                      <span>{nameError}</span>
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label>Số điện thoại liên hệ <span className="req">*</span></label>
                  <div className="input-wrapper">
                    <Phone size={16} className="input-icon" />
                    <input
                      type="tel"
                      required
                      placeholder="VD: 0987654321"
                      maxLength={10}
                      className={`form-input ${phoneError ? 'input-error' : ''}`}
                      value={phone}
                      onChange={(e) => {
                        const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setPhone(digitsOnly);
                        if (phoneError) setPhoneError('');
                        if (regError) setRegError('');
                      }}
                      onBlur={() => {
                        const cleanP = phone.trim().replace(/\D/g, '');
                        if (cleanP && cleanP.length < 10) {
                          setPhoneError(`Số điện thoại chưa đủ 10 số (mới nhập ${cleanP.length}/10 số)`);
                        } else if (cleanP && !cleanP.startsWith('0')) {
                          setPhoneError('Số điện thoại phải bắt đầu bằng số 0 (VD: 0987654321)');
                        } else {
                          setPhoneError('');
                        }
                      }}
                    />
                  </div>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.3rem', display: 'block' }}>
                    Số điện thoại dùng để liên hệ nhận thông tin và hỗ trợ từ Ban tổ chức
                  </span>
                  {phoneError && (
                    <div className="form-field-error">
                      <AlertCircle size={14} />
                      <span>{phoneError}</span>
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label>Địa chỉ Email (nhận vé điện tử)</label>
                  <div className="input-wrapper">
                    <Mail size={16} className="input-icon" />
                    <input
                      type="email"
                      placeholder="VD: an.nguyen@gmail.com"
                      className={`form-input ${emailError ? 'input-error' : ''}`}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (emailError) setEmailError('');
                        if (regError) setRegError('');
                      }}
                      onBlur={() => {
                        if (email.trim() && !isValidEmail(email)) {
                          setEmailError('Địa chỉ email không đúng định dạng (VD: an.nguyen@gmail.com)');
                        } else {
                          setEmailError('');
                        }
                      }}
                    />
                  </div>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.3rem', display: 'block' }}>
                    Email dùng để nhận vé điện tử và thông báo xác nhận từ hệ thống
                  </span>
                  {emailError && (
                    <div className="form-field-error">
                      <AlertCircle size={14} />
                      <span>{emailError}</span>
                    </div>
                  )}
                </div>

                {/* Nút Xóa toàn bộ form đặt dưới ô điền email */}
                {!paymentConfirmed && (
                  <div style={{ marginTop: '0.25rem' }}>
                    <button
                      type="button"
                      className="btn-clear-entire-form"
                      onClick={handleClearWholeForm}
                      title="Xóa toàn bộ dữ liệu đã nhập trên form và đặt lại từ đầu"
                    >
                      <RotateCcw size={13} />
                      <span>Xóa toàn bộ form</span>
                    </button>
                  </div>
                )}
                {/* Khối Mã ưu đãi & Số tiền thanh toán dự kiến đặt dưới email, sát nhau */}
                <div className="tab1-checkout-group">
                  {/* Mã ưu đãi */}
                  <div className="tab1-coupon-col">
                    <label className="tab1-bottom-label">Mã ưu đãi</label>
                    <div className="tab1-coupon-input-row">
                      <div className="input-wrapper" style={{ flex: 1, minWidth: 0 }}>
                        <Tag size={15} className="input-icon" />
                        <input
                          type="text"
                          placeholder=""
                          className="form-input"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyCoupon();
                            }
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-apply-coupon"
                        onClick={handleApplyCoupon}
                        disabled={checkingCoupon}
                      >
                        {checkingCoupon ? '...' : 'Áp dụng'}
                      </button>
                    </div>

                    {couponMsg.text && (
                      <div className="coupon-msg-row">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          {couponMsg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                          <span>{couponMsg.text}</span>
                        </div>
                        {couponMsg.type === 'success' && (
                          <button
                            type="button"
                            onClick={handleRemoveCoupon}
                            className="btn-remove-coupon"
                          >
                            Gỡ bỏ mã
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Số tiền thanh toán dự kiến đặt sát ngay dưới mã ưu đãi */}
                  <div className="tab1-price-col">
                    <label className="tab1-bottom-label">
                      Số tiền thanh toán dự kiến {quantity > 1 ? `(${quantity} vé)` : ''}
                    </label>
                    <div className="tab1-price-estimate-box">
                      <div className="tab1-price-meta">
                        {couponDiscount > 0 ? (
                          <span className="price-discount-tag">
                            Mã {appliedCoupon} (-{couponDiscount.toLocaleString('vi-VN')} đ)
                          </span>
                        ) : (
                          <span className="price-standard-tag">Tổng tạm tính</span>
                        )}
                      </div>
                      <div className="tab1-price-val">
                        {finalPrice.toLocaleString('vi-VN')} <span className="tab1-currency">VNĐ</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Cột 2 (Bên phải): Gói mong muốn & Quyền lợi chi tiết */}
              <div className="tab1-col-right">
                <h4 className="tab1-col-title">
                  <span>Gói trải nghiệm</span>
                </h4>

                {(!currentPlan || plans.length === 0) ? (
                  <div
                    className="plan-perks-box"
                    style={{
                      textAlign: 'center',
                      padding: '1.75rem 1rem',
                      borderColor: 'rgba(217, 119, 6, 0.35)',
                      background: 'rgba(217, 119, 6, 0.05)'
                    }}
                  >
                    <AlertCircle size={28} style={{ color: 'var(--accent-gold)', margin: '0 auto 0.6rem' }} />
                    <h5 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--text-main)', margin: 0, lineHeight: 1.5 }}>
                      Sự kiện chưa đến thời điểm mở bán vé
                    </h5>
                  </div>
                ) : (
                  <>
                    {/* Hàng chọn gói và số lượng vé đặt cạnh nhau gọn gàng */}
                    <div className="tab1-package-row">
                      <div className="form-group tab1-plan-select-group" ref={planDropdownRef} style={{ marginBottom: 0, position: 'relative' }}>
                        <label>Gói trải nghiệm mong muốn <span className="req">*</span></label>
                        <button
                          type="button"
                          className={`form-input custom-plan-select-trigger ${isPlanDropdownOpen ? 'is-open' : ''}`}
                          onClick={() => setIsPlanDropdownOpen((prev) => !prev)}
                          aria-haspopup="listbox"
                          aria-expanded={isPlanDropdownOpen}
                        >
                          <span className="selected-plan-name">
                            {currentPlan?.name || sortedPlans.find(p => p.id === currentPlanId)?.name || 'Chọn gói trải nghiệm'}
                          </span>
                          <ChevronDown
                            size={18}
                            className={`plan-select-chevron ${isPlanDropdownOpen ? 'open' : ''}`}
                          />
                        </button>

                        {isPlanDropdownOpen && (
                          <div className="custom-plan-dropdown-menu" role="listbox">
                            {sortedPlans.map((p) => {
                              const isSelected = p.id === currentPlanId;
                              return (
                                <div
                                  key={p.id}
                                  role="option"
                                  aria-selected={isSelected}
                                  className={`custom-plan-dropdown-item ${isSelected ? 'selected' : ''}`}
                                  onClick={() => {
                                    setCurrentPlanId(p.id);
                                    if (onSelectPlan) onSelectPlan(p.id);
                                    setIsPlanDropdownOpen(false);
                                  }}
                                >
                                  <span>{p.name}</span>
                                  {isSelected && <Check size={16} className="plan-check-icon" />}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Bộ chọn số lượng vé (Quantity Selector) */}
                      {maxPerOrder > 1 && !isSoldOut && (
                        <div className="form-group tab1-qty-group" style={{ marginBottom: 0 }}>
                          <label>Số lượng vé <span className="req">*</span></label>
                          <div className="quantity-selector-box compact">
                            <button
                              type="button"
                              className="btn-qty"
                              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                              disabled={quantity <= 1 || isSoldOut}
                              aria-label="Giảm số lượng vé"
                            >
                              –
                            </button>
                            <span className="qty-number">{quantity}</span>
                            <button
                              type="button"
                              className="btn-qty"
                              onClick={() => setQuantity((q) => Math.min(maxAllowedQuantity, q + 1))}
                              disabled={quantity >= maxAllowedQuantity || isSoldOut}
                              aria-label="Tăng số lượng vé"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Trạng thái slot & Giới hạn */}
                    {isSoldOut && (
                      <div className="alert alert-error" style={{ marginBottom: 0, padding: '0.5rem 0.85rem', fontSize: '0.85rem' }}>
                        <AlertCircle size={16} />
                        <span>Gói <strong>{currentPlan.name}</strong> hiện đã hết chỗ (Sold Out). Vui lòng chọn gói khác!</span>
                      </div>
                    )}

                    {/* Khung quyền lợi gói */}
                    <div className="plan-perks-box">
                      <div className="plan-perks-header">
                        <div className="plan-perks-header-left">
                          <span className="plan-perks-badge">Chi tiết quyền lợi</span>
                          <span className="plan-perks-people-badge">
                            {currentPlan.people || 1} <Users size={13} />
                          </span>
                        </div>
                        <span className="plan-perks-price">{planPrice.toLocaleString('vi-VN')} đ</span>
                      </div>

                      <ul className="plan-desc-list plan-perks-desc-list">
                        {parsePlanDescLines(currentPlan.description, currentPlan, { isBookingPage: true }).map((line, lIdx) => {
                          const isHighlighted = 
                            line.toLowerCase().includes('ưu tiên') || 
                            line.toLowerCase().includes('quà') || 
                            line.toLowerCase().includes('chọn nước') ||
                            line.toLowerCase().includes('quyền lợi');
                          return (
                            <li key={lIdx} className={`plan-desc-item ${isHighlighted ? 'is-base-perk' : ''}`}>
                              <Check size={15} className="benefit-check plan-desc-check" />
                              <span className="plan-desc-text">
                                {isHighlighted ? <strong>{line}</strong> : line}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </>
                )}
              </div>
            </div>
          </form>
        )}

        {/* ================= TAB 2: XÁC NHẬN THÔNG TIN ================= */}
        {currentTab === 2 && (
          <div className="tab-pane-fade">
            <div className="confirm-box">
              {/* Header tóm tắt đơn đăng ký theo layout mẫu */}
              <div className="confirm-summary-header">
                <h3 className="confirm-summary-title">Tóm tắt đơn đăng ký</h3>
                <p className="confirm-summary-subtitle">Bước 2 – Vui lòng kiểm tra lại trước khi thanh toán.</p>
              </div>

              {/* Thẻ tóm tắt gói & chi phí theo layout mẫu */}
              <div className="confirm-summary-card">
                <div className="summary-card-top">
                  <div className="summary-card-plan-name">
                    {currentPlan?.name} {quantity > 1 ? `(x${quantity} vé)` : ''}
                  </div>
                  <div className="summary-card-meta">
                    {String((Number(currentPlan?.people) || 1) * quantity).padStart(2, '0')} người · {String((Number(currentPlan?.drink) || 1) * quantity).padStart(2, '0')} đồ uống · {String((Number(currentPlan?.tohe) || 1) * quantity).padStart(2, '0')} tác phẩm tò he
                  </div>
                  <div className="summary-card-plan-price">
                    {totalPlanPrice.toLocaleString('vi-VN')}đ
                  </div>
                </div>

                <div className="summary-card-divider" />

                {couponDiscount > 0 && (
                  <div className="summary-card-discount-row">
                    <span className="summary-discount-label">Ưu đãi giảm giá ({appliedCoupon}):</span>
                    <span className="summary-discount-val">-{couponDiscount.toLocaleString('vi-VN')}đ</span>
                  </div>
                )}

                <div className="summary-card-bottom">
                  <span className="summary-total-label">Tổng thanh toán</span>
                  <span className="summary-total-val">{finalPrice.toLocaleString('vi-VN')}đ</span>
                </div>
              </div>

              {/* Thông tin cơ bản người đặt & địa điểm giữ nguyên */}
              <div className="confirm-user-info-grid">
                <div className="confirm-info-item">
                  <span className="confirm-info-lbl">Họ tên:</span>
                  <span className="confirm-info-val">{name}</span>
                </div>
                <div className="confirm-info-item">
                  <span className="confirm-info-lbl">SĐT liên hệ:</span>
                  <span className="confirm-info-val">{phone}</span>
                </div>
                {email ? (
                  <div className="confirm-info-item">
                    <span className="confirm-info-lbl">Email nhận vé:</span>
                    <span className="confirm-info-val">{email}</span>
                  </div>
                ) : null}
                <div className="confirm-info-item">
                  <span className="confirm-info-lbl">Quyền lợi:</span>
                  <span className="confirm-info-val">
                    {(Number(currentPlan?.drink) || 1) * quantity} đồ uống, {(Number(currentPlan?.tohe) || 1) * quantity} tác phẩm tò he mang về
                  </span>
                </div>
                <div className="confirm-info-item confirm-info-full">
                  <span className="confirm-info-lbl">Địa điểm:</span>
                  <a
                    href="https://www.google.com/maps/search/?api=1&query=XVW2%2BVC+Bach+Mai%2C+Ha+Noi%2C+Vietnam"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="confirm-info-val"
                    style={{ color: 'var(--color-primary, #b83a28)', textDecoration: 'underline' }}
                    title="Mở vị trí chính xác trên Google Maps"
                  >
                    Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội
                  </a>
                </div>
              </div>

              {/* BƯỚC 2: KIỂM TRA VÉ NHIỀU NGƯỜI ((currentPlan.people * quantity) > 1) */}
              {((Number(currentPlan?.people) || 1) * quantity) > 1 && (
                <div className="members-confirm-panel" style={{ marginTop: '1.75rem' }}>
                  <div className="members-panel-header">
                    <div className="members-title-group">
                      <Users size={18} className="members-header-icon" />
                      <span className="confirm-section-title" style={{ margin: 0 }}>
                        Danh sách thành viên tham gia
                      </span>
                      <span className={`members-count-pill ${members.length === ((Number(currentPlan?.people) || 1) * quantity) ? 'full' : 'pending'}`}>
                        {members.length}/{(Number(currentPlan?.people) || 1) * quantity} người
                      </span>
                    </div>

                    <div className="members-header-btn-group">
                      <button
                        type="button"
                        className="btn-member-tool copy-buyer"
                        onClick={handleCopyBuyerToMembers}
                        title="Sao chép thông tin người mua đưa vào danh sách người tham gia"
                      >
                        <Copy size={13} />
                        <span>Copy thông tin người mua</span>
                      </button>

                      {members.length < ((Number(currentPlan?.people) || 1) * quantity) && (
                        <button
                          type="button"
                          className="btn-member-tool add-member"
                          onClick={handleOpenAddMember}
                          title="Thêm thành viên mới vào danh sách"
                        >
                          <Plus size={13} />
                          <span>Thêm thành viên</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="members-table-wrapper">
                    <table className="members-table">
                      <thead>
                        <tr>
                          <th style={{ width: '45px', textAlign: 'center' }}>STT</th>
                          <th>Họ và tên</th>
                          <th>Số điện thoại</th>
                          <th>Email</th>
                          <th style={{ width: '90px', textAlign: 'center' }}>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {members.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
                              Chưa có thông tin thành viên nào. Bấm <strong>"Copy thông tin người mua"</strong> hoặc <strong>"Thêm thành viên"</strong> để nhập thông tin người đi!
                            </td>
                          </tr>
                        ) : (
                          members.map((mem, idx) => {
                            const isBuyerRow =
                              mem.phone === phone.replace(/\D/g, '') &&
                              mem.name.trim().toLowerCase() === name.trim().toLowerCase();
                            return (
                              <tr key={mem.id || idx}>
                                <td style={{ textAlign: 'center', fontWeight: '700', color: 'var(--accent-gold)' }}>
                                  {idx + 1}
                                </td>
                                <td style={{ fontWeight: '600' }}>
                                  <span>{mem.name}</span>
                                  {isBuyerRow && <span className="buyer-mini-tag">Người mua</span>}
                                </td>
                                <td>{mem.phone}</td>
                                <td style={{ color: mem.email ? 'inherit' : 'var(--text-muted)' }}>
                                  {mem.email || '—'}
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  <div className="member-action-cell">
                                    <button
                                      type="button"
                                      className="btn-member-action edit"
                                      onClick={() => handleOpenEditMember(idx)}
                                      title="Sửa thông tin thành viên này"
                                    >
                                      <Edit3 size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-member-action delete"
                                      onClick={() => handleDeleteMember(idx)}
                                      title="Xóa thành viên này"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Danh sách thẻ thành viên cho giao diện hẹp (Mobile / Tablet) chuẩn thiết kế trang Lookup */}
                  <div className="members-mobile-cards">
                    {members.length === 0 ? (
                      <div className="members-empty-card">
                        Chưa có thông tin thành viên nào. Bấm <strong>"Copy thông tin người mua"</strong> hoặc <strong>"Thêm thành viên"</strong> để nhập thông tin người đi!
                      </div>
                    ) : (
                      members.map((mem, idx) => {
                        const isBuyerRow =
                          mem.phone === phone.replace(/\D/g, '') &&
                          mem.name.trim().toLowerCase() === name.trim().toLowerCase();
                        return (
                          <div key={mem.id || idx} className="lookup-info-table-panel member-lookup-card">
                            <div className="lookup-info-table-header member-card-header">
                              <div className="member-card-header-left">
                                <Users size={17} className="lookup-table-icon" />
                                <h4 className="lookup-info-table-title">
                                  Thành viên {idx + 1}
                                  {isBuyerRow && <span className="buyer-mini-tag">Người mua</span>}
                                </h4>
                              </div>

                              <div className="member-card-actions">
                                <button
                                  type="button"
                                  className="btn-member-action edit"
                                  onClick={() => handleOpenEditMember(idx)}
                                  title="Sửa thông tin thành viên này"
                                >
                                  <Edit3 size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="btn-member-action delete"
                                  onClick={() => handleDeleteMember(idx)}
                                  title="Xóa thành viên này"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>

                            <div className="lookup-info-table-body">
                              <div className="lookup-info-row">
                                <span className="lookup-info-label">
                                  <Users size={14} />
                                  <span>Họ và tên</span>
                                </span>
                                <span className="lookup-info-value">{mem.name}</span>
                              </div>

                              <div className="lookup-info-row">
                                <span className="lookup-info-label">
                                  <Phone size={14} />
                                  <span>Số điện thoại</span>
                                </span>
                                <span className="lookup-info-value">{mem.phone}</span>
                              </div>

                              <div className="lookup-info-row">
                                <span className="lookup-info-label">
                                  <Mail size={14} />
                                  <span>Email liên hệ</span>
                                </span>
                                <span className="lookup-info-value" style={{ fontSize: '0.92rem' }}>
                                  {mem.email || '—'}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {members.length < ((Number(currentPlan?.people) || 1) * quantity) && (
                    <div className="members-note-alert" style={{ color: '#f59e0b', fontWeight: 600 }}>
                      ⚠️ Gói <strong>{currentPlan.name}</strong> {quantity > 1 ? `x${quantity}` : ''} gồm <strong>{(Number(currentPlan?.people) || 1) * quantity} người</strong>. Bạn cần nhập đủ {(Number(currentPlan?.people) || 1) * quantity} thành viên trước khi sang bước thanh toán (hiện có: {members.length}/{(Number(currentPlan?.people) || 1) * quantity}).
                    </div>
                  )}
                </div>
              )}

              {/* Checkbox xác nhận thông tin theo mẫu */}
              <label className={`confirm-agreement-box ${isConfirmed ? 'is-checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={isConfirmed}
                  onChange={(e) => setIsConfirmed(e.target.checked)}
                  style={{ display: 'none' }}
                />
                <div className="confirm-custom-circle" aria-hidden="true">
                  {isConfirmed && <Check size={12} strokeWidth={3} style={{ color: '#fff' }} />}
                </div>
                <span className="confirm-agreement-text">
                  Tôi đã kiểm tra đúng hạng vé, số tiền, thông tin nhận vé.
                </span>
              </label>
            </div>

            {/* Modal Thêm / Sửa thành viên */}
            {memberModal.isOpen && (
              <div className="member-modal-backdrop" onClick={handleCloseMemberModal}>
                <div className="member-modal-content" onClick={(e) => e.stopPropagation()}>
                  <div className="member-modal-head">
                    <h4 className="member-modal-heading">
                      {memberModal.mode === 'add' ? 'Thêm thành viên tham gia' : 'Chỉnh sửa thông tin thành viên'}
                    </h4>
                    <button
                      type="button"
                      className="btn-close-modal"
                      onClick={handleCloseMemberModal}
                      title="Đóng"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="member-modal-body">
                    {/* Nút dán nhanh thông tin người mua */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.85rem' }}>
                      <button
                        type="button"
                        className="btn-paste-buyer-info"
                        onClick={handlePasteBuyerToForm}
                        title="Điền nhanh thông tin từ người mua ở Bước 1"
                      >
                        <Copy size={13} />
                        <span>Dán thông tin người mua</span>
                      </button>
                    </div>

                    {memberFormError && (
                      <div className="alert alert-error" style={{ marginBottom: '1rem', padding: '0.6rem 0.8rem', fontSize: '0.85rem' }}>
                        <AlertCircle size={16} />
                        <span>{memberFormError}</span>
                      </div>
                    )}

                    <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                      <label>Họ và tên thành viên <span className="req">*</span></label>
                      <div className="input-wrapper">
                        <User size={16} className="input-icon" />
                        <input
                          type="text"
                          className="form-input"
                          placeholder="VD: Nguyễn Văn B"
                          value={memberForm.name}
                          onChange={(e) => {
                            setMemberForm({ ...memberForm, name: e.target.value });
                            if (memberFormError) setMemberFormError('');
                          }}
                          autoFocus
                        />
                      </div>
                    </div>

                    <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                      <label>Số điện thoại liên hệ <span className="req">*</span> (10 chữ số)</label>
                      <div className="input-wrapper">
                        <Phone size={16} className="input-icon" />
                        <input
                          type="tel"
                          className="form-input"
                          placeholder="VD: 0987654321"
                          maxLength={10}
                          value={memberForm.phone}
                          onChange={(e) => {
                            const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                            setMemberForm({ ...memberForm, phone: digitsOnly });
                            if (memberFormError) setMemberFormError('');
                          }}
                        />
                      </div>
                    </div>

                    <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                      <label>Email nhận vé (tùy chọn)</label>
                      <div className="input-wrapper">
                        <Mail size={16} className="input-icon" />
                        <input
                          type="email"
                          className="form-input"
                          placeholder="VD: b.nguyen@gmail.com"
                          value={memberForm.email}
                          onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="member-modal-foot">
                    <button
                      type="button"
                      className="btn-modal-back"
                      onClick={handleCloseMemberModal}
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '0.65rem 1.4rem', borderRadius: 'var(--radius-md, 12px)' }}
                      onClick={handleSaveMember}
                    >
                      {memberModal.mode === 'add' ? 'Thêm vào danh sách' : 'Lưu thay đổi'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: THANH TOÁN PAYOS EMBEDDED ================= */}
        {currentTab === 3 && (
          <div className="tab-pane-fade">
            {!paymentConfirmed ? (
              <div>
                {/* Thanh tiêu đề tinh gọn Bước 3 - Bỏ các badge thừa thãi */}
                <div
                  className="payos-header-bar"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    marginBottom: '1.25rem'
                  }}
                >
                  <div style={{ fontSize: '0.92rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span>Mã đơn hàng:</span>
                    <strong style={{ color: 'var(--accent-gold)', fontSize: '1.05rem', letterSpacing: '0.04em' }}>{orderCode}</strong>
                  </div>

                  <div
                    style={{
                      fontSize: '0.85rem',
                      color: isOrderExpired ? '#ef4444' : 'var(--accent-gold)',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      background: isOrderExpired ? 'rgba(239, 68, 68, 0.1)' : 'var(--box-secondary-bg)',
                      padding: '0.35rem 0.85rem',
                      borderRadius: 'var(--radius-sm, 8px)',
                      border: `1px solid ${isOrderExpired ? 'rgba(239, 68, 68, 0.3)' : 'var(--tag-border)'}`
                    }}
                  >
                    <Clock size={14} style={{ color: isOrderExpired ? '#ef4444' : 'var(--accent-gold)' }} />
                    <span>{isOrderExpired ? 'Đã hết hạn 30 phút' : `Hết hạn sau: ${orderExpiryDisplay}`}</span>
                  </div>
                </div>

                {/* Khi đơn hàng hết hạn 30 phút tính từ create_booking */}
                {isOrderExpired ? (
                  <div
                    style={{
                      background: 'rgba(239, 68, 68, 0.08)',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      borderRadius: 'var(--radius-md, 12px)',
                      padding: '1.75rem 1.5rem',
                      marginTop: '1.25rem',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '1rem',
                      color: '#ef4444'
                    }}
                  >
                    <AlertCircle size={28} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div style={{ flex: 1 }}>
                      <h4 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem', fontWeight: 700, color: '#ef4444' }}>
                        Đơn hàng đã hết hạn thanh toán (30 phút)
                      </h4>
                      <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: '1.6', color: 'var(--text-main)' }}>
                        Đơn hàng #{orderCode} đã vượt quá thời hạn giữ chỗ 30 phút tính từ lúc tạo đơn (create_booking). Để đảm bảo công bằng cho các khách hàng khác, slot giữ chỗ và mã giảm giá đã được hoàn trả lại hệ thống. Vui lòng bấm bên dưới để đặt lại đơn mới.
                      </p>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ marginTop: '1.15rem', padding: '0.65rem 1.35rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                        onClick={handleCancelExistingPendingOrder}
                        disabled={cancelingOrder}
                      >
                        <RotateCcw size={15} />
                        <span>{cancelingOrder ? 'Đang giải phóng đơn...' : 'Đặt lại đơn mới ngay'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Thanh trạng thái Realtime đang lắng nghe thanh toán */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.65rem 1rem',
                        borderRadius: 'var(--radius-md, 12px)',
                        background: payOSReceived ? 'rgba(16, 185, 129, 0.12)' : 'var(--box-secondary-bg)',
                        border: `1px solid ${payOSReceived ? 'rgba(16, 185, 129, 0.3)' : 'var(--card-border)'}`,
                        marginBottom: '1rem',
                        fontSize: '0.88rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <div
                          style={{
                            width: '9px',
                            height: '9px',
                            borderRadius: '50%',
                            background: payOSReceived ? '#10b981' : '#3b82f6',
                            boxShadow: payOSReceived ? '0 0 10px #10b981' : '0 0 8px #3b82f6',
                            animation: 'pulse 1.8s infinite'
                          }}
                        />
                        <span style={{ fontWeight: 600, color: payOSReceived ? '#10b981' : 'var(--text-main)' }}>
                          {payOSReceived
                            ? 'Đã nhận thanh toán thành công! Đang kích hoạt vé...'
                            : 'Đang chờ duyệt thanh toán'}
                        </span>
                      </div>
                      {payOSReceived && (
                        <span style={{ fontSize: '0.78rem', color: '#10b981', fontWeight: 600 }}>
                          Hoàn tất
                        </span>
                      )}
                    </div>

                    {/* Container ngầm duy trì kết nối WebSocket Realtime & postMessage của payOS SDK */}
                    <div
                      id="payos-checkout-container"
                      style={{
                        position: 'absolute',
                        width: '1px',
                        height: '1px',
                        opacity: 0.01,
                        pointerEvents: 'none',
                        overflow: 'hidden',
                        zIndex: -9999,
                        left: '-9999px'
                      }}
                      aria-hidden="true"
                    />

                    {/* Thanh chọn 2 Tab: Mặc định (Tự động) vs Duyệt thủ công */}
                    <div className="payment-subtab-switch">
                      <button
                        type="button"
                        onClick={() => setPaymentSubTab('default')}
                        className={`payment-subtab-btn ${paymentSubTab === 'default' ? 'active' : ''}`}
                      >
                        <Zap size={15} />
                        <span>Mặc định (Tự động)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentSubTab('manual')}
                        className={`payment-subtab-btn ${paymentSubTab === 'manual' ? 'active' : ''}`}
                      >
                        <CreditCard size={15} />
                        <span>Duyệt thủ công</span>
                      </button>
                    </div>

                    {/* ================= TAB 1: MẶC ĐỊNH (TỰ ĐỘNG PAYOS) ================= */}
                    {paymentSubTab === 'default' && (
                      <div>
                        {/* Trạng thái đang tải payOS (gọn 1 dòng) */}
                        {loadingPayos && !payosPaymentData && (
                          <div className="payos-loading-state">
                            <div className="payos-spinner" />
                            <span>Đang khởi tạo mã thanh toán payOS, vui lòng đợi trong giây lát...</span>
                          </div>
                        )}

                        {/* Thông báo lỗi payOS nếu có */}
                        {payosError && (
                          <div className="payos-error-banner" style={{ marginBottom: '1.25rem' }}>
                            <AlertCircle size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
                            <div style={{ flex: 1 }}>
                              <div style={{ fontWeight: 700, marginBottom: '0.25rem' }}>
                                Lưu ý kết nối payOS
                              </div>
                              <div>{payosError}</div>
                              <div style={{ marginTop: '0.4rem', fontSize: '0.82rem', opacity: 0.9 }}>
                                Bạn có thể chuyển sang tab "Duyệt thủ công" ở trên để chuyển khoản trực tiếp.
                              </div>
                              <button
                                type="button"
                                onClick={() => createPayosPaymentLink(orderCode)}
                                className="btn-copy-chip"
                                style={{ marginTop: '0.6rem', display: 'inline-flex' }}
                              >
                                <RefreshCw size={12} />
                                <span>Thử kết nối lại payOS</span>
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="payOS-wrapper">
                          {/* VietQR Code Box */}
                          <div className="qr-box">
                            {payosPaymentData && (payosPaymentData.qrLink || payosPaymentData.accountNumber) ? (
                              <>
                                <div className="qr-image-frame">
                                  <div className="qr-scan-line" />
                                  <img
                                    src={
                                      payosPaymentData.qrLink ||
                                      `https://img.vietqr.io/image/${payosPaymentData.bin || '970422'}-${payosPaymentData.accountNumber}-payos.jpg?addInfo=${encodeURIComponent(payosPaymentData.description || `TOHE ${orderCode}`)}&amount=${payosPaymentData.amount || finalPrice}`
                                    }
                                    alt="VietQR Chuyển khoản payOS"
                                    className="qr-img"
                                    loading="lazy"
                                    decoding="async"
                                    width="320"
                                    height="320"
                                  />
                                </div>
                                <div className="qr-instruction">
                                  Quét mã QR bằng App Ngân hàng bất kỳ hoặc Ví MoMo/ZaloPay để thanh toán tự động
                                </div>
                              </>
                            ) : (
                              <div
                                className="qr-image-frame qr-loading-frame"
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  minHeight: '280px',
                                  padding: '1.75rem 1.25rem',
                                  background: 'rgba(0, 0, 0, 0.04)',
                                  borderRadius: 'var(--radius-md, 12px)',
                                  border: '1px dashed var(--card-border, #ddd)',
                                  gap: '0.85rem'
                                }}
                              >
                                <RefreshCw size={36} className="registration-spin lookup-spin" style={{ color: 'var(--accent-gold)' }} />
                                <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-main)', textAlign: 'center' }}>
                                  {loadingPayos ? 'Đang kết nối cổng payOS...' : 'Đang nạp mã QR thanh toán...'}
                                </div>
                                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', maxWidth: '240px', lineHeight: 1.45 }}>
                                  Hệ thống đang kết nối ngân hàng để lấy mã thanh toán định danh tự động
                                </div>
                                {!loadingPayos && (
                                  <button
                                    type="button"
                                    className="btn-payos-retry"
                                    style={{ fontSize: '0.82rem', padding: '0.45rem 0.95rem', marginTop: '0.25rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}
                                    onClick={() => createPayosPaymentLink(orderCode)}
                                  >
                                    <RefreshCw size={13} />
                                    <span>Tải lại mã QR</span>
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Các nút hành động tối ưu cho điện thoại */}
                            <div className="qr-mobile-actions">
                              {payosPaymentData && (payosPaymentData.qrLink || payosPaymentData.accountNumber) && (
                                <button
                                  type="button"
                                  className="btn-qr-action btn-download-qr"
                                  onClick={() =>
                                    handleDownloadQr(
                                      payosPaymentData.qrLink ||
                                        `https://img.vietqr.io/image/${payosPaymentData.bin || '970422'}-${payosPaymentData.accountNumber}-payos.jpg?addInfo=${encodeURIComponent(payosPaymentData.description || `TOHE ${orderCode}`)}&amount=${payosPaymentData.amount || finalPrice}`,
                                      orderCode
                                    )
                                  }
                                  disabled={downloadingQr}
                                >
                                  <Download size={14} />
                                  <span>{downloadingQr ? 'Đang lưu ảnh...' : 'Tải mã QR về máy'}</span>
                                </button>
                              )}

                              {payosCheckoutUrl && (
                                <a
                                  href={payosCheckoutUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn-qr-action btn-open-banking"
                                >
                                  <Smartphone size={14} />
                                  <span>Mở App Ngân hàng</span>
                                  <ExternalLink size={12} />
                                </a>
                              )}
                            </div>

                            {payosPaymentData && (payosPaymentData.qrLink || payosPaymentData.accountNumber) && (
                              <div className="qr-mobile-hint">
                                💡 <strong>Mẹo trên điện thoại:</strong> Bạn có thể bấm <em>Tải mã QR</em> để lưu vào máy, sau đó mở app ngân hàng chọn <em>Quét QR từ ảnh</em> để thanh toán ngay.
                              </div>
                            )}
                          </div>

                          {/* Bank Transfer Details Table */}
                          <div className="bank-detail-card">
                            <h4
                              style={{
                                fontSize: '1.05rem',
                                fontWeight: '700',
                                marginBottom: '1rem',
                                color: 'var(--text-main)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.5rem'
                              }}
                            >
                              <Zap size={18} style={{ color: 'var(--accent-gold)' }} />
                              <span>Thông tin chuyển khoản tự động (payOS)</span>
                            </h4>

                            <div className="bank-item-row">
                              <span className="bank-item-label">Ngân hàng:</span>
                              <span className="bank-item-val">MB Bank (TMCP Quân Đội)</span>
                            </div>

                            <div className="bank-item-row">
                              <span className="bank-item-label">Chủ tài khoản:</span>
                              <span className="bank-item-val">
                                {payosPaymentData?.accountName || 'NGUYEN HOANG CONG'}
                              </span>
                            </div>

                            <div className="bank-item-row">
                              <span className="bank-item-label">Số tài khoản:</span>
                              <div className="bank-item-val-group">
                                <span className="bank-item-val" style={{ letterSpacing: '0.05em', fontWeight: 600 }}>
                                  {payosPaymentData?.accountNumber || 'Đang tạo...'}
                                </span>
                                {payosPaymentData?.accountNumber && (
                                  <button
                                    type="button"
                                    className="btn-copy-chip"
                                    onClick={() => handleCopy(payosPaymentData.accountNumber, 'account_auto')}
                                  >
                                    <Copy size={12} />
                                    <span>{copiedField === 'account_auto' ? 'Đã chép' : 'Sao chép'}</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="bank-item-row">
                              <span className="bank-item-label">Số tiền:</span>
                              <div className="bank-item-val-group">
                                <span className="bank-item-val" style={{ color: 'var(--accent-gold)', fontSize: '1.1rem' }}>
                                  {(payosPaymentData?.amount || finalPrice).toLocaleString('vi-VN')} đ
                                </span>
                                <button
                                  type="button"
                                  className="btn-copy-chip"
                                  onClick={() => handleCopy(String(payosPaymentData?.amount || finalPrice), 'amount_auto')}
                                >
                                  <Copy size={12} />
                                  <span>{copiedField === 'amount_auto' ? 'Đã chép' : 'Sao chép'}</span>
                                </button>
                              </div>
                            </div>

                            <div
                              className="bank-item-row"
                              style={{
                                background: 'var(--tag-bg)',
                                margin: '0.5rem -0.5rem 0',
                                padding: '0.75rem 0.5rem',
                                borderRadius: 'var(--radius-sm, 8px)',
                                border: '1px solid var(--tag-border)'
                              }}
                            >
                              <span className="bank-item-label" style={{ color: 'var(--accent-gold)', fontWeight: '700' }}>
                                Nội dung CK:
                              </span>
                              <div className="bank-item-val-group">
                                <span className="bank-item-val" style={{ color: 'var(--accent-gold)', letterSpacing: '0.05em' }}>
                                  {payosPaymentData?.description || `TOHE ${orderCode}`}
                                </span>
                                <button
                                  type="button"
                                  className="btn-copy-chip"
                                  onClick={() => handleCopy(payosPaymentData?.description || `TOHE ${orderCode}`, 'content_auto')}
                                >
                                  <Copy size={12} />
                                  <span>{copiedField === 'content_auto' ? 'Đã chép' : 'Sao chép'}</span>
                                </button>
                              </div>
                            </div>

                            <div className="payOS-tip-box" style={{ marginTop: '1rem' }}>
                              ⚡ <strong>Xác nhận tự động:</strong> Giữ nguyên nội dung chuyển khoản để hệ thống tự động ghi nhận thanh toán & gửi vé qua email trong 3 - 5 giây.
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ================= TAB 2: DUYỆT THỦ CÔNG ================= */}
                    {paymentSubTab === 'manual' && (
                      <div>
                        <div className="payOS-wrapper">
                          {/* VietQR Code Box */}
                          <div className="qr-box">
                            <div className="qr-image-frame">
                              <div className="qr-scan-line" />
                              <img
                                src={`https://img.vietqr.io/image/MB-0349081365-compact2.png?amount=${finalPrice}&addInfo=${encodeURIComponent(orderCode || '')}&accountName=${encodeURIComponent('TRAN THI OANH')}`}
                                alt="VietQR Chuyển khoản Thủ Công"
                                className="qr-img"
                                loading="lazy"
                                decoding="async"
                                width="320"
                                height="320"
                              />
                            </div>
                            <div className="qr-instruction">
                              Quét mã chuyển khoản trực tiếp tới tài khoản Ban tổ chức Workshop
                            </div>

                            {/* Nút tải mã QR về máy trên mobile */}
                            <div className="qr-mobile-actions">
                              <button
                                type="button"
                                className="btn-qr-action btn-download-qr"
                                onClick={() =>
                                  handleDownloadQr(
                                    `https://img.vietqr.io/image/MB-0349081365-compact2.png?amount=${finalPrice}&addInfo=${encodeURIComponent(orderCode || '')}&accountName=${encodeURIComponent('TRAN THI OANH')}`,
                                    orderCode
                                  )
                                }
                                disabled={downloadingQr}
                              >
                                <Download size={14} />
                                <span>{downloadingQr ? 'Đang lưu ảnh...' : 'Tải mã QR về máy'}</span>
                              </button>
                            </div>

                            <div className="qr-mobile-hint">
                              💡 <strong>Mẹo trên điện thoại:</strong> Tải mã QR về máy và mở app ngân hàng quét từ thư viện ảnh để không cần nhập thông tin thủ công.
                            </div>
                          </div>

                          {/* Bank Transfer Details Table */}
                          <div className="bank-detail-card">
                            <h4
                              style={{
                                fontSize: '1.05rem',
                                fontWeight: '700',
                                marginBottom: '1rem',
                                color: 'var(--text-main)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.5rem'
                              }}
                            >
                              <CreditCard size={18} style={{ color: 'var(--accent-gold)' }} />
                              <span>Thông tin chuyển khoản duyệt thủ công</span>
                            </h4>

                            <div className="bank-item-row">
                              <span className="bank-item-label">Ngân hàng:</span>
                              <span className="bank-item-val">MB Bank (Ngân hàng TMCP Quân Đội)</span>
                            </div>

                            <div className="bank-item-row">
                              <span className="bank-item-label">Chủ tài khoản:</span>
                              <span className="bank-item-val">TRAN THI OANH</span>
                            </div>

                            <div className="bank-item-row">
                              <span className="bank-item-label">Số tài khoản:</span>
                              <div className="bank-item-val-group">
                                <span className="bank-item-val">0349081365</span>
                                <button
                                  type="button"
                                  className="btn-copy-chip"
                                  onClick={() => handleCopy('0349081365', 'account_manual')}
                                >
                                  <Copy size={12} />
                                  <span>{copiedField === 'account_manual' ? 'Đã chép' : 'Sao chép'}</span>
                                </button>
                              </div>
                            </div>

                            <div className="bank-item-row">
                              <span className="bank-item-label">Số tiền:</span>
                              <div className="bank-item-val-group">
                                <span className="bank-item-val" style={{ color: 'var(--accent-gold)', fontSize: '1.1rem' }}>
                                  {finalPrice.toLocaleString('vi-VN')} đ
                                </span>
                                <button
                                  type="button"
                                  className="btn-copy-chip"
                                  onClick={() => handleCopy(String(finalPrice), 'amount_manual')}
                                >
                                  <Copy size={12} />
                                  <span>{copiedField === 'amount_manual' ? 'Đã chép' : 'Sao chép'}</span>
                                </button>
                              </div>
                            </div>

                            <div
                              className="bank-item-row"
                              style={{
                                background: 'var(--tag-bg)',
                                marginTop: '0.5rem',
                                padding: '0.75rem 0.75rem',
                                borderRadius: 'var(--radius-sm, 8px)',
                                border: '1px solid var(--tag-border)'
                              }}
                            >
                              <span className="bank-item-label" style={{ color: 'var(--accent-gold)', fontWeight: '700' }}>
                                Nội dung CK:
                              </span>
                              <div className="bank-item-val-group">
                                <span className="bank-item-val" style={{ color: 'var(--accent-gold)', letterSpacing: '0.05em' }}>
                                  {orderCode}
                                </span>
                                <button
                                  type="button"
                                  className="btn-copy-chip"
                                  onClick={() => handleCopy(orderCode, 'content_manual')}
                                >
                                  <Copy size={12} />
                                  <span>{copiedField === 'content_manual' ? 'Đã chép' : 'Sao chép'}</span>
                                </button>
                              </div>
                            </div>

                            <div className="payOS-tip-box" style={{ marginTop: '1rem' }}>
                              📌 <strong>Lưu ý đối soát thủ công:</strong> Sau khi bạn chuyển khoản theo thông tin trên, Ban tổ chức sẽ kiểm tra biến động số dư và kích hoạt vé qua Email/Zalo đăng ký của bạn.
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Nút hoàn tất thanh toán */}
                    <div style={{ marginTop: '1.5rem' }}>
                      {paymentSubTab === 'manual' || payOSReceived ? (
                        <button
                          type="button"
                          className="btn-payOS-ready"
                          onClick={handlePaymentSuccessConfirm}
                          disabled={confirmingPayment}
                          style={{ marginTop: '0.75rem' }}
                        >
                          <CheckCircle2 size={18} />
                          <span>{confirmingPayment ? 'Đang xác nhận...' : 'Tôi đã chuyển khoản thành công'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-payOS-waiting"
                          disabled={true}
                          style={{ marginTop: '0.75rem' }}
                          title="Hệ thống sẽ tự động kích hoạt khi payOS nhận tiền thành công"
                        >
                          <CheckCircle2 size={18} />
                          <span>Tôi đã chuyển khoản thành công</span>
                        </button>
                      )}
                    </div>
                  </>
                )}

              </div>
            ) : (
              /* Payment Success Ticket */
              <div
                style={{
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  borderRadius: 'var(--radius-modal, 20px)',
                  padding: '2.5rem 2rem',
                  textAlign: 'center'
                }}
              >
                <div
                  style={{
                    width: '64px',
                    height: '64px',
                    borderRadius: 'var(--radius-circle, 50%)',
                    background: '#10b981',
                    color: '#ffffff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '1.25rem',
                    boxShadow: '0 0 24px rgba(16, 185, 129, 0.5)'
                  }}
                >
                  <CheckCircle2 size={36} />
                </div>

                <h3 style={{ fontSize: '1.6rem', fontWeight: '800', marginBottom: '0.5rem', color: 'var(--text-main)' }}>
                  Đăng Ký & Thanh Toán Thành Công!
                </h3>
                <p
                  style={{
                    color: 'var(--text-muted)',
                    fontSize: '0.95rem',
                    maxWidth: '520px',
                    margin: '0 auto 1.75rem',
                    lineHeight: '1.6'
                  }}
                >
                  Cảm ơn bạn <strong>{name}</strong>! Tò He Ngựa Hé đã ghi nhận đơn đăng ký cho gói{' '}
                  <strong>{currentPlan.name}</strong>. Nghệ nhân và đội ngũ đã chuẩn bị sẵn sàng nguyên liệu để chào đón bạn.
                </p>

                <div
                  style={{
                    display: 'inline-block',
                    background: 'var(--box-secondary-bg)',
                    border: '1px dashed var(--tag-border)',
                    borderRadius: 'var(--radius-md, 12px)',
                    padding: '1rem 2rem',
                    marginBottom: '2rem'
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em'
                    }}
                  >
                    Mã phiếu trải nghiệm workshop
                  </div>
                  <div
                    style={{
                      fontSize: '1.8rem',
                      fontWeight: '900',
                      color: 'var(--accent-gold)',
                      letterSpacing: '0.05em',
                      marginTop: '0.25rem'
                    }}
                  >
                    {orderCode}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.85rem', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn-hero-primary"
                    onClick={handleViewOrderDetails}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      padding: '0.85rem 1.8rem',
                      fontSize: '1rem',
                      fontWeight: '700',
                      borderRadius: 'var(--radius-md, 12px)',
                      cursor: 'pointer'
                    }}
                  >
                    <ReceiptText size={20} />
                    <span>Xem chi tiết đơn</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-hero-secondary"
                    onClick={handleResetForm}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.85rem 1.5rem',
                      fontSize: '0.95rem',
                      borderRadius: 'var(--radius-md, 12px)'
                    }}
                  >
                    <RefreshCw size={16} />
                    <span>Đặt vé mới</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Nút bấm ở dưới đáy form (Đẩy ra ngoài form) */}
      <div className="reg-bottom-actions">
        {currentTab === 1 && (
          <button
            type="submit"
            form="reg-info-form"
            className="btn-submit-reg"
            onClick={handleProceedToConfirm}
            disabled={submitting}
          >
            <span>Xác nhận thông tin</span>
            <ArrowRight size={18} className="btn-icon-arrow" />
          </button>
        )}

        {currentTab === 2 && (
          <div className="reg-nav-buttons">
            <button
              type="button"
              className="btn-reg-back"
              onClick={() => setCurrentTab(1)}
              disabled={submitting}
            >
              <ArrowLeft size={16} />
              <span>Quay lại</span>
            </button>

            <button
              type="button"
              className="btn-submit-reg btn-confirm-pay"
              style={{ opacity: !isConfirmed ? 0.65 : 1, transition: 'all 0.25s ease' }}
              onClick={handleConfirmAndPay}
              disabled={submitting || !isConfirmed}
            >
              <CreditCard size={18} />
              <span>{submitting ? 'Đang tạo đơn...' : 'Xác nhận & Sang thanh toán'}</span>
              <ArrowRight size={18} className="btn-icon-arrow" />
            </button>
          </div>
        )}

        {currentTab === 3 && !paymentConfirmed && (
          <div style={{ textAlign: 'center', width: '100%' }}>
            <button
              type="button"
              className="btn-reg-back"
              style={{ display: 'inline-flex', padding: '0.75rem 1.25rem', margin: '0 auto', maxWidth: '100%', boxSizing: 'border-box' }}
              onClick={handleCancelAndEditInfo}
              disabled={cancelingOrder}
            >
              <ArrowLeft size={16} />
              <span>{cancelingOrder ? 'Đang hủy đơn cũ...' : 'Quay lại sửa thông tin đặt chỗ'}</span>
            </button>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
              (Hệ thống sẽ hủy giao dịch tạm này và giữ nguyên thông tin bạn đã điền để chỉnh sửa tiếp)
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
