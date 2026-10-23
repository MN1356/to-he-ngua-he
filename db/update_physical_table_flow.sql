-- ==============================================================================
-- WORKSHOP TÒ HE NGỰA HÉ - NÂNG CẤP LUỒNG ORDER THEO THẺ BÀN VẬT LÝ TÁI SỬ DỤNG
-- File: db/update_physical_table_flow.sql
-- ==============================================================================

-- 1. Cho phép bảng drink_orders lưu trực tiếp tên khách, SĐT và số thẻ bàn
ALTER TABLE public.drink_orders ALTER COLUMN group_id DROP NOT NULL;
ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS customer_name text NULL;
ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS customer_phone text NULL;
ALTER TABLE public.drink_orders ADD COLUMN IF NOT EXISTS table_number text NULL;

-- 2. Cập nhật hàm place_drink_order để hỗ trợ số thẻ bàn vật lý trực tiếp
-- Cho phép p_sig rỗng hoặc tính theo số thẻ bàn, tự động ánh xạ số bàn (VD: '5' -> '05')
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
  v_table record;
  v_clean_phone text;
  v_raw_code text;
  v_base_group_id text := NULL;
  v_norm_table_code text;
  v_payment record;
  v_new_order_id uuid;
  v_member_count int := 0;
  v_plan_people int := 1;
  v_plan_drink int := 1;
  v_cups_per_ticket int := 1;
  v_total_quota int := 0;
  v_ordered_count int := 0;
  v_remaining_quota int := 0;
  v_new_count int := 0;
  v_cust_name text := NULL;
BEGIN
  -- 1. Chuẩn hóa mã thẻ bàn (VD: '5' -> '05')
  v_norm_table_code := btrim(coalesce(p_table_code, ''));
  IF v_norm_table_code ~ '^\d+$' AND length(v_norm_table_code) = 1 THEN
    v_norm_table_code := '0' || v_norm_table_code;
  END IF;

  IF v_norm_table_code = '' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Vui lòng nhập Số thẻ bàn vật lý bạn nhận được tại quầy.');
  END IF;

  -- 2. Tìm hoặc tạo bàn tương ứng trong event_table
  SELECT id, name, is_active INTO v_table
  FROM public.event_table
  WHERE code = v_norm_table_code OR code = btrim(p_table_code)
  LIMIT 1;

  IF NOT FOUND THEN
    -- Tự động tạo bàn nếu quầy dùng số thẻ mới chưa có trong danh mục (VD: Thẻ 21..50)
    INSERT INTO public.event_table (code, name, is_active, sort_order)
    VALUES (v_norm_table_code, 'Thẻ bàn ' || v_norm_table_code, true, 99)
    RETURNING id, name, is_active INTO v_table;
  END IF;

  -- 3. Chuẩn hóa SĐT
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || substring(v_clean_phone FROM 3);
  END IF;

  -- 4. Chuẩn hóa danh sách món
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'Danh sách món nước không được để trống.');
  END IF;
  v_new_count := jsonb_array_length(p_items);

  -- 5. Kiểm tra vé (nếu có p_group_id hoặc tìm thấy vé đã thanh toán qua SĐT)
  v_raw_code := upper(btrim(coalesce(p_group_id, '')));
  IF v_raw_code != '' THEN
    IF v_raw_code ~ '^THNH-[A-Z0-9]{4}-[A-Z0-9]{4}-[0-9]{2}$' THEN
      v_base_group_id := substring(v_raw_code from 1 for 14);
    ELSE
      v_base_group_id := v_raw_code;
    END IF;
  ELSIF v_clean_phone != '' THEN
    -- Thử tự tìm vé theo SĐT
    SELECT group_id INTO v_base_group_id
    FROM public.payment
    WHERE regexp_replace(buyer_phone, '\D', '', 'g') = v_clean_phone
      AND paid = true
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  -- Nếu có thông tin thanh toán vé
  IF v_base_group_id IS NOT NULL THEN
    SELECT p.id, p.paid, p.buyer_name, pl.name AS plan_name, pl.drink, pl.people INTO v_payment
    FROM public.payment p
    LEFT JOIN public.registration r ON r.group_id = p.group_id
    LEFT JOIN public.plan pl ON pl.id = r.plan_id
    WHERE upper(p.group_id) = v_base_group_id
    LIMIT 1;

    IF FOUND THEN
      v_cust_name := v_payment.buyer_name;
    END IF;
  END IF;

  -- 6. Tạo đơn nước
  INSERT INTO public.drink_orders (
    group_id,
    table_id,
    items,
    total_quantity,
    status,
    customer_name,
    customer_phone,
    table_number
  ) VALUES (
    v_base_group_id,
    v_table.id,
    p_items,
    v_new_count,
    'pending',
    v_cust_name,
    v_clean_phone,
    v_norm_table_code
  )
  RETURNING id INTO v_new_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_new_order_id,
    'table_code', v_norm_table_code,
    'table_name', 'Thẻ bàn #' || v_norm_table_code,
    'message', format('Đặt nước thành công cho Thẻ bàn #%s! Vui lòng giữ thẻ tại chỗ ngồi.', v_norm_table_code)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.place_drink_order(text, text, text, text, jsonb) TO anon, authenticated;
