/* UI adapter for the shared PMS engine — aligned with Chapter 4 Use Cases (12 Level-2 UCs). */
const pms = HotelPMS.create(localStorage);
let operationTab = 'booking';
let reportLookupDate = '';
const groupNames = {
    booking: 'Đặt / nhận phòng',
    stay: 'Điều chỉnh lưu trú',
    service: 'POS & Minibar',
    rooms: 'Buồng phòng / kỹ thuật',
    nfc: 'Khóa cửa NFC',
    checkout: 'Trả phòng / tất toán',
    audit: 'Kiểm toán & báo cáo'
};
const taskKindNames = {
    hanhly: 'Hành lý',
    thatlac: 'Đồ thất lạc',
    donphong: 'Phân công dọn phòng',
    baotri: 'Bảo trì phòng ngừa',
    vattu: 'Đề xuất vật tư (QA-QC)',
    datban: 'Đặt bàn / suất Spa'
};
const esc = escapeHTML;
const moneyLabel = value => '$' + Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const opt = (value, label) => ({ value, label });

const hasWebNfc = typeof window !== 'undefined' && ('NDEFReader' in window);
const isIosDevice = typeof navigator !== 'undefined' && (
    /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1)
);
const getNativeIosNfc = () => {
    const plugin = typeof window !== 'undefined' ? window.Capacitor?.Plugins?.SSANfc : null;
    return (plugin && typeof plugin.scanTag === 'function') ? plugin : null;
};
const staffRoleLower = () => String(currentStaff?.ChucDanh || '').trim().toLowerCase();
const canUseNfc = () => ['admin', 'letan', 'truongca', 'kiemtoan'].includes(staffRoleLower());
const canIssueNfc = () => ['admin', 'letan', 'truongca'].includes(staffRoleLower());

const nfcReaderState = { room: '', cred: '', showIosGuide: false };
let nfcReaderAbort = null;

function buildNfcTapUrl(room, cred, auto = true) {
    const base = window.location.origin + window.location.pathname;
    const qs = new URLSearchParams();
    if (room) qs.set('nfcRoom', room);
    if (cred) qs.set('nfcCred', cred);
    if (auto) qs.set('nfcAuto', '1');
    return `${base}?${qs.toString()}`;
}

async function copyTextSafe(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {}
    }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    } catch {
        return false;
    }
}

function readImageAsJpeg(file, maxDim = 1280) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Không đọc được tệp ảnh đã chọn.'));
        reader.onload = () => {
            const rawUrl = String(reader.result || '');
            const img = new Image();
            img.onload = () => {
                try {
                    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
                    canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
                    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
                    resolve({ imageBase64: dataUrl, mimeType: 'image/jpeg', fileName: file.name || 'cccd-camera.jpg', imgEl: img });
                } catch {
                    resolve({ imageBase64: rawUrl, mimeType: file.type || 'image/jpeg', fileName: file.name || 'cccd.jpg', imgEl: img });
                }
            };
            img.onerror = () => {
                if (['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 4 * 1024 * 1024) {
                    resolve({ imageBase64: rawUrl, mimeType: file.type, fileName: file.name || 'cccd.jpg', imgEl: null });
                } else {
                    reject(new Error('Định dạng ảnh không hỗ trợ hoặc quá lớn. Hãy chụp lại bằng camera (JPEG/PNG).'));
                }
            };
            img.src = rawUrl;
        };
        reader.readAsDataURL(file);
    });
}

async function detectCccdFromQr(imgEl) {
    if (!imgEl || !('BarcodeDetector' in window)) return '';
    try {
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        const codes = await detector.detect(imgEl);
        for (const item of codes || []) {
            const raw = String(item.rawValue || '').trim();
            const cccdMatch = raw.match(/^(\d{9,12})\|/);
            if (cccdMatch) return cccdMatch[1];
            const digitsOnly = raw.match(/\b(\d{12})\b/);
            if (digitsOnly) return digitsOnly[1];
        }
    } catch {}
    return '';
}

function nfcModeDisplay(card) {
    if (!card || !card.active) return 'Thẻ phòng thường';
    if (card.mode === 'ios-corenfc' || card.mode === 'web-nfc') return 'Thẻ chip NFC';
    if (card.mode === 'ios-ndef') return 'Thẻ chạm NFC';
    return 'Khóa CCCD';
}

function pmsButton(label, action, id = '', permission = '', extraClass = '') {
    return !permission || pms.can(currentStaff, permission)
        ? `<button type="button" class="pms-btn ${extraClass}" data-action="${action}" data-id="${esc(id)}">${label}</button>`
        : '';
}

