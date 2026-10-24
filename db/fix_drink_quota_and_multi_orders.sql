-- =============================================================================
-- WORKSHOP TÒ HE - FIX CHUẨN HÓA 100% KHỚP VỚI SCHEMA SUPABASE THỰC TẾ
-- Bảng drink_orders chỉ có 8 cột: id, group_id, items, total_quantity, status, is_premium, created_at, updated_at
-- Tuyệt đối KHÔNG có: customer_name, customer_phone, table_id, table_code, sig
-- Thông tin khách (name, phone) được JOIN từ bảng public.payment qua group_id
-- =============================================================================

-- 1. XÓA BỎ MỌI OVERLOAD CŨ CỦA place_drink_order ĐỂ TRÁNH XUNG ĐỘT
DROP FUNCTION IF EXISTS public.place_drink_order(text, text, jsonb, text, text);
DROP FUNCTION IF EXISTS public.place_drink_order(text, text, text, text, jsonb, text, text);
DROP FUNCTION IF EXISTS public.place_drink_order(text, text, jsonb, text, text, text, text);
DROP FUNCTION IF EXISTS public.place_drink_order(text, text, text, text, jsonb, text);
DROP FUNCTION IF EXISTS public.place_drink_order(text, text, jsonb, text);
DROP FUNCTION IF EXISTS public.place_drink_order(text, text, jsonb);

DROP FUNCTION IF EXISTS public.request_premium_service(text, text, text, text, text);
DROP FUNCTION IF EXISTS public.request_premium_service(text, text, text, text);
DROP FUNCTION IF EXISTS public.request_premium_service(text, text, text);
DROP FUNCTION IF EXISTS public.request_premium_service(text, text);

DROP FUNCTION IF EXISTS public.verify_and_get_table(text, text);
DROP FUNCTION IF EXISTS public.get_table_signature(text);

-- 2. ĐẢM BẢO CÁC CỘT RÁC ĐÃ BỊ XÓA KHỎI drink_orders
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS customer_name CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS customer_phone CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS table_id CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS table_code CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS table_number CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS ticket_code CASCADE;
ALTER TABLE public.drink_orders DROP COLUMN IF EXISTS covered_tickets CASCADE;

