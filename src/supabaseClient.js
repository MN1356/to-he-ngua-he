import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.SUPABASE_HOST || import.meta.env.VITE_SUPABASE_URL || ''
const supabaseAnonKey = import.meta.env.SUPABASE_ANON_PUBLIC_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

if (!isSupabaseConfigured) {
  console.warn(
    'Cảnh báo: Chưa tìm thấy cấu hình Supabase (SUPABASE_HOST, SUPABASE_ANON_PUBLIC_KEY) trong file .env!'
  )
}

/**
 * Trình chặn fetch tùy chỉnh:
 * Đảm bảo NGUYÊN TẮC BẢO MẬT:
 * - CHỈ DUY NHẤT trang Admin (/admin) mới được phép gửi User JWT Token (authenticated role).
 * - TẤT CẢ các trang khác (Trang chủ /, Đăng ký /register, Tra cứu /lookup...)
 *   TUYỆT ĐỐI KHÔNG GỬI User JWT Token. Mọi request luôn bị ép buộc gửi public anon key,
 *   đảm bảo client luôn đứng đúng vai trò là 'anon'.
 */
const roleEnforcingFetch = (url, options = {}) => {
  const isAdminRoute =
    typeof window !== 'undefined' &&
    (window.location.pathname.startsWith('/admin') ||
     window.location.hash.startsWith('#/admin') ||
     window.location.pathname.startsWith('/checkin') ||
     window.location.hash.startsWith('#checkin') ||
     window.location.pathname.startsWith('/check-in') ||
     window.location.hash.startsWith('#check-in'))

  // Nếu KHÔNG PHẢI trang admin: Ghi đè Authorization thành Bearer <anonKey>
  // Chặn hoàn toàn việc vô tình gửi token đăng nhập của Admin sang các trang công cộng
  if (!isAdminRoute && supabaseAnonKey) {
    const headers = new Headers(options.headers || {})
    headers.set('apikey', supabaseAnonKey)
    headers.set('Authorization', `Bearer ${supabaseAnonKey}`)
    options = {
      ...options,
      headers
    }
  }

  return fetch(url, options)
}

// Khởi tạo Supabase client an toàn
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    global: {
      fetch: roleEnforcingFetch
    }
  }
)
