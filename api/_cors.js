// Danh sách các Origin được phép truy cập API
const ALLOWED_ORIGINS = [
  'https://tohenguahe.vercel.app',
  ...(process.env.APP_URL ? [process.env.APP_URL] : []),
  ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
  // Cho phép các port local trong môi trường development / test
  ...(process.env.NODE_ENV !== 'production'
    ? [
        'http://localhost:3000',
        'http://localhost:5173',
        'http://127.0.0.1:3000',
        'http://127.0.0.1:5173'
      ]
    : [])
].filter(Boolean);

/**
 * Cấu hình CORS chặt chẽ:
 * - Ngăn chặn wildcard '*' đi kèm Credentials: true (vi phạm chuẩn bảo mật trình duyệt).
 * - Giới hạn Access-Control-Allow-Origin về đúng domain của dự án https://tohenguahe.vercel.app
 *   (hoặc origin hợp lệ trong danh sách whitelist như localhost lúc dev).
 * - Xử lý chuẩn Preflight Request (OPTIONS) trả về 204 No Content.
 */
export function setCorsHeaders(req, res, allowedMethods = 'GET,OPTIONS,POST') {
  const origin = req.headers.origin;

  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else {
    // Mặc định giới hạn về domain chính thức của dự án
    res.setHeader('Access-Control-Allow-Origin', 'https://tohenguahe.vercel.app');
  }

  res.setHeader('Access-Control-Allow-Methods', allowedMethods);
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization, x-api-secret'
  );
  res.setHeader('Vary', 'Origin');

  // Xử lý Preflight request
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}
