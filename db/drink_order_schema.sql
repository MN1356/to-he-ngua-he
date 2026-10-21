-- ==============================================================================
-- WORKSHOP TÒ HE NGỰA HÉ - HỆ THỐNG ORDER NƯỚC SỰ KIỆN (DATABASE SCHEMA & RPCS)
-- File: db/drink_order_schema.sql
-- Mô tả:
-- - Bảng danh sách bàn: event_table
-- - Bảng danh mục đồ uống: drink (Cafe muối, Ô long, Cacao)
-- - Bảng đơn đặt nước & yêu cầu phục vụ: drink_orders
-- - Phân quyền RLS chặt chẽ (Zero Trust: Role anon không thể INSERT/UPDATE trực tiếp)
-- - Kích hoạt Realtime publication cho drink_orders
-- - Stored Procedure place_drink_order (Đặt món thường atomic, kiểm tra quota)
-- - Stored Procedure request_premium_service (Gọi phục vụ tại bàn cho khách Premium)
-- ==============================================================================

-- Bật extension pgcrypto để hỗ trợ hàm băm HMAC-SHA256 ký số bàn
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. BẢNG QUẢN LÝ BÀN (event_table)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_table (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,                       -- '01', '02', '03'... (dùng cho link QR ?table=01)
  name text NOT NULL,                             -- 'Bàn 01', 'Bàn 02'...
  is_active boolean NOT NULL DEFAULT true,        -- Bật/tắt bàn
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT (now() AT TIME ZONE 'utc')
);

-- Seed danh sách 20 bàn ban đầu
INSERT INTO public.event_table (code, name, sort_order)
SELECT 
  lpad(i::text, 2, '0'), 
  'Bàn ' || lpad(i::text, 2, '0'),
  i
FROM generate_series(1, 20) AS i
ON CONFLICT (code) DO NOTHING;

-- Phân quyền: Chỉ Admin (authenticated) mới được đọc và chỉnh sửa trực tiếp bảng event_table
-- Khách (anon) bắt buộc phải qua hàm RPC verify_and_get_table có kèm chữ ký số sig
ALTER TABLE public.event_table ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read event_table" ON public.event_table;
DROP POLICY IF EXISTS "Admin write event_table" ON public.event_table;
DROP POLICY IF EXISTS "Admin read and write event_table" ON public.event_table;
CREATE POLICY "Admin read and write event_table"
ON public.event_table FOR ALL
TO authenticated
USING (true) WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 2. BẢNG DANH MỤC ĐỒ UỐNG (drink)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.drink (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,                             -- 'Cafe kem muối hồng', 'Ô long chanh vàng', 'Sữa chua cacao'
  description text NULL,
  image_url text NULL,
  is_available boolean NOT NULL DEFAULT true,      -- Hậu cần có thể tắt nếu quán hết nguyên liệu
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT (now() AT TIME ZONE 'utc')
);

-- Dọn dẹp các món trùng lặp nếu script bị chạy nhiều lần trong DB
DELETE FROM public.drink
WHERE id NOT IN (
  SELECT DISTINCT ON (trim(lower(name))) id
  FROM public.drink
  ORDER BY trim(lower(name)), sort_order ASC, created_at ASC
);

-- Ràng buộc UNIQUE cho tên món để ngăn chặn chèn trùng lặp vĩnh viễn
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'drink_name_unique'
  ) THEN
    ALTER TABLE public.drink ADD CONSTRAINT drink_name_unique UNIQUE (name);
  END IF;
END $$;

-- Seed 3 món mặc định
INSERT INTO public.drink (name, description, sort_order) VALUES
  ('Cafe kem muối hồng', 'Cà phê kem muối hồng', 1),
  ('Ô long chanh vàng', 'Trà ô long thanh mát', 2),
  ('Sữa chua cacao', 'Sữa chua cacao', 3)
ON CONFLICT (name) DO UPDATE SET
  description = EXCLUDED.description,
  sort_order = EXCLUDED.sort_order;

