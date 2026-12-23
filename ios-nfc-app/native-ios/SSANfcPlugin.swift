import Foundation
import Capacitor
import CoreNFC

@objc(SSANfcPlugin)
public class SSANfcPlugin: CAPPlugin, CAPBridgedPlugin, NFCTagReaderSessionDelegate, NFCNDEFReaderSessionDelegate {
    public let identifier = "SSANfcPlugin"
    public let jsName = "SSANfc"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scanTag", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeNdefUrl", returnType: CAPPluginReturnPromise)
    ]

    private var tagSession: NFCTagReaderSession?
    private var ndefWriteSession: NFCNDEFReaderSession?
    private var pendingScanCall: CAPPluginCall?
    private var pendingWriteCall: CAPPluginCall?
    private var pendingWriteUrl: URL?

    // MARK: - JS Bridge Methods

    @objc public func isSupported(_ call: CAPPluginCall) {
        call.resolve([
            "supported": NFCTagReaderSession.readingAvailable,
            "ndefSupported": NFCNDEFReaderSession.readingAvailable,
            "platform": "ios"
        ])
    }

    @objc public func scanTag(_ call: CAPPluginCall) {
        guard NFCTagReaderSession.readingAvailable else {
            call.reject("Thiết bị iPhone này không hỗ trợ đầu đọc NFC (cần iPhone XS trở lên, iOS 15+).")
            return
        }

        let prompt = call.getString("message") ?? "Áp sát thẻ CCCD gắn chip hoặc thẻ phòng NFC vào đỉnh iPhone"

        DispatchQueue.main.async {
            if let oldCall = self.pendingScanCall {
                self.pendingScanCall = nil
                oldCall.reject("Đã hủy phiên quét NFC trước đó.")
            }
            self.tagSession?.invalidate()
            self.tagSession = nil

            self.pendingScanCall = call
            let session = NFCTagReaderSession(
                pollingOption: [.iso14443, .iso15693, .iso18092],
                delegate: self,
                queue: nil
            )
            session?.alertMessage = prompt
            self.tagSession = session
            session?.begin()
        }
    }

    @objc public func writeNdefUrl(_ call: CAPPluginCall) {
        guard NFCNDEFReaderSession.readingAvailable else {
            call.reject("Thiết bị iPhone này không hỗ trợ ghi thẻ NFC NDEF.")
            return
        }

        let rawUrl = (call.getString("url") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: rawUrl), let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" else {
            call.reject("Đường dẫn URL khóa phòng NFC không hợp lệ.")
            return
        }

        let prompt = call.getString("message") ?? "Áp sát thẻ NFC trắng (NTAG) vào đỉnh iPhone để ghi khóa phòng"

        DispatchQueue.main.async {
            if let oldCall = self.pendingWriteCall {
                self.pendingWriteCall = nil
                oldCall.reject("Đã hủy phiên ghi thẻ NFC trước đó.")
            }
            self.ndefWriteSession?.invalidate()
            self.ndefWriteSession = nil

            self.pendingWriteUrl = url
            self.pendingWriteCall = call
            let session = NFCNDEFReaderSession(
                delegate: self,
                queue: nil,
                invalidateAfterFirstRead: false
            )
            session.alertMessage = prompt
            self.ndefWriteSession = session
            session.begin()
        }
    }

    // MARK: - Helpers

    private func formatHexUid(_ data: Data) -> String {
        return data.map { String(format: "%02X", $0) }.joined(separator: ":")
    }

    private func extractNdefUrlAndCredential(from message: NFCNDEFMessage?) -> (url: String, credential: String) {
        guard let records = message?.records else { return ("", "") }
        for record in records {
            if let uri = record.wellKnownTypeURIPayload() {
                let urlStr = uri.absoluteString
                if let comps = URLComponents(url: uri, resolvingAgainstBaseURL: false),
                   let cred = comps.queryItems?.first(where: { $0.name == "nfcCred" })?.value,
                   !cred.isEmpty {
                    return (urlStr, cred)
                }
                return (urlStr, "")
            }
        }
        return ("", "")
    }

    private func finishScan(resolve payload: [String: Any], session: NFCTagReaderSession, alert: String = "Đã đọc thẻ NFC thành công!") {
        DispatchQueue.main.async {
            guard let call = self.pendingScanCall else { return }
            self.pendingScanCall = nil
            session.alertMessage = alert
            session.invalidate()
            self.tagSession = nil
            call.resolve(payload)
        }
    }

    private func failScan(_ message: String, session: NFCTagReaderSession? = nil) {
        DispatchQueue.main.async {
            guard let call = self.pendingScanCall else { return }
            self.pendingScanCall = nil
            if let s = session {
                s.invalidate(errorMessage: message)
            }
            self.tagSession = nil
            call.reject(message)
        }
    }

    private func finishWrite(resolve payload: [String: Any], session: NFCNDEFReaderSession, alert: String = "Đã ghi khóa phòng NFC thành công!") {
        DispatchQueue.main.async {
            guard let call = self.pendingWriteCall else { return }
            self.pendingWriteCall = nil
            self.pendingWriteUrl = nil
            session.alertMessage = alert
            session.invalidate()
            self.ndefWriteSession = nil
            call.resolve(payload)
        }
    }

    private func failWrite(_ message: String, session: NFCNDEFReaderSession? = nil) {
        DispatchQueue.main.async {
            guard let call = self.pendingWriteCall else { return }
            self.pendingWriteCall = nil
            self.pendingWriteUrl = nil
            if let s = session {
                s.invalidate(errorMessage: message)
            }
            self.ndefWriteSession = nil
            call.reject(message)
        }
    }

    // MARK: - NFCTagReaderSessionDelegate (Đọc CCCD gắn chip ISO 7816 + MIFARE/NTAG)

    public func tagReaderSessionDidBecomeActive(_ session: NFCTagReaderSession) {
        // Phiên đọc chip NFC đã sẵn sàng
    }

    public func tagReaderSession(_ session: NFCTagReaderSession, didInvalidateWithError error: Error) {
        DispatchQueue.main.async {
            guard let call = self.pendingScanCall else {
                self.tagSession = nil
                return
            }
            self.pendingScanCall = nil
            self.tagSession = nil
            if let nfcErr = error as? NFCReaderError,
               nfcErr.code == .readerSessionInvalidationErrorUserCanceled {
                call.reject("Đã hủy quét thẻ NFC.")
                return
            }
            call.reject("Lỗi đầu đọc CoreNFC: \(error.localizedDescription)")
        }
    }

    public func tagReaderSession(_ session: NFCTagReaderSession, didDetect tags: [NFCTag]) {
        guard let firstTag = tags.first else {
            self.failScan("Không phát hiện thẻ NFC hợp lệ.", session: session)
            return
        }

        if tags.count > 1 {
            session.alertMessage = "Phát hiện nhiều thẻ cùng lúc. Vui lòng chỉ áp 1 thẻ CCCD/NFC."
            session.restartPolling()
            return
        }

        session.connect(to: firstTag) { error in
            if let error = error {
                self.failScan("Không thể kết nối chip thẻ NFC: \(error.localizedDescription)", session: session)
                return
            }

            switch firstTag {
            case .iso7816(let isoTag):
                // CCCD gắn chip Việt Nam (ICAO 9303 eMRTD, AID A0000002471001) hoặc thẻ ISO 7816
                let uid = self.formatHexUid(isoTag.identifier)
                let aid = isoTag.initialSelectedAID
                let label = aid.uppercased() == "A0000002471001" ? "Đã nhận diện chip CCCD (ICAO 9303)!" : "Đã đọc chip ISO 7816!"
                self.finishScan(resolve: [
                    "uid": uid,
                    "credential": uid,
                    "tech": "ISO7816-CCCD",
                    "aid": aid,
                    "ndefUrl": ""
                ], session: session, alert: label)

            case .miFare(let mifareTag):
                // Thẻ từ khách sạn MIFARE / NTAG213/215/216 (đọc cả UID vật lý lẫn URL NDEF nếu hỗ trợ)
                let uid = self.formatHexUid(mifareTag.identifier)
                mifareTag.queryNDEFStatus { status, _, _ in
                    if status == .notSupported {
                        self.finishScan(resolve: [
                            "uid": uid,
                            "credential": uid,
                            "tech": "MIFARE",
                            "aid": "",
                            "ndefUrl": ""
                        ], session: session, alert: "Đã đọc thẻ NFC (\(uid))!")
                        return
                    }
                    mifareTag.readNDEF { message, _ in
                        let ndef = self.extractNdefUrlAndCredential(from: message)
                        let credential = ndef.credential.isEmpty ? uid : ndef.credential
                        self.finishScan(resolve: [
                            "uid": uid,
                            "credential": credential,
                            "tech": "MIFARE",
                            "aid": "",
                            "ndefUrl": ndef.url
                        ], session: session, alert: "Đã đọc thẻ NFC (\(uid))!")
                    }
                }

            case .iso15693(let iso15693Tag):
                let uid = self.formatHexUid(iso15693Tag.identifier)
                self.finishScan(resolve: [
                    "uid": uid,
                    "credential": uid,
                    "tech": "ISO15693",
                    "aid": "",
                    "ndefUrl": ""
                ], session: session)

            case .feliCa(let feliCaTag):
                let uid = self.formatHexUid(feliCaTag.currentIDm)
                self.finishScan(resolve: [
                    "uid": uid,
                    "credential": uid,
                    "tech": "FELICA",
                    "aid": "",
                    "ndefUrl": ""
                ], session: session)

            @unknown default:
                self.failScan("Loại thẻ NFC chưa được hỗ trợ.", session: session)
            }
        }
    }

    // MARK: - NFCNDEFReaderSessionDelegate (Ghi URL khóa phòng lên thẻ NTAG trắng)

    public func readerSessionDidBecomeActive(_ session: NFCNDEFReaderSession) {
        // Phiên ghi thẻ NDEF đã sẵn sàng
    }

    public func readerSession(_ session: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {
        // Không dùng khi đã triển khai didDetect tags
    }

    public func readerSession(_ session: NFCNDEFReaderSession, didInvalidateWithError error: Error) {
        DispatchQueue.main.async {
            guard let call = self.pendingWriteCall else {
                self.ndefWriteSession = nil
                self.pendingWriteUrl = nil
                return
            }
            self.pendingWriteCall = nil
            self.pendingWriteUrl = nil
            self.ndefWriteSession = nil
            if let nfcErr = error as? NFCReaderError,
               nfcErr.code == .readerSessionInvalidationErrorUserCanceled {
                call.reject("Đã hủy ghi thẻ NFC.")
                return
            }
            call.reject("Lỗi phiên ghi thẻ NFC: \(error.localizedDescription)")
        }
    }

    public func readerSession(_ session: NFCNDEFReaderSession, didDetect tags: [NFCNDEFTag]) {
        guard let targetUrl = self.pendingWriteUrl, let tag = tags.first else {
            self.failWrite("Không tìm thấy thẻ NTAG hợp lệ.", session: session)
            return
        }

        if tags.count > 1 {
            session.alertMessage = "Vui lòng chỉ áp 1 thẻ NFC trắng vào đỉnh iPhone."
            session.restartPolling()
            return
        }

        session.connect(to: tag) { error in
            if let error = error {
                self.failWrite("Kết nối thẻ thất bại: \(error.localizedDescription)", session: session)
                return
            }

            tag.queryNDEFStatus { status, _, queryErr in
                if let queryErr = queryErr {
                    self.failWrite("Không kiểm tra được trạng thái thẻ: \(queryErr.localizedDescription)", session: session)
                    return
                }
                guard status == .readWrite else {
                    self.failWrite("Thẻ này chỉ đọc (Read-Only) hoặc không hỗ trợ ghi NDEF. Hãy dùng thẻ NTAG trắng.", session: session)
                    return
                }
                guard let payload = NFCNDEFPayload.wellKnownTypeURIPayload(url: targetUrl) else {
                    self.failWrite("Không tạo được bản ghi URL NDEF.", session: session)
                    return
                }
                let message = NFCNDEFMessage(records: [payload])
                tag.writeNDEF(message) { writeErr in
                    if let writeErr = writeErr {
                        self.failWrite("Ghi thẻ thất bại: \(writeErr.localizedDescription)", session: session)
                        return
                    }
                    self.finishWrite(resolve: [
                        "ok": true,
                        "url": targetUrl.absoluteString
                    ], session: session)
                }
            }
        }
    }
}
