-- =============================================================================
-- HÀM BẢO MẬT: KIỂM TRA TRẠNG THÁI THANH TOÁN (CHECK PAYMENT STATUS)
-- 
-- Mục đích:
-- - Cho phép trình duyệt (Front-end dùng quyền anon) tra cứu trạng thái đã trả tiền hay chưa (paid = true/false).
-- - BẢO MẬT TUYỆT ĐỐI: Không mở RLS bảng payment, không làm lộ tên, số điện thoại, email hay số tiền.
-- - Tự động nhận diện cả mã có dấu gạch ngang (THNH-8285-9845), mã viết liền (THNH82859845) hoặc UUID.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.check_payment_status(p_group_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    clean_id text := upper(regexp_replace(btrim(coalesce(p_group_id, '')), '\s+', '', 'g'));
    formatted_id text;
    v_paid boolean;
BEGIN
    -- Nếu không truyền mã đơn thì trả về false
    IF clean_id = '' THEN
        RETURN jsonb_build_object('found', false, 'paid', false);
    END IF;

    -- 1. Tìm trực tiếp theo mã gốc hoặc mã đã loại bỏ khoảng trắng
    SELECT paid INTO v_paid
    FROM public.payment
    WHERE group_id = p_group_id OR group_id = clean_id
    LIMIT 1;

    IF v_paid IS NOT NULL THEN
        RETURN jsonb_build_object('found', true, 'paid', v_paid);
    END IF;

    -- 2. Nếu mã có dạng viết liền THNHXXXXXXXX (12 ký tự), thử format lại thành THNH-XXXX-XXXX
    IF length(clean_id) = 12 AND clean_id LIKE 'THNH%' THEN
        formatted_id := substr(clean_id, 1, 4) || '-' || substr(clean_id, 5, 4) || '-' || substr(clean_id, 9, 4);
        
        SELECT paid INTO v_paid
        FROM public.payment
        WHERE group_id = formatted_id
        LIMIT 1;

        IF v_paid IS NOT NULL THEN
            RETURN jsonb_build_object('found', true, 'paid', v_paid);
        END IF;
    END IF;

    -- 3. Dự phòng trường hợp truyền vào UUID (id của payment)
    IF clean_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT paid INTO v_paid
        FROM public.payment
        WHERE id = clean_id::uuid
        LIMIT 1;

        IF v_paid IS NOT NULL THEN
            RETURN jsonb_build_object('found', true, 'paid', v_paid);
        END IF;
    END IF;

    -- Mặc định không tìm thấy
    RETURN jsonb_build_object('found', false, 'paid', false);
END;
$$;

-- Cấp quyền gọi hàm cho cả khách vãng lai (anon) và người dùng đã xác thực (authenticated)
GRANT EXECUTE ON FUNCTION public.check_payment_status(text) TO anon, authenticated, service_role;

-- Ghi chú cách gọi từ Javascript (Front-end):
-- const { data } = await supabase.rpc('check_payment_status', { p_group_id: 'THNH-8285-9845' });
-- if (data?.paid === true) {
--    console.log('Đã thanh toán thành công!');
-- }