-- Phân quyền: Mọi người đọc được danh mục, chỉ Admin được sửa
ALTER TABLE public.drink ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read drink" ON public.drink;
CREATE POLICY "Public read drink"
ON public.drink FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "Admin write drink" ON public.drink;
CREATE POLICY "Admin write drink"
ON public.drink FOR ALL
TO authenticated
USING (true) WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 3. BẢNG ĐƠN ĐẶT NƯỚC (drink_orders)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.drink_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id text NOT NULL REFERENCES public.payment(group_id) ON UPDATE CASCADE ON DELETE CASCADE,
  table_id uuid NOT NULL REFERENCES public.event_table(id) ON DELETE RESTRICT,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,        -- Danh sách: [{ drink_id, drink_name, sugar, ice, note }]
  total_quantity int NOT NULL DEFAULT 1,
  is_premium boolean NOT NULL DEFAULT false,       -- true nếu là yêu cầu phục vụ của khách Premium
  status text NOT NULL DEFAULT 'pending',          -- 'pending' | 'preparing' | 'delivered' | 'premium_call' | 'attending' | 'cancelled'
  ticket_code text NULL,                           -- Mã vé con cụ thể đã đặt (VD: THNH-XXXX-YYYY-01)
  covered_tickets text[] NOT NULL DEFAULT '{}',   -- Mảng chứa các mã vé con mà đơn này đại diện/cover
  created_at timestamptz NOT NULL DEFAULT (now() AT TIME ZONE 'utc'),
  updated_at timestamptz NOT NULL DEFAULT (now() AT TIME ZONE 'utc')
);

-- Tương thích ngược nếu bảng đã tồn tại sẵn
ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS ticket_code text NULL;
ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS covered_tickets text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_drink_orders_group ON public.drink_orders(group_id);
CREATE INDEX IF NOT EXISTS idx_drink_orders_table ON public.drink_orders(table_id);
CREATE INDEX IF NOT EXISTS idx_drink_orders_status ON public.drink_orders(status);
CREATE INDEX IF NOT EXISTS idx_drink_orders_ticket ON public.drink_orders(ticket_code);

-- BẬT ROW LEVEL SECURITY:
-- Tuyệt đối khóa quyền INSERT / UPDATE trực tiếp từ role anon
ALTER TABLE public.drink_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.drink_orders FROM anon;

-- Admin authenticated có toàn quyền xem và cập nhật trạng thái đơn
DROP POLICY IF EXISTS "Admin full access drink_orders" ON public.drink_orders;
CREATE POLICY "Admin full access drink_orders"
ON public.drink_orders FOR ALL
TO authenticated
USING (true) WITH CHECK (true);

-- Kích hoạt Supabase Realtime cho bảng drink_orders
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' 
      AND schemaname = 'public' 
      AND tablename = 'drink_orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.drink_orders;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. HÀM HELPER SINH CHỮ KÝ HMAC CHO MÃ BÀN (get_table_signature)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_table_signature(p_table_code text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_secret text := 'tohenguahe_table_secret_2026';
BEGIN
  IF p_table_code IS NULL OR btrim(p_table_code) = '' THEN
    RETURN '';
  END IF;
  RETURN left(encode(extensions.hmac('TABLE_' || btrim(p_table_code), v_secret, 'sha256'), 'hex'), 8);
END;
$$;

