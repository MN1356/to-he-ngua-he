import React, { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import Login from './Login';
import DataManager from './components/DataManager';
import './index.css';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check current active session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    // Listen for auth state changes
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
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

  // Nếu chưa đăng nhập: Hiển thị màn hình Login
  if (!session?.user) {
    return (
      <main className="login-wrapper">
        <Login />
      </main>
    );
  }

  // Nếu đã đăng nhập: Hiển thị Admin DataManager quản lý 4 bảng
  return (
    <main>
      <DataManager user={session.user} onSignOut={handleSignOut} />
    </main>
  );
}
