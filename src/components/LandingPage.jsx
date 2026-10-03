import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { supabase, isSupabaseConfigured } from '../supabaseClient';
import '../landing.css';

import {
  Palette,
  Sparkles,
  Coffee,
  Users,
  Check,
  ArrowRight,
  MapPin,
  Lock,
  CheckCircle2,
  Clock,
  RefreshCw,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Menu,
  X,
  Search
} from 'lucide-react';
import LookupModal from './LookupModal';
import { restoreFromLocalStorage } from '../utils/lookupService';
import { cleanupExpiredOrders } from '../utils/orderCleanup';

// Danh mục quyền lợi: Riêng gói Regular liệt kê đầy đủ tất cả quyền lợi ở cả các mức lượng người; các gói khác dùng "Các quyền lợi của gói Regular" + quyền lợi bổ sung
export const SYNCHRONIZED_PERKS = {
  'regular đơn': [
    'Thưởng trà (do BTC chọn)',
    'Nguyên liệu & dụng cụ nặn tò he',
    'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
    'Ảnh chụp cùng tác phẩm',
    'Ảnh photobooth / ảnh film',
    'Tặng 01 sticker / bộ sticker chủ đề tò he'
  ],
  'regular': [
    'Thưởng trà (do BTC chọn)',
    'Nguyên liệu & dụng cụ nặn tò he',
    'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
    'Ảnh chụp cùng tác phẩm',
    'Ảnh photobooth / ảnh film',
    'Tặng 01 sticker / bộ sticker chủ đề tò he'
  ],
  'regular couple': [
    'Thưởng trà (do BTC chọn)',
    'Nguyên liệu & dụng cụ nặn tò he',
    'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
    'Ảnh chụp cùng tác phẩm',
    'Ảnh photobooth / ảnh film',
    'Tặng 02 sticker / bộ sticker chủ đề tò he'
  ],
  'regular group': [
    'Thưởng trà (do BTC chọn)',
    'Nguyên liệu & dụng cụ nặn tò he',
    'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
    'Ảnh chụp cùng tác phẩm',
    'Ảnh photobooth / ảnh film',
    'Tặng 03 sticker / bộ sticker chủ đề tò he'
  ],
  'regular nhóm': [
    'Thưởng trà (do BTC chọn)',
    'Nguyên liệu & dụng cụ nặn tò he',
    'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
    'Ảnh chụp cùng tác phẩm',
    'Ảnh photobooth / ảnh film',
    'Tặng 03 sticker / bộ sticker chủ đề tò he'
  ],
  'early bird': [
    'Thưởng trà (do BTC chọn)',
    'Nguyên liệu & dụng cụ nặn tò he',
    'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
    'Ảnh chụp cùng tác phẩm',
    'Ảnh photobooth / ảnh film',
    'Tặng 01 sticker / bộ sticker chủ đề tò he',
    'Ưu tiên vị trí gần nghệ nhân',
    'Mức giá ưu đãi đặc quyền mở bán sớm'
  ],
  'earlybird': [
    'Thưởng trà (do BTC chọn)',
    'Nguyên liệu & dụng cụ nặn tò he',
    'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
    'Ảnh chụp cùng tác phẩm',
    'Ảnh photobooth / ảnh film',
    'Tặng 01 sticker / bộ sticker chủ đề tò he',
    'Ưu tiên vị trí gần nghệ nhân',
    'Mức giá ưu đãi đặc quyền mở bán sớm'
  ],
  'premium': [
    'Chọn nước theo menu',
    'Nguyên liệu & dụng cụ nặn tò he',
    'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
    'Ảnh chụp cùng tác phẩm',
    'Ảnh photobooth / ảnh film',
    'Tặng 01 sticker / bộ sticker chủ đề tò he',
    'Ưu tiên vị trí đẹp gần nghệ nhân',
    'Set quà mini (vòng tay/charm/gấu nhỏ)'
  ]
};

// Thứ tự hiển thị chuẩn hóa: Early Bird -> 3 gói Regular (Đơn -> Couple -> Nhóm) -> Premium
export const sortWorkshopPlans = (plansList) => {
  if (!Array.isArray(plansList)) return [];

  const getRank = (plan) => {
    const name = (plan?.name || '').toLowerCase().trim();
    if (name.includes('early')) return 1;
    if (name.includes('regular') && (name.includes('đơn') || name.includes('single') || (!name.includes('couple') && !name.includes('đôi') && !name.includes('nhóm') && !name.includes('group')))) return 2;
    if (name.includes('regular') && (name.includes('couple') || name.includes('đôi'))) return 3;
    if (name.includes('regular') && (name.includes('nhóm') || name.includes('group'))) return 4;
    if (name.includes('premium')) return 5;
    return 10;
  };

  return [...plansList].sort((a, b) => {
    const rankA = getRank(a);
    const rankB = getRank(b);
    if (rankA !== rankB) return rankA - rankB;
    return (Number(a.price) || 0) - (Number(b.price) || 0);
  });
};

// Danh mục quyền lợi tiêu chuẩn của workshop (gói Regular) để đối chiếu tương quan so sánh
export const REGULAR_WORKSHOP_PERKS = [
  'Tham gia đầy đủ 4 phase workshop',
  'Thưởng trà (do BTC chọn)',
  'Nguyên liệu & dụng cụ nặn tò he',
  'Thiệp kể chuyện về nhân vật tò he mà người tham gia làm',
  'Ảnh chụp cùng tác phẩm'
];

