import React, { useState, useEffect, lazy, Suspense } from 'react';
import LandingPage from './components/LandingPage';
import LoadingScreen from './components/LoadingScreen';
import { verifyAndStoreOrderKey } from './utils/drinkOrderService';
import './index.css';

const AdminPage = lazy(() => import('./AdminPage'));
const RegisterPage = lazy(() => import('./RegisterPage'));
const LookupPage = lazy(() => import('./LookupPage'));
const CheckinPage = lazy(() => import('./CheckinPage'));
const DrinkOrderPage = lazy(() => import('./DrinkOrderPage'));

// Route Guard bảo vệ trang Order: Chỉ cho phép truy cập khi quét đúng mã QR bí mật
function OrderGuardRoute({ onGoHome }) {
  const [authorized, setAuthorized] = useState(null);

  useEffect(() => {
    let isMounted = true;
    verifyAndStoreOrderKey().then((isValid) => {
      if (!isMounted) return;
      if (isValid) {
        setAuthorized(true);
      } else {
        setAuthorized(false);
        // Đẩy về Trang Chủ ngay lập tức khi không có mã bí mật
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', '/');
        }
        if (onGoHome) onGoHome();
      }
    });
    return () => {
      isMounted = false;
    };
  }, [onGoHome]);

  if (authorized === null) {
    return <LoadingScreen message="Đang xác thực quyền truy cập gọi nước..." />;
  }

  if (!authorized) {
    return null;
  }

  return <DrinkOrderPage onGoHome={onGoHome} />;
}

// Helper phân tích URL và trả về thông tin route hiện tại
const getRouteInfo = () => {
  if (typeof window === 'undefined') return { route: 'home', planId: '' };
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const searchParams = new URLSearchParams(window.location.search);
  const planId = searchParams.get('plan') || '';

  if (path.startsWith('/admin') || hash.startsWith('#admin')) {
    return { route: 'admin', planId: '' };
  }
  if (
    path.startsWith('/checkin') ||
    hash.startsWith('#checkin') ||
    path.startsWith('/check-in') ||
    hash.startsWith('#check-in')
  ) {
    return { route: 'checkin', planId: '' };
  }
  if (
    path.startsWith('/register') ||
    hash.startsWith('#register') ||
    path.startsWith('/dang-ky') ||
    hash.startsWith('#dang-ky')
  ) {
    return { route: 'register', planId };
  }
  if (
    path.startsWith('/lookup') ||
    hash.startsWith('#lookup') ||
    path.startsWith('/tra-cuu') ||
    hash.startsWith('#tra-cuu')
  ) {
    return { route: 'lookup', planId: '' };
  }
  if (
    path.startsWith('/order') ||
    hash.startsWith('#order') ||
    path.startsWith('/nuoc') ||
    hash.startsWith('#nuoc')
  ) {
    return { route: 'order', planId: '' };
  }
  return { route: 'home', planId: '' };
};

