import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.SUPABASE_HOST || import.meta.env.VITE_SUPABASE_URL
// Ưu tiên SUPABASE_API_KEY để có đầy đủ quyền thao tác dữ liệu, fallback sang ANON_KEY
const supabaseKey =
  import.meta.env.SUPABASE_API_KEY ||
  import.meta.env.VITE_SUPABASE_API_KEY ||
  import.meta.env.SUPABASE_ANON_PUBLIC_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY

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