-- 3. TẠO HÀM place_drink_order CHUẨN XÁC 100% THEO SCHEMA THỰC TẾ
CREATE OR REPLACE FUNCTION public.place_drink_order(
  p_phone text,
  p_group_id text,
  p_items jsonb DEFAULT '[]'::jsonb,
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
  v_plan record;
  v_new_order_id uuid;
  v_new_count int := 0;
  v_total_quota int := 0;
  v_ordered_count int := 0;
  v_remaining_quota int := 0;
  v_plan_drink int := 1;
  v_plan_people int := 1;
  v_member_count int := 0;
BEGIN
  -- 1. Kiểm tra mã bí mật sự kiện (nếu có truyền)
  IF p_code IS NOT NULL AND btrim(p_code) != '' AND btrim(p_code) != 'tohe2026' THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Mã xác thực sự kiện không hợp lệ hoặc đã hết phiên. Vui lòng thử lại.'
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

  -- 4. Chuẩn hóa mã vé: lấy base group_id 14 ký tự (bỏ đuôi -01, -02 nếu có)
  v_raw_code := upper(btrim(coalesce(p_group_id, '')));
  IF v_raw_code != '' THEN
    IF v_raw_code ~ '^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}-[0-9]{2}$' THEN
      v_base_group_id := substring(v_raw_code from 1 for 14);
    ELSE
      v_base_group_id := v_raw_code;
    END IF;
  ELSIF v_clean_phone != '' THEN
    SELECT p.group_id INTO v_base_group_id
    FROM public.payment p
    WHERE p.paid = true
      AND (
        regexp_replace(p.buyer_phone, '\D', '', 'g') = v_clean_phone
        OR EXISTS (
          SELECT 1 FROM public.registration r
          WHERE upper(r.group_id) = upper(p.group_id)
            AND regexp_replace(coalesce(r.phone, ''), '\D', '', 'g') = v_clean_phone
        )
      )
    ORDER BY p.created_at DESC
    LIMIT 1;
  END IF;

  -- 5. Kiểm tra vé và hạn mức số ly (quota) từ bảng payment & registration
  IF v_base_group_id IS NOT NULL THEN
    SELECT p.id, p.paid, p.buyer_name, p.buyer_phone, p.amount
    INTO v_payment
    FROM public.payment p
    WHERE upper(p.group_id) = v_base_group_id
    ORDER BY p.created_at DESC
    LIMIT 1;

    IF FOUND THEN
      -- Lấy thông tin plan của vé
      SELECT pl.* INTO v_plan
      FROM public.registration r
      JOIN public.plan pl ON pl.id = r.plan_id
      WHERE upper(r.group_id) = v_base_group_id
      LIMIT 1;

      v_plan_people := GREATEST(1, coalesce(v_plan.people, 1));
      v_plan_drink := GREATEST(1, coalesce(v_plan.drink, v_plan_people));

      -- Đếm số người đăng ký theo group_id
      SELECT count(*) INTO v_member_count
      FROM public.registration
      WHERE upper(group_id) = v_base_group_id;

      v_member_count := GREATEST(1, v_member_count);

      -- Tổng hạn mức ly: đúng số ly của gói (không bị nhân chéo với số thành viên)
      v_total_quota := GREATEST(1, v_plan_drink * CEIL(v_member_count::numeric / v_plan_people));

      -- Đếm số ly đã đặt trước đó trong các đơn hợp lệ (bỏ qua đơn cancelled)
      SELECT coalesce(sum(total_quantity), 0) INTO v_ordered_count
      FROM public.drink_orders
      WHERE upper(group_id) = v_base_group_id
        AND status != 'cancelled';

      v_remaining_quota := GREATEST(0, v_total_quota - v_ordered_count);

      -- Kiểm tra nếu đặt vượt quá hạn mức vé
      IF v_new_count > v_remaining_quota THEN
        RETURN jsonb_build_object(
          'success', false,
          'message', format('Hạn mức của vé chỉ còn %s ly (bạn đang chọn %s ly). Vui lòng điều chỉnh lại số lượng.', v_remaining_quota, v_new_count)
        );
      END IF;
    END IF;
  END IF;

  -- 6. TẠO ĐƠN NƯỚC: CHỈ INSERT VÀO CÁC CỘT THỰC TẾ ĐANG CÓ
  INSERT INTO public.drink_orders (
    group_id,
    items,
    total_quantity,
    status
  ) VALUES (
    v_base_group_id,
    p_items,
    v_new_count,
    'pending'
  )
  RETURNING id INTO v_new_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_new_order_id,
    'group_id', v_base_group_id,
    'total_quantity', v_new_count,
    'ordered_cups', v_ordered_count + v_new_count,
    'remaining_quota', GREATEST(0, v_remaining_quota - v_new_count),
    'message', 'Đặt nước thành công! Quán đang chuẩn bị đồ uống.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.place_drink_order(text, text, jsonb, text) TO anon, authenticated;

-- 4. TẠO LẠI HÀM get_active_order_by_group: TRẢ VỀ TOÀN BỘ CÁC ĐƠN ĐANG CÓ, LẤY TÊN/SĐT TỪ PAYMENT
CREATE OR REPLACE FUNCTION public.get_active_order_by_group(p_group_id text, p_phone text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_phone text;
  v_clean_group_id text;
  v_orders jsonb := '[]'::jsonb;
  v_latest_order jsonb := NULL;
  v_total_ordered int := 0;
  v_all_items jsonb := '[]'::jsonb;
  v_rec record;
BEGIN
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;
  
  v_clean_group_id := upper(btrim(coalesce(p_group_id, '')));
  IF v_clean_group_id ~ '^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}-[0-9]{2}$' THEN
    v_clean_group_id := substring(v_clean_group_id from 1 for 14);
  END IF;

  FOR v_rec IN (
    SELECT o.id, o.status, o.total_quantity, o.items, o.is_premium, o.created_at,
           o.group_id, p.buyer_name, p.buyer_phone
    FROM public.drink_orders o
    LEFT JOIN public.payment p ON upper(p.group_id) = upper(o.group_id)
    WHERE (
      (v_clean_group_id != '' AND upper(o.group_id) = v_clean_group_id)
      OR
      (v_clean_phone != '' AND (
        (p.buyer_phone IS NOT NULL AND regexp_replace(p.buyer_phone, '\D', '', 'g') = v_clean_phone)
        OR EXISTS (
          SELECT 1 FROM public.registration r
          WHERE upper(r.group_id) = upper(o.group_id)
            AND regexp_replace(coalesce(r.phone, ''), '\D', '', 'g') = v_clean_phone
        )
      ))
    )
      AND o.status != 'cancelled'
    ORDER BY o.created_at ASC
  ) LOOP
    v_total_ordered := v_total_ordered + coalesce(v_rec.total_quantity, 1);
    
    -- Gom toàn bộ món của tất cả các đơn hợp lệ
    IF v_rec.items IS NOT NULL AND jsonb_typeof(v_rec.items) = 'array' THEN
      v_all_items := v_all_items || v_rec.items;
    END IF;

    -- Thêm đơn vào danh sách
    v_orders := v_orders || jsonb_build_object(
      'id', v_rec.id,
      'status', v_rec.status,
      'total_quantity', v_rec.total_quantity,
      'items', v_rec.items,
      'is_premium', v_rec.is_premium,
      'group_id', v_rec.group_id,
      'buyer_name', v_rec.buyer_name,
      'buyer_phone', v_rec.buyer_phone,
      'created_at', v_rec.created_at
    );

    -- Đơn mới nhất
    v_latest_order := jsonb_build_object(
      'id', v_rec.id,
      'status', v_rec.status,
      'total_quantity', v_rec.total_quantity,
      'items', v_rec.items,
      'is_premium', v_rec.is_premium,
      'group_id', v_rec.group_id,
      'buyer_name', v_rec.buyer_name,
      'buyer_phone', v_rec.buyer_phone,
      'created_at', v_rec.created_at
    );
  END LOOP;

  IF jsonb_array_length(v_orders) = 0 THEN
    RETURN jsonb_build_object(
      'has_order', false,
      'total_ordered_cups', 0,
      'orders', '[]'::jsonb,
      'all_items', '[]'::jsonb
    );
  END IF;

  RETURN jsonb_build_object(
    'has_order', true,
    'total_ordered_cups', v_total_ordered,
    'order', v_latest_order,
    'orders', v_orders,
    'all_items', v_all_items
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_active_order_by_group(text, text) TO anon, authenticated;

-- 5. SỬA HÀM check_group_drink_status
CREATE OR REPLACE FUNCTION public.check_group_drink_status(p_group_id text, p_phone text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_phone text;
  v_raw_code text;
  v_base_group_id text;
  v_payment record;
  v_plan record;
  v_total_people int := 0;
  v_plan_people int := 1;
  v_plan_drink int := 1;
  v_total_quota int := 0;
  v_ordered_count int := 0;
  v_remaining_quota int := 0;
  v_orders jsonb := '[]'::jsonb;
BEGIN
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;

  v_raw_code := upper(btrim(coalesce(p_group_id, '')));
  IF v_raw_code ~ '^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}-[0-9]{2}$' THEN
    v_base_group_id := substring(v_raw_code from 1 for 14);
  ELSE
    v_base_group_id := v_raw_code;
  END IF;

  -- 1. Tìm thông tin thanh toán (hỗ trợ theo mã vé hoặc SĐT người mua & thành viên)
  SELECT p.id, p.paid, p.buyer_name, p.buyer_phone, p.group_id INTO v_payment
  FROM public.payment p
  WHERE upper(p.group_id) = v_base_group_id
  LIMIT 1;

  IF NOT FOUND AND v_clean_phone != '' THEN
    SELECT p.id, p.paid, p.buyer_name, p.buyer_phone, p.group_id INTO v_payment
    FROM public.payment p
    WHERE p.paid = true
      AND (
        regexp_replace(p.buyer_phone, '\D', '', 'g') = v_clean_phone
        OR EXISTS (
          SELECT 1 FROM public.registration r
          WHERE upper(r.group_id) = upper(p.group_id)
            AND regexp_replace(coalesce(r.phone, ''), '\D', '', 'g') = v_clean_phone
        )
      )
    ORDER BY p.created_at DESC
    LIMIT 1;

    IF FOUND THEN
      v_base_group_id := upper(v_payment.group_id);
    END IF;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy thông tin vé.');
  END IF;

  -- 2. Lấy thông tin plan
  SELECT pl.* INTO v_plan
  FROM public.registration r
  JOIN public.plan pl ON pl.id = r.plan_id
  WHERE upper(r.group_id) = v_base_group_id
  LIMIT 1;

  -- 3. Tính số lượng thành viên và hạn mức
  SELECT count(*) INTO v_total_people
  FROM public.registration
  WHERE upper(btrim(group_id)) = v_base_group_id;

  v_total_people := GREATEST(1, v_total_people);
  v_plan_people := GREATEST(1, coalesce(v_plan.people, 1));
  v_plan_drink := GREATEST(1, coalesce(v_plan.drink, v_plan_people));
  v_total_quota := GREATEST(1, v_plan_drink * CEIL(v_total_people::numeric / v_plan_people));

  -- 4. Tổng số ly đã đặt của cả nhóm (không tính cancelled)
  SELECT coalesce(SUM(total_quantity), 0) INTO v_ordered_count
  FROM public.drink_orders
  WHERE upper(group_id) = v_base_group_id
    AND status != 'cancelled';

  v_remaining_quota := GREATEST(0, v_total_quota - v_ordered_count);

  -- 5. Lấy danh sách các đơn hợp lệ của nhóm
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'status', o.status,
        'items', o.items,
        'total_quantity', o.total_quantity,
        'created_at', o.created_at
      ) ORDER BY o.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_orders
  FROM public.drink_orders o
  WHERE upper(o.group_id) = v_base_group_id
    AND o.status != 'cancelled';

  RETURN jsonb_build_object(
    'success', true,
    'group_id', v_base_group_id,
    'buyer_name', v_payment.buyer_name,
    'total_quota', v_total_quota,
    'ordered_cups', v_ordered_count,
    'remaining_quota', v_remaining_quota,
    'can_order_more', (v_remaining_quota > 0),
    'orders', v_orders
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_group_drink_status(text, text) TO anon, authenticated;
