/**
 * GOOGLE APPS SCRIPT: GỬI EMAIL VÉ VÀ MÃ QR WORKSHOP TÒ HE NGỰA HÉ
 * -------------------------------------------------------------
 * Hướng dẫn:
 * 1. Trên script.google.com, tạo file HTML tên là: lookup-gas-template (hoặc EmailTemplate)
 *    và dán nội dung từ file lookup-gas-template.html vào đó.
 * 2. Dán đoạn mã này vào Code.gs và chạy hàm testSendWorkshopEmail().
 */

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
