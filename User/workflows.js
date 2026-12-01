const guestPms = HotelPMS.create(localStorage);
async function guestWrite(run) {
    if (navigator.locks) return navigator.locks.request('ssa-pms-write', run);
    return run();
}

const DEFAULT_PROMOTIONS = [
    {
        id: 'KM-SEED-1',
        code: 'SSA15',
        title: 'Đặt sớm trực tuyến',
        description: 'Giảm 15% cho Phòng Tiêu Chuẩn King khi đặt trực tiếp.',
        type: 'LP_KING',
        start: '2026-01-01',
        end: '2027-12-31',
        percent: 15,
        status: 'Đã duyệt',
        createdBy: 'truongca',
        approvedBy: 'NV01'
    },
    {
        id: 'KM-SEED-2',
        code: 'TWIN10',
        title: 'Ưu đãi nhóm bạn & gia đình',
        description: 'Giảm 10% cho Phòng Cao Cấp Twin (tối đa 4 khách).',
        type: 'LP_TWIN',
        start: '2026-01-01',
        end: '2027-12-31',
        percent: 10,
        status: 'Đã duyệt',
        createdBy: 'truongca',
        approvedBy: 'NV01'
    },
    {
        id: 'KM-SEED-3',
        code: 'SUITE12',
        title: 'Nghỉ dưỡng hạng Suite',
        description: 'Giảm 12% cho SSA Executive Suite kèm bữa sáng.',
        type: 'LP_SUITE',
        start: '2026-01-01',
        end: '2027-12-31',
        percent: 12,
        status: 'Đã duyệt',
        createdBy: 'truongca',
        approvedBy: 'NV01'
    }
];

window.maKhuyenMaiDangChon = null;

