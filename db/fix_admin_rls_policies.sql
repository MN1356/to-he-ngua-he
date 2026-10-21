-- ==============================================================================
-- FIX LỖI ADMIN KHÔNG HIỂN THỊ DỮ LIỆU THỰC TẾ (PAYMENT, REGISTRATION, CHECKIN)
-- File: db/fix_admin_rls_policies.sql
-- Mô tả:
-- - Cấp quyền Row Level Security (RLS) cho tài khoản Admin đã đăng nhập (role authenticated)
-- - Giữ nguyên bảo mật Zero-Trust: Khách vãng lai (role anon) không thể đọc dữ liệu trực tiếp
-- - Kích hoạt Supabase Realtime cho payment, registration, checkin
-- ==============================================================================

-- 1. BẢNG GIAO DỊCH THANH TOÁN (payment)
ALTER TABLE public.payment ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment FROM anon;
GRANT ALL ON TABLE public.payment TO authenticated;

DROP POLICY IF EXISTS "Allow authenticated full access to payment" ON public.payment;
CREATE POLICY "Allow authenticated full access to payment"
ON public.payment
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 2. BẢNG ĐĂNG KÝ THÀNH VIÊN (registration)
ALTER TABLE public.registration ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.registration FROM anon;
GRANT ALL ON TABLE public.registration TO authenticated;

DROP POLICY IF EXISTS "Allow authenticated full access to registration" ON public.registration;
CREATE POLICY "Allow authenticated full access to registration"
ON public.registration
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 3. BẢNG LỊCH SỬ CHECK-IN (checkin)
ALTER TABLE public.checkin ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.checkin FROM anon;
GRANT ALL ON TABLE public.checkin TO authenticated;

DROP POLICY IF EXISTS "Allow authenticated full access to checkin" ON public.checkin;
CREATE POLICY "Allow authenticated full access to checkin"
ON public.checkin
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 4. BẢNG GÓI DỊCH VỤ (plan) - Cho phép mọi người đọc, chỉ Admin được sửa
ALTER TABLE public.plan ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.plan TO anon;
GRANT ALL ON TABLE public.plan TO authenticated;

DROP POLICY IF EXISTS "Allow public read plan" ON public.plan;
CREATE POLICY "Allow public read plan"
ON public.plan
FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "Allow authenticated full access to plan" ON public.plan;
CREATE POLICY "Allow authenticated full access to plan"
ON public.plan
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 5. BẢNG MÃ GIẢM GIÁ (coupon) - Bảo vệ mã, chỉ Admin được xem danh sách
ALTER TABLE public.coupon ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.coupon FROM anon;
GRANT ALL ON TABLE public.coupon TO authenticated;

DROP POLICY IF EXISTS "Allow authenticated full access to coupon" ON public.coupon;
CREATE POLICY "Allow authenticated full access to coupon"
ON public.coupon
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 6. KÍCH HOẠT SUPABASE REALTIME ĐỂ ADMIN DASHBOARD TỰ ĐỘNG CẬP NHẬT KHI CÓ ĐƠN MỚI
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' 
      AND schemaname = 'public' 
      AND tablename = 'payment'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payment;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' 
      AND schemaname = 'public' 
      AND tablename = 'registration'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.registration;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' 
      AND schemaname = 'public' 
      AND tablename = 'checkin'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.checkin;
  END IF;
END $$;
