import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Cho phép Vite đọc các biến bắt đầu bằng SUPABASE_ bên cạnh VITE_ từ .env
  envPrefix: ['VITE_', 'SUPABASE_'],
  server: {
    port: 3000,
    allowedHosts: ['kerchief-replica-evacuate.ngrok-free.dev'],
    open: true
  }
})