function damBaoKhuyenMaiMacDinh() {
    try {
        const d = guestPms.load();
        if (!Array.isArray(d.extra.promotions) || d.extra.promotions.length === 0) {
            d.extra.promotions = DEFAULT_PROMOTIONS;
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

function capNhatThanhKhuyenMaiDangChon() {
    const bar = document.getElementById('active-promo-bar');
    const txt = document.getElementById('active-promo-text');
    if (!bar || !txt) return;
    const p = window.maKhuyenMaiDangChon;
    if (!p) {
        bar.hidden = true;
        return;
    }
    const roomName = timLoaiPhong(p.type)?.TenLoai || p.type;
    txt.textContent = `Đang chọn mã ${p.code} (giảm ${p.percent}% cho ${roomName}). Mã sẽ tự động điền khi bạn bấm Đặt phòng ngay.`;
    bar.hidden = false;
}

function renderHeroPromotions() {
    const list = document.getElementById('hero-promo-list');
    const badge = document.getElementById('hero-promo-count');
    if (!list) return;

    const promos = layDanhSachKhuyenMaiHieuLuc();
    if (badge) badge.textContent = promos.length ? `${promos.length} ưu đãi` : 'Đang cập nhật';

    if (!promos.length) {
        list.innerHTML = '<p class="promo-empty">Hiện chưa có mã khuyến mãi mới. Giá phòng tiêu chuẩn đã bao gồm nhận phòng linh hoạt và hủy miễn phí trước 24 giờ.</p>';
        return;
    }

    list.innerHTML = promos.slice(0, 3).map(p => {
        const roomName = timLoaiPhong(p.type)?.TenLoai || p.type;
        const selected = window.maKhuyenMaiDangChon?.code === p.code;
        return `
        <article class="promo-item ${selected ? 'is-selected' : ''}">
            <div class="promo-percent">-${Number(p.percent)}%</div>
            <div class="promo-info">
                <strong>${escapeHTML(p.title || `Ưu đãi ${roomName}`)}</strong>
                <span>${escapeHTML(roomName)}</span>
                <div class="promo-code-row">
                    <span class="promo-code-tag">${escapeHTML(p.code)}</span>
                </div>
            </div>
            <button type="button" class="promo-apply-btn" data-select-promo="${escapeHTML(p.code)}">
                ${selected ? 'Đã chọn' : 'Áp dụng'}
            </button>
        </article>`;
    }).join('');
}

function renderBookingPromoChips(maLoaiPhong) {
    const wrap = document.getElementById('booking-promo-suggestions');
    const promoInput = document.getElementById('bk-promo');
    if (!wrap || !promoInput) return;

    const currentCode = promoInput.value.trim().toUpperCase();
    const promos = layDanhSachKhuyenMaiHieuLuc().filter(p => p.type === maLoaiPhong);
    if (!promos.length) {
        wrap.replaceChildren();
        return;
    }
    wrap.innerHTML = promos.map(p => `
        <button type="button" class="promo-chip ${currentCode === p.code ? 'is-active' : ''}" data-pick-booking-promo="${escapeHTML(p.code)}">
            ${escapeHTML(p.code)} (-${Number(p.percent)}%)
        </button>
    `).join('');
}

// Dùng chung bộ kiểm tra quỹ phòng với PMS
demPhongTrongKhoangNgay = (type, a, b) => docDuLieu('Phong').filter(r => r.MaLoaiPhong === type && guestPms.available(r.MaPhong, a, b)).length;
timNhieuPhongTrong = (type, a, b, n) => docDuLieu('Phong').filter(r => r.MaLoaiPhong === type && guestPms.available(r.MaPhong, a, b)).slice(0, n);

const originalPrepareBooking = chuanBiDatPhong;
chuanBiDatPhong = function (type) {
    const promoInput = document.getElementById('bk-promo');
    if (promoInput) {
        if (window.maKhuyenMaiDangChon && window.maKhuyenMaiDangChon.type === type) {
            promoInput.value = window.maKhuyenMaiDangChon.code;
        } else {
            promoInput.value = '';
        }
    }
    originalPrepareBooking(type);
    if (!docDuLieu('CurrentUser', null)) return;
    const start = document.getElementById('bk-checkin');
    const end = document.getElementById('bk-checkout');
    const date = guestPms.load().extra.businessDate;
    if (start.value < date) {
        start.min = date;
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
    const button = e.submitter;
    button.disabled = true;
    try {
        const ids = await guestWrite(() => guestPms.reserve(user, {
            customer: user.MaKH,
            type: document.getElementById('booking-room-id').value,
            start: document.getElementById('bk-checkin').value,
            end: document.getElementById('bk-checkout').value,
            guests: document.getElementById('bk-guests').value,
            count: document.getElementById('bk-rooms').value,
            note: document.getElementById('bk-note').value,
            promo: document.getElementById('bk-promo').value
        }));
        dongModal('booking-modal');
        document.getElementById('booking-form').reset();
        document.getElementById('booking-summary').classList.add('hidden');
        renderRooms();
        taiDuLieuProfile();
        hienThongBao(`Đặt phòng thành công! Mã phiếu: ${ids.join(', ')}. Xem chi tiết trong mục Hồ sơ.`);
    } catch (error) {
        hienThongBao(error.message, true);
    } finally {
        button.disabled = false;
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
        const roomName = timLoaiPhong(b.MaLoaiPhong)?.TenLoai || 'Phòng SSA';
        return `<article class="pms-panel">
            <strong>${escapeHTML(roomName)} · Phòng ${escapeHTML(b.MaPhong)} · ${escapeHTML(b.TrangThai)}</strong>
            <p class="pms-note">Nhận ${escapeHTML(b.NgayNhanDuKien)} → Trả ${escapeHTML(b.NgayTraDuKien)}${b.MaKhuyenMai ? ` · Mã ${escapeHTML(b.MaKhuyenMai)}` : ''}</p>
            <p>Tổng chi phí: <strong>${formatTien(bill.total)}</strong> · Cọc đã thu: ${formatTien(bill.deposit)}</p>
            <p>${bill.id ? 'Đã tất toán' : 'Cần thanh toán / hoàn lại'}: <strong>${formatTien(bill.due)}</strong></p>
            ${bill.lines.map(l => `<p class="pms-note">${escapeHTML(l.label)}: ${formatTien(l.amount)}</p>`).join('')}
            ${b.GhiChu ? `<p class="pms-note">Ghi chú: ${escapeHTML(b.GhiChu)}</p>` : ''}
            ${active ? `<button class="pms-btn" data-guest-request="${escapeHTML(b.MaPDP)}">Gửi yêu cầu cho lễ tân</button>` : ''}
            ${d.extra.requests.filter(q => q.booking === b.MaPDP).map(q => `<p class="pms-note">${escapeHTML(q.kind)}: ${escapeHTML(q.note)} — ${escapeHTML(q.status)}${q.response ? ' · Phản hồi: ' + escapeHTML(q.response) : ''}</p>`).join('')}
        </article>`;
    }).join('') || '<p class="text-sm text-gray-500">Bạn chưa có đặt phòng nào.</p>';
};

document.addEventListener('click', e => {
    const promoBtn = e.target.closest('[data-select-promo]');
    if (promoBtn) {
        const code = promoBtn.dataset.selectPromo;
        const promo = layDanhSachKhuyenMaiHieuLuc().find(p => p.code === code);
        if (promo) {
            window.maKhuyenMaiDangChon = promo;
            boLocHangPhong = 'all';
            document.querySelectorAll('[data-room-category]').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.roomCategory === 'all')));
            capNhatThanhKhuyenMaiDangChon();
            renderHeroPromotions();
            renderRooms();
            hienThongBao(`Đã chọn ưu đãi ${promo.code} (-${promo.percent}%).`);
            const card = document.querySelector(`[data-room-id="${promo.type}"]`) || document.getElementById('booking');
            card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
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
        window.maKhuyenMaiDangChon = null;
        capNhatThanhKhuyenMaiDangChon();
        renderHeroPromotions();
        renderRooms();
        return;
    }

    const button = e.target.closest('[data-guest-request]');
    if (!button) return;
    const dialog = document.getElementById('guest-request-dialog');
    dialog.innerHTML = '<h2>Gửi yêu cầu cho lễ tân</h2><form class="pms-form"><label>Loại yêu cầu<select name="kind"><option>Sửa / hủy đặt phòng</option><option>Đổi phòng</option><option>Dịch vụ</option><option>Trả phòng</option></select></label><label>Nội dung chi tiết<textarea name="note" required maxlength="2000" placeholder="Ví dụ: Xin nhận phòng sớm lúc 12:00 hoặc đổi sang tầng cao..."></textarea></label><p role="alert" class="pms-error" hidden></p><div class="pms-actions"><button type="submit" class="pms-btn primary">Gửi yêu cầu</button><button type="button" class="pms-btn" id="guest-close">Đóng</button></div></form>';
    dialog.querySelector('#guest-close').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = async event => {
        event.preventDefault();
        event.submitter.disabled = true;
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
            event.submitter.disabled = false;
        }
    };
    dialog.showModal();
});

window.addEventListener('DOMContentLoaded', () => {
    guestPms.recover();
    damBaoKhuyenMaiMacDinh();
    renderHeroPromotions();
    capNhatThanhKhuyenMaiDangChon();
    renderRooms();
    document.body.insertAdjacentHTML('beforeend', '<dialog id="guest-request-dialog" class="pms-modal"></dialog>');
    ['bk-promo', 'bk-rooms'].forEach(id => document.getElementById(id)?.addEventListener('input', capNhatTomTatDatPhong));
});

window.addEventListener('storage', e => {
    if (['PhieuDatPhong', 'SSA_Workflows_v1', 'LoaiPhong', 'Phong'].includes(e.key)) {
        renderHeroPromotions();
        renderRooms();
        taiDuLieuProfile();
    }
});