export default function App() {
  const [routeInfo, setRouteInfo] = useState(getRouteInfo);

  // Quản lý màn hình loading / intro:
  // - Lần đầu tiên truy cập: Cho chạy trọn vẹn toàn bộ hoạt ảnh (~2.3s)
  // - Các lần sau / refresh: Đã lưu cờ localStorage('tohe_intro_loaded') -> fade-out nhanh ngay khi app sẵn sàng (~200ms)
  useEffect(() => {
    const initialLoader = document.getElementById('initial-loader');
    if (!initialLoader) return;

    let hasLoadedBefore = false;
    try {
      hasLoadedBefore = localStorage.getItem('tohe_intro_loaded') === 'true';
    } catch (e) {}

    const removeLoader = () => {
      initialLoader.classList.add('loader-fade-out');
      setTimeout(() => {
        if (initialLoader && initialLoader.parentNode) {
          initialLoader.parentNode.removeChild(initialLoader);
        }
      }, hasLoadedBefore ? 380 : 650);
    };

    if (hasLoadedBefore) {
      // Đã từng chạy hoạt ảnh trước đó: chỉ giữ màn hình chốc lát chống chớp nháy rồi fade-out ngay
      const fastTimer = setTimeout(removeLoader, 200);
      return () => clearTimeout(fastTimer);
    }

    // Lần đầu tiên: Cho chạy hết toàn bộ hoạt ảnh và lưu lại cờ vào localStorage
    try {
      localStorage.setItem('tohe_intro_loaded', 'true');
    } catch (e) {}

    const fadeTimer = setTimeout(() => {
      removeLoader();
    }, 2200);

    return () => {
      clearTimeout(fadeTimer);
    };
  }, []);

  // Theme: 'dark' | 'light'
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('tohe_theme') || 'light';
    } catch (e) {
      return 'light';
    }
  });

  useEffect(() => {
    try {
      document.documentElement.setAttribute('data-theme', theme);
      localStorage.setItem('tohe_theme', theme);
    } catch (e) {}
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Lắng nghe thay đổi URL (Back / Forward của trình duyệt hoặc Hash)
  useEffect(() => {
    const handleLocationChange = () => {
      setRouteInfo(getRouteInfo());
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  const navigateToAdmin = () => {
    window.history.pushState(null, '', '/admin');
    setRouteInfo({ route: 'admin', planId: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToHome = () => {
    window.history.pushState(null, '', '/');
    setRouteInfo({ route: 'home', planId: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToRegister = (planId = '') => {
    const targetPlan = typeof planId === 'string' ? planId.trim() : '';
    const url = targetPlan ? `/register?plan=${encodeURIComponent(targetPlan)}` : '/register';
    window.history.pushState(null, '', url);
    setRouteInfo({ route: 'register', planId: targetPlan });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToLookup = (targetUrl = '/lookup') => {
    const url = typeof targetUrl === 'string' && targetUrl.startsWith('/lookup') ? targetUrl : '/lookup';
    window.history.pushState(null, '', url);
    setRouteInfo({ route: 'lookup', planId: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToCheckin = () => {
    window.history.pushState(null, '', '/checkin');
    setRouteInfo({ route: 'checkin', planId: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Trang Check-in Sự Kiện riêng biệt (CheckinPage.jsx)
  if (routeInfo.route === 'checkin') {
    return (
      <Suspense fallback={<LoadingScreen message="Đang khởi tạo trạm điểm danh sự kiện..." />}>
        <CheckinPage
          onGoHome={navigateToHome}
          onGoAdmin={navigateToAdmin}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </Suspense>
    );
  }

  // Trang Admin riêng biệt (AdminPage.jsx)
  if (routeInfo.route === 'admin') {
    return (
      <Suspense fallback={<LoadingScreen message="Đang nặn không gian quản trị..." />}>
        <AdminPage
          onGoHome={navigateToHome}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </Suspense>
    );
  }

  // Trang Đăng Ký riêng biệt (RegisterPage.jsx)
  if (routeInfo.route === 'register') {
    return (
      <Suspense fallback={<LoadingScreen message="Đang mở không gian đăng ký..." />}>
        <RegisterPage
          onGoHome={navigateToHome}
          onGoLookup={navigateToLookup}
          selectedPlanId={routeInfo.planId}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </Suspense>
    );
  }

  // Trang Tra Cứu riêng biệt (LookupPage.jsx)
  if (routeInfo.route === 'lookup') {
    return (
      <Suspense fallback={<LoadingScreen message="Đang mở cổng tra cứu thông tin..." />}>
        <LookupPage
          onGoHome={navigateToHome}
          onGoRegister={navigateToRegister}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </Suspense>
    );
  }

  // Trang Order Nước riêng biệt kèm Route Guard bảo mật (DrinkOrderPage.jsx)
  if (routeInfo.route === 'order') {
    return (
      <Suspense fallback={<LoadingScreen message="Đang mở không gian gọi nước..." />}>
        <OrderGuardRoute onGoHome={navigateToHome} />
      </Suspense>
    );
  }

  // Trang Landing Page riêng biệt (LandingPage.jsx)
  return (
    <LandingPage
      onGoAdmin={navigateToAdmin}
      onGoRegister={navigateToRegister}
      onGoLookup={navigateToLookup}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
}
