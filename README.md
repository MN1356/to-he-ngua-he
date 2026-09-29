# 🎨 Tò He Ngựa Hé - Workshop Nghệ Thuật & Trải Nghiệm Dân Gian

<p align="center">
  <img src="./public/vite.svg" alt="Tò He Ngựa Hé Logo" width="80" height="80" />
</p>

<p align="center">
  <b>Website Landing Page kết hợp Hệ thống Quản trị & Đăng ký Workshop Nặn Tò He Dân Gian hại điện</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-18.3.1-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 18" />
  <img src="https://img.shields.io/badge/Vite-6.4.3-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/Supabase-Database%20%26%20Auth-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/payOS-Realtime%20Payment-0066FF?style=for-the-badge" alt="payOS" />
  <img src="https://img.shields.io/badge/License-Private-lightgrey?style=for-the-badge" alt="License" />
</p>

---

## 📌 Giới thiệu dự án

**Tò He Ngựa Hé** là nền tảng trực tuyến dành riêng cho chuỗi sự kiện workshop trải nghiệm nặn tò he truyền thống kết hợp không gian thưởng trà, cà phê và nghệ thuật tạo hình sáng tạo. Dự án kết hợp giữa giao diện người dùng (Landing Page) bắt mắt, giàu bản sắc văn hóa cùng hệ thống quản trị dữ liệu (Admin Dashboard) mạnh mẽ hỗ trợ quản lý đặt chỗ, gói dịch vụ, mã coupon và giao dịch thanh toán.

---

## ✨ Tính năng nổi bật chính

### 🌟 1. Dành cho Khách hàng (Landing Page).
- **Giao diện đậm chất văn hoá & hiện đại:** Thiết kế responsive chuẩn mực trên Mobile, Tablet và Desktop. Hỗ trợ chuyển đổi giao diện **Sáng / Tối (Dark / Light Mode)** linh hoạt lưu trữ theo trình duyệt.
- **Giới thiệu gói trải nghiệm (Plans):** Hiển thị danh sách các gói dịch vụ cập nhật trực tiếp theo thời gian thực từ cơ sở dữ liệu (giá vé, số người, phần nước, số lượng tò he mang về).
- **Quy trình đăng ký 3 bước mượt mà (Stepper Wizard):**
  1. **Bước 1 - Chọn gói & Thông tin:** Nhập thông tin liên hệ, chọn gói workshop và áp dụng mã giảm giá (Coupon).
  2. **Bước 2 - Xác nhận đơn đăng ký:** Tự động tạo mã đơn hàng độc nhất (`THNHxxxx`), hiển thị chi tiết số tiền và chiết khấu.
  3. **Bước 3 - Thanh toán chuyển khoản thông minh:** 
     - Tích hợp mã QR thanh toán ngân hàng (VietQR / payOS).
     - Sao chép nhanh số tài khoản, số tiền và nội dung chuyển khoản chỉ với 1 click.
     - **Tự động nhận diện thanh toán:** Tích hợp Webhook Supabase Realtime, tự động phát hiện giao dịch thành công và xuất vé điện tử tức thì.

### 🛡️ 2. Dành cho Quản trị viên (Admin Dashboard)
- **Xác thực bảo mật:** Đăng nhập an toàn thông qua Supabase Authentication.
- **Quản lý toàn diện 4 thực thể dữ liệu:**
  - 🏷️ **Mã Giảm Giá (Coupon):** Thêm, sửa, kích hoạt/hủy kích hoạt mã, cấu hình số tiền giảm, giới hạn lượt dùng và thời hạn sử dụng.
  - 📦 **Gói Dịch Vụ (Plan):** Điều chỉnh tên gói, đơn giá, số người tham gia, suất tò he và quyền lợi đi kèm.
  - 📝 **Đăng Ký Tham Gia (Registration):** Quản lý hồ sơ khách đăng ký, số điện thoại, email và gói đăng ký.
  - 💳 **Giao Dịch Thanh Toán (Payment):** Theo dõi lịch sử dòng tiền, doanh thu và mã ưu đãi đã sử dụng.
