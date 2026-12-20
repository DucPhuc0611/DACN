// ============================================================
// DU LIEU DUNG CHUNG USER / ADMIN
// ============================================================
const ROOM_READY = 'Sẵn Sàng Đón Khách';
const ROOM_USING = 'Đang sử dụng';
const ROOM_DIRTY = 'Chưa dọn';
const BOOKING_PENDING = 'Chờ nhận phòng';
const BOOKING_CHECKED_IN = 'Đã nhận phòng';
const BOOKING_CHECKED_OUT = 'Đã trả phòng';
const BOOKING_CANCELLED = 'Đã hủy';
const INCIDENT_REPORTED = 'Lễ tân đã báo kỹ thuật';
const INCIDENT_MANAGER_REPORTED = 'Kỹ thuật đã báo quản lý';
const INCIDENT_APPROVED = 'Quản lý đã duyệt sửa';
const INCIDENT_REPAIRING = 'Đang sửa chữa';
const INCIDENT_FIXED = 'Kỹ thuật báo đã sửa xong';
const INCIDENT_DONE = 'Quản lý xác nhận hoàn tất';

let currentStaff = null;
let activeTab = 'dashboard';
const ADMIN_SESSION_KEY = 'CurrentAdminTabSession';
const LEGACY_ADMIN_SESSION_KEY = 'CurrentAdmin';

// Không nhúng danh sách tài khoản/mật khẩu trong mã nguồn frontend (dữ liệu quản trị được nạp từ máy chủ sau khi đăng nhập)
const DEFAULT_CUSTOMERS = [];

const DEFAULT_ROOM_TYPES = [
    { MaLoaiPhong: 'LP_KING', TenLoai: 'Phòng Tiêu Chuẩn King', GiaTieuChuan: 150, SucChua: 2 },
    { MaLoaiPhong: 'LP_TWIN', TenLoai: 'Phòng Cao Cấp Twin', GiaTieuChuan: 280, SucChua: 4 },
    { MaLoaiPhong: 'LP_SUITE', TenLoai: 'SSA Executive Suite', GiaTieuChuan: 850, SucChua: 6 }
];

const DEFAULT_ROOMS = [
    { MaPhong: 'P101', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P102', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P103', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P104', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P105', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P106', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P201', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P202', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P203', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P204', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P205', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P206', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P301', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P302', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P303', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P304', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P401', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P402', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P403', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P501', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: ROOM_READY },
    { MaPhong: 'P502', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: ROOM_READY }
];

// ============================================================
// TIEN ICH LOCALSTORAGE
// ============================================================
function docDuLieu(key, fallback = []) {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
}

function luuDuLieu(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
}

function docPhienAdmin() {
    try {
        return JSON.parse(sessionStorage.getItem(ADMIN_SESSION_KEY));
    } catch {
        return null;
    }
}

function luuPhienAdmin(staff) {
    sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(staff));
    sessionStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
    localStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
    localStorage.removeItem(ADMIN_SESSION_KEY);
}

function xoaPhienAdmin() {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    sessionStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
    localStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
    localStorage.removeItem(ADMIN_SESSION_KEY);
}

function dongBoDanhSachTheoKhoa(storageKey, defaults, idField) {
    const currentItems = docDuLieu(storageKey);
    const mergedItems = defaults.map(defaultItem => {
        const currentItem = currentItems.find(item => item[idField] === defaultItem[idField]);
        return currentItem ? { ...defaultItem, ...currentItem } : defaultItem;
    });

    currentItems.forEach(currentItem => {
        if (!mergedItems.some(item => item[idField] === currentItem[idField])) {
            mergedItems.push(currentItem);
        }
    });

    const nextJson = JSON.stringify(mergedItems);
    if (localStorage.getItem(storageKey) !== nextJson) {
        localStorage.setItem(storageKey, nextJson);
    }
}

function donSachTrangThaiPhongMau() {
    const rooms = docDuLieu('Phong');
    const bookings = docDuLieu('PhieuDatPhong');
    const incidents = docDuLieu('SuCoKyThuat');
    const wf = docDuLieu('SSA_Workflows_v1', null) || {};
    const hasOperationalHistory = bookings.length > 0 || incidents.length > 0 || (Array.isArray(wf.logs) && wf.logs.length > 0);
    const legacyDirty = new Set(['P105', 'P205', 'P303']);
    let changed = false;

    rooms.forEach(room => {
        const hasActiveStay = bookings.some(b => b.MaPhong === room.MaPhong && b.TrangThai === BOOKING_CHECKED_IN);
        if (room.TrangThaiVeSinh === ROOM_USING && !hasActiveStay) {
            room.TrangThaiVeSinh = ROOM_READY;
            changed = true;
        } else if (!hasOperationalHistory && legacyDirty.has(room.MaPhong) && room.TrangThaiVeSinh === ROOM_DIRTY) {
            room.TrangThaiVeSinh = ROOM_READY;
            changed = true;
        }
    });

    if (changed) luuDuLieu('Phong', rooms);
}

function initSharedDB() {
    // Ở chế độ máy chủ bảo mật, không tự khởi tạo dữ liệu nhạy cảm khi nhân viên chưa đăng nhập
    if (window.SSASync?.serverMode && !docPhienAdmin()) return;

    if (!localStorage.getItem('KhachHang')) luuDuLieu('KhachHang', DEFAULT_CUSTOMERS);
    if (!localStorage.getItem('LoaiPhong')) luuDuLieu('LoaiPhong', DEFAULT_ROOM_TYPES);
    if (!localStorage.getItem('Phong')) luuDuLieu('Phong', DEFAULT_ROOMS);
    if (!localStorage.getItem('PhieuDatPhong')) luuDuLieu('PhieuDatPhong', []);
    if (!localStorage.getItem('SuCoKyThuat')) luuDuLieu('SuCoKyThuat', []);

    dongBoDanhSachTheoKhoa('LoaiPhong', DEFAULT_ROOM_TYPES, 'MaLoaiPhong');
    dongBoDanhSachTheoKhoa('Phong', DEFAULT_ROOMS, 'MaPhong');
    donSachTrangThaiPhongMau();
}

function formatTien(value) {
    return `$${Number(value || 0).toLocaleString('en-US')}`;
}

