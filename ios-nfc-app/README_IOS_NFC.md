# SSA Hotel PMS — Ứng dụng iOS CoreNFC (Quẹt trực tiếp chip CCCD trên iPhone)

Dự án Capacitor 6 bọc trực tiếp cổng quản trị `https://ssahotel.id.vn/admin` kèm plugin Swift `CoreNFC` ([SSANfcPlugin.swift](native-ios/SSANfcPlugin.swift)) giúp **bấm 1 nút trên iPhone bật popup "Ready to Scan" gốc của Apple** để đọc trực tiếp:
- **CCCD gắn chip Việt Nam** (chuẩn ISO 7816 / ICAO 9303 eMRTD, AID `A0000002471001`).
- **Thẻ từ khách sạn MIFARE / NTAG** (đọc UID vật lý và URL NDEF).
- **Ghi bản ghi NDEF URL** lên thẻ NFC trắng ngay trên iPhone.

## Yêu cầu
1. **macOS** cài **Xcode 15+** và **CocoaPods** (`sudo gem install cocoapods` hoặc `brew install cocoapods`).
2. **Node.js 20+**.
3. **iPhone XS trở lên** chạy **iOS 15+** (trình giả lập iOS Simulator không có chip NFC phần cứng).
4. **Tài khoản Apple Developer Program** (chính sách của Apple yêu cầu tài khoản Developer trả phí để cấp Provisioning Profile cho quyền *Near Field Communication Tag Reading* `com.apple.developer.nfc.readersession.formats`).

## Cách build & cài lên iPhone (3 lệnh trên macOS)

```bash
cd ios-nfc-app
npm install
npm run setup:ios
npm run open:ios
```

Script `npm run setup:ios` tự động thực hiện toàn bộ cấu hình:
- Tạo dự án Xcode (`npx cap add ios`).
- Chép `SSANfcPlugin.swift`, `SSABridgeViewController.swift` và `App.entitlements` vào target `App`.
- Trỏ `Main.storyboard` sang `SSABridgeViewController` để tự động đăng ký plugin `window.Capacitor.Plugins.SSANfc`.
- Thêm `NFCReaderUsageDescription`, `NSCameraUsageDescription` và danh sách ISO 7816 AID (`A0000002471001`, `A0000002472001`, `D2760000850101`) vào `Info.plist`.
- Gắn `CODE_SIGN_ENTITLEMENTS = App/App.entitlements` vào cả bản Debug và Release.

## Trong Xcode
1. Chọn target **App** → tab **Signing & Capabilities**.
2. Chọn **Team** Apple Developer của bạn và đổi **Bundle Identifier** nếu cần (mặc định `vn.id.ssahotel.pms`).
3. Kiểm tra đã hiện mục **Near Field Communication Tag Reading**.
4. Cắm iPhone qua cáp USB (bật *Developer Mode* trong *Cài đặt → Quyền riêng tư & Bảo mật*), chọn iPhone ở thanh trên cùng và bấm **Run (`Cmd + R`)**.

## Kiểm tra thực tế trên iPhone
1. Mở app **SSA Hotel PMS** trên iPhone, đăng nhập nhân viên (`admin` / `123` hoặc `letan` / `123`).
2. Vào **Nghiệp vụ PMS → Khóa cửa NFC**: góc phải khung đầu đọc sẽ hiện nhãn xanh **`iOS CoreNFC đã sẵn sàng (App Native)`** và nút **`Quẹt chip CCCD (iOS CoreNFC)`**.
3. Khi **Làm thủ tục nhận phòng** hoặc **Kiểm thử mở cửa phòng**, bấm **`Quẹt chip CCCD (iOS CoreNFC)`** → popup NFC gốc của Apple hiện lên → áp phần chip của CCCD vào **đỉnh mặt lưng iPhone** để cấp khóa / mở cửa tức thì.
