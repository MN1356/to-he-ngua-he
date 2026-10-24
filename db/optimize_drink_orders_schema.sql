-- ==============================================================================
-- WORKSHOP TÒ HE NGỰA HÉ - TỐI ƯU HÓA SCHEMA VÀ RPCS ORDER NƯỚC (CLEAN & MINIMAL)
-- File: db/optimize_drink_orders_schema.sql
-- Mô tả:
-- - Bảng drink_orders CHỈ GIỮ 8 CỘT DUY NHẤT:
--   id, group_id, items, total_quantity, status, is_premium, created_at, updated_at
-- - Bỏ customer_name và customer_phone (lấy trực tiếp từ payment qua group_id)
-- - Bỏ table_id, table_number, ticket_code, covered_tickets
-- ==============================================================================

-- 1. DỌN DẸP BẢNG DRINK_ORDERS (XÓA CÁC CỘT RÁC LỊCH SỬ & DỮ LIỆU DƯ THỪA)
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS table_id CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS table_number CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS ticket_code CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS covered_tickets CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS customer_name CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS customer_phone CASCADE;

-- Đảm bảo group_id và status
ALTER TABLE public.drink_orders ALTER COLUMN group_id DROP NOT NULL;
ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS is_premium boolean NOT NULL DEFAULT false;

-- Đánh index cho các trường tra cứu chính
CREATE INDEX IF NOT EXISTS idx_drink_orders_group_id ON public.drink_orders(group_id);
CREATE INDEX IF NOT EXISTS idx_drink_orders_status ON public.drink_orders(status);
CREATE INDEX IF NOT EXISTS idx_drink_orders_created ON public.drink_orders(created_at DESC);

-- Xóa bảng event_table cũ vì đã chuyển sang 1 mã QR duy nhất
DROP TABLE IF EXISTS public.event_table CASCADE;

-- Xóa các hàm thừa thãi cũ
DROP FUNCTION IF EXISTS public.get_table_signature(text);
DROP FUNCTION IF EXISTS public.verify_and_get_table(text, text);
DROP FUNCTION IF EXISTS public.cancel_drink_order_by_guest(uuid, text, text);

