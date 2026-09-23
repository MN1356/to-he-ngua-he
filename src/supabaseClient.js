import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.SUPABASE_HOST || import.meta.env.VITE_SUPABASE_URL || ''
const supabaseAnonKey = import.meta.env.SUPABASE_ANON_PUBLIC_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''
const supabaseApiKey = import.meta.env.SUPABASE_API_KEY || ''
const activeKey = supabaseApiKey || supabaseAnonKey

export const isSupabaseConfigured = Boolean(supabaseUrl && (supabaseAnonKey || supabaseApiKey))

if (!isSupabaseConfigured) {
  console.warn(
    'Cảnh báo: Chưa tìm thấy cấu hình Supabase trong file .env!'
  )
}

// Khởi tạo Supabase client an toàn từ biến môi trường
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  activeKey || 'placeholder-anon-key'
)

