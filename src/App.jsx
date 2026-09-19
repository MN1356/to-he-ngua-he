import React, { useState, useEffect, lazy, Suspense } from 'react';
import LandingPage from './components/LandingPage';
import LoadingScreen from './components/LoadingScreen';
import './index.css';

const AdminPage = lazy(() => import('./AdminPage'));

// Helper kiểm tra đường dẫn hiện tại có phải là trang admin hay không
const checkIsAdminRoute = () => {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return path.startsWith('/admin') || hash.startsWith('#admin');
};

export default function App() {
  const [isAdmin, setIsAdmin] = useState(checkIsAdminRoute);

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
      setIsAdmin(checkIsAdminRoute());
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
    setIsAdmin(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToHome = () => {
    window.history.pushState(null, '', '/');
    setIsAdmin(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Trang Admin riêng biệt (AdminPage.jsx)
  if (isAdmin) {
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

  // Trang Landing Page riêng biệt (LandingPage.jsx)
  return (
    <LandingPage
      onGoAdmin={navigateToAdmin}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
}