function escapeHTML(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function timKhachHang(maKH) {
    return docDuLieu('KhachHang').find(customer => customer.MaKH === maKH);
}

function timLoaiPhong(maLoaiPhong) {
    return docDuLieu('LoaiPhong').find(roomType => roomType.MaLoaiPhong === maLoaiPhong);
}

function coQuyenLeTan() {
    return currentStaff && ['letan', 'truongca', 'admin'].includes(currentStaff.ChucDanh);
}

function coQuyenKyThuat() {
    return currentStaff && ['kythuat', 'admin'].includes(currentStaff.ChucDanh);
}

function coQuyenQuanLy() {
    return currentStaff && ['truongca', 'admin'].includes(currentStaff.ChucDanh);
}

function formatNgayGio(value) {
    if (!value) return '---';
    return new Date(value).toLocaleString('vi-VN');
}

function mauBadge(status) {
    const map = {
        [BOOKING_PENDING]: 'bg-blue-100 text-blue-700',
        [BOOKING_CHECKED_IN]: 'bg-green-100 text-green-700',
        [BOOKING_CHECKED_OUT]: 'bg-gray-100 text-gray-600',
        [BOOKING_CANCELLED]: 'bg-red-100 text-red-700',
        [INCIDENT_REPORTED]: 'bg-amber-100 text-amber-700',
        [INCIDENT_MANAGER_REPORTED]: 'bg-blue-100 text-blue-700',
        [INCIDENT_APPROVED]: 'bg-indigo-100 text-indigo-700',
        [INCIDENT_REPAIRING]: 'bg-orange-100 text-orange-700',
        [INCIDENT_FIXED]: 'bg-purple-100 text-purple-700',
        [INCIDENT_DONE]: 'bg-green-100 text-green-700'
    };

    return map[status] || 'bg-gray-100 text-gray-600';
}

function taoDongTrong(colspan, message) {
    return `<tr><td colspan="${colspan}" class="p-6 text-center text-gray-400 italic">${message}</td></tr>`;
}

// ============================================================
// KHOI TAO DU LIEU QUAN TRI (KHONG LUU MAT KHAU O FRONTEND)
// ============================================================
function initAdminDB() {
    initSharedDB();
}

// ============================================================
// DANG NHAP VA PHAN QUYEN (XAC THUC TAI MAY CHU + HTTPONLY COOKIE)
// ============================================================
function hienLoiDangNhapAdmin(message) {
    const errEl = document.getElementById('login-error');
    if (!errEl) return;
    errEl.innerText = message;
    errEl.classList.remove('hidden');
}

async function xuLyDangNhapAdmin(e) {
    e.preventDefault();

    const username = document.getElementById('login-user').value.trim().toLowerCase();
    const password = document.getElementById('login-pass').value;
    const totpInput = document.getElementById('login-totp');
    const totpCode = totpInput ? totpInput.value.trim() : '';
    const submitBtn = e.submitter || e.target.querySelector('button[type=submit]');
    document.getElementById('login-error')?.classList.add('hidden');

    if (!window.SSASync?.serverMode) {
        hienLoiDangNhapAdmin('Hệ thống PMS yêu cầu chạy qua máy chủ backend (Node/SQLite) để xác thực an toàn.');
        return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
        const res = await fetch('/api/auth/staff/login', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password, totpCode })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.staff) {
            if (data.requireTotp) {
                document.getElementById('login-totp-wrap')?.classList.remove('hidden');
                totpInput?.focus();
            }
            hienLoiDangNhapAdmin(data.error || 'Sai tên đăng nhập hoặc mật khẩu. Vui lòng kiểm tra lại.');
            return;
        }
        luuPhienAdmin(data.staff);
        window.SSASync?.notifyAuthChange?.();
        // Tải lại trang sau khi xác thực để máy chủ cấp đầy đủ phân hệ PMS đã bảo vệ
        window.location.reload();
        return;
    } catch {
        hienLoiDangNhapAdmin('Không thể kết nối máy chủ xác thực PMS.');
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
}

function chuyenCheDoDatLaiMatKhauAdmin() {
    const form = document.getElementById('staff-reset-form');
    if (!form) return;
    form.classList.toggle('hidden');
    document.getElementById('staff-reset-msg')?.classList.add('hidden');
}

async function xuLyDatLaiMatKhauAdminBangMa(e) {
    e.preventDefault();
    const identifier = document.getElementById('staff-reset-user')?.value.trim() || '';
    const token = document.getElementById('staff-reset-token')?.value.trim() || '';
    const newPassword = document.getElementById('staff-reset-pass')?.value || '';
    const confirmPassword = document.getElementById('staff-reset-confirm')?.value || '';
    const msgEl = document.getElementById('staff-reset-msg');
    const showMsg = (txt, isErr) => {
        if (!msgEl) return;
        msgEl.innerText = txt;
        msgEl.classList.remove('hidden', 'text-red-600', 'text-[#1d6342]');
        msgEl.classList.add(isErr ? 'text-red-600' : 'text-[#1d6342]');
    };
    if (newPassword !== confirmPassword) {
        showMsg('Mật khẩu nhập lại chưa khớp.', true);
        return;
    }
    const btn = e.submitter || e.target?.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
    try {
        const res = await fetch('/api/auth/password-reset/confirm', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scope: 'admin', identifier, token, newPassword })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showMsg(data.error || 'Không thể đặt lại mật khẩu.', true);
            return;
        }
        e.target.reset();
        showMsg(data.message || 'Đặt lại mật khẩu thành công. Hãy đăng nhập bằng mật khẩu mới.', false);
    } catch {
        showMsg('Lỗi kết nối máy chủ.', true);
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function dangXuat() {
    let preservedOtherSession = false;
    if (window.SSASync?.serverMode) {
        try {
            const res = await fetch('/api/auth/staff/logout', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: currentStaff?.MaNV || '' })
            });
            const data = await res.json().catch(() => ({}));
            preservedOtherSession = Boolean(data?.preservedOtherSession);
        } catch {}
        if (!preservedOtherSession) {
            window.SSASync.clearSensitiveLocalCache?.();
            window.SSASync.notifyAuthChange?.();
        }
    }
    xoaPhienAdmin();
    window.location.reload();
}

function apDungPhanQuyen(fallbackStaff = null) {
    currentStaff = docPhienAdmin() || fallbackStaff;
    if (!currentStaff) {
        document.getElementById('login-screen')?.classList.remove('hidden');
        return;
    }

    document.getElementById('staff-name').innerText = currentStaff.HoTen || currentStaff.ChucDanh || 'Nhân viên';
    document.getElementById('staff-role').innerText = currentStaff.PhongBan || currentStaff.ChucDanh || '';

    document.querySelectorAll('.role-admin, .role-letan, .role-truongca, .role-buongphong, .role-kythuat, .role-kiemtoan, .role-phucvu, .role-thungan, .role-giamsattang, .role-hanhly').forEach(element => {
        if (!element.classList.contains('role-all')) element.classList.add('hidden');
    });
    document.querySelectorAll(`.role-${currentStaff.ChucDanh}`).forEach(element => element.classList.remove('hidden'));

    chuyenTab('dashboard');
}

function chuyenTab(tabName) {
    const tabs = ['dashboard', 'rooms', 'bookings', 'technical', 'customers', 'security'];
    if (!tabs.includes(tabName)) return;

    activeTab = tabName;
    tabs.forEach(tab => {
        document.getElementById(`tab-${tab}`)?.classList.add('hidden');
        document.getElementById(`btn-${tab}`)?.classList.remove('bg-gray-700', 'text-white');
    });

    document.getElementById(`tab-${tabName}`)?.classList.remove('hidden');
    document.getElementById(`btn-${tabName}`)?.classList.add('bg-gray-700', 'text-white');

    capNhatHeaderActions(tabName);

    const titles = {
        dashboard: 'Tổng quan',
        rooms: 'Sơ Đồ Trạng Thái Phòng',
        bookings: 'Hồ Sơ Lưu Trú',
        technical: 'Quản Lý Kỹ Thuật',
        customers: 'Hồ Sơ Khách Hàng',
        security: 'An Ninh & Quản Lý Phiên'
    };
    document.getElementById('page-title').innerText = titles[tabName];

    if (tabName === 'dashboard') veDashboard();
    if (tabName === 'rooms') veSoDoPhong();
    if (tabName === 'bookings') veBangDatPhong();
    if (tabName === 'technical') veBangSuCoKyThuat();
    if (tabName === 'customers') veBangKhachHang();
    if (tabName === 'security') taiDuLieuAnNinh();
}

