-- ==============================================================================
-- WORKSHOP TÒ HE NGỰA HÉ - DATABASE RPC FUNCTIONS
-- File: db/create_booking.sql
-- Mô tả: Chứa hàm tạo đơn đăng ký đặt vé (create_booking) và hủy đơn (cancel_booking)
--        Tích hợp chống spam 2 tầng, kiểm tra max_per_order, trừ slot tồn kho (remaining),
--        áp dụng coupon và hoàn lại slot an toàn khi hủy giao dịch.
-- ==============================================================================

-- 1. HÀM TẠO ĐƠN ĐĂNG KÝ VÉ (create_booking)
CREATE OR REPLACE FUNCTION public.create_booking(
  p_buyer_name text,
  p_buyer_phone text,
  p_plan_id plan.id%TYPE,
  p_buyer_email text DEFAULT NULL,
  p_coupon_id coupon.id%TYPE DEFAULT NULL,
  p_members jsonb DEFAULT '[]'::jsonb,
  p_quantity integer DEFAULT 1
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER -- Chạy với quyền hệ thống để bảo mật trừ kho và coupon
SET search_path = public
AS $$
DECLARE
  v_plan record;
  v_coupon record;
  v_quantity integer;
  v_total_plan_price integer := 0;
  v_coupon_discount integer := 0;
  v_final_amount integer := 0;
  v_payment_id payment.id%TYPE;
  v_group_id text;
  v_total_people integer;
  v_mem jsonb;
  v_inserted_count integer := 0;
  v_clean_phone text;
BEGIN
  -- Chuẩn hóa số điện thoại: lọc sạch ký tự lạ, chuyển đầu số 84 thành 0
  v_clean_phone := REGEXP_REPLACE(COALESCE(p_buyer_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) = 11 AND v_clean_phone LIKE '84%' THEN
    v_clean_phone := '0' || SUBSTRING(v_clean_phone FROM 3);
  END IF;

  IF v_clean_phone = '' THEN
    RAISE EXCEPTION 'Vui lòng cung cấp số điện thoại người mua hợp lệ!';
  END IF;

  -- [TỰ ĐỘNG HỦY ĐƠN QUÁ HẠN 30 PHÚT]:
  -- Tự động hủy và hoàn trả slot kho (plan) & mã giảm giá (coupon) cho tất cả các đơn chưa thanh toán quá 30 phút tính từ lúc tạo đơn
  PERFORM public.cancel_booking(p.id, p.group_id)
  FROM public.payment p
  WHERE p.paid = false 
    AND p.created_at < (NOW() - INTERVAL '30 minutes');

  -- [CHỐNG SPAM 1]: Chống double-click (thao tác cách nhau dưới 5 giây trên cùng SĐT)
  IF EXISTS (
    SELECT 1 FROM public.payment 
    WHERE buyer_phone = v_clean_phone 
      AND created_at > (NOW() - INTERVAL '5 seconds')
  ) THEN
    RAISE EXCEPTION 'Hệ thống đang xử lý đơn của bạn, vui lòng đợi vài giây rồi thử lại!';
  END IF;

  -- [CHỐNG SPAM 2]: Chống găm slot ảo (1 SĐT không được có quá 1 đơn chờ thanh toán trong vòng 10 phút)
  IF EXISTS (
    SELECT 1 FROM public.payment 
    WHERE buyer_phone = v_clean_phone 
      AND paid = false 
      AND created_at > (NOW() - INTERVAL '10 minutes')
  ) THEN
    RAISE EXCEPTION 'Số điện thoại này đang có một đơn hàng chờ thanh toán trong vòng 10 phút. Vui lòng hoàn tất hoặc hủy đơn cũ trước khi đặt đơn mới!';
  END IF;
  
  -- 1. Chuẩn hóa và kiểm tra số lượng gói (p_quantity)
  v_quantity := COALESCE(p_quantity, 1);
  IF v_quantity <= 0 THEN
    RAISE EXCEPTION 'Số lượng gói đặt phải lớn hơn 0!';
  END IF;

  -- 2. Khóa và kiểm tra thông tin gói dịch vụ (FOR UPDATE chống race-condition khi tranh chấp vé cuối)
  SELECT * INTO v_plan 
  FROM public.plan 
  WHERE id = p_plan_id 
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy gói dịch vụ đã chọn (ID: %)!', p_plan_id;
  END IF;

  IF v_plan.active = false THEN
    RAISE EXCEPTION 'Gói dịch vụ "%" hiện đang tạm đóng đăng ký!', v_plan.name;
  END IF;

  -- 3. Kiểm tra giới hạn max_per_order
  IF v_plan.max_per_order IS NOT NULL AND v_plan.max_per_order > 0 THEN
    IF v_quantity > v_plan.max_per_order THEN
      RAISE EXCEPTION 'Gói "%" chỉ cho phép đặt tối đa % gói trên 1 đơn hàng (bạn đã chọn %)!', 
        v_plan.name, v_plan.max_per_order, v_quantity;
    END IF;
  END IF;

  -- 4. Kiểm tra và trừ số lượng còn lại (remaining)
  IF v_plan.remaining IS NOT NULL THEN
    IF v_plan.remaining < v_quantity THEN
      RAISE EXCEPTION 'Gói "%" chỉ còn % suất, không đủ cho số lượng bạn chọn (% gói)!', 
        v_plan.name, v_plan.remaining, v_quantity;
    END IF;

    -- Tự động trừ slot còn lại của gói
    UPDATE public.plan 
    SET remaining = remaining - v_quantity 
    WHERE id = p_plan_id;
  END IF;

  -- 5. Tính tổng tiền gốc
  v_total_plan_price := COALESCE(v_plan.price, 0) * v_quantity;

  -- 6. Kiểm tra và áp dụng mã giảm giá (Coupon) nếu có
  IF p_coupon_id IS NOT NULL THEN
    SELECT * INTO v_coupon 
    FROM public.coupon 
    WHERE id = p_coupon_id 
    FOR UPDATE;

    IF NOT FOUND OR v_coupon.active = false THEN
      RAISE EXCEPTION 'Mã giảm giá không tồn tại hoặc đã bị vô hiệu hóa!';
    END IF;

    IF v_coupon.expiry_date IS NOT NULL AND v_coupon.expiry_date < NOW() THEN
      RAISE EXCEPTION 'Mã giảm giá đã hết hạn sử dụng!';
    END IF;

    IF v_coupon.remaining IS NOT NULL AND v_coupon.remaining <= 0 THEN
      RAISE EXCEPTION 'Mã giảm giá đã hết lượt sử dụng!';
    END IF;

    -- Trừ 1 lượt dùng coupon
    UPDATE public.coupon 
    SET remaining = remaining - 1 
    WHERE id = p_coupon_id;

    v_coupon_discount := COALESCE(v_coupon.discount, 0);
  END IF;

  -- Tính tiền thanh toán cuối cùng (không được âm)
  v_final_amount := GREATEST(0, v_total_plan_price - v_coupon_discount);

  -- 7. Tạo bản ghi giao dịch (payment) với paid = false
  INSERT INTO public.payment (
    buyer_name,
    buyer_phone,
    buyer_email,
    amount,
    paid,
    coupon_id
  ) VALUES (
    p_buyer_name,
    v_clean_phone,
    p_buyer_email,
    v_final_amount,
    false,
    p_coupon_id
  )
  RETURNING id, group_id INTO v_payment_id, v_group_id;

  -- Dự phòng: Nếu bảng payment chưa có trigger sinh group_id tự động (chuẩn định dạng đúng 8 số THNH-XXXX-XXXX)
  IF v_group_id IS NULL OR v_group_id = '' THEN
    LOOP
      v_group_id := 'THNH-' || LPAD(floor(random() * 10000)::text, 4, '0') || '-' || LPAD(floor(random() * 10000)::text, 4, '0');
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.payment WHERE group_id = v_group_id);
    END LOOP;
    UPDATE public.payment 
    SET group_id = v_group_id 
    WHERE id = v_payment_id;
  END IF;

  -- 8. Tạo bản ghi đăng ký tham gia (registration)
  -- Tổng số người cần tạo = (số người mỗi gói || 1) * số lượng gói
  v_total_people := COALESCE(v_plan.people, 1) * v_quantity;

  -- Thêm danh sách thành viên nếu khách có gửi lên (xử lý chuỗi rỗng an toàn)
  IF p_members IS NOT NULL AND jsonb_typeof(p_members) = 'array' AND jsonb_array_length(p_members) > 0 THEN
    FOR v_mem IN SELECT * FROM jsonb_array_elements(p_members)
    LOOP
      DECLARE
        v_mem_phone text := REGEXP_REPLACE(COALESCE(v_mem->>'phone', ''), '\D', '', 'g');
      BEGIN
        IF length(v_mem_phone) = 11 AND v_mem_phone LIKE '84%' THEN
          v_mem_phone := '0' || SUBSTRING(v_mem_phone FROM 3);
        END IF;

        INSERT INTO public.registration (
          name,
          phone,
          email,
          plan_id,
          group_id
        ) VALUES (
          COALESCE(NULLIF(TRIM(v_mem->>'name'), ''), p_buyer_name),
          COALESCE(NULLIF(v_mem_phone, ''), v_clean_phone),
          COALESCE(NULLIF(TRIM(v_mem->>'email'), ''), p_buyer_email),
          p_plan_id,
          v_group_id
        );
      END;
      v_inserted_count := v_inserted_count + 1;
      EXIT WHEN v_inserted_count >= v_total_people;
    END LOOP;
  END IF;

  -- Nếu số thành viên chưa đủ v_total_people, tạo bổ sung theo người mua
  WHILE v_inserted_count < v_total_people LOOP
    INSERT INTO public.registration (
      name,
      phone,
      email,
      plan_id,
      group_id
    ) VALUES (
      CASE WHEN v_inserted_count = 0 THEN p_buyer_name ELSE p_buyer_name || ' (Người đi cùng ' || v_inserted_count || ')' END,
      v_clean_phone,
      p_buyer_email,
      p_plan_id,
      v_group_id
    );
    v_inserted_count := v_inserted_count + 1;
  END LOOP;

  -- 9. Trả kết quả về cho client
  RETURN json_build_object(
    'payment_id', v_payment_id,
    'group_id', v_group_id,
    'amount', v_final_amount,
    'quantity', v_quantity
  );
END;
$$;


-- ==============================================================================
-- 2. HÀM HỦY ĐƠN VÀ HOÀN LẠI SLOT (cancel_booking)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_payment_id payment.id%TYPE DEFAULT NULL,
  p_group_id text DEFAULT NULL,
  p_buyer_phone text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment record;
  v_plan_id plan.id%TYPE;
  v_reg_count integer;
  v_plan_people integer;
  v_quantity_to_refund integer := 1;
BEGIN
  -- 1. Tìm đơn thanh toán chưa trả tiền (paid = false)
  IF p_payment_id IS NOT NULL THEN
    SELECT * INTO v_payment 
    FROM public.payment 
    WHERE id = p_payment_id AND paid = false 
    FOR UPDATE;
  ELSIF p_group_id IS NOT NULL AND p_group_id <> '' THEN
    SELECT * INTO v_payment 
    FROM public.payment 
    WHERE group_id = p_group_id AND paid = false 
    FOR UPDATE;
  ELSIF p_buyer_phone IS NOT NULL AND p_buyer_phone <> '' THEN
    DECLARE
      v_phone text := regexp_replace(btrim(p_buyer_phone), '\D', '', 'g');
    BEGIN
      IF length(v_phone) = 11 AND v_phone LIKE '84%' THEN
        v_phone := '0' || SUBSTRING(v_phone FROM 3);
      END IF;

      SELECT * INTO v_payment 
      FROM public.payment 
      WHERE buyer_phone = v_phone AND paid = false 
      ORDER BY created_at DESC 
      LIMIT 1 
      FOR UPDATE;
    END;
  ELSE
    RETURN false;
  END IF;

  IF NOT FOUND OR v_payment.id IS NULL THEN
    RETURN false;
  END IF;

  -- 2. Hoàn lại lượt dùng Coupon nếu có
  IF v_payment.coupon_id IS NOT NULL THEN
    UPDATE public.coupon 
    SET remaining = remaining + 1 
    WHERE id = v_payment.coupon_id AND remaining IS NOT NULL;
  END IF;

  -- 3. Xác định gói và số lượng để hoàn lại slot (remaining) cho bảng plan (liên kết qua group_id)
  IF v_payment.group_id IS NOT NULL AND v_payment.group_id <> '' THEN
    SELECT plan_id, COUNT(*) INTO v_plan_id, v_reg_count
    FROM public.registration 
    WHERE group_id = v_payment.group_id 
    GROUP BY plan_id 
    LIMIT 1;

    IF v_plan_id IS NOT NULL THEN
      SELECT COALESCE(people, 1) INTO v_plan_people FROM public.plan WHERE id = v_plan_id;
      -- Số gói đã mua = tổng số người đăng ký / số người mỗi gói
      IF v_plan_people > 0 AND v_reg_count > 0 THEN
        v_quantity_to_refund := GREATEST(1, CEIL(v_reg_count::numeric / v_plan_people));
      END IF;

      UPDATE public.plan 
      SET remaining = remaining + v_quantity_to_refund 
      WHERE id = v_plan_id AND remaining IS NOT NULL;
    END IF;

    -- 4. Xóa registration theo group_id
    DELETE FROM public.registration WHERE group_id = v_payment.group_id;
  END IF;

  -- Xóa payment
  DELETE FROM public.payment WHERE id = v_payment.id;

  RETURN true;
END;
$$;

-- ==============================================================================
-- 3. HÀM TỰ ĐỘNG DỌN DẸP TOÀN BỘ ĐƠN QUÁ 30 PHÚT (cleanup_expired_bookings)
--    Tự động hoàn lại slot kho cho plan và mã giảm giá cho coupon
--    Có thể gọi từ Cron, Edge Function, Vercel Cron hoặc Web client
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.cleanup_expired_bookings()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec record;
  v_count integer := 0;
BEGIN
  FOR v_rec IN 
    SELECT id, group_id 
    FROM public.payment 
    WHERE paid = false 
      AND created_at < (NOW() - INTERVAL '30 minutes')
  LOOP
    PERFORM public.cancel_booking(v_rec.id, v_rec.group_id);
    v_count := v_count + 1;
  END LOOP;

  -- Đồng thời xóa các đơn đăng ký mồ côi (không có group_id) quá 30 phút
  DELETE FROM public.registration 
  WHERE group_id IS NULL 
    AND created_at < (NOW() - INTERVAL '30 minutes');

  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_booking(payment.id%TYPE, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_bookings() TO anon, authenticated, service_role;

-- Cấu hình pg_cron tự động chạy mỗi 5 phút trên Supabase (nếu đã bật extension pg_cron):
-- SELECT cron.schedule('cleanup-expired-bookings-5m', '*/5 * * * *', 'SELECT public.cleanup_expired_bookings();');

