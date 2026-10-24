<div align="center">
  <img src="public/to-he-mascot-run.webp" alt="Tò He Ngựa Hé Mascot" width="130" />
  <br />
  <img src="public/to-he-title-horizontal.png" alt="Tò He Ngựa Hé Title" width="380" />

  <p><b>Nền tảng Đặt vé & Quản lý Workshop Nghệ Thuật Dân Gian.(bản đè tem mới)</b></p>
  <p><i>"Di sản không ở đâu xa, di sản nằm trong tay ta"</i></p>

  <p>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-18.3.1-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 18" /></a>
    <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-6.4.3-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" /></a>
    <a href="https://supabase.com/"><img src="https://img.shields.io/badge/Supabase-PostgreSQL%20%26%20Auth-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" /></a>
    <a href="https://payos.vn/"><img src="https://img.shields.io/badge/payOS-Realtime%20Payment-0066FF?style=flat-square" alt="payOS" /></a>
    <a href="https://vercel.com/"><img src="https://img.shields.io/badge/Vercel-Serverless%20%26%20Cron-black?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" /></a>
    <img src="https://img.shields.io/badge/License-Private-yellow?style=flat-square" alt="License" />
  </p>
</div>

---

## 📖 Mục Lục

- [Giới thiệu dự án](#-giới-thiệu-dự-án)
- [Quy trình luồng hoạt động](#-quy-trình-luồng-hoạt-động)
- [Tính năng nổi bật](#-tính-năng-nổi-bật)
  - [1. Landing Page & Trải nghiệm tương tác](#1-landing-page--trải-nghiệm-tương-tác)
  - [2. Hệ thống Đặt vé & Mua vé thông minh](#2-hệ-thống-đặt-vé--mua-vé-thông-minh)
  - [3. Tích hợp Thanh toán Realtime (payOS & VietQR trên PayOS)](#3-tích-hợp-thanh-toán-realtime-payos--vietqr)
  - [4. Hệ thống Email Vé Điện Tử Tự Động](#4-hệ-thống-email-vé-điện-tử-tự-động)
  - [5. Tra cứu Vé (Ticket Lookup)](#5-tra-cứu-vé-ticket-lookup)
  - [6. Cổng Check-in Quét QR Sự Kiện](#6-cổng-check-in-quét-qr-sự-kiện)
  - [7. Trang Quản Trị Hệ Thống (Admin Dashboard)](#7-trang-quản-trị-hệ-thống-admin-dashboard)
  - [8. Serverless APIs & Tác Vụ Cron Định Kỳ](#8-serverless-apis--tác-vụ-cron-định-kỳ)
- [Công nghệ sử dụng](#-công-nghệ-sử-dụng)
- [Cấu trúc thư mục](#-cấu-trúc-thư-mục)
- [Hướng dẫn Cài đặt & Khởi chạy](#-hướng-dẫn-cài-đặt--khởi-chạy)
  - [1. Yêu cầu hệ thống](#1-yêu-cầu-hệ-thống)
  - [2. Cài đặt các gói phụ thuộc](#2-cài-đặt-các-gói-phụ-thuộc)
  - [3. Cấu hình biến môi trường](#3-cấu-hình-biến-môi-trường)
  - [4. Khởi tạo Cơ sở Dữ liệu & RPC (Supabase SQL)](#4-khởi-tạo-cơ-sở-dữ-liệu--rpc-supabase-sql)
  - [5. Chạy ứng dụng](#5-chạy-ứng-dụng)
- [Đóng góp & Bản quyền](#-đóng-góp--bản-quyền)

---

## 📌 Giới thiệu dự án

**Tò He Ngựa Hé** là giải pháp công nghệ toàn diện phục vụ chuỗi sự kiện workshop trải nghiệm nặn tò he truyền thống kết hợp không gian nghệ thuật đương đại, trà và cà phê.

Hệ thống kết nối liền mạch hành trình của người tham gia từ khâu khám phá văn hoá, đặt vé trực tuyến, thanh toán quét mã QR tự động nhận diện, nhận vé điện tử qua email, tra cứu vé, cho đến khâu soát vé check-in bằng camera tại cửa sự kiện và quản trị vận hành dữ liệu thời gian thực.

---

## 🔄 Quy trình luồng hoạt động

```mermaid
flowchart TD
    A[Khách truy cập Landing Page] --> B[Chọn gói Workshop & Áp mã giảm giá]
    B --> C[Tạo đơn đặt chỗ THNH-xxxx-xxxx]
    C --> D[Thanh toán qua mã QR VietQR / payOS]
    D -->|Webhook Realtime| E[payOS Webhook & Supabase RPC confirm_payment]
    E --> F[Tự động kích hoạt vé & Cập nhật trạng thái thanh toán]
    F --> G[Gửi email vé điện tử HTML kèm mã QR cá nhân / nhóm]
    G --> H[Khách nhận vé & có thể Tra cứu trên web]
    H --> I[Tại sự kiện: Quét QR Check-in bằng camera điện thoại/tablet]
    I --> J[Hệ thống xác thực vé hợp lệ & ghi nhận thời gian check-in]
    E -.-> K[Admin Dashboard: Thống kê doanh thu & quản lý dữ liệu]
```

---

## ✨ Tính năng nổi bật

### 1. Landing Page & Trải nghiệm tương tác
- **Thiết kế văn hoá kết hợp hiện đại:** Giao diện Responsive hoàn hảo cho Mobile, Tablet và Desktop.
- **Hỗ trợ Dual Theme (Light / Dark):** Lưu trạng thái giao diện vào LocalStorage kèm cơ chế **Anti-FOUC** (ngăn chặn chớp nháy màn hình khi tải trang).
- **Kể chuyện 4 chặng workshop (Storytelling):**
  - *Chặng 1 - Trầm Tịch:* Giới thiệu nguồn gốc và chất liệu truyền thống.
  - *Chặng 2 - Khởi Sắc:* Pha phối sắc màu tự nhiên từ cỏ cây hoa lá.
  - *Chặng 3 - Tác Hình:* Kỹ thuật tạo hình và điêu khắc cùng nghệ nhân.
  - *Chặng 4 - Trùng Tích:* Hoàn thiện tác phẩm tò he và lưu giữ kỷ niệm.
- **Hiệu ứng chuyển động mượt mà:** Hoạt ảnh linh vật ngựa tò he chuyển động, thư viện ảnh nghệ thuật và bảng FAQ giải đáp thắc mắc.

### 2. Hệ thống Đặt vé & Mua vé thông minh
- **Hỗ trợ vé đơn & vé nhóm:** Tự động điều chỉnh số lượng thông tin người tham gia theo gói dịch vụ đã chọn.
- **Mã đơn hàng chuẩn hoá:** Tự động sinh mã đơn duy nhất định dạng `THNH-xxxx-xxxx`.
- **Kiểm tra mã giảm giá (Coupon):**
  - Xác thực trực tiếp qua Database Function RPC (`validate_coupon`), ngăn chặn nguy cơ rò rỉ mã hoặc coupon enumeration.
  - Kiểm tra điều kiện hiệu lực: hạn dùng, số lượt còn lại và trạng thái kích hoạt.

### 3. Tích hợp Thanh toán Realtime (payOS & VietQR)
- **Tạo mã QR tức thì:** Sinh mã QR thanh toán chuẩn VietQR và payOS với số tiền và nội dung chuyển khoản được nhúng sẵn.
- **Tiện ích thao tác 1 chạm:** Hỗ trợ sao chép số tài khoản, số tiền, cú pháp chuyển khoản và tải hình ảnh mã QR về máy.
- **Nhận diện thanh toán tự động:**
  - Bắt Webhook tự động từ payOS cập nhật đơn hàng sang trạng thái `paid`.
  - Kết hợp Supabase Realtime thông báo trực tiếp trên màn hình của khách hàng mà không cần tải lại trang.

### 4. Hệ thống Email Vé Điện Tử Tự Động
- **Mẫu email HTML thiết kế chuyên nghiệp:** Mẫu email riêng biệt cho vé người đại diện (Group Ticket), vé từng thành viên (Member Ticket) và email tra cứu (Lookup Email).
- **Mã QR vé cá nhân hoá:** Nhúng mã QR vé điện tử trực tiếp vào email giúp khách hàng dễ dàng lưu lại.
- **Tích hợp Google Apps Script (GAS) Web App:** Hỗ trợ gửi email tự động với độ ổn định cao và chi phí tối ưu.

### 5. Tra cứu Vé (Ticket Lookup)
- **Tra cứu đa phương thức:** Tra cứu nhanh chóng thông qua Số điện thoại, Email hoặc Mã đơn hàng (`THNH-xxxx-xxxx`).
- **Giao diện thẻ vé điện tử:** Hiển thị chi tiết thông tin gói vé, danh sách thành viên trong đoàn và trạng thái check-in của từng cá nhân.
- **Tính năng chia sẻ & Tải vé:** Tải mã QR về điện thoại hoặc gửi lại email xác nhận vé về hòm thư chỉ với 1 click.

### 6. Cổng Check-in Quét QR Sự Kiện
- **Quét trực tiếp qua Camera:** Tích hợp bộ giải mã mã vạch mạnh mẽ (`html5-qrcode` & `jsqr`), hoạt động trơn tru trên trình duyệt di động.
- **Bảo mật & Chống gian lận:** Xác thực chữ ký mã vé qua Database RPC (`checkin_ticket`), ngăn chặn check-in lặp hoặc vé không hợp lệ.
- **Chế độ soát vé linh hoạt:** Hỗ trợ check-in lẻ từng thành viên hoặc check-in toàn bộ đoàn cùng một lúc.
- **Phản hồi xúc giác & âm thanh:** Phát âm thanh thông báo và rung xúc giác (Haptic Feedback) ngay khi quét thành công.

### 7. Trang Quản Trị Hệ Thống (Admin Dashboard)
- **Xác thực bảo mật:** Phân quyền quản trị viên thông qua Supabase Authentication.
- **Quản lý dữ liệu toàn diện:**
  - 📦 **Gói Dịch Vụ (Plan):** Quản lý giá tiền, số lượng vé, giới hạn mỗi đơn, quà tặng kèm (nước, tò he).
  - 🏷️ **Mã Giảm Giá (Coupon):** Quản lý mức giảm giá, hạn sử dụng, giới hạn lượt dùng và bật/tắt kích hoạt.
  - 📝 **Khách Hàng Đăng Ký (Registration):** Quản lý danh sách khách tham dự, gói vé, mã nhóm và liên hệ.
  - 💳 **Giao Dịch Thanh Toán (Payment):** Theo dõi doanh thu, trạng thái thanh toán và lịch sử giao dịch.
  - 📰 **Bài Viết & Tin Tức (News/Posts):** Quản lý tin tức truyền thông sự kiện.
- **Báo cáo & Thống kê:** Theo dõi số lượng đơn thành công, tổng doanh thu và tỷ lệ check-in tại hội trường.

### 8. Serverless APIs & Tác Vụ Cron Định Kỳ
- `api/create-payment-link.js`: Tạo yêu cầu thanh toán bảo mật với payOS.
- `api/payos-webhook.js`: Tiếp nhận webhook xác thực chữ ký từ payOS.
- `api/send-email.js`: Điều phối và gửi email vé điện tử.
- `api/cron-cleanup-orders.js`: Tự động hủy và giải phóng suất cho các đơn hết hạn thanh toán (chạy định kỳ qua Vercel Cron).
- `api/cron-scan-emails.js`: Tự động quét và gửi bù email cho các giao dịch thành công chưa nhận được vé.

---

## 🛠️ Công nghệ sử dụng

| Phân hệ | Công nghệ | Mục đích |
| :--- | :--- | :--- |
| **Giao diện (Frontend)** | [React 18](https://react.dev/) | Xây dựng Single Page Application với React Hooks, Lazy & Suspense |
| **Công cụ Build** | [Vite 6](https://vite.dev/) | HMR tốc độ cao, cấu hình HTTPS dev server và tối ưu bundle chunks |
| **Cơ sở dữ liệu & Auth** | [Supabase](https://supabase.com/) | PostgreSQL, Stored Procedures (RPC), Realtime Channel & Supabase Auth |
| **Cổng thanh toán** | [payOS](https://payos.vn/) & [VietQR](https://vietqr.io/) | Sinh mã QR thanh toán ngân hàng tự động và Webhook xác thực giao dịch |
| **Quét mã Check-in** | [html5-qrcode](https://scanapp.org/) & [jsqr](https://github.com/cozmo/jsQR) | Quét và nhận diện mã QR thời gian thực từ camera thiết bị |
| **Biểu tượng (Icons)** | [Lucide React](https://lucide.dev/) | Bộ icon vector hiện đại, sắc nét |
| **Xử lý ảnh & Email** | Sharp, PNGJS, Google Apps Script | Tối ưu hóa hình ảnh và hệ thống gửi thư điện tử tự động |
| **Triển khai & Cron** | [Vercel](https://vercel.com/) | Serverless Functions, Static Hosting, Header CSP & Cron Jobs |

---

## 📁 Cấu trúc thư mục

```text
to-he-ngua-he/
├── api/                           # Vercel Serverless Functions
│   ├── _cors.js                   # Cấu hình CORS dùng chung
│   ├── create-payment-link.js     # Khởi tạo liên kết thanh toán payOS
│   ├── cron-cleanup-orders.js     # Cron dọn dẹp đơn hàng hết hạn
│   ├── cron-scan-emails.js        # Cron quét gửi bù email vé
│   ├── payos-webhook.js           # Webhook nhận xác nhận thanh toán từ payOS
│   └── send-email.js              # API gửi email vé điện tử
├── db/                            # Kịch bản SQL và Stored Procedures Supabase
│   ├── schema_public.sql          # Định nghĩa cấu trúc bảng, RLS và triggers
│   ├── create_booking.sql         # RPC giao dịch tạo đơn hàng & đăng ký slot
│   ├── confirm_payment.sql        # RPC xác nhận giao dịch thanh toán
│   ├── validate_coupon.sql        # RPC kiểm tra tính hợp lệ của mã giảm giá
│   ├── lookup_booking.sql         # RPC tra cứu đơn vé an toàn
│   ├── checkin_ticket.sql         # RPC quét và xác thực vé check-in
│   └── check_payment_status.sql   # RPC kiểm tra trạng thái thanh toán
├── mail/                          # Mẫu email HTML & Script gửi email
│   ├── group-ticket-email-template.html   # Mẫu email vé đoàn
│   ├── member-ticket-email-template.html  # Mẫu email vé cá nhân
│   ├── lookup-email-template.html         # Mẫu email gửi lại thông tin tra cứu
│   └── send-email-gas.js                  # Script gửi thư qua Google Apps Script
├── public/                        # Tài nguyên tĩnh công khai (Logo, Mascot, Banner)
│   ├── to-he-mascot-run.webp      # Linh vật tò he chuyển động
│   ├── to-he-title-horizontal.png # Logo chữ thương hiệu ngang
│   ├── to-he-title-calligraphy.png# Chữ thư pháp nghệ thuật Tò He Ngựa Hé
│   └── phases/                    # Hình ảnh các chặng workshop
├── src/
│   ├── components/                # Các thành phần giao diện chính
│   │   ├── AdminCheckin.jsx       # Bảng điều khiển soát vé cho Admin
│   │   ├── AdminDashboard.jsx     # Tổng quan quản trị viên và báo cáo
│   │   ├── AdminSidebar.jsx       # Thanh điều hướng Admin
│   │   ├── CheckinQrScanner.jsx   # Thành phần quét mã QR qua Camera
│   │   ├── DataManager.jsx        # Trình quản lý dữ liệu (CRUD các bảng)
│   │   ├── DeleteConfirmModal.jsx # Modal xác nhận xóa an toàn
│   │   ├── EditModal.jsx          # Modal thêm và chỉnh sửa dữ liệu
│   │   ├── LandingPage.jsx        # Trang chủ giới thiệu workshop
│   │   ├── LoadingScreen.jsx      # Màn hình chờ mở đầu ứng dụng
│   │   ├── LookupModal.jsx        # Hộp thoại tra cứu vé nhanh
│   │   ├── RegistrationForm.jsx   # Form đăng ký và thanh toán đa bước
│   │   └── ToggleCouponModal.jsx  # Modal bật/tắt kích hoạt coupon
│   ├── utils/                     # Các hàm tiện ích hỗ trợ
│   ├── AdminPage.jsx              # Trang quản trị tổng thể
│   ├── App.jsx                    # Bộ điều hướng Route và quản lý Theme
│   ├── CheckinPage.jsx            # Trang check-in chuyên dụng tại cửa
│   ├── Login.jsx                  # Màn hình đăng nhập quản trị
│   ├── LookupPage.jsx             # Trang tra cứu vé đầy đủ
│   ├── RegisterPage.jsx           # Trang đăng ký workshop độc lập
│   ├── supabaseClient.js          # Kết nối Supabase Client
│   └── tableConfig.js             # Cấu hình bảng dữ liệu và quan hệ
├── index.html                     # Điểm vào HTML chính
├── package.json                   # Danh sách thư viện và scripts
├── vercel.json                    # Cấu hình bảo mật, chuyển hướng và Crons
└── vite.config.js                 # Cấu hình Vite & máy chủ proxy
```

---

## 🚀 Hướng dẫn Cài đặt & Khởi chạy

### 1. Yêu cầu hệ thống
- **Node.js**: Phiên bản `18.x` trở lên (Khuyến nghị `20.x LTS`)
- **Trình quản lý gói**: `npm`, `yarn` hoặc `pnpm`

### 2. Cài đặt các gói phụ thuộc
```bash
# Clone dự án từ GitHub
git clone https://github.com/MN1356/to-he-ngua-he.git

# Di chuyển vào thư mục dự án
cd to-he-ngua-he

# Cài đặt các gói thư viện
npm install
```

### 3. Cấu hình biến môi trường
Tạo file `.env` tại thư mục gốc dự án:
```bash
cp .env.example .env
```

Cập nhật các giá trị cấu hình tương ứng trong file `.env`:
```env
# Cấu hình Supabase (Lấy từ Supabase Project Settings > API)
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
SUPABASE_API_KEY=your-supabase-service-role-or-anon-key

# Cấu hình Cổng thanh toán payOS (Lấy từ https://my.payos.vn)
PAYOS_CLIENT_ID=your-payos-client-id
PAYOS_API_KEY=your-payos-api-key
PAYOS_CHECKSUM_KEY=your-payos-checksum-key

# Cấu hình Web App Google Apps Script gửi email tự động (tùy chọn)
GOOGLE_SCRIPT_WEBHOOK_URL=https://script.google.com/macros/s/your-script-id/exec
```

### 4. Khởi tạo Cơ sở Dữ liệu & RPC (Supabase SQL)
Truy cập vào **Supabase Dashboard** > **SQL Editor** và lần lượt thực thi các kịch bản SQL nằm trong thư mục `db/`:
1. `db/schema_public.sql`: Khởi tạo bảng dữ liệu (`plan`, `coupon`, `payment`, `registration`, `checkin`), thiết lập RLS và triggers.
2. `db/create_booking.sql`: Hàm RPC xử lý đặt vé an toàn.
3. `db/confirm_payment.sql`: Hàm RPC xác nhận giao dịch thanh toán.
4. `db/validate_coupon.sql`: Hàm RPC kiểm tra mã giảm giá an toàn.
5. `db/lookup_booking.sql`: Hàm RPC hỗ trợ tra cứu thông tin vé.
6. `db/checkin_ticket.sql`: Hàm RPC soát vé qua mã QR.

### 5. Chạy ứng dụng

- **Môi trường phát triển thông thường (Development):**
  ```bash
  npm run dev
  ```
  Truy cập tại: `http://localhost:5173`

- **Môi trường phát triển với HTTPS (Cần thiết khi thử nghiệm Camera quét QR trên điện thoại):**
  ```bash
  npm run dev:https
  ```

- **Đóng gói sản phẩm (Production Build):**
  ```bash
  npm run build
  ```

- **Xem trước bản đóng gói (Preview):**
  ```bash
  npm run preview
  ```

---

## 🔒 Hướng dẫn Quản trị & Soát vé

- **Đăng nhập Quản trị viên:**
  - Nhấp vào biểu tượng 🔒 ở góc phải thanh điều hướng hoặc truy cập đường dẫn `/admin` (hoặc `#admin`).
  - Đăng nhập bằng tài khoản Quản trị viên được cấp phép qua Supabase Auth.
- **Trang Soát vé Check-in:**
  - Nhân sự ban tổ chức truy cập đường dẫn `/checkin` để mở máy quét QR camera.
  - Hướng camera vào mã QR vé của người tham gia để tự động xác thực và ghi nhận check-in.

---

## 🤝 Đóng góp & Bản quyền

Mọi đóng góp, đề xuất và báo cáo lỗi xin vui lòng tạo [Issue](https://github.com/MN1356/to-he-ngua-he/issues) hoặc gửi [Pull Request](https://github.com/MN1356/to-he-ngua-he/pulls).

Dự án được xây dựng và phát triển cho chuỗi workshop văn hóa nghệ thuật **Tò He Ngựa Hé**.
Bản quyền © 2026 Tò He Ngựa Hé Team. Toàn bộ quyền được bảo lưu.