function capNhatHeaderActions(tabName) {
    const headerActions = document.getElementById('header-actions');
    if (!headerActions) return;

    if (tabName === 'rooms') {
        headerActions.innerHTML = '<span class="room-header-note">Bảng vận hành phòng</span><button type="button" onclick="lamMoiTabHienTai()" class="room-refresh">Làm mới</button>';
        return;
    }

    const stats = layThongKe();
    headerActions.innerHTML = `
        <div class="px-3 py-1 border border-[#dedbd1] text-xs text-[#5c655f]">Sẵn sàng: <strong id="stat-ready-mini" class="text-[#1d6342] ml-1">${stats.readyRooms}</strong></div>
        <div class="px-3 py-1 border border-[#dedbd1] text-xs text-[#5c655f]">Đang dùng: <strong id="stat-using-mini" class="text-[#1f332b] ml-1">${stats.usingRooms}</strong></div>
        <button onclick="lamMoiTabHienTai()" class="px-3 py-2 bg-[#1f332b] text-white text-xs hover:bg-[#8b6d43]">Làm mới</button>
    `;
}

async function lamMoiTabHienTai() {
    if (window.SSASync?.serverMode && typeof window.SSASync.refresh === 'function') {
        await window.SSASync.refresh(false);
    }
    chuyenTab(activeTab);
}

// ============================================================
// DASHBOARD
// ============================================================
function layThongKe() {
    const rooms = docDuLieu('Phong');
    const bookings = docDuLieu('PhieuDatPhong');
    const customers = docDuLieu('KhachHang');
    const incidents = docDuLieu('SuCoKyThuat');

    const activeBookings = bookings.filter(booking => [BOOKING_PENDING, BOOKING_CHECKED_IN].includes(booking.TrangThai));
    const openIncidents = incidents.filter(incident => incident.TrangThai !== INCIDENT_DONE);
    const expectedRevenue = bookings
        .filter(booking => booking.TrangThai !== BOOKING_CANCELLED)
        .reduce((sum, booking) => sum + Number(booking.TongTienDuKien || 0), 0);

    return {
        totalRooms: rooms.length,
        readyRooms: rooms.filter(room => room.TrangThaiVeSinh === ROOM_READY).length,
        usingRooms: rooms.filter(room => room.TrangThaiVeSinh === ROOM_USING).length,
        dirtyRooms: rooms.filter(room => room.TrangThaiVeSinh === ROOM_DIRTY).length,
        pendingBookings: activeBookings.length,
        expectedRevenue,
        customers: customers.length,
        openIncidents: openIncidents.length
    };
}

function veDashboard() {
    const stats = layThongKe();
    const wf = docDuLieu('SSA_Workflows_v1', null) || {};
    const businessDate = wf.businessDate || new Date().toISOString().slice(0, 10);
    const reports = Array.isArray(wf.reports) ? wf.reports : [];
    const latestReport = reports.length ? reports[reports.length - 1] : null;
    const liveOcc = stats.totalRooms ? Math.round((stats.usingRooms / stats.totalRooms) * 100) : 0;

    document.getElementById('stat-total-rooms').innerText = stats.totalRooms;
    document.getElementById('stat-ready-rooms').innerText = stats.readyRooms;
    document.getElementById('stat-pending-bookings').innerText = stats.pendingBookings;
    document.getElementById('stat-expected-revenue').innerText = formatTien(stats.expectedRevenue);
    document.getElementById('stat-customers').innerText = stats.customers;
    document.getElementById('stat-open-incidents').innerText = stats.openIncidents;

    const dateEl = document.getElementById('dashboard-business-date');
    if (dateEl) dateEl.innerText = businessDate.split('-').reverse().join('/');
    const occEl = document.getElementById('stat-occupancy-note');
    if (occEl) occEl.innerText = `Công suất hiện tại: ${liveOcc}% (${stats.usingRooms}/${stats.totalRooms})`;
    const kpiEl = document.getElementById('stat-adr-revpar');
    if (kpiEl) {
        if (latestReport) {
            const adrTxt = latestReport.adr != null ? formatTien(latestReport.adr) : 'N/A';
            const revparTxt = latestReport.revpar != null ? formatTien(latestReport.revpar) : 'N/A';
            kpiEl.innerText = `Kỳ ${latestReport.date}: ADR ${adrTxt} · RevPAR ${revparTxt}`;
        } else {
            kpiEl.innerText = 'Chưa có kỳ Night Audit';
        }
    }

    veDashboardBookings();
    veDashboardIncidents();
    if (typeof window.loadAiMonitor === 'function') {
        window.loadAiMonitor(false);
    }
}

function veDashboardBookings() {
    const container = document.getElementById('dashboard-recent-bookings');
    const bookings = docDuLieu('PhieuDatPhong')
        .slice()
        .sort((a, b) => new Date(b.NgayTao || 0) - new Date(a.NgayTao || 0))
        .slice(0, 5);

    if (bookings.length === 0) {
        container.innerHTML = '<p class="text-gray-400 italic">Chưa có đặt phòng từ user.</p>';
        return;
    }

    container.innerHTML = bookings.map(booking => {
        const customer = timKhachHang(booking.MaKH);
        const roomType = timLoaiPhong(booking.MaLoaiPhong);

        return `
        <div class="flex justify-between gap-4 border border-gray-100 rounded p-3">
            <div>
                <p class="font-bold text-dark">${escapeHTML(customer?.HoTen || 'Khách Ẩn Danh')}</p>
                <p class="text-xs text-gray-500">${escapeHTML(roomType?.TenLoai || 'Phòng SSA')} · ${escapeHTML(booking.MaPhong)}</p>
                <p class="text-xs text-gray-500">${escapeHTML(booking.NgayNhanDuKien)} ➔ ${escapeHTML(booking.NgayTraDuKien)}</p>
            </div>
            <span class="shrink-0 h-fit px-2 py-1 rounded-full text-[10px] font-bold ${mauBadge(booking.TrangThai)}">${escapeHTML(booking.TrangThai)}</span>
        </div>`;
    }).join('');
}

function veDashboardIncidents() {
    const container = document.getElementById('dashboard-recent-incidents');
    const incidents = docDuLieu('SuCoKyThuat')
        .slice()
        .sort((a, b) => new Date(b.NgayTao || 0) - new Date(a.NgayTao || 0))
        .slice(0, 5);

    if (incidents.length === 0) {
        container.innerHTML = '<p class="text-gray-400 italic">Chưa có sự cố kỹ thuật.</p>';
        return;
    }

    container.innerHTML = incidents.map(incident => `
        <div class="flex justify-between gap-4 border border-gray-100 rounded p-3">
            <div>
                <p class="font-bold text-dark">${escapeHTML(incident.MaPhong || incident.KhuVuc || 'Khu vực chung')} · ${escapeHTML(incident.NhomSuCo)}</p>
                <p class="text-xs text-gray-500">${escapeHTML(incident.MoTa)}</p>
                <p class="text-xs text-gray-500">${escapeHTML(incident.MucDo)} · ${formatNgayGio(incident.NgayTao)}</p>
            </div>
            <span class="shrink-0 h-fit px-2 py-1 rounded-full text-[10px] font-bold ${mauBadge(incident.TrangThai)}">${escapeHTML(incident.TrangThai)}</span>
        </div>
    `).join('');
}

