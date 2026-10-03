import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

function payosDevPlugin(env) {
  return {
    name: 'payos-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url && req.url.startsWith('/api/create-payment-link') && req.method === 'POST') {
          let body = '';
          req.on('data', chunk => { body += chunk; });
          req.on('end', async () => {
            res.setHeader('Content-Type', 'application/json');
            try {
              const data = JSON.parse(body || '{}');
              const clientId = env.PAYOS_CLIENT_ID || process.env.PAYOS_CLIENT_ID;
              const apiKey = env.PAYOS_API_KEY || process.env.PAYOS_API_KEY;
              const checksumKey = env.PAYOS_CHECKSUM_KEY || process.env.PAYOS_CHECKSUM_KEY;

              if (!clientId || !apiKey || !checksumKey) {
                res.statusCode = 400;
                res.end(JSON.stringify({
                  error: 'Chưa cấu hình PAYOS_CLIENT_ID, PAYOS_API_KEY hoặc PAYOS_CHECKSUM_KEY trong .env'
                }));
                return;
              }

              const rawGroupId =
                data?.groupId ||
                data?.group_id ||
                (typeof data?.orderCode === 'string' && data.orderCode.toUpperCase().startsWith('THNH') ? data.orderCode : null);

              let targetGroup = rawGroupId ? String(rawGroupId).trim() : null;
              if (!targetGroup && data?.description) {
                const matched = String(data.description).match(/TOHE\s*([A-Za-z0-9\-]+)/i);
                if (matched) targetGroup = matched[1].trim();
              }

              if (!targetGroup) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Thiếu mã đơn hàng hợp lệ (groupId)' }));
                return;
              }

              const supabaseHost = env.SUPABASE_HOST || env.VITE_SUPABASE_URL || '';
              const supabaseKey = env.SUPABASE_API_KEY || env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_PUBLIC_KEY || env.VITE_SUPABASE_ANON_KEY || '';

              let verifiedAmount = 0;
              let buyerName, buyerPhone, buyerEmail;

              if (supabaseHost && supabaseKey) {
                const { createClient } = await import('@supabase/supabase-js');
                const supabase = createClient(supabaseHost, supabaseKey);

                let { data: pRecord } = await supabase
                  .from('payment')
                  .select('id, amount, paid, group_id, buyer_name, buyer_phone, buyer_email')
                  .eq('group_id', targetGroup)
                  .maybeSingle();

                if (!pRecord) {
                  const cleanTarget = targetGroup.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                  if (cleanTarget.length === 12 && cleanTarget.startsWith('THNH')) {
                    const formattedTarget = `${cleanTarget.slice(0, 4)}-${cleanTarget.slice(4, 8)}-${cleanTarget.slice(8, 12)}`;
                    const { data: pFormatted } = await supabase
                      .from('payment')
                      .select('id, amount, paid, group_id, buyer_name, buyer_phone, buyer_email')
                      .eq('group_id', formattedTarget)
                      .maybeSingle();
                    if (pFormatted) pRecord = pFormatted;
                  }
                }

                if (!pRecord) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ error: 'Đơn hàng không tồn tại hoặc đã hết hạn thanh toán (quá 30 phút). Vui lòng đặt lại vé!' }));
                  return;
                }

                if (pRecord.paid) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ error: 'Đơn hàng này đã được hoàn tất thanh toán trước đó.' }));
                  return;
                }

                verifiedAmount = Number(pRecord.amount);
                buyerName = pRecord.buyer_name;
                buyerPhone = pRecord.buyer_phone;
                buyerEmail = pRecord.buyer_email;
              }

              if (!verifiedAmount || verifiedAmount <= 0) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Số tiền thanh toán của đơn hàng không hợp lệ.' }));
                return;
              }

              const { PayOS } = await import('@payos/node');
              const payos = new PayOS({ clientId, apiKey, checksumKey });

              const cleanDesc = `TOHE ${targetGroup}`
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-zA-Z0-9 ]/g, '')
                .trim()
                .slice(0, 25);

              const numericOrderCode = Number(Date.now().toString().slice(-8) + Math.floor(100 + Math.random() * 900));

              const paymentData = {
                orderCode: numericOrderCode,
                amount: Math.round(verifiedAmount),
                description: cleanDesc,
                returnUrl: data.returnUrl || 'http://localhost:3000/',
                cancelUrl: data.cancelUrl || 'http://localhost:3000/',
                items: [
                  {
                    name: 'Vé Workshop Tò He',
                    quantity: 1,
                    price: Math.round(verifiedAmount)
                  }
                ],
                buyerName: buyerName ? String(buyerName).slice(0, 50) : undefined,
                buyerPhone: buyerPhone ? String(buyerPhone).slice(0, 20) : undefined,
                buyerEmail: buyerEmail ? String(buyerEmail).slice(0, 50) : undefined
              };

              let paymentLink;
              if (payos.paymentRequests && typeof payos.paymentRequests.create === 'function') {
                paymentLink = await payos.paymentRequests.create(paymentData);
              } else if (typeof payos.createPaymentLink === 'function') {
                paymentLink = await payos.createPaymentLink(paymentData);
              } else {
                throw new Error('Không tìm thấy API tạo link payOS');
              }

              const qrLink = paymentLink?.bin && paymentLink?.accountNumber
                ? `https://img.vietqr.io/image/${paymentLink.bin}-${paymentLink.accountNumber}-payos.jpg?addInfo=${encodeURIComponent(paymentLink.description || cleanDesc)}&amount=${paymentLink.amount}`
                : null;

              res.statusCode = 200;
              res.end(JSON.stringify({ ...paymentLink, qrLink }));
            } catch (err) {
              console.error('Lỗi payOS middleware:', err);
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message || 'Lỗi khi tạo link thanh toán payOS' }));
            }
          });
          return;
        }
        next();
      });
    }
  };
}

