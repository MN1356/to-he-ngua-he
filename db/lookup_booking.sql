CREATE OR REPLACE FUNCTION public.lookup_payment(p_phone text, p_group_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    client_ip text;
    rec_attempt record;
    clean_phone text := regexp_replace(btrim(coalesce(p_phone, '')), '\s+', '', 'g');
    clean_group_id text := upper(btrim(coalesce(p_group_id, '')));
    result_data jsonb;
    next_attempts int;
BEGIN
    -- 1. Lấy IP client từ Cloudflare/PostgREST headers
    BEGIN
        client_ip := coalesce(
            nullif(btrim(split_part((current_setting('request.headers', true)::json->>'cf-connecting-ip'), ',', 1)), ''),
            nullif(btrim(split_part((current_setting('request.headers', true)::json->>'x-forwarded-for'), ',', 1)), ''),
            nullif(btrim(split_part((current_setting('request.headers', true)::json->>'x-real-ip'), ',', 1)), ''),
            'unknown'
        );
    EXCEPTION WHEN OTHERS THEN
        client_ip := 'unknown';
    END;

    -- 2. Dọn dẹp: xóa các IP đã hết hạn phạt HOẶC IP gõ sai rải rác đã quá 1 ngày không quay lại
    DELETE FROM public.lookup_attempts 
    WHERE (blocked_until IS NOT NULL AND blocked_until < now())
       OR (last_attempt < now() - interval '1 day');

    -- 3. Kiểm tra xem IP có đang trong thời gian bị phạt không
    SELECT * INTO rec_attempt FROM public.lookup_attempts WHERE ip = client_ip;
    
    IF rec_attempt.blocked_until IS NOT NULL AND rec_attempt.blocked_until > now() THEN
        RETURN jsonb_build_object(
            'error', 'BLOCKED',
            'message', format('Bạn đã thử sai quá nhiều lần. Vui lòng thử lại sau %s phút.', 
                ceil(extract(epoch FROM (rec_attempt.blocked_until - now())) / 60))
        );
    END IF;

    -- 4. Tra cứu đơn, gói dịch vụ và gom nhóm người tham gia kèm trạng thái check-in
    SELECT jsonb_build_object(
        'id', p.id,
        'group_id', p.group_id,
        'buyer_name', p.buyer_name,
        -- 1. Ẩn số điện thoại người mua: 4 số đầu + xxx + 3 số cuối (ví dụ: 0988xxx222)
        'buyer_phone', p.buyer_phone,
        -- 2. Đã sửa r.email thành p.buyer_email (ẩn email người mua: 3 ký tự đầu + ***** + @domain)
        'buyer_email', CASE 
            WHEN p.buyer_email IS NULL OR btrim(p.buyer_email) = '' THEN p.buyer_email
            WHEN position('@' in p.buyer_email) > 0 THEN
                CASE 
                    WHEN length(split_part(btrim(p.buyer_email), '@', 1)) <= 2 
                        THEN left(split_part(btrim(p.buyer_email), '@', 1), 1) || '*****@' || split_part(btrim(p.buyer_email), '@', 2)
                    ELSE left(split_part(btrim(p.buyer_email), '@', 1), 3) || '*****@' || split_part(btrim(p.buyer_email), '@', 2)
                END
            ELSE left(btrim(p.buyer_email), 2) || '*****'
        END,
        'amount', p.amount,
        'paid', p.paid,
        'plan', (
            SELECT jsonb_build_object(
                'id', pl.id,
                'name', pl.name,
                'price', pl.price,
                'people', pl.people,
                'drink', pl.drink,
                'tohe', pl.tohe,
                'description', pl.description
            )
            FROM public.registration r_plan
            JOIN public.plan pl ON pl.id = r_plan.plan_id
            WHERE r_plan.group_id = p.group_id 
              AND r_plan.plan_id IS NOT NULL
            ORDER BY r_plan.created_at ASC
            LIMIT 1
        ),
        'created_at', p.created_at,
        'registrations', coalesce(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', r.id,
                        'name', r.name,
                        -- Ẩn số điện thoại thành viên: 4 số đầu + xxx + 3 số cuối
                        'phone', CASE 
                            WHEN r.phone IS NULL OR btrim(r.phone) = '' THEN r.phone
                            WHEN length(btrim(r.phone)) >= 7 
                                THEN left(btrim(r.phone), 4) || 'xxx' || right(btrim(r.phone), 3)
                            ELSE 'xxx'
                        END,
                        -- Ẩn email thành viên: 3 ký tự đầu + ***** + @domain
                        'email', CASE 
                            WHEN r.email IS NULL OR btrim(r.email) = '' THEN r.email
                            WHEN position('@' in r.email) > 0 THEN
                                CASE 
                                    WHEN length(split_part(btrim(r.email), '@', 1)) <= 2 
                                        THEN left(split_part(btrim(r.email), '@', 1), 1) || '*****@' || split_part(btrim(r.email), '@', 2)
                                    ELSE left(split_part(btrim(r.email), '@', 1), 3) || '*****@' || split_part(btrim(r.email), '@', 2)
                                END
                            ELSE left(btrim(r.email), 2) || '*****'
                        END,
                        -- Kiểm tra xem user_id có tồn tại trong bảng checkin không
                        'checked_in', EXISTS (
                            SELECT 1 
                            FROM public.checkin c 
                            WHERE c.user_id::text = r.id::text
                        ),
                        'checkin_time', (
                            SELECT c.checkin_time 
                            FROM public.checkin c 
                            WHERE c.user_id::text = r.id::text
                            ORDER BY c.checkin_time DESC
                            LIMIT 1
                        )
                    )
                    ORDER BY r.created_at ASC
                )
                FROM public.registration r
                WHERE r.group_id = p.group_id
            ),
            '[]'::jsonb
        )
    ) INTO result_data
    FROM public.payment p
    WHERE upper(btrim(p.group_id)) = clean_group_id
      AND (
        regexp_replace(btrim(p.buyer_phone), '\s+', '', 'g') = clean_phone 
        OR EXISTS (
            SELECT 1 
            FROM public.registration r 
            WHERE r.group_id = p.group_id 
              AND regexp_replace(btrim(coalesce(r.phone, '')), '\s+', '', 'g') = clean_phone
        )
      )
    ORDER BY p.created_at DESC
    LIMIT 1;

    -- 5. Đánh giá kết quả tra cứu
    IF result_data IS NOT NULL THEN
        -- Nhập đúng: Xóa sạch lịch sử theo dõi phạt của IP này
        DELETE FROM public.lookup_attempts WHERE ip = client_ip;
        RETURN result_data;
    ELSE
        -- Nhập sai: Tính toán số lần attempts với cơ chế tự reset sau 15 phút
        IF rec_attempt.ip IS NOT NULL AND rec_attempt.last_attempt >= now() - interval '15 minutes' THEN
            next_attempts := rec_attempt.attempts + 1;
        ELSE
            next_attempts := 1;
        END IF;

        -- Ghi nhận lần thử sai vào database
        INSERT INTO public.lookup_attempts (ip, attempts, last_attempt, blocked_until)
        VALUES (
            client_ip, 
            next_attempts, 
            now(), 
            CASE WHEN next_attempts >= 5 THEN now() + interval '10 minutes' ELSE NULL END
        )
        ON CONFLICT (ip) DO UPDATE 
        SET attempts = EXCLUDED.attempts,
            last_attempt = EXCLUDED.last_attempt,
            blocked_until = EXCLUDED.blocked_until;

        IF next_attempts >= 5 THEN
            RETURN jsonb_build_object(
                'error', 'BLOCKED',
                'message', 'Bạn đã thử sai quá 5 lần. Vui lòng thử lại sau 10 phút.'
            );
        ELSE
            RETURN jsonb_build_object(
                'error', 'INVALID_CREDENTIALS',
                'attempts_left', 5 - next_attempts,
                'message', format('Số điện thoại hoặc mã tra cứu không chính xác. Bạn còn %s lần thử.', 5 - next_attempts)
            );
        END IF;
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.lookup_payment(text, text) TO anon, authenticated;