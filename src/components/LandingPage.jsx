import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { supabase, isSupabaseConfigured } from '../supabaseClient';
import '../landing.css';

const NewsSection = lazy(() => import('./NewsSection'));
import {
  Palette,
  Sparkles,
  Coffee,
  Users,
  Check,
  ArrowRight,
  ArrowLeft,
  Phone,
  Mail,
  MapPin,
  Lock,
  LogIn,
  LogOut,
  Layers,
  Heart,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldCheck,
  Tag,
  CreditCard,
  Copy,
  RefreshCw,
  QrCode,
  Sun,
  Moon,
  Zap,
  ChevronLeft,
  ChevronRight,
  Menu,
  X
} from 'lucide-react';

const DEFAULT_PLANS = [
  {
    id: 'cfc39bc5-e68b-46e1-94e0-813155e2d8d8',
    name: 'Gói Cơ Bản',
    price: 50000,
    people: 1,
    drink: 1,
    tohe: 1,
    description: 'Trải nghiệm làm quen với nghệ thuật tò he dân gian.'
  },
  {
    id: '5fe93bb2-35ea-4111-b069-414b695069c0',
    name: 'Gói Sáng Tạo',
    price: 200000,
    people: 2,
    drink: 2,
    tohe: 4,
    featured: true,
    description: 'Workshop chuyên sâu cùng nghệ nhân, tự tay sáng tạo tò he mang về.'
  }
];

