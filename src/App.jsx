import React, { useState, useEffect, lazy, Suspense } from 'react';
import LandingPage from './components/LandingPage';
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

  // Theme: 'dark' | 'light'
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('tohe_theme') || 'dark';
    } catch (e) {
      return 'dark';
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
      <Suspense fallback={
        <div className="login-wrapper">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', color: 'var(--accent-gold)' }}>
            <div className="status-dot" style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} />
            <span>Đang tải trang quản trị...</span>
          </div>
        </div>
      }>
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
