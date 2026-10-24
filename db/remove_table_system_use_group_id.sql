-- ==============================================================================
-- WORKSHOP TÒ HE NGỰA HÉ - BỎ HỆ THỐNG QUẢN LÝ BÀN, 1 MÃ QR CHUNG & QUẢN LÝ THEO GROUP_ID
-- File: db/remove_table_system_use_group_id.sql
-- Mô tả:
-- 1. Bỏ ràng buộc table_id trên bảng drink_orders (table_id NULL)
-- 2. Đảm bảo các cột group_id, customer_name, customer_phone đầy đủ index
-- 3. Cập nhật place_drink_order:
--    - Không còn yêu cầu bàn/thẻ bàn
--    - Xác thực mã bảo mật sự kiện p_code
--    - Kiểm tra quota thức uống theo vé payment & group_id
-- 4. Cập nhật request_premium_service:
--    - Xác thực p_code, ghi nhận theo group_id
-- 5. Cập nhật get_order_status & get_active_order_by_group:
--    - LEFT JOIN sang event_table để không bị lỗi khi table_id là NULL
--    - Trả về customer_name, customer_phone, group_id
-- 6. Hàm lấy mã bảo mật sự kiện cho Admin đã đăng nhập: get_order_secret_code
-- 7. Hàm kiểm tra mã bảo mật: verify_order_secret
-- ==============================================================================

-- 1. CẬP NHẬT CẤU TRÚC BẢNG DRINK_ORDERS
ALTER TABLE public.drink_orders ALTER COLUMN table_id DROP NOT NULL;
ALTER TABLE public.drink_orders ALTER COLUMN group_id DROP NOT NULL;

ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS customer_name text NULL;
ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS customer_phone text NULL;
ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS table_number text NULL;

CREATE INDEX IF NOT EXISTS idx_drink_orders_group_id ON public.drink_orders(group_id);
CREATE INDEX IF NOT EXISTS idx_drink_orders_cust_phone ON public.drink_orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_drink_orders_cust_name ON public.drink_orders(customer_name);
CREATE INDEX IF NOT EXISTS idx_drink_orders_created ON public.drink_orders(created_at DESC);

-- 2. HÀM LẤY MÃ BÍ MẬT DÀNH CHO ADMIN (CHỈ AUTHENTICATED MỚI GỌI ĐƯỢC)
CREATE OR REPLACE FUNCTION public.get_order_secret_code()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'tohe2026'::text;
$$;

REVOKE ALL ON FUNCTION public.get_order_secret_code() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_secret_code() TO authenticated;

-- 3. HÀM XÁC THỰC MÃ BÍ MẬT SỰ KIỆN (ROLE ANON & AUTHENTICATED)
CREATE OR REPLACE FUNCTION public.verify_order_secret(p_code text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(btrim(p_code), '') = 'tohe2026';
$$;

GRANT EXECUTE ON FUNCTION public.verify_order_secret(text) TO anon, authenticated;

-- 4. CẬP NHẬT HÀM PLACE_DRINK_ORDER: ĐẶT NƯỚC THEO GROUP_ID, BẢO MẬT P_CODE
CREATE OR REPLACE FUNCTION public.place_drink_order(
  p_phone text,
  p_group_id text,
  p_table_code text DEFAULT NULL,
  p_sig text DEFAULT NULL,
  p_items jsonb DEFAULT '[]'::jsonb,
  p_customer_name text DEFAULT NULL,
  p_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_phone text;
  v_raw_code text;
  v_base_group_id text := NULL;
  v_payment record;
  v_new_order_id uuid;
  v_new_count int := 0;
  v_cust_name text := NULL;
  v_total_quota int := 0;
  v_ordered_count int := 0;
  v_remaining_quota int := 0;
  v_plan_drink int := 1;
  v_member_count int := 0;
BEGIN
  -- 1. Kiểm tra mã bí mật truy cập sự kiện
  IF p_code IS NULL OR btrim(p_code) != 'tohe2026' THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Mã xác thực sự kiện không hợp lệ hoặc đã hết phiên. Vui lòng quét lại mã QR tại quầy sự kiện.'
    );
  END IF;

  -- 2. Chuẩn hóa SĐT
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;

  -- 3. Chuẩn hóa danh sách món
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'Danh sách món nước không được để trống.');
  END IF;
  v_new_count := jsonb_array_length(p_items);

  -- 4. Chuẩn hóa mã vé / group_id
  v_raw_code := upper(btrim(coalesce(p_group_id, '')));
  IF v_raw_code != '' THEN
    IF v_raw_code ~ '^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}-[0-9]{2}$' THEN
      v_base_group_id := substring(v_raw_code from 1 for 14);
    ELSE
      v_base_group_id := v_raw_code;
    END IF;
  ELSIF v_clean_phone != '' THEN
    -- Thử tự động tìm vé đã thanh toán theo SĐT
    SELECT group_id INTO v_base_group_id
    FROM public.payment
    WHERE regexp_replace(buyer_phone, '\D', '', 'g') = v_clean_phone
      AND paid = true
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  -- 5. Kiểm tra vé và hạn mức số ly (quota)
  IF v_base_group_id IS NOT NULL THEN
    SELECT p.id, p.paid, p.buyer_name, pl.name AS plan_name, coalesce(pl.drink, 1) AS drink, coalesce(pl.people, 1) AS people
    INTO v_payment
    FROM public.payment p
    LEFT JOIN public.registration r ON r.group_id = p.group_id
    LEFT JOIN public.plan pl ON pl.id = r.plan_id
    WHERE upper(p.group_id) = v_base_group_id
    ORDER BY p.created_at DESC
    LIMIT 1;

    IF FOUND THEN
      v_cust_name := v_payment.buyer_name;
      v_plan_drink := coalesce(v_payment.drink, 1);

      -- Đếm số người đăng ký theo group_id
      SELECT count(*) INTO v_member_count
      FROM public.registration
      WHERE upper(group_id) = v_base_group_id;

      IF v_member_count > 0 THEN
        v_total_quota := v_member_count * v_plan_drink;
      ELSE
        v_total_quota := coalesce(v_payment.people, 1) * v_plan_drink;
      END IF;

      -- Đếm số ly đã đặt trước đó (không tính các đơn đã hủy)
      SELECT coalesce(sum(total_quantity), 0) INTO v_ordered_count
      FROM public.drink_orders
      WHERE upper(group_id) = v_base_group_id
        AND status != 'cancelled';

      v_remaining_quota := v_total_quota - v_ordered_count;
      IF v_remaining_quota < 0 THEN
        v_remaining_quota := 0;
      END IF;

      -- Kiểm tra nếu đặt vượt quá hạn mức vé
      IF v_new_count > v_remaining_quota THEN
        RETURN jsonb_build_object(
          'success', false,
          'message', format('Hạn mức của vé chỉ còn %s ly (bạn đang chọn %s ly). Vui lòng điều chỉnh lại số lượng.', v_remaining_quota, v_new_count)
        );
      END IF;
    END IF;
  END IF;

  -- Gán tên khách hiển thị
  IF p_customer_name IS NOT NULL AND btrim(p_customer_name) != '' THEN
    v_cust_name := btrim(p_customer_name);
  END IF;
  IF v_cust_name IS NULL OR v_cust_name = '' THEN
    v_cust_name := 'Khách tham gia';
  END IF;

  -- 6. Tạo đơn nước trong bảng drink_orders (không cần table_id)
  INSERT INTO public.drink_orders (
    group_id,
    table_id,
    items,
    total_quantity,
    status,
    customer_name,
    customer_phone
  ) VALUES (
    v_base_group_id,
    NULL,
    p_items,
    v_new_count,
    'pending',
    v_cust_name,
    v_clean_phone
  )
  RETURNING id INTO v_new_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_new_order_id,
    'group_id', v_base_group_id,
    'customer_name', v_cust_name,
    'message', 'Đặt nước thành công! Đơn của bạn đã được chuyển tới quầy pha chế.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.place_drink_order(text, text, text, text, jsonb, text, text) TO anon, authenticated;

