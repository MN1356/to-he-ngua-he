-- =============================================================================
-- WORKSHOP TÒ HE NGỰA HÉ - HÀM ĐIỂM DANH CHECK-IN SỰ KIỆN (RPC FUNCTIONS)
-- File: db/checkin_ticket.sql
-- Mô tả:
-- - Cho phép trạm check-in điểm danh vé khách hàng, hoàn tác check-in,
--   hoặc check-in toàn bộ đoàn/nhóm an toàn.
-- - Chạy SECURITY DEFINER để hoạt động an toàn và đồng bộ với bảng checkin,
--   registration và payment ngay cả khi bật Row Level Security (RLS).
-- =============================================================================

-- 1. HÀM CHECK-IN MỘT VÉ (checkin_ticket)
CREATE OR REPLACE FUNCTION public.checkin_ticket(p_ticket_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now timestamptz := (now() AT TIME ZONE 'utc'::text);
    v_exists boolean;
    v_reg record;
BEGIN
    IF p_ticket_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'message', 'Mã vé không hợp lệ');
    END IF;

    -- Kiểm tra vé có tồn tại trong bảng registration không
    SELECT * INTO v_reg FROM public.registration WHERE id = p_ticket_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy vé trong danh sách đăng ký');
    END IF;

    -- Ghi nhận check-in (upsert)
    INSERT INTO public.checkin (user_id, checkin_time)
    VALUES (p_ticket_id, v_now)
    ON CONFLICT (user_id) DO UPDATE
    SET checkin_time = EXCLUDED.checkin_time;

    RETURN jsonb_build_object(
        'success', true,
        'ticket_id', p_ticket_id,
        'guest_name', v_reg.name,
        'group_id', v_reg.group_id,
        'checkin_time', v_now
    );
END;
$$;

-- 2. HÀM HỦY / HOÀN TÁC CHECK-IN MỘT VÉ (undo_checkin_ticket)
CREATE OR REPLACE FUNCTION public.undo_checkin_ticket(p_ticket_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_ticket_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'message', 'Mã vé không hợp lệ');
    END IF;

    DELETE FROM public.checkin WHERE user_id = p_ticket_id;

    RETURN jsonb_build_object('success', true, 'ticket_id', p_ticket_id);
END;
$$;

