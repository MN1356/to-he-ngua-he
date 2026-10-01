-- =============================================================================
-- HÀM BẢO MẬT: XÁC NHẬN THANH TOÁN (CONFIRM PAYMENT)
-- 
-- Mục đích:
-- - Cho phép trình duyệt (Front-end quyền anon) xác nhận trạng thái thanh toán (paid = true)
--   an toàn khi khách chuyển khoản thủ công hoặc qua callback SDK.
-- - Chạy SECURITY DEFINER để hoạt động an toàn ngay cả khi bảng payment bật RLS.
-- - Hỗ trợ cả payment_id (UUID) hoặc group_id (mã đơn THNH-XXXX-YYYY).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.confirm_payment(
    p_payment_id uuid DEFAULT NULL,
    p_group_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    clean_group text := upper(regexp_replace(btrim(coalesce(p_group_id, '')), '\s+', '', 'g'));
    formatted_group text;
    v_found boolean := false;
BEGIN
    -- 1. Ưu tiên cập nhật theo p_payment_id nếu có
    IF p_payment_id IS NOT NULL THEN
        UPDATE public.payment
        SET paid = true
        WHERE id = p_payment_id;

        IF FOUND THEN
            RETURN jsonb_build_object('success', true, 'updated_by', 'payment_id');
        END IF;
    END IF;

    -- 2. Cập nhật theo group_id
    IF clean_group <> '' THEN
        -- Tìm theo mã gốc hoặc mã bỏ khoảng trắng
        UPDATE public.payment
        SET paid = true
        WHERE (group_id = p_group_id OR group_id = clean_group);

        IF FOUND THEN
            RETURN jsonb_build_object('success', true, 'updated_by', 'group_id');
        END IF;

        -- Định dạng 12 ký tự THNHXXXXXXXX -> THNH-XXXX-XXXX
        IF length(clean_group) = 12 AND clean_group LIKE 'THNH%' THEN
            formatted_group := substr(clean_group, 1, 4) || '-' || substr(clean_group, 5, 4) || '-' || substr(clean_group, 9, 4);
            
            UPDATE public.payment
            SET paid = true
            WHERE group_id = formatted_group;

            IF FOUND THEN
                RETURN jsonb_build_object('success', true, 'updated_by', 'formatted_group');
            END IF;
        END IF;
    END IF;

    -- Kiểm tra nếu đơn hàng thực tế đã được thanh toán trước đó
    IF p_payment_id IS NOT NULL THEN
        SELECT true INTO v_found FROM public.payment WHERE id = p_payment_id AND paid = true LIMIT 1;
    ELSIF clean_group <> '' THEN
        SELECT true INTO v_found FROM public.payment WHERE (group_id = p_group_id OR group_id = clean_group) AND paid = true LIMIT 1;
    END IF;

    IF v_found THEN
        RETURN jsonb_build_object('success', true, 'already_paid', true);
    END IF;

    RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy đơn hàng cần xác nhận');
END;
$$;

-- Cấp quyền gọi hàm cho cả khách vãng lai (anon) và người dùng đã xác thực (authenticated)
GRANT EXECUTE ON FUNCTION public.confirm_payment(uuid, text) TO anon, authenticated, service_role;
