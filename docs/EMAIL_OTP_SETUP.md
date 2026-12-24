# Hướng dẫn kích hoạt gửi Mã OTP Email thật — SSA Hotel

Hệ thống `backend/mailer.cjs` chạy hoàn toàn bằng thư viện chuẩn Node.js (không cài gói ngoài) và hỗ trợ **4 cách gửi email OTP 6 chữ số** có cơ chế tự động dự phòng (failover). Khi chưa khai báo biến môi trường nào, hệ thống vẫn hoạt động ở **chế độ dự phòng demo** để thuận tiện trình diễn.

> **Lưu ý quan trọng khi deploy trên Render Free:** Gói Render Free thường chặn hoặc giới hạn kết nối SMTP ra ngoài (cổng `465`/`587`). Do đó, nên ưu tiên **Cách 1 (Brevo HTTPS API)**, **Cách 2 (Google Apps Script Gmail)** hoặc **Cách 3 (Resend HTTPS API)** vì cả 3 đều chạy qua cổng **HTTPS 443**.

---

## Cách 1 (Khuyên dùng trên Render Free): Brevo HTTPS API — 300 email/ngày miễn phí

Ưu điểm: Gửi tới **mọi địa chỉ Gmail/Outlook khách hàng** chỉ cần xác minh 1 địa chỉ Gmail người gửi (không cần cấu hình DNS tên miền).

1. Đăng ký tài khoản miễn phí tại [brevo.com](https://www.brevo.com/).
2. Vào **Settings → Senders & IP → Senders**, xác minh 1 địa chỉ Gmail làm người gửi (ví dụ `q8.kimlong@gmail.com`).
3. Vào **SMTP & API → API Keys → Generate a new API key**.
4. Trên **Render Dashboard → Service `ssa-hotel-pms` → Environment**, thêm:
   ```env
   BREVO_API_KEY=xkeysib-...
   MAIL_FROM=SSA Hotel <q8.kimlong@gmail.com>
   ```
5. Bấm **Save Changes** để Render tự khởi động lại.

---

## Cách 2 (Không cần bên thứ 3 — dùng thẳng Gmail cá nhân): Google Apps Script Webhook

Ưu điểm: Miễn phí ~100 email/ngày bằng chính tài khoản Gmail của bạn, chạy qua HTTPS 443 trên Render Free, gửi được tới mọi khách hàng.

1. Mở [script.google.com](https://script.google.com/) → **New project**, dán đoạn mã sau:
   ```javascript
   function doPost(e) {
     var data = JSON.parse(e.postData.contents || '{}');
     var expected = PropertiesService.getScriptProperties().getProperty('MAIL_SECRET') || '';
     if (expected && data.secret !== expected) {
       return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
         .setMimeType(ContentService.MimeType.JSON);
     }
     MailApp.sendEmail({
       to: data.to,
       subject: data.subject,
       body: data.text,
       htmlBody: data.html,
       name: data.fromName || 'SSA Hotel'
     });
     return ContentService.createTextOutput(JSON.stringify({ ok: true }))
       .setMimeType(ContentService.MimeType.JSON);
   }
   ```
2. Vào **Project Settings → Script Properties**, thêm `MAIL_SECRET` = một chuỗi bí mật ngẫu nhiên (ví dụ 32 ký tự).
3. Chọn **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
4. Sao chép **Web app URL** (`https://script.google.com/macros/s/.../exec`) và khai báo trên **Render → Environment**:
   ```env
   MAIL_WEBHOOK_URL=https://script.google.com/macros/s/.../exec
   MAIL_WEBHOOK_SECRET=<chuỗi MAIL_SECRET vừa đặt>
   MAIL_FROM=SSA Hotel <q8.kimlong@gmail.com>
   ```

---

## Cách 3: Resend HTTPS API (khi đã xác minh DNS tên miền `ssahotel.id.vn`)

> Lưu ý: Nếu chưa xác minh DNS cho `ssahotel.id.vn` trên Resend, tài khoản Resend miễn phí chỉ cho gửi thử về đúng địa chỉ email chủ tài khoản Resend.

1. Tạo API Key tại [resend.com](https://resend.com/) và xác minh DNS (SPF/DKIM) cho `ssahotel.id.vn`.
2. Khai báo trên **Render → Environment**:
   ```env
   RESEND_API_KEY=re_...
   MAIL_FROM=SSA Hotel <no-reply@ssahotel.id.vn>
   ```

---

## Cách 4: SMTP trực tiếp (VPS / Docker cục bộ / Gmail App Password)

1. Bật **Xác minh 2 bước (2-Step Verification)** cho tài khoản Gmail.
2. Tạo **App Password (Mật khẩu ứng dụng)** 16 ký tự tại Google Account Security.
3. Khai báo trong `.env` (chạy local) hoặc biến môi trường VPS:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=your_gmail@gmail.com
   SMTP_PASS=xxxx xxxx xxxx xxxx
   MAIL_FROM=SSA Hotel <your_gmail@gmail.com>
   ```
   *(Bộ gửi thư hỗ trợ cả cổng `465` TLS và cổng `587` STARTTLS, tự loại bỏ khoảng trắng trong App Password của Gmail.)*

---

## Kiểm thử gửi email OTP

Trên máy có Node.js (hoặc trong Shell của Render):

```bash
npm run mail:test -- q8.kimlong@gmail.com
```

Để tắt hoàn toàn chế độ dự phòng hiển thị `demoOtp` khi vận hành thực tế:

```env
ALLOW_DEMO_OTP=0
```
