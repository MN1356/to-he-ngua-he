import React, { memo } from 'react';
import {
  LayoutDashboard,
  UserCheck,
  Sliders,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Home,
  X
} from 'lucide-react';

const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard
  },
  {
    id: 'checkin',
    label: 'Check-in',
    icon: UserCheck
  },
  {
    id: 'edit',
    label: 'Chỉnh sửa',
    icon: Sliders
  }
];

function AdminSidebar({
  activeSection,
  onSelectSection,
  isCollapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onGoHome
}) {

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className={`admin-sidebar-backdrop ${mobileOpen ? 'active' : ''}`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />

      {/* Sidebar Container */}
      <aside className={`admin-sidebar ${isCollapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        {/* Header giữ nguyên logo Sparkles, cao 64px bằng chằn chặn với Navbar */}
        <div className="admin-sidebar-header">
          <div className="admin-sidebar-brand">
            <div className="admin-sidebar-logo" title="Tò He Ngựa Hé">
              <Sparkles size={18} color="#f0cb5b" />
            </div>
            {(!isCollapsed || mobileOpen) && (
              <span className="admin-sidebar-title">Tò He Ngựa Hé</span>
            )}
          </div>

          {/* Nút đóng sidebar chỉ hiển thị trên mobile */}
          <button
            type="button"
            className="admin-sidebar-close-btn"
            onClick={onCloseMobile}
            title="Đóng menu"
            aria-label="Đóng menu"
          >
            <X size={19} />
          </button>
        </div>

        {/* Menu Items */}
        <div className="admin-sidebar-nav-section">
          <nav className="admin-sidebar-menu">
            {/* 3 mục chính */}
            {NAV_ITEMS.map((item) => {
              const IconComp = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`admin-sidebar-item ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    onSelectSection(item.id);
                    if (onCloseMobile) onCloseMobile();
                  }}
                  title={item.label}
                >
                  <div className="admin-sidebar-item-icon">
                    <IconComp size={19} />
                  </div>
                  {(!isCollapsed || mobileOpen) && (
                    <span className="admin-sidebar-item-label">{item.label}</span>
                  )}
                </button>
              );
            })}

            {/* Nút Về Trang Chủ */}
            {onGoHome && (
              <button
                type="button"
                className="admin-sidebar-item admin-sidebar-home-btn"
                onClick={() => {
                  if (onCloseMobile) onCloseMobile();
                  onGoHome();
                }}
                title="Về Trang Chủ"
              >
                <div className="admin-sidebar-item-icon">
                  <Home size={19} />
                </div>
                {(!isCollapsed || mobileOpen) && (
                  <span className="admin-sidebar-item-label">Về Trang Chủ</span>
                )}
              </button>
            )}

            {/* Nút Thu hẹp / Mở rộng (< / >) trên Desktop */}
            <button
              type="button"
              className="admin-sidebar-item admin-sidebar-toggle-item"
              onClick={onToggleCollapse}
              title={isCollapsed ? 'Mở rộng menu (>)' : 'Thu hẹp menu (<)'}
              aria-label={isCollapsed ? 'Mở rộng menu' : 'Thu hẹp menu'}
            >
              <div className="admin-sidebar-item-icon">
                {isCollapsed ? (
                  <ChevronRight size={19} />
                ) : (
                  <ChevronLeft size={19} />
                )}
              </div>
              {!isCollapsed && (
                <span className="admin-sidebar-item-label">Thu hẹp</span>
              )}
            </button>
          </nav>
        </div>
      </aside>
    </>
  );
}

export default memo(AdminSidebar);
