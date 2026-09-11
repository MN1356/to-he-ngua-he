import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.SUPABASE_HOST || import.meta.env.VITE_SUPABASE_URL || 'https://hstlmtzlphcmsskzlyav.supabase.co'

// Phía trình duyệt bắt buộc dùng JWT anon key để xác thực Auth và Realtime mà không bị Gateway chặn lỗi 401 "Forbidden use of secret API key in browser"
const supabaseKey =
  import.meta.env.SUPABASE_ANON_PUBLIC_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhzdGxtdHpscGhjbXNza3pseWF2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkwNTA0NTUsImV4cCI6MjEwNDYyNjQ1NX0.lquHq63apVfcdRQxAMvjPVBb8n52RdB0NZnAvKMhe5c'

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey)

if (!isSupabaseConfigured) {
  console.warn(
    'Cảnh báo: Chưa tìm thấy cấu hình Supabase trong file .env!'
  )
}

// Tránh crash ứng dụng khi chưa có biến môi trường
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseKey || 'placeholder-anon-key'
)