- **Trải nghiệm quản trị thông minh:**
  - Tìm kiếm toàn văn (Search) và sắp xếp dữ liệu linh hoạt.
  - Form thêm mới và chỉnh sửa trực quan qua Modal có kiểm tra dữ liệu đầu vào.
  - Xóa dữ liệu an toàn với Modal xác nhận 2 lớp.
  - Đồng bộ trạng thái tức thì giữa Dashboard và Landing Page thông qua Supabase Realtime & Custom Event Bus.

---

## 🛠️ Công nghệ sử dụng

| Phân hệ | Công nghệ | Chi tiết |
| :--- | :--- | :--- |
| **Frontend Framework** | [React 18](https://react.dev/) | React Hooks, Lazy Loading, Suspense |
| **Build Tool & Server** | [Vite 6](https://vitejs.dev/) | HMR siêu tốc, tối ưu hóa bundle chunks và bảo mật Proxy API |
| **Backend & Database** | [Supabase](https://supabase.com/) | PostgreSQL, Supabase Auth, Row Level Security (RLS), Realtime Broadcast |
| **Icons & Visuals** | [Lucide React](https://lucide.dev/) | Bộ icon hiện đại, tải nhẹ và mượt mà |
| **Styling** | Vanilla CSS + CSS Variables | Hỗ trợ Dual Theme (Light/Dark mode), Glassmorphism, Hiệu ứng chuyển động mượt mà |
| **Cổng thanh toán** | VietQR / payOS Webhook | Tự động sinh mã QR chuyển khoản và bắt sự kiện thanh toán qua Realtime |

---

## 📁 Cấu trúc thư mục

```text
to-he-ngua-he/
├── public/                     # Static assets công khai
├── src/
│   ├── components/
│   │   ├── DataManager.jsx     # Bảng điều khiển quản trị viên (Admin Dashboard)
│   │   ├── DeleteConfirmModal.jsx # Modal xác nhận thao tác xóa
│   │   ├── EditModal.jsx       # Modal thêm/sửa bản ghi đa năng
│   │   ├── LandingPage.jsx     # Giao diện chính của Landing Page & Stepper thanh toán
│   │   └── ToggleCouponModal.jsx # Modal bật/tắt kích hoạt coupon
│   ├── App.jsx                 # Điều hướng chính giữa Landing Page và Admin Dashboard
│   ├── index.css               # Phong cách toàn cục & CSS biến (Themes)
│   ├── landing.css             # Phong cách riêng cho Landing Page & Booking Stepper
│   ├── Login.jsx               # Form đăng nhập tài khoản quản trị
│   ├── main.jsx                # Điểm khởi động ứng dụng React
│   ├── supabaseClient.js       # Khởi tạo và cấu hình Supabase Client
│   └── tableConfig.js          # Khai báo schema, trường dữ liệu & quan hệ cho Admin
├── .env.example                # File mẫu định nghĩa biến môi trường
├── index.html                  # HTML entry point
├── package.json                # Danh sách thư viện và scripts npm
└── vite.config.js              # Cấu hình Vite, Server Proxy bảo mật và tối ưu Chunks
```

---

## 🚀 Hướng dẫn cài đặt & Khởi chạy

### 1. Yêu cầu hệ thống
- [Node.js](https://nodejs.org/) phiên bản `18.x` hoặc cao hơn
- Quản lý gói: `npm` hoặc `yarn` / `pnpm`

### 2. Cài đặt các gói phụ thuộc
Clone repository và cài đặt thư viện:
```bash
git clone https://github.com/MN1356/to-he-ngua-he.git
cd to-he-ngua-he
npm install
```

### 3. Cấu hình biến môi trường
Tạo file `.env` tại thư mục gốc dự án dựa trên file `.env.example`:

```bash
cp .env.example .env
```

Điền các thông tin kết nối Supabase của bạn vào file `.env`:
```env
# URL dự án Supabase của bạn
VITE_SUPABASE_URL=https://your-project-id.supabase.co

# Public Anon Key của Supabase
VITE_SUPABASE_ANON_KEY=your-anon-public-key

# Hoặc cấu hình cho Vite Proxy an toàn:
SUPABASE_HOST=https://your-project-id.supabase.co
SUPABASE_ANON_PUBLIC_KEY=your-anon-public-key
SUPABASE_API_KEY=your-service-role-or-anon-key
```

### 4. Khởi tạo Cơ sở dữ liệu (Supabase SQL)
Truy cập vào **Supabase Dashboard > SQL Editor** và chạy đoạn mã SQL dưới đây để tạo cấu trúc 4 bảng và kích hoạt tính năng Realtime:

```sql
-- 1. Bảng Gói Dịch Vụ (plan)
CREATE TABLE IF NOT EXISTS public.plan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    price BIGINT NOT NULL,
    people INT DEFAULT 1,
    drink INT DEFAULT 0,
    tohe INT DEFAULT 0,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Bảng Mã Giảm Giá (coupon)
CREATE TABLE IF NOT EXISTS public.coupon (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    discount BIGINT NOT NULL,
    remaining INT NOT NULL DEFAULT 0,
    active BOOLEAN DEFAULT true,
    expiry_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Bảng Đăng Ký Khách Hàng (registration)
CREATE TABLE IF NOT EXISTS public.registration (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    plan_id UUID REFERENCES public.plan(id) ON DELETE SET NULL,
    payment_id TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Bảng Giao Dịch Thanh Toán (payment)
CREATE TABLE IF NOT EXISTS public.payment (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_name TEXT NOT NULL,
    buyer_phone TEXT NOT NULL,
    buyer_email TEXT,
    amount BIGINT NOT NULL,
    coupon_id UUID REFERENCES public.coupon(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Bảng Bài Viết Truyền Thông (post)
CREATE TABLE IF NOT EXISTS public.post (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    author TEXT,
    featured BOOLEAN DEFAULT false,
    image_url TEXT,
    summary TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Bật tính năng Realtime cho các bảng
ALTER PUBLICATION supabase_realtime ADD TABLE public.plan;
ALTER PUBLICATION supabase_realtime ADD TABLE public.coupon;
ALTER PUBLICATION supabase_realtime ADD TABLE public.payment;
ALTER PUBLICATION supabase_realtime ADD TABLE public.registration;
ALTER PUBLICATION supabase_realtime ADD TABLE public.post;
```

### 5. Chạy ứng dụng

- **Môi trường phát triển (Development):**
  ```bash
  npm run dev
  ```
  Truy cập ứng dụng tại: `http://localhost:3000`

- **Đóng gói sản phẩm (Production Build):**
  ```bash
  npm run build
  ```

- **Xem thử bản build (Preview):**
  ```bash
  npm run preview
  ```

---

## 🔒 Đăng nhập Quản trị viên (Admin)

1. Trên góc phải thanh điều hướng của Landing Page, nhấp vào biểu tượng 🔒 **Ổ khóa** (hoặc truy cập chế độ Admin).
2. Đăng nhập bằng tài khoản email & mật khẩu đã được cấp phép trong **Supabase Auth**.
3. Sau khi xác thực thành công, hệ thống sẽ mở giao diện **Quản trị dữ liệu (Data Manager)** cho phép quản lý mã giảm giá, gói dịch vụ, đơn đăng ký và lịch sử giao dịch.

---

## 🤝 Đóng góp & Phát triển

Mọi ý kiến đóng góp, báo lỗi hoặc yêu cầu tính năng mới xin vui lòng mở [Issue](https://github.com/MN1356/to-he-ngua-he/issues) hoặc gửi [Pull Request](https://github.com/MN1356/to-he-ngua-he/pulls).

---

## 📄 Bản quyền

Dự án phát triển cho sự kiện workshop văn hóa **Tò He Ngựa Hé**. Bản quyền thuộc về đội ngũ phát triển dự án.