function pmsTable(headers, rows) {
    return `<div class="pms-scroll"><table class="pms-table"><thead><tr>${headers.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(row => `<tr>${row.map(x => `<td>${x}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}">Chưa có dữ liệu.</td></tr>`}</tbody></table></div>`;
}

function field(name, label, type = 'text', value = '', options = [], required = true) {
    return { name, label, type, value, options, required };
}

function closePmsDialog() {
    document.getElementById('pms-dialog')?.close();
}

async function pmsWrite(run) {
    const execute = async () => {
        if (window.SSASync?.serverMode && typeof window.SSASync.refresh === 'function') {
            const fresh = await window.SSASync.refresh(false);
            if (fresh && fresh.authRequired) {
                throw new Error('Phiên đăng nhập nhân viên đã hết hạn. Vui lòng đăng nhập lại.');
            }
        }
        const out = await run();
        if (window.SSASync?.serverMode && typeof window.SSASync.flush === 'function') {
            await window.SSASync.flush();
        }
        return out;
    };
    if (navigator.locks) return navigator.locks.request('ssa-pms-write', execute);
    return execute();
}

function pmsForm(title, fields, submit, description = '') {
    const dialog = document.getElementById('pms-dialog');
    dialog.classList.remove('room-detail-dialog');
    dialog.innerHTML = `<h2>${esc(title)}</h2>${description ? `<p class="pms-note">${esc(description)}</p>` : ''}<form class="pms-form"><div class="pms-error" hidden role="alert"></div>${fields.map(f => {
        const reqAttr = f.required !== false && f.type !== 'checkbox' ? 'required' : '';
        if (f.type === 'select') {
            return `<label>${esc(f.label)}<select name="${f.name}" ${reqAttr}>${f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(f.value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
        }
        if (f.type === 'textarea') {
            return `<label>${esc(f.label)}<textarea name="${f.name}" ${reqAttr} maxlength="2000">${esc(f.value)}</textarea></label>`;
        }
        if (f.type === 'checkbox') {
            return `<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input name="${f.name}" type="checkbox" ${f.value ? 'checked' : ''} value="yes"><span>${esc(f.label)}</span></label>`;
        }
        return `<label>${esc(f.label)}<input name="${f.name}" type="${f.type}" ${reqAttr} ${f.type === 'number' ? 'step="0.01"' : ''} value="${esc(f.value)}"></label>`;
    }).join('')}<div class="pms-actions"><button class="pms-btn primary" type="submit">Xác nhận</button><button class="pms-btn" type="button" id="pms-cancel">Đóng</button></div></form>`;
    dialog.querySelector('#pms-cancel').onclick = closePmsDialog;
    dialog.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        const button = e.submitter || e.target?.querySelector('button[type=submit]');
        if (button) button.disabled = true;
        const data = Object.fromEntries(new FormData(e.target));
        fields.filter(f => f.type === 'checkbox').forEach(f => { data[f.name] = data[f.name] === 'yes'; });
        try {
            await pmsWrite(() => submit(data));
            closePmsDialog();
            refreshPms();
        } catch (error) {
            const box = e.target.querySelector('[role=alert]');
            box.hidden = false;
            box.textContent = error.message;
        } finally {
            if (button) button.disabled = false;
        }
    };
    if (!dialog.open) dialog.showModal();
}

// UC 1.2: Form Check-in có Quét giấy tờ AI OCR (Upload ảnh / Camera) + Hành lý tùy chọn
function pmsCheckInForm(bid) {
    const d = pms.load();
    const b = d.bookings.find(x => x.MaPDP === bid);
    if (!b) return;
    const customer = d.customers.find(c => c.MaKH === b.MaKH);
    const dialog = document.getElementById('pms-dialog');
    dialog.classList.remove('room-detail-dialog');
    dialog.innerHTML = `
        <h2>Làm thủ tục nhận phòng</h2>
        <p class="pms-note">Phiếu <strong>${esc(b.MaPDP)}</strong> · Phòng <strong>${esc(b.MaPhong)}</strong> · Khách: <strong>${esc(customer?.HoTen || b.MaKH)}</strong> (${esc(b.NgayNhanDuKien)} → ${esc(b.NgayTraDuKien)})</p>
        <div class="pms-ocr-box">
            <strong style="font-size:13px;color:#1f332b;">Quét giấy tờ tùy thân AI OCR (CCCD / Hộ chiếu)</strong>
            <p>Tải ảnh hoặc chụp trực tiếp từ camera để AI trích xuất thông tin và đối chiếu trùng khớp tên người đặt phòng (ảnh chỉ xử lý trong RAM, không lưu trữ).</p>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                <input type="file" id="ocr-file-input" accept="image/*" capture="environment" style="font-size:12px;max-width:250px;">
                <button type="button" class="pms-btn" id="btn-open-camera">Mở camera</button>
                <button type="button" class="pms-btn primary" id="btn-run-ocr">Quét AI OCR</button>
            </div>
            <div id="ocr-camera-box" class="ai-ocr-camera" hidden>
                <video id="ocr-video" class="ai-ocr-video" autoplay playsinline muted></video>
                <div class="pms-actions" style="margin:0;">
                    <button type="button" class="pms-btn primary" id="btn-snap-camera">Chụp ảnh giấy tờ</button>
                    <button type="button" class="pms-btn" id="btn-close-camera">Tắt camera</button>
                </div>
            </div>
            <img id="ocr-preview-img" class="ai-ocr-preview" alt="Ảnh giấy tờ xem trước" hidden>
            <p id="ocr-status-msg" style="color:#1d6342;font-weight:500;" hidden></p>
            <div id="ocr-match-msg" hidden></div>
        </div>
        <form class="pms-form">
            <div class="pms-error" hidden role="alert"></div>
            <input type="hidden" name="ocrUsed" id="ci-ocr-used" value="0">
            <input type="hidden" name="nfcMode" id="ci-nfc-mode" value="cccd-token">
            <input type="hidden" name="nfcUid" id="ci-nfc-uid" value="">
            <label>Số giấy tờ tùy thân (CCCD / Hộ chiếu) *
                <input name="identity" id="ci-identity" type="text" required value="${esc(customer?.SoGiayTo || '')}" placeholder="Ví dụ: 079205001720">
            </label>
            <label>Quốc tịch *
                <input name="nationality" id="ci-nationality" type="text" required value="Việt Nam">
            </label>
            <div class="pms-nfc-box">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;color:#1f332b;">
                    <input name="nfcEnabled" id="ci-nfc-enabled" type="checkbox" checked value="yes">
                    <span>Biến CCCD thành khóa phòng NFC (tự động kích hoạt khi nhận phòng)</span>
                </label>
                <p>Hệ thống liên kết thẻ CCCD với khóa cửa phòng điện tử, tự động chuyển quyền khi đổi phòng và vô hiệu hóa ngay khi trả phòng.</p>
                <div class="pms-actions" style="margin:0;">
                    <button type="button" class="pms-btn" id="btn-read-web-nfc">Quẹt thẻ NFC / CCCD</button>
                    <button type="button" class="pms-btn primary" id="btn-issue-nfc">Cấp khóa NFC từ CCCD</button>
                    <button type="button" class="pms-btn" id="btn-copy-ci-nfc-url" hidden>${(getNativeIosNfc() || hasWebNfc) ? 'Ghi thẻ phòng NFC' : 'Sao chép liên kết khóa'}</button>
                </div>
                <p id="nfc-issue-status" style="color:#1d6342;font-weight:500;" hidden></p>
            </div>
            <label>Mã thẻ / quyền mở phòng đã cấp *
                <input name="key" id="ci-key" type="text" required value="KEY-${esc(b.MaPhong)}-${String(Date.now()).slice(-4)}">
            </label>
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input name="luggage" type="checkbox" checked value="yes">
                <span>Khách có hành lý ký gửi (tạo nhiệm vụ điều phối hành lý)</span>
            </label>
            <label>Ghi chú hành lý / số kiện (tùy chọn)
                <input name="luggageNote" type="text" placeholder="Ví dụ: 2 vali lớn — thẻ HL-01">
            </label>
            <div class="pms-actions">
                <button class="pms-btn primary" type="submit">Xác nhận nhận phòng</button>
                <button class="pms-btn" type="button" id="pms-cancel">Đóng</button>
            </div>
        </form>`;

    let activeStream = null;
    let selectedOcrImage = null;
    let activeNfcAbort = null;
    let lastIssuedIdentity = '';
    let lastIssuedToken = '';

    const cameraBox = dialog.querySelector('#ocr-camera-box');
    const videoEl = dialog.querySelector('#ocr-video');
    const previewImg = dialog.querySelector('#ocr-preview-img');
    const statusEl = dialog.querySelector('#ocr-status-msg');
    const matchEl = dialog.querySelector('#ocr-match-msg');

    const stopOcrCamera = () => {
        if (activeStream) {
            activeStream.getTracks().forEach(t => t.stop());
            activeStream = null;
        }
        if (activeNfcAbort) {
            activeNfcAbort.abort();
            activeNfcAbort = null;
        }
        if (videoEl) videoEl.srcObject = null;
        if (cameraBox) cameraBox.hidden = true;
    };

    dialog.onclose = stopOcrCamera;
    dialog.querySelector('#pms-cancel').onclick = () => {
        stopOcrCamera();
        closePmsDialog();
    };
    dialog.querySelector('#btn-close-camera').onclick = stopOcrCamera;

    dialog.querySelector('#ocr-file-input').onchange = async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        statusEl.hidden = false;
        statusEl.style.color = '#5c655f';
        statusEl.textContent = 'Đang xử lý ảnh CCCD...';
        matchEl.hidden = true;
        try {
            const processed = await readImageAsJpeg(file, 1280);
            selectedOcrImage = {
                imageBase64: processed.imageBase64,
                mimeType: processed.mimeType,
                fileName: processed.fileName
            };
            previewImg.src = processed.imageBase64;
            previewImg.hidden = false;
            const qrId = await detectCccdFromQr(processed.imgEl);
            if (qrId) {
                dialog.querySelector('#ci-identity').value = qrId;
                dialog.querySelector('#ci-ocr-used').value = '1';
                statusEl.style.color = '#1d6342';
                statusEl.textContent = `Đã đọc trực tiếp số CCCD ${qrId} từ mã QR trên thẻ!`;
                if (dialog.querySelector('#ci-nfc-enabled')?.checked) {
                    await issueNfcKeyFromCccd(dialog.querySelector('#ci-nfc-uid').value);
                }
            } else {
                statusEl.style.color = '#1f332b';
                statusEl.textContent = `Đã nạp ảnh "${file.name}". Bấm "Quét AI OCR" để trích xuất thông tin.`;
            }
        } catch (err) {
            statusEl.style.color = '#9c2b23';
            statusEl.textContent = err.message;
            event.target.value = '';
        }
    };

    dialog.querySelector('#btn-open-camera').onclick = async () => {
        if (!navigator.mediaDevices?.getUserMedia) {
            statusEl.hidden = false;
            statusEl.style.color = '#9c2b23';
            statusEl.textContent = 'Trình duyệt hoặc môi trường hiện tại không hỗ trợ camera. Hãy tải ảnh từ máy.';
            return;
        }
        stopOcrCamera();
        try {
            activeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
            videoEl.srcObject = activeStream;
            cameraBox.hidden = false;
        } catch {
            statusEl.hidden = false;
            statusEl.style.color = '#9c2b23';
            statusEl.textContent = 'Không thể truy cập camera (chưa cấp quyền hoặc không tìm thấy thiết bị).';
        }
    };

    dialog.querySelector('#btn-snap-camera').onclick = () => {
        if (!videoEl.videoWidth || !videoEl.videoHeight) return;
        const scale = Math.min(1, 1280 / videoEl.videoWidth);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(videoEl.videoWidth * scale);
        canvas.height = Math.round(videoEl.videoHeight * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        selectedOcrImage = { imageBase64: dataUrl, mimeType: 'image/jpeg', fileName: 'camera-capture.jpg' };
        previewImg.src = dataUrl;
        previewImg.hidden = false;
        stopOcrCamera();
        statusEl.hidden = false;
        statusEl.style.color = '#1f332b';
        statusEl.textContent = 'Đã chụp ảnh từ camera. Bấm "Quét AI OCR" để trích xuất thông tin.';
        matchEl.hidden = true;
    };

    const nfcStatusEl = dialog.querySelector('#nfc-issue-status');
    const copyCiNfcBtn = dialog.querySelector('#btn-copy-ci-nfc-url');

    const issueNfcKeyFromCccd = async (physicalUid = '', forcedMode = '') => {
        const cleanUid = String(physicalUid || '').trim();
        if (cleanUid) {
            dialog.querySelector('#ci-nfc-uid').value = cleanUid;
            dialog.querySelector('#ci-nfc-mode').value = forcedMode || (getNativeIosNfc() ? 'ios-corenfc' : 'web-nfc');
            dialog.querySelector('#ci-nfc-enabled').checked = true;
        }
        const identityVal = dialog.querySelector('#ci-identity').value.trim();
        if (identityVal.length < 4) {
            nfcStatusEl.hidden = false;
            nfcStatusEl.style.color = cleanUid ? '#1d6342' : '#9c2b23';
            nfcStatusEl.textContent = cleanUid
                ? `Đã đọc UID chip NFC (${cleanUid})! Hãy nhập số CCCD/Hộ chiếu (4–30 ký tự) rồi bấm "Cấp mã khóa NFC từ CCCD" hoặc "Xác nhận nhận phòng".`
                : 'Vui lòng quét OCR hoặc nhập số CCCD/Hộ chiếu (tối thiểu 4 ký tự) trước khi cấp khóa NFC.';
            return null;
        }
        nfcStatusEl.hidden = false;
        nfcStatusEl.style.color = '#5c655f';
        nfcStatusEl.textContent = 'Đang cấp mã khóa phòng NFC từ CCCD...';
        try {
            const reqMode = forcedMode || (cleanUid ? (getNativeIosNfc() ? 'ios-corenfc' : 'web-nfc') : (isIosDevice && !hasWebNfc ? 'ios-ndef' : 'cccd-token'));
            const res = await fetch('/api/nfc/issue', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ bookingId: bid, room: b.MaPhong, identity: identityVal, physicalUid: cleanUid, mode: reqMode })
            });
            const nfcData = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(nfcData.error || 'Không thể cấp khóa phòng NFC.');
            dialog.querySelector('#ci-key').value = nfcData.token;
            dialog.querySelector('#ci-nfc-mode').value = nfcData.mode;
            dialog.querySelector('#ci-nfc-uid').value = nfcData.uid;
            dialog.querySelector('#ci-nfc-enabled').checked = true;
            lastIssuedIdentity = identityVal;
            lastIssuedToken = nfcData.token;
            if (copyCiNfcBtn) copyCiNfcBtn.hidden = false;
            nfcStatusEl.style.color = '#1d6342';
            const modeText = nfcModeDisplay({ active: true, mode: nfcData.mode });
            nfcStatusEl.textContent = `Đã cấp khóa phòng NFC (${modeText}) cho phòng ${nfcData.room}: ${nfcData.token}.`;
            return nfcData;
        } catch (err) {
            nfcStatusEl.style.color = '#9c2b23';
            nfcStatusEl.textContent = err.message;
            return null;
        }
    };

    dialog.querySelector('#btn-issue-nfc').onclick = () => {
        const curMode = dialog.querySelector('#ci-nfc-mode').value;
        const isChipMode = ['web-nfc', 'ios-corenfc'].includes(curMode);
        const curUid = isChipMode ? dialog.querySelector('#ci-nfc-uid').value : '';
        issueNfcKeyFromCccd(curUid, isChipMode ? curMode : '');
    };

    if (copyCiNfcBtn) {
        copyCiNfcBtn.onclick = async () => {
            const tok = dialog.querySelector('#ci-key').value.trim();
            if (!tok) return;
            const url = buildNfcTapUrl(b.MaPhong, tok, true);
            const iosNfc = getNativeIosNfc();
            if (iosNfc && typeof iosNfc.writeNdefUrl === 'function') {
                try {
                    nfcStatusEl.hidden = false;
                    nfcStatusEl.style.color = '#1f332b';
                    nfcStatusEl.textContent = 'Áp sát thẻ NFC trắng vào đỉnh điện thoại để ghi khóa phòng...';
                    await iosNfc.writeNdefUrl({ url, message: `Áp sát thẻ NFC vào đỉnh điện thoại để ghi khóa phòng ${b.MaPhong}` });
                    nfcStatusEl.style.color = '#1d6342';
                    nfcStatusEl.textContent = `Đã ghi khóa phòng ${b.MaPhong} lên thẻ NFC thành công.`;
                    return;
                } catch (err) {
                    if (err && /cancel|hủy/i.test(String(err.message || ''))) {
                        nfcStatusEl.style.color = '#5c655f';
                        nfcStatusEl.textContent = 'Đã hủy phiên ghi thẻ NFC.';
                        return;
                    }
                }
            }
            if (hasWebNfc) {
                try {
                    const writer = new NDEFReader();
                    nfcStatusEl.hidden = false;
                    nfcStatusEl.style.color = '#1f332b';
                    nfcStatusEl.textContent = 'Áp sát thẻ NFC trắng vào mặt lưng điện thoại để ghi khóa phòng...';
                    await writer.write({ records: [{ recordType: 'url', data: url }] });
                    nfcStatusEl.style.color = '#1d6342';
                    nfcStatusEl.textContent = `Đã ghi khóa phòng ${b.MaPhong} lên thẻ NFC thành công.`;
                    return;
                } catch {}
            }
            const copied = await copyTextSafe(url);
            nfcStatusEl.hidden = false;
            nfcStatusEl.style.color = copied ? '#1d6342' : '#8b6d43';
            nfcStatusEl.textContent = copied
                ? `Đã sao chép liên kết khóa phòng ${b.MaPhong}.`
                : `Liên kết khóa phòng ${b.MaPhong}: ${url}`;
        };
    }

    dialog.querySelector('#btn-read-web-nfc').onclick = async () => {
        const iosNfc = getNativeIosNfc();
        if (iosNfc) {
            try {
                nfcStatusEl.hidden = false;
                nfcStatusEl.style.color = '#1f332b';
                nfcStatusEl.textContent = 'Áp sát thẻ CCCD hoặc thẻ phòng NFC vào đỉnh điện thoại...';
                const tag = await iosNfc.scanTag({
                    message: `Áp sát thẻ CCCD hoặc thẻ phòng NFC vào đỉnh điện thoại cho phòng ${b.MaPhong}`
                });
                const uid = String(tag?.uid || '').trim();
                if (!uid) throw new Error('Không đọc được mã từ thẻ NFC.');
                await issueNfcKeyFromCccd(uid, 'ios-corenfc');
            } catch (err) {
                nfcStatusEl.style.color = '#9c2b23';
                nfcStatusEl.textContent = err?.message || 'Không thể đọc thẻ NFC.';
            }
            return;
        }
        if (!hasWebNfc) {
            nfcStatusEl.hidden = false;
            nfcStatusEl.style.color = '#8b6d43';
            nfcStatusEl.textContent = 'Trình duyệt hiện tại chưa hỗ trợ đầu đọc thẻ trực tiếp. Vui lòng nhập hoặc quét CCCD rồi bấm "Cấp khóa NFC từ CCCD".';
            return;
        }
        try {
            if (activeNfcAbort) activeNfcAbort.abort();
            activeNfcAbort = new AbortController();
            nfcStatusEl.hidden = false;
            nfcStatusEl.style.color = '#1f332b';
            nfcStatusEl.textContent = 'Áp sát thẻ CCCD hoặc thẻ phòng vào mặt lưng điện thoại...';
            const reader = new NDEFReader();
            await reader.scan({ signal: activeNfcAbort.signal });
            reader.onreading = ev => {
                const uid = String(ev.serialNumber || '').trim();
                if (uid) issueNfcKeyFromCccd(uid, 'web-nfc');
            };
            reader.onreadingerror = ev => {
                const uid = String(ev?.serialNumber || '').trim();
                if (uid) {
                    issueNfcKeyFromCccd(uid, 'web-nfc');
                    return;
                }
                nfcStatusEl.hidden = false;
                nfcStatusEl.style.color = '#8b6d43';
                nfcStatusEl.textContent = 'Không đọc được thẻ trực tiếp trên trình duyệt này. Vui lòng nhập hoặc quét CCCD rồi bấm "Cấp khóa NFC từ CCCD".';
            };
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            nfcStatusEl.style.color = '#9c2b23';
            nfcStatusEl.textContent = 'Không thể khởi động đầu đọc NFC. Vui lòng kiểm tra quyền NFC trên thiết bị.';
        }
    };

    dialog.querySelector('#btn-run-ocr').onclick = async () => {
        if (!selectedOcrImage) {
            statusEl.hidden = false;
            statusEl.style.color = '#9c2b23';
            statusEl.textContent = 'Vui lòng chọn ảnh CCCD/Hộ chiếu hoặc chụp từ camera trước khi bấm Quét AI OCR.';
            return;
        }
        const scanBtn = dialog.querySelector('#btn-run-ocr');
        scanBtn.disabled = true;
        scanBtn.textContent = 'Đang quét...';
        statusEl.hidden = false;
        statusEl.style.color = '#5c655f';
        statusEl.textContent = 'Đang gửi ảnh qua kênh bảo mật để AI OCR phân tích...';
        matchEl.hidden = true;

        try {
            const res = await fetch('/api/ai/ocr-id', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...selectedOcrImage,
                    expectedGuestName: customer?.HoTen || '',
                    existingIdentity: customer?.SoGiayTo || ''
                })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Quét AI OCR thất bại.');

            if (data.idNumber) dialog.querySelector('#ci-identity').value = data.idNumber;
            if (data.nationality) dialog.querySelector('#ci-nationality').value = data.nationality;
            dialog.querySelector('#ci-ocr-used').value = '1';

            const modeLabel = data.engine === 'gemini' ? 'Gemini Vision' : 'OCR kiểm thử cục bộ';
            statusEl.style.color = '#1d6342';
            statusEl.textContent = `[${modeLabel}] Loại: ${data.documentType || 'CCCD'} · Họ tên: ${data.fullName || '—'} · Ngày sinh: ${data.dateOfBirth || '—'} (${data.confidence || ''}). ${data.notice || ''}`;

            matchEl.hidden = false;
            matchEl.className = data.matchStatus === 'mismatch' ? 'ai-match-warn' : 'ai-match-ok';
            matchEl.textContent = data.matchMessage || '';

            if (dialog.querySelector('#ci-nfc-enabled')?.checked && dialog.querySelector('#ci-identity').value.trim().length >= 4) {
                await issueNfcKeyFromCccd(dialog.querySelector('#ci-nfc-uid').value);
            }
        } catch (err) {
            statusEl.style.color = '#9c2b23';
            statusEl.textContent = err.message;
        } finally {
            scanBtn.disabled = false;
            scanBtn.textContent = 'Quét AI OCR';
        }
    };

    dialog.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        stopOcrCamera();
        const btn = e.submitter || e.target?.querySelector('button[type=submit]');
        if (btn) btn.disabled = true;
        try {
            const nfcEnabledChecked = dialog.querySelector('#ci-nfc-enabled')?.checked;
            const currentId = dialog.querySelector('#ci-identity').value.trim();
            const currentKey = dialog.querySelector('#ci-key').value.trim();
            // Tự động ký HMAC-SHA256 nếu bật khóa NFC mà chưa bấm Cấp mã hoặc vừa sửa số CCCD
            if (nfcEnabledChecked && (!currentKey.startsWith('NFC-') || lastIssuedIdentity !== currentId || lastIssuedToken !== currentKey)) {
                const curMode = dialog.querySelector('#ci-nfc-mode').value;
                const isChipMode = ['web-nfc', 'ios-corenfc'].includes(curMode);
                const curUid = isChipMode ? dialog.querySelector('#ci-nfc-uid').value : '';
                const issued = await issueNfcKeyFromCccd(curUid, isChipMode ? curMode : '');
                if (!issued) throw new Error('Không thể ký mã khóa NFC từ số CCCD đã nhập. Hãy kiểm tra lại số giấy tờ (4–30 ký tự).');
            }
            const f = Object.fromEntries(new FormData(e.target));
            await pmsWrite(() => pms.checkIn(currentStaff, bid, {
                identity: f.identity,
                nationality: f.nationality,
                key: f.key,
                ocrUsed: f.ocrUsed === '1',
                nfcEnabled: f.nfcEnabled === 'yes',
                nfcMode: f.nfcMode,
                nfcUid: f.nfcUid,
                luggage: f.luggage === 'yes',
                luggageNote: f.luggageNote
            }));
            closePmsDialog();
            refreshPms();
        } catch (err) {
            const box = e.target.querySelector('[role=alert]');
            box.hidden = false;
            box.textContent = err.message;
        } finally {
            if (btn) btn.disabled = false;
        }
    };
    if (!dialog.open) dialog.showModal();
}