export const parsePlanDescLines = (desc, plan = null, options = {}) => {
  let result = [];
  const targetDesc = desc || plan?.description;

  // 1. NGUỒN SỰ THẬT TỪ ADMIN CONSOLE: Nếu admin có nhập mô tả chi tiết trong database, hiển thị chính xác
  if (targetDesc && typeof targetDesc === 'string' && targetDesc.trim()) {
    let rawLines = [];
    if (/[\r\n]/.test(targetDesc)) {
      rawLines = targetDesc.split(/\r?\n/);
    } else if (targetDesc.includes(';') || targetDesc.includes(' - ')) {
      rawLines = targetDesc.split(/;|\s+-\s+/);
    } else {
      rawLines = [targetDesc];
    }

    const cleaned = rawLines
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => line.replace(/^[-–—•*]\s*/, '').trim())
      .filter(Boolean);

    if (cleaned.length > 0) {
      result = cleaned;
    }
  }

  // 2. Fallback dự phòng chỉ kích hoạt khi Admin Console để trống (rỗng) mô tả
  if (result.length === 0) {
    const planName = (plan?.name || '').toLowerCase().trim();
    const isEarly = planName.includes('early');
    const isPrem = planName.includes('premium');
    const isGroup = planName.includes('nhóm') || planName.includes('group') || plan?.people === 3;
    const isCouple = planName.includes('couple') || planName.includes('đôi') || plan?.people === 2;
    const isSingle = planName.includes('đơn') || planName.includes('single') || (!isGroup && !isCouple && planName.includes('regular'));

    if (isEarly && SYNCHRONIZED_PERKS['early bird']) {
      result = [...SYNCHRONIZED_PERKS['early bird']];
    } else if (isPrem && SYNCHRONIZED_PERKS['premium']) {
      result = [...SYNCHRONIZED_PERKS['premium']];
    } else if (isGroup && SYNCHRONIZED_PERKS['regular group']) {
      result = [...SYNCHRONIZED_PERKS['regular group']];
    } else if (isCouple && SYNCHRONIZED_PERKS['regular couple']) {
      result = [...SYNCHRONIZED_PERKS['regular couple']];
    } else if (isSingle && SYNCHRONIZED_PERKS['regular đơn']) {
      result = [...SYNCHRONIZED_PERKS['regular đơn']];
    }
  }

  if (result.length === 0) {
    result = ['Gói trải nghiệm workshop tò he tiêu chuẩn'];
  }

  // 3. Mở rộng chi tiết quyền lợi cho các gói có dòng tóm tắt "Toàn bộ quyền lợi hạng Regular" / "quyền lợi"
  // để liệt kê rõ ràng, tạo tương quan so sánh song song giữa các gói
  const hasBasePerkLine = result.some(line => line.toLowerCase().includes('quyền lợi'));
  if (hasBasePerkLine) {
    const nonBaseLines = result.filter(line => !line.toLowerCase().includes('quyền lợi'));
    const hasCustomDrink = nonBaseLines.some(l => l.toLowerCase().includes('chọn nước') || l.toLowerCase().includes('menu'));

    const expandedBasePerks = REGULAR_WORKSHOP_PERKS.filter(perk => {
      // Nếu gói đã nâng cấp nước uống theo menu (như Premium), lược bỏ dòng thưởng trà cơ bản
      if (hasCustomDrink && perk.toLowerCase().includes('thưởng trà')) {
        return false;
      }
      return true;
    });

    // Gom toàn bộ những quyền lợi vượt trội / bổ sung xuống phía dưới cùng của danh sách
    result = [...expandedBasePerks, ...nonBaseLines];
  }

  // Tại trang đặt chỗ (booking page): chỉ bổ sung quyền lợi chung nếu admin chưa đề cập
  if (options.isBookingPage) {
    const hasTohe = result.some(l => l.toLowerCase().includes('tò he tự làm') || l.toLowerCase().includes('tò he mang về') || l.toLowerCase().includes('tác phẩm tò he'));
    const hasArtisan = result.some(l => l.toLowerCase().includes('hướng dẫn') || l.toLowerCase().includes('kèm cặp'));
    const hasBasePerk = result.some(l => l.toLowerCase().includes('quyền lợi'));

    if (!hasBasePerk) {
      let insertIdx = result.findIndex(l => l.toLowerCase().includes('nguyên liệu'));
      if (insertIdx !== -1) {
        insertIdx += 1;
      } else {
        insertIdx = Math.min(2, result.length);
      }

      const additions = [];
      if (!hasTohe) {
        additions.push('1 tò he tự làm mang về/ người');
      }
      if (!hasArtisan) {
        additions.push('Được nghệ nhân hướng dẫn');
      }

      if (additions.length > 0) {
        result.splice(insertIdx, 0, ...additions);
      }
    }
  }

  return result;
};