-- 5. CẬP NHẬT HÀM REQUEST_PREMIUM_SERVICE: PHỤC VỤ KHÁCH PREMIUM
CREATE OR REPLACE FUNCTION public.request_premium_service(
  p_phone text,
  p_group_id text,
  p_table_code text DEFAULT NULL,
  p_sig text DEFAULT NULL,
  p_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_phone text;
  v_clean_group_id text;
  v_new_order_id uuid;
  v_payment record;
  v_cust_name text := NULL;
BEGIN
  -- Kiểm tra mã bảo mật sự kiện
  IF p_code IS NULL OR btrim(p_code) != 'tohe2026' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Mã xác thực sự kiện không hợp lệ.');
  END IF;

  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_clean_group_id := upper(btrim(coalesce(p_group_id, '')));

  IF v_clean_group_id != '' THEN
    SELECT buyer_name INTO v_cust_name
    FROM public.payment
    WHERE upper(group_id) = v_clean_group_id
    LIMIT 1;
  END IF;

  INSERT INTO public.drink_orders (
    group_id,
    table_id,
    items,
    total_quantity,
    is_premium,
    status,
    customer_name,
    customer_phone
  ) VALUES (
    nullif(v_clean_group_id, ''),
    NULL,
    '[]'::jsonb,
    1,
    true,
    'premium_call',
    coalesce(v_cust_name, 'Khách Premium'),
    v_clean_phone
  )
  RETURNING id INTO v_new_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_new_order_id,
    'message', 'Yêu cầu hỗ trợ đã được gửi tới quầy bar thành công!'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_premium_service(text, text, text, text, text) TO anon, authenticated;

-- 6. CẬP NHẬT GET_ORDER_STATUS (DÙNG LEFT JOIN VÀ TRẢ VỀ THÔNG TIN KHÁCH)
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

  SELECT o.id, o.status, o.total_quantity, o.items, o.is_premium, o.created_at,
         o.group_id, o.customer_name, o.customer_phone
  INTO v_order
  FROM public.drink_orders o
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
    'group_id', v_order.group_id,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'created_at', v_order.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_order_status(uuid) TO anon, authenticated;

-- 7. CẬP NHẬT GET_ACTIVE_ORDER_BY_GROUP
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

  SELECT o.id, o.status, o.total_quantity, o.items, o.is_premium, o.created_at,
         o.group_id, o.customer_name, o.customer_phone
  INTO v_order
  FROM public.drink_orders o
  WHERE (
    (v_clean_group_id != '' AND upper(o.group_id) = v_clean_group_id)
    OR
    (v_clean_phone != '' AND regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g') = v_clean_phone)
  )
    AND o.status NOT IN ('delivered', 'cancelled')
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
      'group_id', v_order.group_id,
      'customer_name', v_order.customer_name,
      'customer_phone', v_order.customer_phone,
      'created_at', v_order.created_at
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_active_order_by_group(text, text) TO anon, authenticated;