// UC 3.1: Form tạo đơn gọi món / dịch vụ POS (hỗ trợ nhiều món, chốt đơn giá snapshot, chưa tự ký nợ phòng)
function pmsPosOrderForm() {
    const d = pms.load();
    const menuItems = d.extra.menu.filter(m => m.kind === 'service');
    const allMenu = menuItems.length ? menuItems : d.extra.menu;
    if (!allMenu.length) {
        alert('Chưa có món/dịch vụ trong danh mục. Vui lòng thêm ở mục Danh mục thực đơn.');
        return;
    }
    const openDatBan = d.extra.tasks.filter(t => t.kind === 'datban' && t.status === 'Chờ xử lý');
    const stayingRooms = d.bookings.filter(b => b.TrangThai === HotelPMS.S.staying);
    const dialog = document.getElementById('pms-dialog');

    const itemOptionsHtml = allMenu.map(m => `<option value="${esc(m.id)}" data-price="${m.price}">${esc(m.name)} · ${moneyLabel(m.price)}</option>`).join('');
    const rowHtml = () => `<div class="pms-pos-row"><select class="pos-item" required>${itemOptionsHtml}</select><input class="pos-qty" type="number" min="1" max="100" value="1" required><button type="button" class="pms-btn danger pos-remove">Xóa</button></div>`;

    dialog.innerHTML = `
        <h2>Tạo đơn gọi món / dịch vụ (POS)</h2>
        <p class="pms-note">Đơn được chuyển sang trạng thái <strong>Chờ thanh toán</strong> (gửi bếp/quầy phục vụ) và <strong>chưa tự động ký nợ vào phòng</strong> cho đến khi Thu ngân thực hiện bước Ký nợ hoặc Thu trực tiếp.</p>
        <form class="pms-form" id="pos-order-form">
            <div class="pms-error" hidden role="alert"></div>
            <label>Bàn / khu vực phục vụ *
                <input name="area" type="text" required placeholder="Ví dụ: Bàn 04 - Nhà hàng, Phòng Spa 02, Room Service P201">
            </label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <label>Nhóm khách *
                    <select name="guestType">
                        <option value="Lưu trú">Khách đang lưu trú</option>
                        <option value="Vãng lai">Khách vãng lai</option>
                    </select>
                </label>
                <label>Phòng tham chiếu (nếu biết)
                    <select name="room">
                        <option value="">-- Không chọn --</option>
                        ${stayingRooms.map(b => {
                            const cust = d.customers.find(c => c.MaKH === b.MaKH);
                            return `<option value="${esc(b.MaPhong)}">${esc(b.MaPhong)} · ${esc(cust?.HoTen || b.MaKH)}</option>`;
                        }).join('')}
                    </select>
                </label>
            </div>
            ${openDatBan.length ? `<label>Liên kết phiếu đặt bàn / Spa (tùy chọn)
                <select name="taskId">
                    <option value="">-- Không liên kết --</option>
                    ${openDatBan.map(t => `<option value="${esc(t.id)}">${esc(t.id)} · ${esc(t.room || 'Nhà hàng')} · ${esc(t.note.slice(0, 60))}</option>`).join('')}
                </select>
            </label>` : ''}
            <div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                    <span style="font-size:13px;font-weight:600;color:#1f332b;">Danh sách món / dịch vụ *</span>
                    <button type="button" class="pms-btn" id="pos-add-row">+ Thêm món</button>
                </div>
                <div id="pos-items-box" style="display:grid;gap:8px;">${rowHtml()}</div>
                <p id="pos-total-preview" class="pms-note" style="font-weight:600;color:#1f332b;margin-top:8px;">Tạm tính đơn: $0.00</p>
            </div>
            <label>Ghi chú chế biến / dị ứng (tùy chọn)
                <textarea name="note" rows="2" maxlength="500" placeholder="Ví dụ: ít cay, không hành, phục vụ lúc 19:30..."></textarea>
            </label>
            <div class="pms-actions">
                <button class="pms-btn primary" type="submit">Lưu đơn &amp; gửi bếp/quầy</button>
                <button class="pms-btn" type="button" id="pms-cancel">Đóng</button>
            </div>
        </form>`;

    const box = dialog.querySelector('#pos-items-box');
    const preview = dialog.querySelector('#pos-total-preview');
    const recalc = () => {
        let sum = 0;
        box.querySelectorAll('.pms-pos-row').forEach(row => {
            const sel = row.querySelector('.pos-item');
            const qty = Number(row.querySelector('.pos-qty').value || 0);
            const price = Number(sel.selectedOptions[0]?.dataset.price || 0);
            sum += price * qty;
        });
        preview.textContent = 'Tạm tính đơn: ' + moneyLabel(sum);
    };
    recalc();

    dialog.querySelector('#pos-add-row').onclick = () => {
        box.insertAdjacentHTML('beforeend', rowHtml());
        recalc();
    };
    box.addEventListener('input', recalc);
    box.addEventListener('change', recalc);
    box.addEventListener('click', ev => {
        const rm = ev.target.closest('.pos-remove');
        if (!rm) return;
        if (box.querySelectorAll('.pms-pos-row').length <= 1) return;
        rm.closest('.pms-pos-row').remove();
        recalc();
    });
    dialog.querySelector('#pms-cancel').onclick = closePmsDialog;
    dialog.querySelector('#pos-order-form').onsubmit = async e => {
        e.preventDefault();
        const btn = e.submitter || e.target?.querySelector('button[type=submit]');
        if (btn) btn.disabled = true;
        try {
            const f = Object.fromEntries(new FormData(e.target));
            const items = [...box.querySelectorAll('.pms-pos-row')].map(row => ({
                item: row.querySelector('.pos-item').value,
                quantity: Number(row.querySelector('.pos-qty').value)
            }));
            await pmsWrite(() => pms.createOrder(currentStaff, {
                area: f.area,
                guestType: f.guestType,
                room: f.room || '',
                taskId: f.taskId || '',
                note: f.note || '',
                items
            }));
            closePmsDialog();
            refreshPms();
        } catch (err) {
            const alertBox = e.target.querySelector('[role=alert]');
            alertBox.hidden = false;
            alertBox.textContent = err.message;
        } finally {
            if (btn) btn.disabled = false;
        }
    };
    if (!dialog.open) dialog.showModal();
}

function refreshPms() {
    if (activeTab === 'operations') renderOperations();
    else lamMoiTabHienTai();
}

const originalSwitchTab = chuyenTab;
chuyenTab = function (tab) {
    document.getElementById('tab-operations')?.classList.add('hidden');
    document.getElementById('btn-operations')?.classList.remove('bg-gray-700', 'text-white');
    if (tab !== 'operations') {
        originalSwitchTab(tab);
        return;
    }
    if (!currentStaff) return;
    ['dashboard', 'rooms', 'bookings', 'technical', 'customers', 'security'].forEach(k => {
        document.getElementById('tab-' + k)?.classList.add('hidden');
        document.getElementById('btn-' + k)?.classList.remove('bg-gray-700', 'text-white');
    });
    activeTab = 'operations';
    document.getElementById('tab-operations').classList.remove('hidden');
    document.getElementById('btn-operations').classList.add('bg-gray-700', 'text-white');
    document.getElementById('page-title').textContent = 'Nghiệp vụ vận hành PMS';
    capNhatHeaderActions('operations');
    renderOperations();
};

function renderDueBadge(due) {
    if (due > 0) return `<span class="pms-pill is-warn">Thu thêm ${moneyLabel(due)}</span>`;
    if (due < 0) return `<span class="pms-pill is-danger">Hoàn cọc ${moneyLabel(Math.abs(due))}</span>`;
    return `<span class="pms-pill is-ok">Đã cân bằng ($0.00)</span>`;
}

function renderTaskAction(t) {
    if (t.kind === 'vattu') {
        if (t.status === 'Chờ kiểm toán QA-QC') return pmsButton('Thẩm định QA-QC', 'material-qa', t.id, 'audit');
        if (t.status === 'Cần bổ sung hồ sơ') return pmsButton('Bổ sung & gửi lại', 'material-resubmit', t.id, 'repair');
        if (t.status === 'Chờ quản lý duyệt chi') return pmsButton('Duyệt chi phí', 'material-approve', t.id, 'approve');
        return '—';
    }
    return t.status === 'Chờ xử lý' ? pmsButton('Hoàn tất', 'task-done', t.id) : '—';
}

function renderDailyReportCard(date) {
    try {
        const rep = pms.dailyReport(date);
        if (!rep.locked) {
            return `<div class="pms-report-box" style="background:#fbf5e8;border-color:#dfc9a0;">
                <p style="margin:0;color:#8b6020;font-weight:600;">${esc(rep.message)}</p>
            </div>`;
        }
        const adrText = rep.adr === null ? 'N/A' : moneyLabel(rep.adr);
        const revparText = rep.revpar === null ? 'N/A' : moneyLabel(rep.revpar);
        return `<div class="pms-report-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;border-bottom:1px solid #e6e3da;padding-bottom:10px;">
                <div>
                    <strong style="font-size:16px;color:#1f332b;">Báo cáo quản lý ngày ${esc(rep.date)}</strong>
                    <span class="pms-pill is-ok" style="margin-left:8px;">Đã khóa sổ (Read-only)</span>
                </div>
                <div>${pmsButton('In báo cáo ngày', 'view-report', rep.date, 'report')}</div>
            </div>
            <div class="pms-kpi-grid">
                <div class="pms-kpi-card"><span>Doanh thu phòng</span><strong>${moneyLabel(rep.roomRevenue)}</strong></div>
                <div class="pms-kpi-card"><span>Dịch vụ / điều chỉnh</span><strong>${moneyLabel(rep.services)}</strong></div>
                <div class="pms-kpi-card"><span>Tổng doanh thu</span><strong>${moneyLabel(rep.totalRevenue)}</strong></div>
                <div class="pms-kpi-card"><span>Thực thu / hoàn</span><strong>${moneyLabel(rep.receipts)}</strong></div>
                <div class="pms-kpi-card"><span>Công suất (Occupancy)</span><strong>${rep.occupancy}% (${rep.occupied}/${rep.totalRooms})</strong></div>
                <div class="pms-kpi-card"><span>ADR (Giá bình quân)</span><strong>${adrText}</strong></div>
                <div class="pms-kpi-card"><span>RevPAR</span><strong>${revparText}</strong></div>
            </div>
            <p class="pms-note" style="margin:4px 0 0;">Mã báo cáo: ${esc(rep.id)} · Người chốt: ${esc(rep.by)} · Snapshot sao lưu: ${esc(rep.snapshotId || 'Đã xác thực')}</p>
        </div>`;
    } catch (e) {
        return `<p class="pms-error">${esc(e.message)}</p>`;
    }
}