export default function LandingPage({
  onGoAdmin,
  onGoRegister,
  onGoLookup,
  theme = 'dark',
  onToggleTheme
}) {
  const [showLookupModal, setShowLookupModal] = useState(false);

  // Mở tra cứu: nếu có lưu trong localStorage thì nhảy luôn sang /lookup, ngược lại mới hiện modal nhập
  const handleOpenLookup = () => {
    const cached = restoreFromLocalStorage();
    if (cached) {
      if (onGoLookup) {
        onGoLookup();
      } else {
        window.location.href = '/lookup';
      }
    } else {
      setShowLookupModal(true);
    }
  };
  // Xóa bỏ cache cũ trong localStorage để 100% dữ liệu đồng bộ theo quyền truy cập Server
  try {
    localStorage.removeItem('tohe_custom_plans');
    localStorage.removeItem('tohe_plans_updated_at');
  } catch (e) {}

  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [selectedRegularSubId, setSelectedRegularSubId] = useState('');

  // Trạng thái chưa mở bán vé khi hệ thống không có bất kỳ gói vé nào kích hoạt
  const isTicketClosed = !loadingPlans && plans.length === 0;

  // Tách riêng danh sách các gói Regular (Đơn, Couple, Group)
  const regularPlans = useMemo(() => {
    return plans.filter(p => (p.name || '').toLowerCase().includes('regular'));
  }, [plans]);

  // Gói Regular con đang kích hoạt trong nhóm Regular
  const activeRegularPlan = useMemo(() => {
    if (regularPlans.length === 0) return null;
    return (
      regularPlans.find(p => p.id === selectedRegularSubId) ||
      regularPlans.find(p => p.people === 1) ||
      regularPlans[0]
    );
  }, [regularPlans, selectedRegularSubId]);

  // Tự động khởi tạo gói Regular Đơn (1 người) khi nạp dữ liệu
  useEffect(() => {
    if (regularPlans.length > 0 && !selectedRegularSubId) {
      const defaultSingle = regularPlans.find(p => p.people === 1) || regularPlans[0];
      setSelectedRegularSubId(defaultSingle.id);
    }
  }, [regularPlans, selectedRegularSubId]);

  // Gom các gói Regular thành 1 thẻ trung tâm duy nhất
  const displayCards = useMemo(() => {
    if (plans.length === 0) return [];

    if (regularPlans.length > 0) {
      const earlyBirdPlan = plans.find(p => (p.name || '').toLowerCase().includes('early bird'));
      const premiumPlan = plans.find(p => (p.name || '').toLowerCase().includes('premium'));
      const otherPlans = plans.filter(p => {
        const n = (p.name || '').toLowerCase();
        return !n.includes('regular') && !n.includes('early bird') && !n.includes('premium');
      });

      const cards = [];
      if (earlyBirdPlan) {
        cards.push({
          id: earlyBirdPlan.id,
          type: 'single',
          badge: 'Vé Mở Bán Sớm',
          plan: earlyBirdPlan
        });
      }

      if (activeRegularPlan) {
        cards.push({
          id: 'group_regular',
          type: 'regular_group',
          badge: 'Phổ Biến Nhất',
          isFeatured: true,
          plan: activeRegularPlan,
          subPlans: regularPlans
        });
      }

      if (premiumPlan) {
        cards.push({
          id: premiumPlan.id,
          type: 'single',
          badge: 'Hạng Vé VIP',
          plan: premiumPlan
        });
      }

      otherPlans.forEach(p => {
        cards.push({
          id: p.id,
          type: 'single',
          badge: null,
          plan: p
        });
      });

      return cards;
    }

    return plans.map((p, idx) => {
      const pName = (p.name || '').toLowerCase();
      let badge = p.featured || idx === 1 ? 'Phổ Biến Nhất' : null;
      if (pName.includes('early')) badge = 'Vé Mở Bán Sớm';
      else if (pName.includes('premium')) badge = 'Hạng Vé VIP';

      return {
        id: p.id,
        type: 'single',
        badge: badge,
        isFeatured: Boolean(p.featured || idx === 1 || plans.length === 1),
        plan: p
      };
    });
  }, [plans, regularPlans, activeRegularPlan]);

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

  // Tự động đóng menu mobile khi resize lên màn hình desktop (> 1040px)
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 1040) {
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
          const sections = ['about', 'features', 'story', 'artisan', 'plans', 'register', 'contact'];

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

  // Mobile Touch Swipe & Plans Carousel State
  const plansGridRef = useRef(null);
  const [activePlanIdx, setActivePlanIdx] = useState(0);

  // Helper function to update scroll button disabled states (identical to News)
  const updateScrollButtons = (container, setPrev, setNext, setOverflow) => {
    if (!container) return;
    const { scrollLeft, scrollWidth, clientWidth } = container;
    const hasOverflow = scrollWidth > clientWidth + 8;
    setPrev(hasOverflow && scrollLeft > 8);
    setNext(hasOverflow && scrollLeft < scrollWidth - clientWidth - 8);
    if (setOverflow) {
      setOverflow(hasOverflow);
    }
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
  const [hasPlansOverflow, setHasPlansOverflow] = useState(false);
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
          updateScrollButtons(container, setCanScrollPrevPlans, setCanScrollNextPlans, setHasPlansOverflow);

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
        const nextIdx = Math.min(displayCards.length - 1, activePlanIdx + 1);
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
        updateScrollButtons(plansGridRef.current, setCanScrollPrevPlans, setCanScrollNextPlans, setHasPlansOverflow);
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
  }, [displayCards.length]);

  // Auto-scroll loop for plans on mobile
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      const container = plansGridRef.current;
      if (window.innerWidth <= 768 && !isPlanInteracting.current && container && displayCards.length > 1) {
        const rect = container.getBoundingClientRect();
        const isInView = rect.top < window.innerHeight && rect.bottom > 0;
        if (!isInView) return;

        setActivePlanIdx((prevIdx) => {
          const nextIdx = (prevIdx + 1) % displayCards.length;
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
  }, [displayCards.length]);

  // Fetch plans from Supabase or local cache (không dùng mock fallback)
  const fetchPlans = async () => {
    // Tự động giải phóng các đơn giữ slot quá 30 phút để khách luôn thấy số lượng vé thực tế chính xác
    try {
      await cleanupExpiredOrders();
    } catch (e) {}

    setLoadingPlans(true);
    let loadedPlans = null;

    // 1. Ưu tiên gọi trực tiếp qua Supabase Client (nhanh nhất, có CDN, không qua trung gian)
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('plan')
          .select('*')
          .order('price', { ascending: true });
        
        if (!error && Array.isArray(data)) {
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
          if (Array.isArray(proxyData)) {
            loadedPlans = proxyData;
          }
        }
      } catch (e) {}
    }

    if (loadedPlans && loadedPlans.length > 0) {
      const activePlans = loadedPlans.filter(p => p.active !== false);
      setPlans(sortWorkshopPlans(activePlans));
      setSelectedPlanId(prev => (prev && activePlans.some(p => p.id === prev) ? prev : ''));
    } else {
      // Khi bị chặn quyền đọc (RLS) hoặc không kết nối được -> Không lấy từ cache
      setPlans([]);
      setSelectedPlanId('');
    }

    setLoadingPlans(false);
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
      const navOffset = window.innerWidth <= 1040 ? 60 : 75;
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
    if (onGoRegister) {
      onGoRegister(planId);
    } else {
      scrollToSection(null, 'register-cta');
    }
  };

  return (
    <div className="landing-wrapper">
      {/* Top Navbar */}
      <nav className="landing-navbar">
        <div className="landing-navbar-left">
          <div className="landing-brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <picture>
              <source srcSet="/to-he-title-horizontal.webp" type="image/webp" />
              <img 
                src="/to-he-title-horizontal.png" 
                alt="Tò He Ngựa Hé" 
                className="landing-brand-typo"
                width="210"
                height="40"
                decoding="async"
              />
            </picture>
          </div>

          <div className="landing-nav-group">
            {/* Giới thiệu */}
            <a 
              href="#about" 
              onClick={(e) => scrollToSection(e, 'about')} 
              className={`landing-nav-text-link ${
                ['about', 'features', 'story'].includes(activeSection) || !activeSection ? 'active' : ''
              }`}
            >
              Giới thiệu
            </a>

            {/* Khách mời */}
            <a 
              href="#artisan" 
              onClick={(e) => scrollToSection(e, 'artisan')} 
              className={`landing-nav-text-link ${activeSection === 'artisan' ? 'active' : ''}`}
            >
              Khách mời
            </a>

            {/* Gói trải nghiệm */}
            <a 
              href="#plans" 
              onClick={(e) => scrollToSection(e, 'plans')} 
              className={`landing-nav-text-link ${activeSection === 'plans' ? 'active' : ''}`}
            >
              Gói trải nghiệm
            </a>

            {/* Liên hệ - dạng chữ */}
            <a 
              href="#contact" 
              onClick={(e) => scrollToSection(e, 'contact')} 
              className={`landing-nav-text-link ${activeSection === 'contact' ? 'active' : ''}`}
            >
              Liên hệ
            </a>

            {/* Tra cứu - dạng chữ (không có icon) */}
            <button
              type="button"
              onClick={handleOpenLookup}
              className="landing-nav-text-link"
              title="Tra cứu thông tin vé & đơn hàng"
            >
              Tra cứu
            </button>
          </div>
        </div>

        <div className="landing-navbar-right">
          {/* Đăng ký - style giống nút CTA trên Landing Page */}
          <a
            href="#register"
            onClick={(e) => {
              e.preventDefault();
              if (isTicketClosed) {
                scrollToSection(e, 'plans');
                return;
              }
              if (onGoRegister) {
                onGoRegister(selectedPlanId);
              } else {
                scrollToSection(e, 'register-cta');
              }
            }}
            className={`btn-header-register ${isTicketClosed ? 'is-closed' : ''}`}
            title={isTicketClosed ? 'Sự kiện chưa đến thời điểm mở bán vé' : 'Đăng ký trải nghiệm workshop'}
            aria-disabled={isTicketClosed}
          >
            <span>{isTicketClosed ? 'Chưa mở bán' : 'Đăng ký'}</span>
          </a>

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

          {/* Ổ khóa ban đầu (Admin) */}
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
            <picture>
              <source srcSet="/to-he-title-horizontal.webp" type="image/webp" />
              <img 
                src="/to-he-title-horizontal.png" 
                alt="Tò He Ngựa Hé" 
                className="landing-brand-typo"
                width="158"
                height="30"
                decoding="async"
              />
            </picture>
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
            href="#artisan" 
            onClick={(e) => {
              setMobileMenuOpen(false);
              scrollToSection(e, 'artisan');
            }} 
            className={`mobile-drawer-link ${activeSection === 'artisan' ? 'active' : ''}`}
          >
            <span className="drawer-link-title">Khách mời</span>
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
          <a 
            href="#lookup" 
            onClick={(e) => {
              e.preventDefault();
              setMobileMenuOpen(false);
              handleOpenLookup();
            }} 
            className="mobile-drawer-link"
          >
            <span className="drawer-link-title">Tra cứu</span>
            <ArrowRight size={16} className="drawer-arrow" />
          </a>
          <a 
            href="#register" 
            onClick={(e) => {
              e.preventDefault();
              setMobileMenuOpen(false);
              if (isTicketClosed) {
                scrollToSection(e, 'plans');
                return;
              }
              if (onGoRegister) {
                onGoRegister(selectedPlanId);
              } else {
                scrollToSection(e, 'register-cta');
              }
            }} 
            className={`mobile-drawer-link ${isTicketClosed ? 'is-closed' : 'highlight'} ${activeSection === 'register' ? 'active' : ''}`}
            aria-disabled={isTicketClosed}
            title={isTicketClosed ? 'Sự kiện chưa đến thời điểm mở bán vé' : 'Đăng ký trải nghiệm'}
          >
            <span className="drawer-link-title">{isTicketClosed ? 'Chưa mở bán' : 'Đăng ký trải nghiệm'}</span>
            {!isTicketClosed && <Sparkles size={16} className="drawer-arrow highlight-icon" />}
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

      {/* Main Content Landmark for Accessibility & SEO */}
      <main id="main-content" role="main">
        {/* Hero Section */}
        <section className="hero-section">
          <div className="hero-content-wrapper">
            {/* Cột chữ & Heading Thư pháp */}
            <div className="hero-text-col">
              <div className="hero-heading-block">
                <h1 className="hero-art-title">
                  <picture>
                    <source srcSet="/to-he-title-calligraphy.webp" type="image/webp" />
                    <img 
                      src="/to-he-title-calligraphy.png" 
                      alt="Tò He Ngựa Hé" 
                      className="hero-calligraphy-img"
                      width="480"
                      height="320"
                      fetchpriority="high"
                      decoding="async"
                    />
                  </picture>
                </h1>
              </div>

            {/* Tagline Quotation */}
            <div className="hero-tagline-quote">
              “Di sản không ở đâu xa,<br className="br-mobile-952" /> di sản nằm trong tay ta.”
            </div>

            {/* Quick Event Info Highlights Strip - Icon -> Nội dung trực tiếp */}
            <div className="hero-event-strip">
              <div className="hero-strip-item" title="Hình thức tổ chức">
                <Palette size={16} className="strip-icon" />
                <span>Workshop thủ công</span>
              </div>
              <div className="hero-strip-item" title="Thời gian">
                <Clock size={16} className="strip-icon" />
                <span>14:00 - 17:00, 25/10/2026</span>
              </div>
              <div className="hero-strip-item" title="Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội">
                <MapPin size={16} className="strip-icon" />
                <span>Xưởng Cafe Thor Complex</span>
              </div>
              <div className="hero-strip-item" title="Quy mô">
                <Users size={16} className="strip-icon" />
                <span>40 - 50 người</span>
              </div>
            </div>

            <div className="hero-cta-group">
              <a
                href="#register"
                onClick={(e) => {
                  e.preventDefault();
                  if (isTicketClosed) {
                    scrollToSection(e, 'plans');
                    return;
                  }
                  if (onGoRegister) {
                    onGoRegister(selectedPlanId);
                  } else {
                    scrollToSection(e, 'register-cta');
                  }
                }}
                className={`btn-hero-primary ${isTicketClosed ? 'is-closed' : ''}`}
                aria-disabled={isTicketClosed}
                title={isTicketClosed ? 'Sự kiện chưa đến thời điểm mở bán vé' : 'Đăng ký tham gia'}
              >
                <span>{isTicketClosed ? 'Chưa mở bán' : 'Đăng ký tham gia'}</span>
                {!isTicketClosed && <ArrowRight size={18} className="btn-icon-arrow" />}
              </a>
              <a href="#story" onClick={(e) => scrollToSection(e, 'story')} className="btn-hero-secondary">
                <span>Khám phá câu chuyện</span>
              </a>
            </div>

            {/* Nút bấm nhanh tra cứu thông tin vé */}
            <div style={{ marginTop: '1.25rem' }}>
              <button
                type="button"
                className="landing-lookup-quick-pill"
                onClick={handleOpenLookup}
                title="Kiểm tra thông tin thanh toán & vé đã đăng ký"
              >
                <Search size={14} />
                <span>Đã đăng ký? Tra cứu thông tin vé tại đây</span>
              </button>
            </div>
          </div>
        </div>

        {/* Mũi tên nhấp nháy cuộn xuống tiếp (Scroll Indicator) */}
        <a 
          href="#about"
          onClick={(e) => scrollToSection(e, 'about')}
          className="hero-scroll-indicator"
          aria-label="Cuộn xuống khám phá tiếp"
          title="Cuộn xuống khám phá tiếp"
        >
          <ChevronDown size={24} className="scroll-arrow-icon" />
        </a>
      </section>

      {/* About Section - Giới thiệu sự kiện & Tóm tắt sự kiện */}
      <section id="about" className="landing-section">
        <div className="section-header">
          <span className="section-badge">Giới thiệu sự kiện</span>
          <h2 className="section-title">Tò He Ngựa Hé - Khoảng Dừng Chậm Rãi Chạm Vào Di Sản</h2>
          <div className="section-divider-ornament" aria-hidden="true">
            <span className="ornament-line" />
            <span className="ornament-diamond">❖</span>
            <span className="ornament-line" />
          </div>
          <p className="section-desc">
            “Di sản không ở đâu xa,<br className="br-mobile-952" /> di sản nằm trong tay ta.”
          </p>
        </div>

        <div className="about-overview-grid">
          {/* Cột 1: Giới thiệu sự kiện - Phong cách thư tịch cổ & thi văn di sản */}
          <div className="about-intro-card">
            {/* Họa tiết góc cổ phong */}
            <div className="card-traditional-corner top-left" aria-hidden="true" />
            <div className="card-traditional-corner top-right" aria-hidden="true" />
            <div className="card-traditional-corner bottom-left" aria-hidden="true" />
            <div className="card-traditional-corner bottom-right" aria-hidden="true" />

            <div className="about-card-body">
              <div className="about-heading-wrapper">
                <div className="seal-tag" title="Triện ấn Tò He Ngựa Hé">
                  <span>Hé</span>
                </div>
                <h3 className="about-card-heading">
                  Hương Sắc Dân Gian Giữa Đời Sống Hiện Đại
                </h3>
              </div>

              <div className="about-divider-ornament" aria-hidden="true">
                <span className="ornament-line" />
                <span className="ornament-diamond">❖</span>
                <span className="ornament-line" />
              </div>

              <div className="about-article-content">
                <p className="about-p with-dropcap">
                  Trong nhịp sống hiện đại vội vã, những món đồ chơi dân gian như tò he tưởng chừng chỉ còn nằm lại trong ký ức tuổi thơ hay qua những trang sách, thước phim. Mấy ai trong chúng ta từng được tự tay nhào bột, pha màu hay lắng nghe ngọn nguồn câu chuyện đằng sau từng hình dáng dân gian mà nghề truyền thống này đang nỗ lực gìn giữ?
                </p>
                <p className="about-p">
                  <strong>Tò He Ngựa Hé</strong> ra đời như một khoảng dừng chậm rãi, nơi bạn không chỉ được chiêm ngưỡng hay lắng nghe, mà còn trực tiếp <em>“chạm và cảm”</em>, tự tay tạo nên di sản cho riêng mình.
                </p>
                <p className="about-p">
                  Lấy cảm hứng từ hình tượng chú ngựa tò he dân gian, sứ giả nối liền quá khứ và hiện tại, workshop mang đến hành trình văn hoá sống động, giúp người trẻ tìm lại niềm vui mộc mạc và sự kết nối bền chặt với cội nguồn.
                </p>
              </div>

              {/* Dải liễn thư pháp (Calligraphic Scroll) */}
              <div className="about-calligraphy-scroll">
                <span className="scroll-quote-mark left">“</span>
                <span className="scroll-quote-text">Một tiếng ngựa hí - Hé chuyện Việt xưa.</span>
                <span className="scroll-quote-mark right">”</span>
                <div className="scroll-seal-stamp" title="Triện ấn Di Sản">
                  <span>Di Sản</span>
                </div>
              </div>
            </div>
          </div>


        </div>
      </section>

      {/* Features Grid & Mobile Multitask Carousel - Hành Trình 4 Bước Trải Nghiệm */}
      <section id="features" className="landing-section" style={{ paddingBottom: '1rem' }}>
        <div className="section-header" style={{ marginBottom: '2.5rem' }}>
          <span className="section-badge">Hành trình trải nghiệm</span>
          <h2 className="section-title">Hành Trình 4 Bước Trải Nghiệm Trọn Vẹn</h2>
          <div className="section-divider-ornament" aria-hidden="true">
            <span className="ornament-line" />
            <span className="ornament-diamond">❖</span>
            <span className="ornament-line" />
          </div>
          <p className="section-desc">
            Lấy cảm hứng từ hình tượng chú ngựa tò he dân gian - sứ giả nối liền quá khứ và hiện tại.
          </p>
        </div>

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
            {/* Phase 1: Trầm Tích */}
            <div 
              className={`feature-card phase-card ${activeFeatureIdx === 0 ? 'is-active' : ''}`}
              onClick={() => {
                if (hasMouseDraggedRef.current) return;
                scrollToFeatureIndex(0);
              }}
            >
              <div className="phase-card-media">
                <picture>
                  <source srcSet="/phases/phase-1-tram-tich.webp" type="image/webp" />
                  <img 
                    src="/phases/phase-1-tram-tich.jpg" 
                    alt="Trầm Tích - Nghe chuyện tò he" 
                    className="phase-card-img" 
                    width="212"
                    height="212"
                    loading="lazy" 
                    decoding="async"
                  />
                </picture>
              </div>
              <div className="phase-card-body">
                <div className="phase-card-meta">
                  <span className="phase-step-badge">Phase 01</span>
                </div>
                <div className="phase-card-title-group">
                  <h3 className="phase-card-title">Trầm Tích</h3>
                  <span className="phase-card-tagline">Nghe chuyện tò he</span>
                </div>
                <p className="phase-card-desc">
                  Đón khách thưởng trà, lắng nghe nghệ nhân "mở hộp ký ức" kể về nguồn gốc và giải mã ý nghĩa các hình tượng tò he cổ truyền.
                </p>
              </div>
            </div>

            {/* Phase 2: Khởi Sắc */}
            <div 
              className={`feature-card phase-card ${activeFeatureIdx === 1 ? 'is-active' : ''}`}
              onClick={() => {
                if (hasMouseDraggedRef.current) return;
                scrollToFeatureIndex(1);
              }}
            >
              <div className="phase-card-media">
                <picture>
                  <source srcSet="/phases/phase-2-khoi-sac.webp" type="image/webp" />
                  <img 
                    src="/phases/phase-2-khoi-sac.jpg" 
                    alt="Khởi Sắc - Ngắm nghề thành hình" 
                    className="phase-card-img" 
                    width="212"
                    height="212"
                    loading="lazy" 
                    decoding="async"
                  />
                </picture>
              </div>
              <div className="phase-card-body">
                <div className="phase-card-meta">
                  <span className="phase-step-badge">Phase 02</span>
                </div>
                <div className="phase-card-title-group">
                  <h3 className="phase-card-title">Khởi Sắc</h3>
                  <span className="phase-card-tagline">Ngắm nghề thành hình</span>
                </div>
                <p className="phase-card-desc">
                  Khám phá bí mật của bột gạo, cách phối màu tự nhiên và tận mắt chiêm ngưỡng nghệ nhân thị phạm kỹ thuật nặn tò he điêu luyện.
                </p>
              </div>
            </div>

            {/* Phase 3: Tạc Hình */}
            <div 
              className={`feature-card phase-card ${activeFeatureIdx === 2 ? 'is-active' : ''}`}
              onClick={() => {
                if (hasMouseDraggedRef.current) return;
                scrollToFeatureIndex(2);
              }}
            >
              <div className="phase-card-media">
                <picture>
                  <source srcSet="/phases/phase-3-tac-hinh.webp" type="image/webp" />
                  <img 
                    src="/phases/phase-3-tac-hinh.jpg" 
                    alt="Tạc Hình - Tự tay tạo hình" 
                    className="phase-card-img" 
                    width="212"
                    height="212"
                    loading="lazy" 
                    decoding="async"
                  />
                </picture>
              </div>
              <div className="phase-card-body">
                <div className="phase-card-meta">
                  <span className="phase-step-badge">Phase 03</span>
                </div>
                <div className="phase-card-title-group">
                  <h3 className="phase-card-title">Tạc Hình</h3>
                  <span className="phase-card-tagline">Tự tay tạo hình</span>
                </div>
                <p className="phase-card-desc">
                  Trực tiếp cầm bột, chọn màu và tự tay thả hồn tạo nên tác phẩm tò he mang đậm dấu ấn cá nhân dưới sự hướng dẫn tỉ mỉ của nghệ nhân.
                </p>
              </div>
            </div>

            {/* Phase 4: Trưng Tích */}
            <div 
              className={`feature-card phase-card ${activeFeatureIdx === 3 ? 'is-active' : ''}`}
              onClick={() => {
                if (hasMouseDraggedRef.current) return;
                scrollToFeatureIndex(3);
              }}
            >
              <div className="phase-card-media">
                <picture>
                  <source srcSet="/phases/phase-4-trung-tich.webp" type="image/webp" />
                  <img 
                    src="/phases/phase-4-trung-tich.jpg" 
                    alt="Trưng Tích - Khoe sắc tò he" 
                    className="phase-card-img" 
                    width="212"
                    height="212"
                    loading="lazy" 
                    decoding="async"
                  />
                </picture>
              </div>
              <div className="phase-card-body">
                <div className="phase-card-meta">
                  <span className="phase-step-badge">Phase 04</span>
                </div>
                <div className="phase-card-title-group">
                  <h3 className="phase-card-title">Trưng Tích</h3>
                  <span className="phase-card-tagline">Khoe sắc tò he</span>
                </div>
                <p className="phase-card-desc">
                  Cùng nhau hội tụ thành một "phiên chợ tò he" thu nhỏ, viết nên câu chuyện cho tác phẩm, tham gia mini game Khai Hội nhận giải thưởng và gói tác phẩm cẩn thận mang về.
                </p>
              </div>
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
                  aria-label={`Bước ${idx + 1}`}
                  className={`swipe-dot ${activeFeatureIdx === idx ? 'active' : ''}`}
                  onClick={() => scrollToFeatureIndex(idx)}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Story Section - Khi Tiếng Vó Ngựa Đánh Thức Ký Ức Xưa */}
      <section id="story" className="landing-section story-section">
        <div className="section-header">
          <span className="section-badge">Câu chuyện di sản</span>
          <h2 className="section-title">Khi Tiếng Vó Ngựa Đánh Thức Ký Ức Xưa</h2>
          <div className="section-divider-ornament" aria-hidden="true">
            <span className="ornament-line" />
            <span className="ornament-diamond">❖</span>
            <span className="ornament-line" />
          </div>
          <p className="section-desc">
            “Một tiếng ngựa hí - Hé chuyện Việt xưa.”
          </p>
        </div>

        <div className="story-container">
          <div className="story-card">
            {/* Họa tiết góc cổ phong */}
            <div className="card-traditional-corner top-left" aria-hidden="true" />
            <div className="card-traditional-corner top-right" aria-hidden="true" />
            <div className="card-traditional-corner bottom-left" aria-hidden="true" />
            <div className="card-traditional-corner bottom-right" aria-hidden="true" />

            <div className="story-grid">
              <div className="story-media-col">
                <div className="story-mascot-wrapper">
                  <picture>
                    <source srcSet="/to-he-mascot-green.webp" type="image/webp" />
                    <img 
                      src="/to-he-mascot-green.png" 
                      alt="Linh vật Tò He Ngựa Hé" 
                      className="story-mascot-img"
                      width="350"
                      height="508"
                      loading="lazy"
                      decoding="async"
                    />
                  </picture>
                </div>
              </div>

              <div className="story-text-col">
                <p className="story-p-lead with-dropcap">
                  Thuở nhỏ, tò he là cả một khoảng trời kỳ diệu mỗi lần theo mẹ dạo chợ quê hay hội làng. Nhưng lớn lên, giữa nhịp sống hiện đại hối hả, khoảng cách giữa người trẻ và các giá trị thủ công truyền thống cứ ngày một dài thêm.
                </p>

                <blockquote className="story-quote-card">
                  <div className="story-quote-icon">“</div>
                  <p className="story-quote-text">
                    Chúng mình tin rằng: Di sản không chỉ nằm yên trong tủ kính bảo tàng. Di sản chỉ thực sự sống khi nó tiếp tục được tiếp nối và hiện diện trong đời sống hôm nay.
                  </p>
                </blockquote>

                <p className="story-p">
                  <strong>“Một tiếng ngựa hí - Hé chuyện Việt xưa”</strong>. Hình tượng chú ngựa tò he với đôi bờ mây cuộn, sắc màu rực rỡ cất tiếng hí như một lời gọi đáp nhẹ nhàng từ quá khứ, đánh thức những giá trị dân gian đang ngủ yên.
                </p>

                <p className="story-p">
                  Đến với workshop <strong>Tò He Ngựa Hé</strong>, bạn không chỉ là một người quan sát bên ngoài, mà chính bạn sẽ là người tiếp nối dòng chảy văn hóa ấy, để bảo tồn và gìn giữ những giá trị đẹp đẽ của nghề thủ công tò he hàng trăm năm tuổi.
                </p>

                <div className="story-highlight-footer">
                  <div className="story-final-tagline">
                    <span>Suy cho cùng: <strong>"Di sản không ở đâu xa, di sản nằm trong tay ta."</strong></span>
                  </div>
                  <a 
                    href="#register" 
                    onClick={(e) => {
                      e.preventDefault();
                      if (isTicketClosed) {
                        scrollToSection(e, 'plans');
                        return;
                      }
                      if (onGoRegister) {
                        onGoRegister(selectedPlanId);
                      } else {
                        scrollToSection(e, 'register-cta');
                      }
                    }} 
                    className={`btn-hero-primary story-cta-btn ${isTicketClosed ? 'is-closed' : ''}`}
                    aria-disabled={isTicketClosed}
                    title={isTicketClosed ? 'Sự kiện chưa đến thời điểm mở bán vé' : 'Tham gia cùng chúng mình'}
                  >
                    <span>{isTicketClosed ? 'Chưa mở bán' : 'Tham gia cùng chúng mình'}</span>
                    {!isTicketClosed && <ArrowRight size={17} />}
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Artisan Section - Giới thiệu Nghệ nhân đặc biệt (...) */}
      <section id="artisan" className="landing-section artisan-section">
        <div className="section-header">
          <span className="section-badge">Khách Mời Đặc Biệt</span>
          <h2 className="section-title">
            Bậc Thầy Ẩn Danh...
          </h2>
          <div className="section-divider-ornament" aria-hidden="true">
            <span className="ornament-line" />
            <span className="ornament-diamond">❖</span>
            <span className="ornament-line" />
          </div>
          <p className="section-desc">
            Ba thập kỷ nặn hồn di sản làng Xuân La • Danh tính xin giấu lại, để tác phẩm tự cất lời tại workshop!
          </p>
        </div>

        <div className="artisan-container artisan-minimal-container">
          <div className="artisan-avatar-mockup-wrapper">
            <div className="artisan-mockup-frame">
              <svg 
                viewBox="0 0 128 128" 
                className="artisan-blank-avatar-svg"
                aria-label="Hình avatar trống nghệ nhân"
                role="img"
              >
                <defs>
                  <clipPath id="artisan-ava-clip">
                    <circle cx="64" cy="64" r="64" />
                  </clipPath>
                </defs>
                <g clipPath="url(#artisan-ava-clip)">
                  <circle cx="64" cy="64" r="64" className="blank-ava-bg" />
                  <circle cx="64" cy="45" r="22" className="blank-ava-head" />
                  <path 
                    d="M64 74c-26 0-46 16-52 46v16h104v-16c-6-30-26-46-52-46z" 
                    className="blank-ava-body" 
                  />
                </g>
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* Plans Section */}
      <section id="plans" className="landing-section">
        <div className="section-header">
          <span className="section-badge">Bảng giá & Dịch vụ</span>
          <h2 className="section-title">Các Gói Trải Nghiệm Workshop</h2>
          <div className="section-divider-ornament" aria-hidden="true">
            <span className="ornament-line" />
            <span className="ornament-diamond">❖</span>
            <span className="ornament-line" />
          </div>
          <p className="section-desc">
            Chọn gói trải nghiệm phù hợp với số lượng thành viên và nhu cầu của bạn.
          </p>
        </div>

        {loadingPlans && plans.length === 0 ? (
          <div style={{ minHeight: '320px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem', color: 'var(--text-muted)' }}>
            <div className="status-dot" style={{ width: 22, height: 22, border: '3px solid var(--accent-gold)', borderTopColor: 'transparent', borderRadius: 'var(--radius-circle, 50%)', animation: 'spin 0.8s linear infinite' }} />
            <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)' }}>Đang kết nối hệ thống và tải danh sách vé...</p>
          </div>
        ) : plans.length === 0 ? (
          <div
            style={{
              maxWidth: '620px',
              margin: '1.5rem auto 2.5rem',
              padding: '2.5rem 1.5rem',
              textAlign: 'center',
              background: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: 'var(--radius-modal, 20px)',
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.12)'
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: 'var(--radius-circle, 50%)',
                background: 'rgba(217, 119, 6, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1.25rem',
                color: 'var(--accent-gold)'
              }}
            >
              <Clock size={32} />
            </div>
            <h3
              style={{
                fontSize: '1.25rem',
                fontWeight: '700',
                color: 'var(--text-main)',
                margin: 0,
                lineHeight: 1.5
              }}
            >
              Sự kiện chưa đến thời điểm mở bán vé
            </h3>
          </div>
        ) : (
          <div className="features-carousel-container plans-carousel-container">
            {/* Nút lướt sang trái < */}
            {hasPlansOverflow && (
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
            )}

            <div 
              className={`features-grid plans-grid ${displayCards.length === 1 ? 'single-plan' : ''} ${hasPlansOverflow ? 'has-overflow' : 'no-overflow'}`}
              ref={plansGridRef}
              style={{ '--plan-count': displayCards.length || 3 }}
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
              {displayCards.map((cardItem, index) => {
                const isRegularGroup = cardItem.type === 'regular_group';
                const plan = cardItem.plan;
                if (!plan) return null;

                const isFeatured = cardItem.isFeatured || index === 1;
                const isSelected = isRegularGroup 
                  ? (cardItem.subPlans?.some(sp => sp.id === selectedPlanId))
                  : (plan.id === selectedPlanId);
                const isActive = activePlanIdx === index;
                const isPremium = (plan.name || '').toLowerCase().includes('premium');
                const descLines = parsePlanDescLines(plan.description, plan);

                return (
                  <div 
                    key={cardItem.id} 
                    className={`feature-card plan-card ${isFeatured ? 'featured' : ''} ${isSelected ? 'selected' : ''} ${isActive ? 'is-active' : ''}`}
                    onClick={() => {
                      if (hasMouseDraggedRef.current) return;
                      scrollToPlanIndex(index);
                    }}
                  >
                    {isFeatured && <div className="plan-ribbon">{cardItem.badge || 'Phổ Biến Nhất'}</div>}

                    {/* Khối thông tin định danh & Đặt vé */}
                    <div className="plan-card-primary">
                      <h3>{isRegularGroup ? 'Gói Regular' : plan.name}</h3>

                      {/* Bộ chuyển đổi phân loại hoặc Nhãn định danh gói */}
                      {isRegularGroup ? (
                        <div className="plan-subgroup-tabs-container" onClick={(e) => e.stopPropagation()}>
                          <div className="subgroup-tabs-header">
                            <span className="subgroup-tabs-title">Số lượng tham gia:</span>
                            <span className="subgroup-tabs-active-hint">
                              {plan.people === 1 ? '1 người' : plan.people === 2 ? '2 người' : '3 người'}
                            </span>
                          </div>
                          <div className="plan-subgroup-selector" role="tablist">
                            {cardItem.subPlans.map((sub) => {
                              const isSubSelected = sub.id === selectedRegularSubId;
                              let subLabel = 'Đơn';
                              if (sub.people === 2 || (sub.name || '').toLowerCase().includes('couple')) {
                                subLabel = 'Cặp Đôi';
                              } else if (sub.people === 3 || (sub.name || '').toLowerCase().includes('group')) {
                                subLabel = 'Nhóm 3';
                              }
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  role="tab"
                                  aria-selected={isSubSelected}
                                  className={`subgroup-pill ${isSubSelected ? 'active' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedRegularSubId(sub.id);
                                    if (isSelected) {
                                      setSelectedPlanId(sub.id);
                                    }
                                  }}
                                >
                                  {subLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="plan-type-badge-container">
                          <div className="type-badge-header">
                            <span>Phân loại vé:</span>
                          </div>
                          <div className="plan-type-badge-wrapper">
                            <span className="plan-type-badge">
                              {Number(plan.people) === 1
                                ? 'Cá Nhân (1 Người)'
                                : Number(plan.people) === 2
                                ? 'Cặp Đôi (2 Người)'
                                : Number(plan.people) >= 3
                                ? `Nhóm (${plan.people} Người)`
                                : isPremium
                                ? 'Trải Nghiệm VIP'
                                : (cardItem.badge || 'Cá Nhân (1 Người)')}
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="plan-price-wrapper">
                        <span className="plan-price">{Number(plan.price).toLocaleString('vi-VN')}</span>
                        <span className="plan-unit">VNĐ</span>
                      </div>

                      {plan.remaining !== undefined && plan.remaining !== null && Number(plan.remaining) <= 0 && (
                        <div className="plan-remaining-badge-wrap" style={{ margin: '0.6rem 0 0.8rem', textAlign: 'center' }}>
                          <span style={{ display: 'inline-block', padding: '0.25rem 0.75rem', borderRadius: '20px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#ef4444', fontSize: '0.8rem', fontWeight: '700' }}>
                            Đã hết chỗ (Sold Out)
                          </span>
                        </div>
                      )}

                      <button 
                        type="button"
                        className={`btn-select-plan ${Number(plan.remaining) <= 0 ? 'disabled' : ''}`}
                        disabled={Number(plan.remaining) <= 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (plan.remaining === undefined || plan.remaining === null || Number(plan.remaining) > 0) {
                            handleSelectPlan(plan.id);
                          }
                        }}
                      >
                        <span>{Number(plan.remaining) <= 0 ? 'Đã hết vé' : isSelected ? 'Đã chọn' : 'Chọn gói'}</span>
                        {(!plan.remaining || Number(plan.remaining) > 0) && <ArrowRight size={16} className="btn-icon-arrow" />}
                      </button>
                    </div>

                    {/* Khối danh sách quyền lợi & tiện ích */}
                    <div className="plan-card-perks">
                      <div className="plan-divider" />

                      <ul className="plan-benefits">
                        <li className="plan-benefit-item">
                          <Check size={18} className="benefit-check" />
                          <span>Dành cho: <strong>{plan.people || 1} người</strong></span>
                        </li>
                        {((plan.drink === undefined || plan.drink === null) || Number(plan.drink) > 0) && (
                          <li className="plan-benefit-item">
                            <Check size={18} className="benefit-check" />
                            <span>Tặng kèm: <strong>{isPremium ? '1 ly nước theo menu' : `${Number(plan.drink) || 1} phần nước uống`}</strong></span>
                          </li>
                        )}
                        {((plan.tohe === undefined || plan.tohe === null) || Number(plan.tohe) > 0) && (
                          <li className="plan-benefit-item">
                            <Check size={18} className="benefit-check" />
                            <span>Mang về: <strong>{Number(plan.tohe) || 1} tác phẩm tò he</strong></span>
                          </li>
                        )}
                        <li className="plan-benefit-item">
                          <Check size={18} className="benefit-check" />
                          <span>Nghệ nhân hướng dẫn kèm cặp tận tay</span>
                        </li>
                      </ul>

                      <div className="plan-divider" />

                      <ul className="plan-desc-list">
                        {descLines.map((line, lIdx) => {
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
                  </div>
                );
              })}
            </div>

            {/* Nút lướt sang phải > */}
            {hasPlansOverflow && (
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
            )}

            {/* Mobile Swipe Indicators & Hints */}
            {hasPlansOverflow && displayCards.length > 1 && (
              <div className="mobile-features-controls" style={{ marginTop: '0.75rem', flexDirection: 'column', gap: '0.6rem' }}>
                <div className="swipe-dots">
                  {displayCards.map((c, idx) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-label={`Gói ${idx + 1}`}
                      className={`swipe-dot ${activePlanIdx === idx ? 'active' : ''}`}
                      onClick={() => scrollToPlanIndex(idx)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Registration CTA Section */}
      <section id="register-cta" className="landing-section register-cta-section" style={{ borderTop: '1px solid var(--card-border)', paddingBottom: '3.5rem' }}>
        <div className="section-header">
          <span className="section-badge">Khởi đầu hành trình</span>
          <h2 className="section-title">Sẵn Sàng Nặn Lên Những Con Tò He Của Riêng Bạn?</h2>
          <div className="section-divider-ornament" aria-hidden="true">
            <span className="ornament-line" />
            <span className="ornament-diamond">❖</span>
            <span className="ornament-line" />
          </div>
          <p className="section-desc">
            Số lượng vé có hạn, nhanh tay đặt ngay để được tận tay nặn lên những con tò he độc đáo của riêng bạn
          </p>
        </div>

        <div className="register-cta-card">
          <div className="card-traditional-corner top-left" aria-hidden="true" />
          <div className="card-traditional-corner top-right" aria-hidden="true" />
          <div className="card-traditional-corner bottom-left" aria-hidden="true" />
          <div className="card-traditional-corner bottom-right" aria-hidden="true" />

          <div className="register-cta-content">
            <div className="register-cta-info">
              <h3 className="register-cta-heading">
                {isTicketClosed ? 'Sự kiện chưa mở bán vé' : 'Đặt chỗ trực tuyến ngay'}
              </h3>
              <p className="register-cta-subtext">
                {isTicketClosed
                  ? 'Hiện chưa có gói vé nào được mở bán. Vui lòng theo dõi các thông báo mới nhất từ ban tổ chức.'
                  : 'Chọn gói trải nghiệm phù hợp để nhận vé và giữ chỗ tham gia workshop ngay hôm nay.'}
              </p>
              <div className="register-cta-badges">
                <div className="cta-badge-item">
                  <CheckCircle2 size={16} className="cta-badge-icon" />
                  <span>Nghệ nhân hướng dẫn kèm cặp tận tay</span>
                </div>
                <div className="cta-badge-item">
                  <CheckCircle2 size={16} className="cta-badge-icon" />
                  <span>Bao gồm đầy đủ nguyên liệu & đồ uống</span>
                </div>
                <div className="cta-badge-item">
                  <CheckCircle2 size={16} className="cta-badge-icon" />
                  <span>Tự tay nặn & mang tác phẩm về</span>
                </div>
              </div>
            </div>

            <div className="register-cta-action">
              <button
                type="button"
                disabled={isTicketClosed}
                onClick={() => {
                  if (isTicketClosed) return;
                  onGoRegister && onGoRegister(selectedPlanId);
                }}
                className={`btn-hero-primary register-cta-btn ${isTicketClosed ? 'is-closed' : ''}`}
                title={isTicketClosed ? 'Sự kiện chưa đến thời điểm mở bán vé' : 'Đăng ký tham gia ngay'}
              >
                <span>{isTicketClosed ? 'Chưa mở bán' : 'Đăng ký tham gia ngay'}</span>
                {!isTicketClosed && <ArrowRight size={18} />}
              </button>
            </div>
          </div>
        </div>
      </section>

      </main>

      {/* Footer */}
      <footer id="contact" className="landing-footer">
        <div className="footer-inner-4col">
          <div className="footer-col">
            <div className="landing-brand" style={{ marginBottom: '0.45rem', cursor: 'pointer' }} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
              <picture>
                <source srcSet="/to-he-title-horizontal.webp" type="image/webp" />
                <img 
                  src="/to-he-title-horizontal.png" 
                  alt="Tò He Ngựa Hé" 
                  className="landing-brand-typo landing-brand-typo-footer"
                  width="220"
                  height="42"
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
            <p>
              Workshop nặn tò he lấy cảm hứng từ di sản văn hóa Việt. <em>"Một tiếng ngựa hí - Hé chuyện Việt xưa"</em>. Di sản không ở đâu xa, di sản nằm trong tay ta.
            </p>
            <div className="footer-lead-contacts">
              <div className="footer-lead-item">
                <span className="lead-role">Địa điểm:</span>{' '}
                <span className="lead-name">Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội</span>
              </div>
              <div className="footer-lead-item">
                <span className="lead-role">Trưởng Ban Tổ chức:</span>{' '}
                <a href="tel:0349081365" className="lead-phone">0349081365</a>{' '}
                <span className="lead-name">(Ms. Trần Oanh)</span>
              </div>
              <div className="footer-lead-item">
                <span className="lead-role">Trưởng Ban Truyền thông:</span>{' '}
                <a href="tel:0393029010" className="lead-phone">0393029010</a>{' '}
                <span className="lead-name">(Ms. Mai Trang)</span>
              </div>
            </div>
          </div>

          <div className="footer-col footer-col-social">
            <h4>Liên hệ & Kênh truyền thông</h4>
            <div className="social-pill-list">
              <a 
                href="https://facebook.com/tohenguahe" 
                target="_blank" 
                rel="noopener noreferrer"
                className="social-pill-item facebook"
                title="Theo dõi Facebook: Tò He Ngựa Hé"
                aria-label="Trang Fanpage Facebook Tò He Ngựa Hé"
              >
                <span className="social-pill-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                  </svg>
                </span>
                <span className="social-pill-name">Tò He Ngựa Hé</span>
              </a>

              <a 
                href="https://www.tiktok.com/@tohenguahe" 
                target="_blank" 
                rel="noopener noreferrer"
                className="social-pill-item tiktok"
                title="Theo dõi TikTok: @tohenguahe"
                aria-label="Kênh TikTok chính thức @tohenguahe"
              >
                <span className="social-pill-icon">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
                  </svg>
                </span>
                <span className="social-pill-name">@tohenguahe</span>
              </a>

              <a 
                href="https://www.threads.net/@_tohenguahe_" 
                target="_blank" 
                rel="noopener noreferrer"
                className="social-pill-item threads"
                title="Theo dõi Threads: @_tohenguahe_"
                aria-label="Kênh mạng xã hội Threads @_tohenguahe_"
              >
                <span className="social-pill-icon">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543 1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735.798.361 1.348 1.204 1.348 2.47 0 3.387-3.907 5.232-7.22 5.232-4.885 0-8.077-3.207-8.077-8.424 0-6.392 4.223-10.487 9.9-10.487 3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0 6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066 4.878 0 9.809-2.846 9.809-7.716 0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453 0-1.483 1.822-1.934 3.606-1.934.678 0 1.34.045 1.927.173-.422 1.927-1.671 3.215-3.508 3.214Z"/>
                  </svg>
                </span>
                <span className="social-pill-name">@_tohenguahe_</span>
              </a>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <div>© 2026 Tò He Ngựa Hé. Bản quyền thuộc về dự án.</div>
        </div>
      </footer>

      {/* Popup Modal Tra Cứu Thông Tin */}
      <LookupModal
        isOpen={showLookupModal}
        onClose={() => setShowLookupModal(false)}
        onLookupSuccess={({ phone, groupId, data }) => {
          setShowLookupModal(false);
          if (onGoLookup) {
            onGoLookup();
          } else {
            window.location.href = '/lookup';
          }
        }}
      />
    </div>
  );
}