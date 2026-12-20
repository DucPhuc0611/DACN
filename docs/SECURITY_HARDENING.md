# Tài liệu Triển khai & Vận hành Bảo mật — SSA Hotel PMS

Tài liệu này tổng hợp cấu hình bảo mật ở tầng ứng dụng, tầng container, tầng biên (Cloudflare WAF / Firewall) và quy trình sao lưu khôi phục 3-2-1 cho hệ thống **SSA Hotel PMS**.

---

## 1. Kiến trúc bảo mật đã tích hợp sẵn trong mã nguồn

| Lớp bảo vệ | Cơ chế thực thi | Tệp nguồn |
| :--- | :--- | :--- |
| **Xác thực & Mật khẩu** | Băm `scrypt` + salt ngẫu nhiên 16 byte, so sánh hằng thời gian `timingSafeEqual`, chống timing enumeration bằng `DUMMY_SCRYPT_HASH`, chính sách mật khẩu mạnh (`≥ 6` ký tự gồm chữ & số) cho đổi/đặt lại mật khẩu. | `backend/security.cjs`, `backend/database/db.cjs` |
| **Xác thực 2 lớp (2FA)** | TOTP chuẩn **RFC 6238** (SHA-1, 6 chữ số, chu kỳ 30 giây, chống phát lại OTP trong cùng cửa sổ) cho tài khoản Ban Giám Đốc (`admin`), tương thích Google Authenticator / Authy. | `backend/security.cjs`, `backend/server.cjs` |
| **Đặt lại mật khẩu 1 lần** | Admin cấp mã ngẫu nhiên 192-bit (hạn 15 phút, chỉ lưu hash SHA-256 trong bảng `MaDatLaiMatKhau`, dùng 1 lần duy nhất, tự hủy toàn bộ phiên cũ sau khi đổi). | `backend/database/db.cjs`, `backend/server.cjs` |
| **Quản lý phiên** | Cookie `HttpOnly; SameSite=Lax; Secure` (khi HTTPS), xoay vòng phiên chống Session Fixation, Idle Timeout trượt (nhân viên 2 giờ / khách 4 giờ / tối đa 8 giờ), thu hồi mọi thiết bị và thu hồi từ xa. | `backend/security.cjs`, `backend/database/db.cjs` |
| **Phân quyền (RBAC & Anti-IDOR)** | Kiểm tra vai trò phía server trên mọi API (`ADMIN_KEY_ROLES`, `WF_FIELD_ROLES`), cô lập dữ liệu khách theo `session.userId`, tính giá phòng & voucher tại server, chặn tải `pms-flow.js` / `pms-rooms.js` (`401`) khi chưa đăng nhập nhân viên. | `backend/database/db.cjs`, `backend/server.cjs` |
| **Chống CSRF & OWASP** | Kiểm tra `Origin`/`Referer`/`Sec-Fetch-Site` + **Double-Submit CSRF Token** (`ssa_csrf` ↔ `X-CSRF-Token`), bắt buộc `Content-Type: application/json`, chống Prototype Pollution (`sanitizeJsonValue`), parameterized SQLite queries, escape XSS đầu ra, kiểm tra magic bytes cho ảnh OCR xử lý trong RAM. | `backend/security.cjs`, `backend/server.cjs`, `backend/ai.cjs` |
| **Che cấu trúc & Rút gọn F12** | URL sạch (`/`, `/admin`), đường dẫn ảo `/assets/*`, tự động xóa chú thích & rút gọn JS/CSS/HTML trước khi gửi xuống trình duyệt, chặn truy cập trực tiếp tệp thật / tệp ẩn (`404`). | `backend/asset-minifier.cjs`, `backend/server.cjs` |
| **Giám sát & AI An ninh** | Nhật ký kiểm toán `NhatKyBaoMat` (không chứa mật khẩu/token), bảng điều khiển **An ninh & Phiên**, và luật cảnh báo `#9 (MON-SECURITY)` trong **AI Giám sát vận hành**. | `backend/database/schema.sql`, `backend/ai.cjs` |

---

## 2. Tách cấu hình Môi trường (Development vs Production)

Sao chép `.env.example` thành `.env` (đã chặn trong `.gitignore`).

| Biến môi trường | Development (Local) | Production (Render / VPS) | Ghi chú |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | `development` | `production` | Bật chuẩn sản xuất |
| `HOST` | `127.0.0.1` | `0.0.0.0` | Trong VPS có Nginx phía trước, đặt `127.0.0.1` |
| `PORT` | `4173` | `4173` (hoặc cổng cấp bởi PaaS) | Chỉ lắng nghe 1 cổng ứng dụng |
| `FORCE_HTTPS` | `0` | `1` | Tự động trả `301` HTTP → HTTPS khi proxy gửi `x-forwarded-proto: http` |
| `DISABLE_DEMO_RESET` | `0` | `1` (khi vận hành thật) | Tắt hẳn `/api/storage/reset` và `/api/db/tables` |
| `SSA_DB_PATH` | mặc định | `/var/data/ssa_hotel.db` | Trỏ về Persistent Disk tách biệt khỏi mã nguồn |
| `GEMINI_API_KEY` | để trống hoặc key test | khai báo qua Secret Manager | Không bao giờ hardcode trong mã nguồn |

Container [Dockerfile](../Dockerfile) đã cấu hình chạy bằng tài khoản không đặc quyền **`USER node`** kèm `HEALTHCHECK`.

