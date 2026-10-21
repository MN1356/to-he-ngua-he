-- ==============================================================================
-- FIX LỖI ĐƠN VÉ NHÓM NHÂN QUOTA NƯỚC (3 VÉ BỊ NHÂN THÀNH 9 LY) & LẶP MÓN NƯỚC
-- File: db/fix_drink_quota_and_duplicates.sql
-- ==============================================================================

-- 1. DỌN DẸP BẢN GHI MÓN TRÙNG LẶP TRONG BẢNG DRINK VÀ THÊM UNIQUE CONSTRAINT
DELETE FROM public.drink
WHERE id NOT IN (
  SELECT DISTINCT ON (trim(lower(name))) id
  FROM public.drink
  ORDER BY trim(lower(name)), sort_order ASC, created_at ASC
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'drink_name_unique'
  ) THEN
    ALTER TABLE public.drink ADD CONSTRAINT drink_name_unique UNIQUE (name);
  END IF;
END $$;

-- 2. CẬP NHẬT LẠI HÀM place_drink_order (ĐẶT MÓN VÀ KIỂM TRA HẠN MỨC)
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

-- 3. CẬP NHẬT LẠI HÀM check_group_drink_status (KIỂM TRA CHÉO VÉ NHÓM)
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
