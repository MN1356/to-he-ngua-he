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

  // Let the initial loading animation play through its full sequence (~2.3s)
  useEffect(() => {
    const initialLoader = document.getElementById('initial-loader');
    if (initialLoader) {
      const caption = initialLoader.querySelector('.loader-caption');
      
      const finishTimer = setTimeout(() => {
        if (caption) {
          caption.textContent = '✨ Sẵn sàng trải nghiệm!';
          caption.style.color = 'var(--primary, #a82518)';
          caption.style.fontWeight = '600';
        }
      }, 1800);

      const fadeTimer = setTimeout(() => {
        initialLoader.classList.add('loader-fade-out');
        setTimeout(() => {
          if (initialLoader.parentNode) {
            initialLoader.parentNode.removeChild(initialLoader);
          }
        }, 650);
      }, 2300);

      return () => {
        clearTimeout(finishTimer);
        clearTimeout(fadeTimer);
      };
    }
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
