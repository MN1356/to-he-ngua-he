-- ============================================================================
-- 🛡️ CHỐNG RÒ RỈ MÃ GIẢM GIÁ (COUPON ENUMERATION)
-- ============================================================================
-- 1. Bật Row Level Security (RLS) trên bảng coupon
ALTER TABLE public.coupon ENABLE ROW LEVEL SECURITY;

-- 2. Thu hồi toàn bộ quyền thao tác/truy vấn trực tiếp từ anon (khách vãng lai)
-- Bất kỳ request nào như GET /rest/v1/coupon?select=* sẽ bị chặn hoàn toàn
REVOKE ALL ON TABLE public.coupon FROM anon;

-- 3. Chỉ cho phép người dùng đã xác thực (Admin Dashboard) quản lý bảng coupon
DROP POLICY IF EXISTS "Allow authenticated full access to coupon" ON public.coupon;
CREATE POLICY "Allow authenticated full access to coupon"
ON public.coupon
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 4. Xóa bỏ các policy SELECT công khai cũ (nếu có)
DROP POLICY IF EXISTS "Allow anon read coupon" ON public.coupon;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.coupon;

-- ============================================================================
-- 5. FUNCTION RPC: validate_coupon (SECURITY DEFINER)
-- Chỉ kiểm tra duy nhất 1 mã người dùng nhập vào.
-- Không bao giờ trả về danh sách mã, ngăn chặn triệt để tấn công Enumeration.
-- ============================================================================
CREATE OR REPLACE FUNCTION validate_coupon(p_code TEXT)
RETURNS JSONB AS $$
DECLARE
    v_clean_code TEXT;
    v_coupon RECORD;
BEGIN
    v_clean_code := UPPER(TRIM(COALESCE(p_code, '')));

    -- Nếu mã rỗng
    IF v_clean_code = '' THEN
        RETURN jsonb_build_object(
            'valid', false,
            'message', 'Vui lòng nhập mã ưu đãi!'
        );
    END IF;

    -- Tra cứu mã duy nhất (SECURITY DEFINER giúp hàm tự truy cập bảng coupon mà không cần mở quyền cho anon)
    SELECT id, code, discount, remaining, expiry_date, active 
    INTO v_coupon 
    FROM coupon 
    WHERE UPPER(TRIM(code)) = v_clean_code;

    -- Không tìm thấy mã
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'valid', false,
            'message', 'Mã ưu đãi không hợp lệ hoặc không tồn tại trên hệ thống!'
        );
    END IF;

    -- Kiểm tra mã có đang kích hoạt không
    IF v_coupon.active = false THEN
        RETURN jsonb_build_object(
            'valid', false,
            'message', 'Mã ưu đãi này hiện đang bị vô hiệu hóa!'
        );
    END IF;

    -- Kiểm tra ngày hết hạn
    IF v_coupon.expiry_date IS NOT NULL AND v_coupon.expiry_date < CURRENT_TIMESTAMP THEN
        RETURN jsonb_build_object(
            'valid', false,
            'message', 'Mã ưu đãi "' || v_coupon.code || '" đã hết hạn sử dụng!'
        );
    END IF;

    -- Kiểm tra số lượt còn lại
    IF v_coupon.remaining IS NOT NULL AND v_coupon.remaining <= 0 THEN
        RETURN jsonb_build_object(
            'valid', false,
            'message', 'Mã ưu đãi "' || v_coupon.code || '" đã hết lượt sử dụng!'
        );
    END IF;

    -- Mã hợp lệ: Chỉ trả về thông tin của đúng mã đó
    RETURN jsonb_build_object(
        'valid', true,
        'id', v_coupon.id,
        'code', v_coupon.code,
        'discount', COALESCE(v_coupon.discount, 0),
        'remaining', v_coupon.remaining,
        'message', 'Áp dụng mã ưu đãi thành công!'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Cấp quyền gọi hàm cho cả khách vãng lai (anon) và người dùng đăng nhập (authenticated)
GRANT EXECUTE ON FUNCTION validate_coupon(TEXT) TO anon, authenticated;