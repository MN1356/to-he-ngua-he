import React, { useState, useEffect, lazy, Suspense } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import LandingPage from './components/LandingPage';
import './index.css';

const Login = lazy(() => import('./Login'));
const DataManager = lazy(() => import('./components/DataManager'));

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('landing'); // 'landing' | 'admin'
  const [showLoginModal, setShowLoginModal] = useState(false);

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

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    // Check current active session
    supabase.auth.getSession()
      .then(({ data: { session } = {} }) => {
        setSession(session);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Error fetching session:', err);
        setLoading(false);
      });

    // Listen for auth state changes
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setLoading(false);
    });

    return () => subscription?.unsubscribe?.();
  }, []);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setView('landing');
  };

  if (loading) {
    return (
      <div className="login-wrapper">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', color: '#94a3b8' }}>
          <div className="status-dot" style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} />
          <span>Đang kết nối hệ thống...</span>
        </div>
      </div>
    );
  }

  // 1. Màn hình Quản trị viên (Admin Dashboard)
  if (view === 'admin') {
    if (!session?.user) {
      return (
        <main className="login-wrapper">
          <Suspense fallback={
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', color: 'var(--accent-gold)' }}>
              <div className="status-dot" style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} />
              <span>Đang mở trang đăng nhập...</span>
            </div>
          }>
            <Login
              onSuccess={() => setView('admin')}
              onBack={() => setView('landing')}
            />
          </Suspense>
        </main>
      );
    }

    return (
      <main>
        <Suspense fallback={
          <div className="login-wrapper">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', color: 'var(--accent-gold)' }}>
              <div className="status-dot" style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} />
              <span>Đang tải hệ thống quản trị...</span>
            </div>
          </div>
        }>
          <DataManager
            user={session.user}
            onSignOut={handleSignOut}
            onGoHome={() => setView('landing')}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        </Suspense>
      </main>
    );
  }

  // 2. Màn hình Landing Page (Mặc định cho khách tham quan & khách hàng)
  return (
    <>
      <LandingPage
        session={session}
        onOpenLogin={() => setShowLoginModal(true)}
        onGoToDashboard={() => setView('admin')}
        onSignOut={handleSignOut}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {/* Modal Đăng nhập Admin */}
      {showLoginModal && (
        <div 
          className="admin-login-modal-overlay"
          onClick={() => setShowLoginModal(false)}
        >
          <div 
            className="admin-login-modal-content"
            onClick={(e) => e.stopPropagation()}
          >
            {!isSupabaseConfigured ? (
              <div className="login-container" style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => setShowLoginModal(false)}
                  className="admin-modal-close-btn"
                  title="Đóng"
                >
                  ✕
                </button>
                <div style={{ textAlign: 'center' }}>
                  <h3 style={{ color: '#ef4444', marginBottom: '0.75rem', fontSize: '1.25rem' }}>
                    ⚠️ Chưa cấu hình Supabase
                  </h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: '1.6', marginBottom: '1rem' }}>
                    Để đăng nhập vào trang quản trị, vui lòng tạo file <code>.env</code> trong thư mục dự án với thông tin kết nối Supabase:
                  </p>
                  <pre style={{
                    background: 'rgba(0,0,0,0.3)',
                    padding: '0.85rem',
                    borderRadius: '8px',
                    textAlign: 'left',
                    fontSize: '0.8rem',
                    border: '1px solid rgba(255,255,255,0.1)',
                    overflowX: 'auto',
                    color: '#e2e8f0'
                  }}>
{`VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key`}
                  </pre>
                </div>
              </div>
            ) : (
              <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--accent-gold)' }}>Đang tải form đăng nhập...</div>}>
                <Login
                  onSuccess={() => {
                    setShowLoginModal(false);
                    setView('admin');
                  }}
                  onClose={() => setShowLoginModal(false)}
                  onBack={() => setShowLoginModal(false)}
                />
              </Suspense>
            )}
          </div>
        </div>
      )}
    </>
  );
}
