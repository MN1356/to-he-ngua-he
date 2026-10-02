/**
 * GOOGLE APPS SCRIPT: DỊCH VỤ GỬI EMAIL VÉ NHÓM & VÉ CÁ NHÂN WORKSHOP TÒ HE NGỰA HÉ
 * ====================================================================================
 * 
 * HƯỚNG DẪN TRIỂN KHAI HOÀN CHỈNH TRÊN GOOGLE APPS SCRIPT:
 * ------------------------------------------------------------------------------------
 * 1. Truy cập https://script.google.com và tạo một Dự án mới.
 * 2. Đổi tên dự án thành: "To He Ngua He - Email Service".
 * 
 * 3. TẠO CÁC FILE TEMPLATE HTML TRONG DỰ ÁN (Bấm dấu [+] -> chọn "HTML"):
 *    a. File 1: Đặt tên chính xác là: group-ticket-gas-template
 *       -> Copy toàn bộ nội dung file mail/group-ticket-gas-template.html dán đè vào.
 *    b. File 2: Đặt tên chính xác là: member-ticket-gas-template
 *       -> Copy toàn bộ nội dung file mail/member-ticket-gas-template.html dán đè vào.
 *    c. File 3 (Dự phòng cho vé lẻ / lookup): Đặt tên là: lookup-gas-template
 *       -> Copy toàn bộ nội dung file mail/lookup-gas-template.html dán đè vào.
 * 
 * 4. TẠI FILE Code.gs:
 *    -> Dán toàn bộ nội dung của file này (send-email-gas.js) vào.
 * 
 * 5. BẤM "TRIỂN KHAI" (DEPLOY) -> "Tùy chọn triển khai mới" (New deployment):
 *    - Chọn loại: "Ứng dụng web" (Web app).
 *    - Mô tả: "Hệ thống gửi email vé nhóm & thành viên tự động".
 *    - Thực thi dưới dạng (Execute as): "Tôi" (Me - Gmail của bạn).
 *    - Ai có quyền truy cập (Who has access): "Bất kỳ ai" (Anyone) -> BẮT BUỘC!
 * 6. Bấm "Triển khai" -> Cấp quyền truy cập tài khoản Google (Authorize Access).
 * 7. Sao chép "URL ứng dụng web" (Web App URL) có dạng:
 *    https://script.google.com/macros/s/AKfycb.../exec
 * 8. Dán URL vào file .env hoặc biến môi trường Vercel:
 *    GOOGLE_SCRIPT_WEBHOOK_URL=https://script.google.com/macros/s/AKfycb.../exec
 */

/**
 * Endpoint xử lý HTTP POST từ Backend Vercel / Webhook PayOS
 */
function doPost(e) {
  try {
    const rawData = e.postData ? e.postData.contents : null;
    if (!rawData) {
      return createJsonResponse({ 
        success: false, 
        error: "Không nhận được dữ liệu (Empty request body)" 
      });
    }

    const orderData = JSON.parse(rawData);
    
    // Kiểm tra dữ liệu tối thiểu
    if (!orderData.buyerEmail && (!orderData.participants || orderData.participants.length === 0)) {
      return createJsonResponse({ 
        success: false, 
        error: "Thiếu thông tin người nhận email (buyerEmail hoặc participants rỗng)" 
      });
    }

    // Nhận diện loại vé: Vé nhóm (nhiều người) hay Vé đơn lẻ
    const isGroupOrder = Boolean(
      orderData.isGroup === true ||
      (Array.isArray(orderData.participants) && orderData.participants.length > 1)
    );

    let result;
    if (isGroupOrder) {
      result = sendGroupTicketsWorkflow(orderData);
    } else {
      result = sendSingleTicketWorkflow(orderData);
    }

    return createJsonResponse(result);

  } catch (error) {
    Logger.log("Lỗi trong doPost: " + error.toString());
    return createJsonResponse({ 
      success: false, 
      error: error.toString() 
    });
  }
}

/**
 * Endpoint xử lý HTTP GET (kiểm tra trạng thái service khi mở trên browser)
 */
function doGet(e) {
  return createJsonResponse({
    status: "online",
    service: "To He Ngua He - Group & Member Ticket Email Service",
    timestamp: new Date().toISOString(),
    templatesSupported: [
      "group-ticket-gas-template",
      "member-ticket-gas-template",
      "lookup-gas-template"
    ]
  });
}

/**
 * ====================================================================================
 * QUY TRÌNH GỬI EMAIL VÉ NHÓM / ĐOÀN ĐÔNG NGƯỜI
 * ====================================================================================
 * Gồm 2 nhánh:
 * 1. Gửi email tổng hợp toàn đoàn cho Trưởng nhóm / Người đặt (kèm đầy đủ vé và QR của cả nhóm)
 * 2. Tự động gửi email cá nhân kèm mã QR riêng cho từng thành viên trong nhóm có địa chỉ email
 */