// ============================================================
// SO DO PHONG
// ============================================================
function veSoDoPhong() {
    renderRoomBoard();
}

// ============================================================
// QUAN LY LUU TRU
// ============================================================
function veBangDatPhong() {
    const bookings = docDuLieu('PhieuDatPhong').slice().reverse();
    const customers = docDuLieu('KhachHang');
    const table = document.getElementById('table-bookings');

    if (bookings.length === 0) {
        table.innerHTML = taoDongTrong(8, 'Chưa có booking nào từ website user.');
        return;
    }

    table.innerHTML = bookings.map(booking => {
        const customer = customers.find(item => item.MaKH === booking.MaKH);
        const roomType = timLoaiPhong(booking.MaLoaiPhong);
        const actionButton = taoNutDatPhong(booking);

        return `
        <tr class="border-b hover:bg-gray-50 align-top">
            <td class="p-3 font-bold">${escapeHTML(booking.MaPDP)}</td>
            <td class="p-3">
                <p class="font-bold text-dark">${escapeHTML(customer?.HoTen || 'Khách Ẩn Danh')}</p>
                <p class="text-xs text-gray-500">${escapeHTML(customer?.SDT || '')}</p>
            </td>
            <td class="p-3">
                <p class="font-bold text-blue-600">${escapeHTML(booking.MaPhong)}</p>
                <p class="text-xs text-gray-500">${escapeHTML(roomType?.TenLoai || 'Phòng SSA')}</p>
            </td>
            <td class="p-3 text-gray-500">${escapeHTML(booking.NgayNhanDuKien)} ➔ ${escapeHTML(booking.NgayTraDuKien)}<br><span class="text-xs">${escapeHTML(booking.SoDem || '')} đêm · ${escapeHTML(booking.SoKhach || 1)} khách</span></td>
            <td class="p-3 text-sm text-gray-600 max-w-xs">${booking.GhiChu ? escapeHTML(booking.GhiChu) : ''}</td>
            <td class="p-3 font-bold text-dark">${formatTien(booking.TongTienDuKien)}</td>
            <td class="p-3"><span class="px-2 py-1 rounded-full font-bold text-[10px] ${mauBadge(booking.TrangThai)}">${escapeHTML(booking.TrangThai)}</span></td>
            <td class="p-3">${actionButton}</td>
        </tr>`;
    }).join('');
}

function taoNutDatPhong(booking) {
    if (!coQuyenLeTan()) {
        return '<span class="text-gray-400 italic text-xs">Không có quyền xử lý</span>';
    }

    if (booking.TrangThai === BOOKING_PENDING) {
        return `
        <div class="flex flex-col gap-2">
            <button type="button" data-booking-action="checkin" data-pdp="${escapeHTML(booking.MaPDP)}" data-room="${escapeHTML(booking.MaPhong)}" class="bg-[#1f332b] text-white px-3 py-1.5 text-xs hover:bg-[#8b6d43]">Tiếp nhận Check-in</button>
            <button type="button" data-booking-action="cancel" data-pdp="${escapeHTML(booking.MaPDP)}" class="bg-[#fdf2f1] text-[#9c2b23] px-3 py-1.5 text-xs border border-[#e4c1be] hover:bg-[#f9e3e1]">Hủy đặt phòng</button>
        </div>`;
    }

    if (booking.TrangThai === BOOKING_CHECKED_IN) {
        return `<button type="button" data-booking-action="checkout" data-room="${escapeHTML(booking.MaPhong)}" class="bg-[#9c2b23] text-white px-3 py-1.5 text-xs hover:bg-[#7d211b]">Tất toán / Trả phòng</button>`;
    }

    return '<span class="text-gray-400 italic text-xs">Đã xử lý</span>';
}

function checkIn(maPDP, maPhong) {
    const rooms = docDuLieu('Phong');
    const bookings = docDuLieu('PhieuDatPhong');
    const roomIndex = rooms.findIndex(room => room.MaPhong === maPhong);
    const bookingIndex = bookings.findIndex(booking => booking.MaPDP === maPDP);

    if (roomIndex < 0 || bookingIndex < 0) {
        alert('Không tìm thấy phòng hoặc phiếu đặt phòng.');
        return;
    }

    if (rooms[roomIndex].TrangThaiVeSinh !== ROOM_READY) {
        alert('Lỗi: Phòng này chưa sẵn sàng để check-in.');
        return;
    }

    rooms[roomIndex].TrangThaiVeSinh = ROOM_USING;
    bookings[bookingIndex].TrangThai = BOOKING_CHECKED_IN;
    bookings[bookingIndex].NgayCheckIn = new Date().toISOString();
    bookings[bookingIndex].MaNVCheckIn = currentStaff?.MaNV || '';

    luuDuLieu('Phong', rooms);
    luuDuLieu('PhieuDatPhong', bookings);

    alert(`Đã Check-in thành công cho phòng ${maPhong}.`);
    lamMoiTabHienTai();
}

function checkOut(maPhong) {
    const rooms = docDuLieu('Phong');
    const bookings = docDuLieu('PhieuDatPhong');
    const roomIndex = rooms.findIndex(room => room.MaPhong === maPhong);
    const bookingIndex = bookings.findIndex(booking => booking.MaPhong === maPhong && booking.TrangThai === BOOKING_CHECKED_IN);

    if (roomIndex < 0) {
        alert('Không tìm thấy phòng cần check-out.');
        return;
    }

    rooms[roomIndex].TrangThaiVeSinh = ROOM_DIRTY;
    if (bookingIndex > -1) {
        bookings[bookingIndex].TrangThai = BOOKING_CHECKED_OUT;
        bookings[bookingIndex].NgayCheckOut = new Date().toISOString();
        bookings[bookingIndex].MaNVCheckOut = currentStaff?.MaNV || '';
    }

    luuDuLieu('Phong', rooms);
    luuDuLieu('PhieuDatPhong', bookings);

    alert(`Đã Check-out phòng ${maPhong}. Phòng được chuyển sang trạng thái chờ dọn.`);
    lamMoiTabHienTai();
}

function huyDatPhong(maPDP) {
    if (!confirm('Xác nhận hủy booking này?')) return;

    const bookings = docDuLieu('PhieuDatPhong');
    const bookingIndex = bookings.findIndex(booking => booking.MaPDP === maPDP);
    if (bookingIndex < 0) return;

    bookings[bookingIndex].TrangThai = BOOKING_CANCELLED;
    bookings[bookingIndex].NgayHuy = new Date().toISOString();
    bookings[bookingIndex].MaNVHuy = currentStaff?.MaNV || '';
    luuDuLieu('PhieuDatPhong', bookings);

    alert('Đã hủy booking. User sẽ thấy trạng thái này trong hồ sơ.');
    lamMoiTabHienTai();
}