export default function LandingPage({
  onGoAdmin,
  theme = 'dark',
  onToggleTheme
}) {
  const [plans, setPlans] = useState(() => {
    try {
      const cached = localStorage.getItem('tohe_custom_plans');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_PLANS;
  });
  const [selectedPlanId, setSelectedPlanId] = useState('');
  
  // Registration Stepper: 1 (Info & Plan) | 2 (Confirm) | 3 (SePay Payment)
  const [currentTab, setCurrentTab] = useState(1);

  // Form State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [appliedCouponId, setAppliedCouponId] = useState(null);
  const [couponMsg, setCouponMsg] = useState({ text: '', type: '' });
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  // Order & Payment State
  const [orderCode, setOrderCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [regError, setRegError] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [sepayReceived, setSepayReceived] = useState(false);

  // Header Navigation Scrollspy Active Section State (chỉ kích hoạt khi lăn trang)
  const [activeSection, setActiveSection] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Khóa cuộn trang khi menu mobile mở
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  // Tự động đóng menu mobile khi resize lên màn hình desktop (> 768px)
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 768) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          // Kích hoạt sớm hơn khi tiêu đề phân mục tiếp theo tiến vào tầm nhìn (khoảng 45% chiều cao màn hình)
          const navOffset = Math.round(window.innerHeight * 0.45);
          const sections = ['about', 'plans', 'news', 'register', 'contact'];

          const scrollHeight = document.documentElement.scrollHeight;
          const scrollPosition = window.innerHeight + window.scrollY;
          if (scrollHeight - scrollPosition <= 80) {
            setActiveSection('contact');
            ticking = false;
            return;
          }
          
          let current = '';
          for (const sectionId of sections) {
            const el = document.getElementById(sectionId);
            if (el) {
              const rect = el.getBoundingClientRect();
              if (rect.top <= navOffset && rect.bottom > navOffset) {
                current = sectionId;
                break;
              }
            }
          }
          setActiveSection(current);
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  // Ref & Tự động cuộn nút đang active ra giữa thanh nav trên Mobile khi lăn trang
  const navLinksRef = useRef(null);
  useEffect(() => {
    if (activeSection && navLinksRef.current && window.innerWidth <= 768) {
      const container = navLinksRef.current;
      const activeEl = container.querySelector('.landing-nav-link.active');
      if (activeEl) {
        const targetLeft = activeEl.offsetLeft - (container.clientWidth - activeEl.clientWidth) / 2;
        container.scrollTo({ left: targetLeft, behavior: 'smooth' });
      }
    }
  }, [activeSection]);

  // Mobile Touch Swipe & Plans Carousel State
  const plansGridRef = useRef(null);
  const [activePlanIdx, setActivePlanIdx] = useState(0);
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

    // Chỉ kích hoạt khi cử chỉ vuốt ngang rõ rệt (tránh cản trở cuộn dọc tự nhiên của trang)
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 48) {
      if (deltaX < 0) {
        // Vuốt sang Trái: Tiến bước tiếp theo
        if (currentTab === 1) {
          if (name.trim() && phone.trim().length >= 9) {
            handleProceedToConfirm(e);
          } else {
            setRegError('Vui lòng điền đủ Họ tên và SĐT trước khi tiếp tục!');
          }
        } else if (currentTab === 2) {
          handleConfirmAndPay();
        }
      } else {
        // Vuốt sang Phải: Quay lại bước trước
        if (currentTab === 2) {
          setCurrentTab(1);
          setRegError('');
        } else if (currentTab === 3 && !paymentConfirmed) {
          setCurrentTab(2);
          setRegError('');
        }
      }
    }
  };

  // Helper function to update scroll button disabled states (identical to News)
  const updateScrollButtons = (container, setPrev, setNext) => {
    if (!container) return;
    const { scrollLeft, scrollWidth, clientWidth } = container;
    const hasOverflow = scrollWidth > clientWidth + 8;
    setPrev(hasOverflow && scrollLeft > 8);
    setNext(hasOverflow && scrollLeft < scrollWidth - clientWidth - 8);
  };

  // Features Carousel State & Auto-scroll
  const featuresGridRef = useRef(null);
  const [activeFeatureIdx, setActiveFeatureIdx] = useState(0);
  const [canScrollPrevFeatures, setCanScrollPrevFeatures] = useState(false);
  const [canScrollNextFeatures, setCanScrollNextFeatures] = useState(true);
  const isFeatureInteracting = useRef(false);

  // Plans Carousel & Scroll State
  const [canScrollPrevPlans, setCanScrollPrevPlans] = useState(false);
  const [canScrollNextPlans, setCanScrollNextPlans] = useState(true);
  const isPlanInteracting = useRef(false);

  // Mouse Drag-to-Scroll State & Handlers for PC Desktop
  const isMouseDownRef = useRef(false);
  const startXRef = useRef(0);
  const startScrollLeftRef = useRef(0);
  const hasMouseDraggedRef = useRef(false);

  const handleMouseDown = (e, containerRef) => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    isMouseDownRef.current = true;
    hasMouseDraggedRef.current = false;
    startXRef.current = e.pageX - container.offsetLeft;
    startScrollLeftRef.current = container.scrollLeft;
    isFeatureInteracting.current = true;
    isPlanInteracting.current = true;
  };

  const handleMouseMove = (e, containerRef) => {
    if (!isMouseDownRef.current || !containerRef.current) return;
    const container = containerRef.current;
    const x = e.pageX - container.offsetLeft;
    const walk = (x - startXRef.current) * 1.25;
    if (Math.abs(walk) > 5) {
      hasMouseDraggedRef.current = true;
      e.preventDefault();
      container.scrollLeft = startScrollLeftRef.current - walk;
    }
  };

  const handleMouseUpOrLeave = () => {
    isMouseDownRef.current = false;
    setTimeout(() => {
      isFeatureInteracting.current = false;
      isPlanInteracting.current = false;
    }, 2000);
  };

  const featuresScrollTicking = useRef(false);
  const handleFeaturesScroll = () => {
    if (!featuresScrollTicking.current) {
      window.requestAnimationFrame(() => {
        if (featuresGridRef.current) {
          const container = featuresGridRef.current;
          updateScrollButtons(container, setCanScrollPrevFeatures, setCanScrollNextFeatures);

          const { scrollLeft, scrollWidth, clientWidth } = container;
          if (scrollLeft <= 15) {
            setActiveFeatureIdx(0);
          } else if (scrollLeft >= scrollWidth - clientWidth - 15) {
            setActiveFeatureIdx(3);
          } else {
            const containerCenter = container.getBoundingClientRect().left + container.clientWidth / 2;
            const children = Array.from(container.children);
            let closestIdx = 0;
            let minDistance = Infinity;

            children.forEach((child, idx) => {
              const childRect = child.getBoundingClientRect();
              const childCenter = childRect.left + childRect.width / 2;
              const dist = Math.abs(containerCenter - childCenter);
              if (dist < minDistance) {
                minDistance = dist;
                closestIdx = idx;
              }
            });

            setActiveFeatureIdx(closestIdx);
          }
        }
        featuresScrollTicking.current = false;
      });
      featuresScrollTicking.current = true;
    }
  };

  const scrollToFeatureIndex = (idx) => {
    if (featuresGridRef.current) {
      const container = featuresGridRef.current;
      const child = container.children[idx];
      if (child) {
        const targetScrollLeft = child.offsetLeft - (container.clientWidth - child.clientWidth) / 2;
        container.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
      }
      setActiveFeatureIdx(idx);
    }
  };

  // Features Scroll Prev / Next
  const handleScrollFeaturesPrev = () => {
    if (featuresGridRef.current) {
      const container = featuresGridRef.current;
      if (window.innerWidth <= 768) {
        const prevIdx = Math.max(0, activeFeatureIdx - 1);
        scrollToFeatureIndex(prevIdx);
      } else {
        const card = container.querySelector('.feature-card');
        const gap = parseFloat(getComputedStyle(container).gap) || (container.clientWidth * 0.02);
        const step = card ? card.offsetWidth + gap : container.clientWidth * 0.34;
        container.scrollBy({ left: -step, behavior: 'smooth' });
      }
    }
  };

  const handleScrollFeaturesNext = () => {
    if (featuresGridRef.current) {
      const container = featuresGridRef.current;
      if (window.innerWidth <= 768) {
        const nextIdx = Math.min(3, activeFeatureIdx + 1);
        scrollToFeatureIndex(nextIdx);
      } else {
        const card = container.querySelector('.feature-card');
        const gap = parseFloat(getComputedStyle(container).gap) || (container.clientWidth * 0.02);
        const step = card ? card.offsetWidth + gap : container.clientWidth * 0.34;
        container.scrollBy({ left: step, behavior: 'smooth' });
      }
    }
  };

  // Tự động kiểm tra trạng thái nút cuộn features khi resize
  useEffect(() => {
    const checkScroll = () => {
      if (featuresGridRef.current) {
        updateScrollButtons(featuresGridRef.current, setCanScrollPrevFeatures, setCanScrollNextFeatures);
      }
    };
    checkScroll();
    const t1 = setTimeout(checkScroll, 100);
    const t2 = setTimeout(checkScroll, 300);
    window.addEventListener('resize', checkScroll);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', checkScroll);
    };
  }, []);

  // Auto-scroll loop for features on mobile
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      const container = featuresGridRef.current;
      if (window.innerWidth <= 768 && !isFeatureInteracting.current && container) {
        // Chỉ tự động cuộn nếu phần thẻ đang thực sự nằm trong màn hình người dùng
        const rect = container.getBoundingClientRect();
        const isInView = rect.top < window.innerHeight && rect.bottom > 0;
        if (!isInView) return;

        setActiveFeatureIdx((prevIdx) => {
          const nextIdx = (prevIdx + 1) % 4;
          const child = container.children[nextIdx];
          if (child) {
            const targetScrollLeft = child.offsetLeft - (container.clientWidth - child.clientWidth) / 2;
            container.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
          }
          return nextIdx;
        });
      }
    }, 3200);

    return () => clearInterval(timer);
  }, []);

  const plansScrollTicking = useRef(false);
  const handlePlansScroll = () => {
    if (!plansScrollTicking.current) {
      window.requestAnimationFrame(() => {
        if (plansGridRef.current) {
          const container = plansGridRef.current;
          updateScrollButtons(container, setCanScrollPrevPlans, setCanScrollNextPlans);

          const { scrollLeft, scrollWidth, clientWidth } = container;
          if (scrollLeft <= 15) {
            setActivePlanIdx(0);
          } else if (scrollLeft >= scrollWidth - clientWidth - 15) {
            setActivePlanIdx(plans.length - 1);
          } else {
            const containerCenter = container.getBoundingClientRect().left + container.clientWidth / 2;
            const children = Array.from(container.children);
            let closestIdx = 0;
            let minDistance = Infinity;

            children.forEach((child, idx) => {
              const childRect = child.getBoundingClientRect();
              const childCenter = childRect.left + childRect.width / 2;
              const dist = Math.abs(containerCenter - childCenter);
              if (dist < minDistance) {
                minDistance = dist;
                closestIdx = idx;
              }
            });

            setActivePlanIdx(closestIdx);
          }
        }
        plansScrollTicking.current = false;
      });
      plansScrollTicking.current = true;
    }
  };

  const scrollToPlanIndex = (idx) => {
    if (plansGridRef.current) {
      const container = plansGridRef.current;
      const child = container.children[idx];
      if (child) {
        const targetScrollLeft = child.offsetLeft - (container.clientWidth - child.clientWidth) / 2;
        container.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
      }
      setActivePlanIdx(idx);
    }
  };

  // Plans Scroll Prev / Next
  const handleScrollPlansPrev = () => {
    if (plansGridRef.current) {
      const container = plansGridRef.current;
      if (window.innerWidth <= 768) {
        const prevIdx = Math.max(0, activePlanIdx - 1);
        scrollToPlanIndex(prevIdx);
      } else {
        const card = container.querySelector('.plan-card') || container.querySelector('.feature-card');
        const gap = parseFloat(getComputedStyle(container).gap) || (container.clientWidth * 0.02);
        const step = card ? card.offsetWidth + gap : container.clientWidth * 0.34;
        container.scrollBy({ left: -step, behavior: 'smooth' });
      }
    }
  };

  const handleScrollPlansNext = () => {
    if (plansGridRef.current) {
      const container = plansGridRef.current;
      if (window.innerWidth <= 768) {
        const nextIdx = Math.min(plans.length - 1, activePlanIdx + 1);
        scrollToPlanIndex(nextIdx);
      } else {
        const card = container.querySelector('.plan-card') || container.querySelector('.feature-card');
        const gap = parseFloat(getComputedStyle(container).gap) || (container.clientWidth * 0.02);
        const step = card ? card.offsetWidth + gap : container.clientWidth * 0.34;
        container.scrollBy({ left: step, behavior: 'smooth' });
      }
    }
  };

  // Tự động kiểm tra trạng thái nút cuộn plans khi resize hoặc cập nhật danh sách gói
  useEffect(() => {
    const checkScroll = () => {
      if (plansGridRef.current) {
        updateScrollButtons(plansGridRef.current, setCanScrollPrevPlans, setCanScrollNextPlans);
      }
    };
    checkScroll();
    const t1 = setTimeout(checkScroll, 100);
    const t2 = setTimeout(checkScroll, 300);
    window.addEventListener('resize', checkScroll);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', checkScroll);
    };
  }, [plans.length]);

  // Auto-scroll loop for plans on mobile
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      const container = plansGridRef.current;
      if (window.innerWidth <= 768 && !isPlanInteracting.current && container && plans.length > 1) {
        const rect = container.getBoundingClientRect();
        const isInView = rect.top < window.innerHeight && rect.bottom > 0;
        if (!isInView) return;

        setActivePlanIdx((prevIdx) => {
          const nextIdx = (prevIdx + 1) % plans.length;
          const child = container.children[nextIdx];
          if (child) {
            const targetScrollLeft = child.offsetLeft - (container.clientWidth - child.clientWidth) / 2;
            container.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
          }
          return nextIdx;
        });
      }
    }, 3600);

    return () => clearInterval(timer);
  }, [plans.length]);

  // Fetch plans from Supabase or local cache
  const fetchPlans = async () => {
    let loadedPlans = null;

    // 1. Ưu tiên gọi trực tiếp qua Supabase Client (nhanh nhất, có CDN, không qua trung gian)
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('plan')
          .select('*')
          .order('price', { ascending: true });
        
        if (!error && Array.isArray(data) && data.length > 0) {
          loadedPlans = data;
        }
      } catch (err) {
        console.warn('Supabase client fetch note:', err);
      }
    }

    // 2. Dự phòng: Thử qua Vite Backend Proxy nếu kết nối client gặp trục trặc
    if (!loadedPlans) {
      try {
        const res = await fetch(`/api/supabase/rest/v1/plan?select=*&order=price.asc`, {
          headers: {
            'ngrok-skip-browser-warning': 'true',
            'Cache-Control': 'no-cache, no-store'
          },
          cache: 'no-store'
        });
        if (res.ok) {
          const proxyData = await res.json();
          if (Array.isArray(proxyData) && proxyData.length > 0) {
            loadedPlans = proxyData;
          }
        }
      } catch (e) {}
    }

    if (loadedPlans && loadedPlans.length > 0) {
      try {
        localStorage.setItem('tohe_custom_plans', JSON.stringify(loadedPlans));
      } catch (e) {}
    } else {
      // Đọc từ cache localStorage nếu database tạm thời không tải được
      try {
        const cached = localStorage.getItem('tohe_custom_plans');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            loadedPlans = parsed;
          }
        }
      } catch (e) {}
    }

    const finalPlans = loadedPlans && loadedPlans.length > 0 ? loadedPlans : DEFAULT_PLANS;
    setPlans(finalPlans);
    setSelectedPlanId(prev => (prev && finalPlans.some(p => p.id === prev) ? prev : finalPlans[0].id));
  };

  useEffect(() => {
    fetchPlans();

    // 1. Lắng nghe Supabase Realtime (khi bảng plan có INSERT, UPDATE, DELETE)
    let channel = null;
    if (isSupabaseConfigured) {
      try {
        channel = supabase
          .channel('realtime:landing-plans')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'plan' },
            () => {
              fetchPlans();
            }
          )
          .subscribe();
      } catch (e) {}
    }

    // 2. Định kỳ dự phòng nhẹ nhàng mỗi 60 giây (chỉ khi tab đang active, không spam mạng)
    const pollInterval = setInterval(() => {
      if (!document.hidden) {
        fetchPlans();
      }
    }, 60000);

    // 3. Lắng nghe BroadcastChannel đa tab
    let bc = null;
    try {
      bc = new BroadcastChannel('tohe_plan_sync');
      bc.onmessage = () => {
        fetchPlans();
      };
    } catch (e) {}

    // 4. Lắng nghe sự kiện nội bộ ngay khi Admin bấm Lưu/Xóa trong cùng phiên hoặc tab khác
    const handleSync = () => {
      fetchPlans();
    };

    window.addEventListener('plan-updated', handleSync);
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleSync);

    return () => {
      clearInterval(pollInterval);
      if (channel) supabase.removeChannel(channel);
      if (bc) bc.close();
      window.removeEventListener('plan-updated', handleSync);
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, []);

  // Tự động căn chỉnh thẻ gói hiện tại (được chọn hoặc featured) ra giữa màn hình
  useEffect(() => {
    if (plans.length > 0 && plansGridRef.current) {
      let targetIdx = -1;
      if (selectedPlanId) {
        targetIdx = plans.findIndex(p => p.id === selectedPlanId);
      }
      if (targetIdx === -1) {
        const featIdx = plans.findIndex((p, idx) => p.featured || idx === 1);
        targetIdx = featIdx >= 0 ? featIdx : 0;
      }

      setActivePlanIdx(targetIdx);

      // Nếu đang ở màn hình vuốt ngang (mobile / tablet), cuộn thẻ gói ra chính giữa khung nhìn
      if (window.innerWidth <= 768) {
        const timer = setTimeout(() => {
          if (plansGridRef.current) {
            const container = plansGridRef.current;
            const child = container.children[targetIdx];
            if (child) {
              const targetScrollLeft = child.offsetLeft - (container.clientWidth - child.clientWidth) / 2;
              container.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
            }
          }
        }, 100);
        return () => clearTimeout(timer);
      }
    }
  }, [selectedPlanId, plans.length]);

  // Lắng nghe tín hiệu thanh toán từ SePay (Webhook Supabase Realtime)
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let payChannel = null;
    try {
      payChannel = supabase
        .channel('realtime:landing-sepay-detector')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'payment' },
          (payload) => {
            console.log('[SePay Webhook] Đã phát hiện giao dịch thanh toán mới:', payload);
            setSepayReceived(true);
          }
        )
        .subscribe();
    } catch (e) {
      console.warn('Realtime sepay note:', e);
    }

    const handleSepayEvent = () => setSepayReceived(true);
    window.addEventListener('sepay-payment-received', handleSepayEvent);

    return () => {
      if (payChannel) supabase.removeChannel(payChannel);
      window.removeEventListener('sepay-payment-received', handleSepayEvent);
    };
  }, []);

  // Cuộn mượt mà đến mục tương ứng với trừ hao chiều cao navbar
  const scrollToSection = (e, sectionId) => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    setMobileMenuOpen(false);
    if (e && e.currentTarget && typeof e.currentTarget.blur === 'function') {
      e.currentTarget.blur();
    }
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    const element = document.getElementById(sectionId);
    if (element) {
      const navOffset = window.innerWidth <= 768 ? 58 : 75;
      const elementPosition = element.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - navOffset;

      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth'
      });
      window.history.pushState(null, '', `#${sectionId}`);
    }
  };

  const handleSelectPlan = (planId) => {
    if (hasMouseDraggedRef.current) return;
    setSelectedPlanId(planId);
    setCurrentTab(1);
    scrollToSection(null, 'register');
  };

  // Get currently selected plan object
  const currentPlan = plans.find(p => p.id === selectedPlanId) || plans[0] || DEFAULT_PLANS[0];
  const planPrice = Number(currentPlan.price) || 0;
  const finalPrice = Math.max(0, planPrice - couponDiscount);

  // Remove applied coupon
  const handleRemoveCoupon = () => {
    setCouponInput('');
    setCouponDiscount(0);
    setAppliedCoupon('');
    setAppliedCouponId(null);
    setCouponMsg({ text: '', type: '' });
  };

  // Check and apply coupon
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
      let couponData = null;

      // 1. Thử gọi qua Supabase RPC Function (An toàn nhất, không lộ toàn bộ bảng coupon)
      if (isSupabaseConfigured) {
        try {
          const { data: rpcData, error: rpcErr } = await supabase.rpc('check_coupon', { coupon_code: code });
          if (!rpcErr && rpcData) {
            const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
            if (row && row.code) {
              couponData = row;
            }
          }
        } catch (rpcEx) {
          console.warn('RPC check_coupon note:', rpcEx);
        }
      }

      // 2. Thử gọi qua Vite local proxy RPC hoặc REST
      if (!couponData) {
        try {
          const res = await fetch('/api/supabase/rest/v1/rpc/check_coupon', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ coupon_code: code })
          });
          if (res.ok) {
            const list = await res.json();
            if (Array.isArray(list) && list.length > 0) {
              couponData = list[0];
            } else if (list && list.code) {
              couponData = list;
            }
          }
        } catch (proxyErr) {
          console.warn('Proxy RPC check_coupon note:', proxyErr);
        }
      }

      // 3. Dự phòng qua REST query trực tiếp
      if (!couponData && isSupabaseConfigured) {
        try {
          const { data, error } = await supabase
            .from('coupon')
            .select('*')
            .ilike('code', code)
            .maybeSingle();

          if (!error && data) {
            couponData = data;
          }
        } catch (clientErr) {
          console.warn('Lỗi Supabase client khi kiểm tra coupon:', clientErr);
        }
      }

      // 3. Nếu tìm thấy coupon từ database, kiểm tra tính hợp lệ
      if (couponData) {
        // Kiểm tra coupon có đang bật hoạt động không hoặc đã hết lượt sử dụng
        if (couponData.active === false || (couponData.remaining !== null && couponData.remaining !== undefined && Number(couponData.remaining) <= 0)) {
          setCouponMsg({ text: `Mã ${code} đã hết lượt sử dụng!`, type: 'error' });
          setCouponDiscount(0);
          setAppliedCoupon('');
          setAppliedCouponId(null);
          return;
        }

        // Kiểm tra hạn sử dụng
        if (couponData.expiry_date && new Date(couponData.expiry_date) < new Date()) {
          setCouponMsg({ text: `Mã ưu đãi "${code}" đã hết hạn sử dụng!`, type: 'error' });
          setCouponDiscount(0);
          setAppliedCoupon('');
          setAppliedCouponId(null);
          return;
        }

        const discountAmount = Number(couponData.discount) || 0;
        if (discountAmount > 0) {
          setCouponDiscount(discountAmount);
          setAppliedCoupon(couponData.code || code);
          setAppliedCouponId(couponData.id || null);
          setCouponMsg({
            text: `Áp dụng thành công! Giảm ${discountAmount.toLocaleString('vi-VN')} đ cho đơn của bạn.`,
            type: 'success'
          });
          return;
        }
      }

      // 4. Không tìm thấy mã hợp lệ trong cơ sở dữ liệu
      setCouponMsg({ text: `Mã ưu đãi "${code}" không hợp lệ hoặc không tồn tại trên hệ thống!`, type: 'error' });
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

  // Step 1 -> Step 2 validation
  const handleProceedToConfirm = (e) => {
    e.preventDefault();
    setRegError('');

    if (!name.trim()) {
      setRegError('Vui lòng nhập họ và tên của bạn!');
      return;
    }
    if (!phone.trim() || phone.trim().length < 9) {
      setRegError('Vui lòng nhập số điện thoại hợp lệ!');
      return;
    }

    if (!orderCode) {
      const randomCode = 'THNH' + Math.floor(1000 + Math.random() * 9000);
      setOrderCode(randomCode);
    }

    setCurrentTab(2);
    scrollToSection(null, 'register');
  };

  // Step 2 -> Step 3: Confirm and save to Supabase
  const handleConfirmAndPay = async () => {
    try {
      setSubmitting(true);
      setRegError('');

      const genCode = orderCode || ('THNH' + Math.floor(1000 + Math.random() * 9000));
      setOrderCode(genCode);

      // 1. Chuẩn bị payload chuẩn xác theo cấu trúc bảng registration
      const cleanPhone = phone.trim();
      const validEmail = email.trim() || `${cleanPhone.replace(/\D/g, '') || 'khach'}@tohenguahe.vn`;
      const validPlanId = (currentPlan && !String(currentPlan.id).startsWith('default-')) ? currentPlan.id : null;

      const payload = {
        name: name.trim(),
        phone: cleanPhone,
        email: validEmail,
        plan_id: validPlanId
      };

      let insertSuccess = false;
      let errorDetail = '';

      // 2. Gửi lưu qua Vite local proxy
      try {
        const res = await fetch('/api/supabase/rest/v1/registration', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify([payload])
        });

        if (res.ok) {
          insertSuccess = true;
          console.log('Lưu đơn đăng ký khách hàng thành công vào database!');
        } else {
          const errBody = await res.text();
          console.warn('Proxy registration insert note:', errBody);
          errorDetail = errBody || `Mã lỗi HTTP ${res.status}`;
        }
      } catch (proxyErr) {
        console.warn('Lỗi gọi proxy registration:', proxyErr);
        errorDetail = proxyErr.message;
      }

      // 3. Dự phòng qua Supabase client nếu proxy không khả dụng
      if (!insertSuccess && isSupabaseConfigured) {
        try {
          const { error } = await supabase.from('registration').insert([payload]);
          if (!error) {
            insertSuccess = true;
          } else {
            console.warn('Lỗi Supabase client registration insert:', error);
            errorDetail = error.message;
          }
        } catch (clientErr) {
          console.warn('Lỗi Supabase client insert:', clientErr);
          errorDetail = clientErr.message;
        }
      }

      // CHẶN: Không kết nối được DB hoặc insert thất bại -> Không được chuyển bước
      if (!insertSuccess) {
        throw new Error(
          errorDetail
            ? `Không thể kết nối hoặc lưu đơn vào cơ sở dữ liệu (${errorDetail}). Vui lòng kiểm tra lại cấu hình hệ thống!`
            : 'Không thể kết nối đến cơ sở dữ liệu để lưu đơn đăng ký. Vui lòng thử lại sau!'
        );
      }

      // 4. Trừ lượt sử dụng coupon & Tự động vô hiệu hóa nếu về 0 ngay khi lưu đăng ký khách hàng
      if (appliedCoupon || appliedCouponId) {
        try {
          let couponRecord = null;
          const queryUrl = appliedCouponId
            ? `/api/supabase/rest/v1/coupon?select=*&id=eq.${appliedCouponId}`
            : `/api/supabase/rest/v1/coupon?select=*&code=ilike.${encodeURIComponent(appliedCoupon)}`;

          const cRes = await fetch(queryUrl);
          if (cRes.ok) {
            const list = await cRes.json();
            if (Array.isArray(list) && list.length > 0) {
              couponRecord = list[0];
            }
          }

          if (!couponRecord && isSupabaseConfigured) {
            const q = appliedCouponId
              ? supabase.from('coupon').select('*').eq('id', appliedCouponId)
              : supabase.from('coupon').select('*').ilike('code', appliedCoupon);
            const { data } = await q.maybeSingle();
            if (data) couponRecord = data;
          }

          if (couponRecord) {
            const currentRem = Number(couponRecord.remaining ?? 0);
            const newRemaining = Math.max(0, currentRem - 1);
            const shouldBeActive = newRemaining > 0;

            console.log(`[Supabase] Đăng ký khách hàng thành công -> Trừ coupon ${couponRecord.code}: còn ${currentRem} -> giảm còn ${newRemaining}, kích hoạt -> ${shouldBeActive}`);

            const updatePayload = {
              remaining: newRemaining,
              active: shouldBeActive
            };

            const patchRes = await fetch(`/api/supabase/rest/v1/coupon?id=eq.${couponRecord.id}`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
              },
              body: JSON.stringify(updatePayload)
            });

            if (!patchRes.ok && isSupabaseConfigured) {
              await supabase
                .from('coupon')
                .update(updatePayload)
                .eq('id', couponRecord.id);
            }

            // Dispatch event để các component và DataManager cập nhật realtime
            window.dispatchEvent(new CustomEvent('coupon-updated', {
              detail: { id: couponRecord.id, remaining: newRemaining, active: shouldBeActive }
            }));
          }
        } catch (cErr) {
          console.error('Lỗi trừ lượt và cập nhật coupon khi lưu đăng ký:', cErr);
        }
      }

      // 5. Phát sự kiện để màn hình quản trị (DataManager) tự động cập nhật đơn mới
      window.dispatchEvent(new Event('registration-updated'));

      setSepayReceived(false);
      setCurrentTab(3);
      scrollToSection(null, 'register');
    } catch (err) {
      console.error('Confirm error:', err);
      setRegError(err.message || 'Có lỗi xảy ra khi lưu thông tin. Vui lòng thử lại!');
    } finally {
      setSubmitting(false);
    }
  };

  // Step 3: Khách bấm "Tôi đã chuyển khoản thành công" -> Xác thực giao dịch, lưu payment
  const handlePaymentSuccessConfirm = async () => {
    try {
      setConfirmingPayment(true);
      setRegError('');

      const cleanPhone = phone.trim();
      const validEmail = email.trim() || `${cleanPhone.replace(/\D/g, '') || 'khach'}@tohenguahe.vn`;

      // 1. Tạo bản ghi thanh toán vào bảng `payment`
      const paymentPayload = {
        buyer_name: name.trim(),
        buyer_phone: cleanPhone,
        buyer_email: validEmail,
        amount: finalPrice,
        coupon_id: appliedCouponId || null
      };

      let insertPaymentSuccess = false;
      let payErrorDetail = '';

      try {
        const pRes = await fetch('/api/supabase/rest/v1/payment', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify([paymentPayload])
        });
        if (pRes.ok) {
          insertPaymentSuccess = true;
        } else {
          payErrorDetail = await pRes.text();
        }
      } catch (pErr) {
        console.warn('Lỗi lưu payment qua proxy:', pErr);
        payErrorDetail = pErr.message;
      }

      if (!insertPaymentSuccess && isSupabaseConfigured) {
        try {
          const { error } = await supabase.from('payment').insert([paymentPayload]);
          if (!error) {
            insertPaymentSuccess = true;
          } else {
            payErrorDetail = error.message;
          }
        } catch (se) {
          payErrorDetail = se.message;
        }
      }

      // CHẶN: Không kết nối được DB hoặc insert payment thất bại -> Cấm chuyển sang trạng thái vé thành công
      if (!insertPaymentSuccess) {
        throw new Error(
          payErrorDetail
            ? `Không thể kết nối tới cơ sở dữ liệu để ghi nhận thanh toán (${payErrorDetail}). Giao dịch chưa được lưu!`
            : 'Không thể kết nối cơ sở dữ liệu để ghi nhận thanh toán!'
        );
      }

      // 2. Dispatch sự kiện thanh toán để DataManager tải lại danh sách
      window.dispatchEvent(new CustomEvent('payment-updated'));

      // 4. Chuyển sang giao diện vé thành công CHỈ KHI lưu cơ sở dữ liệu thành công
      setPaymentConfirmed(true);
    } catch (err) {
      console.error('Lỗi xác thực giao dịch:', err);
      setRegError(err.message || 'Lỗi kết nối cơ sở dữ liệu khi xác nhận thanh toán!');
      // CHẶN: Giữ paymentConfirmed = false
    } finally {
      setConfirmingPayment(false);
    }
  };

  // Copy helper
  const handleCopy = (text, fieldName) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(''), 2500);
  };

  // Reset wizard
  const handleResetForm = () => {
    setCurrentTab(1);
    setName('');
    setPhone('');
    setEmail('');
    setCouponInput('');
    setCouponDiscount(0);
    setAppliedCoupon('');
    setAppliedCouponId(null);
    setCouponMsg({ text: '', type: '' });
    setOrderCode('');
    setPaymentConfirmed(false);
    setConfirmingPayment(false);
    setSepayReceived(false);
    setRegError('');
  };

  return (
    <div className="landing-wrapper">
      {/* Top Navbar */}
      <nav className="landing-navbar">
        <div className="landing-brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <div className="landing-logo-icon">
            <Sparkles size={24} />
          </div>
          <div>
            <div className="landing-brand-title">Tò He Ngựa Hé</div>
            <div className="landing-brand-tagline">Nghệ thuật & Workshop Dân Gian</div>
          </div>
        </div>

        <div className="landing-nav-links" ref={navLinksRef}>
          <a href="#about" onClick={(e) => scrollToSection(e, 'about')} className={`landing-nav-link ${activeSection === 'about' ? 'active' : ''}`}>Giới thiệu</a>
          <a href="#plans" onClick={(e) => scrollToSection(e, 'plans')} className={`landing-nav-link ${activeSection === 'plans' ? 'active' : ''}`}>Gói trải nghiệm</a>
          <a href="#news" onClick={(e) => scrollToSection(e, 'news')} className={`landing-nav-link ${activeSection === 'news' ? 'active' : ''}`}>Truyền thông</a>
          <a href="#register" onClick={(e) => scrollToSection(e, 'register')} className={`landing-nav-link ${activeSection === 'register' ? 'active' : ''}`}>Đăng ký</a>
          <a href="#contact" onClick={(e) => scrollToSection(e, 'contact')} className={`landing-nav-link ${activeSection === 'contact' ? 'active' : ''}`}>Liên hệ</a>
        </div>

        <div className="landing-nav-actions">
          {/* Nút chuyển đổi giao diện Sáng / Tối */}
          {onToggleTheme && (
            <button
              type="button"
              className="btn-admin-icon theme-toggle-btn"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
              aria-label="Chuyển đổi chế độ sáng tối"
            >
              {theme === 'dark' ? (
                <Sun size={17} className="theme-toggle-icon sun" />
              ) : (
                <Moon size={17} className="theme-toggle-icon moon" />
              )}
            </button>
          )}

          <button 
            type="button"
            className="btn-admin-icon btn-admin-desktop"
            onClick={onGoAdmin}
            title="Trang Quản Trị (Admin)"
            aria-label="Trang Quản Trị"
          >
            <Lock size={17} />
          </button>

          {/* Nút Menu Hamburger cho Mobile */}
          <button
            type="button"
            className={`btn-admin-icon btn-mobile-menu ${mobileMenuOpen ? 'active' : ''}`}
            onClick={() => setMobileMenuOpen(prev => !prev)}
            title={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
            aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>

      {/* Mobile Navigation Drawer & Backdrop */}
      <div 
        className={`mobile-drawer-backdrop ${mobileMenuOpen ? 'open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      <aside 
        className={`mobile-nav-drawer ${mobileMenuOpen ? 'open' : ''}`}
        aria-label="Menu điều hướng di động"
      >
        <div className="mobile-drawer-header">
          <div 
            className="landing-brand" 
            onClick={() => { 
              setMobileMenuOpen(false); 
              window.scrollTo({ top: 0, behavior: 'smooth' }); 
            }}
          >
            <div className="landing-logo-icon">
              <Sparkles size={20} />
            </div>
            <div>
              <div className="landing-brand-title">Tò He Ngựa Hé</div>
              <div className="landing-brand-tagline">Nghệ thuật Dân Gian</div>
            </div>
          </div>
          <button
            type="button"
            className="btn-admin-icon btn-drawer-close"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="mobile-drawer-links">
          <a 
            href="#about" 
            onClick={(e) => {
              setMobileMenuOpen(false);
              scrollToSection(e, 'about');
            }} 
            className={`mobile-drawer-link ${activeSection === 'about' ? 'active' : ''}`}
          >
            <span className="drawer-link-title">Giới thiệu</span>
            <ArrowRight size={16} className="drawer-arrow" />
          </a>
          <a 
            href="#plans" 
            onClick={(e) => {
              setMobileMenuOpen(false);
              scrollToSection(e, 'plans');
            }} 
            className={`mobile-drawer-link ${activeSection === 'plans' ? 'active' : ''}`}
          >
            <span className="drawer-link-title">Gói trải nghiệm</span>
            <ArrowRight size={16} className="drawer-arrow" />
          </a>
          <a 
            href="#news" 
            onClick={(e) => {
              setMobileMenuOpen(false);
              scrollToSection(e, 'news');
            }} 
            className={`mobile-drawer-link ${activeSection === 'news' ? 'active' : ''}`}
          >
            <span className="drawer-link-title">Truyền thông & Báo chí</span>
            <ArrowRight size={16} className="drawer-arrow" />
          </a>
          <a 
            href="#register" 
            onClick={(e) => {
              setMobileMenuOpen(false);
              scrollToSection(e, 'register');
            }} 
            className={`mobile-drawer-link highlight ${activeSection === 'register' ? 'active' : ''}`}
          >
            <span className="drawer-link-title">Đăng ký trải nghiệm</span>
            <Sparkles size={16} className="drawer-arrow highlight-icon" />
          </a>
          <a 
            href="#contact" 
            onClick={(e) => {
              setMobileMenuOpen(false);
              scrollToSection(e, 'contact');
            }} 
            className={`mobile-drawer-link ${activeSection === 'contact' ? 'active' : ''}`}
          >
            <span className="drawer-link-title">Liên hệ</span>
            <ArrowRight size={16} className="drawer-arrow" />
          </a>
        </nav>

        <div className="mobile-drawer-footer">
          {onToggleTheme && (
            <button
              type="button"
              className="mobile-drawer-action-btn mobile-theme-btn"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun size={17} className="theme-toggle-icon sun" />
                  <span>Giao diện: Sáng</span>
                </>
              ) : (
                <>
                  <Moon size={17} className="theme-toggle-icon moon" />
                  <span>Giao diện: Tối</span>
                </>
              )}
            </button>
          )}

          <button 
            type="button"
            className="mobile-drawer-action-btn mobile-admin-btn"
            onClick={() => {
              setMobileMenuOpen(false);
              onGoAdmin();
            }}
          >
            <Lock size={16} />
            <span>Đăng nhập Quản trị</span>
          </button>
        </div>
      </aside>

      {/* Hero Section */}
      <section className="hero-section">
        <div className="hero-content-wrapper">
          <div className="hero-text-col">
            <div className="hero-pill">
              <Sparkles size={16} />
              <span>Workshop Sáng Tạo Nghệ Thuật Dân Gian</span>
            </div>

            <h1 className="hero-title">
              Đánh thức nét đẹp dân gian cùng <br />
              <span className="hero-title-highlight">Tò He Ngựa Hé</span>
            </h1>

            <p className="hero-desc">
              Không gian workshop trải nghiệm nặn tò he truyền thống kết hợp tạo hình nghệ thuật hiện đại. 
              Thưởng thức đồ uống mát lành, tự tay tạo tác những sản phẩm mang dấu ấn cá nhân và gìn giữ tinh hoa văn hoá.
            </p>

            <div className="hero-cta-group">
              <a href="#register" onClick={(e) => scrollToSection(e, 'register')} className="btn-hero-primary">
                <span>Đăng ký tham gia ngay</span>
                <ArrowRight size={18} className="btn-icon-arrow" />
              </a>
              <a href="#plans" onClick={(e) => scrollToSection(e, 'plans')} className="btn-hero-secondary">
                <span>Xem các gói trải nghiệm</span>
              </a>
            </div>
          </div>

          <div className="hero-art-col">
            <div className="hero-horse-container">
              <div className="hero-horse-wrapper">
                <img 
                  src="/to-he-horse-transparent.png" 
                  alt="Tò He Ngựa Hé Phi Nước Đại" 
                  className="hero-horse-img"
                  width="800"
                  height="800"
                  fetchpriority="high"
                  decoding="async"
                />
                <div className="hero-horse-shadow"></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid & Mobile Multitask Carousel */}
      <div className="features-carousel-container core-features-container">
        {/* Nút lướt sang trái < */}
        <button
          type="button"
          className="carousel-nav-btn prev"
          onClick={handleScrollFeaturesPrev}
          disabled={!canScrollPrevFeatures}
          aria-label="Đặc điểm trước"
          title="Xem đặc điểm trước"
        >
          <ChevronLeft size={22} />
        </button>

        <div 
          className="features-grid core-features-grid"
          ref={featuresGridRef}
          onScroll={handleFeaturesScroll}
          onTouchStart={() => { isFeatureInteracting.current = true; }}
          onTouchEnd={() => {
            setTimeout(() => { isFeatureInteracting.current = false; }, 2500);
          }}
          onMouseEnter={() => { isFeatureInteracting.current = true; }}
          onMouseLeave={() => handleMouseUpOrLeave()}
          onMouseDown={(e) => handleMouseDown(e, featuresGridRef)}
          onMouseMove={(e) => handleMouseMove(e, featuresGridRef)}
          onMouseUp={handleMouseUpOrLeave}
        >
          <div 
            className={`feature-card ${activeFeatureIdx === 0 ? 'is-active' : ''}`}
            onClick={() => {
              if (hasMouseDraggedRef.current) return;
              scrollToFeatureIndex(0);
            }}
          >
            <div className="feature-icon-box amber">
              <ShieldCheck size={24} />
            </div>
            <h3>100% Tự Nhiên & An Toàn</h3>
            <p>Bột nặn làm từ bột gạo nếp thơm dẻo, pha màu bằng rau củ quả tự nhiên, lành tính cho gia đình và trẻ nhỏ.</p>
          </div>

          <div 
            className={`feature-card ${activeFeatureIdx === 1 ? 'is-active' : ''}`}
            onClick={() => {
              if (hasMouseDraggedRef.current) return;
              scrollToFeatureIndex(1);
            }}
          >
            <div className="feature-icon-box rose">
              <Users size={24} />
            </div>
            <h3>Nghệ Nhân Kèm Cặp</h3>
            <p>Được nghệ nhân làng nghề hướng dẫn từ kỹ thuật xoay, vê, gắn kết cơ bản đến tạo hình các linh vật yêu thích.</p>
          </div>

          <div 
            className={`feature-card ${activeFeatureIdx === 2 ? 'is-active' : ''}`}
            onClick={() => {
              if (hasMouseDraggedRef.current) return;
              scrollToFeatureIndex(2);
            }}
          >
            <div className="feature-icon-box emerald">
              <Coffee size={24} />
            </div>
            <h3>Thưởng Thức Đồ Uống</h3>
            <p>Mỗi vé tham gia đi kèm đồ uống mát lành tự chọn trong không gian mộc mạc, thư thái ngập tràn âm nhạc.</p>
          </div>

          <div 
            className={`feature-card ${activeFeatureIdx === 3 ? 'is-active' : ''}`}
            onClick={() => {
              if (hasMouseDraggedRef.current) return;
              scrollToFeatureIndex(3);
            }}
          >
            <div className="feature-icon-box indigo">
              <Sparkles size={24} />
            </div>
            <h3>Tác Phẩm Độc Bản</h3>
            <p>Tự hào mang về nhà những chú tò he ngộ nghĩnh do chính tay bạn tạo nên sau 90 phút trải nghiệm thú vị.</p>
          </div>
        </div>

        {/* Nút lướt sang phải > */}
        <button
          type="button"
          className="carousel-nav-btn next"
          onClick={handleScrollFeaturesNext}
          disabled={!canScrollNextFeatures}
          aria-label="Đặc điểm tiếp theo"
          title="Xem đặc điểm tiếp theo"
        >
          <ChevronRight size={22} />
        </button>

        {/* Mobile Swipe / Dots Indicator */}
        <div className="mobile-features-controls" style={{ flexDirection: 'column', gap: '0.6rem', marginTop: '0.75rem' }}>
          <div className="swipe-dots">
            {[0, 1, 2, 3].map((idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Đặc điểm ${idx + 1}`}
                className={`swipe-dot ${activeFeatureIdx === idx ? 'active' : ''}`}
                onClick={() => scrollToFeatureIndex(idx)}
              />
            ))}
          </div>
          <span className="mobile-swipe-indicator-text">👈 Vuốt ngang để xem thêm 👉</span>
        </div>
      </div>

      {/* About Section */}
      <section id="about" className="landing-section" style={{ borderTop: '1px solid var(--card-border)' }}>
        <div className="section-header">
          <span className="section-badge">Câu chuyện văn hoá</span>
          <h2 className="section-title">Nghệ thuật Tò He — Từ ký ức đến hơi thở hiện đại</h2>
          <p className="section-desc">
            Tò he không chỉ là món đồ chơi dân gian, mà còn là một tác phẩm điêu khắc nghệ thuật thu nhỏ đầy sức sống và sắc màu của người Việt.
          </p>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '2rem',
          alignItems: 'center'
        }}>
          <div style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--card-border)',
            borderRadius: '20px',
            padding: '2rem',
            lineHeight: '1.7',
            color: 'var(--text-main)'
          }}>
            <h3 style={{ fontSize: '1.25rem', color: 'var(--accent-gold)', marginBottom: '1rem', fontWeight: '700' }}>
              🌟 Vì sao có tên "Tò He Ngựa Hé"?
            </h3>
            <p style={{ marginBottom: '1rem', color: 'var(--text-muted)' }}>
              "Tò he" nguyên xưa còn được gọi là "con bánh chim cò" hay "tò te". Hình tượng <strong>chú ngựa phi nước đại</strong> luôn là biểu tượng của sự may mắn, tự do và sức sống mãnh liệt.
            </p>
            <p style={{ color: 'var(--text-muted)' }}>
              Tại <strong>Tò He Ngựa Hé</strong>, chúng tôi kết nối truyền thống ngàn năm của làng nghề với tinh thần sáng tạo trẻ trung, nơi bất kỳ ai cũng có thể trở thành một nghệ nhân của riêng mình.
            </p>
          </div>

          <div style={{
            background: 'var(--tag-bg)',
            border: '1px solid var(--tag-border)',
            borderRadius: '20px',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem'
          }}>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
              <div style={{ background: '#f59e0b', color: '#0f172a', borderRadius: '10px', padding: '0.4rem', marginTop: 2 }}>
                <Clock size={20} />
              </div>
              <div>
                <h4 style={{ fontWeight: '700', marginBottom: '0.25rem', color: 'var(--text-main)' }}>Thời lượng workshop</h4>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Mỗi buổi kéo dài 90 - 120 phút, thong thả sáng tạo không gò bó thời gian.</p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
              <div style={{ background: '#10b981', color: '#0f172a', borderRadius: '10px', padding: '0.4rem', marginTop: 2 }}>
                <ShieldCheck size={20} />
              </div>
              <div>
                <h4 style={{ fontWeight: '700', marginBottom: '0.25rem', color: 'var(--text-main)' }}>Đầy đủ dụng cụ & vật liệu</h4>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Cung cấp sẵn que tre, lược tạo vân, bột nặn đủ 7 sắc màu cơ bản.</p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
              <div style={{ background: '#2d7a8c', color: '#ffffff', borderRadius: '10px', padding: '0.4rem', marginTop: 2 }}>
                <Users size={20} />
              </div>
              <div>
                <h4 style={{ fontWeight: '700', marginBottom: '0.25rem', color: 'var(--text-main)' }}>Phù hợp mọi đối tượng</h4>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Từ các em nhỏ khám phá xúc giác đến người lớn xả stress sau giờ làm.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Plans Section */}
      <section id="plans" className="landing-section">
        <div className="section-header">
          <span className="section-badge">Bảng giá & Dịch vụ</span>
          <h2 className="section-title">Các Gói Trải Nghiệm Workshop</h2>
          <p className="section-desc">
            Chọn gói trải nghiệm phù hợp với số lượng thành viên và nhu cầu của bạn.
          </p>
        </div>

        <div className="features-carousel-container plans-carousel-container">
          {/* Nút lướt sang trái < */}
          <button
            type="button"
            className="carousel-nav-btn prev"
            onClick={handleScrollPlansPrev}
            disabled={!canScrollPrevPlans}
            aria-label="Gói trước"
            title="Xem gói trước"
          >
            <ChevronLeft size={22} />
          </button>

          <div 
            className="features-grid plans-grid"
            ref={plansGridRef}
            onScroll={handlePlansScroll}
            onTouchStart={() => { isPlanInteracting.current = true; }}
            onTouchEnd={() => {
              setTimeout(() => { isPlanInteracting.current = false; }, 2500);
            }}
            onMouseEnter={() => { isPlanInteracting.current = true; }}
            onMouseLeave={() => handleMouseUpOrLeave()}
            onMouseDown={(e) => handleMouseDown(e, plansGridRef)}
            onMouseMove={(e) => handleMouseMove(e, plansGridRef)}
            onMouseUp={handleMouseUpOrLeave}
          >
            {plans.map((plan, index) => {
              const isFeatured = plan.featured || index === 1;
              const isSelected = plan.id === selectedPlanId;
              const isActive = activePlanIdx === index;
              return (
                <div 
                  key={plan.id} 
                  className={`feature-card plan-card ${isFeatured ? 'featured' : ''} ${isSelected ? 'selected' : ''} ${isActive ? 'is-active' : ''}`}
                  onClick={() => {
                    if (hasMouseDraggedRef.current) return;
                    scrollToPlanIndex(index);
                  }}
                >
                  {isFeatured && <div className="plan-ribbon">Phổ Biến Nhất</div>}
                  <div className="feature-icon-box amber">
                    <Sparkles size={24} />
                  </div>
                  <h3>{plan.name}</h3>
                  <p style={{ minHeight: '2.4rem' }}>
                    {plan.description || 'Gói trải nghiệm workshop tò he tiêu chuẩn'}
                  </p>

                  <div className="plan-price-wrapper">
                    <span className="plan-price">{Number(plan.price).toLocaleString('vi-VN')}</span>
                    <span className="plan-unit">VNĐ / buổi</span>
                  </div>

                  <ul className="plan-benefits">
                    <li className="plan-benefit-item">
                      <Check size={18} className="benefit-check" />
                      <span>Dành cho: <strong>{plan.people || 1} người</strong></span>
                    </li>
                    <li className="plan-benefit-item">
                      <Check size={18} className="benefit-check" />
                      <span>Tặng kèm: <strong>{plan.drink || 1} phần nước uống</strong></span>
                    </li>
                    <li className="plan-benefit-item">
                      <Check size={18} className="benefit-check" />
                      <span>Mang về: <strong>{plan.tohe || 1} tác phẩm tò he</strong></span>
                    </li>
                    <li className="plan-benefit-item">
                      <Check size={18} className="benefit-check" />
                      <span>Nghệ nhân hướng dẫn kèm cặp tận tay</span>
                    </li>
                  </ul>

                  <button 
                    type="button"
                    className="btn-select-plan"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectPlan(plan.id);
                    }}
                  >
                    <span>{isSelected ? 'Đã chọn' : 'Chọn gói'}</span>
                    <ArrowRight size={16} className="btn-icon-arrow" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Nút lướt sang phải > */}
          <button
            type="button"
            className="carousel-nav-btn next"
            onClick={handleScrollPlansNext}
            disabled={!canScrollNextPlans}
            aria-label="Gói tiếp theo"
            title="Xem gói tiếp theo"
          >
            <ChevronRight size={22} />
          </button>

          {/* Mobile Swipe Indicators & Hints */}
          {plans.length > 1 && (
            <div className="mobile-features-controls" style={{ marginTop: '0.75rem', flexDirection: 'column', gap: '0.6rem' }}>
              <div className="swipe-dots">
                {plans.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`Gói ${idx + 1}`}
                    className={`swipe-dot ${activePlanIdx === idx ? 'active' : ''}`}
                    onClick={() => scrollToPlanIndex(idx)}
                  />
                ))}
              </div>
              <span className="mobile-swipe-indicator-text">👈 Vuốt ngang để lướt các gói 👉</span>
            </div>
          )}
        </div>
      </section>

      {/* News & Media Section - Phân mục Truyền thông & Tin tức dạng Ngăn kéo/Carousel */}
      <Suspense
        fallback={
          <div style={{ minHeight: '350px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
            <div className="status-dot" style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} />
          </div>
        }
      >
        <NewsSection />
      </Suspense>

      {/* Registration Section - 3 Tabs Flow */}
      <section id="register" className="landing-section" style={{ borderTop: '1px solid var(--card-border)' }}>
        <div className="section-header">
          <span className="section-badge">Đặt chỗ trực tuyến</span>
          <h2 className="section-title">Đăng Ký Tham Gia Workshop</h2>
          <p className="section-desc">
            Quy trình 3 bước đơn giản: Chọn gói, xác nhận thông tin và thanh toán quét mã SePay nhanh chóng.
          </p>
        </div>

        <div 
          className="registration-container"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {/* Mobile Swipe Guide Hint */}
          <div className="mobile-swipe-guide">
            {currentTab === 1 && <span>💡 Mẹo trên điện thoại: Vuốt sang trái ← để sang bước kế tiếp</span>}
            {currentTab === 2 && <span>💡 Mẹo: Vuốt phải → quay lại, vuốt trái ← xác nhận thanh toán</span>}
            {currentTab === 3 && !paymentConfirmed && <span>💡 Mẹo: Vuốt sang phải → để quay lại đơn đặt</span>}
          </div>
          {/* Stepper Header */}
          <div className="reg-stepper">
            <button 
              type="button" 
              className={`step-item ${currentTab === 1 ? 'active' : ''} ${currentTab > 1 ? 'completed' : ''}`}
              onClick={() => { if (!paymentConfirmed) setCurrentTab(1); }}
            >
              <div className="step-bubble">
                {currentTab > 1 ? <Check size={18} /> : 1}
              </div>
              <span className="step-title">
                <span className="step-title-full">1. Thông tin</span>
                <span className="step-title-short">1. Thông tin</span>
              </span>
            </button>

            <div className={`step-connector-line ${currentTab >= 2 ? 'active' : ''}`} />

            <button 
              type="button" 
              className={`step-item ${currentTab === 2 ? 'active' : ''} ${currentTab > 2 ? 'completed' : ''}`}
              onClick={() => {
                if (name && phone && !paymentConfirmed) setCurrentTab(2);
              }}
            >
              <div className="step-bubble">
                {currentTab > 2 ? <Check size={18} /> : 2}
              </div>
              <span className="step-title">
                <span className="step-title-full">2. Xác nhận</span>
                <span className="step-title-short">2. Xác nhận</span>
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
                <span className="step-title-full">3. Thanh toán</span>
                <span className="step-title-short">3. Thanh toán</span>
              </span>
            </button>
          </div>

          {regError && (
            <div className="alert alert-error" style={{ marginBottom: '1.5rem' }}>
              <AlertCircle size={20} />
              <span>{regError}</span>
            </div>
          )}

          {/* ================= TAB 1: THÔNG TIN & GÓI ================= */}
          {currentTab === 1 && (
            <form className="tab-pane-fade" onSubmit={handleProceedToConfirm}>
              {/* 2-Column Split: Trái (Họ tên, SĐT, Email) - Phải (Gói & Quyền lợi) */}
              <div className="tab1-split-grid">
                {/* Cột 1 (Bên trái): Thông tin người đặt */}
                <div className="tab1-col-left">
                  <h4 className="tab1-col-title">
                    <Users size={16} />
                    <span>1. Thông tin người đặt</span>
                  </h4>

                  <div className="form-group">
                    <label>Họ và tên *</label>
                    <div className="input-wrapper">
                      <input
                        type="text"
                        required
                        placeholder="VD: Nguyễn Văn An"
                        className="form-input"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Số điện thoại liên hệ *</label>
                    <div className="input-wrapper">
                      <input
                        type="tel"
                        required
                        placeholder="VD: 0987 654 321"
                        className="form-input"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Địa chỉ Email (tùy chọn nhận vé điện tử)</label>
                    <div className="input-wrapper">
                      <input
                        type="email"
                        placeholder="VD: an.nguyen@gmail.com"
                        className="form-input"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {/* Cột 2 (Bên phải): Gói mong muốn & Quyền lợi chi tiết */}
                <div className="tab1-col-right">
                  <h4 className="tab1-col-title">
                    <Palette size={16} />
                    <span>2. Gói trải nghiệm & Quyền lợi</span>
                  </h4>

                  <div className="form-group">
                    <label>Gói trải nghiệm mong muốn *</label>
                    <div className="input-wrapper">
                      <select
                        className="form-input"
                        value={selectedPlanId}
                        onChange={(e) => setSelectedPlanId(e.target.value)}
                        style={{ background: 'var(--input-bg)', color: 'var(--text-main)', fontWeight: '600' }}
                      >
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — {Number(p.price).toLocaleString('vi-VN')} đ
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Khung quyền lợi gói */}
                  <div className="plan-perks-box">
                    <div className="plan-perks-header">
                      <span className="plan-perks-badge">Chi tiết quyền lợi</span>
                      <span className="plan-perks-price">{planPrice.toLocaleString('vi-VN')} đ</span>
                    </div>

                    <p className="plan-perks-desc">
                      {currentPlan.description || 'Gói trải nghiệm workshop nặn tò he truyền thống cùng nghệ nhân làng nghề.'}
                    </p>

                    <div className="plan-perks-list">
                      <div className="plan-perk-item">
                        <Users size={15} style={{ color: '#60a5fa' }} />
                        <span><strong>{currentPlan.people || 1}</strong> người tham gia</span>
                      </div>
                      <div className="plan-perk-item">
                        <Coffee size={15} style={{ color: '#34d399' }} />
                        <span><strong>{currentPlan.drink || 1}</strong> ly nước thơm mát</span>
                      </div>
                      <div className="plan-perk-item">
                        <Palette size={15} style={{ color: '#f43f5e' }} />
                        <span><strong>{currentPlan.tohe || 1}</strong> tò he mang về</span>
                      </div>
                      <div className="plan-perk-item">
                        <Sparkles size={15} style={{ color: 'var(--accent-gold)' }} />
                        <span>Nghệ nhân kèm cặp tận tay</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Phần ưu đãi Coupon (Full-width bên dưới) */}
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label>Mã ưu đãi / Giảm giá (Coupon)</label>
                <div style={{ display: 'flex', gap: '0.6rem' }}>
                  <div className="input-wrapper" style={{ flex: 1 }}>
                    <Tag size={16} className="input-icon" />
                    <input
                      type="text"
                      placeholder="VD: TEST, TET2026, HE2026..."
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
                    className="btn btn-primary"
                    onClick={handleApplyCoupon}
                    disabled={checkingCoupon}
                    style={{ padding: '0 1.25rem', borderRadius: '10px', fontSize: '0.88rem', whiteSpace: 'nowrap' }}
                  >
                    {checkingCoupon ? 'Đang kiểm tra...' : 'Áp dụng'}
                  </button>
                </div>

                {couponMsg.text && (
                  <div style={{
                    marginTop: '0.5rem',
                    fontSize: '0.85rem',
                    color: couponMsg.type === 'success' ? '#10b981' : '#ef4444',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    flexWrap: 'wrap'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      {couponMsg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                      <span>{couponMsg.text}</span>
                    </div>
                    {couponMsg.type === 'success' && (
                      <button
                        type="button"
                        onClick={handleRemoveCoupon}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-muted)',
                          fontSize: '0.8rem',
                          textDecoration: 'underline',
                          cursor: 'pointer',
                          padding: '0.1rem 0.3rem'
                        }}
                      >
                        Gỡ bỏ mã
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Price Estimation Row */}
              <div className="tab1-price-estimate-box">
                <div className="tab1-price-label-col">
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Số tiền thanh toán dự kiến:</div>
                  {couponDiscount > 0 && (
                    <div style={{ fontSize: '0.78rem', color: '#10b981' }}>
                      Đã áp dụng mã {appliedCoupon} (-{couponDiscount.toLocaleString('vi-VN')} đ)
                    </div>
                  )}
                </div>
                <div style={{ fontSize: '1.45rem', fontWeight: '800', color: 'var(--accent-gold)' }}>
                  {finalPrice.toLocaleString('vi-VN')} <span style={{ fontSize: '0.9rem', fontWeight: '500' }}>VNĐ</span>
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  className="btn-submit-reg"
                >
                  <span>Tiếp tục</span>
                  <ArrowRight size={18} className="btn-icon-arrow" />
                </button>
              </div>
            </form>
          )}

          {/* ================= TAB 2: XÁC NHẬN THÔNG TIN ================= */}
          {currentTab === 2 && (
            <div className="tab-pane-fade">
              <div className="confirm-box">
                <div className="confirm-section-title">
                  <Users size={18} />
                  <span>1. Thông tin khách hàng</span>
                </div>
                <div className="confirm-row">
                  <span className="confirm-label">Họ và tên:</span>
                  <span className="confirm-value">{name}</span>
                </div>
                <div className="confirm-row">
                  <span className="confirm-label">Số điện thoại:</span>
                  <span className="confirm-value">{phone}</span>
                </div>
                {email && (
                  <div className="confirm-row">
                    <span className="confirm-label">Email:</span>
                    <span className="confirm-value">{email}</span>
                  </div>
                )}

                <div className="confirm-section-title" style={{ marginTop: '1.5rem' }}>
                  <Palette size={18} />
                  <span>2. Chi tiết gói workshop đã chọn</span>
                </div>
                <div className="confirm-row">
                  <span className="confirm-label">Tên gói:</span>
                  <span className="confirm-value">{currentPlan.name}</span>
                </div>
                <div className="confirm-row">
                  <span className="confirm-label">Số người tham gia:</span>
                  <span className="confirm-value">{currentPlan.people || 1} người</span>
                </div>
                <div className="confirm-row">
                  <span className="confirm-label">Đồ uống kèm theo:</span>
                  <span className="confirm-value">{currentPlan.drink || 1} phần</span>
                </div>
                <div className="confirm-row">
                  <span className="confirm-label">Tác phẩm tò he mang về:</span>
                  <span className="confirm-value">{currentPlan.tohe || 1} tác phẩm</span>
                </div>

                <div className="confirm-section-title" style={{ marginTop: '1.5rem' }}>
                  <CreditCard size={18} />
                  <span>3. Chi tiết chi phí</span>
                </div>
                <div className="confirm-row">
                  <span className="confirm-label">Đơn giá gói:</span>
                  <span className="confirm-value">{planPrice.toLocaleString('vi-VN')} đ</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="confirm-row">
                    <span className="confirm-label">Ưu đãi giảm giá ({appliedCoupon}):</span>
                    <span className="confirm-value" style={{ color: '#10b981' }}>
                      -{couponDiscount.toLocaleString('vi-VN')} đ
                    </span>
                  </div>
                )}
                <div className="confirm-total-row">
                  <span style={{ fontWeight: '700', fontSize: '1.1rem' }}>Tổng tiền thanh toán:</span>
                  <span className="confirm-total-amount">
                    {finalPrice.toLocaleString('vi-VN')} đ
                  </span>
                </div>
              </div>

              <div style={{
                background: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.2)',
                borderRadius: '12px',
                padding: '0.85rem 1rem',
                marginBottom: '1.75rem',
                fontSize: '0.85rem',
                color: '#93c5fd',
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem'
              }}>
                <ShieldCheck size={18} style={{ flexShrink: 0 }} />
                <span>
                  Bấm "Xác nhận & Sang thanh toán" để hệ thống tạo đơn và sinh mã QR chuyển khoản SePay dành riêng cho bạn.
                </span>
              </div>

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
                  className="btn-submit-reg"
                  style={{ flex: 1 }}
                  onClick={handleConfirmAndPay}
                  disabled={submitting}
                >
                  <CreditCard size={18} />
                  <span>{submitting ? 'Đang xử lý...' : 'Thanh toán'}</span>
                  <ArrowRight size={18} className="btn-icon-arrow" />
                </button>
              </div>
            </div>
          )}

          {/* ================= TAB 3: THANH TOÁN SEPAY ================= */}
          {currentTab === 3 && (
            <div className="tab-pane-fade">
              {!paymentConfirmed ? (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                    <div className={`sepay-badge-status ${sepayReceived ? 'success' : ''}`}>
                      <div className="pulse-dot" />
                      <span>{sepayReceived ? 'SePay: Đã nhận thanh toán thành công!' : 'Đang chờ thanh toán tự động qua SePay'}</span>
                    </div>

                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      Mã đơn hàng: <strong style={{ color: 'var(--accent-gold)', fontSize: '0.95rem' }}>{orderCode}</strong>
                    </div>
                  </div>

                  <div className="sepay-wrapper">
                    {/* VietQR Code Box */}
                    <div className="qr-box">
                      <div className="qr-image-frame">
                        <div className="qr-scan-line" />
                        <img 
                          src={`https://img.vietqr.io/image/MB-0388888888-compact2.png?amount=${finalPrice}&addInfo=${orderCode}&accountName=TO%20HE%20NGUA%20HE`}
                          alt="VietQR SePay Thanh Toán Tò He Ngựa Hé"
                          className="qr-img"
                          loading="lazy"
                          decoding="async"
                          width="260"
                          height="260"
                        />
                      </div>
                      <div className="qr-instruction">
                        Quét mã QR bằng App Ngân hàng hoặc Ví MoMo/ZaloPay để tự động điền đúng số tiền và nội dung
                      </div>
                    </div>

                    {/* Bank Transfer Details Table */}
                    <div className="bank-detail-card">
                      <h4 style={{ fontSize: '1.05rem', fontWeight: '700', marginBottom: '1rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <CreditCard size={18} style={{ color: 'var(--accent-gold)' }} />
                        <span>Thông tin chuyển khoản thủ công</span>
                      </h4>

                      <div className="bank-item-row">
                        <span className="bank-item-label">Ngân hàng:</span>
                        <span className="bank-item-val">MB Bank (Quân Đội)</span>
                      </div>

                      <div className="bank-item-row">
                        <span className="bank-item-label">Chủ tài khoản:</span>
                        <span className="bank-item-val">TO HE NGUA HE</span>
                      </div>

                      <div className="bank-item-row">
                        <span className="bank-item-label">Số tài khoản:</span>
                        <div className="bank-item-val-group">
                          <span className="bank-item-val">0388888888</span>
                          <button 
                            type="button" 
                            className="btn-copy-chip"
                            onClick={() => handleCopy('0388888888', 'account')}
                          >
                            <Copy size={12} />
                            <span>{copiedField === 'account' ? 'Đã chép' : 'Sao chép'}</span>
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
                            onClick={() => handleCopy(String(finalPrice), 'amount')}
                          >
                            <Copy size={12} />
                            <span>{copiedField === 'amount' ? 'Đã chép' : 'Sao chép'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="bank-item-row" style={{ background: 'var(--tag-bg)', margin: '0.5rem -0.5rem 0', padding: '0.75rem 0.5rem', borderRadius: '8px', border: '1px solid var(--tag-border)' }}>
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
                            onClick={() => handleCopy(orderCode, 'content')}
                          >
                            <Copy size={12} />
                            <span>{copiedField === 'content' ? 'Đã chép' : 'Sao chép'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="sepay-tip-box">
                        ⚠️ <strong>Lưu ý quan trọng:</strong> Giữ nguyên nội dung chuyển khoản <strong>{orderCode}</strong> để hệ thống SePay tự động ghi nhận thanh toán trong 3 - 5 giây.
                      </div>

                      {/* Nút hoàn thành: Ở trạng thái chờ SePay, hoặc sáng lên khi nhận tín hiệu thanh toán */}
                      {sepayReceived ? (
                        <button
                          type="button"
                          className="btn-sepay-ready"
                          onClick={handlePaymentSuccessConfirm}
                          disabled={confirmingPayment}
                        >
                          <CheckCircle2 size={19} />
                          <span>{confirmingPayment ? 'Đang lưu...' : 'Hoàn tất'}</span>
                          <ArrowRight size={18} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-sepay-waiting"
                          disabled={true}
                          title="Nút sẽ tự động sáng lên khi hệ thống SePay nhận được tiền chuyển khoản"
                        >
                          <Clock size={18} className="spin-icon" style={{ animationDuration: '3.5s' }} />
                          <span>Chờ xác nhận tiền về...</span>
                        </button>
                      )}

                      {/* Chế độ thử nghiệm trước khi gắn Webhook SePay */}
                      <div className="sepay-dev-box">
                        <span className="sepay-dev-text">
                          <Zap size={14} />
                          <span>Thử nghiệm:</span>
                        </span>
                        <button
                          type="button"
                          className="btn-sepay-simulate"
                          onClick={() => setSepayReceived((prev) => !prev)}
                        >
                          {sepayReceived ? '🔄 Chờ chuyển tiền' : '⚡ Giả lập thanh toán'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: '1.5rem', textAlign: 'center' }}>
                    <button
                      type="button"
                      className="btn-reg-back"
                      style={{ display: 'inline-flex' }}
                      onClick={() => setCurrentTab(2)}
                    >
                      <ArrowLeft size={15} />
                      <span>Quay lại</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Payment Success Ticket */
                <div style={{
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  borderRadius: '20px',
                  padding: '2.5rem 2rem',
                  textAlign: 'center'
                }}>
                  <div style={{
                    width: '64px',
                    height: '64px',
                    borderRadius: '50%',
                    background: '#10b981',
                    color: '#ffffff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '1.25rem',
                    boxShadow: '0 0 24px rgba(16, 185, 129, 0.5)'
                  }}>
                    <CheckCircle2 size={36} />
                  </div>

                  <h3 style={{ fontSize: '1.6rem', fontWeight: '800', marginBottom: '0.5rem', color: 'var(--text-main)' }}>
                    Đăng Ký & Thanh Toán Thành Công!
                  </h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', maxWidth: '520px', margin: '0 auto 1.75rem', lineHeight: '1.6' }}>
                    Cảm ơn bạn <strong>{name}</strong>! Tò He Ngựa Hé đã ghi nhận đơn đăng ký cho gói <strong>{currentPlan.name}</strong>. Nghệ nhân và đội ngũ đã chuẩn bị sẵn sàng nguyên liệu để chào đón bạn.
                  </p>

                  <div style={{
                    display: 'inline-block',
                    background: 'var(--box-secondary-bg)',
                    border: '1px dashed var(--tag-border)',
                    borderRadius: '12px',
                    padding: '1rem 2rem',
                    marginBottom: '2rem'
                  }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                      Mã phiếu trải nghiệm workshop
                    </div>
                    <div style={{ fontSize: '1.8rem', fontWeight: '900', color: 'var(--accent-gold)', letterSpacing: '0.05em', marginTop: '0.25rem' }}>
                      {orderCode}
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      className="btn btn-hero-secondary"
                      onClick={handleResetForm}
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
      </section>

      {/* Footer */}
      <footer id="contact" className="landing-footer">
        <div className="footer-inner-4col">
          <div className="footer-col">
            <div className="landing-brand" style={{ marginBottom: '1rem' }}>
              <div className="landing-logo-icon" style={{ width: 36, height: 36 }}>
                <Sparkles size={20} />
              </div>
              <div className="landing-brand-title">Tò He Ngựa Hé</div>
            </div>
            <p style={{ marginBottom: '1.25rem' }}>
              Không gian sáng tạo và trải nghiệm văn hoá nghệ thuật nặn tò he truyền thống Việt Nam. 
              Mang nét đẹp dân gian đến gần hơn với cuộc sống hiện đại.
            </p>

            {/* Social Media Buttons Strip */}
            <div className="social-buttons-grid">
              <a 
                href="https://facebook.com/tohenguahe" 
                target="_blank" 
                rel="noopener noreferrer"
                className="social-btn facebook"
                title="Theo dõi Fanpage Facebook"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                </svg>
              </a>

              <a 
                href="https://www.tiktok.com/@t.he.nga.h" 
                target="_blank" 
                rel="noopener noreferrer"
                className="social-btn tiktok"
                title="Kênh TikTok Video Sáng Tạo"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
                </svg>
              </a>

              <a 
                href="https://instagram.com" 
                target="_blank" 
                rel="noopener noreferrer"
                className="social-btn instagram"
                title="Bộ sưu tập ảnh Instagram"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                </svg>
              </a>

              <a 
                href="https://zalo.me" 
                target="_blank" 
                rel="noopener noreferrer"
                className="social-btn zalo"
                title="Tư vấn nhanh qua Zalo"
              >
                <span style={{ fontWeight: '900', fontSize: '0.82rem', letterSpacing: '-0.02em' }}>Zalo</span>
              </a>

              <a 
                href="https://youtube.com" 
                target="_blank" 
                rel="noopener noreferrer"
                className="social-btn youtube"
                title="Kênh video YouTube"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                </svg>
              </a>
            </div>
          </div>

          <div className="footer-col">
            <h4>Thông Tin Liên Hệ</h4>
            <ul>
              <li style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <Phone size={15} style={{ color: 'var(--accent-gold)' }} />
                <span>Hotline: 0988.xxx.xxx</span>
              </li>
              <li style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <Mail size={15} style={{ color: 'var(--accent-gold)' }} />
                <span>tohenguahe@gmail.com</span>
              </li>
              <li style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <MapPin size={15} style={{ color: 'var(--accent-gold)' }} />
                <span>Hà Nội / TP. Hồ Chí Minh</span>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Liên Kết Nhanh</h4>
            <ul>
              <li><a href="#about" onClick={(e) => scrollToSection(e, 'about')}>Về chúng tôi</a></li>
              <li><a href="#plans" onClick={(e) => scrollToSection(e, 'plans')}>Bảng giá dịch vụ</a></li>
              <li><a href="#news" onClick={(e) => scrollToSection(e, 'news')}>Bản tin truyền thông</a></li>
              <li><a href="#register" onClick={(e) => scrollToSection(e, 'register')}>Đăng ký trải nghiệm</a></li>
              <li><a href="#contact" onClick={(e) => scrollToSection(e, 'contact')}>Thông tin liên hệ</a></li>
              <li>
                <button 
                  type="button"
                  className="footer-admin-link"
                  onClick={onGoAdmin}
                >
                  <Lock size={13} />
                  <span>Cổng Quản Trị Viên</span>
                </button>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Kênh Truyền Thông</h4>
            <div className="footer-social-section">
              <a href="https://facebook.com/tohenguahe" target="_blank" rel="noopener noreferrer" className="social-pill-link">
                <span style={{ color: '#1877f2', fontWeight: 'bold' }}>f</span>
                <span>Facebook Fanpage</span>
              </a>
              <a href="https://www.tiktok.com/@t.he.nga.h" target="_blank" rel="noopener noreferrer" className="social-pill-link">
                <span style={{ color: '#fe2c55', fontWeight: 'bold' }}>♫</span>
                <span>TikTok @t.he.nga.h</span>
              </a>
              <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" className="social-pill-link">
                <span style={{ color: '#e1306c', fontWeight: 'bold' }}>📷</span>
                <span>Instagram Gallery</span>
              </a>
              <a href="https://zalo.me" target="_blank" rel="noopener noreferrer" className="social-pill-link">
                <span style={{ color: '#0068ff', fontWeight: 'bold' }}>💬</span>
                <span>Zalo Official Account</span>
              </a>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <div>© 2026 Tò He Ngựa Hé. Bản quyền thuộc về dự án.</div>
          <div>
            <button 
              type="button"
              className="footer-admin-link"
              onClick={onGoAdmin}
            >
              <Lock size={14} />
              <span>Đăng nhập Quản Trị</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}