function sendGroupTicketsWorkflow(orderData) {
  const sendMode = orderData.sendMode || "all"; // "all" | "leader_only" | "members_only" | "single_member"
  const orderCode = orderData.orderCode || "THNH-XXXX-XXXX";
  const participants = Array.isArray(orderData.participants) ? orderData.participants : [];
  const results = {
    success: true,
    orderCode: orderCode,
    isGroup: true,
    totalMembers: participants.length,
    leaderEmailSent: false,
    membersEmailedCount: 0,
    recipients: [],
    errors: []
  };

  // ----------------------------------------------------------------------------------
  // BƯỚC 1: GỬI EMAIL VÉ NHÓM TỔNG HỢP CHO TRƯỞNG NHÓM (LEADER)
  // ----------------------------------------------------------------------------------
  const leaderEmail = (orderData.buyerEmail || "").trim();
  const shouldSendLeader = (sendMode === "all" || sendMode === "leader_only") && 
                           leaderEmail && 
                           !leaderEmail.includes("@tohenguahe.vn") && 
                           leaderEmail.includes("@");

  if (shouldSendLeader) {
    try {
      const template = getSafeTemplate("group-ticket-gas-template", "lookup-gas-template");
      
      // Gán dữ liệu cho template
      template.isPaid = orderData.isPaid !== undefined ? orderData.isPaid : true;
      template.orderCode = orderCode;
      template.buyerName = orderData.buyerName || "Quý khách";
      template.buyerPhone = orderData.buyerPhone || "---";
      template.buyerEmail = leaderEmail;
      template.planName = orderData.planName || "Vé Workshop Trải Nghiệm Nhóm";
      template.planDetails = orderData.planDetails || "";
      template.totalAmountFormatted = orderData.totalAmountFormatted || "0 đ";
      template.createdAtFormatted = orderData.createdAtFormatted || new Date().toLocaleString("vi-VN");
      template.lookupWebUrl = orderData.lookupWebUrl || buildLookupUrl(orderData.buyerPhone, orderCode);
      template.venue = orderData.venue || "Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội";
      template.venueMapUrl = orderData.venueMapUrl || "https://www.google.com/maps/search/?api=1&query=XVW2%2BVC+Bach+Mai%2C+Ha+Noi%2C+Vietnam";
      template.participants = participants;

      const htmlBody = template.evaluate().getContent();
      const subject = `[Tò He Ngựa Hé] Xác Nhận Vé Nhóm #${orderCode} - Tấm vé chạm vào di sản đã thuộc về bạn!`;

      GmailApp.sendEmail(leaderEmail, subject, "Vui lòng xem email này trên ứng dụng hỗ trợ HTML.", {
        htmlBody: htmlBody,
        name: "Tò He Ngựa Hé Workshop"
      });

      results.leaderEmailSent = true;
      results.recipients.push({ role: "leader", email: leaderEmail, status: "sent" });
      Logger.log(`[Group] Đã gửi email vé nhóm cho Trưởng đoàn: ${leaderEmail}`);
    } catch (err) {
      Logger.log(`[Group] Lỗi khi gửi email cho trưởng nhóm (${leaderEmail}): ` + err.toString());
      results.errors.push({ role: "leader", email: leaderEmail, error: err.toString() });
    }
  }

  // ----------------------------------------------------------------------------------
  // BƯỚC 2: GỬI EMAIL VÉ CÁ NHÂN CHO TỪNG THÀNH VIÊN TRONG NHÓM
  // ----------------------------------------------------------------------------------
  if (sendMode !== "leader_only" && participants.length > 0) {
    for (let i = 0; i < participants.length; i++) {
      const mem = participants[i];
      const memEmail = (mem.email || "").trim();

      // Bỏ qua nếu không có email, hoặc là email dummy hệ thống tự sinh (@tohenguahe.vn)
      if (!memEmail || memEmail.includes("@tohenguahe.vn") || !memEmail.includes("@")) {
        continue;
      }

      // Nếu đang ở chế độ gửi lẻ 1 thành viên cụ thể (single_member)
      if (sendMode === "single_member" && orderData.targetEmail && memEmail.toLowerCase() !== orderData.targetEmail.toLowerCase()) {
        continue;
      }

      // Tránh gửi lặp cho trưởng nhóm nếu email thành viên trùng hoàn toàn với email trưởng nhóm (và đã gửi ở bước 1)
      if (shouldSendLeader && memEmail.toLowerCase() === leaderEmail.toLowerCase() && i === 0) {
        continue;
      }

      // Thêm khoảng nghỉ ngắn (delay) chống rate-limit khi gửi nhiều email liên tiếp
      Utilities.sleep(350);

      try {
        const memTemplate = getSafeTemplate("member-ticket-gas-template", "group-ticket-gas-template");
        const ticketNum = (i + 1 < 10 ? '0' + (i + 1) : String(i + 1));
        const ticketCode = mem.ticket_code || `${orderCode}-${ticketNum}`;
        const qrPayload = mem.qr_content || mem.QR_content || mem.id || ticketCode;
        const qrUrl = "https://quickchart.io/qr?size=160&text=" + encodeURIComponent(qrPayload);

        // Gán dữ liệu cho template cá nhân
        memTemplate.memberName = mem.name || `Thành viên ${ticketNum}`;
        memTemplate.memberPhone = mem.phone || orderData.buyerPhone || "---";
        memTemplate.memberEmail = memEmail;
        memTemplate.ticketCode = ticketCode;
        memTemplate.qrUrl = qrUrl;
        memTemplate.ticketNum = ticketNum;
        memTemplate.totalMembers = participants.length;
        memTemplate.orderCode = orderCode;
        memTemplate.leaderName = orderData.buyerName || "Trưởng nhóm";
        memTemplate.planName = orderData.planName || "Vé Workshop Trải Nghiệm";
        memTemplate.planDetails = orderData.planDetails || "";
        memTemplate.venue = orderData.venue || "Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội";
        memTemplate.venueMapUrl = orderData.venueMapUrl || "https://www.google.com/maps/search/?api=1&query=XVW2%2BVC+Bach+Mai%2C+Ha+Noi%2C+Vietnam";
        memTemplate.lookupWebUrl = orderData.lookupWebUrl || buildLookupUrl(orderData.buyerPhone, orderCode);

        const memHtml = memTemplate.evaluate().getContent();
        const memSubject = `[Tò He Ngựa Hé] Vé Workshop Dành Cho ${memTemplate.memberName} (Nhóm #${orderCode})`;

        GmailApp.sendEmail(memEmail, memSubject, "Vui lòng xem email này trên ứng dụng hỗ trợ HTML.", {
          htmlBody: memHtml,
          name: "Tò He Ngựa Hé Workshop"
        });

        results.membersEmailedCount++;
        results.recipients.push({ role: "member", index: i + 1, name: mem.name, email: memEmail, status: "sent" });
        Logger.log(`[Member] Đã gửi vé thành viên [${ticketCode}] tới: ${memEmail}`);
      } catch (memErr) {
        Logger.log(`[Member] Lỗi khi gửi vé cho thành viên ${mem.name} (${memEmail}): ` + memErr.toString());
        results.errors.push({ role: "member", name: mem.name, email: memEmail, error: memErr.toString() });
      }
    }
  }

  results.message = `Gửi vé nhóm #${orderCode} hoàn tất. Trưởng nhóm: ${results.leaderEmailSent ? 'Đã gửi' : 'Bỏ qua/Không gửi'}, Thành viên: ${results.membersEmailedCount} email.`;
  return results;
}