-- 2. HÀM ĐẶT NƯỚC RÚT GỌN TỐI ĐA (PLACE_DRINK_ORDER)
CREATE OR REPLACE FUNCTION public.place_drink_order(
  p_phone text,
  p_group_id text,
  p_items jsonb,
  p_customer_name text DEFAULT NULL,
  p_code text DEFAULT NULL,
  p_table_code text DEFAULT NULL,
  p_sig text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_phone text;
  v_base_group_id text := NULL;
  v_new_order_id uuid;
  v_new_count int;
  v_total_quota int := 0;
  v_ordered_count int := 0;
  v_remaining_quota int := 0;
  v_plan_drink int := 1;
  v_member_count int := 0;
  v_payment record;
BEGIN
  -- 1. Kiểm tra mã sự kiện
  IF p_code IS NULL OR btrim(p_code) != 'tohe2026' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Mã xác thực sự kiện không hợp lệ.');
  END IF;

  -- 2. Kiểm tra danh sách món
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'Danh sách món nước không được để trống.');
  END IF;
  v_new_count := jsonb_array_length(p_items);

  -- 3. Chuẩn hóa SĐT
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;

  -- 4. Chuẩn hóa Mã vé (group_id)
  v_base_group_id := upper(btrim(coalesce(p_group_id, '')));
  IF v_base_group_id ~ '^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}-[0-9]{2}$' THEN
    v_base_group_id := substring(v_base_group_id from 1 for 14);
  END IF;

  -- Nếu không có group_id nhưng có SĐT, tự động tìm vé đã thanh toán
  IF v_base_group_id = '' AND v_clean_phone != '' THEN
    SELECT group_id INTO v_base_group_id
    FROM public.payment
    WHERE regexp_replace(buyer_phone, '\D', '', 'g') = v_clean_phone
      AND paid = true
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  -- 5. Kiểm tra hạn mức vé (Quota) nếu có vé
  IF v_base_group_id IS NOT NULL AND v_base_group_id != '' THEN
    SELECT p.buyer_name, coalesce(pl.drink, 1) AS drink, coalesce(pl.people, 1) AS people
    INTO v_payment
    FROM public.payment p
    LEFT JOIN public.registration r ON r.group_id = p.group_id
    LEFT JOIN public.plan pl ON pl.id = r.plan_id
    WHERE upper(p.group_id) = v_base_group_id
    ORDER BY p.created_at DESC
    LIMIT 1;

    IF FOUND THEN
      v_plan_drink := coalesce(v_payment.drink, 1);

      SELECT count(*) INTO v_member_count
      FROM public.registration
      WHERE upper(group_id) = v_base_group_id;

      IF v_member_count > 0 THEN
        v_total_quota := v_member_count * v_plan_drink;
      ELSE
        v_total_quota := coalesce(v_payment.people, 1) * v_plan_drink;
      END IF;

      -- Đếm số ly đã đặt (bỏ qua đơn đã hủy)
      SELECT coalesce(sum(total_quantity), 0) INTO v_ordered_count
      FROM public.drink_orders
      WHERE upper(group_id) = v_base_group_id
        AND status != 'cancelled';

      v_remaining_quota := GREATEST(0, v_total_quota - v_ordered_count);

      IF v_new_count > v_remaining_quota THEN
        RETURN jsonb_build_object(
          'success', false,
          'message', format('Vé chỉ còn lại %s ly (bạn đang chọn %s ly). Vui lòng điều chỉnh số lượng.', v_remaining_quota, v_new_count)
        );
      END IF;
    END IF;
  END IF;

  -- 6. Tạo đơn (CHỈ LƯU GROUP_ID, ITEMS, QUANTITY, STATUS - KHÔNG LƯU NAME/PHONE THỪA)
  INSERT INTO public.drink_orders (
    group_id,
    items,
    total_quantity,
    status
  ) VALUES (
    nullif(v_base_group_id, ''),
    p_items,
    v_new_count,
    'pending'
  )
  RETURNING id INTO v_new_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_new_order_id,
    'group_id', v_base_group_id,
    'message', 'Đặt nước thành công!'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.place_drink_order(text, text, jsonb, text, text, text, text) TO anon, authenticated;

-- 3. HÀM GET_ORDER_STATUS RÚT GỌN (LẤY TÊN KHÁCH TRỰC TIẾP TỪ PAYMENT)
CREATE OR REPLACE FUNCTION public.get_order_status(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
BEGIN
  SELECT o.id, o.status, o.total_quantity, o.items, o.is_premium, o.group_id, o.created_at,
         p.buyer_name, p.buyer_phone
  INTO v_order
  FROM public.drink_orders o
  LEFT JOIN public.payment p ON p.group_id = o.group_id
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy đơn.');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'id', v_order.id,
    'status', v_order.status,
    'total_quantity', v_order.total_quantity,
    'items', v_order.items,
    'is_premium', v_order.is_premium,
    'group_id', v_order.group_id,
    'customer_name', v_order.buyer_name,
    'customer_phone', v_order.buyer_phone,
    'created_at', v_order.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_order_status(uuid) TO anon, authenticated;

-- 4. HÀM GET_ACTIVE_ORDER_BY_GROUP RÚT GỌN (LẤY TÊN KHÁCH TỪ PAYMENT)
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

  IF v_clean_group_id = '' AND v_clean_phone != '' THEN
    SELECT group_id INTO v_clean_group_id
    FROM public.payment
    WHERE regexp_replace(buyer_phone, '\D', '', 'g') = v_clean_phone
      AND paid = true
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  SELECT o.id, o.status, o.total_quantity, o.items, o.is_premium, o.group_id, o.created_at,
         p.buyer_name, p.buyer_phone
  INTO v_order
  FROM public.drink_orders o
  LEFT JOIN public.payment p ON p.group_id = o.group_id
  WHERE (
    (v_clean_group_id != '' AND upper(o.group_id) = v_clean_group_id)
    OR
    (v_clean_phone != '' AND regexp_replace(coalesce(p.buyer_phone, ''), '\D', '', 'g') = v_clean_phone)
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
      'customer_name', v_order.buyer_name,
      'customer_phone', v_order.buyer_phone,
      'created_at', v_order.created_at
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_active_order_by_group(text, text) TO anon, authenticated;
