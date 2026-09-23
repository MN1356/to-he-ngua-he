import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const supabaseHost = env.SUPABASE_HOST || env.VITE_SUPABASE_URL || ''
  const anonKey = env.SUPABASE_ANON_PUBLIC_KEY || env.VITE_SUPABASE_ANON_KEY || ''
  const apiKey = env.SUPABASE_API_KEY || anonKey || ''

  return {
    envPrefix: ['VITE_', 'SUPABASE_'],
    plugins: [react()],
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
      proxy: supabaseHost ? {
        '/api/supabase': {
          target: supabaseHost,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/supabase/, ''),
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`
          }
        }
      } : undefined
    }
  }
})
