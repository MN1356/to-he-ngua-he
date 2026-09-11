import { createClient } from '@supabase/supabase-js'

// Sử dụng SUPABASE_ANON_PUBLIC_KEY an toàn cho client browser
const supabaseUrl = import.meta.env.SUPABASE_HOST || import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey =
  import.meta.env.SUPABASE_ANON_PUBLIC_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.SUPABASE_API_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

if (!isSupabaseConfigured) {
  console.warn(
    'Cảnh báo: Chưa tìm thấy cấu hình Supabase trong file .env. Vui lòng kiểm tra lại SUPABASE_HOST và SUPABASE_ANON_PUBLIC_KEY!'
  )
}

// Tránh crash ứng dụng khi chưa có biến môi trường
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key'
)
