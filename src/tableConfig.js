export const TABLE_CONFIGS = {
  coupon: {
    id: 'coupon',
    label: 'Mã Giảm Giá',
    singular: 'Mã giảm giá',
    primaryKey: 'id',
    hasStatusFilter: true,
    defaultSort: { column: 'created_at', ascending: false },
    columns: [
      { key: 'id', label: 'ID', type: 'text', readOnly: true, hideInTable: true },
      { key: 'code', label: 'Mã Coupon', type: 'text', required: true, placeholder: 'VD: TET2026, SUMMER50' },
      { key: 'discount', label: 'Mức giảm VNĐ', type: 'number', dataType: 'int', required: true, placeholder: 'VD: 50000 (số nguyên)' },
      { key: 'remaining', label: 'Lượt dùng còn lại', type: 'number', dataType: 'int', required: true, placeholder: 'VD: 100 (số nguyên)' },
      { key: 'active', label: 'Kích hoạt', type: 'boolean', required: false },
      { key: 'expiry_date', label: 'Hạn sử dụng', type: 'datetime-local', required: false },
      { key: 'created_at', label: 'Ngày tạo', type: 'datetime', readOnly: true, autoGen: true }
    ]
  },
  plan: {
    id: 'plan',
    label: 'Gói Dịch Vụ',
    singular: 'Gói dịch vụ',
    primaryKey: 'id',
    hasStatusFilter: true,
    defaultSort: { column: 'price', ascending: true },
    columns: [
      { key: 'id', label: 'ID', type: 'text', readOnly: true, hideInTable: true },
      { key: 'name', label: 'Tên gói', type: 'text', required: true, placeholder: 'VD: Gói Cơ Bản, Gói Trải Nghiệm VIP' },
      { key: 'price', label: 'Giá VNĐ', type: 'number', dataType: 'int', required: true, placeholder: 'VD: 150000 (số nguyên)' },
      { key: 'people', label: 'Số người', type: 'number', dataType: 'int', required: false, placeholder: 'VD: 1' },
      { key: 'drink', label: 'Số nước uống', type: 'number', dataType: 'int', required: false, placeholder: 'VD: 1' },
      { key: 'tohe', label: 'Số tò he', type: 'number', dataType: 'int', required: false, placeholder: 'VD: 1' },
      { key: 'description', label: 'Mô tả chi tiết', type: 'textarea', required: false, placeholder: 'Mô tả quyền lợi gói...' },
      { key: 'remaining', label: 'Slot còn lại', type: 'number', dataType: 'int', required: true, placeholder: 'VD: 50 (số nguyên)' },
      { key: 'max_per_order', label: 'Tối đa / đơn', type: 'number', dataType: 'int', required: true, placeholder: 'VD: 1 hoặc 4 (số nguyên)' },
      { key: 'active', label: 'Kích hoạt', type: 'boolean', required: false }
    ]
  },
  registration: {
    id: 'registration',
    label: 'Đăng Ký Khách Hàng',
    singular: 'Đơn đăng ký',
    primaryKey: 'id',
    defaultSort: { column: 'created_at', ascending: false },
    columns: [
      { key: 'id', label: 'ID', type: 'text', readOnly: true, hideInTable: true },
      { key: 'name', label: 'Họ tên', type: 'text', required: true, placeholder: 'VD: Nguyễn Văn A' },
      { key: 'phone', label: 'Số điện thoại', type: 'tel', required: true, placeholder: 'VD: 0912345678' },
      { key: 'email', label: 'Email', type: 'email', required: true, placeholder: 'VD: a@gmail.com' },
      { key: 'plan_id', label: 'Gói đăng ký', type: 'relation', relationTable: 'plan', relationDisplay: 'name', placeholder: 'Chọn gói...' },
      { key: 'group_id', label: 'Mã nhóm', type: 'text', placeholder: 'VD: THNH, NHOM01...' },
      { key: 'created_at', label: 'Thời gian đăng ký', type: 'datetime', readOnly: true, autoGen: true }
    ]
  },
  payment: {
    id: 'payment',
    label: 'Giao Dịch Thanh Toán',
    singular: 'Giao dịch thanh toán',
    primaryKey: 'id',
    defaultSort: { column: 'created_at', ascending: false },
    columns: [
      { key: 'id', label: 'ID', type: 'text', readOnly: true, hideInTable: true },
      { key: 'buyer_name', label: 'Tên người mua', type: 'text', required: true, placeholder: 'VD: Nguyễn Văn A' },
      { key: 'buyer_phone', label: 'Số điện thoại', type: 'tel', required: true, placeholder: 'VD: 0912345678' },
      { key: 'buyer_email', label: 'Email', type: 'email', required: false, placeholder: 'VD: a@gmail.com' },
      { key: 'amount', label: 'Số tiền thanh toán VNĐ', type: 'number', dataType: 'int', required: true, placeholder: 'VD: 250000 (số nguyên)' },
      { key: 'paid', label: 'Đã thanh toán', type: 'boolean', required: false },
      { key: 'coupon_id', label: 'Mã giảm giá đã áp dụng', type: 'relation', relationTable: 'coupon', relationDisplay: 'code', placeholder: 'Chọn mã coupon tùy chọn...' },
      { key: 'created_at', label: 'Thời gian thanh toán', type: 'datetime', readOnly: true, autoGen: true }
    ]
  },
  post: {
    id: 'post',
    label: 'Bài Viết Truyền Thông',
    singular: 'Bài viết',
    primaryKey: 'id',
    defaultSort: { column: 'created_at', ascending: false },
    columns: [
      { key: 'id', label: 'ID', type: 'text', readOnly: true, hideInTable: true },
      { key: 'title', label: 'Tiêu đề bài viết', type: 'text', required: true, placeholder: 'VD: Khai mạc workshop...' },
      { key: 'category', label: 'Chuyên mục', type: 'text', required: true, placeholder: 'VD: Sự kiện & Workshop' },
      { key: 'author', label: 'Tác giả', type: 'text', required: false, placeholder: 'VD: Ban Truyền Thông' },
      { key: 'featured', label: 'Nổi bật', type: 'boolean', required: false },
      { key: 'image_url', label: 'Link ảnh bìa', type: 'text', required: false, placeholder: 'https://...' },
      { key: 'summary', label: 'Tóm tắt ngắn', type: 'textarea', required: true, placeholder: 'Tóm tắt nội dung...' },
      { key: 'content', label: 'Nội dung chi tiết', type: 'textarea', required: true, placeholder: 'Nội dung bài viết...' },
      { key: 'created_at', label: 'Ngày tạo', type: 'datetime', readOnly: true, autoGen: true }
    ]
  }
};