function donXong(maPhong) {
    const rooms = docDuLieu('Phong');
    const roomIndex = rooms.findIndex(room => room.MaPhong === maPhong);
    if (roomIndex < 0) return;

    rooms[roomIndex].TrangThaiVeSinh = ROOM_READY;
    rooms[roomIndex].NgayDonXong = new Date().toISOString();
    rooms[roomIndex].MaNVDon = currentStaff?.MaNV || '';
    luuDuLieu('Phong', rooms);

    alert(`Đã cập nhật phòng ${maPhong} sẵn sàng đón khách.`);
    lamMoiTabHienTai();
}

// ============================================================
// QUAN LY KY THUAT
// ============================================================
function taoMaSuCoMoi(incidents) {
    const maxNumber = incidents.reduce((max, incident) => {
        const match = String(incident.MaSC || '').match(/^SC(\d+)$/);
        return match ? Math.max(max, Number(match[1])) : max;
    }, 0);

    return `SC${String(maxNumber + 1).padStart(3, '0')}`;
}

function themLichSuSuCo(incident, trangThai, ghiChu = '') {
    if (!Array.isArray(incident.LichSu)) incident.LichSu = [];

    incident.LichSu.push({
        TrangThai: trangThai,
        GhiChu: ghiChu,
        MaNV: currentStaff?.MaNV || '',
        TenNV: currentStaff?.HoTen || '',
        ChucDanh: currentStaff?.ChucDanh || '',
        ThoiGian: new Date().toISOString()
    });
}

function renderPhongSuCoOptions() {
    const select = document.getElementById('incident-room');
    if (!select) return;

    const rooms = docDuLieu('Phong');
    const currentValue = select.value;
    const areaOptions = ['Sảnh chính', 'Nhà hàng', 'Sky Lounge Bar', 'Phòng họp', 'Hành lang', 'Khu vực khác'];
    const roomOptions = rooms.map(room => {
        const roomType = timLoaiPhong(room.MaLoaiPhong);
        return `<option value="${escapeHTML(room.MaPhong)}">${escapeHTML(room.MaPhong)} - ${escapeHTML(roomType?.TenLoai || 'Phòng SSA')}</option>`;
    }).join('');

    select.innerHTML = `
        <option value="">Chọn phòng / khu vực</option>
        ${areaOptions.map(area => `<option value="${escapeHTML(area)}">${escapeHTML(area)}</option>`).join('')}
        ${roomOptions}
    `;

    if ([...select.options].some(option => option.value === currentValue)) {
        select.value = currentValue;
    }
}

function taoBaoCaoSuCo(e) {
    e.preventDefault();

    if (!coQuyenLeTan()) {
        alert('Chỉ lễ tân hoặc quản lý mới được tạo báo cáo sự cố.');
        return;
    }

    const incidents = docDuLieu('SuCoKyThuat');
    const newIncident = {
        MaSC: taoMaSuCoMoi(incidents),
        MaPhong: document.getElementById('incident-room').value,
        NhomSuCo: document.getElementById('incident-category').value,
        MucDo: document.getElementById('incident-priority').value,
        MoTa: document.getElementById('incident-note').value.trim(),
        MaNVBao: currentStaff?.MaNV || '',
        TenNVBao: currentStaff?.HoTen || '',
        NgayTao: new Date().toISOString(),
        TrangThai: INCIDENT_REPORTED,
        LichSu: []
    };

    themLichSuSuCo(newIncident, INCIDENT_REPORTED, 'Lễ tân ghi nhận và gửi sự cố cho bộ phận kỹ thuật.');
    incidents.push(newIncident);
    luuDuLieu('SuCoKyThuat', incidents);

    document.getElementById('incident-form')?.reset();
    alert(`Đã gửi báo cáo sự cố ${newIncident.MaSC} cho kỹ thuật.`);
    veBangSuCoKyThuat();
}

function veBangSuCoKyThuat() {
    renderPhongSuCoOptions();

    const incidents = docDuLieu('SuCoKyThuat')
        .slice()
        .sort((a, b) => new Date(b.NgayTao || 0) - new Date(a.NgayTao || 0));
    const table = document.getElementById('table-incidents');

    if (!table) return;

    if (incidents.length === 0) {
        table.innerHTML = taoDongTrong(7, 'Chưa có sự cố kỹ thuật nào.');
        return;
    }

    table.innerHTML = incidents.map(incident => {
        const lastHistory = Array.isArray(incident.LichSu) && incident.LichSu.length
            ? incident.LichSu[incident.LichSu.length - 1]
            : null;
        const actionButton = taoNutSuCoKyThuat(incident);

        return `
        <tr class="border-b hover:bg-gray-50 align-top">
            <td class="p-3 font-bold">${escapeHTML(incident.MaSC)}</td>
            <td class="p-3">
                <p class="font-bold text-dark">${escapeHTML(incident.MaPhong || 'Khu vực chung')}</p>
                <p class="text-xs text-gray-500">${formatNgayGio(incident.NgayTao)}</p>
            </td>
            <td class="p-3">
                <p class="font-bold text-dark">${escapeHTML(incident.NhomSuCo)} · ${escapeHTML(incident.MucDo)}</p>
                <p class="text-xs text-gray-500 max-w-xs">${escapeHTML(incident.MoTa)}</p>
                ${lastHistory?.GhiChu ? `<p class="text-xs text-blue-600 mt-2">Ghi chú mới: ${escapeHTML(lastHistory.GhiChu)}</p>` : ''}
            </td>
            <td class="p-3">
                <p class="font-bold">${escapeHTML(incident.TenNVBao || 'Lễ tân')}</p>
                <p class="text-xs text-gray-500">${escapeHTML(incident.MaNVBao || '')}</p>
            </td>
            <td class="p-3">
                <p class="font-bold">${escapeHTML(incident.TenNVKyThuat || 'Chưa tiếp nhận')}</p>
                <p class="text-xs text-gray-500">${incident.NgayBaoQuanLy ? `Báo quản lý: ${formatNgayGio(incident.NgayBaoQuanLy)}` : 'Đang chờ kỹ thuật'}</p>
            </td>
            <td class="p-3"><span class="px-2 py-1 rounded-full font-bold text-[10px] ${mauBadge(incident.TrangThai)}">${escapeHTML(incident.TrangThai)}</span></td>
            <td class="p-3">${actionButton}</td>
        </tr>`;
    }).join('');
}

