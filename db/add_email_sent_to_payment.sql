-- ==============================================================================
-- CẬP NHẬT BẢO MẬT & CHỐNG SPAM EMAIL CHO BẢNG PAYMENT TRÊN SUPABASE
-- File: db/add_email_sent_to_payment.sql
-- ==============================================================================

-- 1. Thêm cột email_sent vào bảng payment (nếu chưa có)
ALTER TABLE public.payment 
ADD COLUMN IF NOT EXISTS email_sent BOOLEAN DEFAULT false;

-- 2. Đánh chỉ mục (Index) để tối ưu hóa truy vấn kiểm tra trạng thái gửi email
CREATE INDEX IF NOT EXISTS idx_payment_paid_email_sent 
ON public.payment (paid, email_sent);

-- ==============================================================================
-- HƯỚNG DẪN CẤU HÌNH DATABASE WEBHOOK TRÊN SUPABASE:
-- (Supabase sẽ tự động gọi API gửi mail khi payment.paid chuyển sang TRUE)
--
-- 1. Mở Supabase Dashboard -> Dự án của bạn.
-- 2. Vào mục "Database" (menu bên trái) -> Chọn "Webhooks".
-- 3. Bấm "Create a new webhook":
--    - Name: send_ticket_email_on_paid
--    - Table: payment
--    - Events: Check vào ô "Update"
-- 4. Phần "Webhook configuration":
--    - Type: HTTP Request
--    - Method: POST
--    - URL: https://<domain-cua-ban.vercel.app>/api/send-email
--    - Timeout: 5000 (ms)
-- 5. Phần "HTTP Headers":
--    - Header 1: Content-Type = application/json
--    - Header 2: x-api-secret = <MAIL_SECRET_KEY của bạn, ví dụ: tohe_auth_secure_2026>
-- 6. Bấm "Create webhook" để hoàn tất.
-- ==============================================================================
