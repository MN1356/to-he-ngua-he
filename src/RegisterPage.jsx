import React, { useState, useEffect } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import RegistrationForm from './components/RegistrationForm';
import { sortWorkshopPlans } from './components/LandingPage';
import { ArrowLeft, Sun, Moon, Clock, RefreshCw, AlertCircle } from 'lucide-react';
import './landing.css';

export default function RegisterPage({
  onGoHome,
  onGoLookup,
  selectedPlanId = '',
  theme = 'light',
  onToggleTheme
}) {
  // Xóa bỏ cache cũ trong localStorage để 100% dữ liệu đồng bộ theo quyền truy cập Server
  try {
    localStorage.removeItem('tohe_custom_plans');
    localStorage.removeItem('tohe_plans_updated_at');
  } catch (e) {}

  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);

  const [currentPlanId, setCurrentPlanId] = useState(selectedPlanId);

  // Đổi title trang và cuộn lên đầu khi vào trang đăng ký
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Đăng Ký Tham Gia Workshop | Tò He Ngựa Hé';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return () => {
      document.title = prevTitle || 'Workshop Tò He Ngựa Hé';
    };
  }, []);

  // Tải danh sách gói từ Supabase hoặc backend proxy
  const fetchPlans = async () => {
    setLoadingPlans(true);
    let loadedPlans = null;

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
        console.warn('Lỗi tải danh sách gói từ Supabase:', err);
      }
    }

    if (!loadedPlans) {
      try {
        const res = await fetch('/api/supabase/rest/v1/plan?select=*&order=price.asc');
        if (res.ok) {
          const proxyData = await res.json();
          if (Array.isArray(proxyData)) {
            loadedPlans = proxyData;
          }
        }
      } catch (e) {}
    }

    if (loadedPlans && loadedPlans.length > 0) {
      const activeOnly = loadedPlans.filter(p => p.active !== false);
      setPlans(sortWorkshopPlans(activeOnly));
    } else {
      // Khi bị chặn quyền đọc (RLS) hoặc không kết nối được -> Không lấy từ cache
      setPlans([]);
    }

    setLoadingPlans(false);
  };

  useEffect(() => {
    fetchPlans();
  }, []);

  useEffect(() => {
    if (selectedPlanId) {
      setCurrentPlanId(selectedPlanId);
    } else if (plans && plans.length > 0 && !currentPlanId) {
      setCurrentPlanId(plans[0].id);
    }
  }, [selectedPlanId, plans]);

  return (
    <div className="landing-wrapper register-page-wrapper">
      {/* Top Navbar */}
      <nav className="landing-navbar register-navbar">
        <div className="register-nav-left">
          <button
            type="button"
            className="btn-back-home"
            onClick={onGoHome}
            title="Quay lại trang chủ"
            aria-label="Quay lại trang chủ"
          >
            <ArrowLeft size={16} />
            <span className="btn-back-home-text">Về trang chủ</span>
          </button>

          <div
            className="landing-brand"
            onClick={onGoHome}
            style={{ cursor: 'pointer' }}
            title="Về trang chủ Tò He Ngựa Hé"
          >
            <img
              src="/to-he-title-horizontal.png"
              alt="Tò He Ngựa Hé"
              className="landing-brand-typo"
              height="40"
            />
          </div>
        </div>

        <div className="landing-nav-actions">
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
        </div>
      </nav>

      {/* Main Registration Area */}
      <main className="register-main-content">
        {loadingPlans && plans.length === 0 ? (
          <div style={{ minHeight: '380px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem', color: 'var(--text-muted)' }}>
            <div className="status-dot" style={{ width: 22, height: 22, border: '3px solid var(--accent-gold)', borderTopColor: 'transparent', borderRadius: 'var(--radius-circle, 50%)', animation: 'spin 0.8s linear infinite' }} />
            <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)' }}>Đang kết nối hệ thống và tải danh sách vé...</p>
          </div>
        ) : plans.length === 0 ? (
          <div
            style={{
              maxWidth: '580px',
              margin: '3rem auto 4rem',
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
            <h2
              style={{
                fontSize: '1.3rem',
                fontWeight: '700',
                color: 'var(--text-main)',
                marginBottom: '0.75rem'
              }}
            >
              Sự kiện chưa mở bán vé, vui lòng chờ đợi
            </h2>
            <p
              style={{
                fontSize: '0.95rem',
                color: 'var(--text-muted)',
                lineHeight: 1.6,
                marginBottom: '1.75rem'
              }}
            >
              Không tải được các gói từ Server hoặc ban tổ chức chưa phát hành đợt vé đăng ký mới. Vui lòng thử lại sau ít phút hoặc quay về trang chủ.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-hero-primary"
                onClick={fetchPlans}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.65rem 1.4rem',
                  fontSize: '0.9rem',
                  cursor: 'pointer'
                }}
              >
                <RefreshCw size={16} />
                <span>Thử tải lại</span>
              </button>
              <button
                type="button"
                className="btn-select-plan"
                onClick={onGoHome}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.65rem 1.4rem',
                  fontSize: '0.9rem',
                  cursor: 'pointer'
                }}
              >
                <ArrowLeft size={16} />
                <span>Về trang chủ</span>
              </button>
            </div>
          </div>
        ) : (
          <RegistrationForm
            plans={plans}
            selectedPlanId={currentPlanId}
            onSelectPlan={(id) => setCurrentPlanId(id)}
            isStandalonePage={true}
            onGoLookup={onGoLookup}
            onGoHome={onGoHome}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="landing-footer register-page-footer">
        <div className="footer-inner-4col">
          <div className="footer-col">
            <div
              className="landing-brand"
              style={{ marginBottom: '0.45rem', cursor: 'pointer' }}
              onClick={onGoHome}
            >
              <img
                src="/to-he-title-horizontal.png"
                alt="Tò He Ngựa Hé"
                className="landing-brand-typo landing-brand-typo-footer"
                height="42"
              />
            </div>
            <p>
              Workshop nặn tò he lấy cảm hứng từ di sản văn hóa Việt. <em>"Một tiếng ngựa hí - Hé chuyện Việt xưa"</em>. Di sản không ở đâu xa, di sản nằm trong tay ta.
            </p>
            <div className="footer-lead-contacts">
              <div className="footer-lead-item">
                <span className="lead-role">Địa điểm:</span>{' '}
                <span className="lead-name">Xưởng Cafe, Thor Complex, 456C Bạch Mai, phường Bạch Mai, Hà Nội</span>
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
              >
                <span className="social-pill-icon">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543 1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735.798.361 1.348 1.204 1.348 2.47 0 3.387-3.907 5.232-7.22 5.232-4.885 0-8.077-3.207-8.077-8.424 0-6.392 4.223-10.487 9.9-10.487 3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0 6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066 4.878 0 9.809-2.846 9.809-7.716 0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453 0-1.483 1.822-1.934 3.606-1.934.678 0 1.34.045 1.927.173-.422 1.927-1.671 3.215-3.508 3.214Z"/>
                  </svg>
                </span>
                <span className="social-pill-name">@_tohenguahe_</span>
              </a>
            </div>

            <div style={{ marginTop: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '0.85rem' }}>
              <button
                type="button"
                onClick={onGoHome}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'inherit',
                  cursor: 'pointer',
                  fontSize: '0.86rem',
                  textDecoration: 'underline',
                  padding: 0,
                  opacity: 0.85,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                <ArrowLeft size={14} />
                <span>Về trang chủ</span>
              </button>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <div>© 2026 Tò He Ngựa Hé. Bản quyền thuộc về dự án.</div>
        </div>
      </footer>
    </div>
  );
}