function renderOperations() {
    const d = pms.load();
    const date = d.extra.businessDate;
    const bs = d.bookings.filter(b => b.TrangThai === HotelPMS.S.staying);
    const pending = d.bookings.filter(b => b.TrangThai === HotelPMS.S.pending);
    const bookingName = b => `${b.MaPhong} · ${d.customers.find(c => c.MaKH === b.MaKH)?.HoTen || b.MaKH}`;
    let body = '';

    if (operationTab === 'booking') {
        body = `<h3>Đặt phòng và nhận phòng</h3><div class="pms-actions">${pmsButton('Lập phiếu đặt phòng', 'reserve', '', 'booking', 'primary')}</div>` +
            pmsTable(['Khách / phòng', 'Lịch lưu trú', 'Cọc đã thu', 'Thao tác'], pending.map(b => [
                esc(bookingName(b)) + (b.MaKhuyenMai ? `<br><span class="pms-pill">${esc(b.MaKhuyenMai)}</span>` : ''),
                esc(b.NgayNhanDuKien + ' → ' + b.NgayTraDuKien),
                moneyLabel(b.TienCoc || 0),
                `<div class="pms-actions">${pmsButton('Sửa lịch', 'edit', b.MaPDP, 'booking')}${pmsButton('Thu cọc', 'deposit', b.MaPDP, 'booking')}${pmsButton('Nhận phòng', 'checkin', b.MaPDP, 'stay', 'primary')}${pmsButton('Hủy / hoàn cọc', 'cancel', b.MaPDP, 'booking', 'danger')}</div>`
            ]));
        body += '<h4>Yêu cầu của khách hàng</h4>' +
            pmsTable(['Lượt lưu trú / Loại', 'Nội dung', 'Trạng thái', 'Thao tác / Phản hồi'], d.extra.requests.slice().reverse().map(q => {
                const bk = d.bookings.find(x => x.MaPDP === q.booking);
                const shortcut = q.status === 'Chờ xử lý' && bk?.TrangThai === HotelPMS.S.staying
                    ? (q.kind === 'Đổi phòng' ? pmsButton('Mở đổi phòng', 'move', q.booking, 'stay') : q.kind === 'Trả phòng' ? pmsButton('Mở tất toán', 'checkout', q.booking, 'checkout') : '')
                    : '';
                return [
                    esc(q.booking + ' · ' + q.kind),
                    esc(q.note),
                    esc(q.status),
                    q.status === 'Chờ xử lý'
                        ? `<div class="pms-actions">${shortcut}${pmsButton('Phản hồi', 'request', q.id, 'stay')}</div>`
                        : esc(q.response)
                ];
            }));
        body += '<h4>Khai báo tạm trú (bất đồng bộ)</h4>' +
            pmsTable(['Lượt lưu trú', 'Giấy tờ / Quốc tịch', 'Trạng thái khai báo', 'Thao tác'], bs.map(b => {
                const kb = b.KhaiBaoTamTru || {};
                const statusHtml = kb.status === 'Đã gửi'
                    ? `<span class="pms-pill is-ok">Đã gửi · ${esc(kb.reference || '')}</span>`
                    : `<span class="pms-pill is-warn">Chờ gửi</span>${kb.lastError ? `<p class="pms-note" style="color:#9c2b23;margin:4px 0 0;">${esc(kb.lastError)}</p>` : ''}`;
                return [
                    esc(bookingName(b)),
                    esc((b.GiayTo || '—') + ' · ' + (kb.nationality || '—')) + (kb.ocrUsed ? ' <span class="pms-pill">OCR</span>' : ''),
                    statusHtml,
                    pmsButton(kb.status === 'Đã gửi' ? 'Cập nhật mã' : 'Gửi / ghi mã khai báo', 'residence', b.MaPDP, 'stay')
                ];
            }));
    }

    if (operationTab === 'stay') {
        body = '<h3>Điều chỉnh trong kỳ lưu trú</h3>' +
            pmsTable(['Khách / phòng', 'Ngày trả dự kiến', 'Tổng chi phí', 'Công nợ còn lại', 'Nghiệp vụ'], bs.map(b => {
                const inv = pms.bill(b.MaPDP);
                return [
                    esc(bookingName(b)),
                    esc(b.NgayTraDuKien),
                    moneyLabel(inv.total),
                    renderDueBadge(inv.due),
                    `<div class="pms-actions">${pmsButton('Đổi phòng', 'move', b.MaPDP, 'stay')}${pmsButton('Điều chỉnh giá', 'adjust', b.MaPDP, 'approve')}${pmsButton('Sổ chi phí', 'invoice', b.MaPDP)}${pmsButton('Đổi ngày trả', 'departure', b.MaPDP, 'stay')}</div>`
                ];
            }));
    }

    if (operationTab === 'service') {
        const orders = (d.extra.orders || []).slice().reverse();
        body = `<h3>Đơn gọi món &amp; dịch vụ tại điểm bán (POS)</h3>
            <p class="pms-note">Phục vụ tạo đơn gọi món (Chờ thanh toán). Thu ngân đối chiếu số phòng và <strong>khớp tên khách đang ở</strong> để ký nợ vào phòng, hoặc chọn thu tiền trực tiếp.</p>
            <div class="pms-actions">${pmsButton('Tạo đơn gọi món / dịch vụ', 'pos-new', '', 'order', 'primary')}</div>` +
            pmsTable(['Mã đơn / Ngày', 'Bàn / Khu vực', 'Chi tiết món & Ghi chú', 'Tổng tiền', 'Trạng thái', 'Nghiệp vụ'], orders.map(o => {
                const itemsStr = o.items.map(x => `${x.name} ×${x.quantity} (${moneyLabel(x.amount)})`).join('<br>');
                const pillClass = o.status === 'Chờ thanh toán' ? 'is-warn' : 'is-ok';
                const settleNote = o.settlement
                    ? `<br><span class="pms-note">${esc(o.settlement.mode)}${o.settlement.room ? ' · ' + esc(o.settlement.room) : ''}${o.settlement.method ? ' · ' + esc(o.settlement.method) : ''}</span>`
                    : '';
                return [
                    `<strong>${esc(o.id)}</strong><br><span class="pms-note">${esc(o.date)}</span>`,
                    esc(o.area) + `<br><span class="pms-note">${esc(o.guestType)}${o.room ? ' · P.' + esc(o.room) : ''}</span>`,
                    itemsStr + (o.note ? `<br><span class="pms-note">Ghi chú: ${esc(o.note)}</span>` : ''),
                    `<strong>${moneyLabel(o.total)}</strong>`,
                    `<span class="pms-pill ${pillClass}">${esc(o.status)}</span>${settleNote}`,
                    o.status === 'Chờ thanh toán'
                        ? `<div class="pms-actions">${pmsButton('Ký nợ vào phòng', 'charge-order', o.id, 'charge', 'primary')}${pmsButton('Thu trực tiếp', 'pay-order', o.id, 'charge')}</div>`
                        : '—'
                ];
            }));

        body += '<h4>Ghi tiêu hao Minibar tại phòng</h4>' +
            pmsTable(['Khách / phòng', 'Công nợ còn lại', 'Ghi nhận'], bs.map(b => [
                esc(bookingName(b)),
                moneyLabel(pms.bill(b.MaPDP).due),
                `<div class="pms-actions">${pmsButton('Ghi Minibar', 'minibar', b.MaPDP, 'minibar')}${pmsButton('Ghi dịch vụ nhanh', 'service', b.MaPDP, 'service')}</div>`
            ]));

        body += '<h4>Danh mục thực đơn và đơn giá</h4>' +
            `<div class="pms-actions">${pmsButton('Thêm món / dịch vụ', 'menu', '', 'manage')}</div>` +
            pmsTable(['Dịch vụ / Món', 'Nhóm', 'Đơn giá', 'Giá vốn', ''], d.extra.menu.map(m => [
                esc(m.name),
                esc(m.kind === 'minibar' ? 'Minibar' : 'Nhà hàng / Dịch vụ'),
                moneyLabel(m.price),
                moneyLabel(m.cost || 0),
                pmsButton('Sửa', 'menu', m.id, 'manage')
            ]));

        body += '<h4>Chi phí đã ký nợ vào sổ phòng (Folio)</h4>' +
            pmsTable(['Ngày', 'Lượt ở', 'Nội dung', 'Khách xác nhận', 'Số tiền'], d.extra.lines.slice().reverse().map(x => [
                esc(x.date),
                esc(x.booking),
                esc(x.label),
                esc(x.confirmedBy || '—'),
                moneyLabel(x.amount)
            ]));
    }

    if (operationTab === 'rooms') {
        body = `<h3>Buồng phòng và kỹ thuật</h3>
            <p class="pms-note">Phòng trống đạt nghiệm thu mới chuyển sang <strong>Sẵn Sàng Đón Khách</strong>. Phòng đang có khách lưu trú sau khi dọn/nghiệm thu luôn giữ trạng thái <strong>Đang sử dụng</strong>.</p>
            <div class="pms-actions">${pmsButton('Báo sự cố thiết bị', 'incident-new', '', 'incident', 'primary')}</div>` +
            pmsTable(['Phòng', 'Trạng thái', 'DND / Lưu trú', 'Nghiệm thu gần nhất', 'Nghiệp vụ'], d.rooms.map(r => {
                const isOccupied = r.TrangThaiVeSinh === HotelPMS.S.using || d.bookings.some(b => b.MaPhong === r.MaPhong && b.TrangThai === HotelPMS.S.staying);
                let btns = '';
                if (r.TrangThaiVeSinh === HotelPMS.S.dirty) btns += pmsButton('Báo dọn xong', 'clean', r.MaPhong, 'clean');
                if (r.TrangThaiVeSinh === HotelPMS.S.inspect) btns += pmsButton('Nghiệm thu phòng', 'inspect', r.MaPhong, 'inspect');
                if (isOccupied) {
                    if (pms.can(currentStaff, 'clean') || pms.can(currentStaff, 'inspect') || pms.can(currentStaff, 'stay')) {
                        btns += pmsButton(r.DND ? 'Tắt DND' : 'Bật DND', 'toggle-dnd', r.MaPhong);
                    }
                    if (!r.DND) {
                        btns += pmsButton('Dọn khách ở', 'clean', r.MaPhong, 'clean');
                        if (r.StayoverInspect) btns += pmsButton('Nghiệm thu (giữ đang ở)', 'inspect', r.MaPhong, 'inspect');
                    }
                }
                const dndCol = isOccupied
                    ? (r.DND ? '<span class="pms-pill is-danger">DND — Không làm phiền</span>' : r.StayoverInspect ? '<span class="pms-pill is-warn">Chờ nghiệm thu (đang ở)</span>' : 'Đang lưu trú')
                    : '—';
                const inspCol = r.NghiemThu
                    ? `${r.NghiemThu.passed ? 'Đạt' : 'Không đạt'} · ${esc(r.NghiemThu.note)}`
                    : '—';
                return [
                    `<strong>${esc(r.MaPhong)}</strong>`,
                    esc(r.TrangThaiVeSinh),
                    dndCol,
                    inspCol,
                    `<div class="pms-actions">${btns || '—'}</div>`
                ];
            }));

        body += '<h4>Sự cố kỹ thuật đang mở</h4>' +
            pmsTable(['Mã SC / Phòng', 'Mô tả sự cố', 'Trạng thái', 'Thao tác'], d.incidents.filter(i => i.TrangThai !== HotelPMS.S.done).map(i => {
                const canReject = i.TrangThai === 'Kỹ thuật báo đã sửa xong' && pms.can(currentStaff, 'approve');
                return [
                    `<strong>${esc(i.MaSC)}</strong><br>${esc(i.MaPhong || i.KhuVuc || 'Khu vực chung')}`,
                    esc(i.MoTa),
                    esc(i.TrangThai),
                    `<div class="pms-actions">${pmsButton(i.TrangThai === 'Kỹ thuật báo đã sửa xong' ? 'Xác nhận hoàn tất' : 'Xử lý bước tiếp', 'incident', i.MaSC)}${canReject ? pmsButton('Từ chối — Sửa lại', 'incident-reject', i.MaSC, 'approve', 'danger') : ''}</div>`
                ];
            }));
    }

    if (operationTab === 'checkout') {
        body = `<h3>Kiểm phòng trả và tất toán hóa đơn</h3>
            <p class="pms-note">Hỗ trợ trả phòng đúng hạn, trả phòng sớm hoặc trả ngay trong ngày (Day-use), cùng đủ 3 trạng thái công nợ sau cấn trừ cọc: <strong>Thu thêm (&gt;0)</strong>, <strong>Hoàn cọc dư (&lt;0)</strong> và <strong>Đã cân bằng (=0)</strong>.</p>` +
            pmsTable(['Khách / phòng', 'Kiểm phòng trả', 'Công nợ tất toán hôm nay', 'Nghiệp vụ'], bs.map(b => {
                const inv = pms.bill(b.MaPDP, { forCheckout: true });
                const earlyTag = inv.sameDayCheckout
                    ? '<br><span class="pms-pill is-warn">Trả trong ngày (1 đêm)</span>'
                    : inv.earlyCheckout
                        ? '<br><span class="pms-pill is-warn">Trả phòng sớm</span>'
                        : '';
                return [
                    esc(bookingName(b)) + `<br><span class="pms-note">Ngày trả dự kiến: ${esc(b.NgayTraDuKien)}</span>` + earlyTag,
                    b.KiemPhong ? `<span class="pms-pill is-ok">Đã kiểm</span><br><span class="pms-note">${esc(b.KiemPhong.note)}</span>` : '<span class="pms-pill is-warn">Chưa kiểm</span>',
                    renderDueBadge(inv.due),
                    `<div class="pms-actions">${pmsButton('Kiểm phòng trả', 'room-check', b.MaPDP, 'clean')}${pmsButton('Xem sổ chi phí', 'invoice', b.MaPDP)}${pmsButton('Tất toán', 'checkout', b.MaPDP, 'checkout', 'primary')}</div>`
                ];
            }));
        body += '<h4>Hóa đơn tổng đã phát hành</h4>' +
            pmsTable(['Mã hóa đơn', 'Ngày', 'Tổng chi phí', 'Phương thức / Mã GD', ''], d.extra.invoices.slice().reverse().map(i => [
                `<strong>${esc(i.id)}</strong><br><span class="pms-note">${esc(i.booking)} · ${esc(i.room)}</span>`,
                esc(i.date),
                moneyLabel(i.total),
                esc((i.payment?.method || '—') + (i.payment?.ref ? ' · ' + i.payment.ref : '')),
                pmsButton('Xem / In', 'invoice', i.booking)
            ]));
    }

    if (operationTab === 'nfc') {
        if (!canUseNfc()) {
            body = '<p class="pms-error">Chỉ Lễ tân, Trưởng ca, Kiểm toán hoặc Ban Giám Đốc mới có quyền truy cập hệ thống khóa cửa NFC.</p>';
        } else {
            const activeCards = d.bookings.filter(b => b.TrangThai === HotelPMS.S.staying);
            const selectedRoom = nfcReaderState.room && d.rooms.some(r => r.MaPhong === nfcReaderState.room)
                ? nfcReaderState.room
                : (activeCards[0]?.MaPhong || d.rooms[0]?.MaPhong || '');
            nfcReaderState.room = selectedRoom;
            const roomOpts = d.rooms.map(r =>
                `<option value="${esc(r.MaPhong)}" ${r.MaPhong === selectedRoom ? 'selected' : ''}>${esc(r.MaPhong)} · ${esc(r.TrangThaiVeSinh)}</option>`
            ).join('');
            const nfcLogs = Array.isArray(d.extra.nfcLogs) ? d.extra.nfcLogs.slice().reverse().slice(0, 50) : [];
            const hasNativeIos = Boolean(getNativeIosNfc());

            body = `<h3>Khóa cửa NFC &amp; Kiểm soát ra vào</h3>
                <p class="pms-note">Liên kết trực tiếp với vòng đời lưu trú: thẻ CCCD được gắn khóa phòng khi nhận phòng, tự động chuyển quyền khi đổi phòng và vô hiệu hóa ngay khi trả phòng. Các lượt quẹt không hợp lệ sẽ được ghi nhận vào nhật ký an ninh.</p>
                <div class="nfc-reader-panel">
                    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
                        <strong style="font-size:14px;color:#1f332b;">Đầu đọc khóa cửa NFC (Kiểm thử mở cửa phòng)</strong>
                        <span class="ai-badge ${hasNativeIos || hasWebNfc ? 'is-safe' : 'is-attention'}">${hasNativeIos || hasWebNfc ? 'Đầu đọc NFC sẵn sàng' : 'Chế độ kiểm tra mã thẻ'}</span>
                    </div>
                    <div class="nfc-reader-grid">
                        <label>Phòng cần mở
                            <select id="nfc-verify-room">${roomOpts}</select>
                        </label>
                        <label>Mã khóa NFC / Số CCCD
                            <input id="nfc-verify-cred" type="text" value="${esc(nfcReaderState.cred)}" placeholder="Ví dụ: NFC-P101-... hoặc số CCCD">
                        </label>
                    </div>
                    <div class="pms-actions" style="margin:0;">
                        <button type="button" class="pms-btn primary" id="btn-nfc-verify">Chạm thẻ mở cửa</button>
                        ${(hasNativeIos || hasWebNfc) ? '<button type="button" class="pms-btn primary" id="btn-nfc-scan-reader">Quẹt thẻ NFC</button>' : ''}
                        ${!hasNativeIos && !hasWebNfc ? '<button type="button" class="pms-btn" id="btn-nfc-ios-guide">Hướng dẫn chạm thẻ</button>' : ''}
                        ${canIssueNfc() ? '<button type="button" class="pms-btn" id="btn-nfc-ios-camera">Quét CCCD bằng Camera</button>' : ''}
                        <input type="file" id="nfc-ios-camera-input" accept="image/*" capture="environment" hidden>
                    </div>
                    <div id="nfc-ios-guide-box" class="nfc-ios-guide" ${nfcReaderState.showIosGuide ? '' : 'hidden'}>
                        <strong>Hướng dẫn sử dụng khóa phòng NFC trên điện thoại:</strong>
                        <ol>
                            <li><strong>Quẹt thẻ trực tiếp:</strong> Mở ứng dụng <strong>SSA Hotel PMS</strong> trên thiết bị hỗ trợ NFC, bấm <strong>Quẹt thẻ NFC</strong> và áp thẻ CCCD hoặc thẻ phòng sát mặt lưng điện thoại.</li>
                            <li><strong>Chạm thẻ trên iPhone:</strong> Bấm <strong>Sao chép liên kết</strong> ở bảng phòng bên dưới để ghi lên thẻ phòng hoặc gán vào <em>Phím tắt (Shortcuts) → Tự động hóa → NFC</em>. Khi áp iPhone vào thẻ, hệ thống tự mở và xác thực cửa phòng.</li>
                        </ol>
                    </div>
                    <div id="nfc-verify-result" hidden></div>
                </div>
                <h4>Khóa CCCD / NFC đang hoạt động (${activeCards.length} phòng lưu trú)</h4>` +
                (!activeCards.length ? `<div class="pms-actions" style="margin:0 0 10px;">
                    <span class="pms-note" style="margin:0;">Chưa có phòng nào đang nhận phòng để cấp khóa NFC.</span>
                    <button type="button" class="pms-btn primary" data-group="booking">Đi tới Đặt / nhận phòng để cấp khóa NFC</button>
                </div>` : '') +
                pmsTable(['Phòng / Phiếu', 'Khách lưu trú', 'CCCD', 'Loại khóa', 'Mã khóa phòng', 'Thao tác'], activeCards.map(b => {
                    const c = d.customers.find(x => x.MaKH === b.MaKH);
                    const card = b.NfcCard || null;
                    const token = card?.token || b.QuyenMoPhong || '—';
                    const modeLabel = nfcModeDisplay(card);
                    return [
                        `<strong>${esc(b.MaPhong)}</strong><br><span class="pms-note">${esc(b.MaPDP)}</span>`,
                        esc(c?.HoTen || b.MaKH),
                        b.GiayTo ? `***${esc(String(b.GiayTo).slice(-4))}` : '—',
                        `<span class="pms-pill ${card?.active ? 'is-ok' : ''}">${esc(modeLabel)}</span>`,
                        `<span style="font-family:monospace;font-size:12px;">${esc(token)}</span>`,
                        `<div class="pms-actions" style="margin:0;">
                            <button type="button" class="pms-btn" data-nfc-fill-room="${esc(b.MaPhong)}" data-nfc-fill-cred="${esc(token)}">Nạp thẻ</button>
                            <button type="button" class="pms-btn" data-nfc-copy-room="${esc(b.MaPhong)}" data-nfc-copy-cred="${esc(token)}">Sao chép liên kết</button>
                            ${(hasNativeIos || hasWebNfc) ? `<button type="button" class="pms-btn" data-nfc-write-room="${esc(b.MaPhong)}" data-nfc-write-cred="${esc(token)}">Ghi thẻ NFC</button>` : ''}
                        </div>`
                    ];
                })) +
                `<h4>Nhật ký quẹt thẻ NFC (${nfcLogs.length} lượt gần nhất)</h4>` +
                pmsTable(['Thời điểm', 'Phòng', 'Khách', 'Mã quẹt (đã che)', 'Kết quả', 'Chi tiết'], nfcLogs.map(l => [
                    esc(formatNgayGio(l.at)),
                    `<strong>${esc(l.room)}</strong>`,
                    esc(l.guestName || '—'),
                    `<span style="font-family:monospace;font-size:12px;">${esc(l.credentialMasked || '—')}</span>`,
                    l.result === 'GRANTED' ? '<span class="pms-pill is-ok">Mở cửa</span>' : '<span class="pms-pill is-danger">Từ chối</span>',
                    esc(l.reason || l.reasonCode || '')
                ]));
        }
    }

    if (operationTab === 'audit') {
        if (!pms.can(currentStaff, 'report') && !pms.can(currentStaff, 'audit')) {
            body = '<p>Bạn không có quyền truy cập chức năng kiểm toán đêm và báo cáo quản lý ngày.</p>';
        } else {
            const issues = pms.auditIssues();
            const snapshots = d.extra.snapshots || [];
            const prevDate = HotelPMS.prevDay(date);
            const lastLockedRep = (d.extra.reports || []).find(r => r.date === prevDate);
            const reopenBtn = (staffRoleLower() === 'admin' && lastLockedRep)
                ? `<button type="button" class="pms-btn" data-action="reopen-audit" style="border-color:#9c2b23;color:#9c2b23;">Hoàn tác khóa sổ (${esc(prevDate)})</button>`
                : '';
            const defaultLookup = reportLookupDate || d.extra.reports.at(-1)?.date || date;
            body = `<h3>Vận hành Night Audit — Ngày kinh doanh ${esc(date)}</h3>
                <p class="pms-note">Trước khi khóa ngày, hệ thống kiểm tra toàn bộ hồ sơ chưa hoàn tất (nhận/trả phòng, tạm trú, đơn POS chưa thu), tạo <strong>Snapshot sao lưu</strong>, khóa dữ liệu Read-only và chuyển sang ngày kế tiếp.</p>
                <div class="pms-actions">
                    ${pmsButton('Khóa sổ &amp; chuyển ngày', 'audit', '', 'audit', 'primary')}
                    ${reopenBtn}
                    ${pmsButton('Tóm tắt điều hành AI', 'ai-audit-brief', '', 'report')}
                    ${pmsButton('Cấu hình giá / thuế / tín dụng', 'settings', '', 'manage')}
                    ${pmsButton('Xuất báo cáo CSV', 'export-reports', '', 'report')}
                </div>
                ${issues.length ? `<ul class="pms-error">${issues.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="pms-success">Không còn hồ sơ mở chặn khóa ngày. Đủ điều kiện tạo Snapshot và chạy Night Audit.</p>'}
                <p class="pms-note">Bản sao lưu Snapshot đã xác thực: <strong>${snapshots.length}</strong>${snapshots.length ? ` · Gần nhất: <strong>${esc(snapshots.at(-1).id)}</strong> (${esc(snapshots.at(-1).date)})` : ''}</p>
                <div id="ai-audit-brief-box"></div>`;

            body += `<h4>Truy xuất Báo cáo quản lý ngày (Read-only)</h4>
                <div class="pms-report-toolbar">
                    <label>Chọn ngày tra cứu
                        <input type="date" id="report-lookup-date" value="${esc(defaultLookup)}">
                    </label>
                    <button type="button" class="pms-btn primary" id="btn-lookup-report">Tra cứu báo cáo</button>
                </div>
                <div id="daily-report-result">${renderDailyReportCard(defaultLookup)}</div>`;

            body += '<h4>Danh sách kỳ đã khóa sổ</h4>' +
                pmsTable(['Ngày', 'Tiền phòng', 'Dịch vụ', 'Tổng DT', 'Thực thu', 'Công suất', 'ADR', 'RevPAR', ''], d.extra.reports.slice().reverse().map(x => {
                    const m = pms.dailyReport(x.date);
                    return [
                        esc(m.date),
                        moneyLabel(m.roomRevenue),
                        moneyLabel(m.services),
                        moneyLabel(m.totalRevenue),
                        moneyLabel(m.receipts),
                        m.occupancy + '%',
                        m.adr === null ? 'N/A' : moneyLabel(m.adr),
                        m.revpar === null ? 'N/A' : moneyLabel(m.revpar),
                        pmsButton('Xem / In', 'view-report', m.date, 'report')
                    ];
                }));

            body += '<h4>Dự kiến công suất 7 ngày tới</h4>' +
                pmsTable(['Ngày', 'Phòng đã đặt / tổng', 'Công suất dự kiến'], Array.from({ length: 7 }, (_, i) => {
                    let dt = date;
                    for (let j = 0; j < i; j++) dt = HotelPMS.nextDay(dt);
                    const n = new Set(d.bookings.filter(b => [HotelPMS.S.pending, HotelPMS.S.staying].includes(b.TrangThai) && b.NgayNhanDuKien <= dt && b.NgayTraDuKien > dt).map(b => b.MaPhong)).size;
                    return [dt, `${n} / ${d.rooms.length}`, d.rooms.length ? Math.round(n / d.rooms.length * 100) + '%' : '0%'];
                }));

            body += '<h4>Nhật ký thao tác hệ thống</h4>' +
                pmsTable(['Thời điểm', 'Nhân viên', 'Thao tác', 'Đối tượng'], d.extra.logs.slice(-100).reverse().map(l => [
                    esc(formatNgayGio(l.at)),
                    esc(l.name),
                    esc(l.action),
                    esc(l.target)
                ]));
        }
    }

    if (['booking', 'service', 'rooms'].includes(operationTab)) {
        body += '<h4>Phiếu phối hợp bộ phận &amp; Đề xuất vật tư 2 cấp (QA-QC → Quản lý duyệt)</h4>' +
            `<div class="pms-actions">${pmsButton('Lập phiếu phối hợp / đề xuất vật tư', 'task')}</div>` +
            pmsTable(['Loại / Ngày', 'Phòng', 'Nội dung & Dự toán', 'Trạng thái', 'Thao tác'], d.extra.tasks.slice().reverse().map(t => [
                esc((taskKindNames[t.kind] || t.kind) + ' · ' + (t.date || '')),
                esc(t.room || '—'),
                esc(t.note) + (t.cost ? `<br><span class="pms-note">Dự toán: ${moneyLabel(t.cost)}</span>` : '') + (t.qaNote ? `<br><span class="pms-note">QA-QC: ${esc(t.qaNote)}</span>` : '') + (t.rejectReason ? `<br><span class="pms-note" style="color:#9c2b23;">Từ chối: ${esc(t.rejectReason)}</span>` : ''),
                esc(t.status),
                renderTaskAction(t)
            ]));
    }

    if (operationTab === 'service' && pms.can(currentStaff, 'report')) {
        const services = d.extra.lines.filter(l => ['service', 'minibar'].includes(l.kind));
        body += '<h4>Báo cáo doanh thu và giá vốn nguyên liệu dịch vụ</h4>' +
            pmsTable(['Ngày', 'Dịch vụ', 'Doanh thu', 'Giá vốn khai báo'], services.slice().reverse().map(l => [
                esc(l.date),
                esc(l.label),
                moneyLabel(l.amount),
                moneyLabel(l.cost || 0)
            ]));
    }

    if (operationTab === 'rooms') {
        body += '<h4>Định mức vật tư mỗi phòng</h4>' +
            `<div class="pms-actions">${pmsButton('Thiết lập định mức', 'supply', '', 'inspect')}</div>` +
            pmsTable(['Vật tư', 'Định mức', 'Đơn vị', 'Đơn giá dự toán', ''], d.extra.supplies.map(s => [
                esc(s.name),
                s.par,
                esc(s.unit),
                moneyLabel(s.cost),
                pmsButton('Sửa', 'supply', s.id, 'inspect')
            ]));
    }

    if (operationTab === 'audit' && pms.can(currentStaff, 'report')) {
        body += '<h4>Chiến dịch khuyến mãi (Voucher giới hạn mỗi ngày)</h4>' +
            `<div class="pms-actions">${pmsButton('Lập chiến dịch khuyến mãi', 'promotion', '', 'approve')}</div>` +
            pmsTable(['Mã', 'Hạng phòng', 'Khoảng áp dụng', 'Giảm', 'Suất hôm nay', 'Trạng thái', ''], d.extra.promotions.map(p => {
                const q = pms.promoQuota(p.code, date);
                const quotaText = q.limit > 0 ? `Còn ${q.remaining}/${q.limit} suất` : 'Không giới hạn';
                return [
                    `<strong>${esc(p.code)}</strong>`,
                    esc(d.types.find(t => t.MaLoaiPhong === p.type)?.TenLoai || p.type),
                    esc(p.start + ' → ' + p.end),
                    p.percent + '%',
                    esc(quotaText),
                    esc(p.status),
                    p.status === 'Chờ duyệt' ? pmsButton('Phê duyệt', 'approve-promotion', p.id, 'manage') : '—'
                ];
            }));
    }

    const visibleTabs = Object.entries(groupNames).filter(([k]) => k !== 'nfc' || canUseNfc());
    document.getElementById('tab-operations').innerHTML = `
        <div class="pms-tabs">${visibleTabs.map(([k, v]) => `<button data-group="${k}" class="${operationTab === k ? 'selected' : ''}">${v}</button>`).join('')}</div>
        <p class="pms-note">Ngày kinh doanh: <strong>${esc(date)}</strong> · Nhân sự trực ca: <strong>${esc(currentStaff?.HoTen || '')}</strong></p>
        <section class="pms-panel">${body}</section>`;
    if (window.innerWidth <= 768) {
        try { document.querySelector('#tab-operations .pms-tabs button.selected')?.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch {}
    }
}

function pmsAction(action, bid) {
    const d = pms.load();
    const b = d.bookings.find(x => x.MaPDP === bid);
    const actor = currentStaff;
    const rooms = d.rooms.map(r => opt(r.MaPhong, r.MaPhong + ' · ' + r.TrangThaiVeSinh));
    const yes = field('confirmed', 'Tôi đã đối chiếu và xác nhận', 'checkbox');

    if (action === 'supply') {
        const s = d.extra.supplies.find(x => x.id === bid);
        return pmsForm('Định mức vật tư mỗi phòng', [
            field('name', 'Tên vật tư', 'text', s?.name || ''),
            field('par', 'Định mức mỗi phòng', 'number', s?.par || 1),
            field('unit', 'Đơn vị', 'text', s?.unit || 'cái'),
            field('cost', 'Đơn giá dự toán ($)', 'number', s?.cost || 0)
        ], p => pms.supply(actor, { ...p, id: bid || undefined }));
    }

    if (action === 'promotion') {
        return pmsForm('Lập chiến dịch khuyến mãi', [
            field('code', 'Mã khuyến mãi'),
            field('title', 'Tên chương trình ưu đãi', 'text', '', [], false),
            field('type', 'Hạng phòng', 'select', '', d.types.map(t => opt(t.MaLoaiPhong, t.TenLoai))),
            field('start', 'Ngày bắt đầu', 'date', d.extra.businessDate),
            field('end', 'Ngày kết thúc (ngày trả tối đa)', 'date', HotelPMS.nextDay(d.extra.businessDate)),
            field('percent', 'Giảm (%)', 'number', 10),
            field('dailyLimit', 'Giới hạn suất voucher mỗi ngày (5–10 suất)', 'number', 8)
        ], p => pms.promotion(actor, p));
    }

    if (action === 'approve-promotion') {
        return pmsForm('Phê duyệt chiến dịch khuyến mãi', [yes], p => {
            if (!p.confirmed) throw Error('Cần xác nhận phê duyệt.');
            pms.approvePromotion(actor, bid);
        });
    }

    if (action === 'reserve') {
        const approvedPromos = d.extra.promotions.filter(x => x.status === 'Đã duyệt');
        const defaultStart = d.extra.businessDate || pms.today();
        return pmsForm('Lập phiếu đặt phòng tại quầy', [
            field('customer', 'Khách hàng', 'select', '', d.customers.map(c => opt(c.MaKH, `${c.HoTen} (${c.SDT || c.MaKH})`))),
            field('type', 'Hạng phòng', 'select', '', d.types.map(t => opt(t.MaLoaiPhong, `${t.TenLoai} · ${moneyLabel(t.GiaTieuChuan)}/đêm`))),
            field('start', 'Ngày nhận phòng', 'date', defaultStart),
            field('end', 'Ngày trả phòng', 'date', HotelPMS.nextDay(defaultStart)),
            field('count', 'Số phòng', 'number', 1),
            field('guests', 'Số khách mỗi phòng', 'number', 1),
            field('promo', 'Mã khuyến mãi đã duyệt (tùy chọn)', 'select', '', [opt('', '-- Không áp dụng --'), ...approvedPromos.map(x => opt(x.code, `${x.code} (-${x.percent}% · ${x.type})`))], false),
            field('deposit', 'Tiền cọc thực thu tại quầy ($)', 'number', 0),
            field('note', 'Ghi chú', 'text', 'Đặt tại quầy', [], false)
        ], p => pms.reserve(actor, p));
    }

    if (action === 'edit') {
        return pmsForm('Sửa lịch đặt phòng', [
            field('start', 'Ngày nhận phòng', 'date', b.NgayNhanDuKien),
            field('end', 'Ngày trả phòng', 'date', b.NgayTraDuKien),
            field('note', 'Ghi chú', 'text', b.GhiChu || 'Điều chỉnh lịch', [], false)
        ], p => pms.editBooking(actor, bid, p));
    }

    if (action === 'deposit') {
        return pmsForm('Ghi nhận tiền cọc đã thu', [field('amount', 'Số tiền cọc thực thu ($)', 'number', 0)], p => pms.deposit(actor, bid, p.amount));
    }

    if (action === 'cancel') {
        return pmsForm('Hủy phiếu và hoàn tiền cọc', [
            field('refund', 'Tiền cọc đã hoàn cho khách ($)', 'number', b.TienCoc || 0),
            yes
        ], p => {
            if (!p.confirmed) throw Error('Cần xác nhận hủy và hoàn cọc.');
            return pms.cancel(actor, bid, p.refund);
        });
    }

    if (action === 'checkin') return pmsCheckInForm(bid);

    if (action === 'residence') {
        return pmsForm('Khai báo tạm trú (bất đồng bộ)', [
            field('ref', 'Mã tiếp nhận từ cổng tạm trú (để trống nếu mô phỏng lỗi cổng)', 'text', b.KhaiBaoTamTru?.reference || '', [], false),
            field('simulateFail', 'Mô phỏng cổng khai báo ngoài gặp sự cố (giữ nhận phòng, gửi lại sau)', 'checkbox', false)
        ], p => {
            if (p.simulateFail) return pms.residence(actor, bid, '', { failed: true });
            return pms.residence(actor, bid, p.ref);
        }, 'Nếu cổng tạm trú ngoài gặp lỗi, lượt nhận phòng KHÔNG bị hủy; trạng thái giữ Chờ gửi để gửi lại trước Night Audit.');
    }

    if (action === 'move') {
        const curType = d.types.find(t => t.MaLoaiPhong === b.MaLoaiPhong);
        const destOptions = d.rooms
            .filter(r => r.MaPhong !== b.MaPhong && r.TrangThaiVeSinh === HotelPMS.S.ready)
            .map(r => {
                const rt = d.types.find(t => t.MaLoaiPhong === r.MaLoaiPhong);
                return opt(r.MaPhong, `${r.MaPhong} · ${rt?.TenLoai || r.MaLoaiPhong} · ${moneyLabel(rt?.GiaTieuChuan || 0)}/đêm`);
            });
        const hasActiveNfc = Boolean(b.NfcCard && b.NfcCard.active && b.GiayTo);
        return pmsForm('Đổi phòng lưu trú', [
            field('room', 'Phòng mới (đang sẵn sàng)', 'select', '', destOptions.length ? destOptions : rooms.filter(r => r.value !== b.MaPhong)),
            field('key', hasActiveNfc ? 'Mã thẻ mới (tự cập nhật khóa NFC cho phòng mới)' : 'Mã thẻ / quyền mở phòng mới', 'text', hasActiveNfc ? `NFC-AUTO-${String(Date.now()).slice(-4)}` : `KEY-MOVE-${String(Date.now()).slice(-4)}`),
            field('free', 'Duyệt nâng hạng miễn phí (chỉ Trưởng ca / Quản lý)', 'checkbox', false),
            field('reason', 'Lý do đổi phòng')
        ], async p => {
            const payload = { ...p };
            const latestB = pms.load().bookings.find(x => x.MaPDP === bid) || b;
            if (latestB?.NfcCard?.active && latestB.GiayTo) {
                const res = await fetch('/api/nfc/issue', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        bookingId: bid,
                        room: p.room,
                        identity: latestB.GiayTo,
                        physicalUid: ['web-nfc', 'ios-corenfc'].includes(latestB.NfcCard.mode) ? (latestB.NfcCard.uid || '') : '',
                        mode: latestB.NfcCard.mode || 'cccd-token'
                    })
                });
                const issued = await res.json().catch(() => ({}));
                if (!res.ok || !issued.token) {
                    throw new Error(issued.error || 'Không thể ký lại mã khóa NFC cho phòng mới.');
                }
                payload.key = issued.token;
                payload.nfcUid = issued.uid;
                payload.nfcMode = issued.mode;
            }
            return pms.move(actor, bid, payload);
        }, `Phòng hiện tại: ${b.MaPhong} (${curType?.TenLoai || ''}, ${moneyLabel(b.DonGia)}/đêm). Phòng cũ chuyển sang Chưa dọn; hệ thống tự tách lịch giá theo từng giai đoạn.${hasActiveNfc ? ' Khóa NFC từ CCCD sẽ tự động cập nhật sang phòng mới.' : ''}`);
    }

    if (action === 'departure') {
        return pmsForm('Điều chỉnh ngày trả phòng', [
            field('end', 'Ngày trả phòng mới', 'date', b.NgayTraDuKien),
            field('reason', 'Lý do điều chỉnh')
        ], p => pms.departure(actor, bid, p.end, p.reason));
    }

    if (action === 'adjust') {
        const curBill = pms.bill(bid);
        return pmsForm('Lập phiếu điều chỉnh giá (Folio)', [
            field('amount', 'Số tiền điều chỉnh ($): âm để giảm trừ, dương để phụ thu', 'number', 0),
            field('reason', 'Lý do / căn cứ phê duyệt')
        ], p => pms.adjust(actor, bid, p.amount, p.reason), `Sổ chi phí hiện tại (${b.MaPhong}): Tiền phòng ${moneyLabel(curBill.roomTotal)} · Dịch vụ/điều chỉnh ${moneyLabel(curBill.service)} · Tổng trước thuế ${moneyLabel(curBill.roomTotal + curBill.service)}. Hệ thống ghi dòng điều chỉnh tách biệt, không sửa đè chứng từ gốc.`);
    }

    if (action === 'pos-new') return pmsPosOrderForm();

    if (action === 'charge-order') {
        const order = (d.extra.orders || []).find(x => x.id === bid);
        if (!order) return;
        const stayingOptions = d.bookings
            .filter(x => x.TrangThai === HotelPMS.S.staying)
            .map(x => {
                const cust = d.customers.find(c => c.MaKH === x.MaKH);
                return opt(x.MaPDP, `${x.MaPhong} · ${cust?.HoTen || x.MaKH} (Hạn mức còn: ${moneyLabel((x.HanMuc ?? d.extra.settings.credit) - pms.bill(x.MaPDP).due)})`);
            });
        if (!stayingOptions.length) {
            alert('Hiện không có phòng nào đang ở trạng thái Đã nhận phòng để ký nợ.');
            return;
        }
        const matchedBooking = d.bookings.find(x => x.TrangThai === HotelPMS.S.staying && x.MaPhong === order.room);
        return pmsForm('Ký nợ đơn dịch vụ vào phòng', [
            field('booking', 'Phòng đang lưu trú', 'select', matchedBooking?.MaPDP || stayingOptions[0].value, stayingOptions),
            field('customer', 'Tên khách xác nhận (bắt buộc khớp khách đang ở phòng)', 'text', ''),
            field('confirmed', 'Khách đã ký phiếu / xác nhận ký nợ vào phòng', 'checkbox', false)
        ], p => pms.chargeOrder(actor, bid, p), `Đơn ${order.id} (${order.area}) · Tổng ${moneyLabel(order.total)}. Hệ thống kiểm tra khớp tên khách, hạn mức tín dụng và chống ghi nợ trùng.`);
    }

    if (action === 'pay-order') {
        const order = (d.extra.orders || []).find(x => x.id === bid);
        if (!order) return;
        return pmsForm('Thu tiền trực tiếp đơn POS', [
            field('method', 'Phương thức thanh toán', 'select', 'Tiền mặt', ['Tiền mặt', 'Thẻ', 'Chuyển khoản'].map(x => opt(x, x))),
            field('ref', 'Mã giao dịch / chuẩn chi (bắt buộc nếu Thẻ hoặc Chuyển khoản)', 'text', '', [], false),
            field('confirmed', 'Đã thu đủ tiền tại điểm bán', 'checkbox', false)
        ], p => pms.payOrderDirect(actor, bid, p), `Đơn ${order.id} (${order.area}) · Số tiền cần thu: ${moneyLabel(order.total)}. Dùng cho khách vãng lai hoặc trường hợp phòng vượt hạn mức tín dụng.`);
    }

    if (action === 'minibar') {
        const mbItems = d.extra.menu.filter(m => m.kind === 'minibar');
        const cust = d.customers.find(c => c.MaKH === b?.MaKH);
        return pmsForm('Ghi tiêu hao Minibar', [
            field('item', 'Sản phẩm Minibar', 'select', '', (mbItems.length ? mbItems : d.extra.menu).map(m => opt(m.id, `${m.name} · ${moneyLabel(m.price)}`))),
            field('quantity', 'Số lượng', 'number', 1),
            field('customer', 'Xác nhận của khách / kiểm phòng', 'text', cust?.HoTen || ''),
            field('confirmed', 'Đã đối chiếu tiêu hao thực tế tại phòng', 'checkbox', true)
        ], p => pms.service(actor, bid, p));
    }

    if (action === 'service') {
        const cust = d.customers.find(c => c.MaKH === b?.MaKH);
        return pmsForm('Ghi dịch vụ nhanh vào phòng', [
            field('item', 'Món / dịch vụ', 'select', '', d.extra.menu.map(m => opt(m.id, `${m.name} · ${moneyLabel(m.price)}`))),
            field('quantity', 'Số lượng', 'number', 1),
            field('customer', 'Tên khách xác nhận (khớp khách đang ở)', 'text', cust?.HoTen || ''),
            field('confirmed', 'Khách đã xác nhận ký nợ', 'checkbox', false)
        ], p => pms.service(actor, bid, p));
    }

    if (action === 'toggle-dnd') {
        const r = d.rooms.find(x => x.MaPhong === bid);
        if (!r) return;
        const nextVal = !r.DND;
        return pmsForm(nextVal ? `Bật biển DND phòng ${bid}` : `Tắt biển DND phòng ${bid}`, [yes], p => {
            if (!p.confirmed) throw Error('Cần xác nhận thay đổi trạng thái DND.');
            return pms.toggleDnd(actor, bid, nextVal);
        }, nextVal ? 'Khi bật DND (Không làm phiền), bộ phận buồng phòng sẽ tạm hoãn dọn phòng và nghiệm thu.' : 'Tắt biển DND để buồng phòng có thể phục vụ vệ sinh định kỳ.');
    }

    if (action === 'clean') {
        return pmsForm('Báo dọn xong phòng ' + bid, [yes], p => {
            if (!p.confirmed) throw Error('Cần xác nhận đã hoàn tất dọn phòng.');
            pms.clean(actor, bid);
        });
    }

    if (action === 'inspect') {
        const hasStay = d.bookings.some(x => x.MaPhong === bid && x.TrangThai === HotelPMS.S.staying);
        return pmsForm('Nghiệm thu phòng ' + bid, [
            field('passed', 'Phòng đạt tiêu chuẩn vệ sinh và vật dụng', 'checkbox', true),
            field('note', 'Ghi chú kết quả kiểm tra', 'text', 'Đạt tiêu chuẩn vệ sinh')
        ], p => pms.inspect(actor, bid, p.passed, p.note), hasStay ? 'Lưu ý: Phòng đang có khách lưu trú. Kết quả nghiệm thu được lưu nhưng trạng thái phòng vẫn giữ Đang sử dụng.' : 'Nếu đạt và không có sự cố mở, phòng chuyển sang Sẵn Sàng Đón Khách. Nếu không đạt, trả về Chưa dọn.');
    }

    if (action === 'room-check') {
        return pmsForm('Kiểm phòng trả (Check-out inspection)', [
            field('note', 'Kết quả kiểm phòng / minibar', 'text', 'Phòng nguyên vẹn, đã đối chiếu minibar')
        ], p => pms.roomCheck(actor, bid, p.note), 'Ghi nhận đầy đủ tiêu hao minibar hoặc hư hại trước khi xác nhận kiểm phòng trả.');
    }

    if (action === 'checkout') {
        const bill = pms.bill(bid, { forCheckout: true });
        const checkWarn = b?.KiemPhong ? '' : '⚠ Phòng chưa có kết quả Kiểm phòng trả — hãy bấm "Kiểm phòng trả" trước khi xác nhận tất toán. ';
        const modePrefix = bill.sameDayCheckout
            ? 'Trả phòng ngay trong ngày nhận (Day-use — tính 1 đêm đầu). '
            : bill.earlyCheckout
                ? `Trả phòng sớm ngày ${bill.date} (tính theo số đêm thực tế đã ở). `
                : '';
        if (bill.due === 0) {
            return pmsForm('Tất toán lượt lưu trú (Số dư $0.00)', [
                field('confirmed', 'Xác nhận tiền cọc đã cấn trừ đủ và phát hành Hóa đơn tổng', 'checkbox', false)
            ], p => pms.checkout(actor, bid, { amount: 0, method: 'Tiền mặt', ref: '', confirmed: p.confirmed }), `${checkWarn}${modePrefix}Tổng chi phí ${moneyLabel(bill.total)} · Tiền cọc ${moneyLabel(bill.deposit)} · Số tiền còn lại $0.00. Không phát sinh giao dịch thu/hoàn bổ sung.`);
        }
        const actionDesc = bill.due > 0
            ? `Cần thu thêm từ khách: ${moneyLabel(bill.due)}`
            : `Cần hoàn cọc dư cho khách: ${moneyLabel(Math.abs(bill.due))}`;
        return pmsForm(bill.earlyCheckout ? 'Tất toán và trả phòng sớm' : 'Tất toán và trả phòng', [
            field('amount', 'Số tiền thu (+) / hoàn (-) ($)', 'number', bill.due),
            field('method', 'Phương thức thanh toán', 'select', 'Tiền mặt', ['Tiền mặt', 'Thẻ', 'Chuyển khoản'].map(x => opt(x, x))),
            field('ref', 'Mã giao dịch / chuẩn chi (bắt buộc nếu Thẻ hoặc Chuyển khoản)', 'text', '', [], false),
            field('confirmed', 'Đã thu / hoàn tiền thành công', 'checkbox', false)
        ], p => pms.checkout(actor, bid, p), `${checkWarn}${modePrefix}Tổng ${moneyLabel(bill.total)} · Cọc ${moneyLabel(bill.deposit)} · ${actionDesc}`);
    }

    if (action === 'invoice') return pmsInvoice(bid);

    if (action === 'incident-new') {
        return pmsForm('Báo sự cố thiết bị', [
            field('room', 'Phòng', 'select', bid || '', rooms),
            field('category', 'Nhóm sự cố', 'select', 'Thiết bị phòng', ['Điện', 'Nước', 'Điều hòa', 'Thiết bị phòng', 'Khác'].map(x => opt(x, x))),
            field('priority', 'Mức độ', 'select', 'Cao', ['Cao', 'Trung bình', 'Thấp'].map(x => opt(x, x))),
            field('note', 'Mô tả sự cố', 'textarea')
        ], p => pms.reportIncident(actor, p));
    }

    if (action === 'incident') {
        const i = d.incidents.find(x => x.MaSC === bid);
        const chain = ['Lễ tân đã báo kỹ thuật', 'Kỹ thuật đã báo quản lý', 'Quản lý đã duyệt sửa', 'Đang sửa chữa', 'Kỹ thuật báo đã sửa xong', HotelPMS.S.done];
        const to = chain[chain.indexOf(i.TrangThai) + 1];
        return pmsForm(to, [field('note', 'Nội dung xử lý / nghiệm thu', 'textarea')], p => pms.incident(actor, bid, to, p.note));
    }

    if (action === 'incident-reject') {
        return pmsForm('Từ chối nghiệm thu — Yêu cầu sửa lại', [
            field('note', 'Lý do chưa đạt và yêu cầu kỹ thuật khắc phục lại', 'textarea')
        ], p => pms.incident(actor, bid, 'Đang sửa chữa', p.note), 'Sự cố sẽ chuyển về trạng thái Đang sửa chữa và giữ nguyên toàn bộ lịch sử xử lý trước đó.');
    }

    if (action === 'task') {
        return pmsForm('Lập phiếu phối hợp / đề xuất vật tư', [
            field('kind', 'Loại phiếu', 'select', 'hanhly', Object.entries(taskKindNames).map(([k, v]) => opt(k, v))),
            field('room', 'Phòng (tùy chọn)', 'select', '', [opt('', '-- Khu vực chung / không gắn phòng --'), ...rooms], false),
            field('assignee', 'Người / bộ phận phụ trách'),
            field('date', 'Ngày thực hiện', 'date', d.extra.businessDate),
            field('cost', 'Dự toán chi phí vật tư ($)', 'number', 0),
            field('note', 'Nội dung chi tiết / danh mục vật tư / số thẻ hành lý', 'textarea')
        ], p => pms.task(actor, p), 'Riêng phiếu Đề xuất vật tư sẽ đi qua 2 cấp tách biệt: Kiểm toán thẩm định QA-QC → Trưởng ca/Quản lý duyệt chi.');
    }

    if (action === 'material-qa') {
        const t = d.extra.tasks.find(x => x.id === bid);
        return pmsForm('Thẩm định QA-QC đề xuất vật tư', [
            field('decision', 'Kết quả thẩm định QA-QC', 'select', 'approve', [
                opt('approve', 'Đạt QA-QC — Chuyển Quản lý duyệt chi'),
                opt('reject', 'Yêu cầu Kỹ thuật bổ sung hồ sơ')
            ]),
            field('note', 'Nhận xét thẩm định / lý do yêu cầu bổ sung', 'textarea')
        ], p => pms.reviewMaterial(actor, bid, p.decision, p.note), `Phiếu ${t?.id} · Dự toán ${moneyLabel(t?.cost || 0)} · ${t?.note || ''}`);
    }

    if (action === 'material-resubmit') {
        const t = d.extra.tasks.find(x => x.id === bid);
        return pmsForm('Bổ sung hồ sơ vật tư & gửi lại QA-QC', [
            field('cost', 'Dự toán chi phí cập nhật ($)', 'number', t?.cost || 0),
            field('note', 'Nội dung bổ sung hồ sơ', 'textarea', t?.note || '')
        ], p => pms.reviewMaterial(actor, bid, 'resubmit', p.note, p.cost), `Yêu cầu từ QA-QC trước đó: ${t?.qaNote || 'Cần bổ sung chi tiết'}`);
    }

    if (action === 'material-approve') {
        const t = d.extra.tasks.find(x => x.id === bid);
        return pmsForm('Quản lý phê duyệt chi phí vật tư', [
            field('decision', 'Quyết định phê duyệt', 'select', 'approve', [
                opt('approve', 'Phê duyệt chi phí vật tư'),
                opt('reject', 'Từ chối chi phí')
            ]),
            field('note', 'Ghi chú phê duyệt / lý do từ chối', 'textarea')
        ], p => pms.reviewMaterial(actor, bid, p.decision, p.note), `Phiếu ${t?.id} · Dự toán ${moneyLabel(t?.cost || 0)} · Nhận xét QA-QC: ${t?.qaNote || 'Đạt'}`);
    }

    if (action === 'task-done') {
        return pmsForm('Xác nhận hoàn tất phiếu phối hợp', [yes], p => {
            if (!p.confirmed) throw Error('Cần xác nhận.');
            pms.completeTask(actor, bid);
        });
    }

    if (action === 'request') {
        return pmsForm('Phản hồi yêu cầu của khách', [
            field('response', 'Kết quả xử lý / phản hồi', 'textarea')
        ], p => pms.resolveRequest(actor, bid, p.response), 'Thực hiện nghiệp vụ tương ứng trước khi gửi phản hồi hoàn tất cho khách.');
    }

    if (action === 'menu') {
        const item = d.extra.menu.find(x => x.id === bid);
        return pmsForm('Danh mục thực đơn & dịch vụ', [
            field('name', 'Tên món / dịch vụ', 'text', item?.name || ''),
            field('price', 'Đơn giá bán ($)', 'number', item?.price || 0),
            field('cost', 'Giá vốn nguyên liệu / đơn vị ($)', 'number', item?.cost || 0),
            field('kind', 'Nhóm', 'select', item?.kind || 'service', [opt('service', 'Nhà hàng / Dịch vụ'), opt('minibar', 'Minibar')])
        ], p => pms.menu(actor, { ...p, id: bid || undefined }));
    }

    if (action === 'settings') {
        return pmsForm('Cấu hình giá phòng, thuế và hạn mức tín dụng', [
            field('tax', 'Thuế suất (%)', 'number', d.extra.settings.tax),
            field('credit', 'Hạn mức tín dụng mặc định ($)', 'number', d.extra.settings.credit),
            field('type', 'Hạng phòng cần cập nhật giá', 'select', '', d.types.map(t => opt(t.MaLoaiPhong, `${t.TenLoai} (Sàn: ${moneyLabel(t.GiaSan || 0)} · Bán: ${moneyLabel(t.GiaTieuChuan)})`))),
            field('floor', 'Giá sàn ($)', 'number', d.types[0]?.GiaSan || 0),
            field('rate', 'Giá bán tiêu chuẩn mới ($)', 'number', d.types[0]?.GiaTieuChuan || 0)
        ], p => pms.settings(actor, p), 'Giá mới áp dụng cho đặt phòng mới. Lịch giá đã chốt của khách đang lưu trú được giữ nguyên.');
    }

    if (action === 'audit') {
        return pmsForm('Khóa sổ Night Audit ngày ' + d.extra.businessDate, [
            field('date', 'Xác nhận ngày kinh doanh cần khóa', 'date', d.extra.businessDate),
            field('confirmed', 'Tôi xác nhận tạo Snapshot sao lưu, khóa Read-only và chuyển sang ngày kế tiếp', 'checkbox', false)
        ], p => {
            if (!p.confirmed || p.date !== pms.load().extra.businessDate) throw Error('Ngày đã thay đổi hoặc chưa xác nhận.');
            const rep = pms.nightAudit(actor);
            reportLookupDate = rep.date;
            return rep;
        });
    }

    if (action === 'reopen-audit') {
        const curDate = d.extra.businessDate;
        const prevDate = HotelPMS.prevDay(curDate);
        const lastRep = (d.extra.reports || []).find(r => r.date === prevDate);
        if (staffRoleLower() !== 'admin') throw Error('Chỉ Ban Giám Đốc (admin) mới có quyền hoàn tác khóa sổ.');
        if (!lastRep) throw Error(`Không tìm thấy kỳ khóa sổ gần nhất (${prevDate}) để hoàn tác.`);
        return pmsReopenNightAuditDialog(lastRep, curDate);
    }

    if (action === 'view-report') return pmsReportDialog(bid);

    if (action === 'ai-audit-brief') return loadAiNightAuditBrief();

    if (action === 'export-reports') {
        if (!pms.can(actor, 'report')) throw Error('Không có quyền xuất báo cáo.');
        downloadCSV('bao-cao-quan-ly-ngay.csv', [
            ['Ngày', 'Tiền phòng', 'Dịch vụ / điều chỉnh', 'Tổng doanh thu', 'Thực thu / hoàn', 'Phòng sử dụng', 'Tổng phòng', 'Công suất %', 'ADR', 'RevPAR', 'Mã Snapshot'],
            ...d.extra.reports.map(x => {
                const m = pms.dailyReport(x.date);
                return [m.date, m.roomRevenue, m.services, m.totalRevenue, m.receipts, m.occupied, m.totalRooms, m.occupancy, m.adr === null ? 'N/A' : m.adr, m.revpar === null ? 'N/A' : m.revpar, m.snapshotId || ''];
            })
        ]);
    }
}

function downloadCSV(name, rows) {
    const csv = '\uFEFF' + rows.map(r => r.map(v => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pmsInvoice(bid) {
    const i = pms.bill(bid);
    const dialog = document.getElementById('pms-dialog');
    const dueLabel = i.due > 0 ? 'Cần thu thêm' : i.due < 0 ? 'Hoàn cọc dư' : 'Đã cân bằng';
    dialog.innerHTML = `<h2>${i.id ? 'Hóa đơn tổng ' + esc(i.id) : 'Sổ chi phí lưu trú (Folio)'}</h2>
        <p class="pms-note">Phiếu <strong>${esc(i.booking)}</strong> · Phòng <strong>${esc(i.room)}</strong></p>
        ${pmsTable(['Nội dung', 'Số tiền'], [
            ['Tiền phòng', moneyLabel(i.roomTotal)],
            ...i.lines.map(l => [esc(l.label), moneyLabel(l.amount)]),
            ['Thuế (' + i.taxRate + '%)', moneyLabel(i.tax)],
            ['<strong>Tổng cộng</strong>', '<strong>' + moneyLabel(i.total) + '</strong>'],
            ['Tiền cọc đã thu', moneyLabel(i.deposit)],
            [`<strong>${dueLabel}</strong>`, '<strong>' + moneyLabel(Math.abs(i.due)) + '</strong>']
        ])}
        <p class="pms-note">${i.payment ? 'Đã tất toán · ' + esc(i.payment.method) + (i.payment.ref ? ' · Mã GD: ' + esc(i.payment.ref) : '') : 'Chưa tất toán'}</p>
        <div class="pms-actions"><button class="pms-btn primary" id="pms-print">In hóa đơn</button><button class="pms-btn" id="pms-close">Đóng</button></div>`;
    dialog.querySelector('#pms-close').onclick = closePmsDialog;
    dialog.querySelector('#pms-print').onclick = () => window.print();
    if (!dialog.open) dialog.showModal();
}

function pmsReopenNightAuditDialog(rep, currentDate) {
    const dialog = document.getElementById('pms-dialog');
    dialog.classList.remove('room-detail-dialog');
    const m = pms.dailyReport(rep.date);
    dialog.innerHTML = `
        <h2>Hoàn tác khóa sổ Night Audit kỳ gần nhất</h2>
        <div style="border:1px solid #d9b4b1;background:#fdf6f5;padding:12px 14px;margin:10px 0 14px;font-size:13px;color:#5c1d18;line-height:1.55;">
            <strong>Cảnh báo kiểm soát nội bộ (chỉ Ban Giám Đốc):</strong><br>
            Thao tác này sẽ gỡ khóa kỳ <strong>${esc(rep.id)}</strong> (ngày <strong>${esc(rep.date)}</strong> · Tổng doanh thu <strong>${moneyLabel(m.totalRevenue)}</strong>) và lùi Ngày kinh doanh từ <strong>${esc(currentDate)}</strong> về lại <strong>${esc(rep.date)}</strong>.<br>
            Hệ thống sẽ <strong>tự chặn</strong> nếu ngày ${esc(currentDate)} đã phát sinh giao dịch mới, đồng thời ghi vết vĩnh viễn vào <em>Nhật ký thao tác</em> và <em>Nhật ký an ninh (NhatKyBaoMat)</em>.
        </div>
        <form class="pms-form">
            <div class="pms-error" hidden role="alert"></div>
            <label>Lý do hoàn tác khóa sổ (tối thiểu 10 ký tự) *
                <textarea name="reason" required minlength="10" maxlength="300" placeholder="Ví dụ: Bấm nhầm khóa sổ sớm trước khi chốt đơn minibar phòng P201"></textarea>
            </label>
            <label>Mật khẩu xác nhận tài khoản Ban Giám Đốc *
                <input name="password" type="password" required autocomplete="current-password" placeholder="Nhập lại mật khẩu Admin để xác nhận">
            </label>
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input name="confirmed" type="checkbox" value="yes">
                <span>Tôi xác nhận mở khóa lại ngày ${esc(rep.date)} và chịu trách nhiệm đối soát lại sổ sách</span>
            </label>
            <div class="pms-actions">
                <button class="pms-btn primary" type="submit" style="background:#9c2b23;border-color:#9c2b23;">Xác nhận hoàn tác khóa sổ</button>
                <button class="pms-btn" type="button" id="pms-cancel">Hủy</button>
            </div>
        </form>`;
    dialog.querySelector('#pms-cancel').onclick = closePmsDialog;
    dialog.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        const box = e.target.querySelector('[role=alert]');
        const btn = e.submitter || e.target.querySelector('button[type=submit]');
        const fd = new FormData(e.target);
        const reason = String(fd.get('reason') || '').trim();
        const password = String(fd.get('password') || '');
        const confirmed = fd.get('confirmed') === 'yes';

        box.hidden = true;
        if (!confirmed) {
            box.textContent = 'Vui lòng tích chọn xác nhận trước khi hoàn tác khóa sổ.';
            box.hidden = false;
            return;
        }
        if (reason.length < 10) {
            box.textContent = 'Vui lòng nhập lý do hoàn tác rõ ràng (tối thiểu 10 ký tự).';
            box.hidden = false;
            return;
        }
        if (!window.SSASync?.serverMode) {
            box.textContent = 'Tính năng hoàn tác khóa sổ yêu cầu kết nối máy chủ bảo mật.';
            box.hidden = false;
            return;
        }

        if (btn) btn.disabled = true;
        try {
            if (typeof window.SSASync.flush === 'function') {
                await window.SSASync.flush();
            }
            const res = await fetch('/api/night-audit/reopen', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password, reason })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || 'Không thể hoàn tác khóa sổ Night Audit.');
            }
            await window.SSASync.refresh(true);
            reportLookupDate = data.reopenedDate || rep.date;
            closePmsDialog();
            refreshPms();
            if (typeof hienThongBao === 'function') {
                hienThongBao(data.message || `Đã hoàn tác khóa sổ ngày ${rep.date}.`);
            }
        } catch (err) {
            box.textContent = err.message || 'Không thể hoàn tác khóa sổ.';
            box.hidden = false;
        } finally {
            if (btn) btn.disabled = false;
        }
    };
    if (!dialog.open) dialog.showModal();
}

function pmsReportDialog(date) {
    const rep = pms.dailyReport(date);
    const dialog = document.getElementById('pms-dialog');
    if (!rep.locked) {
        alert(rep.message);
        return;
    }
    const adrTxt = rep.adr === null ? 'N/A' : moneyLabel(rep.adr);
    const revparTxt = rep.revpar === null ? 'N/A' : moneyLabel(rep.revpar);
    dialog.innerHTML = `
        <h2>Báo cáo quản lý ngày — SSA Hotel</h2>
        <p class="pms-note">Ngày chốt sổ: <strong>${esc(rep.date)}</strong> · Mã kỳ: <strong>${esc(rep.id)}</strong> · Trạng thái: <strong>Đã khóa sổ (Read-only)</strong></p>
        ${pmsTable(['Chỉ tiêu báo cáo', 'Giá trị'], [
            ['Doanh thu phòng', moneyLabel(rep.roomRevenue)],
            ['Doanh thu dịch vụ & điều chỉnh', moneyLabel(rep.services)],
            ['<strong>Tổng doanh thu trong ngày</strong>', '<strong>' + moneyLabel(rep.totalRevenue) + '</strong>'],
            ['Thực thu / hoàn tiền', moneyLabel(rep.receipts)],
            ['Số phòng sử dụng / Tổng quỹ phòng', `${rep.occupied} / ${rep.totalRooms} phòng`],
            ['Tỷ lệ lấp đầy (Occupancy Rate)', `${rep.occupancy}%`],
            ['Giá phòng bình quân (ADR)', adrTxt],
            ['Doanh thu trên mỗi phòng khả dụng (RevPAR)', revparTxt],
            ['Bản sao lưu Snapshot trước khi khóa', esc(rep.snapshotId || 'Đã xác thực')],
            ['Nhân sự thực hiện Night Audit', esc(rep.by)]
        ])}
        <div class="pms-actions"><button class="pms-btn primary" id="pms-print">In báo cáo</button><button class="pms-btn" id="pms-close">Đóng</button></div>`;
    dialog.querySelector('#pms-close').onclick = closePmsDialog;
    dialog.querySelector('#pms-print').onclick = () => window.print();
    if (!dialog.open) dialog.showModal();
}

// Existing legacy button entry points route through PMS engine
checkIn = bid => pmsAction('checkin', bid);
checkOut = rid => {
    const b = pms.load().bookings.find(x => x.MaPhong === rid && x.TrangThai === HotelPMS.S.staying);
    if (b) pmsAction('checkout', b.MaPDP);
    else alert('Không tìm thấy lượt lưu trú đang hoạt động.');
};
huyDatPhong = bid => pmsAction('cancel', bid);
donXong = rid => pmsAction('clean', rid);
capNhatSuCoKyThuat = (iid, to, note) => {
    pmsWrite(() => pms.incident(currentStaff, iid, to, note || to)).then(refreshPms).catch(e => alert(e.message));
};
taoBaoCaoSuCo = async e => {
    e.preventDefault();
    const button = e.submitter || e.target?.querySelector('button[type=submit]');
    if (button) button.disabled = true;
    try {
        const selected = document.getElementById('incident-room').value;
        const isRoom = pms.load().rooms.some(r => r.MaPhong === selected);
        await pmsWrite(() => pms.reportIncident(currentStaff, {
            room: isRoom ? selected : '',
            area: isRoom ? '' : selected,
            category: document.getElementById('incident-category').value,
            priority: document.getElementById('incident-priority').value,
            note: document.getElementById('incident-note').value
        }));
        e.target.reset();
        refreshPms();
    } catch (error) {
        alert(error.message);
    } finally {
        if (button) button.disabled = false;
    }
};

const originalBookingButtons = taoNutDatPhong;
taoNutDatPhong = b => originalBookingButtons(b) + (b.TrangThai === HotelPMS.S.staying ? `<div class="pms-actions">${pmsButton('Chi tiết nghiệp vụ', 'open-stay', b.MaPDP)}</div>` : '');

let aiMonitorRequestId = 0;

function renderAiMonitorCard(data) {
    const bodyEl = document.getElementById('dashboard-ai-monitor');
    const engineEl = document.getElementById('ai-monitor-engine');
    const healthEl = document.getElementById('ai-monitor-health');
    if (!bodyEl || !data) return;

    if (engineEl) {
        engineEl.textContent = data.engine === 'gemini'
            ? `Gemini AI (${data.model || 'flash'})`
            : data.geminiConfigured
                ? `Dự phòng cục bộ (${data.fallbackReason || 'Gemini tạm gián đoạn'})`
                : 'Giám sát quy tắc (chưa gắn GEMINI_API_KEY)';
        engineEl.className = 'ai-badge ' + (data.engine === 'gemini' ? 'is-safe' : 'is-attention');
    }
    if (healthEl) {
        const riskText = data.riskLevel === 'high' ? 'Cảnh báo cao' : data.riskLevel === 'attention' ? 'Cần lưu ý' : 'Ổn định';
        healthEl.textContent = `${riskText} · ${Number(data.healthScore ?? 100)}/100`;
        healthEl.className = 'ai-badge ' + (data.riskLevel === 'high' ? 'is-high' : data.riskLevel === 'attention' ? 'is-attention' : 'is-safe');
    }

    const alertsHtml = Array.isArray(data.alerts) && data.alerts.length
        ? `<div class="ai-alert-list">${data.alerts.map(a => `
            <div class="ai-alert-item is-${esc(a.severity || 'low')}">
                <div class="ai-alert-title"><span class="ai-alert-meta">${esc(a.category || 'Giám sát')}</span>${esc(a.title)}</div>
                ${a.detail ? `<div class="ai-alert-detail">${esc(a.detail)}</div>` : ''}
                ${a.action ? `<div class="ai-alert-detail"><strong>Đề xuất:</strong> ${esc(a.action)}</div>` : ''}
            </div>`).join('')}</div>`
        : '<p class="pms-success" style="margin-bottom:10px;">Không phát hiện bất thường tài chính, công nợ hay hồ sơ mở trong ngày kinh doanh hiện tại.</p>';

    const recsHtml = Array.isArray(data.recommendations) && data.recommendations.length
        ? `<div><strong style="font-size:12px;text-transform:uppercase;color:#1f332b;">Khuyến nghị hành động</strong><ul class="ai-rec-list">${data.recommendations.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`
        : '';

    bodyEl.innerHTML = `<div class="ai-summary-box">${esc(data.executiveSummary || '')}</div>${alertsHtml}${recsHtml}`;
}

async function loadAiMonitor(forceRefresh = false) {
    if (!currentStaff || !['admin', 'truongca', 'kiemtoan'].includes(currentStaff.ChucDanh)) return;
    const bodyEl = document.getElementById('dashboard-ai-monitor');
    if (!bodyEl) return;
    const reqId = ++aiMonitorRequestId;
    if (forceRefresh) {
        bodyEl.innerHTML = '<p class="pms-note">Đang quét và phân tích dữ liệu vận hành...</p>';
    }
    try {
        const res = await fetch('/api/ai/monitor' + (forceRefresh ? '?refresh=1' : ''), {
            credentials: 'same-origin',
            cache: 'no-store'
        });
        if (reqId !== aiMonitorRequestId) return;
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Không thể tải phân tích AI Giám sát.');
        renderAiMonitorCard(data);
    } catch (err) {
        if (reqId !== aiMonitorRequestId) return;
        bodyEl.innerHTML = `<p class="pms-error">${esc(err.message)}</p>`;
    }
}
window.loadAiMonitor = loadAiMonitor;

async function loadAiNightAuditBrief() {
    const box = document.getElementById('ai-audit-brief-box');
    if (!box) return;
    const targetDate = reportLookupDate || document.getElementById('report-lookup-date')?.value || '';
    box.innerHTML = '<div class="ai-brief-box"><p class="pms-note" style="margin:0;">Đang tạo báo cáo tóm tắt điều hành Night Audit...</p></div>';
    try {
        const res = await fetch('/api/ai/night-audit-brief', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ date: targetDate })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Không thể tạo tóm tắt điều hành AI.');
        if (!data.available) {
            box.innerHTML = `<div class="ai-brief-box"><p class="pms-note" style="margin:0;">${esc(data.message || 'Chưa có kỳ khóa sổ.')}</p></div>`;
            return;
        }
        const badgeText = data.engine === 'gemini'
            ? `Gemini AI (${data.model || 'flash'})`
            : data.geminiConfigured
                ? `Dự phòng cục bộ (${data.fallbackReason || 'Gemini tạm gián đoạn'})`
                : 'Rule Engine (chưa gắn GEMINI_API_KEY)';
        box.innerHTML = `
            <div class="ai-brief-box">
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
                    <strong style="font-size:15px;color:#1f332b;">${esc(data.headline)}</strong>
                    <span class="ai-badge ${data.engine === 'gemini' ? 'is-safe' : 'is-attention'}">${esc(badgeText)}</span>
                </div>
                <p style="font-size:13px;color:#222c28;margin:0 0 8px;line-height:1.55;">${esc(data.summary)}</p>
                <div class="ai-brief-grid">
                    <div class="ai-brief-col">
                        <h5>Điểm nổi bật KPI</h5>
                        <ul>${(data.highlights || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                    </div>
                    <div class="ai-brief-col">
                        <h5>Rủi ro &amp; Lưu ý</h5>
                        <ul>${(data.risks || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                    </div>
                    <div class="ai-brief-col">
                        <h5>Hành động ca kế tiếp</h5>
                        <ul>${(data.nextDayActions || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                    </div>
                </div>
            </div>`;
    } catch (err) {
        box.innerHTML = `<div class="ai-brief-box"><p class="pms-error" style="margin:0;">${esc(err.message)}</p></div>`;
    }
}

document.addEventListener('input', e => {
    if (e.target.id === 'nfc-verify-cred') nfcReaderState.cred = e.target.value;
});

document.addEventListener('change', async e => {
    if (e.target.id === 'nfc-verify-room') {
        nfcReaderState.room = e.target.value;
        return;
    }
    if (e.target.id === 'nfc-ios-camera-input') {
        const file = e.target.files?.[0];
        if (!file) return;
        const resBox = document.getElementById('nfc-verify-result');
        const showStatus = (cls, msg) => {
            if (!resBox) return;
            resBox.hidden = false;
            resBox.className = cls;
            resBox.textContent = msg;
        };
        showStatus('ai-summary-box', 'Đang đọc số CCCD từ ảnh chụp...');
        try {
            const processed = await readImageAsJpeg(file, 1280);
            let extractedId = await detectCccdFromQr(processed.imgEl);
            if (!extractedId) {
                const ocrRes = await fetch('/api/ai/ocr-id', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        imageBase64: processed.imageBase64,
                        mimeType: processed.mimeType,
                        fileName: processed.fileName
                    })
                });
                const ocrData = await ocrRes.json().catch(() => ({}));
                if (!ocrRes.ok) throw new Error(ocrData.error || 'Không thể đọc số CCCD từ ảnh.');
                extractedId = String(ocrData.idNumber || '').trim();
            }
            if (!extractedId) {
                throw new Error('Không nhận diện được số CCCD rõ ràng. Vui lòng chụp lại rõ góc có mã QR hoặc nhập tay.');
            }
            nfcReaderState.cred = extractedId;
            const credEl = document.getElementById('nfc-verify-cred');
            if (credEl) credEl.value = extractedId;
            document.getElementById('btn-nfc-verify')?.click();
        } catch (err) {
            showStatus('nfc-result-deny', err.message || 'Lỗi đọc CCCD bằng Camera.');
        } finally {
            e.target.value = '';
        }
    }
});

document.addEventListener('click', async e => {
    const fillBtn = e.target.closest('[data-nfc-fill-cred]');
    if (fillBtn) {
        nfcReaderState.room = fillBtn.dataset.nfcFillRoom || '';
        nfcReaderState.cred = fillBtn.dataset.nfcFillCred || '';
        const roomEl = document.getElementById('nfc-verify-room');
        const credEl = document.getElementById('nfc-verify-cred');
        if (roomEl) roomEl.value = nfcReaderState.room;
        if (credEl) credEl.value = nfcReaderState.cred;
        return;
    }
    const copyBtn = e.target.closest('[data-nfc-copy-cred]');
    if (copyBtn) {
        const room = copyBtn.dataset.nfcCopyRoom || '';
        const cred = copyBtn.dataset.nfcCopyCred || '';
        const url = buildNfcTapUrl(room, cred, true);
        const copied = await copyTextSafe(url);
        const resBox = document.getElementById('nfc-verify-result');
        if (resBox) {
            resBox.hidden = false;
            resBox.className = copied ? 'nfc-result-ok' : 'ai-summary-box';
            resBox.textContent = copied
                ? `Đã sao chép liên kết khóa phòng ${room}.`
                : `Liên kết khóa phòng ${room}: ${url}`;
        }
        return;
    }
    const writeBtn = e.target.closest('[data-nfc-write-cred]');
    if (writeBtn) {
        const resBox = document.getElementById('nfc-verify-result');
        const iosNfc = getNativeIosNfc();
        if (!iosNfc && !hasWebNfc) return;
        const room = writeBtn.dataset.nfcWriteRoom || '';
        const cred = writeBtn.dataset.nfcWriteCred || '';
        const url = buildNfcTapUrl(room, cred, true);
        try {
            if (iosNfc && typeof iosNfc.writeNdefUrl === 'function') {
                if (resBox) {
                    resBox.hidden = false;
                    resBox.className = 'ai-summary-box';
                    resBox.textContent = `Áp sát thẻ NFC trắng vào đỉnh điện thoại để ghi khóa phòng ${room}...`;
                }
                await iosNfc.writeNdefUrl({ url, message: `Áp sát thẻ NFC vào đỉnh điện thoại để ghi khóa phòng ${room}` });
                if (resBox) {
                    resBox.hidden = false;
                    resBox.className = 'nfc-result-ok';
                    resBox.textContent = `Đã ghi khóa phòng ${room} lên thẻ NFC thành công.`;
                }
                return;
            }
            if (resBox) {
                resBox.hidden = false;
                resBox.className = 'ai-summary-box';
                resBox.textContent = `Áp sát thẻ NFC trắng vào mặt lưng điện thoại để ghi khóa phòng ${room}...`;
            }
            const writer = new NDEFReader();
            await writer.write({ records: [{ recordType: 'url', data: url }] });
            if (resBox) {
                resBox.hidden = false;
                resBox.className = 'nfc-result-ok';
                resBox.textContent = `Đã ghi khóa phòng ${room} lên thẻ NFC thành công.`;
            }
        } catch (err) {
            if (resBox) {
                resBox.hidden = false;
                resBox.className = 'nfc-result-deny';
                resBox.textContent = err?.message || 'Không thể ghi thẻ NFC. Vui lòng dùng thẻ trắng chưa khóa ghi.';
            }
        }
        return;
    }
    if (e.target.closest('#btn-nfc-ios-guide')) {
        nfcReaderState.showIosGuide = !nfcReaderState.showIosGuide;
        const guideBox = document.getElementById('nfc-ios-guide-box');
        if (guideBox) guideBox.hidden = !nfcReaderState.showIosGuide;
        return;
    }
    if (e.target.closest('#btn-nfc-ios-camera')) {
        document.getElementById('nfc-ios-camera-input')?.click();
        return;
    }
    if (e.target.closest('#btn-nfc-scan-reader')) {
        const resBox = document.getElementById('nfc-verify-result');
        const iosNfc = getNativeIosNfc();
        if (iosNfc) {
            try {
                const room = document.getElementById('nfc-verify-room')?.value || nfcReaderState.room || '';
                if (resBox) {
                    resBox.hidden = false;
                    resBox.className = 'ai-summary-box';
                    resBox.textContent = 'Áp sát thẻ CCCD hoặc thẻ phòng NFC vào đỉnh điện thoại...';
                }
                const tag = await iosNfc.scanTag({
                    message: room
                        ? `Áp sát thẻ CCCD hoặc thẻ phòng NFC vào đỉnh điện thoại để mở phòng ${room}`
                        : 'Áp sát thẻ CCCD hoặc thẻ phòng NFC vào đỉnh điện thoại'
                });
                const credVal = String(tag?.credential || tag?.uid || '').trim();
                if (!credVal) throw new Error('Không đọc được mã định danh từ thẻ NFC.');
                nfcReaderState.cred = credVal;
                const credEl = document.getElementById('nfc-verify-cred');
                if (credEl) credEl.value = credVal;
                document.getElementById('btn-nfc-verify')?.click();
            } catch (err) {
                if (resBox) {
                    resBox.hidden = false;
                    resBox.className = 'nfc-result-deny';
                    resBox.textContent = err?.message || 'Không thể đọc thẻ NFC.';
                }
            }
            return;
        }
        if (!hasWebNfc) {
            nfcReaderState.showIosGuide = true;
            const guideBox = document.getElementById('nfc-ios-guide-box');
            if (guideBox) guideBox.hidden = false;
            return;
        }
        try {
            if (nfcReaderAbort) nfcReaderAbort.abort();
            nfcReaderAbort = new AbortController();
            if (resBox) {
                resBox.hidden = false;
                resBox.className = 'ai-summary-box';
                resBox.textContent = 'Áp sát thẻ CCCD hoặc thẻ phòng vào mặt lưng điện thoại...';
            }
            const reader = new NDEFReader();
            await reader.scan({ signal: nfcReaderAbort.signal });
            reader.onreading = ev => {
                const uid = String(ev.serialNumber || '').trim();
                const credEl = document.getElementById('nfc-verify-cred');
                if (credEl && uid) {
                    nfcReaderState.cred = uid;
                    credEl.value = uid;
                    document.getElementById('btn-nfc-verify')?.click();
                }
            };
            reader.onreadingerror = ev => {
                const uid = String(ev?.serialNumber || '').trim();
                const credEl = document.getElementById('nfc-verify-cred');
                if (credEl && uid) {
                    nfcReaderState.cred = uid;
                    credEl.value = uid;
                    document.getElementById('btn-nfc-verify')?.click();
                    return;
                }
                if (resBox) {
                    resBox.hidden = false;
                    resBox.className = 'nfc-result-deny';
                    resBox.textContent = 'Không đọc được thẻ trực tiếp. Vui lòng bấm "Nạp thẻ" hoặc nhập mã khóa / số CCCD để kiểm tra.';
                }
            };
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            if (resBox) {
                resBox.hidden = false;
                resBox.className = 'nfc-result-deny';
                resBox.textContent = 'Không thể khởi động đầu đọc NFC. Vui lòng kiểm tra quyền NFC trên thiết bị.';
            }
        }
        return;
    }
    const verifyBtn = e.target.closest('#btn-nfc-verify');
    if (verifyBtn) {
        const room = document.getElementById('nfc-verify-room')?.value || '';
        const credential = document.getElementById('nfc-verify-cred')?.value.trim() || '';
        nfcReaderState.room = room;
        nfcReaderState.cred = credential;
        const resBox = document.getElementById('nfc-verify-result');
        if (!resBox) return;
        const btn = verifyBtn;
        btn.disabled = true;
        try {
            const res = await fetch('/api/nfc/verify', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ room, credential })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Lỗi xác thực đầu đọc NFC.');
            resBox.hidden = false;
            resBox.className = data.granted ? 'nfc-result-ok' : 'nfc-result-deny';
            resBox.textContent = data.message || '';
            if (window.SSASync?.refresh) await window.SSASync.refresh(false);
            renderOperations();
            const refreshedBox = document.getElementById('nfc-verify-result');
            if (refreshedBox) {
                refreshedBox.hidden = false;
                refreshedBox.className = data.granted ? 'nfc-result-ok' : 'nfc-result-deny';
                refreshedBox.textContent = data.message || '';
            }
            if (!data.granted && typeof window.loadAiMonitor === 'function') {
                window.loadAiMonitor(true);
            }
        } catch (err) {
            resBox.hidden = false;
            resBox.className = 'nfc-result-deny';
            resBox.textContent = err.message;
        } finally {
            btn.disabled = false;
        }
        return;
    }
    if (e.target.id === 'btn-refresh-ai-monitor') {
        loadAiMonitor(true);
        return;
    }
    if (e.target.id === 'btn-lookup-report') {
        const input = document.getElementById('report-lookup-date');
        if (input?.value) {
            reportLookupDate = input.value;
            const box = document.getElementById('daily-report-result');
            if (box) box.innerHTML = renderDailyReportCard(reportLookupDate);
        }
        return;
    }
    const group = e.target.closest('[data-group]');
    if (group) {
        operationTab = group.dataset.group;
        renderOperations();
        return;
    }
    const button = e.target.closest('[data-action]');
    if (!button) return;
    try {
        if (button.dataset.action === 'open-stay') {
            operationTab = 'stay';
            chuyenTab('operations');
        } else {
            pmsAction(button.dataset.action, button.dataset.id);
        }
    } catch (error) {
        alert(error.message);
    }
});

window.addEventListener('DOMContentLoaded', () => {
    try {
        pms.recover();
    } catch (e) {
        alert(e.message);
        return;
    }
    document.getElementById('sidebar-menu').insertAdjacentHTML('beforeend', '<button id="btn-operations" class="role-all w-full text-left p-3 sidebar-btn text-white" onclick="chuyenTab(\'operations\')">Nghiệp vụ PMS</button>');
    document.getElementById('tab-customers').insertAdjacentHTML('afterend', '<div id="tab-operations" class="hidden"></div>');
    document.body.insertAdjacentHTML('beforeend', '<dialog id="pms-dialog" class="pms-modal"></dialog>');
    const loginCard = document.querySelector('#login-screen>div');
    if (loginCard) {
        loginCard.style.maxHeight = '95vh';
        loginCard.style.overflowY = 'auto';
    }

    // Tự động xử lý liên kết chạm thẻ NFC trên iPhone (NDEF URL / iOS Shortcuts) sau khi xác thực nhân viên
    try {
        const rawPending = sessionStorage.getItem('SSA_PendingNfcTap');
        if (rawPending && currentStaff && canUseNfc()) {
            sessionStorage.removeItem('SSA_PendingNfcTap');
            const tap = JSON.parse(rawPending);
            const cred = String(tap?.cred || '').trim();
            if (cred) {
                let targetRoom = String(tap?.room || '').trim().toUpperCase();
                if (!targetRoom) {
                    const d = pms.load();
                    const lower = cred.toLowerCase();
                    const matched = d.bookings.find(b => b.TrangThai === HotelPMS.S.staying && [
                        b.NfcCard?.token, b.NfcCard?.uid, b.QuyenMoPhong, b.NfcCard?.active ? b.GiayTo : ''
                    ].filter(Boolean).some(v => String(v).trim().toLowerCase() === lower));
                    targetRoom = matched?.MaPhong || d.rooms[0]?.MaPhong || '';
                }
                nfcReaderState.room = targetRoom;
                nfcReaderState.cred = cred;
                operationTab = 'nfc';
                chuyenTab('operations');
                if (tap?.auto) {
                    setTimeout(() => document.getElementById('btn-nfc-verify')?.click(), 80);
                }
            }
        }
    } catch {}
});

window.addEventListener('storage', e => {
    if (currentStaff && !document.getElementById('pms-dialog')?.open && ['Phong', 'PhieuDatPhong', 'KhachHang', 'SSA_Workflows_v1', 'SuCoKyThuat'].includes(e.key)) {
        refreshPms();
    }
});
