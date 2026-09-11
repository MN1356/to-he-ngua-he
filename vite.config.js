import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'SUPABASE_'])
  const supabaseHost = env.SUPABASE_HOST || 'https://hstlmtzlphcmsskzlyav.supabase.co'
  const secretKey = env.SUPABASE_API_KEY || ''

  return {
    plugins: [react()],
    // Cho phép Vite đọc các biến bắt đầu bằng SUPABASE_ bên cạnh VITE_ từ .env
    envPrefix: ['VITE_', 'SUPABASE_'],
    build: {
      target: 'esnext',
      minify: 'esbuild',
      cssMinify: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('react') || id.includes('react-dom') || id.includes('scheduler')) {
                return 'vendor-react';
              }
              if (id.includes('@supabase')) {
                return 'vendor-supabase';
              }
              if (id.includes('lucide-react')) {
                return 'vendor-icons';
              }
              return 'vendor';
            }
          }
        }
      },
      chunkSizeWarningLimit: 600
    },
    server: {
      port: 3000,
      host: true,
      allowedHosts: true,
      open: true,
      proxy: {
        '/api/supabase': {
          target: supabaseHost,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/supabase/, ''),
          headers: {
            apikey: secretKey,
            Authorization: `Bearer ${secretKey}`,
            'User-Agent': 'tohe-backend-proxy/1.0'
          },
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('User-Agent', 'tohe-backend-proxy/1.0');
              proxyReq.setHeader('apikey', secretKey);
              proxyReq.setHeader('Authorization', `Bearer ${secretKey}`);
            });
          }
        }
      }
    }
  }
})