-- BẢO MẬT: Thu hồi quyền của anon đối với hàm lấy chữ ký get_table_signature
-- Chỉ role authenticated (Admin quản trị) mới có quyền lấy chữ ký để xuất mã QR in ấn
REVOKE ALL ON FUNCTION public.get_table_signature(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_table_signature(text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4.1. HÀM RPC XÁC THỰC VÀ LẤY THÔNG TIN BÀN AN TOÀN (verify_and_get_table)
-- Khách chỉ có thể lấy thông tin bàn nếu cung cấp đúng mã bàn KÈM chữ ký số sig
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_and_get_table(
  p_table_code text,
  p_sig text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_expected_sig text;
  v_table record;
BEGIN
  IF p_table_code IS NULL OR btrim(p_table_code) = '' OR p_sig IS NULL OR btrim(p_sig) = '' THEN
    RETURN NULL;
  END IF;

  -- Kiểm tra chữ ký số
  v_expected_sig := public.get_table_signature(p_table_code);
  IF lower(btrim(p_sig)) != lower(v_expected_sig) THEN
    RETURN NULL;
  END IF;

  -- Lấy thông tin bàn
  SELECT id, code, name, is_active INTO v_table
  FROM public.event_table
  WHERE code = btrim(p_table_code);

  IF NOT FOUND OR v_table.is_active = false THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_table.id,
    'code', v_table.code,
    'name', v_table.name,
    'is_active', v_table.is_active
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_and_get_table(text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. HÀM RPC GỌI PHỤC VỤ CHO KHÁCH PREMIUM (request_premium_service)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_premium_service(
  p_phone text,
  p_group_id text,
  p_table_code text,
  p_sig text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_expected_sig text;
  v_table record;
  v_clean_phone text;
  v_clean_group_id text;
  v_payment record;
  v_existing_id uuid;
BEGIN
  -- 1. Xác thực Chữ ký số HMAC của mã bàn
  v_expected_sig := public.get_table_signature(p_table_code);
  IF p_sig IS NULL OR lower(btrim(p_sig)) != lower(v_expected_sig) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Mã bàn không hợp lệ.');
  END IF;

  -- 2. Kiểm tra bàn trong database
  SELECT id, name, is_active INTO v_table
  FROM public.event_table
  WHERE code = btrim(p_table_code);

  IF NOT FOUND OR v_table.is_active = false THEN
    RETURN jsonb_build_object('success', false, 'message', 'Bàn này hiện không hoạt động.');
  END IF;

  -- 3. Chuẩn hóa SĐT và mã đơn
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;
  v_clean_group_id := upper(btrim(coalesce(p_group_id, '')));

  -- 4. Kiểm tra vé và xác nhận phải là gói Premium
  SELECT p.id, p.paid, p.buyer_name, pl.name AS plan_name INTO v_payment
  FROM public.payment p
  JOIN public.registration r ON r.group_id = p.group_id
  JOIN public.plan pl ON pl.id = r.plan_id
  WHERE regexp_replace(p.buyer_phone, '\D', '', 'g') = v_clean_phone
    AND upper(p.group_id) = v_clean_group_id
  LIMIT 1;

  IF NOT FOUND OR v_payment.paid = false THEN
    RETURN jsonb_build_object('success', false, 'message', 'Đơn hàng không hợp lệ hoặc chưa thanh toán.');
  END IF;

  IF lower(coalesce(v_payment.plan_name, '')) NOT LIKE '%premium%' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Vé của bạn là vé Tiêu chuẩn, vui lòng đặt món qua menu.');
  END IF;

  -- 5. Chống spam: Kiểm tra xem đã có yêu cầu gọi phục vụ đang mở chưa
  SELECT id INTO v_existing_id
  FROM public.drink_orders
  WHERE group_id = v_clean_group_id
    AND is_premium = true
    AND status IN ('premium_call', 'attending')
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'order_id', v_existing_id,
      'buyer_name', v_payment.buyer_name,
      'table_name', v_table.name,
      'message', 'Đã ghi nhận yêu cầu trước đó. Nhân viên đang đến bàn.'
    );
  END IF;

  -- 6. Tạo thông báo phục vụ tại bàn
  INSERT INTO public.drink_orders (
    group_id,
    table_id,
    items,
    total_quantity,
    is_premium,
    status
  ) VALUES (
    v_clean_group_id,
    v_table.id,
    '[{"type": "premium_service"}]'::jsonb,
    1,
    true,
    'premium_call'
  )
  RETURNING id INTO v_existing_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_existing_id,
    'buyer_name', v_payment.buyer_name,
    'table_name', v_table.name,
    'message', 'Đã báo Hậu cần. Nhân viên sẽ tới bàn lấy order nước.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_premium_service(text, text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. HÀM RPC ĐẶT MÓN THƯỜNG (place_drink_order)
-- Hỗ trợ: Đặt nước cho vé đơn và vé nhiều người (cho phép chủ vé đặt thêm các suất còn lại)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_drink_order(
  p_phone text,
  p_group_id text,
  p_table_code text,
  p_sig text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_expected_sig text;
  v_table record;
  v_clean_phone text;
  v_raw_code text;
  v_base_group_id text;
  v_ticket_code text := NULL;
  v_is_sub_ticket boolean := false;
  v_payment record;
  v_member_count int := 0;
  v_plan_people int := 1;
  v_plan_drink int := 1;
  v_cups_per_ticket int := 1;
  v_total_quota int := 0;
  v_ordered_count int := 0;
  v_remaining_quota int := 0;
  v_new_count int := 0;
  v_item jsonb;
  v_drink_exists boolean;
  v_new_order_id uuid;
  v_covered_tickets text[] := '{}';
  v_mem record;
BEGIN
  -- 1. Xác thực Chữ ký số HMAC của mã bàn
  v_expected_sig := public.get_table_signature(p_table_code);
  IF p_sig IS NULL OR lower(btrim(p_sig)) != lower(v_expected_sig) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Mã bàn hoặc chữ ký QR không hợp lệ.');
  END IF;

  -- 2. Kiểm tra bàn trong database
  SELECT id, name, is_active INTO v_table
  FROM public.event_table
  WHERE code = btrim(p_table_code);

  IF NOT FOUND OR v_table.is_active = false THEN
    RETURN jsonb_build_object('success', false, 'message', 'Bàn này hiện không hoạt động.');
  END IF;

  -- 3. Chuẩn hóa SĐT, Mã đặt hàng (hỗ trợ mã nhóm và mã vé con -XX)
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;

  v_raw_code := upper(btrim(coalesce(p_group_id, '')));
  IF v_raw_code ~ '^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}-[0-9]{2}$' THEN
    v_base_group_id := substring(v_raw_code from 1 for 14);
    v_ticket_code := v_raw_code;
    v_is_sub_ticket := true;
  ELSE
    v_base_group_id := v_raw_code;
    v_ticket_code := v_raw_code;
    v_is_sub_ticket := false;
  END IF;

  IF v_clean_phone = '' OR v_base_group_id = '' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Vui lòng cung cấp Số điện thoại và Mã đặt hàng.');
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'Danh sách món nước không được để trống.');
  END IF;

  v_new_count := jsonb_array_length(p_items);

  -- 4. Xác minh đơn hàng từ bảng payment
  SELECT p.id, p.paid, p.buyer_name, pl.name AS plan_name, pl.drink, pl.people INTO v_payment
  FROM public.payment p
  JOIN public.registration r ON r.group_id = p.group_id
  JOIN public.plan pl ON pl.id = r.plan_id
  WHERE (regexp_replace(p.buyer_phone, '\D', '', 'g') = v_clean_phone 
         OR EXISTS (
           SELECT 1 FROM public.registration r2 
           WHERE r2.group_id = p.group_id 
             AND regexp_replace(r2.phone, '\D', '', 'g') = v_clean_phone
         ))
    AND upper(p.group_id) = v_base_group_id
  LIMIT 1;

  IF NOT FOUND OR v_payment.paid = false THEN
    RETURN jsonb_build_object('success', false, 'message', 'Đơn hàng không hợp lệ hoặc chưa thanh toán.');
  END IF;

  IF lower(coalesce(v_payment.plan_name, '')) LIKE '%premium%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'is_premium', true,
      'message', 'Gói Premium được phục vụ tại bàn. Vui lòng bấm xác nhận để nhân viên tới lấy order.'
    );
  END IF;

  -- 5. Tính hạn mức tổng số ly của vé (dựa trên số người đăng ký và quy chuẩn gói vé)
  SELECT count(*) INTO v_member_count 
  FROM public.registration 
  WHERE upper(btrim(group_id)) = v_base_group_id;

  v_member_count := GREATEST(1, v_member_count);
  v_plan_people := GREATEST(1, coalesce(v_payment.people, 1));
  v_plan_drink := GREATEST(1, coalesce(v_payment.drink, v_plan_people));

  -- Số ly mỗi vé con được nhận (1 ly / người)
  v_cups_per_ticket := GREATEST(1, ROUND(v_plan_drink::numeric / v_plan_people));
  -- Tổng hạn mức ly của cả đơn (gói 3 người = đúng 3 ly nước, không bị nhân x3 lên 9)
  v_total_quota := GREATEST(1, v_plan_drink * CEIL(v_member_count::numeric / v_plan_people));

  -- Tổng số ly cả nhóm đã đặt thành công (trạng thái khác cancelled)
  SELECT coalesce(SUM(total_quantity), 0) INTO v_ordered_count
  FROM public.drink_orders
  WHERE group_id = v_base_group_id
    AND status != 'cancelled';

  v_remaining_quota := GREATEST(0, v_total_quota - v_ordered_count);

  -- 6. KIỂM TRA HẠN MỨC & TRẠNG THÁI VÉ CON
  IF v_is_sub_ticket THEN
    -- Nếu là thành viên con tự đặt: Kiểm tra vé con này đã đặt chưa
    IF EXISTS (
      SELECT 1 FROM public.drink_orders
      WHERE group_id = v_base_group_id
        AND status != 'cancelled'
        AND (ticket_code = v_ticket_code OR v_ticket_code = ANY(covered_tickets))
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'already_ordered', true,
        'message', format('Mã vé %s đã đặt nước rồi! Mỗi vé thành viên chỉ được nhận 1 suất nước.', v_ticket_code)
      );
    END IF;

    IF v_new_count > v_cups_per_ticket THEN
      RETURN jsonb_build_object(
        'success', false,
        'message', format('Mã vé thành viên này chỉ được đặt tối đa %s ly nước.', v_cups_per_ticket)
      );
    END IF;

    IF v_new_count > v_remaining_quota THEN
      RETURN jsonb_build_object(
        'success', false,
        'message', 'Đơn vé nhóm này đã hết hạn mức nước còn lại.'
      );
    END IF;

    v_covered_tickets := ARRAY[v_ticket_code];
  ELSE
    -- Nếu là Chủ vé (đặt cho mình hoặc đặt thêm cho các vé con chưa đặt)
    IF v_remaining_quota <= 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'already_ordered', true,
        'message', format('Tất cả các thành viên trong vé đã nhận đủ %s ly nước rồi! Không còn suất để đặt thêm.', v_total_quota)
      );
    END IF;

    IF v_new_count > v_remaining_quota THEN
      RETURN jsonb_build_object(
        'success', false,
        'message', format('Vượt quá số suất còn lại! Vé của bạn chỉ còn %s ly chưa đặt (đã đặt %s/%s ly).', v_remaining_quota, v_ordered_count, v_total_quota)
      );
    END IF;

    -- Tự động tìm các vé con chưa đặt để gán vào covered_tickets của đơn mới
    FOR v_mem IN (
      SELECT v_base_group_id || '-' || lpad(row_number() OVER (ORDER BY created_at ASC)::text, 2, '0') as sub_code
      FROM public.registration
      WHERE upper(btrim(group_id)) = v_base_group_id
      ORDER BY created_at ASC
    ) LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.drink_orders
        WHERE group_id = v_base_group_id
          AND status != 'cancelled'
          AND (ticket_code = v_mem.sub_code OR v_mem.sub_code = ANY(covered_tickets))
      ) THEN
        v_covered_tickets := array_append(v_covered_tickets, v_mem.sub_code);
        EXIT WHEN array_length(v_covered_tickets, 1) >= v_new_count;
      END IF;
    END LOOP;
  END IF;

  -- 7. Kiểm tra từng món: tồn tại và is_available = true
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT exists (
      SELECT 1 FROM public.drink 
      WHERE id::text = (v_item->>'drink_id') 
        AND is_available = true
    ) INTO v_drink_exists;

    IF NOT v_drink_exists THEN
      RETURN jsonb_build_object(
        'success', false,
        'message', format('Món "%s" hiện đã hết hàng.', coalesce(v_item->>'drink_name', 'Đồ uống'))
      );
    END IF;
  END LOOP;

  -- 8. INSERT an toàn
  INSERT INTO public.drink_orders (
    group_id,
    table_id,
    items,
    total_quantity,
    is_premium,
    status,
    ticket_code,
    covered_tickets
  ) VALUES (
    v_base_group_id,
    v_table.id,
    p_items,
    v_new_count,
    false,
    'pending',
    v_ticket_code,
    v_covered_tickets
  )
  RETURNING id INTO v_new_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_new_order_id,
    'buyer_name', v_payment.buyer_name,
    'table_name', v_table.name,
    'total_quota', v_total_quota,
    'ordered_cups', v_ordered_count + v_new_count,
    'remaining_quota', GREATEST(0, v_remaining_quota - v_new_count),
    'message', 'Đặt nước thành công! Hậu cần đang chuẩn bị đồ uống.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.place_drink_order(text, text, text, text, jsonb) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6.1. HÀM RPC KIỂM TRA CHÉO TÌNH TRẠNG NƯỚC CỦA TỪNG VÉ CON (check_group_drink_status)
-- Cho phép chủ vé biết vé con nào đã đặt, vé nào chưa đặt, và cho phép đặt thêm
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_group_drink_status(p_group_id text, p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_phone text;
  v_raw_code text;
  v_base_group_id text;
  v_current_sub_code text := NULL;
  v_payment record;
  v_plan record;
  v_total_people int := 0;
  v_plan_people int := 1;
  v_plan_drink int := 1;
  v_cups_per_ticket int := 1;
  v_total_quota int := 0;
  v_ordered_count int := 0;
  v_remaining_quota int := 0;
  v_tickets jsonb := '[]'::jsonb;
  v_orders jsonb := '[]'::jsonb;
  v_mem record;
  v_matched_order record;
  v_idx int := 0;
BEGIN
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;

  v_raw_code := upper(btrim(coalesce(p_group_id, '')));
  IF v_raw_code ~ '^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}-[0-9]{2}$' THEN
    v_base_group_id := substring(v_raw_code from 1 for 14);
    v_current_sub_code := v_raw_code;
  ELSE
    v_base_group_id := v_raw_code;
    v_current_sub_code := v_raw_code || '-01';
  END IF;

  -- 1. Tìm thông tin thanh toán
  SELECT p.id, p.paid, p.buyer_name, p.buyer_phone, p.group_id INTO v_payment
  FROM public.payment p
  WHERE upper(p.group_id) = v_base_group_id
    AND (
      regexp_replace(p.buyer_phone, '\D', '', 'g') = v_clean_phone
      OR EXISTS (
        SELECT 1 FROM public.registration r 
        WHERE r.group_id = p.group_id 
          AND regexp_replace(r.phone, '\D', '', 'g') = v_clean_phone
      )
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy thông tin vé hoặc số điện thoại không khớp.');
  END IF;

  -- 2. Lấy thông tin plan
  SELECT pl.* INTO v_plan
  FROM public.registration r
  JOIN public.plan pl ON pl.id = r.plan_id
  WHERE upper(r.group_id) = v_base_group_id
  LIMIT 1;

  -- 3. Tính số lượng thành viên và hạn mức nước (chuẩn hóa theo gói vé)
  SELECT count(*) INTO v_total_people
  FROM public.registration
  WHERE upper(btrim(group_id)) = v_base_group_id;

  v_total_people := GREATEST(1, v_total_people);
  v_plan_people := GREATEST(1, coalesce(v_plan.people, 1));
  v_plan_drink := GREATEST(1, coalesce(v_plan.drink, v_plan_people));
  v_cups_per_ticket := GREATEST(1, ROUND(v_plan_drink::numeric / v_plan_people));
  v_total_quota := GREATEST(1, v_plan_drink * CEIL(v_total_people::numeric / v_plan_people));

  -- 4. Tổng số ly đã đặt của cả nhóm
  SELECT coalesce(SUM(total_quantity), 0) INTO v_ordered_count
  FROM public.drink_orders
  WHERE group_id = v_base_group_id
    AND status != 'cancelled';

  v_remaining_quota := GREATEST(0, v_total_quota - v_ordered_count);

  -- 5. Danh sách các đơn đang hoạt động của nhóm
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'status', o.status,
        'table_id', o.table_id,
        'table_name', t.name,
        'items', o.items,
        'total_quantity', o.total_quantity,
        'is_premium', o.is_premium,
        'ticket_code', o.ticket_code,
        'covered_tickets', o.covered_tickets,
        'created_at', o.created_at
      ) ORDER BY o.created_at DESC
    ),
    '[]'::jsonb
  ) INTO v_orders
  FROM public.drink_orders o
  JOIN public.event_table t ON t.id = o.table_id
  WHERE o.group_id = v_base_group_id
    AND o.status != 'cancelled';

  -- 6. Duyệt từng vé con để kiểm tra chéo
  FOR v_mem IN (
    SELECT r.id, r.name, r.phone,
           v_base_group_id || '-' || lpad(row_number() OVER (ORDER BY r.created_at ASC)::text, 2, '0') as sub_code,
           (row_number() OVER (ORDER BY r.created_at ASC) = 1) as is_leader,
           row_number() OVER (ORDER BY r.created_at ASC) as rnum
    FROM public.registration r
    WHERE upper(btrim(r.group_id)) = v_base_group_id
    ORDER BY r.created_at ASC
  ) LOOP
    v_idx := v_idx + 1;
    v_matched_order := NULL;

    -- Tìm đơn có chứa sub_code
    SELECT o.id, o.status, t.name as table_name, o.items, o.created_at
    INTO v_matched_order
    FROM public.drink_orders o
    JOIN public.event_table t ON t.id = o.table_id
    WHERE o.group_id = v_base_group_id
      AND o.status != 'cancelled'
      AND (
        o.ticket_code = v_mem.sub_code 
        OR v_mem.sub_code = ANY(o.covered_tickets)
        OR (
          -- Fallback cho đơn cũ chưa lưu ticket_code/covered_tickets: nếu tổng ly đã đặt >= rnum
          (o.ticket_code IS NULL OR o.covered_tickets = '{}') 
          AND v_ordered_count >= v_idx
        )
      )
    ORDER BY o.created_at ASC
    LIMIT 1;

    IF v_matched_order.id IS NOT NULL THEN
      v_tickets := v_tickets || jsonb_build_object(
        'ticket_code', v_mem.sub_code,
        'code', v_mem.sub_code,
        'name', v_mem.name,
        'is_leader', v_mem.is_leader,
        'has_ordered', true,
        'ordered', true,
        'order', jsonb_build_object(
          'id', v_matched_order.id,
          'status', v_matched_order.status,
          'table_name', v_matched_order.table_name,
          'items', v_matched_order.items,
          'created_at', v_matched_order.created_at
        )
      );
    ELSE
      v_tickets := v_tickets || jsonb_build_object(
        'ticket_code', v_mem.sub_code,
        'code', v_mem.sub_code,
        'name', v_mem.name,
        'is_leader', v_mem.is_leader,
        'has_ordered', false,
        'ordered', false,
        'order', null
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'group_id', v_base_group_id,
    'buyer_name', v_payment.buyer_name,
    'is_multi_ticket', (v_total_people > 1),
    'total_people', v_total_people,
    'total_members', v_total_people,
    'cups_per_ticket', v_cups_per_ticket,
    'total_quota', v_total_quota,
    'ordered_cups', v_ordered_count,
    'remaining_quota', v_remaining_quota,
    'can_order_more', (v_remaining_quota > 0),
    'current_sub_code', v_current_sub_code,
    'tickets', v_tickets,
    'orders', v_orders
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_group_drink_status(text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. HÀM RPC THEO DÕI TRẠNG THÁI ĐƠN NƯỚC (get_order_status)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_order_status(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
BEGIN
  IF p_order_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Mã đơn không hợp lệ.');
  END IF;

  SELECT o.id, o.status, o.total_quantity, o.items, o.is_premium, o.created_at, t.name AS table_name
  INTO v_order
  FROM public.drink_orders o
  JOIN public.event_table t ON t.id = o.table_id
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy đơn hàng.');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'id', v_order.id,
    'status', v_order.status,
    'total_quantity', v_order.total_quantity,
    'items', v_order.items,
    'is_premium', v_order.is_premium,
    'table_name', v_order.table_name,
    'created_at', v_order.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_order_status(uuid) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. HÀM RPC LẤY ĐƠN ĐANG HOẠT ĐỘNG CỦA MÃ VÉ (get_active_order_by_group)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_active_order_by_group(p_group_id text, p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
  v_clean_phone text;
  v_clean_group_id text;
BEGIN
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;
  v_clean_group_id := upper(btrim(coalesce(p_group_id, '')));

  SELECT o.id, o.status, o.total_quantity, o.items, o.is_premium, o.created_at, t.name AS table_name
  INTO v_order
  FROM public.drink_orders o
  JOIN public.payment p ON p.group_id = o.group_id
  JOIN public.event_table t ON t.id = o.table_id
  WHERE o.group_id = v_clean_group_id
    AND regexp_replace(p.buyer_phone, '\D', '', 'g') = v_clean_phone
    AND o.status != 'cancelled'
  ORDER BY o.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('has_order', false);
  END IF;

  RETURN jsonb_build_object(
    'has_order', true,
    'order', jsonb_build_object(
      'id', v_order.id,
      'status', v_order.status,
      'total_quantity', v_order.total_quantity,
      'items', v_order.items,
      'is_premium', v_order.is_premium,
      'table_name', v_order.table_name,
      'created_at', v_order.created_at
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_active_order_by_group(text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9. HÀM RPC HỦY ĐƠN TỪ NGƯỜI ĐẶT KHI ĐƠN CÒN CHỜ DUYỆT (cancel_drink_order_by_guest)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_drink_order_by_guest(
  p_order_id uuid,
  p_group_id text,
  p_phone text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_phone text;
  v_clean_group_id text;
  v_order record;
BEGIN
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;
  v_clean_group_id := upper(btrim(coalesce(p_group_id, '')));

  SELECT o.id, o.status
  INTO v_order
  FROM public.drink_orders o
  JOIN public.payment p ON p.group_id = o.group_id
  WHERE o.id = p_order_id
    AND o.group_id = v_clean_group_id
    AND regexp_replace(p.buyer_phone, '\D', '', 'g') = v_clean_phone;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy đơn hàng hoặc thông tin không khớp.');
  END IF;

  -- Chỉ cho phép người đặt hủy khi đơn còn đang ở trạng thái pending hoặc premium_call
  IF v_order.status NOT IN ('pending', 'premium_call') THEN
    RETURN jsonb_build_object('success', false, 'message', 'Đơn hàng đã được pha chế hoặc đang xử lý, không thể tự hủy.');
  END IF;

  UPDATE public.drink_orders
  SET status = 'cancelled', updated_at = (now() AT TIME ZONE 'utc')
  WHERE id = p_order_id;

  RETURN jsonb_build_object('success', true, 'message', 'Đã hủy đơn hàng thành công. Bạn có thể tiến hành đặt lại.');
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_drink_order_by_guest(uuid, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 10. HÀM RPC CHO PHÉP ADMIN XÓA ĐƠN ĐÃ HỦY (delete_cancelled_drink_order)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_cancelled_drink_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF p_order_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Mã đơn không hợp lệ.');
  END IF;

  SELECT status INTO v_status
  FROM public.drink_orders
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy đơn hàng trong hệ thống.');
  END IF;

  -- RÀNG BUỘC CHẶT CHẼ: Chỉ được phép xóa các đơn có status = 'cancelled'
  IF v_status != 'cancelled' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Chỉ có thể xóa các đơn hàng đã bị hủy.');
  END IF;

  DELETE FROM public.drink_orders WHERE id = p_order_id;

  RETURN jsonb_build_object('success', true, 'message', 'Đã xóa đơn đã hủy thành công.');
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_cancelled_drink_order(uuid) TO authenticated, anon;