function taoNutSuCoKyThuat(incident) {
    const scId = escapeHTML(incident.MaSC);
    if (incident.TrangThai === INCIDENT_REPORTED) {
        if (coQuyenKyThuat()) {
            return `<button type="button" data-incident-action="report-manager" data-sc="${scId}" class="bg-[#1f332b] text-white px-3 py-1.5 text-xs hover:bg-[#8b6d43]">Kỹ thuật báo quản lý</button>`;
        }

        return '<span class="text-gray-400 italic text-xs">Chờ kỹ thuật báo quản lý</span>';
    }

    if (incident.TrangThai === INCIDENT_MANAGER_REPORTED) {
        if (coQuyenQuanLy()) {
            return `<button type="button" data-incident-action="approve" data-sc="${scId}" class="bg-[#1f332b] text-white px-3 py-1.5 text-xs hover:bg-[#8b6d43]">Quản lý duyệt sửa</button>`;
        }

        return '<span class="text-gray-400 italic text-xs">Chờ quản lý duyệt sửa</span>';
    }

    if (incident.TrangThai === INCIDENT_APPROVED) {
        if (coQuyenKyThuat()) {
            return `<button type="button" data-incident-action="start" data-sc="${scId}" class="bg-[#8b6d43] text-white px-3 py-1.5 text-xs hover:bg-[#1f332b]">Bắt đầu sửa chữa</button>`;
        }

        return '<span class="text-gray-400 italic text-xs">Đã duyệt, chờ kỹ thuật sửa</span>';
    }

    if (incident.TrangThai === INCIDENT_REPAIRING) {
        if (coQuyenKyThuat()) {
            return `<button type="button" data-incident-action="fixed" data-sc="${scId}" class="bg-[#1f332b] text-white px-3 py-1.5 text-xs hover:bg-[#8b6d43]">Báo đã sửa xong</button>`;
        }

        return '<span class="text-gray-400 italic text-xs">Kỹ thuật đang sửa</span>';
    }

    if (incident.TrangThai === INCIDENT_FIXED) {
        if (coQuyenQuanLy()) {
            return `<div class="flex flex-col gap-1.5">
                <button type="button" data-incident-action="complete" data-sc="${scId}" class="bg-[#1d6342] text-white px-3 py-1.5 text-xs hover:bg-[#164b32]">Xác nhận hoàn tất</button>
                <button type="button" data-incident-action="reject" data-sc="${scId}" class="bg-[#fdf2f1] text-[#9c2b23] border border-[#e4c1be] px-3 py-1.5 text-xs hover:bg-[#f9e3e1]">Từ chối — Yêu cầu sửa lại</button>
            </div>`;
        }

        return '<span class="text-gray-400 italic text-xs">Chờ quản lý nghiệm thu</span>';
    }

    return '<span class="text-gray-400 italic text-xs">Hoàn tất</span>';
}

function capNhatSuCoKyThuat(maSC, trangThaiMoi, ghiChu = '', extraData = {}) {
    const incidents = docDuLieu('SuCoKyThuat');
    const incidentIndex = incidents.findIndex(incident => incident.MaSC === maSC);
    if (incidentIndex < 0) return;

    incidents[incidentIndex] = {
        ...incidents[incidentIndex],
        ...extraData,
        TrangThai: trangThaiMoi,
        NgayCapNhat: new Date().toISOString()
    };
    themLichSuSuCo(incidents[incidentIndex], trangThaiMoi, ghiChu);
    luuDuLieu('SuCoKyThuat', incidents);

    alert(`Đã cập nhật sự cố ${maSC}: ${trangThaiMoi}.`);
    lamMoiTabHienTai();
}

function baoQuanLySuCo(maSC) {
    const note = prompt('Nội dung kỹ thuật báo lại cho quản lý:', 'Kỹ thuật đã kiểm tra sơ bộ và xin phép sửa chữa.');
    if (note === null) return;

    capNhatSuCoKyThuat(maSC, INCIDENT_MANAGER_REPORTED, note, {
        MaNVKyThuat: currentStaff?.MaNV || '',
        TenNVKyThuat: currentStaff?.HoTen || '',
        NgayBaoQuanLy: new Date().toISOString()
    });
}

function duyetSuaChuaSuCo(maSC) {
    const note = prompt('Ghi chú duyệt sửa chữa của quản lý:', 'Quản lý đồng ý cho kỹ thuật tiến hành sửa chữa.');
    if (note === null) return;

    capNhatSuCoKyThuat(maSC, INCIDENT_APPROVED, note, {
        MaNVQuanLyDuyet: currentStaff?.MaNV || '',
        TenNVQuanLyDuyet: currentStaff?.HoTen || '',
        NgayDuyetSua: new Date().toISOString()
    });
}

function batDauSuaChuaSuCo(maSC) {
    capNhatSuCoKyThuat(maSC, INCIDENT_REPAIRING, 'Kỹ thuật bắt đầu sửa chữa.', {
        MaNVKyThuat: currentStaff?.MaNV || '',
        TenNVKyThuat: currentStaff?.HoTen || '',
        NgayBatDauSua: new Date().toISOString()
    });
}

function baoDaSuaXongSuCo(maSC) {
    const note = prompt('Ghi chú sau khi sửa xong:', 'Kỹ thuật đã sửa chữa xong, chờ quản lý kiểm tra và xác nhận.');
    if (note === null) return;

    capNhatSuCoKyThuat(maSC, INCIDENT_FIXED, note, {
        NgaySuaXong: new Date().toISOString()
    });
}

function xacNhanHoanTatSuCo(maSC) {
    const note = prompt('Ghi chú xác nhận hoàn tất của quản lý:', 'Quản lý đã kiểm tra và xác nhận sự cố đã được xử lý.');
    if (note === null) return;

    capNhatSuCoKyThuat(maSC, INCIDENT_DONE, note, {
        MaNVQuanLyXacNhan: currentStaff?.MaNV || '',
        TenNVQuanLyXacNhan: currentStaff?.HoTen || '',
        NgayXacNhan: new Date().toISOString()
    });
}

function tuChoiSuaChuaSuCo(maSC) {
    const note = prompt('Nhập lý do từ chối nghiệm thu và yêu cầu kỹ thuật sửa lại:', '');
    if (note === null || !note.trim()) return;
    capNhatSuCoKyThuat(maSC, INCIDENT_REPAIRING, note.trim());
}

// ============================================================
// KHACH HANG
// ============================================================
function veBangKhachHang() {
    const customers = docDuLieu('KhachHang');
    const bookings = docDuLieu('PhieuDatPhong');
    const table = document.getElementById('table-customers');

    if (customers.length === 0) {
        table.innerHTML = taoDongTrong(5, 'Chưa có khách hàng.');
        return;
    }

    table.innerHTML = customers.map(customer => {
        const customerBookings = bookings.filter(booking => booking.MaKH === customer.MaKH);
        const dates = customerBookings.map(booking => booking.NgayTao).filter(Boolean);
        const latestDate = dates.length
            ? new Date(Math.max(...dates.map(date => new Date(date).getTime()))).toLocaleString('vi-VN')
            : 'Chưa phát sinh';

        return `
        <tr class="border-b hover:bg-gray-50">
            <td class="p-3 font-bold">${escapeHTML(customer.MaKH)}</td>
            <td class="p-3">
                <p class="font-bold text-dark">${escapeHTML(customer.HoTen)}</p>
                <p class="text-xs text-gray-500">@${escapeHTML(customer.username || '')}</p>
            </td>
            <td class="p-3 text-gray-500">${escapeHTML(customer.SDT || '')}<br><span class="text-xs">${escapeHTML(customer.Email || '')}</span></td>
            <td class="p-3 font-bold">${customerBookings.length}</td>
            <td class="p-3 text-gray-500">${escapeHTML(latestDate)}</td>
        </tr>`;
    }).join('');
}

// ============================================================
// AN NINH HE THONG, QUAN LY PHIEN VA DOI MAT KHAU NHAN VIEN
// ============================================================
function mauMucDoAnNinh(severity) {
    if (severity === 'high') return 'bg-red-100 text-red-700';
    if (severity === 'medium') return 'bg-amber-100 text-amber-800';
    if (severity === 'low') return 'bg-blue-100 text-blue-700';
    return 'bg-gray-100 text-gray-600';
}