/**
 * ====================================================================================
 * QUY TRÌNH GỬI EMAIL VÉ ĐƠN LẺ (1 NGƯỜI)
 * ====================================================================================
 */
function sendSingleTicketWorkflow(orderData) {
  const recipient = (orderData.buyerEmail || "").trim();
  if (!recipient || recipient.includes("@tohenguahe.vn") || !recipient.includes("@")) {
    return {
      success: false,
      error: `Địa chỉ email không hợp lệ để gửi thư: ${recipient}`
    };
  }

  const orderCode = orderData.orderCode || "THNH-XXXX-XXXX";
  const template = getSafeTemplate("lookup-gas-template", "group-ticket-gas-template");

  template.isPaid = orderData.isPaid !== undefined ? orderData.isPaid : true;
  template.orderCode = orderCode;
  template.buyerName = orderData.buyerName || "Quý khách";
  template.buyerPhone = orderData.buyerPhone || "---";
  template.buyerEmail = recipient;
  template.planName = orderData.planName || "Vé Workshop Trải Nghiệm";
  template.planDetails = orderData.planDetails || "";
  template.totalAmountFormatted = orderData.totalAmountFormatted || "0 đ";
  template.createdAtFormatted = orderData.createdAtFormatted || new Date().toLocaleString("vi-VN");
  template.venue = orderData.venue || "Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội";
  template.venueMapUrl = orderData.venueMapUrl || "https://www.google.com/maps/search/?api=1&query=XVW2%2BVC+Bach+Mai%2C+Ha+Noi%2C+Vietnam";
  template.lookupWebUrl = orderData.lookupWebUrl || buildLookupUrl(orderData.buyerPhone, orderCode);
  template.participants = Array.isArray(orderData.participants) && orderData.participants.length > 0 
    ? orderData.participants 
    : [{ name: orderData.buyerName, phone: orderData.buyerPhone, email: recipient, ticket_code: `${orderCode}-01` }];

  const htmlBody = template.evaluate().getContent();
  const subject = `[Tò He Ngựa Hé] Xác Nhận Vé Workshop #${orderCode} - Tấm vé chạm vào di sản đã thuộc về bạn!`;

  GmailApp.sendEmail(recipient, subject, "Vui lòng xem email này trên ứng dụng hỗ trợ HTML.", {
    htmlBody: htmlBody,
    name: "Tò He Ngựa Hé Workshop"
  });

  return {
    success: true,
    message: `Đã gửi vé thành công tới: ${recipient}`,
    orderCode: orderCode,
    recipient: recipient
  };
}

