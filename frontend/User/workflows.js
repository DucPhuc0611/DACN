const guestPms = HotelPMS.create(localStorage);
async function guestWrite(run) {
    const execute = async () => {
        if (window.SSASync?.serverMode && typeof window.SSASync.refresh === 'function') {
            await window.SSASync.refresh(false);
            if (!docDuLieu('CurrentUser', null)) {
                if (typeof checkLoginStatus === 'function') checkLoginStatus();
                moModal('login-modal');
                throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.');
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

const DEFAULT_DAILY_LIMITS = { LP_KING: 10, LP_TWIN: 8, LP_SUITE: 5 };

const DEFAULT_PROMOTIONS = [
    {
        id: 'KM-SEED-1',
        code: 'SSA15',
        title: 'Đặt sớm trực tuyến',
        description: 'Giảm 15% cho Phòng Tiêu Chuẩn King (giới hạn 10 suất mỗi ngày).',
        type: 'LP_KING',
        start: '2026-01-01',
        end: '2027-12-31',
        percent: 15,
        dailyLimit: 10,
        usedByDate: {},
        status: 'Đã duyệt',
        createdBy: 'truongca',
        approvedBy: 'NV01'
    },
    {
        id: 'KM-SEED-2',
        code: 'TWIN10',
        title: 'Ưu đãi nhóm bạn & gia đình',
        description: 'Giảm 10% cho Phòng Cao Cấp Twin (giới hạn 8 suất mỗi ngày).',
        type: 'LP_TWIN',
        start: '2026-01-01',
        end: '2027-12-31',
        percent: 10,
        dailyLimit: 8,
        usedByDate: {},
        status: 'Đã duyệt',
        createdBy: 'truongca',
        approvedBy: 'NV01'
    },
    {
        id: 'KM-SEED-3',
        code: 'SUITE12',
        title: 'Nghỉ dưỡng hạng Suite',
        description: 'Giảm 12% cho SSA Executive Suite (giới hạn 5 suất mỗi ngày).',
        type: 'LP_SUITE',
        start: '2026-01-01',
        end: '2027-12-31',
        percent: 12,
        dailyLimit: 5,
        usedByDate: {},
        status: 'Đã duyệt',
        createdBy: 'truongca',
        approvedBy: 'NV01'
    }
];

const USER_VOUCHER_KEY = 'SSA_UserVouchers_v1';
window.maKhuyenMaiDangChon = null;
window.maVoucherChoDangNhap = null;

function layNgayKinhDoanhHienTai() {
    try {
        return guestPms.load().extra.businessDate || guestPms.today();
    } catch {
        return guestPms.today();
    }
}

function docKhoVoucherTaiKhoan() {
    try {
        const raw = JSON.parse(localStorage.getItem(USER_VOUCHER_KEY) || '{}');
        return raw && typeof raw === 'object' ? raw : {};
    } catch {
        return {};
    }
}

function luuKhoVoucherTaiKhoan(store) {
    try {
        localStorage.setItem(USER_VOUCHER_KEY, JSON.stringify(store));
    } catch {}
}

function layDanhSachVoucherCuaTaiKhoan(user = docDuLieu('CurrentUser', null)) {
    if (!user || !user.MaKH) return [];
    const today = layNgayKinhDoanhHienTai();
    const store = docKhoVoucherTaiKhoan();
    const codes = Array.isArray(store[user.MaKH]?.[today]) ? store[user.MaKH][today] : [];
    if (!codes.length) return [];
    const activePromos = layDanhSachKhuyenMaiHieuLuc();
    return codes
        .map(code => activePromos.find(p => p.code === code))
        .filter(p => p && !layThongTinSuatVoucher(p).exhausted);
}

function taiKhoanDaGiatVoucher(code, user = docDuLieu('CurrentUser', null)) {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return false;
    return layDanhSachVoucherCuaTaiKhoan(user).some(p => p.code === clean);
}

function luuVoucherChoTaiKhoan(code, user = docDuLieu('CurrentUser', null)) {
    if (!user || !user.MaKH || !code) return;
    const today = layNgayKinhDoanhHienTai();
    const clean = String(code).trim().toUpperCase();
    const store = docKhoVoucherTaiKhoan();
    store[user.MaKH] ||= {};
    const list = Array.isArray(store[user.MaKH][today]) ? store[user.MaKH][today] : [];
    if (!list.includes(clean)) list.push(clean);
    store[user.MaKH][today] = list;
    luuKhoVoucherTaiKhoan(store);
}

function xoaVoucherKhoiTaiKhoan(code, user = docDuLieu('CurrentUser', null)) {
    if (!user || !user.MaKH || !code) return;
    const today = layNgayKinhDoanhHienTai();
    const clean = String(code).trim().toUpperCase();
    const store = docKhoVoucherTaiKhoan();
    const list = Array.isArray(store[user.MaKH]?.[today]) ? store[user.MaKH][today] : [];
    store[user.MaKH] ||= {};
    store[user.MaKH][today] = list.filter(c => c !== clean);
    luuKhoVoucherTaiKhoan(store);
}

function kiemTraQuyenDungVoucherTheoTaiKhoan(promoCode, user = docDuLieu('CurrentUser', null)) {
    const clean = String(promoCode || '').trim().toUpperCase();
    if (!clean) return;
    const promo = layDanhSachKhuyenMaiHieuLuc().find(p => p.code === clean);
    if (promo && Number(promo.dailyLimit || 0) > 0 && !taiKhoanDaGiatVoucher(clean, user)) {
        throw new Error(`Tài khoản của bạn chưa giật voucher "${clean}". Hãy bấm "Giật ngay" trên thanh Flash Deal để nhận mã trước khi đặt.`);
    }
}

function damBaoKhuyenMaiMacDinh() {
    try {
        const d = guestPms.load();
        let changed = false;
        if (!Array.isArray(d.extra.promotions) || d.extra.promotions.length === 0) {
            d.extra.promotions = DEFAULT_PROMOTIONS.map(p => ({ ...p, usedByDate: {} }));
            changed = true;
        } else {
            d.extra.promotions.forEach(p => {
                if (!Number(p.dailyLimit)) {
                    p.dailyLimit = DEFAULT_DAILY_LIMITS[p.type] || 8;
                    changed = true;
                }
                if (!p.usedByDate || typeof p.usedByDate !== 'object') {
                    p.usedByDate = {};
                    changed = true;
                }
            });
        }
        if (changed) {
            localStorage.setItem('SSA_Workflows_v1', JSON.stringify(d.extra));
        }
    } catch {}
}

function layDanhSachKhuyenMaiHieuLuc() {
    try {
        const d = guestPms.load();
        const today = d.extra.businessDate || guestPms.today();
        return (d.extra.promotions || []).filter(p => p.status === 'Đã duyệt' && p.end >= today);
    } catch {
        return [];
    }
}

function layThongTinSuatVoucher(promo) {
    if (!promo) return { limit: 0, used: 0, remaining: null, exhausted: false };
    try {
        return guestPms.promoQuota(promo.code);
    } catch {
        const limit = Number(promo.dailyLimit || DEFAULT_DAILY_LIMITS[promo.type] || 8);
        return { limit, used: 0, remaining: limit, exhausted: false };
    }
}

function capNhatDemNguocVoucher() {
    const el = document.getElementById('voucher-countdown');
    if (!el) return;
    const now = new Date();
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const diffSec = Math.max(0, Math.floor((endOfDay - now) / 1000));
    const hh = String(Math.floor(diffSec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
    const ss = String(diffSec % 60).padStart(2, '0');
    el.textContent = `5–10 suất/ngày · Làm mới sau ${hh}:${mm}:${ss}`;
}

function statusBadgeStyle(status) {
    if (status === HotelPMS.S.staying) return 'background:#edf6f1;color:#1d6342;border:1px solid #c2decb;';
    if (status === HotelPMS.S.pending) return 'background:#faf4e4;color:#8b6d43;border:1px solid #dfcfb6;';
    if (status === HotelPMS.S.closed) return 'background:#f2f2ef;color:#4a534f;border:1px solid #d5d4cd;';
    return 'background:#fdf2f1;color:#9c2b23;border:1px solid #e4c1be;';
}

function capNhatThanhKhuyenMaiDangChon() {
    const bar = document.getElementById('active-promo-bar');
    const txt = document.getElementById('active-promo-text');
    if (!bar || !txt) return;
    const user = docDuLieu('CurrentUser', null);
    if (!user) {
        window.maKhuyenMaiDangChon = null;
        bar.hidden = true;
        return;
    }
    const owned = layDanhSachVoucherCuaTaiKhoan(user);
    if (!owned.length) {
        window.maKhuyenMaiDangChon = null;
        bar.hidden = true;
        return;
    }
    let p = window.maKhuyenMaiDangChon && owned.find(x => x.code === window.maKhuyenMaiDangChon.code);
    if (!p) {
        p = owned[owned.length - 1];
        window.maKhuyenMaiDangChon = p;
    }
    const q = layThongTinSuatVoucher(p);
    const roomName = timLoaiPhong(p.type)?.TenLoai || p.type;
    const quotaNote = q.limit > 0 ? ` · Còn ${q.remaining}/${q.limit} suất hôm nay` : '';
    const extraNote = owned.length > 1 ? ` (tài khoản đang giữ ${owned.length} voucher)` : '';
    txt.textContent = `Đã giật voucher ${p.code} (giảm ${p.percent}% cho ${roomName}${quotaNote})${extraNote}. Đặt phòng ngay để chốt ưu đãi trước khi hết suất!`;
    bar.hidden = false;
}

function renderHeroPromotions() {
    const track = document.getElementById('hero-promo-list');
    const badge = document.getElementById('hero-promo-count');
    if (!track) return;

    const promos = layDanhSachKhuyenMaiHieuLuc();
    if (!promos.length) {
        if (badge) {
            badge.textContent = 'Đang cập nhật';
            badge.classList.remove('is-empty');
        }
        track.style.animation = 'none';
        track.innerHTML = '<div class="voucher-empty-banner">Hiện chưa có voucher khuyến mãi mới trong ngày. Giá phòng tiêu chuẩn đã bao gồm nhận phòng linh hoạt và hủy miễn phí trước 24 giờ.</div>';
        return;
    }

    const currentUser = docDuLieu('CurrentUser', null);
    const isLoggedIn = Boolean(currentUser);
    let totalRemaining = 0;
    const cardsHtml = promos.map(p => {
        const roomName = timLoaiPhong(p.type)?.TenLoai || p.type;
        const q = layThongTinSuatVoucher(p);
        const limit = q.limit > 0 ? q.limit : (DEFAULT_DAILY_LIMITS[p.type] || 8);
        const remaining = q.remaining !== null ? q.remaining : limit;
        totalRemaining += remaining;
        const pctLeft = limit > 0 ? Math.max(0, Math.min(100, Math.round((remaining / limit) * 100))) : 100;
        const isSoldOut = remaining <= 0;
        const isLow = !isSoldOut && remaining <= 3;
        const selected = isLoggedIn && !isSoldOut && taiKhoanDaGiatVoucher(p.code, currentUser);
        const quotaLabel = isSoldOut
            ? `Hết suất (0/${limit})`
            : isLow
                ? `Sắp hết! Còn ${remaining}/${limit} suất`
                : `Còn ${remaining}/${limit} suất hôm nay`;
        const stubTag = isSoldOut ? 'HẾT' : (isLow ? 'SẮP HẾT' : 'FLASH');
        const btnText = isSoldOut ? 'Hết suất' : (selected ? 'Đã giật ✓' : 'Giật ngay');

        return `
        <article class="voucher-pill ${selected ? 'is-selected' : ''} ${isLow ? 'is-low' : ''} ${isSoldOut ? 'is-soldout' : ''}">
            <div class="voucher-pill-discount"><span>-${Number(p.percent)}%</span><small>${stubTag}</small></div>
            <div class="voucher-pill-body">
                <div class="voucher-pill-top">
                    <strong>${escapeHTML(roomName)}</strong>
                    <span class="voucher-pill-code">${escapeHTML(p.code)}</span>
                </div>
                <div class="voucher-pill-quota">
                    <strong>${escapeHTML(quotaLabel)}</strong>
                    <span class="voucher-quota-bar" aria-hidden="true"><span class="voucher-quota-fill" style="width:${pctLeft}%"></span></span>
                </div>
            </div>
            <button type="button" class="voucher-catch-btn" data-select-promo="${escapeHTML(p.code)}" ${isSoldOut ? 'disabled' : ''}>
                ${btnText}
            </button>
        </article>`;
    }).join('');

    if (badge) {
        badge.textContent = totalRemaining > 0 ? `Còn ${totalRemaining} suất` : 'Hết suất hôm nay';
        badge.classList.toggle('is-empty', totalRemaining <= 0);
    }

    // Lặp nhóm voucher 2 lần bằng .voucher-marquee-group để CSS translateX(-50%) chạy vòng liền mạch không bị giật
    const repeatCount = promos.length === 1 ? 3 : (promos.length === 2 ? 2 : 1);
    const groupHtml = `<div class="voucher-marquee-group">${cardsHtml.repeat(repeatCount)}</div>`;
    track.style.animation = '';
    track.innerHTML = groupHtml + groupHtml.replace('<div class="voucher-marquee-group">', '<div class="voucher-marquee-group" aria-hidden="true">');
}

function renderGuestServices() {
    const box = document.getElementById('guest-menu-list');
    if (!box) return;
    const menu = guestPms.load().extra.menu || [];
    if (!menu.length) {
        box.innerHTML = '<p class="text-sm text-gray-500">Danh mục dịch vụ đang được cập nhật.</p>';
        return;
    }
    box.innerHTML = menu.map(item => {
        const groupLabel = item.kind === 'minibar' ? 'Minibar tại phòng' : 'Nhà hàng & dịch vụ';
        return `<article class="guest-menu-card">
            <div>
                <span class="eyebrow">${escapeHTML(groupLabel)}</span>
                <h3>${escapeHTML(item.name)}</h3>
            </div>
            <p class="guest-menu-price">${formatTien(item.price)} <span>/ lượt</span></p>
        </article>`;
    }).join('');
}

function hienThiXacNhanDatPhong(ids) {
    const d = guestPms.load();
    const created = ids.map(id => d.bookings.find(b => b.MaPDP === id)).filter(Boolean);
    const dialog = document.getElementById('guest-request-dialog');
    if (!dialog || !created.length) return;
    const total = created.reduce((s, b) => s + guestPms.bill(b.MaPDP).total, 0);
    const first = created[0];
    const typeName = d.types.find(t => t.MaLoaiPhong === first.MaLoaiPhong)?.TenLoai || first.MaLoaiPhong;
    dialog.innerHTML = `
        <h2>Đặt phòng thành công</h2>
        <p class="pms-note">Phòng đã được giữ chỗ ở trạng thái <strong>${escapeHTML(first.TrangThai)}</strong>. Bạn thanh toán trực tiếp tại quầy lễ tân khi nhận phòng.</p>
        <div class="pms-panel" style="margin:12px 0;font-size:14px;">
            <p><strong>Mã phiếu:</strong> ${escapeHTML(ids.join(', '))}</p>
            <p><strong>Hạng phòng:</strong> ${escapeHTML(typeName)} (${created.length} phòng: ${escapeHTML(created.map(x => x.MaPhong).join(', '))})</p>
            <p><strong>Lịch lưu trú:</strong> ${escapeHTML(first.NgayNhanDuKien)} → ${escapeHTML(first.NgayTraDuKien)} (${first.SoDem} đêm)</p>
            ${first.MaKhuyenMai ? `<p><strong>Mã ưu đãi:</strong> ${escapeHTML(first.MaKhuyenMai)}</p>` : ''}
            <p><strong>Tổng tạm tính:</strong> ${formatTien(total)} · <strong>Cọc đã thu:</strong> ${formatTien(0)}</p>
        </div>
        <div class="pms-actions">
            <button type="button" class="pms-btn primary" id="confirm-open-profile">Xem hồ sơ &amp; lịch sử</button>
            <button type="button" class="pms-btn" id="confirm-close">Đóng</button>
        </div>`;
    dialog.querySelector('#confirm-close').onclick = () => dialog.close();
    dialog.querySelector('#confirm-open-profile').onclick = () => {
        dialog.close();
        moModal('profile-modal');
    };
    if (!dialog.open) dialog.showModal();
}

function moFormDatBanSpa() {
    const user = docDuLieu('CurrentUser', null);
    if (!user) {
        hienThongBao('Vui lòng đăng nhập để đặt bàn nhà hàng hoặc lịch Spa.');
        moModal('login-modal');
        return;
    }
    const d = guestPms.load();
    const activeBookings = d.bookings.filter(b => b.MaKH === user.MaKH && [HotelPMS.S.pending, HotelPMS.S.staying].includes(b.TrangThai));
    const dialog = document.getElementById('guest-request-dialog');
    if (!activeBookings.length) {
        dialog.innerHTML = `<h2>Đặt bàn / suất hẹn Spa</h2>
            <p class="pms-note">Bạn cần có ít nhất một lượt lưu trú đang hoạt động (Chờ nhận phòng hoặc Đã nhận phòng) để liên kết phiếu đặt bàn / Spa với hồ sơ khách hàng.</p>
            <div class="pms-actions"><button type="button" class="pms-btn primary" id="svc-go-book">Chọn phòng ngay</button><button type="button" class="pms-btn" id="svc-close">Đóng</button></div>`;
        dialog.querySelector('#svc-close').onclick = () => dialog.close();
        dialog.querySelector('#svc-go-book').onclick = () => {
            dialog.close();
            document.getElementById('booking')?.scrollIntoView({ behavior: 'auto' });
        };
        dialog.showModal();
        return;
    }
    const todayDate = d.extra.businessDate || guestPms.today();
    dialog.innerHTML = `<h2>Đặt bàn nhà hàng / Suất hẹn Spa</h2>
        <p class="pms-note">Yêu cầu đặt chỗ sẽ được chuyển trực tiếp tới bộ phận phục vụ để giữ bàn hoặc lịch Spa cho phòng của bạn.</p>
        <form class="pms-form">
            <label>Lượt lưu trú áp dụng
                <select name="booking" required>${activeBookings.map(b => `<option value="${escapeHTML(b.MaPDP)}">${escapeHTML(b.MaPhong + ' · ' + b.MaPDP + ' (' + b.TrangThai + ')')}</option>`).join('')}</select>
            </label>
            <label>Loại dịch vụ
                <select name="area" required><option value="Đặt bàn Nhà hàng">Đặt bàn Nhà hàng</option><option value="Đặt suất hẹn Spa">Đặt suất hẹn Spa</option><option value="Phục vụ tại phòng (Room Service)">Phục vụ tại phòng (Room Service)</option></select>
            </label>
            <label>Ngày &amp; giờ dự kiến<input name="time" type="datetime-local" required value="${escapeHTML(todayDate + 'T19:00')}"></label>
            <label>Số lượng khách<input name="guests" type="number" min="1" max="20" value="2" required></label>
            <label>Ghi chú món ăn / yêu cầu riêng<textarea name="note" required maxlength="1000" placeholder="Ví dụ: bàn gần cửa sổ, không dùng hải sản, massage thư giãn 60 phút..."></textarea></label>
            <p role="alert" class="pms-error" hidden></p>
            <div class="pms-actions"><button type="submit" class="pms-btn primary">Gửi yêu cầu giữ chỗ</button><button type="button" class="pms-btn" id="svc-cancel">Đóng</button></div>
        </form>`;
    dialog.querySelector('#svc-cancel').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = async ev => {
        ev.preventDefault();
        const btn = ev.submitter || ev.target?.querySelector('button[type=submit]');
        if (btn) btn.disabled = true;
        try {
            const f = Object.fromEntries(new FormData(ev.target));
            const summary = `[${f.area}] Thời gian: ${f.time.replace('T', ' ')} · ${f.guests} khách · ${f.note.trim()}`;
            await guestWrite(() => guestPms.request(user, f.booking, 'Dịch vụ', summary));
            dialog.close();
            taiDuLieuProfile();
            hienThongBao('Đã gửi yêu cầu giữ chỗ dịch vụ tới lễ tân.');
            moModal('profile-modal');
        } catch (err) {
            const box = ev.target.querySelector('[role=alert]');
            box.hidden = false;
            box.textContent = err.message;
        } finally {
            if (btn) btn.disabled = false;
        }
    };
    dialog.showModal();
}

function renderBookingPromoChips(maLoaiPhong) {
    const wrap = document.getElementById('booking-promo-suggestions');
    const promoInput = document.getElementById('bk-promo');
    if (!wrap || !promoInput) return;

    const currentCode = promoInput.value.trim().toUpperCase();
    const user = docDuLieu('CurrentUser', null);
    const ownedPromos = layDanhSachVoucherCuaTaiKhoan(user).filter(p => p.type === maLoaiPhong);
    if (!ownedPromos.length) {
        const hasFlash = layDanhSachKhuyenMaiHieuLuc().some(p => p.type === maLoaiPhong && !layThongTinSuatVoucher(p).exhausted);
        wrap.innerHTML = hasFlash
            ? '<span class="text-xs text-gray-500">Tài khoản chưa giật voucher cho hạng phòng này — bấm "Giật ngay" trên thanh Flash Deal để nhận giảm giá.</span>'
            : '';
        return;
    }
    wrap.innerHTML = ownedPromos.map(p => {
        const q = layThongTinSuatVoucher(p);
        const quotaTxt = q.limit > 0 ? (q.exhausted ? ' · Hết suất' : ` · còn ${q.remaining}/${q.limit}`) : '';
        return `
        <button type="button" class="promo-chip ${currentCode === p.code && !q.exhausted ? 'is-active' : ''}" data-pick-booking-promo="${escapeHTML(p.code)}" ${q.exhausted ? 'disabled' : ''}>
            Đã giật: ${escapeHTML(p.code)} (-${Number(p.percent)}%${escapeHTML(quotaTxt)})
        </button>`;
    }).join('');
}

// Dùng chung bộ kiểm tra quỹ phòng với PMS
demPhongTrongKhoangNgay = (type, a, b) => docDuLieu('Phong').filter(r => r.MaLoaiPhong === type && guestPms.available(r.MaPhong, a, b)).length;
timNhieuPhongTrong = (type, a, b, n) => docDuLieu('Phong').filter(r => r.MaLoaiPhong === type && guestPms.available(r.MaPhong, a, b)).slice(0, n);

const originalPrepareBooking = chuanBiDatPhong;
chuanBiDatPhong = function (type) {
    const promoInput = document.getElementById('bk-promo');
    const user = docDuLieu('CurrentUser', null);
    if (promoInput) {
        const ownedForType = layDanhSachVoucherCuaTaiKhoan(user).filter(p => p.type === type);
        const chosen = window.maKhuyenMaiDangChon && ownedForType.find(p => p.code === window.maKhuyenMaiDangChon.code);
        promoInput.value = (chosen || ownedForType[0])?.code || '';
    }
    originalPrepareBooking(type);
    if (!docDuLieu('CurrentUser', null)) return;
    const start = document.getElementById('bk-checkin');
    const end = document.getElementById('bk-checkout');
    const date = guestPms.load().extra.businessDate || guestPms.today();
    start.min = date;
    if (start.value < date) {
        start.value = date;
        end.min = HotelPMS.nextDay(date);
        end.value = end.min;
    }
    renderBookingPromoChips(type);
    capNhatTomTatDatPhong();
};

capNhatTomTatDatPhong = function () {
    const type = document.getElementById('booking-room-id').value;
    const start = document.getElementById('bk-checkin').value;
    const end = document.getElementById('bk-checkout').value;
    const qty = document.getElementById('bk-rooms').value;
    const promoCode = document.getElementById('bk-promo').value.trim().toUpperCase();
    const summary = document.getElementById('booking-summary');
    const button = document.querySelector('#booking-form button[type=submit]');
    const promoRow = document.getElementById('summary-promo-row');
    const promoBadge = document.getElementById('summary-promo-badge');

    renderBookingPromoChips(type);

    try {
        const businessDate = guestPms.load().extra.businessDate || guestPms.today();
        if (start && start < businessDate) {
            throw new Error('Ngày nhận phòng không được trước ngày kinh doanh hiện tại.');
        }
        kiemTraQuyenDungVoucherTheoTaiKhoan(promoCode, docDuLieu('CurrentUser', null));
        const count = demPhongTrongKhoangNgay(type, start, end);
        const q = guestPms.quote({ type, start, end, count: qty, promo: promoCode });
        const roomType = timLoaiPhong(type);
        const baseRate = Number(roomType?.GiaTieuChuan || q.rate);

        document.getElementById('summary-nights').textContent = `${q.nights} đêm · ${q.quantity} phòng`;
        document.getElementById('summary-price').textContent = `${formatTien(q.rate)} / đêm`;
        if (promoRow && promoBadge) {
            if (promoCode && q.rate < baseRate) {
                const saved = Math.round((baseRate - q.rate) * q.nights * q.quantity * 100) / 100;
                promoBadge.textContent = `${promoCode} (tiết kiệm ${formatTien(saved)})`;
                promoRow.classList.remove('hidden');
            } else {
                promoRow.classList.add('hidden');
            }
        }
        document.getElementById('summary-total').textContent = q.tax > 0
            ? `${formatTien(q.total)} (gồm thuế ${formatTien(q.tax)})`
            : formatTien(q.total);
        document.getElementById('bk-deposit').value = Math.min(q.total, Math.max(100, Math.round(q.total * 0.2)));
        document.getElementById('bk-rooms-max').value = count;
        document.getElementById('bk-rooms').max = Math.max(1, count);
        summary.classList.remove('hidden');
        button.disabled = q.quantity > count;
        button.title = button.disabled ? 'Không đủ phòng trống trong khoảng ngày đã chọn' : '';
        document.getElementById('booking-validation')?.remove();
    } catch (error) {
        summary.classList.add('hidden');
        button.disabled = true;
        let box = document.getElementById('booking-validation');
        if (!box) {
            box = document.createElement('p');
            box.id = 'booking-validation';
            box.className = 'pms-error';
            summary.after(box);
        }
        box.textContent = error.message;
    }
};

xuLyDatPhong = async function (e) {
    e.preventDefault();
    const user = docDuLieu('CurrentUser', null);
    if (!user) {
        moModal('login-modal');
        return;
    }
    const button = e.submitter || e.target?.querySelector('button[type=submit]');
    if (button) button.disabled = true;
    try {
        const usedPromoCode = document.getElementById('bk-promo').value.trim().toUpperCase();
        kiemTraQuyenDungVoucherTheoTaiKhoan(usedPromoCode, user);
        const ids = await guestWrite(() => guestPms.reserve(user, {
            customer: user.MaKH,
            type: document.getElementById('booking-room-id').value,
            start: document.getElementById('bk-checkin').value,
            end: document.getElementById('bk-checkout').value,
            guests: document.getElementById('bk-guests').value,
            count: document.getElementById('bk-rooms').value,
            note: document.getElementById('bk-note').value,
            promo: usedPromoCode
        }));
        if (usedPromoCode) {
            xoaVoucherKhoiTaiKhoan(usedPromoCode, user);
            if (window.SSASync?.serverMode && typeof window.SSASync.flush === 'function') {
                await window.SSASync.flush().catch(() => {});
            }
            if (window.maKhuyenMaiDangChon?.code === usedPromoCode) {
                window.maKhuyenMaiDangChon = null;
            }
        }
        dongModal('booking-modal');
        document.getElementById('booking-form').reset();
        document.getElementById('booking-summary').classList.add('hidden');
        capNhatThanhKhuyenMaiDangChon();
        renderHeroPromotions();
        if (typeof renderLichThang === 'function') renderLichThang();
        renderRooms();
        taiDuLieuProfile();
        hienThiXacNhanDatPhong(ids);
    } catch (error) {
        hienThongBao(error.message, true);
    } finally {
        if (button) button.disabled = false;
    }
};

taiDuLieuProfile = function () {
    const user = docDuLieu('CurrentUser', null);
    const list = document.getElementById('history-list');
    if (!list) return;
    if (!user) {
        list.innerHTML = '<p class="text-sm text-gray-500">Vui lòng đăng nhập để xem lịch sử lưu trú.</p>';
        return;
    }
    document.getElementById('prof-name').textContent = user.HoTen;
    document.getElementById('prof-phone').textContent = user.SDT;
    document.getElementById('prof-email').textContent = user.Email || 'Chưa cập nhật';

    const d = guestPms.load();
    const bs = d.bookings.filter(b => b.MaKH === user.MaKH).reverse();
    list.innerHTML = bs.map(b => {
        const bill = guestPms.bill(b.MaPDP);
        const active = [HotelPMS.S.pending, HotelPMS.S.staying].includes(b.TrangThai);
        const typeName = d.types.find(t => t.MaLoaiPhong === b.MaLoaiPhong)?.TenLoai || b.MaLoaiPhong;
        const reqs = d.extra.requests.filter(q => q.booking === b.MaPDP);
        const dueLabel = bill.id
            ? 'Đã tất toán'
            : (bill.due > 0 ? 'Cần thu thêm' : (bill.due < 0 ? 'Hoàn cọc dư' : 'Đã cân bằng'));
        const residenceNote = b.TrangThai === HotelPMS.S.staying && b.KhaiBaoTamTru
            ? ` · Tạm trú: ${b.KhaiBaoTamTru.status === 'Đã gửi' ? 'Đã khai báo' : 'Đang xử lý'}`
            : '';
        return `<article class="pms-panel" style="margin-bottom:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHTML(typeName)} · Phòng ${escapeHTML(b.MaPhong)}</strong>
                <span style="font-size:11px;font-weight:600;padding:3px 9px;${statusBadgeStyle(b.TrangThai)}">${escapeHTML(b.TrangThai)}</span>
            </div>
            <p class="pms-note" style="margin-top:6px;">Mã phiếu: ${escapeHTML(b.MaPDP)} · ${escapeHTML(b.NgayNhanDuKien)} → ${escapeHTML(b.NgayTraDuKien)}${b.MaKhuyenMai ? ` · Mã ${escapeHTML(b.MaKhuyenMai)}` : ''}${escapeHTML(residenceNote)}</p>
            <div style="margin:10px 0;padding:10px 12px;background:#ffffff;border:1px solid #dedbd1;font-size:13px;">
                <p>Tiền phòng: <strong>${formatTien(bill.roomTotal)}</strong> · Dịch vụ/điều chỉnh: <strong>${formatTien(bill.service)}</strong> · Thuế (${bill.taxRate}%): <strong>${formatTien(bill.tax)}</strong></p>
                <p style="margin-top:4px;">Tổng chi phí: <strong>${formatTien(bill.total)}</strong> · Cọc đã thu: <strong>${formatTien(bill.deposit)}</strong> · ${dueLabel}: <strong>${formatTien(Math.abs(bill.due))}</strong></p>
                ${bill.id ? `<p class="pms-note" style="margin:4px 0 0;">Hóa đơn tổng: <strong>${escapeHTML(bill.id)}</strong> · ${escapeHTML(bill.payment?.method || 'Đã thanh toán')}${bill.payment?.ref ? ` (${escapeHTML(bill.payment.ref)})` : ''}</p>` : ''}
                ${bill.lines.length ? `<div style="margin-top:6px;border-top:1px dashed #d8d4c8;padding-top:6px;">${bill.lines.map(l => `<p class="pms-note" style="margin:3px 0;">• ${escapeHTML(l.label)}: ${formatTien(l.amount)}</p>`).join('')}</div>` : ''}
            </div>
            ${b.GhiChu ? `<p class="pms-note">Ghi chú: ${escapeHTML(b.GhiChu)}</p>` : ''}
            <div class="pms-actions" style="margin-top:8px;">
                ${active ? `<button class="pms-btn" data-guest-request="${escapeHTML(b.MaPDP)}">Gửi yêu cầu cho lễ tân</button>` : ''}
                ${bill.id ? `<button class="pms-btn primary" data-guest-invoice="${escapeHTML(b.MaPDP)}">Xem / In hóa đơn tổng</button>` : ''}
            </div>
            ${reqs.length ? `<div style="margin-top:10px;border-top:1px solid #e5e2d9;padding-top:8px;"><p class="pms-note" style="margin:0 0 4px;"><strong>Yêu cầu đã gửi:</strong></p>${reqs.map(q => `<p class="pms-note" style="margin:4px 0;">• [${escapeHTML(q.kind)}] ${escapeHTML(q.note)} — <em>${escapeHTML(q.status)}</em>${q.response ? ' · Phản hồi: ' + escapeHTML(q.response) : ''}</p>`).join('')}</div>` : ''}
        </article>`;
    }).join('') || '<p class="text-sm text-gray-500">Bạn chưa có đặt phòng nào.</p>';
};

function hienThiHoaDonKhach(bid) {
    const user = docDuLieu('CurrentUser', null);
    if (!user) return;
    const d = guestPms.load();
    const b = d.bookings.find(x => x.MaPDP === bid && x.MaKH === user.MaKH);
    if (!b) return;
    const inv = guestPms.bill(bid);
    const dialog = document.getElementById('guest-request-dialog');
    if (!dialog) return;
    const dueLabel = inv.due > 0 ? 'Đã thu thêm' : inv.due < 0 ? 'Đã hoàn cọc dư' : 'Cấn trừ đủ từ tiền cọc';
    dialog.innerHTML = `
        <h2>${inv.id ? 'Hóa đơn tổng ' + escapeHTML(inv.id) : 'Chi tiết sổ phòng'}</h2>
        <p class="pms-note">Khách hàng: <strong>${escapeHTML(user.HoTen)}</strong> · Phiếu <strong>${escapeHTML(b.MaPDP)}</strong> · Phòng <strong>${escapeHTML(b.MaPhong)}</strong></p>
        <div class="pms-scroll"><table class="pms-table">
            <thead><tr><th>Nội dung</th><th>Số tiền</th></tr></thead>
            <tbody>
                <tr><td>Tiền phòng (${escapeHTML(b.NgayNhanDuKien)} → ${escapeHTML(b.NgayTraDuKien)})</td><td>${formatTien(inv.roomTotal)}</td></tr>
                ${inv.lines.map(l => `<tr><td>${escapeHTML(l.label)}</td><td>${formatTien(l.amount)}</td></tr>`).join('')}
                <tr><td>Thuế (${inv.taxRate}%)</td><td>${formatTien(inv.tax)}</td></tr>
                <tr><td><strong>Tổng cộng</strong></td><td><strong>${formatTien(inv.total)}</strong></td></tr>
                <tr><td>Tiền cọc đã cấn trừ</td><td>${formatTien(inv.deposit)}</td></tr>
                <tr><td><strong>${dueLabel}</strong></td><td><strong>${formatTien(Math.abs(inv.due))}</strong></td></tr>
            </tbody>
        </table></div>
        <p class="pms-note">${inv.payment ? 'Phương thức: ' + escapeHTML(inv.payment.method) + (inv.payment.ref ? ' · Mã GD: ' + escapeHTML(inv.payment.ref) : '') : ''}</p>
        <div class="pms-actions">
            <button type="button" class="pms-btn primary" id="guest-inv-print">In hóa đơn</button>
            <button type="button" class="pms-btn" id="guest-inv-close">Đóng</button>
        </div>`;
    dialog.querySelector('#guest-inv-close').onclick = () => dialog.close();
    dialog.querySelector('#guest-inv-print').onclick = () => window.print();
    if (!dialog.open) dialog.showModal();
}

function thucHienGiatVoucher(code) {
    const promo = layDanhSachKhuyenMaiHieuLuc().find(p => p.code === code);
    if (!promo) return;
    const q = layThongTinSuatVoucher(promo);
    if (q.exhausted) {
        hienThongBao(`Voucher ${promo.code} hôm nay đã hết suất!`, true);
        renderHeroPromotions();
        return;
    }
    const user = docDuLieu('CurrentUser', null);
    if (!user) {
        loaiPhongChoDangNhap = null;
        window.maVoucherChoDangNhap = promo.code;
        hienThongBao(`Vui lòng đăng nhập tài khoản để giật voucher ${promo.code} (-${promo.percent}%).`);
        moModal('login-modal');
        return;
    }
    window.maVoucherChoDangNhap = null;
    luuVoucherChoTaiKhoan(promo.code, user);
    window.maKhuyenMaiDangChon = promo;
    boLocHangPhong = 'all';
    document.querySelectorAll('[data-room-category]').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.roomCategory === 'all')));
    capNhatThanhKhuyenMaiDangChon();
    renderHeroPromotions();
    renderRooms();
    const leftMsg = q.limit > 0 ? ` — còn ${q.remaining}/${q.limit} suất hôm nay!` : '!';
    hienThongBao(`Đã giật mã ${promo.code} (-${promo.percent}%) cho tài khoản ${user.HoTen}${leftMsg} Giá ưu đãi đã hiển thị ở hạng phòng tương ứng.`);
    const card = document.querySelector(`[data-room-id="${promo.type}"]`) || document.getElementById('booking');
    card?.scrollIntoView({ behavior: 'auto', block: 'center' });
}

function tiepTucGiatVoucherSauDangNhap() {
    if (!window.maVoucherChoDangNhap) return;
    const code = window.maVoucherChoDangNhap;
    window.maVoucherChoDangNhap = null;
    thucHienGiatVoucher(code);
}

function xoaTrangThaiVoucherKhiDangXuat() {
    window.maVoucherChoDangNhap = null;
    window.maKhuyenMaiDangChon = null;
    capNhatThanhKhuyenMaiDangChon();
    renderHeroPromotions();
    renderRooms();
}

document.addEventListener('click', e => {
    if (e.target.closest('#btn-open-service-booking')) {
        moFormDatBanSpa();
        return;
    }

    const promoBtn = e.target.closest('[data-select-promo]');
    if (promoBtn) {
        thucHienGiatVoucher(promoBtn.dataset.selectPromo);
        return;
    }

    const invBtn = e.target.closest('[data-guest-invoice]');
    if (invBtn) {
        hienThiHoaDonKhach(invBtn.dataset.guestInvoice);
        return;
    }

    const pickChip = e.target.closest('[data-pick-booking-promo]');
    if (pickChip) {
        const input = document.getElementById('bk-promo');
        const code = pickChip.dataset.pickBookingPromo;
        input.value = input.value.trim().toUpperCase() === code ? '' : code;
        capNhatTomTatDatPhong();
        return;
    }

    const clearBtn = e.target.closest('#clear-active-promo');
    if (clearBtn) {
        const user = docDuLieu('CurrentUser', null);
        if (user && window.maKhuyenMaiDangChon?.code) {
            xoaVoucherKhoiTaiKhoan(window.maKhuyenMaiDangChon.code, user);
        }
        window.maKhuyenMaiDangChon = null;
        capNhatThanhKhuyenMaiDangChon();
        renderHeroPromotions();
        renderRooms();
        return;
    }

    const button = e.target.closest('[data-guest-request]');
    if (!button) return;
    const dialog = document.getElementById('guest-request-dialog');
    dialog.innerHTML = '<h2>Gửi yêu cầu cho lễ tân</h2><p class="pms-note">Các yêu cầu sửa/hủy/đổi phòng/dịch vụ sẽ được chuyển trực tiếp sang bộ phận Tiền sảnh xử lý và phản hồi tại đây.</p><form class="pms-form"><label>Loại yêu cầu<select name="kind"><option>Sửa / hủy đặt phòng</option><option>Đổi phòng</option><option>Dịch vụ</option><option>Trả phòng</option></select></label><label>Nội dung chi tiết<textarea name="note" required maxlength="2000" placeholder="Ví dụ: Xin nhận phòng sớm lúc 12:00 hoặc đổi sang tầng cao..."></textarea></label><p role="alert" class="pms-error" hidden></p><div class="pms-actions"><button type="submit" class="pms-btn primary">Gửi yêu cầu</button><button type="button" class="pms-btn" id="guest-close">Đóng</button></div></form>';
    dialog.querySelector('#guest-close').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = async event => {
        event.preventDefault();
        const submitBtn = event.submitter || event.target?.querySelector('button[type=submit]');
        if (submitBtn) submitBtn.disabled = true;
        try {
            const data = Object.fromEntries(new FormData(event.target));
            await guestWrite(() => guestPms.request(docDuLieu('CurrentUser', null), button.dataset.guestRequest, data.kind, data.note));
            dialog.close();
            taiDuLieuProfile();
            hienThongBao('Đã gửi yêu cầu tới quầy lễ tân.');
        } catch (err) {
            const box = event.target.querySelector('[role=alert]');
            box.hidden = false;
            box.textContent = err.message;
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    };
    dialog.showModal();
});

window.addEventListener('DOMContentLoaded', () => {
    guestPms.recover();
    damBaoKhuyenMaiMacDinh();
    renderHeroPromotions();
    capNhatDemNguocVoucher();
    setInterval(capNhatDemNguocVoucher, 1000);
    capNhatThanhKhuyenMaiDangChon();
    if (typeof renderLichThang === 'function') renderLichThang();
    renderRooms();
    renderGuestServices();
    document.body.insertAdjacentHTML('beforeend', '<dialog id="guest-request-dialog" class="pms-modal"></dialog>');
    ['bk-promo', 'bk-rooms'].forEach(id => document.getElementById(id)?.addEventListener('input', capNhatTomTatDatPhong));
});

window.addEventListener('ssa-auth-change', () => {
    capNhatThanhKhuyenMaiDangChon();
    renderHeroPromotions();
    renderRooms();
});

window.addEventListener('storage', e => {
    if (['PhieuDatPhong', 'SSA_Workflows_v1', 'LoaiPhong', 'Phong', USER_VOUCHER_KEY].includes(e.key)) {
        capNhatThanhKhuyenMaiDangChon();
        renderHeroPromotions();
        if (typeof renderLichThang === 'function') renderLichThang();
        renderRooms();
        renderGuestServices();
        taiDuLieuProfile();
    }
});