async function taiDuLieuAnNinh() {
    if (!currentStaff || currentStaff.ChucDanh !== 'admin') return;
    const sessBody = document.getElementById('table-active-sessions');
    const logBody = document.getElementById('table-security-logs');
    if (sessBody) sessBody.innerHTML = taoDongTrong(8, 'Đang tải danh sách phiên...');
    if (logBody) logBody.innerHTML = taoDongTrong(8, 'Đang tải nhật ký an ninh...');

    try {
        const res = await fetch('/api/security/overview', {
            credentials: 'same-origin',
            cache: 'no-store'
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const msg = escapeHTML(data.error || 'Không thể tải dữ liệu an ninh.');
            if (sessBody) sessBody.innerHTML = taoDongTrong(8, msg);
            if (logBody) logBody.innerHTML = taoDongTrong(8, msg);
            return;
        }
        const s = data.summary || {};
        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = String(val ?? 0); };
        setTxt('sec-stat-events', s.totalEvents24h || 0);
        setTxt('sec-stat-failed', s.failedLogins24h || 0);
        setTxt('sec-stat-blocked', s.blockedRequests24h || 0);
        setTxt('sec-stat-sessions', s.activeSessionsCount || 0);
        capNhatGiaoDien2FA(data.totpStatus || { enabled: false });

        const sessions = Array.isArray(data.sessions) ? data.sessions : [];
        if (sessBody) {
            sessBody.innerHTML = sessions.length
                ? sessions.map(item => `
                    <tr class="border-b hover:bg-gray-50">
                        <td class="p-3 font-mono text-xs">${escapeHTML(item.sessionId)}</td>
                        <td class="p-3"><span class="px-2 py-0.5 text-xs font-semibold ${item.scope === 'admin' ? 'bg-[#1f332b] text-white' : 'bg-[#efede4] text-[#1f332b]'}">${item.scope === 'admin' ? 'PMS Admin' : 'Khách hàng'}</span></td>
                        <td class="p-3 font-semibold text-dark">${escapeHTML(item.name)} <span class="text-xs text-gray-500">(${escapeHTML(item.userId)})</span></td>
                        <td class="p-3 text-xs uppercase text-gray-600">${escapeHTML(item.role)}</td>
                        <td class="p-3 font-mono text-xs text-gray-600">${escapeHTML(item.ip)}</td>
                        <td class="p-3 text-xs text-gray-500">${escapeHTML(formatNgayGio(item.lastActiveAt))}</td>
                        <td class="p-3 text-xs text-gray-500">${escapeHTML(formatNgayGio(item.expiresAt))}</td>
                        <td class="p-3">
                            <button type="button" data-revoke-scope="${escapeHTML(item.scope)}" data-revoke-user="${escapeHTML(item.userId)}" data-revoke-name="${escapeHTML(item.name)}" class="px-2.5 py-1 text-xs border border-red-300 text-red-700 hover:bg-red-50">Thu hồi phiên</button>
                        </td>
                    </tr>`).join('')
                : taoDongTrong(8, 'Không có phiên đăng nhập nào đang hoạt động.');
        }

        const logs = Array.isArray(data.logs) ? data.logs : [];
        if (logBody) {
            logBody.innerHTML = logs.length
                ? logs.map(l => `
                    <tr class="border-b hover:bg-gray-50">
                        <td class="p-3 text-xs text-gray-500 whitespace-nowrap">${escapeHTML(formatNgayGio(l.ThoiGian))}</td>
                        <td class="p-3 font-mono text-xs font-semibold text-dark">${escapeHTML(l.SuKien)}</td>
                        <td class="p-3"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${mauMucDoAnNinh(l.MucDo)}">${escapeHTML(l.MucDo)}</span></td>
                        <td class="p-3 font-mono text-xs text-gray-600">${escapeHTML(l.Ip || '—')}</td>
                        <td class="p-3 text-xs">${escapeHTML(l.UserId || '—')}${l.Role ? ` <span class="text-gray-400">(${escapeHTML(l.Role)})</span>` : ''}</td>
                        <td class="p-3 font-mono text-xs text-gray-600">${escapeHTML(l.DuongDan || '—')}</td>
                        <td class="p-3 font-mono text-xs font-semibold">${escapeHTML(String(l.TrangThai || ''))}</td>
                        <td class="p-3 text-xs text-gray-700">${escapeHTML(l.ChiTiet || '')}</td>
                    </tr>`).join('')
                : taoDongTrong(8, 'Chưa ghi nhận sự kiện an ninh nào.');
        }
    } catch {
        if (sessBody) sessBody.innerHTML = taoDongTrong(8, 'Lỗi kết nối khi tải dữ liệu an ninh.');
        if (logBody) logBody.innerHTML = taoDongTrong(8, 'Lỗi kết nối khi tải nhật ký an ninh.');
    }
}

async function thuHoiPhienNguoiDung(scope, userId, name) {
    if (!confirm(`Thu hồi các phiên đăng nhập đang hoạt động của ${name} (${userId})?`)) return;
    try {
        const res = await fetch('/api/security/revoke-user-sessions', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scope, userId })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            alert(data.error || 'Không thể thu hồi phiên.');
            return;
        }
        alert(`Đã thu hồi ${data.revoked ?? 0} phiên của ${name}.`);
        taiDuLieuAnNinh();
    } catch {
        alert('Lỗi kết nối máy chủ khi thu hồi phiên.');
    }
}

function moModalDoiMatKhauAdmin() {
    if (!currentStaff) return;
    document.getElementById('staff-password-form')?.reset();
    const msg = document.getElementById('staff-pass-msg');
    if (msg) msg.classList.add('hidden');
    document.getElementById('staff-password-modal')?.classList.remove('hidden');
}

function dongModalDoiMatKhauAdmin() {
    document.getElementById('staff-password-modal')?.classList.add('hidden');
}

function hienThongBaoDoiMatKhauAdmin(text, isError = false) {
    const el = document.getElementById('staff-pass-msg');
    if (!el) return;
    el.innerText = text;
    el.classList.remove('hidden', 'text-red-600', 'text-[#1d6342]');
    el.classList.add(isError ? 'text-red-600' : 'text-[#1d6342]');
}

async function xuLyDoiMatKhauAdmin(e) {
    e.preventDefault();
    const curPass = document.getElementById('staff-cur-pass')?.value || '';
    const newPass = document.getElementById('staff-new-pass')?.value || '';
    const confirmPass = document.getElementById('staff-confirm-pass')?.value || '';
    const submitBtn = e.submitter || e.target?.querySelector('button[type=submit]');

    if (newPass.length < 6 || !/[A-Za-z]/.test(newPass) || !/\d/.test(newPass)) {
        hienThongBaoDoiMatKhauAdmin('Mật khẩu mới phải từ 6 ký tự trở lên, gồm cả chữ cái và chữ số.', true);
        return;
    }
    if (newPass !== confirmPass) {
        hienThongBaoDoiMatKhauAdmin('Mật khẩu nhập lại không khớp.', true);
        return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
        const res = await fetch('/api/auth/staff/change-password', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword: curPass, newPassword: newPass })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            hienThongBaoDoiMatKhauAdmin(data.error || 'Không thể đổi mật khẩu.', true);
            return;
        }
        document.getElementById('staff-password-form')?.reset();
        hienThongBaoDoiMatKhauAdmin('Đổi mật khẩu thành công. Toàn bộ phiên trên thiết bị khác đã bị thu hồi.', false);
    } catch {
        hienThongBaoDoiMatKhauAdmin('Không thể kết nối máy chủ để đổi mật khẩu.', true);
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
}