/**
 * Hàm hỗ trợ lấy template an toàn (có cơ chế fallback nếu file chưa được tạo)
 */
function getSafeTemplate(preferredName, fallbackName) {
  try {
    return HtmlService.createTemplateFromFile(preferredName);
  } catch (e1) {
    Logger.log(`[Warning] Không tìm thấy file template "${preferredName}", chuyển sang dùng "${fallbackName}": ` + e1.toString());
    try {
      return HtmlService.createTemplateFromFile(fallbackName);
    } catch (e2) {
      return HtmlService.createTemplateFromFile("lookup-gas-template");
    }
  }
}

/**
 * Tạo URL tra cứu chuẩn
 */
function buildLookupUrl(phone, orderCode) {
  const p = encodeURIComponent(phone || "");
  const g = encodeURIComponent(orderCode || "");
  return `https://tohenguahe.vercel.app/lookup?phone=${p}&groupId=${g}`;
}

/**
 * Tạo JSON output chuẩn cho Google Apps Script
 */
function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * ====================================================================================
 * HÀM TEST THỬ NGHIỆM GỬI EMAIL VÉ NHÓM TRONG GOOGLE APPS SCRIPT EDITOR
 * ====================================================================================
 * Hướng dẫn test:
 * 1. Mở file này trên script.google.com
 * 2. Thay đổi địa chỉ email của bạn tại biến testEmail bên dưới.
 * 3. Chọn hàm "testSendGroupTicketEmail" từ danh sách hàm -> Bấm "Chạy" (Run).
 * 4. Kiểm tra hộp thư đến của bạn để xem cả 2 mẫu email (Vé nhóm & Vé thành viên).
 */
function testSendGroupTicketEmail() {
  const testEmail = Session.getActiveUser().getEmail() || "your-email@gmail.com";
  Logger.log("Bắt đầu test gửi vé nhóm tới: " + testEmail);

  const sampleGroupOrder = {
    isPaid: true,
    orderCode: "THNH-2026-TEST",
    buyerName: "Nguyễn Văn A (Trưởng Đoàn)",
    buyerPhone: "0912345678",
    buyerEmail: testEmail, // Nhận email tổng hợp toàn đoàn
    planName: "Gói Nhóm Bạn Bè (3 Người)",
    planDetails: "3 người tham gia • 3 phần nước thảo mộc • 3 tò he mang về",
    venue: "Xưởng Cafe Thor Complex, 459C Bạch Mai, phường Bạch Mai, Hà Nội",
    totalAmountFormatted: "450.000 đ",
    createdAtFormatted: new Date().toLocaleString("vi-VN"),
    lookupWebUrl: "https://tohenguahe.vercel.app/lookup?phone=0912345678&groupId=THNH-2026-TEST",
    sendMode: "all",
    participants: [
      {
        name: "Nguyễn Văn A",
        phone: "0912345678",
        email: testEmail,
        ticket_code: "THNH-TEST-01",
        qr_content: "test-uuid-leader-001"
      },
      {
        name: "Trần Thị B",
        phone: "0988123456",
        email: testEmail, // Gửi tới cùng email test để kiểm tra mẫu thành viên
        ticket_code: "THNH-TEST-02",
        qr_content: "test-uuid-member-002"
      },
      {
        name: "Lê Văn C",
        phone: "0977888999",
        email: "", // Thành viên này không có email -> hệ thống sẽ tự động bỏ qua
        ticket_code: "THNH-TEST-03",
        qr_content: "test-uuid-member-003"
      }
    ]
  };

  const res = sendGroupTicketsWorkflow(sampleGroupOrder);
  Logger.log("Kết quả test: " + JSON.stringify(res, null, 2));
}
