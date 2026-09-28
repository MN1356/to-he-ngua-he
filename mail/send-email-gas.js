/**
 * GOOGLE APPS SCRIPT: GỬI EMAIL VÉ VÀ MÃ QR WORKSHOP TÒ HE NGỰA HÉ
 * -------------------------------------------------------------
 * Hướng dẫn triển khai Web App:
 * 1. Truy cập https://script.google.com và tạo một Dự án mới.
 * 2. Đổi tên dự án thành: "To He Ngua He - Email Service".
 * 3. Tạo file HTML mới: bấm dấu (+) cạnh Các tệp -> chọn "HTML" -> đặt tên chính xác là:
 *    lookup-gas-template
 *    (Sau đó copy toàn bộ nội dung từ file lookup-gas-template.html dán đè vào).
 * 4. Tại file Code.gs, dán toàn bộ nội dung mã nguồn file này vào.
 * 5. Bấm "Triển khai" (Deploy) -> "Tùy chọn triển khai mới" (New deployment).
 *    - Loại: Chọn "Ứng dụng web" (Web app).
 *    - Mô tả: "Phát hành dịch vụ gửi mail tự động".
 *    - Thực thi dưới dạng (Execute as): "Tôi" (Me - địa chỉ Gmail của bạn).
 *    - Ai có quyền truy cập (Who has access): "Bất kỳ ai" (Anyone) -> RẤT QUAN TRỌNG!
 * 6. Bấm "Triển khai" -> Cấp quyền truy cập tài khoản Google (Authorize Access).
 * 7. Sao chép "URL ứng dụng web" (Web App URL) có dạng:
 *    https://script.google.com/macros/s/AKfycb.../exec
 * 8. Dán URL này vào biến môi trường:
 *    GOOGLE_SCRIPT_WEBHOOK_URL=https://script.google.com/macros/s/AKfycb.../exec
 */

// Hàm xử lý nhận HTTP POST từ PayOS Webhook / Backend Vercel
function doPost(e) {
  try {
    const rawData = e.postData ? e.postData.contents : null;
    if (!rawData) {
      return ContentService.createTextOutput(JSON.stringify({ 
        success: false, 
        error: "Không nhận được dữ liệu (Empty request body)" 
      })).setMimeType(ContentService.MimeType.JSON);
    }

    const orderData = JSON.parse(rawData);
    
    if (!orderData.buyerEmail) {
      return ContentService.createTextOutput(JSON.stringify({ 
        success: false, 
        error: "Thiếu địa chỉ email người nhận (buyerEmail)" 
      })).setMimeType(ContentService.MimeType.JSON);
    }

    sendWorkshopTicketEmail(orderData);

    return ContentService.createTextOutput(JSON.stringify({ 
      success: true, 
      message: "Gửi email xác nhận vé thành công!",
      orderCode: orderData.orderCode,
      recipient: orderData.buyerEmail
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    Logger.log("Lỗi trong doPost: " + error.toString());
    return ContentService.createTextOutput(JSON.stringify({ 
      success: false, 
      error: error.toString() 
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// Hỗ trợ kiểm tra khi mở link trực tiếp trên trình duyệt
function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    status: "online",
    message: "Google Apps Script Web App gửi email Workshop Tò He Ngựa Hé đang hoạt động bình thường!"
  })).setMimeType(ContentService.MimeType.JSON);
}

function sendWorkshopTicketEmail(orderData) {
  const recipient = orderData.buyerEmail;
  const subject = `[Tò He Ngựa Hé] Xác Nhận Vé & Mã QR Đơn Hàng #${orderData.orderCode}`;

  // Khởi tạo template từ file HTML
  const template = HtmlService.createTemplateFromFile("lookup-gas-template");

  // Gán các trường dữ liệu động
  template.isPaid = orderData.isPaid !== undefined ? orderData.isPaid : true;
  template.orderCode = orderData.orderCode || "THNH-XXXX";
  template.buyerName = orderData.buyerName || "Quý khách";
  template.buyerPhone = orderData.buyerPhone || "---";
  template.buyerEmail = orderData.buyerEmail || "---";
  template.planName = orderData.planName || "Vé Workshop Trải Nghiệm";
  template.planDetails = orderData.planDetails || "";
  template.totalAmountFormatted = orderData.totalAmountFormatted || "0 đ";
  template.createdAtFormatted = orderData.createdAtFormatted || new Date().toLocaleString("vi-VN");
  template.lookupWebUrl = orderData.lookupWebUrl || `https://tohenguahe.vercel.app/lookup?phone=${encodeURIComponent(orderData.buyerPhone)}&groupId=${encodeURIComponent(orderData.orderCode)}`;
  
  // Danh sách người tham gia (mảng nhiều vé)
  template.participants = orderData.participants || [
    { name: orderData.buyerName, phone: orderData.buyerPhone, ticket_code: orderData.orderCode + "-01" }
  ];

  // Render HTML
  const htmlBody = template.evaluate().getContent();

  // Gửi qua GmailApp
  GmailApp.sendEmail(recipient, subject, "Vui lòng xem email này trên ứng dụng hoặc trình duyệt hỗ trợ HTML.", {
    htmlBody: htmlBody,
    name: "Tò He Ngựa Hé Workshop"
  });

  Logger.log(`Email đã gửi thành công tới: ${recipient}`);
}

// Hàm chạy thử nghiệm gửi email
function testSendWorkshopEmail() {
  const sampleOrder = {
    isPaid: true,
    orderCode: "THNH-2026-X88",
    buyerName: "Nguyễn Văn A",
    buyerPhone: "0912345678",
    buyerEmail: "nguoimua@example.com", // Thay bằng email thật để test
    planName: "Gói Nhóm Bạn Bè",
    planDetails: "3 người • 3 phần nước • 3 tò he",
    totalAmountFormatted: "450.000 đ",
    createdAtFormatted: "24/09/2026 15:30",
    lookupWebUrl: "https://tohenguahe.vercel.app/lookup?phone=0912345678&groupId=THNH-2026-X88",
    participants: [
      { 
        name: "Nguyễn Văn A", 
        phone: "0912345678", 
        email: "nguyenvana@gmail.com",
        ticket_code: "THNH-X88-01",
        qr_content: "4de46cfb-0f3f-4225-87b5-4054d106b2c6" // UUID người 1
      },
      { 
        name: "Trần Thị B", 
        phone: "0988123456", 
        email: "tranthib@gmail.com",
        ticket_code: "THNH-X88-02",
        qr_content: "8a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d" // UUID người 2
      },
      { 
        name: "Lê Văn C", 
        phone: "0977888999", 
        email: "levanc@gmail.com",
        ticket_code: "THNH-X88-03",
        qr_content: "f9e8d7c6-b5a4-3210-9876-543210fedcba" // UUID người 3
      }
    ]
  };

  sendWorkshopTicketEmail(sampleOrder);
}