-- 3. HÀM CHECK-IN TOÀN BỘ ĐOÀN / NHÓM THEO GROUP_ID (checkin_all_group)
CREATE OR REPLACE FUNCTION public.checkin_all_group(p_group_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now timestamptz := (now() AT TIME ZONE 'utc'::text);
    clean_group text := upper(btrim(coalesce(p_group_id, '')));
    v_count int := 0;
BEGIN
    IF clean_group = '' THEN
        RETURN jsonb_build_object('success', false, 'message', 'Mã nhóm không hợp lệ');
    END IF;

    INSERT INTO public.checkin (user_id, checkin_time)
    SELECT id, v_now 
    FROM public.registration 
    WHERE upper(btrim(group_id)) = clean_group
    ON CONFLICT (user_id) DO UPDATE
    SET checkin_time = EXCLUDED.checkin_time;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN jsonb_build_object(
        'success', true,
        'group_id', clean_group,
        'count', v_count,
        'checkin_time', v_now
    );
END;
$$;

-- 4. HÀM TÌM KIẾM ĐƠN HÀNG VÀ VÉ CHECK-IN TOÀN DIỆN (get_checkin_booking)
-- Hỗ trợ tra cứu theo UUID vé (registration.id), UUID thanh toán (payment.id),
-- mã đoàn (THNH-XXXX-XXXX), mã vé (THNH-XXXX-XXXX-YY), số điện thoại hoặc tên khách
CREATE OR REPLACE FUNCTION public.get_checkin_booking(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    clean_text text := btrim(coalesce(p_query, ''));
    v_group_id text := NULL;
    v_matched_reg_id uuid := NULL;
    v_pay record;
    v_plan record;
    v_participants jsonb;
    v_checked_count int := 0;
BEGIN
    IF clean_text = '' THEN
        RETURN jsonb_build_object('success', false, 'message', 'Vui lòng nhập từ khóa tìm kiếm');
    END IF;

    -- A. Kiểm tra nếu là UUID (36 ký tự phân tách bằng dấu gạch ngang)
    IF clean_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        -- 1. Tìm trong bảng registration
        SELECT id, group_id INTO v_matched_reg_id, v_group_id 
        FROM public.registration 
        WHERE id = clean_text::uuid 
        LIMIT 1;

        -- 2. Nếu không có trong registration, tìm trong payment
        IF v_group_id IS NULL THEN
            SELECT group_id INTO v_group_id 
            FROM public.payment 
            WHERE id = clean_text::uuid 
            LIMIT 1;
        END IF;
    END IF;

    -- B. Kiểm tra nếu là mã THNH-XXXX-XXXX hoặc THNH-XXXX-XXXX-YY
    IF v_group_id IS NULL AND upper(clean_text) LIKE 'THNH-%' THEN
        DECLARE
            parts text[] := string_to_array(upper(clean_text), '-');
        BEGIN
            IF array_length(parts, 1) >= 3 THEN
                v_group_id := parts[1] || '-' || parts[2] || '-' || parts[3];
            END IF;
            -- Nếu có phần mở rộng thứ 4 (ví dụ 01, 02)
            IF array_length(parts, 1) >= 4 THEN
                DECLARE
                    sub_idx int := nullif(regexp_replace(parts[4], '\D', '', 'g'), '')::int;
                BEGIN
                    IF sub_idx IS NOT NULL THEN
                        SELECT id INTO v_matched_reg_id
                        FROM (
                            SELECT id, row_number() OVER (ORDER BY created_at ASC) as rnum
                            FROM public.registration
                            WHERE upper(btrim(group_id)) = v_group_id
                        ) sub
                        WHERE sub.rnum = sub_idx;
                    END IF;
                END;
            END IF;
        END;
    END IF;

    -- C. Kiểm tra nếu là Số điện thoại
    IF v_group_id IS NULL AND clean_text ~ '^[0-9+ ]{7,15}$' THEN
        DECLARE
            digits text := regexp_replace(clean_text, '\D', '', 'g');
        BEGIN
            -- Tìm trong payment
            SELECT group_id INTO v_group_id 
            FROM public.payment 
            WHERE buyer_phone = digits 
            ORDER BY created_at DESC 
            LIMIT 1;

            -- Nếu không thấy, tìm trong registration
            IF v_group_id IS NULL THEN
                SELECT id, group_id INTO v_matched_reg_id, v_group_id 
                FROM public.registration 
                WHERE phone = digits 
                ORDER BY created_at DESC 
                LIMIT 1;
            END IF;
        END;
    END IF;

    -- D. Tìm theo Tên khách hàng
    IF v_group_id IS NULL THEN
        SELECT group_id INTO v_group_id 
        FROM public.payment 
        WHERE buyer_name ILIKE '%' || clean_text || '%' 
        ORDER BY created_at DESC 
        LIMIT 1;

        IF v_group_id IS NULL THEN
            SELECT id, group_id INTO v_matched_reg_id, v_group_id 
            FROM public.registration 
            WHERE name ILIKE '%' || clean_text || '%' 
            ORDER BY created_at DESC 
            LIMIT 1;
        END IF;
    END IF;

    -- Nếu vẫn không tìm thấy đơn nào
    IF v_group_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy đơn vé nào với thông tin: ' || clean_text);
    END IF;

    -- Lấy thông tin thanh toán (payment)
    SELECT * INTO v_pay FROM public.payment WHERE upper(btrim(group_id)) = upper(btrim(v_group_id)) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Không tìm thấy hóa đơn thanh toán cho mã nhóm: ' || v_group_id);
    END IF;

    -- Lấy thông tin gói dịch vụ (plan)
    SELECT pl.* INTO v_plan 
    FROM public.registration r
    JOIN public.plan pl ON pl.id = r.plan_id
    WHERE upper(btrim(r.group_id)) = upper(btrim(v_group_id))
    LIMIT 1;

    -- Lấy danh sách thành viên đăng ký và trạng thái điểm danh
    SELECT jsonb_agg(
        jsonb_build_object(
            'id', r.id,
            'name', r.name,
            'phone', r.phone,
            'email', r.email,
            'ticketCode', v_pay.group_id || '-' || lpad(r.rnum::text, 2, '0'),
            'isCheckedIn', (ck.checkin_time IS NOT NULL),
            'checkinTime', ck.checkin_time,
            'isLeader', (r.rnum = 1),
            'isScannedMatch', (r.id = v_matched_reg_id)
        )
        ORDER BY r.rnum ASC
    ) INTO v_participants
    FROM (
        SELECT id, name, phone, email, group_id, plan_id, created_at,
               row_number() OVER (ORDER BY created_at ASC) as rnum
        FROM public.registration
        WHERE upper(btrim(group_id)) = upper(btrim(v_group_id))
    ) r
    LEFT JOIN public.checkin ck ON ck.user_id = r.id;

    -- Đếm số vé đã check-in
    SELECT count(*) INTO v_checked_count
    FROM public.registration r
    JOIN public.checkin ck ON ck.user_id = r.id
    WHERE upper(btrim(r.group_id)) = upper(btrim(v_group_id));

    RETURN jsonb_build_object(
        'success', true,
        'booking', jsonb_build_object(
            'groupId', v_pay.group_id,
            'paymentId', v_pay.id,
            'buyerName', v_pay.buyer_name,
            'buyerPhone', v_pay.buyer_phone,
            'buyerEmail', v_pay.buyer_email,
            'paid', v_pay.paid,
            'amount', v_pay.amount,
            'createdAt', v_pay.created_at,
            'plan', jsonb_build_object(
                'id', v_plan.id,
                'name', coalesce(v_plan.name, 'Vé Workshop Trải Nghiệm'),
                'price', coalesce(v_plan.price, 0),
                'people', coalesce(v_plan.people, 1),
                'drink', coalesce(v_plan.drink, 0),
                'tohe', coalesce(v_plan.tohe, 0)
            ),
            'participants', coalesce(v_participants, '[]'::jsonb),
            'totalTickets', coalesce(jsonb_array_length(v_participants), 0),
            'checkedInCount', v_checked_count
        ),
        'matchedRegId', v_matched_reg_id
    );
END;
$$;

-- Cấp quyền gọi các hàm check-in cho anon, authenticated và service_role
GRANT EXECUTE ON FUNCTION public.checkin_ticket(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.undo_checkin_ticket(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.checkin_all_group(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_checkin_booking(text) TO anon, authenticated, service_role;

