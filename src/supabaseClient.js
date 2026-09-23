import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.SUPABASE_HOST || import.meta.env.VITE_SUPABASE_URL || ''
const supabaseAnonKey = import.meta.env.SUPABASE_ANON_PUBLIC_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

if (!isSupabaseConfigured) {
  console.warn(
    'Cảnh báo: Chưa tìm thấy cấu hình Supabase (SUPABASE_HOST, SUPABASE_ANON_PUBLIC_KEY) trong file .env!'
  )
}

// Khởi tạo Supabase client an toàn từ biến môi trường (luôn dùng anon key trên client)
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key'
)