---

## 3. Luật WAF, Rate-Limit & Chống Bot tầng biên (Cloudflare)

Khi tên miền `ssahotel.id.vn` đi qua Cloudflare (Orange Cloud Proxy):

### 3.1. SSL/TLS & Transport
- **SSL/TLS mode:** `Full (strict)`
- **Always Use HTTPS:** Bật (`On`)
- **Minimum TLS Version:** `TLS 1.2`
- **HSTS:** Bật (`max-age=31536000; includeSubDomains`) khi HTTPS ổn định.

### 3.2. Cloudflare Rate Limiting Rules (ưu tiên cho route tốn tài nguyên)
1. **Chống brute-force xác thực & đặt lại mật khẩu:**
   - Expression: `(http.request.uri.path in {"/api/auth/customer/login" "/api/auth/staff/login" "/api/auth/customer/register" "/api/auth/password-reset/confirm"})`
   - Ngưỡng: `> 20 requests / 1 phút` mỗi IP → **Block / Managed Challenge** trong 10 phút.
2. **Bảo vệ API AI (Gemini OCR & Giám sát):**
   - Expression: `(starts_with(http.request.uri.path, "/api/ai/"))`
   - Ngưỡng: `> 15 requests / 1 phút` mỗi IP → **Block** trong 5 phút.
3. **Chống spam ghi dữ liệu:**
   - Expression: `(http.request.uri.path eq "/api/storage" and http.request.method eq "POST")`
   - Ngưỡng: `> 90 requests / 1 phút` mỗi IP → **Managed Challenge**.

### 3.3. Cloudflare WAF Custom Rules
1. **Chặn dò file nhạy cảm & tấn công đường dẫn:**
   - Expression: `(http.request.uri.path contains "/.env" or http.request.uri.path contains "/.git" or http.request.uri.path contains ".db" or http.request.uri.path contains ".sql" or http.request.uri.path contains "wp-login")` → **Block**.
2. **Bảo vệ cổng quản trị `/admin` (tùy chọn cho khách sạn vận hành thật):**
   - Expression: `(starts_with(http.request.uri.path, "/admin") or http.host eq "admin.ssahotel.id.vn")` → Bật **Managed Challenge** hoặc chỉ cho phép dải IP cố định của quầy lễ tân / VPN khách sạn.
3. **Bot Fight Mode:** Bật (`On`) để chặn bot tự động quét lỗ hổng.

---

## 4. Chính sách Firewall & Cổng mạng (khi chạy trên VPS riêng)

| Cổng | Giao thức | Chính sách khuyến nghị |
| :--- | :--- | :--- |
| `443` (HTTPS) | TCP | **Mở** (tốt nhất chỉ nhận từ dải IP Cloudflare Proxy). |
| `80` (HTTP) | TCP | **Mở** chỉ để chuyển hướng `301` sang `443`. |
| `22` (SSH) | TCP | **Hạn chế** chỉ IP quản trị viên + tắt password login (dùng SSH Key). |
| `4173` (Node PMS) | TCP | **ĐÓNG** ra ngoài Internet; chỉ bind `127.0.0.1:4173` cho Nginx/Caddy reverse proxy. |
| `1433`, `3306`, `5432`, `6379` | TCP | **ĐÓNG hoàn toàn** trên firewall công cộng (`ufw deny`). |

---

## 5. Quy trình Sao lưu & Diễn tập Khôi phục (Nguyên tắc 3-2-1)

Áp dụng nguyên tắc **3 bản sao** — **2 loại phương tiện lưu trữ khác nhau** — **1 bản lưu ngoài vị trí (offsite)**:

1. **Tạo bản sao lưu nguyên tử (`VACUUM INTO`) kèm checksum SHA-256:**
   ```bash
   npm run backup
   ```
   - Tạo cặp tệp `backups/ssa_hotel_YYYY-MM-DD_HH-MM-SS.db` và `.sha256.json`.
   - Kiểm tra tự động `PRAGMA integrity_check` ngay sau khi sao lưu và xoay vòng giữ 14 bản gần nhất (`SSA_BACKUP_KEEP`).
   - Đặt biến `SSA_BACKUP_OFFSITE_DIR` (hoặc đồng bộ hàng ngày qua `rclone sync backups/ s3:ssa-hotel-backups` / Backblaze B2 / Google Drive mã hóa) để hoàn tất bản sao offsite.

2. **Lịch tự động (Cron khuyến nghị — 02:30 sáng mỗi ngày sau Night Audit):**
   ```cron
   30 2 * * * cd /app && /usr/local/bin/node scripts/backup-db.cjs >> /var/log/ssa-backup.log 2>&1
   ```

3. **Diễn tập kiểm thử khôi phục định kỳ hàng tuần (không ảnh hưởng DB đang chạy):**
   ```bash
   npm run restore:test
   ```
   - Xác thực SHA-256 chống hỏng/giả mạo tệp.
   - Khôi phục thử vào thư mục tạm, kiểm tra `PRAGMA integrity_check`, kiểm tra đủ 14 bảng lõi và đảm bảo **0 mật khẩu dạng rõ**.

4. **Khôi phục khẩn cấp khi xảy ra sự cố (có tự tạo bản dự phòng `.pre-restore.*.bak`):**
   ```bash
   node scripts/restore-test.cjs backups/ssa_hotel_YYYY-MM-DD_HH-MM-SS.db --apply
   ```
