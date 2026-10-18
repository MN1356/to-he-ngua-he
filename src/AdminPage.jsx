import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import Login from './Login';
import AdminSidebar from './components/AdminSidebar';
import AdminDashboard from './components/AdminDashboard';
import LoadingScreen from './components/LoadingScreen';

const AdminCheckin = lazy(() => import('./components/AdminCheckin'));
const DataManager = lazy(() => import('./components/DataManager'));
const AdminDrinkOrders = lazy(() => import('./components/AdminDrinkOrders'));
import {
  Menu,
  Home,
  Sun,
  Moon,
  LogOut,
  LayoutDashboard,
  UserCheck,
  Sliders,
  User
} from 'lucide-react';
import './index.css';

export default function AdminPage({ onGoHome, theme = 'dark', onToggleTheme }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  // Active section: 'dashboard' | 'checkin' | 'edit'
  const [activeSection, setActiveSection] = useState('dashboard');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);

  // Cập nhật tiêu đề trang trên trình duyệt (tab title)
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Quản trị | Workshop Tò He Ngựa Hé';
    return () => {
      document.title = prevTitle || 'Workshop Tò He Ngựa Hé';
    };
  }, []);

  // Đóng dropdown tài khoản khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };
    if (userMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    const isTestLoading = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('test_loading');
    const delay = isTestLoading ? 3500 : 0;

    // Check active session
    supabase.auth.getSession()
      .then(({ data: { session } = {} }) => {
        setTimeout(() => {
          setSession(session);
          setLoading(false);
        }, delay);
      })
      .catch((err) => {
        console.error('Lỗi khi lấy phiên đăng nhập:', err);
        setTimeout(() => {
          setLoading(false);
        }, delay);
      });

    // Listen for auth state changes
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (isTestLoading) {
        setTimeout(() => {
          setSession(session);
          setLoading(false);
        }, delay);
      } else {
        setSession(session);
        setLoading(false);
      }
    });

    return () => subscription?.unsubscribe?.();
  }, []);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    if (onGoHome) onGoHome();
  };

  if (loading) {
    return <LoadingScreen message="Đang kết nối hệ thống quản trị..." />;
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
                borderRadius: 'var(--radius-sm, 8px)',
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
            onSuccess={(authData) => {
              if (!authData) return;
              setSession(authData.user ? authData : { user: authData });
            }}
            onBack={onGoHome}
          />
        )}
      </main>
    );
  }

  // Section metadata tinh gọn
  const sectionMeta = {
    dashboard: {
      title: 'Dashboard',
      icon: LayoutDashboard
    },
    checkin: {
      title: 'Check-in',
      icon: UserCheck
    },
    edit: {
      title: 'Chỉnh sửa',
      icon: Sliders
    }
  };

  const CurrentSectionIcon = sectionMeta[activeSection]?.icon || LayoutDashboard;

  const toggleSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileOpen((prev) => !prev);
    } else {
      setIsCollapsed((prev) => !prev);
    }
  };

  // Đã đăng nhập
  return (
    <div className={`admin-page-layout ${isCollapsed ? 'is-collapsed' : ''}`}>
      {/* Left Sidebar luôn hiển thị, thu gọn chỉ còn icon khi ấn nút < / > */}
      <AdminSidebar
        activeSection={activeSection}
        onSelectSection={(sec) => setActiveSection(sec)}
        isCollapsed={isCollapsed}
        onToggleCollapse={toggleSidebar}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onGoHome={onGoHome}
      />

      {/* Main App Content Area */}
      <div className={`admin-main-wrapper ${isCollapsed ? 'collapsed' : ''}`}>
        {/* Top Navbar */}
        <header className="admin-unified-navbar">
          <div className="navbar-left-group">
            {/* Nút Hamburger bật/tắt Sidebar Menu trên mobile */}
            <button
              type="button"
              className="admin-hamburger-btn"
              onClick={() => setMobileOpen((prev) => !prev)}
              title="Mở menu quản trị"
              aria-label="Mở menu quản trị"
            >
              <Menu size={20} />
            </button>

            {isCollapsed && (
              <div className="admin-navbar-brand hide-mobile">
                <span className="brand-main-name">Tò He Ngựa Hé</span>
                <span className="brand-divider">/</span>
              </div>
            )}
            <div className="current-section-crumb">
              <CurrentSectionIcon size={16} style={{ color: 'var(--accent-gold)' }} />
              <span className="crumb-text">{sectionMeta[activeSection]?.title}</span>
            </div>
          </div>

          <div className="admin-unified-actions">
            {/* 1 Icon chuyển đổi Theme */}
            {onToggleTheme && (
              <button
                type="button"
                className="admin-header-icon-btn"
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
                aria-label="Đổi giao diện Sáng/Tối"
              >
                {theme === 'dark' ? (
                  <Sun size={19} style={{ color: 'var(--accent-gold)' }} />
                ) : (
                  <Moon size={19} style={{ color: 'var(--accent-teal)' }} />
                )}
              </button>
            )}

            {/* Nút icon User thu gọn kèm Popup hiển thị Email + Nút Đăng Xuất */}
            <div className="admin-user-menu-wrapper" ref={userMenuRef}>
              <button
                type="button"
                className={`admin-header-icon-btn admin-user-btn ${userMenuOpen ? 'active' : ''}`}
                onClick={() => setUserMenuOpen((prev) => !prev)}
                title={`Tài khoản: ${session.user?.email || 'Quản trị viên'}`}
                aria-label="Menu tài khoản"
              >
                <User size={19} />
              </button>

              {userMenuOpen && (
                <div className="admin-user-popup">
                  <div className="user-popup-header">
                    <div className="user-popup-avatar">
                      {(session.user?.email?.[0] || 'A').toUpperCase()}
                    </div>
                    <div className="user-popup-info">
                      <div className="user-popup-role">Quản Trị Viên</div>
                      <div className="user-popup-email" title={session.user?.email}>
                        {session.user?.email || 'admin@tohe.vn'}
                      </div>
                    </div>
                  </div>

                  <div className="user-popup-divider" />

                  <div className="user-popup-actions">
                    {onGoHome && (
                      <button
                        type="button"
                        className="user-popup-home-btn"
                        onClick={() => {
                          setUserMenuOpen(false);
                          onGoHome();
                        }}
                        title="Quay lại trang chủ"
                      >
                        <Home size={16} />
                        <span>Về Trang Chủ</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="user-popup-logout-btn"
                      onClick={() => {
                        setUserMenuOpen(false);
                        handleSignOut();
                      }}
                      title="Đăng xuất khỏi trang quản trị"
                    >
                      <LogOut size={16} />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Dynamic Section Content Container */}
        <main className="admin-content-body">
          <Suspense
            fallback={
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px', gap: '0.75rem', color: 'var(--text-muted)' }}>
                <div className="status-dot" style={{ width: 12, height: 12, animation: 'spin 1s linear infinite' }} />
                <span style={{ fontSize: '0.9rem' }}>Đang tải phân hệ...</span>
              </div>
            }
          >
            {activeSection === 'dashboard' && (
              <AdminDashboard onNavigateToSection={(sec) => setActiveSection(sec)} />
            )}

            {activeSection === 'checkin' && (
              <AdminCheckin />
            )}

            {activeSection === 'drinks' && (
              <AdminDrinkOrders />
            )}

            {activeSection === 'edit' && (
              <DataManager
                user={session.user}
                onSignOut={handleSignOut}
                onGoHome={onGoHome}
                theme={theme}
                onToggleTheme={onToggleTheme}
                hideTopHeader={true}
              />
            )}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
