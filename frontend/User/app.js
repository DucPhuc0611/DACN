// ==========================================
// 1. KHOI TAO DATABASE
// ==========================================
const ROOM_READY = 'Sẵn Sàng Đón Khách';
const BOOKING_ACTIVE_STATUSES = ['Chờ nhận phòng', 'Đã nhận phòng'];
const ONE_DAY = 24 * 60 * 60 * 1000;

// Không lưu mật khẩu trong mã nguồn frontend — xác thực được thực hiện tại máy chủ (/api/auth/*)
const DEFAULT_CUSTOMERS = [];

const DEFAULT_ROOM_TYPES = [
    {
        MaLoaiPhong: 'LP_KING',
        TenLoai: 'Phòng Tiêu Chuẩn King',
        GiaSan: 100,
        GiaTieuChuan: 150,
        SucChua: 2,
        Giuong: '1 giường King (1m8 x 2m)',
        MoTa: 'Không gian ấm cúng với cửa sổ đón ánh sáng tự nhiên hướng phố trung tâm, phù hợp cho khách công tác hoặc cặp đôi nghỉ cuối tuần.',
        MoTaChiTiet: [
            'Phòng Tiêu Chuẩn King rộng 34 m², được bố trí gọn gàng với giường lớn nệm êm, rèm cản sáng hai lớp và bàn làm việc cạnh cửa sổ.',
            'Phòng tắm riêng sử dụng vòi sen áp lực lớn, đầy đủ đồ dùng cá nhân, máy sấy tóc và áo choàng tắm. Miễn phí Wi-Fi tốc độ cao, trà, cà phê và hai chai nước suối mỗi ngày.',
            'Giờ nhận phòng từ 14:00, trả phòng trước 12:00. Hỗ trợ giữ hành lý miễn phí tại quầy lễ tân.'
        ],
        DienTich: '34 m²',
        TienNghi: [
            'Giường King 1m8',
            'Wi-Fi tốc độ cao',
            'Bàn làm việc riêng',
            'Smart TV 50"',
            'Minibar & két sắt',
            'Vòi sen áp lực lớn',
            'Máy sấy tóc Dyson'
        ],
        img: [
            'assets/room-king-1.jpg',
            'assets/room-king-2.jpg'
        ]
    },
    {
        MaLoaiPhong: 'LP_TWIN',
        TenLoai: 'Phòng Cao Cấp Twin',
        GiaSan: 200,
        GiaTieuChuan: 280,
        SucChua: 4,
        Giuong: '2 giường đơn lớn (1m4 x 2m)',
        MoTa: 'Phòng rộng rãi với hai giường độc lập, khu vực ngồi uống trà riêng và phòng tắm có cả bồn tắm nằm lẫn vòi sen đứng.',
        MoTaChiTiet: [
            'Phòng Cao Cấp Twin có diện tích 42 m², thiết kế hai giường đơn rộng rãi tạo sự thoải mái cho nhóm bạn, đồng nghiệp công tác hoặc gia đình nhỏ đến 4 khách.',
            'Nội thất gỗ sáng màu kết hợp bàn làm việc, ghế thư giãn, tủ lạnh mini và TV 48 inch. Phòng tắm lát đá sạch sẽ với bồn tắm nằm và vòi sen tách biệt.',
            'Giờ nhận phòng từ 14:00, trả phòng trước 12:00. Có thể yêu cầu thêm gối hoặc chuẩn bị giường trẻ em ở bước ghi chú.'
        ],
        DienTich: '42 m²',
        TienNghi: [
            '2 giường Twin rộng',
            'Bồn tắm nằm & vòi sen',
            'Khu vực bàn trà',
            'Bàn làm việc riêng',
            'Tủ lạnh mini',
            'TV LED 48"',
            'Wi-Fi tốc độ cao'
        ],
        img: [
            'assets/room-twin-1.jpg',
            'assets/room-twin-2.jpg'
        ]
    },
    {
        MaLoaiPhong: 'LP_SUITE',
        TenLoai: 'SSA Executive Suite',
        GiaSan: 600,
        GiaTieuChuan: 850,
        SucChua: 6,
        Giuong: 'Phòng ngủ King + phòng khách riêng',
        MoTa: 'Hạng phòng lớn nhất tại SSA Hotel với phòng khách tiếp đón tách biệt, tầm nhìn thoáng rộng tầng cao và hỗ trợ phục vụ tận phòng 24/7.',
        MoTaChiTiet: [
            'SSA Executive Suite rộng 85 m² ở các tầng cao (tầng 3–4), tách biệt hoàn toàn giữa không gian phòng ngủ yên tĩnh và phòng khách rộng rãi cho gia đình hoặc tiếp đối tác.',
            'Trang bị hệ thống âm thanh Bose, bàn làm việc cỡ lớn, minibar tuyển chọn và phòng tắm rộng có bồn tắm nằm riêng. Hỗ trợ phục vụ món ăn tại phòng suốt 24/7.',
            'Ưu tiên làm thủ tục nhận/trả phòng nhanh tại quầy lễ tân và hỗ trợ điều phối hành lý tận cửa phòng.'
        ],
        DienTich: '85 m²',
        TienNghi: [
            'Phòng khách riêng biệt',
            'Bồn tắm nằm cao cấp',
            'Phục vụ phòng 24/7',
            'Hệ thống âm thanh Bose',
            'Minibar tuyển chọn',
            'Bàn làm việc cỡ lớn',
            'Két sắt an toàn cỡ lớn'
        ],
        img: [
            'assets/room-suite-1.jpg',
            'assets/room-suite-2.jpg'
        ]
    }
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

function initDB() {
    if (!localStorage.getItem('KhachHang')) luuDuLieu('KhachHang', DEFAULT_CUSTOMERS);
    if (!localStorage.getItem('LoaiPhong')) luuDuLieu('LoaiPhong', DEFAULT_ROOM_TYPES);
    if (!localStorage.getItem('Phong')) luuDuLieu('Phong', DEFAULT_ROOMS);
    if (!localStorage.getItem('PhieuDatPhong')) luuDuLieu('PhieuDatPhong', []);

    dongBoDuLieuMau();
}

function dongBoDanhSachTheoKhoa(storageKey, defaults, idField) {
    const currentItems = docDuLieu(storageKey);
    const mergedItems = defaults.map(defaultItem => {
        const currentItem = currentItems.find(item => item[idField] === defaultItem[idField]);
        if (!currentItem) return defaultItem;
        const merged = { ...defaultItem, ...currentItem };
        if (storageKey === 'LoaiPhong') {
            if (!currentItem.Giuong) merged.Giuong = defaultItem.Giuong;
            if (!currentItem.MoTaChiTiet) merged.MoTaChiTiet = defaultItem.MoTaChiTiet;
            const hasRemoteUnsplash = Array.isArray(currentItem.img)
                ? currentItem.img.some(u => /images\.unsplash\.com/i.test(String(u)))
                : /images\.unsplash\.com/i.test(String(currentItem.img || ''));
            if (typeof currentItem.img === 'string' && Array.isArray(defaultItem.img)) merged.img = defaultItem.img;
            else if (hasRemoteUnsplash && Array.isArray(defaultItem.img)) merged.img = defaultItem.img;
        }
        return merged;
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

function dongBoDuLieuMau() {
    dongBoDanhSachTheoKhoa('LoaiPhong', DEFAULT_ROOM_TYPES, 'MaLoaiPhong');
    dongBoDanhSachTheoKhoa('Phong', DEFAULT_ROOMS, 'MaPhong');

    const rooms = docDuLieu('Phong');
    const bookings = docDuLieu('PhieuDatPhong');
    const incidents = docDuLieu('SuCoKyThuat');
    const wf = docDuLieu('SSA_Workflows_v1', null) || {};
    const hasHistory = bookings.length > 0 || incidents.length > 0 || (Array.isArray(wf.logs) && wf.logs.length > 0);
    const legacyDirty = new Set(['P105', 'P205', 'P303']);
    let changed = false;
    rooms.forEach(room => {
        const hasStay = bookings.some(b => b.MaPhong === room.MaPhong && b.TrangThai === 'Đã nhận phòng');
        if (room.TrangThaiVeSinh === 'Đang sử dụng' && !hasStay) {
            room.TrangThaiVeSinh = ROOM_READY;
            changed = true;
        } else if (!hasHistory && legacyDirty.has(room.MaPhong) && room.TrangThaiVeSinh === 'Chưa dọn') {
            room.TrangThaiVeSinh = ROOM_READY;
            changed = true;
        }
    });
    if (changed) luuDuLieu('Phong', rooms);
}

// ==========================================
// 2. HAM TIEN ICH
// ==========================================
let toastTimer = null;
function hienThongBao(message, isError = false) {
    const el = document.getElementById('site-toast');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', Boolean(isError));
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
}

function formatTien(value) {
    const num = Number(value || 0);
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: num % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

function layAnhChinhPhong(roomType) {
    if (!roomType) return 'assets/hotel-hero.webp';
    if (Array.isArray(roomType.img)) return roomType.img[0] || 'assets/hotel-hero.webp';
    return String(roomType.img || '').split(',')[0].trim() || 'assets/hotel-hero.webp';
}

function parseNgay(value) {
    if (!value) return null;
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
}

function formatNgayISO(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function tinhSoDem(checkIn, checkOut) {
    const start = parseNgay(checkIn);
    const end = parseNgay(checkOut);
    if (!start || !end || end <= start) return 0;
    return Math.round((end - start) / ONE_DAY);
}

function coTrungLich(lichAStart, lichAEnd, lichBStart, lichBEnd) {
    const aStart = parseNgay(lichAStart);
    const aEnd = parseNgay(lichAEnd);
    const bStart = parseNgay(lichBStart);
    const bEnd = parseNgay(lichBEnd);
    if (!aStart || !aEnd || !bStart || !bEnd) return false;
    return aStart < bEnd && bStart < aEnd;
}

function timLoaiPhong(maLoaiPhong) {
    return docDuLieu('LoaiPhong').find(roomType => roomType.MaLoaiPhong === maLoaiPhong);
}

function phongBiGiuTrongKhoangNgay(maPhong, checkIn, checkOut, bookings = docDuLieu('PhieuDatPhong')) {
    return bookings.some(booking => {
        const laPhieuDangHieuLuc = BOOKING_ACTIVE_STATUSES.includes(booking.TrangThai);
        return (
            booking.MaPhong === maPhong &&
            laPhieuDangHieuLuc &&
            coTrungLich(checkIn, checkOut, booking.NgayNhanDuKien, booking.NgayTraDuKien)
        );
    });
}

function demPhongSanSang(maLoaiPhong) {
    const rooms = docDuLieu('Phong');
    return rooms.filter(room => room.MaLoaiPhong === maLoaiPhong && room.TrangThaiVeSinh === ROOM_READY).length;
}

function demPhongTrongKhoangNgay(maLoaiPhong, checkIn, checkOut) {
    const rooms = docDuLieu('Phong');
    const bookings = docDuLieu('PhieuDatPhong');
    return rooms.filter(room => (
        room.MaLoaiPhong === maLoaiPhong &&
        room.TrangThaiVeSinh === ROOM_READY &&
        !phongBiGiuTrongKhoangNgay(room.MaPhong, checkIn, checkOut, bookings)
    )).length;
}

function timNhieuPhongTrong(maLoaiPhong, checkIn, checkOut, count) {
    const rooms = docDuLieu('Phong');
    const bookings = docDuLieu('PhieuDatPhong');
    return rooms.filter(room => (
        room.MaLoaiPhong === maLoaiPhong &&
        room.TrangThaiVeSinh === ROOM_READY &&
        !phongBiGiuTrongKhoangNgay(room.MaPhong, checkIn, checkOut, bookings)
    )).slice(0, count);
}

// ==========================================
// 3. GIAO DIEN & TAI KHOAN
// ==========================================
let loaiPhongChoDangNhap = null;
let boLocHangPhong = 'all';
let sapXepHangPhong = 'default';
let chiHienPhongPhuHop = false;

function hienThiTrangKhachHang() {
    const navEl = document.querySelector('.site-nav');
    if (!navEl) return;
    const navHeight = navEl.offsetHeight;
    const sections = [
        { sectionId: 'home', linkId: 'nav-home' },
        { sectionId: 'booking', linkId: 'nav-booking' },
        { sectionId: 'services-dining', linkId: 'nav-services' },
        { sectionId: 'amenities', linkId: 'nav-amenities' },
        { sectionId: 'reviews', linkId: 'nav-reviews' },
        { sectionId: 'location', linkId: 'nav-location' }
    ];
    let activeLinkId = 'nav-home';
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    if (atBottom) {
        activeLinkId = 'nav-location';
    } else {
        for (const item of sections) {
            const el = document.getElementById(item.sectionId);
            if (el && el.getBoundingClientRect().top <= navHeight + 48) {
                activeLinkId = item.linkId;
            }
        }
    }
    sections.forEach(({ linkId }) => {
        const link = document.getElementById(linkId);
        if (!link) return;
        if (linkId === activeLinkId) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
}

function renderHomeRooms() {
    // Danh sách hạng phòng đã được hiển thị trực tiếp ngay dưới banner để khách không phải xem lặp lại.
}

function tiepTucDatPhongSauDangNhap() {
    if (typeof tiepTucGiatVoucherSauDangNhap === 'function' && window.maVoucherChoDangNhap) {
        tiepTucGiatVoucherSauDangNhap();
        return;
    }
    if (!loaiPhongChoDangNhap) return;
    const maLoaiPhong = loaiPhongChoDangNhap;
    loaiPhongChoDangNhap = null;
    chuanBiDatPhong(maLoaiPhong);
}

function ngayKeTiep(value, offsetDays = 1) {
    if (!value) return '';
    const date = parseNgay(value);
    date.setDate(date.getDate() + offsetDays);
    return formatNgayISO(date);
}

function formatNgayViet(isoDate) {
    const d = parseNgay(isoDate);
    if (!d) return '';
    const weekdays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${weekdays[d.getDay()]}, ${dd}/${mm}/${d.getFullYear()}`;
}

function tinhKhoangCuoiTuan(minIso) {
    const base = parseNgay(minIso);
    if (!base) return { start: minIso, end: ngayKeTiep(minIso, 2) };
    const dayOfWeek = base.getDay(); // 0=CN..5=T6, 6=T7
    let deltaToFri = (5 - dayOfWeek + 7) % 7;
    if (dayOfWeek === 6) deltaToFri = 0; // Nếu hôm nay là T7, chọn T7 -> T2 (2 đêm) hoặc T7 -> CN (1 đêm)
    const start = ngayKeTiep(minIso, deltaToFri);
    const nights = dayOfWeek === 6 ? 1 : 2;
    return { start, end: ngayKeTiep(start, nights) };
}

let lichThangHienTai = { year: new Date().getFullYear(), month: new Date().getMonth() };
let ngayDangChonBatDau = null;

function capNhatTomTatLichLuuTru(search) {
    const summaryEl = document.getElementById('stay-date-summary');
    const checkInInput = document.getElementById('search-checkin');
    const ciLabel = document.getElementById('cal-checkin-label');
    const coLabel = document.getElementById('cal-checkout-label');
    const ciCell = document.querySelector('[data-cal-slot="checkin"]');
    const coCell = document.querySelector('[data-cal-slot="checkout"]');
    if (!summaryEl || !checkInInput) return;

    const minDate = checkInInput.dataset.min || checkInInput.min;

    if (ngayDangChonBatDau) {
        if (ciLabel) ciLabel.textContent = formatNgayViet(ngayDangChonBatDau);
        if (coLabel) coLabel.textContent = 'Chọn trên lịch...';
        ciCell?.classList.remove('is-active');
        coCell?.classList.add('is-active');
        summaryEl.innerHTML = `Đã chọn nhận phòng <strong>${escapeHTML(formatNgayViet(ngayDangChonBatDau))}</strong>. Hãy bấm ngày trả phòng trên lịch.`;
    } else if (search && search.valid) {
        if (ciLabel) ciLabel.textContent = formatNgayViet(search.start);
        if (coLabel) coLabel.textContent = formatNgayViet(search.end);
        ciCell?.classList.remove('is-active');
        coCell?.classList.remove('is-active');
        summaryEl.innerHTML = `Lưu trú <span class="stay-night-pill">${search.nights} đêm</span> · Bấm vào lịch để đổi ngày`;
    } else {
        if (ciLabel) ciLabel.textContent = '--/--/----';
        if (coLabel) coLabel.textContent = '--/--/----';
        summaryEl.textContent = 'Vui lòng chọn ngày nhận và ngày trả phòng trên lịch.';
    }

    const wk = tinhKhoangCuoiTuan(minDate);
    const activePreset = (!ngayDangChonBatDau && search?.valid)
        ? (search.start === minDate && search.nights === 1 ? '1n'
            : search.start === minDate && search.nights === 2 ? '2n'
                : (search.start === wk.start && search.end === wk.end ? 'weekend' : ''))
        : '';
    document.querySelectorAll('[data-stay-preset]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.stayPreset === activePreset));
    });
}

function demTongPhongTrongTheoNgay(isoDate) {
    const nextIso = ngayKeTiep(isoDate, 1);
    const roomTypes = docDuLieu('LoaiPhong').filter(roomType => {
        const isSuite = roomType.MaLoaiPhong === 'LP_SUITE' || /suite/i.test(roomType.TenLoai || '');
        return boLocHangPhong === 'all' || (boLocHangPhong === 'suite') === isSuite;
    });
    let available = 0;
    let totalReady = 0;
    for (const rt of roomTypes) {
        available += demPhongTrongKhoangNgay(rt.MaLoaiPhong, isoDate, nextIso);
        totalReady += demPhongSanSang(rt.MaLoaiPhong);
    }
    return { available, totalReady };
}

function renderLichThang() {
    const grid = document.getElementById('cal-days-grid');
    const title = document.getElementById('cal-month-title');
    const prevBtn = document.getElementById('cal-prev-month');
    const nextBtn = document.getElementById('cal-next-month');
    const checkIn = document.getElementById('search-checkin');
    const checkOut = document.getElementById('search-checkout');
    if (!grid || !title || !checkIn || !checkOut) return;

    const minDate = checkIn.dataset.min || checkIn.min || formatNgayISO(new Date());
    const minObj = parseNgay(minDate) || new Date();
    const minMonthKey = minObj.getFullYear() * 12 + minObj.getMonth();
    const maxMonthKey = minMonthKey + 12;
    let curMonthKey = lichThangHienTai.year * 12 + lichThangHienTai.month;
    if (curMonthKey < minMonthKey) {
        lichThangHienTai = { year: minObj.getFullYear(), month: minObj.getMonth() };
        curMonthKey = minMonthKey;
    } else if (curMonthKey > maxMonthKey) {
        const maxY = Math.floor(maxMonthKey / 12);
        const maxM = maxMonthKey % 12;
        lichThangHienTai = { year: maxY, month: maxM };
        curMonthKey = maxMonthKey;
    }

    const { year, month } = lichThangHienTai;
    title.textContent = `Tháng ${month + 1}, ${year}`;
    if (prevBtn) prevBtn.disabled = curMonthKey <= minMonthKey;
    if (nextBtn) nextBtn.disabled = curMonthKey >= maxMonthKey;

    const activeStart = ngayDangChonBatDau || checkIn.value;
    const activeEnd = ngayDangChonBatDau ? '' : checkOut.value;

    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
        cells.push('<span class="cal-day-empty" aria-hidden="true"></span>');
    }
    for (let day = 1; day <= daysInMonth; day++) {
        const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const isDisabled = iso < minDate;
        const isToday = iso === minDate;
        const isStart = Boolean(activeStart && iso === activeStart);
        const isEnd = Boolean(activeEnd && iso === activeEnd);
        const isInRange = Boolean(activeStart && activeEnd && iso > activeStart && iso < activeEnd);
        let isFull = false;
        let isLowAvail = false;
        let availNote = '';
        if (!isDisabled) {
            const stats = demTongPhongTrongTheoNgay(iso);
            isFull = stats.available === 0;
            isLowAvail = !isFull && stats.totalReady > 0 && stats.available <= Math.min(3, Math.max(1, Math.ceil(stats.totalReady * 0.25)));
            availNote = isFull
                ? 'Hết phòng trống đêm này (vẫn chọn được làm ngày trả phòng)'
                : (isLowAvail ? `Chỉ còn ${stats.available} phòng trống` : `Còn ${stats.available} phòng trống`);
        }
        const classes = [
            'cal-day-btn',
            isDisabled ? 'is-disabled' : '',
            isToday ? 'is-today' : '',
            isFull ? 'is-full' : '',
            isLowAvail ? 'is-low-avail' : '',
            isStart ? 'is-start' : '',
            isEnd ? 'is-end' : '',
            isInRange ? 'is-in-range' : '',
            (ngayDangChonBatDau && isStart) ? 'is-picking' : ''
        ].filter(Boolean).join(' ');
        const ariaLabel = `${formatNgayViet(iso)}${availNote ? ' · ' + availNote : ''}${isStart ? ' (Nhận phòng)' : ''}${isEnd ? ' (Trả phòng)' : ''}`;
        const dotHtml = (!isDisabled && (isFull || isLowAvail)) ? '<span class="cal-day-dot" aria-hidden="true"></span>' : '';
        cells.push(`<button type="button" class="${classes}" data-cal-date="${iso}" ${isDisabled ? 'disabled' : ''} title="${escapeHTML(availNote)}" aria-label="${escapeHTML(ariaLabel)}" aria-pressed="${isStart || isEnd}"><span class="cal-day-num">${day}</span>${dotHtml}</button>`);
    }
    grid.innerHTML = cells.join('');
}

function chonNgayTrenLich(isoDate) {
    const checkIn = document.getElementById('search-checkin');
    const checkOut = document.getElementById('search-checkout');
    if (!checkIn || !checkOut || !isoDate) return;
    const minDate = checkIn.dataset.min || checkIn.min;
    if (isoDate < minDate) return;

    if (!ngayDangChonBatDau) {
        ngayDangChonBatDau = isoDate;
        renderLichThang();
        capNhatTomTatLichLuuTru(layTieuChiTimPhong());
        return;
    }

    if (isoDate <= ngayDangChonBatDau) {
        ngayDangChonBatDau = isoDate;
        renderLichThang();
        capNhatTomTatLichLuuTru(layTieuChiTimPhong());
        return;
    }

    checkIn.value = ngayDangChonBatDau;
    checkOut.value = isoDate;
    ngayDangChonBatDau = null;
    renderLichThang();
    renderRooms();
}

function apDungLichNhanh(preset) {
    const checkIn = document.getElementById('search-checkin');
    const checkOut = document.getElementById('search-checkout');
    if (!checkIn || !checkOut) return;
    const minDate = checkIn.dataset.min || checkIn.min || formatNgayISO(new Date());
    ngayDangChonBatDau = null;
    if (preset === '1n') {
        checkIn.value = minDate;
        checkOut.value = ngayKeTiep(minDate, 1);
    } else if (preset === '2n') {
        checkIn.value = minDate;
        checkOut.value = ngayKeTiep(minDate, 2);
    } else if (preset === 'weekend') {
        const wk = tinhKhoangCuoiTuan(minDate);
        checkIn.value = wk.start;
        checkOut.value = wk.end;
    }
    const startObj = parseNgay(checkIn.value);
    if (startObj) lichThangHienTai = { year: startObj.getFullYear(), month: startObj.getMonth() };
    renderLichThang();
    renderRooms();
}

function khoiTaoTimPhong() {
    const today = formatNgayISO(new Date());
    const businessDate = typeof guestPms !== 'undefined' ? guestPms.load().extra.businessDate : today;
    const start = businessDate || today;
    const checkIn = document.getElementById('search-checkin');
    const checkOut = document.getElementById('search-checkout');
    checkIn.min = start;
    checkIn.dataset.min = start;
    checkIn.value = start;
    checkOut.min = ngayKeTiep(start);
    checkOut.dataset.min = ngayKeTiep(start);
    checkOut.value = ngayKeTiep(start);

    const startObj = parseNgay(start) || new Date();
    lichThangHienTai = { year: startObj.getFullYear(), month: startObj.getMonth() };
    renderLichThang();

    document.getElementById('cal-prev-month')?.addEventListener('click', () => {
        const d = new Date(lichThangHienTai.year, lichThangHienTai.month - 1, 1);
        lichThangHienTai = { year: d.getFullYear(), month: d.getMonth() };
        renderLichThang();
    });
    document.getElementById('cal-next-month')?.addEventListener('click', () => {
        const d = new Date(lichThangHienTai.year, lichThangHienTai.month + 1, 1);
        lichThangHienTai = { year: d.getFullYear(), month: d.getMonth() };
        renderLichThang();
    });
    document.getElementById('cal-days-grid')?.addEventListener('click', event => {
        const dayBtn = event.target.closest('[data-cal-date]');
        if (!dayBtn || dayBtn.disabled) return;
        chonNgayTrenLich(dayBtn.dataset.calDate);
    });
    ['search-rooms', 'search-adults', 'search-children'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', renderRooms);
    });
    document.querySelectorAll('[data-step-target]').forEach(btn => {
        btn.addEventListener('click', () => {
            const input = document.getElementById(btn.dataset.stepTarget);
            if (!input) return;
            const min = Number(input.min || 0);
            const max = Number(input.max || 99);
            const next = Math.min(max, Math.max(min, Number(input.value || 0) + Number(btn.dataset.step)));
            input.value = next;
            renderRooms();
        });
    });
    document.getElementById('stay-search').addEventListener('submit', event => {
        event.preventDefault();
        if (ngayDangChonBatDau) {
            checkIn.value = ngayDangChonBatDau;
            checkOut.value = ngayKeTiep(ngayDangChonBatDau, 1);
            ngayDangChonBatDau = null;
            renderLichThang();
        }
        renderRooms();
        if (window.innerWidth <= 960) {
            document.getElementById('room-list-container').scrollIntoView({ behavior: 'auto', block: 'start' });
        }
    });
    document.querySelector('.room-category-tabs').addEventListener('click', event => {
        const button = event.target.closest('[data-room-category]');
        if (!button) return;
        boLocHangPhong = button.dataset.roomCategory;
        document.querySelectorAll('[data-room-category]').forEach(tab => tab.setAttribute('aria-pressed', String(tab === button)));
        renderLichThang();
        renderRooms();
    });
    document.querySelector('.stay-quick-presets')?.addEventListener('click', event => {
        const presetBtn = event.target.closest('[data-stay-preset]');
        if (!presetBtn) return;
        apDungLichNhanh(presetBtn.dataset.stayPreset);
    });
    document.getElementById('filter-only-eligible')?.addEventListener('change', event => {
        chiHienPhongPhuHop = Boolean(event.target.checked);
        renderRooms();
    });
    document.getElementById('room-sort-select')?.addEventListener('change', event => {
        sapXepHangPhong = event.target.value || 'default';
        renderRooms();
    });
    document.getElementById('room-list-container').addEventListener('click', event => {
        const bookButton = event.target.closest('[data-book-room]');
        const detailButton = event.target.closest('[data-room-detail]');
        if (bookButton) chuanBiDatPhong(bookButton.dataset.bookRoom);
        if (detailButton) openRoomModal(detailButton.dataset.roomDetail);
    });
}

function layTieuChiTimPhong() {
    const checkInEl = document.getElementById('search-checkin');
    const start = checkInEl.value;
    const end = document.getElementById('search-checkout').value;
    const rooms = Number(document.getElementById('search-rooms').value);
    const adults = Number(document.getElementById('search-adults').value);
    const children = Number(document.getElementById('search-children').value);
    const nights = tinhSoDem(start, end);
    const minDate = checkInEl.dataset.min || checkInEl.min;
    const valid = Boolean(start && end && start >= minDate && nights > 0 && rooms >= 1 && rooms <= 5 && adults >= 1 && adults <= 6 && children >= 0 && children <= 5);
    return { start, end, rooms, adults, children, nights, valid };
}

function layUuDaiChoHangPhong(maLoaiPhong, start, end) {
    const user = docDuLieu('CurrentUser', null);
    if (!user || typeof layDanhSachVoucherCuaTaiKhoan !== 'function') return null;
    const promos = layDanhSachVoucherCuaTaiKhoan(user).filter(p =>
        p.type === maLoaiPhong &&
        (!start || p.start <= start) &&
        (!end || p.end >= end)
    );
    if (!promos.length) return null;
    if (window.maKhuyenMaiDangChon) {
        const chosen = promos.find(p => p.code === window.maKhuyenMaiDangChon.code);
        if (chosen) return chosen;
    }
    return promos.sort((a, b) => Number(b.percent) - Number(a.percent))[0];
}

function renderRooms() {
    const container = document.getElementById('room-list-container');
    if (!container) return;

    const search = layTieuChiTimPhong();
    capNhatTomTatLichLuuTru(search);
    const feedback = document.getElementById('search-feedback');
    if (!search.valid) {
        feedback.textContent = 'Vui lòng chọn ngày trả sau ngày nhận và số phòng, số khách hợp lệ.';
        container.replaceChildren();
        return;
    }
    const totalGuests = search.adults + search.children;
    let items = docDuLieu('LoaiPhong')
        .filter(roomType => {
            const isSuite = roomType.MaLoaiPhong === 'LP_SUITE' || /suite/i.test(roomType.TenLoai || '');
            return boLocHangPhong === 'all' || (boLocHangPhong === 'suite') === isSuite;
        })
        .map((roomType, index) => {
            const availableCount = demPhongTrongKhoangNgay(roomType.MaLoaiPhong, search.start, search.end);
            const cap = Number(roomType.SucChua || 2);
            const overCapacity = totalGuests > cap;
            const notEnoughRooms = availableCount < search.rooms;
            const disabled = overCapacity || notEnoughRooms;
            const baseRate = Number(roomType.GiaTieuChuan || 0);
            const promo = layUuDaiChoHangPhong(roomType.MaLoaiPhong, search.start, search.end);
            const effectiveRate = promo ? Math.round(baseRate * (1 - Number(promo.percent) / 100) * 100) / 100 : baseRate;
            const totalEstimate = Math.round(effectiveRate * search.nights * search.rooms * 100) / 100;
            return { roomType, index, availableCount, cap, overCapacity, notEnoughRooms, disabled, baseRate, promo, effectiveRate, totalEstimate };
        });

    const totalBeforeEligible = items.length;
    if (chiHienPhongPhuHop) {
        items = items.filter(item => !item.disabled);
    }

    if (sapXepHangPhong === 'price-asc') {
        items.sort((a, b) => a.effectiveRate - b.effectiveRate || a.index - b.index);
    } else if (sapXepHangPhong === 'price-desc') {
        items.sort((a, b) => b.effectiveRate - a.effectiveRate || a.index - b.index);
    } else if (sapXepHangPhong === 'avail-desc') {
        items.sort((a, b) => b.availableCount - a.availableCount || a.index - b.index);
    }

    const filterSuffix = chiHienPhongPhuHop ? ` (lọc từ ${totalBeforeEligible} hạng)` : '';
    feedback.textContent = `Hiển thị ${items.length} hạng phòng${filterSuffix} · ${search.nights} đêm · ${search.rooms} phòng · ${totalGuests} khách/phòng`;

    if (!items.length) {
        container.innerHTML = chiHienPhongPhuHop
            ? '<p class="room-empty-message">Không có hạng phòng nào đủ sức chứa hoặc đủ số phòng trống cho tiêu chí hiện tại. Bạn có thể tăng số phòng, giảm số khách/phòng hoặc bỏ chọn "Chỉ hiện phòng phù hợp".</p>'
            : '<p class="room-empty-message">Chưa có hạng phòng phù hợp trong nhóm này. Vui lòng chọn nhóm khác.</p>';
        return;
    }

    container.innerHTML = items.map(({ roomType, availableCount, cap, overCapacity, notEnoughRooms, disabled, baseRate, promo, effectiveRate, totalEstimate }) => {
        const amenities = Array.isArray(roomType.TienNghi) ? roomType.TienNghi.slice(0, 4) : [];
        const maLoaiPhong = escapeHTML(roomType.MaLoaiPhong);
        const photos = Array.isArray(roomType.img) ? roomType.img : String(roomType.img || '').split(',').map(s => s.trim()).filter(Boolean);
        const photoCount = Math.max(1, photos.length);
        const isLowAvail = availableCount > 0 && availableCount <= 2;
        const availClass = availableCount === 0 ? 'is-soldout' : (isLowAvail ? 'is-low' : '');
        const availText = availableCount === 0
            ? 'Hết phòng ngày này'
            : (isLowAvail ? `Chỉ còn ${availableCount} phòng trống!` : `Còn ${availableCount} phòng trống`);

        let statusReason = '';
        if (overCapacity) statusReason = `Phòng chứa tối đa ${cap} khách/phòng (hiện chọn ${totalGuests} khách).`;
        else if (notEnoughRooms) statusReason = availableCount ? `Chỉ còn ${availableCount} phòng trống trong khoảng ngày này.` : 'Hết phòng trong khoảng ngày đã chọn.';

        return `
        <article class="booking-room-card ${disabled ? 'is-unavailable' : ''}" data-room-id="${maLoaiPhong}">
            <button type="button" class="booking-room-photo" data-room-detail="${maLoaiPhong}" aria-label="Xem ảnh và chi tiết ${escapeHTML(roomType.TenLoai)}">
                <img src="${escapeHTML(layAnhChinhPhong(roomType))}" alt="${escapeHTML(roomType.TenLoai)}" onerror="this.onerror=null;this.src='assets/hotel-hero.webp';">
                <span class="room-avail-tag ${availClass}">${availText}</span>
                <span class="room-photo-count">${photoCount} ảnh · Xem chi tiết</span>
            </button>
            <div class="booking-room-content">
                <div class="room-meta-line">
                    <span>${escapeHTML(roomType.DienTich || '34 m²')}</span>
                    <span>${escapeHTML(roomType.Giuong || 'Giường lớn')}</span>
                    <span>Tối đa ${cap} khách</span>
                </div>
                <h3>${escapeHTML(roomType.TenLoai)}</h3>
                <p class="booking-room-description">${escapeHTML(roomType.MoTa || 'Không gian lưu trú tại SSA Hotel.')}</p>
                <ul class="booking-room-amenities">${amenities.map(item => `<li>${escapeHTML(item)}</li>`).join('')}</ul>
                <button type="button" class="booking-details-link" data-room-detail="${maLoaiPhong}">Xem ảnh &amp; chi tiết phòng</button>
            </div>
            <div class="booking-room-rate">
                ${promo ? (() => {
                    const q = typeof layThongTinSuatVoucher === 'function' ? layThongTinSuatVoucher(promo) : null;
                    const qText = q && q.limit > 0 ? ` · Còn ${q.remaining}/${q.limit} suất` : '';
                    return `<span class="rate-promo-pill">Đã giật mã ${escapeHTML(promo.code)} · Giảm ${Number(promo.percent)}%${escapeHTML(qText)}</span>`;
                })() : '<span class="eyebrow">Giá tiêu chuẩn</span>'}
                <div class="rate-price-row">
                    ${promo ? `<span class="rate-original">${formatTien(baseRate)}</span>` : ''}
                    <strong>${formatTien(effectiveRate)}</strong>
                    <small>/ đêm</small>
                </div>
                <p class="rate-stay-total">Tạm tính ${search.nights} đêm · ${search.rooms} phòng: <strong>${formatTien(totalEstimate)}</strong></p>
                ${statusReason ? `<p class="rate-warning">${escapeHTML(statusReason)}</p>` : ''}
                <button type="button" data-book-room="${maLoaiPhong}" ${disabled ? 'disabled' : ''}>${disabled ? 'Chưa phù hợp' : 'Đặt phòng ngay'}</button>
                <span class="rate-note">Thanh toán tại quầy lễ tân · Miễn phí hủy trước 24 giờ.</span>
            </div>
        </article>`;
    }).join('');
}

function moModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;

    if (id === 'profile-modal') taiDuLieuProfile();
    if (id === 'login-modal') document.getElementById('login-error')?.classList.add('hidden');
    if (id === 'register-modal') document.getElementById('register-error')?.classList.add('hidden');
    if (id === 'forgot-password-modal') {
        document.getElementById('forgot-msg')?.classList.add('hidden');
        document.getElementById('forgot-success-action')?.classList.add('hidden');
    }

    modal.classList.remove('hidden');
}

function dongModal(id) {
    document.getElementById(id)?.classList.add('hidden');
}

function moDangKyTuDangNhap() {
    dongModal('login-modal');
    moModal('register-modal');
}

function moDangNhapTuDangKy() {
    dongModal('register-modal');
    moModal('login-modal');
}

function moQuenMatKhauTuDangNhap() {
    const curUser = document.getElementById('login-username')?.value.trim() || '';
    dongModal('login-modal');
    moModal('forgot-password-modal');
    const idInput = document.getElementById('forgot-identifier');
    if (idInput && !idInput.value && curUser) idInput.value = curUser;
    idInput?.focus();
}

function moDangNhapTuQuenMatKhau() {
    dongModal('forgot-password-modal');
    moModal('login-modal');
    if (lastResetLoginUsername) {
        const userInput = document.getElementById('login-username');
        const passInput = document.getElementById('login-password');
        if (userInput) userInput.value = lastResetLoginUsername;
        if (passInput) {
            passInput.value = '';
            passInput.focus();
        }
        lastResetLoginUsername = '';
    }
}

function checkLoginStatus() {
    const currentUser = docDuLieu('CurrentUser', null);
    const guestMenu = document.getElementById('menu-guest');
    const userMenu = document.getElementById('menu-user');
    const displayName = document.getElementById('display-name');

    if (currentUser) {
        guestMenu?.classList.add('hidden');
        userMenu?.classList.remove('hidden');
        if (displayName) displayName.innerText = currentUser.HoTen.split(' ').pop();
    } else {
        guestMenu?.classList.remove('hidden');
        userMenu?.classList.add('hidden');
        if (displayName) displayName.innerText = '';
    }
    window.dispatchEvent(new Event('ssa-auth-change'));
}

function hienLoiDangNhap(message) {
    const el = document.getElementById('login-error');
    if (!el) return;
    el.innerText = message;
    el.classList.remove('hidden');
}

async function xuLyDangNhap(e) {
    e.preventDefault();

    const username = document.getElementById('login-username').value.trim().toLowerCase();
    const password = document.getElementById('login-password').value;
    const submitBtn = e.submitter || e.target.querySelector('button[type=submit]');
    document.getElementById('login-error')?.classList.add('hidden');

    if (!window.SSASync?.serverMode) {
        hienLoiDangNhap('Tính năng đăng nhập yêu cầu kết nối máy chủ bảo mật (Node/SQLite).');
        return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
        const res = await fetch('/api/auth/customer/login', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.user) {
            hienLoiDangNhap(data.error || 'Tên đăng nhập hoặc mật khẩu không đúng.');
            return;
        }
        luuDuLieu('CurrentUser', data.user);
        await window.SSASync.refresh(false);
        document.getElementById('login-form')?.reset();
        dongModal('login-modal');
        checkLoginStatus();
        taiDuLieuProfile();
        renderRooms();
        hienThongBao(`Chào mừng ${data.user.HoTen} quay trở lại SSA Hotel.`);
        tiepTucDatPhongSauDangNhap();
    } catch {
        hienLoiDangNhap('Không thể kết nối máy chủ xác thực. Vui lòng thử lại.');
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
}

function hienLoiDangKy(message) {
    const error = document.getElementById('register-error');
    if (!error) return;

    error.innerText = message;
    error.classList.remove('hidden');
}

async function xuLyDangKy(e) {
    e.preventDefault();

    const name = document.getElementById('reg-name').value.trim();
    const phone = document.getElementById('reg-phone').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const username = document.getElementById('reg-username').value.trim().toLowerCase();
    const password = document.getElementById('reg-password').value;
    const confirmPassword = document.getElementById('reg-password-confirm').value;
    const error = document.getElementById('register-error');
    const submitBtn = e.submitter || e.target.querySelector('button[type=submit]');

    error?.classList.add('hidden');

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        hienLoiDangKy('Địa chỉ email không hợp lệ. Vui lòng kiểm tra lại.');
        return;
    }

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        hienLoiDangKy('Tên đăng nhập chỉ dùng chữ, số, dấu gạch dưới và dài 3–20 ký tự.');
        return;
    }

    if (password.length < 6 || password.length > 100) {
        hienLoiDangKy('Mật khẩu phải từ 6 đến 100 ký tự.');
        return;
    }

    if (password !== confirmPassword) {
        hienLoiDangKy('Mật khẩu nhập lại chưa khớp.');
        return;
    }

    if (!window.SSASync?.serverMode) {
        hienLoiDangKy('Tính năng đăng ký yêu cầu kết nối máy chủ bảo mật (Node/SQLite).');
        return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
        const res = await fetch('/api/auth/customer/register', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ HoTen: name, SDT: phone, Email: email, username, password })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.user) {
            hienLoiDangKy(data.error || 'Không thể tạo tài khoản. Vui lòng thử lại.');
            return;
        }
        luuDuLieu('CurrentUser', data.user);
        await window.SSASync.refresh(false);
        document.getElementById('register-form')?.reset();
        dongModal('register-modal');
        checkLoginStatus();
        taiDuLieuProfile();
        renderRooms();
        hienThongBao(`Tạo tài khoản thành công. Xin chào ${data.user.HoTen}!`);
        tiepTucDatPhongSauDangNhap();
    } catch {
        hienLoiDangKy('Không thể kết nối máy chủ xác thực. Vui lòng thử lại.');
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
}

async function xuLyDangXuat() {
    loaiPhongChoDangNhap = null;
    if (window.SSASync?.serverMode) {
        try {
            await fetch('/api/auth/customer/logout', { method: 'POST', credentials: 'same-origin' });
        } catch {}
    }
    localStorage.removeItem('CurrentUser');
    if (window.SSASync?.serverMode) {
        await window.SSASync.refresh(false);
        window.SSASync.notifyAuthChange?.();
    }
    checkLoginStatus();
    taiDuLieuProfile();
    if (typeof xoaTrangThaiVoucherKhiDangXuat === 'function') xoaTrangThaiVoucherKhiDangXuat();
    hienThongBao('Bạn đã đăng xuất khỏi tài khoản.');
}

function taiDuLieuProfile() {
    const user = docDuLieu('CurrentUser', null);
    const historyList = document.getElementById('history-list');

    if (!user) {
        if (document.getElementById('prof-name')) document.getElementById('prof-name').innerText = '---';
        if (document.getElementById('prof-phone')) document.getElementById('prof-phone').innerText = '---';
        if (document.getElementById('prof-email')) document.getElementById('prof-email').innerText = '---';
        if (historyList) historyList.innerHTML = '<p class="text-sm text-gray-500 mt-2">Vui lòng đăng nhập để xem lịch sử lưu trú.</p>';
        return;
    }

    document.getElementById('prof-name').innerText = user.HoTen;
    document.getElementById('prof-phone').innerText = user.SDT;
    document.getElementById('prof-email').innerText = user.Email || 'Chưa cập nhật';
}

function hienThongBaoDoiMatKhauKhach(message, isError = false) {
    const el = document.getElementById('guest-pass-msg');
    if (!el) return;
    el.innerText = message;
    el.classList.remove('hidden', 'text-red-600', 'text-[#1d6342]');
    el.classList.add(isError ? 'text-red-600' : 'text-[#1d6342]');
}

async function xuLyDoiMatKhauKhach(e) {
    e.preventDefault();
    const curPass = document.getElementById('guest-cur-pass')?.value || '';
    const newPass = document.getElementById('guest-new-pass')?.value || '';
    const confirmPass = document.getElementById('guest-confirm-pass')?.value || '';
    const submitBtn = e.submitter || e.target?.querySelector('button[type=submit]');

    if (!window.SSASync?.serverMode) {
        hienThongBaoDoiMatKhauKhach('Tính năng đổi mật khẩu yêu cầu kết nối máy chủ bảo mật.', true);
        return;
    }
    if (newPass.length < 6 || !/[A-Za-z]/.test(newPass) || !/\d/.test(newPass)) {
        hienThongBaoDoiMatKhauKhach('Mật khẩu mới phải tối thiểu 6 ký tự, gồm cả chữ cái và chữ số.', true);
        return;
    }
    if (newPass !== confirmPass) {
        hienThongBaoDoiMatKhauKhach('Mật khẩu nhập lại chưa khớp.', true);
        return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
        const res = await fetch('/api/auth/customer/change-password', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword: curPass, newPassword: newPass })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            hienThongBaoDoiMatKhauKhach(data.error || 'Không thể đổi mật khẩu.', true);
            return;
        }
        document.getElementById('guest-change-pass-form')?.reset();
        hienThongBaoDoiMatKhauKhach('Đổi mật khẩu thành công. Các phiên trên thiết bị khác đã được đăng xuất.', false);
        hienThongBao('Đã cập nhật mật khẩu tài khoản thành công.');
    } catch {
        hienThongBaoDoiMatKhauKhach('Không thể kết nối máy chủ để đổi mật khẩu.', true);
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
}

async function xuLyDangXuatTatCaKhach() {
    if (!window.SSASync?.serverMode) return;
    if (!confirm('Bạn có chắc muốn thu hồi và đăng xuất tài khoản khỏi tất cả trình duyệt/thiết bị không?')) return;
    try {
        await fetch('/api/auth/customer/logout-all', { method: 'POST', credentials: 'same-origin' });
    } catch {}
    localStorage.removeItem('CurrentUser');
    await window.SSASync.refresh(false);
    window.SSASync.notifyAuthChange?.();
    dongModal('profile-modal');
    checkLoginStatus();
    taiDuLieuProfile();
    if (typeof xoaTrangThaiVoucherKhiDangXuat === 'function') xoaTrangThaiVoucherKhiDangXuat();
    hienThongBao('Đã thu hồi toàn bộ phiên đăng nhập trên mọi thiết bị.');
}

let forgotOtpTimer = null;
let forgotOtpExpiryTimer = null;
let forgotOtpIssuedIdentifier = '';
let lastResetLoginUsername = '';

function hienThongBaoQuenMatKhau(message, isError = false) {
    const el = document.getElementById('forgot-msg');
    if (!el) return;
    el.innerText = message;
    el.classList.remove('hidden', 'text-red-600', 'text-[#1d6342]');
    el.classList.add(isError ? 'text-red-600' : 'text-[#1d6342]');
}

function chuanHoaNhapMaOtp(input) {
    if (!input) return;
    const digits = String(input.value || '').replace(/\D/g, '').slice(0, 6);
    if (input.value !== digits) input.value = digits;
}

function dungDemNguocHieuLucOtp() {
    clearInterval(forgotOtpExpiryTimer);
    forgotOtpExpiryTimer = null;
}

function dungBoDemOtpQuenMatKhau() {
    clearInterval(forgotOtpTimer);
    forgotOtpTimer = null;
    dungDemNguocHieuLucOtp();
    const btn = document.getElementById('btn-send-forgot-otp');
    if (btn) {
        btn.disabled = false;
        btn.innerText = 'Lấy mã';
    }
}

function xuLyDoiDinhDanhQuenMatKhau() {
    const cur = (document.getElementById('forgot-identifier')?.value.trim() || '').toLowerCase();
    if (forgotOtpIssuedIdentifier && cur !== forgotOtpIssuedIdentifier) {
        document.getElementById('forgot-otp-notice')?.classList.add('hidden');
        dungDemNguocHieuLucOtp();
        forgotOtpIssuedIdentifier = '';
    }
    document.getElementById('forgot-success-action')?.classList.add('hidden');
}

function batDemNguocLayMaOtp(seconds = 45) {
    const btn = document.getElementById('btn-send-forgot-otp');
    if (!btn) return;
    clearInterval(forgotOtpTimer);
    let left = Math.max(1, Math.ceil(Number(seconds) || 45));
    btn.disabled = true;
    btn.innerText = `Gửi lại (${left}s)`;
    forgotOtpTimer = setInterval(() => {
        left -= 1;
        if (left <= 0) {
            clearInterval(forgotOtpTimer);
            forgotOtpTimer = null;
            btn.disabled = false;
            btn.innerText = 'Lấy mã';
        } else {
            btn.innerText = `Gửi lại (${left}s)`;
        }
    }, 1000);
}

function batDemNguocHieuLucOtp(expiresAtMs) {
    dungDemNguocHieuLucOtp();
    const targetMs = Number(expiresAtMs || 0);
    if (!targetMs) return;
    const renderTick = () => {
        const el = document.getElementById('forgot-otp-expiry');
        if (!el) {
            dungDemNguocHieuLucOtp();
            return;
        }
        const remainSec = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
        if (remainSec <= 0) {
            dungDemNguocHieuLucOtp();
            el.className = 'text-red-600 font-medium';
            el.innerText = 'Mã OTP đã hết hiệu lực. Vui lòng bấm "Lấy mã" để nhận mã mới.';
            return;
        }
        const mm = String(Math.floor(remainSec / 60)).padStart(2, '0');
        const ss = String(remainSec % 60).padStart(2, '0');
        el.className = 'text-gray-600';
        el.innerText = `Thời gian hiệu lực còn lại: ${mm}:${ss}`;
    };
    renderTick();
    forgotOtpExpiryTimer = setInterval(renderTick, 1000);
}

async function guiMaOtpQuenMatKhau() {
    const identifier = document.getElementById('forgot-identifier')?.value.trim() || '';
    const notice = document.getElementById('forgot-otp-notice');
    const btn = document.getElementById('btn-send-forgot-otp');
    document.getElementById('forgot-msg')?.classList.add('hidden');
    document.getElementById('forgot-success-action')?.classList.add('hidden');

    if (!identifier) {
        hienThongBaoQuenMatKhau('Vui lòng nhập email hoặc tên đăng nhập trước khi lấy mã.', true);
        return;
    }
    if (!window.SSASync?.serverMode) {
        hienThongBaoQuenMatKhau('Tính năng gửi mã qua email yêu cầu kết nối máy chủ bảo mật.', true);
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerText = 'Đang gửi...';
    }
    try {
        const res = await fetch('/api/auth/customer/forgot-password/request', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            if (notice) notice.classList.add('hidden');
            dungDemNguocHieuLucOtp();
            hienThongBaoQuenMatKhau(data.error || 'Không thể gửi mã xác thực.', true);
            if (res.status === 429 && Number(data.retryAfterSec) > 0) {
                batDemNguocLayMaOtp(Number(data.retryAfterSec));
            } else if (btn) {
                btn.disabled = false;
                btn.innerText = 'Lấy mã';
            }
            return;
        }
        forgotOtpIssuedIdentifier = identifier.toLowerCase();
        if (notice) {
            const expiryHtml = '<p id="forgot-otp-expiry" class="text-gray-600"></p>';
            notice.innerHTML = data.demoOtp
                ? `<p class="font-semibold text-[#1d6342]">${escapeHTML(data.message)}</p><p>Mã xác thực 6 số: <strong class="font-mono text-base tracking-[0.2em] text-[#1f332b] select-all">${escapeHTML(data.demoOtp)}</strong></p>${expiryHtml}`
                : `<p class="font-semibold text-[#1d6342]">${escapeHTML(data.message)}</p><p class="text-gray-500">Vui lòng kiểm tra hộp thư đến (hoặc mục Thư rác / Spam) để lấy mã 6 chữ số.</p>${expiryHtml}`;
            notice.classList.remove('hidden');
        }
        const expiresAt = Number(data.expiresAt) || (Date.now() + Number(data.ttlSeconds || 600) * 1000);
        batDemNguocHieuLucOtp(expiresAt);
        document.getElementById('forgot-otp')?.focus();
        batDemNguocLayMaOtp(Number(data.cooldownSeconds || 45));
    } catch {
        hienThongBaoQuenMatKhau('Không thể kết nối máy chủ để gửi mã xác thực.', true);
        if (btn) {
            btn.disabled = false;
            btn.innerText = 'Lấy mã';
        }
    }
}

async function xuLyDatLaiMatKhauBangEmailOtp(e) {
    e.preventDefault();
    const identifier = document.getElementById('forgot-identifier')?.value.trim() || '';
    const otpInput = document.getElementById('forgot-otp');
    const otp = String(otpInput?.value || '').replace(/\D/g, '');
    if (otpInput && otpInput.value !== otp) otpInput.value = otp;
    const newPassword = document.getElementById('forgot-new-pass')?.value || '';
    const confirmPassword = document.getElementById('forgot-confirm-pass')?.value || '';

    if (!identifier) {
        hienThongBaoQuenMatKhau('Vui lòng nhập email hoặc tên đăng nhập.', true);
        return;
    }
    if (!/^\d{6}$/.test(otp)) {
        hienThongBaoQuenMatKhau('Vui lòng nhập đúng mã xác thực gồm 6 chữ số.', true);
        otpInput?.focus();
        return;
    }
    if (newPassword.length < 6 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
        hienThongBaoQuenMatKhau('Mật khẩu mới phải tối thiểu 6 ký tự, gồm cả chữ cái và chữ số.', true);
        return;
    }
    if (newPassword !== confirmPassword) {
        hienThongBaoQuenMatKhau('Mật khẩu nhập lại chưa khớp.', true);
        return;
    }
    const btn = e.submitter || e.target?.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
    try {
        const res = await fetch('/api/auth/customer/forgot-password/reset', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier, otp, newPassword })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            hienThongBaoQuenMatKhau(data.error || 'Không thể đặt lại mật khẩu.', true);
            return;
        }
        lastResetLoginUsername = String(data.username || identifier).trim();
        forgotOtpIssuedIdentifier = '';
        e.target.reset();
        dungBoDemOtpQuenMatKhau();
        document.getElementById('forgot-otp-notice')?.classList.add('hidden');
        document.getElementById('forgot-success-action')?.classList.remove('hidden');
        hienThongBaoQuenMatKhau(data.message || 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.', false);
        hienThongBao('Đặt lại mật khẩu thành công.');
    } catch {
        hienThongBaoQuenMatKhau('Không thể kết nối máy chủ.', true);
    } finally {
        if (btn) btn.disabled = false;
    }
}

// ==========================================
// 4. NGHIEP VU DAT PHONG
// ==========================================
function chuanBiDatPhong(maLoaiPhong) {
    const user = docDuLieu('CurrentUser', null);
    if (!user) {
        window.maVoucherChoDangNhap = null;
        loaiPhongChoDangNhap = maLoaiPhong;
        hienThongBao('Vui lòng đăng nhập hoặc tạo tài khoản để hoàn tất đặt phòng.');
        moModal('login-modal');
        return;
    }

    const roomType = timLoaiPhong(maLoaiPhong);
    if (!roomType) {
        hienThongBao('Không tìm thấy hạng phòng này.', true);
        return;
    }

    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const search = layTieuChiTimPhong();
    const checkInDate = search.valid ? search.start : formatNgayISO(today);
    const checkOutDate = search.valid ? search.end : formatNgayISO(tomorrow);

    document.getElementById('booking-room-id').value = maLoaiPhong;
    document.getElementById('booking-room-name').innerText = roomType.TenLoai;
    const roomImage = document.getElementById('booking-room-image');
    roomImage.src = layAnhChinhPhong(roomType);
    roomImage.alt = roomType.TenLoai;
    document.getElementById('booking-room-facts').textContent = `${roomType.DienTich || '34 m²'} · ${roomType.Giuong || 'Giường lớn'} · Tối đa ${roomType.SucChua || 2} khách/phòng`;
    document.getElementById('booking-room-description').textContent = roomType.MoTa || '';
    document.getElementById('booking-room-amenities').replaceChildren(...(Array.isArray(roomType.TienNghi) ? roomType.TienNghi.slice(0, 5) : []).map(item => {
        const li = document.createElement('li');
        li.textContent = item;
        return li;
    }));
    document.getElementById('bk-name').value = user.HoTen;
    document.getElementById('bk-phone').value = user.SDT;
    document.getElementById('bk-email').value = user.Email || '';
    document.getElementById('bk-note') && (document.getElementById('bk-note').value = '');
    const roomsInput = document.getElementById('bk-rooms');
    const roomsMaxField = document.getElementById('bk-rooms-max');
    if (roomsInput) {
        const avail = demPhongTrongKhoangNgay(maLoaiPhong, checkInDate, checkOutDate);
        roomsInput.value = search.valid ? search.rooms : 1;
        roomsInput.max = Math.max(1, avail);
        if (roomsMaxField) roomsMaxField.value = avail;
    }

    const checkInInput = document.getElementById('bk-checkin');
    const checkOutInput = document.getElementById('bk-checkout');
    const guestsInput = document.getElementById('bk-guests');

    const minDate = (typeof guestPms !== 'undefined' && guestPms.load().extra.businessDate) || formatNgayISO(today);
    checkInInput.min = minDate;
    checkOutInput.min = ngayKeTiep(checkInDate);
    checkInInput.value = checkInDate;
    checkOutInput.value = checkOutDate;

    guestsInput.max = roomType.SucChua || 6;
    guestsInput.value = Math.min(search.valid ? search.adults + search.children : 2, roomType.SucChua || 6);

    capNhatTomTatDatPhong();
    moModal('booking-modal');
}

function capNhatTomTatDatPhong() {
    // Được ghi đè bởi workflows.js để tính giá, thuế và khuyến mãi đồng nhất với PMS
}

function xuLyDatPhong(e) {
    e.preventDefault();
}

// =============================
// Room detail modal & carousel
// =============================
const roomModalState = { images: [], idx: 0, currentType: null };

function escapeHTML(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function openRoomModal(maLoaiPhong) {
    const roomType = timLoaiPhong(maLoaiPhong);
    if (!roomType) return hienThongBao('Không tìm thấy hạng phòng.', true);

    const imgs = Array.isArray(roomType.img) ? roomType.img : String(roomType.img || '').split(',').map(s => s.trim()).filter(Boolean);
    roomModalState.images = imgs.length ? imgs : ['assets/hotel-hero.webp'];
    roomModalState.idx = 0;
    roomModalState.currentType = roomType;

    document.getElementById('detail-room-name').innerText = roomType.TenLoai || '';
    document.getElementById('detail-room-price').innerText = formatTien(roomType.GiaTieuChuan || 0);
    document.getElementById('detail-room-cap').innerText = roomType.SucChua || 1;
    document.getElementById('detail-room-area').innerText = `Diện tích: ${roomType.DienTich || '-'} · ${roomType.Giuong || ''}`;
    document.getElementById('detail-room-short').innerText = roomType.MoTa || '';

    const detailBookBtn = document.getElementById('detail-book-btn');
    if (detailBookBtn) {
        detailBookBtn.onclick = () => {
            dongModal('room-detail-modal');
            chuanBiDatPhong(roomType.MaLoaiPhong);
        };
    }

    updateRoomModalImages();

    const amenitiesEl = document.getElementById('detail-room-amenities');
    const amenities = Array.isArray(roomType.TienNghi) && roomType.TienNghi.length ? roomType.TienNghi : ['Wi-Fi tốc độ cao', 'Bàn làm việc', 'Minibar', 'Két sắt'];
    amenitiesEl.innerHTML = amenities.map(a => `<li>${escapeHTML(a)}</li>`).join('');

    const longEl = document.getElementById('detail-room-long');
    const paragraphs = Array.isArray(roomType.MoTaChiTiet) && roomType.MoTaChiTiet.length
        ? roomType.MoTaChiTiet
        : [roomType.MoTa || 'Không gian lưu trú tiện nghi tại SSA Hotel.', 'Nhận phòng từ 14:00, trả phòng trước 12:00. Thanh toán trực tiếp tại quầy lễ tân.'];
    longEl.innerHTML = paragraphs.map(p => `<p>${escapeHTML(p)}</p>`).join('');

    moModal('room-detail-modal');
}

function updateRoomModalImages() {
    const imgs = roomModalState.images;
    const idx = roomModalState.idx || 0;
    const main = document.getElementById('detail-main-img');
    const thumbs = document.getElementById('detail-thumbnails');
    if (main) main.src = imgs[idx] || '';
    if (thumbs) {
        thumbs.innerHTML = imgs.map((u, i) => `
            <img src="${escapeHTML(u)}" alt="Ảnh phòng ${i + 1}" onclick="(function(){roomModalState.idx=${i}; updateRoomModalImages();})();" class="w-20 h-14 object-cover cursor-pointer border ${i === idx ? 'border-[#1f332b] border-2' : 'border-[#dedbd1]'}">
        `).join('');
    }
}

function roomCarouselNext() {
    if (!roomModalState.images.length) return;
    roomModalState.idx = (roomModalState.idx + 1) % roomModalState.images.length;
    updateRoomModalImages();
}

function roomCarouselPrev() {
    if (!roomModalState.images.length) return;
    roomModalState.idx = (roomModalState.idx - 1 + roomModalState.images.length) % roomModalState.images.length;
    updateRoomModalImages();
}

function ganSuKienForm() {
    document.getElementById('bk-checkin')?.addEventListener('change', () => {
        const checkInInput = document.getElementById('bk-checkin');
        const checkOutInput = document.getElementById('bk-checkout');
        const checkInDate = parseNgay(checkInInput.value);

        if (checkInDate) {
            const minCheckout = new Date(checkInDate);
            minCheckout.setDate(checkInDate.getDate() + 1);
            checkOutInput.min = formatNgayISO(minCheckout);

            if (!checkOutInput.value || parseNgay(checkOutInput.value) <= checkInDate) {
                checkOutInput.value = formatNgayISO(minCheckout);
            }
        }

        capNhatTomTatDatPhong();
    });

    document.getElementById('bk-checkout')?.addEventListener('change', capNhatTomTatDatPhong);
    document.getElementById('bk-guests')?.addEventListener('change', capNhatTomTatDatPhong);

    // Đóng modal khi bấm phím ESC hoặc click ra ngoài vùng hộp thoại
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        ['login-modal', 'register-modal', 'forgot-password-modal', 'profile-modal', 'room-detail-modal', 'booking-modal'].forEach(dongModal);
    });
    ['login-modal', 'register-modal', 'forgot-password-modal', 'profile-modal', 'room-detail-modal'].forEach(id => {
        const el = document.getElementById(id);
        el?.addEventListener('click', e => { if (e.target === el) dongModal(id); });
    });

    // Cuộn mượt theo liên kết nội bộ nhưng giữ sạch thanh địa chỉ (không gắn /#location, /#booking...)
    document.addEventListener('click', e => {
        const link = e.target.closest('a[href^="#"]');
        if (!link) return;
        const href = link.getAttribute('href') || '';
        if (href.length <= 1) return;
        const target = document.getElementById(href.slice(1));
        if (!target) return;
        e.preventDefault();
        if (href === '#home') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        if (window.location.hash) {
            history.replaceState(null, '', window.location.pathname + window.location.search);
        }
        requestAnimationFrame(hienThiTrangKhachHang);
    });
}

window.addEventListener('DOMContentLoaded', () => {
    initDB();
    khoiTaoTimPhong();
    renderRooms();
    checkLoginStatus();
    taiDuLieuProfile();
    ganSuKienForm();
    if (window.location.hash && window.location.hash.length > 1) {
        const initialTarget = document.getElementById(window.location.hash.slice(1));
        if (initialTarget) initialTarget.scrollIntoView({ behavior: 'auto', block: 'start' });
        history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    hienThiTrangKhachHang();
});

window.addEventListener('scroll', hienThiTrangKhachHang, { passive: true });
window.addEventListener('hashchange', () => requestAnimationFrame(hienThiTrangKhachHang));