async function xuLyDangXuatTatCaAdmin() {
    if (!confirm('Thu hồi và đăng xuất tài khoản nhân viên khỏi tất cả trình duyệt/thiết bị đang mở?')) return;
    try {
        await fetch('/api/auth/staff/logout-all', { method: 'POST', credentials: 'same-origin' });
    } catch {}
    window.SSASync?.clearSensitiveLocalCache?.();
    window.SSASync?.notifyAuthChange?.();
    xoaPhienAdmin();
    window.location.reload();
}

function saoChepVanBan(elementId) {
    const txt = document.getElementById(elementId)?.innerText || '';
    if (!txt || txt === '---') return;
    navigator.clipboard?.writeText(txt).catch(() => {});
}

function hienThongBao2FA(text, isError = false) {
    const el = document.getElementById('totp-msg');
    if (!el) return;
    el.innerText = text;
    el.classList.remove('hidden', 'text-red-600', 'text-[#1d6342]');
    el.classList.add(isError ? 'text-red-600' : 'text-[#1d6342]');
}

function capNhatGiaoDien2FA(status) {
    const enabled = Boolean(status && status.enabled);
    const badge = document.getElementById('totp-status-badge');
    if (badge) {
        badge.innerText = enabled ? 'Đang bật 2FA' : 'Đang tắt';
        badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-semibold ' + (enabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600');
    }
    document.getElementById('totp-panel-off')?.classList.toggle('hidden', enabled);
    document.getElementById('totp-panel-on')?.classList.toggle('hidden', !enabled);
    if (enabled) document.getElementById('totp-setup-box')?.classList.add('hidden');
}

async function batDauThietLap2FA() {
    try {
        const res = await fetch('/api/auth/staff/2fa/setup', { method: 'POST', credentials: 'same-origin' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            hienThongBao2FA(data.error || 'Không thể khởi tạo 2FA.', true);
            return;
        }
        const secretEl = document.getElementById('totp-secret-text');
        const uriEl = document.getElementById('totp-uri-text');
        if (secretEl) secretEl.innerText = data.secret || '---';
        if (uriEl) uriEl.innerText = data.otpauthUrl || '---';
        document.getElementById('totp-setup-box')?.classList.remove('hidden');
        hienThongBao2FA('Đã tạo khóa bí mật 2FA. Nhập vào ứng dụng Authenticator rồi nhập mã 6 số để kích hoạt.', false);
    } catch {
        hienThongBao2FA('Lỗi kết nối khi khởi tạo 2FA.', true);
    }
}

async function xacNhanKichHoat2FA(e) {
    e.preventDefault();
    const code = document.getElementById('totp-confirm-code')?.value.trim() || '';
    try {
        const res = await fetch('/api/auth/staff/2fa/enable', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ totpCode: code })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            hienThongBao2FA(data.error || 'Mã OTP không khớp.', true);
            return;
        }
        e.target.reset();
        capNhatGiaoDien2FA({ enabled: true });
        hienThongBao2FA('Đã bật xác thực 2 lớp (2FA TOTP) thành công cho tài khoản Admin.', false);
        taiDuLieuAnNinh();
    } catch {
        hienThongBao2FA('Lỗi kết nối khi kích hoạt 2FA.', true);
    }
}

async function tatXacThuc2FA(e) {
    e.preventDefault();
    const currentPassword = document.getElementById('totp-disable-pass')?.value || '';
    const totpCode = document.getElementById('totp-disable-code')?.value.trim() || '';
    try {
        const res = await fetch('/api/auth/staff/2fa/disable', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword, totpCode })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            hienThongBao2FA(data.error || 'Không thể tắt 2FA.', true);
            return;
        }
        e.target.reset();
        capNhatGiaoDien2FA({ enabled: false });
        hienThongBao2FA('Đã tắt xác thực 2 lớp (2FA TOTP).', false);
        taiDuLieuAnNinh();
    } catch {
        hienThongBao2FA('Lỗi kết nối khi tắt 2FA.', true);
    }
}

async function capMaDatLaiMatKhau(e) {
    e.preventDefault();
    const scope = document.getElementById('issue-reset-scope')?.value || 'guest';
    const identifier = document.getElementById('issue-reset-user')?.value.trim() || '';
    const msgEl = document.getElementById('issue-reset-msg');
    const box = document.getElementById('issued-reset-box');
    const showMsg = (txt, isErr) => {
        if (!msgEl) return;
        msgEl.innerText = txt;
        msgEl.classList.remove('hidden', 'text-red-600', 'text-[#1d6342]');
        msgEl.classList.add(isErr ? 'text-red-600' : 'text-[#1d6342]');
    };
    try {
        const res = await fetch('/api/security/issue-reset-token', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scope, identifier })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            box?.classList.add('hidden');
            showMsg(data.error || 'Không thể tạo mã đặt lại mật khẩu.', true);
            return;
        }
        document.getElementById('issued-reset-info').innerText = `Tài khoản: ${data.displayName} (${data.accountName}) · Hết hạn lúc ${formatNgayGio(data.expiresAt)}`;
        document.getElementById('issued-reset-token').innerText = data.token;
        box?.classList.remove('hidden');
        showMsg('Đã tạo mã đặt lại mật khẩu 1 lần thành công.', false);
        taiDuLieuAnNinh();
    } catch {
        showMsg('Lỗi kết nối máy chủ.', true);
    }
}

// ============================================================
// KHOI CHAY
// ============================================================
document.getElementById('login-form')?.addEventListener('submit', xuLyDangNhapAdmin);

window.addEventListener('DOMContentLoaded', () => {
    document.getElementById('table-bookings')?.addEventListener('click', event => {
        const btn = event.target.closest('button[data-booking-action]');
        if (!btn) return;
        const action = btn.dataset.bookingAction;
        if (action === 'checkin') checkIn(btn.dataset.pdp, btn.dataset.room);
        else if (action === 'cancel') huyDatPhong(btn.dataset.pdp);
        else if (action === 'checkout') checkOut(btn.dataset.room);
    });

    document.getElementById('table-incidents')?.addEventListener('click', event => {
        const btn = event.target.closest('button[data-incident-action]');
        if (!btn) return;
        const sc = btn.dataset.sc;
        const handlers = {
            'report-manager': baoQuanLySuCo,
            approve: duyetSuaChuaSuCo,
            start: batDauSuaChuaSuCo,
            fixed: baoDaSuaXongSuCo,
            complete: xacNhanHoanTatSuCo,
            reject: tuChoiSuaChuaSuCo
        };
        handlers[btn.dataset.incidentAction]?.(sc);
    });

    document.getElementById('table-active-sessions')?.addEventListener('click', event => {
        const btn = event.target.closest('button[data-revoke-user]');
        if (!btn) return;
        thuHoiPhienNguoiDung(btn.dataset.revokeScope, btn.dataset.revokeUser, btn.dataset.revokeName || btn.dataset.revokeUser);
    });

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') dongModalDoiMatKhauAdmin();
    });

    initAdminDB();

    if (docPhienAdmin()) {
        document.getElementById('login-screen').classList.add('hidden');
        apDungPhanQuyen();
        return;
    }

    chuyenTab('dashboard');
});
