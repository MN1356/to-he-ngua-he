import React, { useState, useEffect } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import Login from './Login';
import DataManager from './components/DataManager';
import './index.css';

export default function AdminPage({ onGoHome, theme = 'dark', onToggleTheme }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    // Check active session
    supabase.auth.getSession()
      .then(({ data: { session } = {} }) => {
        setSession(session);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Lỗi khi lấy phiên đăng nhập:', err);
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
    if (onGoHome) onGoHome();
  };

  if (loading) {
    return (
      <main className="login-wrapper">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', color: '#94a3b8' }}>
          <div className="status-dot" style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} />
          <span>Đang kết nối hệ thống quản trị...</span>
        </div>
      </main>
    );
  }

  // Nếu chưa đăng nhập: Hiển thị trang đăng nhập quản trị viên
  if (!session?.user) {
    return (
      <main className="login-wrapper">
        {!isSupabaseConfigured ? (
          <div className="login-container" style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={onGoHome}
              className="admin-modal-close-btn"
              title="Về trang chủ"
            >
              ✕
            </button>
            <div style={{ textAlign: 'center' }}>
              <h3 style={{ color: '#ef4444', marginBottom: '0.75rem', fontSize: '1.25rem' }}>
                ⚠️ Chưa cấu hình Supabase
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: '1.6', marginBottom: '1rem' }}>
                Để đăng nhập vào trang quản trị, vui lòng cấu hình thông tin Supabase trong file <code>.env</code>:
              </p>
              <pre style={{
                background: 'rgba(0,0,0,0.3)',
                padding: '0.85rem',
                borderRadius: '8px',
                textAlign: 'left',
                fontSize: '0.8rem',
                border: '1px solid rgba(255,255,255,0.1)',
                overflowX: 'auto',
                color: '#e2e8f0',
                marginBottom: '1.5rem'
              }}>
{`VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key`}
              </pre>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onGoHome}
                style={{ width: '100%', padding: '0.75rem' }}
              >
                Quay về Trang Chủ
              </button>
            </div>
          </div>
        ) : (
          <Login
            onSuccess={(userSession) => {
              if (userSession) setSession(userSession);
            }}
            onBack={onGoHome}
          />
        )}
      </main>
    );
  }

  // Đã đăng nhập: Hiển thị bảng điều khiển quản trị (DataManager Dashboard)
  return (
    <main>
      <DataManager
        user={session.user}
        onSignOut={handleSignOut}
        onGoHome={onGoHome}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />
    </main>
  );
}