function localhostCheckinPlugin(env) {
  return {
    name: 'localhost-checkin-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/localhost-checkin')) {
          return next();
        }

        const supabaseHost = env.SUPABASE_HOST || env.VITE_SUPABASE_URL || '';
        const apiKey = env.SUPABASE_API_KEY || env.SUPABASE_ANON_PUBLIC_KEY || env.VITE_SUPABASE_ANON_KEY || '';

        if (!supabaseHost || !apiKey) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Chưa cấu hình Supabase URL hoặc API Key' }));
          return;
        }

        const { createClient } = await import('@supabase/supabase-js');
        const supabase = createClient(supabaseHost, apiKey);

        const urlObj = new URL(req.url, 'http://localhost');
        const pathname = urlObj.pathname;

        const parseBody = () => new Promise((resolve) => {
          let data = '';
          req.on('data', chunk => { data += chunk; });
          req.on('end', () => {
            try {
              resolve(JSON.parse(data || '{}'));
            } catch (e) {
              resolve({});
            }
          });
        });

        res.setHeader('Content-Type', 'application/json');

        try {
          if (pathname === '/api/localhost-checkin/checkin' && req.method === 'POST') {
            const body = await parseBody();
            const { registrationId } = body;
            const nowIso = new Date().toISOString();
            const { error } = await supabase
              .from('checkin')
              .upsert({ user_id: registrationId, checkin_time: nowIso }, { onConflict: 'user_id' });
            if (error) throw error;
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true, checkinTime: nowIso }));
            return;
          }

          if (pathname === '/api/localhost-checkin/undo' && req.method === 'POST') {
            const body = await parseBody();
            const { registrationId } = body;
            const { error } = await supabase
              .from('checkin')
              .delete()
              .eq('user_id', registrationId);
            if (error) throw error;
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (pathname === '/api/localhost-checkin/checkin-all' && req.method === 'POST') {
            const body = await parseBody();
            const { registrationIds = [] } = body;
            const nowIso = new Date().toISOString();
            const rows = registrationIds.map(id => ({ user_id: id, checkin_time: nowIso }));
            const { error } = await supabase
              .from('checkin')
              .upsert(rows, { onConflict: 'user_id' });
            if (error) throw error;
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true, count: rows.length, checkinTime: nowIso }));
            return;
          }

          if (pathname === '/api/localhost-checkin/mark-paid' && req.method === 'POST') {
            const body = await parseBody();
            const { groupId, paymentId } = body;
            if (paymentId) {
              await supabase.from('payment').update({ paid: true }).eq('id', paymentId);
            }
            if (groupId) {
              await supabase.from('payment').update({ paid: true }).eq('group_id', groupId);
            }
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true }));
            return;
          }

          next();
        } catch (err) {
          console.error('Lỗi localhost checkin middleware:', err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err.message || 'Lỗi server' }));
        }
      });
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const supabaseHost = env.SUPABASE_HOST || env.VITE_SUPABASE_URL || ''
  const anonKey = env.SUPABASE_ANON_PUBLIC_KEY || env.VITE_SUPABASE_ANON_KEY || ''
  const apiKey = env.SUPABASE_API_KEY || anonKey || ''

  const isHttps = process.argv.includes('--https') || env.HTTPS === 'true' || process.env.HTTPS === 'true'

  return {
    envPrefix: ['VITE_', 'SUPABASE_', 'PAYOS_'],
    plugins: [
      react(),
      isHttps ? basicSsl() : null,
      payosDevPlugin(env),
      localhostCheckinPlugin(env)
    ].filter(Boolean),
    build: {
      target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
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
      headers: {
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()'
      },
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
