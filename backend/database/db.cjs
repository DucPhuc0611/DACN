'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const sec = require('../security.cjs');

const DB_DIR = __dirname;
const DB_FILE = process.env.SSA_DB_PATH || path.join(DB_DIR, 'ssa_hotel.db');
const SCHEMA_FILE = path.join(DB_DIR, 'schema.sql');
const MSSQL_LIVE_FILE = path.join(DB_DIR, 'live_data_sqlserver.sql');
const MSSQL_SERVER = process.env.SSA_MSSQL_SERVER || '.\\SQLEXPRESS';

const ALLOWED_KEYS = new Set([
    'KhachHang',
    'NhanVien',
    'LoaiPhong',
    'Phong',
    'PhieuDatPhong',
    'SuCoKyThuat',
    'SSA_Workflows_v1',
    'SSA_Reviews_v1',
    'SSA_UserVouchers_v1'
]);

// Luôn lấy ngày theo múi giờ Việt Nam (UTC+7) để không bị lệch 1 ngày khi deploy trên server UTC
const todayStr = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

const SEED_DATA = () => ({
    KhachHang: [
        {
            MaKH: 'KH01',
            username: 'phuc',
            password: '123',
            HoTen: 'Hoàng Gia Đức Phúc',
            SDT: '0901234567',
            Email: 'phuc@hutech.edu.vn'
        },
        {
            MaKH: 'KH02',
            username: 'long',
            password: '123',
            HoTen: 'Đặng Ngọc Kim Long',
            SDT: '0971616851',
            Email: 'q8.kimlong@gmail.com'
        }
    ],
    NhanVien: [
        { MaNV: 'NV01', HoTen: 'Ban Giám Đốc', PhongBan: 'Quản Trị', ChucDanh: 'admin', pass: '123' },
        { MaNV: 'NV02', HoTen: 'Nhân Viên Lễ Tân', PhongBan: 'Tiền Sảnh', ChucDanh: 'letan', pass: '123' },
        { MaNV: 'NV03', HoTen: 'Nhân Viên Buồng Phòng', PhongBan: 'Buồng Phòng', ChucDanh: 'buongphong', pass: '123' },
        { MaNV: 'NV04', HoTen: 'Kỹ Sư Kỹ Thuật', PhongBan: 'Kỹ Thuật', ChucDanh: 'kythuat', pass: '123' },
        { MaNV: 'truongca', HoTen: 'Trưởng Tiền Sảnh', PhongBan: 'Tiền Sảnh', ChucDanh: 'truongca', pass: '123' },
        { MaNV: 'giamsattang', HoTen: 'Giám Sát Tầng', PhongBan: 'Buồng Phòng', ChucDanh: 'giamsattang', pass: '123' },
        { MaNV: 'phucvu', HoTen: 'Nhân Viên Phục Vụ', PhongBan: 'Ẩm Thực', ChucDanh: 'phucvu', pass: '123' },
        { MaNV: 'thungan', HoTen: 'Thu Ngân Dịch Vụ', PhongBan: 'Tài Chính', ChucDanh: 'thungan', pass: '123' },
        { MaNV: 'kiemtoan', HoTen: 'Kiểm Toán Đêm', PhongBan: 'Tài Chính', ChucDanh: 'kiemtoan', pass: '123' },
        { MaNV: 'hanhly', HoTen: 'Nhân Viên Hành Lý', PhongBan: 'Tiền Sảnh', ChucDanh: 'hanhly', pass: '123' }
    ],
    LoaiPhong: [
        { MaLoaiPhong: 'LP_KING', TenLoai: 'Phòng Tiêu Chuẩn King', GiaSan: 100, GiaTieuChuan: 150, SucChua: 2 },
        { MaLoaiPhong: 'LP_TWIN', TenLoai: 'Phòng Cao Cấp Twin', GiaSan: 200, GiaTieuChuan: 280, SucChua: 4 },
        { MaLoaiPhong: 'LP_SUITE', TenLoai: 'SSA Executive Suite', GiaSan: 600, GiaTieuChuan: 850, SucChua: 6 }
    ],
    Phong: [
        { MaPhong: 'P101', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P102', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P103', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P104', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P105', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P106', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P201', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P202', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P203', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P204', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P205', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P206', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P301', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P302', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P303', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P304', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P401', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P402', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P403', MaLoaiPhong: 'LP_SUITE', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P501', MaLoaiPhong: 'LP_KING', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' },
        { MaPhong: 'P502', MaLoaiPhong: 'LP_TWIN', TrangThaiVeSinh: 'Sẵn Sàng Đón Khách' }
    ],
    PhieuDatPhong: [],
    SuCoKyThuat: [],
    SSA_Workflows_v1: {
        version: 1,
        businessDate: todayStr(),
        lines: [],
        payments: [],
        logs: [],
        reports: [],
        tasks: [],
        requests: [],
        invoices: [],
        orders: [],
        snapshots: [],
        nfcLogs: [],
        promotions: [
            {
                id: 'KM-SEED-1',
                code: 'SSA15',
                title: 'Đặt sớm trực tuyến',
                description: 'Áp dụng cho Phòng Tiêu Chuẩn King khi đặt trực tiếp trên website.',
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
                description: 'Giảm 10% giá phòng cho hạng Phòng Cao Cấp Twin (tối đa 4 khách).',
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
                description: 'Ưu đãi 12% cho SSA Executive Suite kèm bữa sáng và nhận phòng linh hoạt.',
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
        ],
        supplies: [],
        settings: { tax: 0, credit: 2000 },
        menu: [
            { id: 'BREAKFAST', name: 'Ăn sáng buffet', price: 15, cost: 5, kind: 'service' },
            { id: 'PHO', name: 'Phở bò đặc biệt SSA', price: 12, cost: 4, kind: 'service' },
            { id: 'COFFEE', name: 'Cà phê sữa đá Sài Gòn', price: 5, cost: 1.5, kind: 'service' },
            { id: 'SPA60', name: 'Spa thư giãn 60 phút', price: 45, cost: 15, kind: 'service' },
            { id: 'WATER', name: 'Nước suối', price: 2, cost: 0.5, kind: 'minibar' },
            { id: 'SODA', name: 'Nước ngọt lon', price: 3, cost: 1, kind: 'minibar' }
        ]
    }
});

let db;
let stateVersion = 1;

function qN(v) {
    return "N'" + String(v ?? '').replaceAll("'", "''") + "'";
}

function qS(v) {
    return "'" + String(v ?? '').replaceAll("'", "''") + "'";
}

function qNum(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
}

function syncToSqlServer(data) {
    if (process.env.SSA_ENABLE_MSSQL_SYNC !== '1' || process.env.NODE_ENV === 'test') return;
    const { customers, staff, types, rooms, bookings, incidents, extra } = data;
    const lines = [
        'IF DB_ID(\'SSA_Hotel_PMS\') IS NOT NULL BEGIN',
        'USE SSA_Hotel_PMS;',
        'DELETE FROM HOADONTONG;',
        'DELETE FROM PHIEUDICHVU;',
        'DELETE FROM PHIEUTIEUHAO;',
        'DELETE FROM PHIEUBAOTRI;',
        'DELETE FROM PHIEUDATPHONG;',
        'DELETE FROM PHONG;',
        'DELETE FROM LOAIPHONG;',
        'DELETE FROM NHANVIEN;',
        'DELETE FROM KHACHHANG;',
        'DELETE FROM BAOCAOKIEMTOAN;'
    ];

    for (const c of customers) {
        lines.push(`INSERT INTO KHACHHANG (MaKH, HoTen, NgaySinh, SoGiayTo, SDT, Email, TaiKhoan, MatKhau) VALUES (${qS(c.MaKH)}, ${qN(c.HoTen)}, ${qS(c.NgaySinh || '1999-01-01')}, ${qS(c.SoGiayTo || '079203001234')}, ${qS(c.SDT || '0900000000')}, ${qS(c.Email || '')}, ${qS(c.username || '')}, ${qS(c.password || '')});`);
    }
    for (const s of staff) {
        lines.push(`INSERT INTO NHANVIEN (MaNV, HoTen, PhongBan, ChucDanh, MatKhau) VALUES (${qS(s.MaNV)}, ${qN(s.HoTen)}, ${qN(s.PhongBan || 'Vận Hành')}, ${qN(s.ChucDanh || 'letan')}, ${qS(s.pass || '123')});`);
    }
    for (const t of types) {
        const floor = qNum(t.GiaSan, 0);
        const rate = Math.max(floor, qNum(t.GiaTieuChuan, 100));
        lines.push(`INSERT INTO LOAIPHONG (MaLoaiPhong, TenLoai, SucChua, GiaSan, GiaTieuChuan) VALUES (${qS(t.MaLoaiPhong)}, ${qN(t.TenLoai)}, ${Math.max(1, qNum(t.SucChua, 2))}, ${floor}, ${rate});`);
    }
    for (const r of rooms) {
        lines.push(`INSERT INTO PHONG (MaPhong, MaLoaiPhong, TrangThaiVeSinh) VALUES (${qS(r.MaPhong)}, ${qS(r.MaLoaiPhong)}, ${qN(r.TrangThaiVeSinh || 'Sẵn Sàng Đón Khách')});`);
    }
    for (const b of bookings) {
        lines.push(`INSERT INTO PHIEUDATPHONG (MaPDP, MaKH, MaPhong, MaLoaiPhong, NgayNhanDuKien, NgayTraDuKien, SoDem, SoLuongKhach, DonGia, TongTienDuKien, TienCoc, TrangThai, GiayTo, QuyenMoPhong, KhaiBaoTamTru, GhiChu) VALUES (${qS(b.MaPDP)}, ${qS(b.MaKH)}, ${qS(b.MaPhong)}, ${qS(b.MaLoaiPhong)}, ${qS(b.NgayNhanDuKien || todayStr())}, ${qS(b.NgayTraDuKien || todayStr())}, ${Math.max(1, qNum(b.SoDem, 1))}, ${Math.max(1, qNum(b.SoKhach, 1))}, ${qNum(b.DonGia)}, ${qNum(b.TongTienDuKien)}, ${qNum(b.TienCoc)}, ${qN(b.TrangThai || 'Chờ nhận phòng')}, ${qN(b.GiayTo || '')}, ${qN(b.QuyenMoPhong || '')}, ${qN(b.KhaiBaoTamTru ? JSON.stringify(b.KhaiBaoTamTru) : '')}, ${qN(b.GhiChu || '')});`);
    }
    for (const line of (extra.lines || [])) {
        const cleanLabel = String(line.label || '').slice(0, 100);
        if (line.kind === 'minibar') {
            lines.push(`INSERT INTO PHIEUTIEUHAO (MaPTH, MaPDP, MaSanPham, SoLuong, DonGia, ThanhTien, ThoiGian) VALUES (${qS(line.id)}, ${qS(line.booking)}, ${qN(cleanLabel)}, ${Math.max(1, qNum(line.quantity, 1))}, ${qNum(line.unitPrice ?? line.amount)}, ${qNum(line.amount)}, ${qS(line.date || todayStr())});`);
        } else {
            lines.push(`INSERT INTO PHIEUDICHVU (MaPDV, MaPDP, ThoiGian, TenDichVu, SoLuong, DonGia, ThanhTien, KhachXacNhan) VALUES (${qS(line.id)}, ${qS(line.booking)}, ${qS(line.date || todayStr())}, ${qN(cleanLabel)}, ${Math.max(1, qNum(line.quantity, 1))}, ${qNum(line.unitPrice ?? line.amount)}, ${qNum(line.amount)}, ${qN(String(line.confirmedBy || '').slice(0, 100))});`);
        }
    }
    for (const i of incidents) {
        lines.push(`INSERT INTO PHIEUBAOTRI (MaPBT, MaPhong, MaThietBi, MaNV, MoTa, ThoiGianBao, ThoiGianHoanTat, TrangThai) VALUES (${qS(i.MaSC)}, ${i.MaPhong ? qS(i.MaPhong) : 'NULL'}, ${qN(i.NhomSuCo || i.KhuVuc || 'Thiết bị')}, ${qS(i.MaNVBao || 'NV01')}, ${qN(i.MoTa)}, ${qS(i.NgayTao || '')}, ${qS(i.NgayCapNhat || '')}, ${qN(i.TrangThai)});`);
    }
    for (const inv of (extra.invoices || [])) {
        lines.push(`INSERT INTO HOADONTONG (MaHD, MaPDP, TongTienPhong, TongTienDichVu, Thue, TienCocCanTru, SoTienQuyetToan, PhuongThucThanhToan, MaGiaoDich, NgayThanhToan) VALUES (${qS(inv.id)}, ${qS(inv.booking)}, ${qNum(inv.roomTotal)}, ${qNum(inv.service)}, ${qNum(inv.tax)}, ${qNum(inv.deposit)}, ${qNum(inv.due)}, ${qN(String(inv.payment?.method || 'Tiền mặt').slice(0, 50))}, ${qN(String(inv.payment?.ref || '').slice(0, 100))}, ${qS(inv.issuedAt || inv.date || todayStr())});`);
    }
    for (const r of (extra.reports || [])) {
        const roomRev = qNum(r.roomRevenue);
        const svcRev = qNum(r.services);
        lines.push(`INSERT INTO BAOCAOKIEMTOAN (MaKy, NgayChotSo, TongDoanhThu, DoanhThuPhong, DoanhThuDV, ThucThu, TyLeLapDay, TrangThai) VALUES (${qS(r.id)}, ${qS(r.date || todayStr())}, ${roomRev + svcRev}, ${roomRev}, ${svcRev}, ${qNum(r.receipts)}, ${Math.min(100, Math.max(0, qNum(r.occupancy)))}, N'Đã khóa sổ');`);
    }
    lines.push('END');

    try {
        fs.writeFileSync(MSSQL_LIVE_FILE, lines.join('\n'), 'utf8');
        const child = spawn('sqlcmd', ['-S', MSSQL_SERVER, '-C', '-E', '-f', '65001', '-i', MSSQL_LIVE_FILE], {
            stdio: 'ignore',
            windowsHide: true
        });
        child.on('error', () => {});
    } catch {}
}

function ensureSeedCustomers() {
    const seedCustomers = SEED_DATA().KhachHang;
    const current = parseKey('KhachHang', []);
    if (!Array.isArray(current)) return;
    let changed = false;
    for (const sc of seedCustomers) {
        const exists = current.some(c =>
            c.MaKH === sc.MaKH ||
            String(c.username || '').toLowerCase() === String(sc.username || '').toLowerCase()
        );
        if (!exists) {
            current.push(sc);
            changed = true;
        }
    }
    if (changed) {
        const now = new Date().toISOString();
        db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
            .run('KhachHang', JSON.stringify(current), now);
        stateVersion += 1;
    }
}

function ensureCleanRoomStates() {
    const rooms = parseKey('Phong', []);
    if (!Array.isArray(rooms) || !rooms.length) return;
    const bookings = parseKey('PhieuDatPhong', []);
    const incidents = parseKey('SuCoKyThuat', []);
    const extra = parseKey('SSA_Workflows_v1', {}) || {};
    const hasHistory = (Array.isArray(bookings) && bookings.length > 0)
        || (Array.isArray(incidents) && incidents.length > 0)
        || (Array.isArray(extra.logs) && extra.logs.length > 0);
    const legacyDirty = new Set(['P105', 'P205', 'P303']);
    let changed = false;

    for (const room of rooms) {
        const hasStay = Array.isArray(bookings) && bookings.some(b => b.MaPhong === room.MaPhong && b.TrangThai === 'Đã nhận phòng');
        if (room.TrangThaiVeSinh === 'Đang sử dụng' && !hasStay) {
            room.TrangThaiVeSinh = 'Sẵn Sàng Đón Khách';
            changed = true;
        } else if (!hasHistory && legacyDirty.has(room.MaPhong) && room.TrangThaiVeSinh === 'Chưa dọn') {
            room.TrangThaiVeSinh = 'Sẵn Sàng Đón Khách';
            changed = true;
        }
    }

    if (changed) {
        const now = new Date().toISOString();
        db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
            .run('Phong', JSON.stringify(rooms), now);
        stateVersion += 1;
    }

    if (extra && Array.isArray(extra.promotions)) {
        const defaults = { LP_KING: 10, LP_TWIN: 8, LP_SUITE: 5 };
        let promoChanged = false;
        for (const p of extra.promotions) {
            if (!Number(p.dailyLimit)) {
                p.dailyLimit = defaults[p.type] || 8;
                promoChanged = true;
            }
            if (!p.usedByDate || typeof p.usedByDate !== 'object') {
                p.usedByDate = {};
                promoChanged = true;
            }
        }
        if (promoChanged) {
            const now = new Date().toISOString();
            db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
                .run('SSA_Workflows_v1', JSON.stringify(extra), now);
            stateVersion += 1;
        }
    }
}

function ensureHashedPasswords() {
    const now = new Date().toISOString();
    const upsert = db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)');

    const customers = parseKey('KhachHang', []);
    if (Array.isArray(customers)) {
        let changed = false;
        for (const c of customers) {
            if (c.password && !sec.isPasswordHashed(c.password)) {
                c.password = sec.hashPassword(c.password);
                changed = true;
            }
        }
        if (changed) {
            upsert.run('KhachHang', JSON.stringify(customers), now);
        }
    }

    const staff = parseKey('NhanVien', []);
    if (Array.isArray(staff)) {
        let changed = false;
        for (const s of staff) {
            if (s.pass && !sec.isPasswordHashed(s.pass)) {
                s.pass = sec.hashPassword(s.pass);
                changed = true;
            }
        }
        if (changed) {
            upsert.run('NhanVien', JSON.stringify(staff), now);
        }
    }
}

function ensureCurrentBusinessDate() {
    const extra = parseKey('SSA_Workflows_v1', null);
    if (!extra || typeof extra !== 'object') return;
    if (extra.reopenedDate && extra.reopenedDate === extra.businessDate) return;
    const today = todayStr();
    if (extra.businessDate && extra.businessDate >= today) return;
    const bookings = parseKey('PhieuDatPhong', []);
    const hasActiveStay = Array.isArray(bookings) && bookings.some(b => b.TrangThai === 'Đã nhận phòng');
    const hasOpenPastPos = Array.isArray(extra.orders) && extra.orders.some(o =>
        o.status === 'Chờ thanh toán' && String(o.date || '') < today
    );
    if (hasActiveStay || hasOpenPastPos) return;
    extra.businessDate = today;
    const now = new Date().toISOString();
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('SSA_Workflows_v1', JSON.stringify(extra), now);
    stateVersion += 1;
}

function openDB() {
    if (db) return db;
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    db = new DatabaseSync(DB_FILE);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');
    db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
    // Nâng cấp tương thích cột mới cho bảng PhienDangNhap và MaDatLaiMatKhau trên file SQLite cũ
    try { db.exec('ALTER TABLE PhienDangNhap ADD COLUMN LastActiveAt INTEGER NOT NULL DEFAULT 0;'); } catch {}
    try { db.exec("ALTER TABLE PhienDangNhap ADD COLUMN Ip TEXT NOT NULL DEFAULT '';"); } catch {}
    try { db.exec('ALTER TABLE MaDatLaiMatKhau ADD COLUMN FailedAttempts INTEGER NOT NULL DEFAULT 0;'); } catch {}
    const count = db.prepare('SELECT COUNT(*) AS c FROM HeThongLuuTru').get().c;
    if (!count) {
        resetToSeed();
    } else {
        ensureSeedCustomers();
        ensureCleanRoomStates();
        ensureCurrentBusinessDate();
        ensureHashedPasswords();
        syncRelationalTables();
    }
    return db;
}

function purgeExpiredSessions() {
    try {
        db.prepare('DELETE FROM PhienDangNhap WHERE ExpiresAt <= ?').run(Date.now());
    } catch {}
}

function createSession(scope, safeUser, ip = '') {
    openDB();
    purgeExpiredSessions();
    const token = sec.generateSessionToken();
    const tokenHash = sec.hashSessionToken(token);
    const userId = String(safeUser.MaNV || safeUser.MaKH || '');
    const role = String(safeUser.ChucDanh || 'guest');
    const nowMs = Date.now();
    const expiresAt = nowMs + sec.SESSION_TTL_MS;
    db.prepare('INSERT OR REPLACE INTO PhienDangNhap (TokenHash, Scope, UserId, Role, UserJson, ExpiresAt, LastActiveAt, Ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(tokenHash, scope, userId, role, JSON.stringify(safeUser), expiresAt, nowMs, String(ip || '').slice(0, 64));
    return token;
}

function getSession(token, expectedScope) {
    if (!token) return null;
    openDB();
    const tokenHash = sec.hashSessionToken(token);
    const row = db.prepare('SELECT Scope, UserId, Role, UserJson, ExpiresAt, LastActiveAt, Ip FROM PhienDangNhap WHERE TokenHash = ?').get(tokenHash);
    if (!row) return null;
    const nowMs = Date.now();
    const idleLimit = row.Scope === 'admin' ? sec.STAFF_IDLE_TTL_MS : sec.GUEST_IDLE_TTL_MS;
    const lastActive = Number(row.LastActiveAt || 0);
    const isIdleExpired = lastActive > 0 && (nowMs - lastActive) > idleLimit;
    if (Number(row.ExpiresAt || 0) <= nowMs || isIdleExpired || (expectedScope && row.Scope !== expectedScope)) {
        if (Number(row.ExpiresAt || 0) <= nowMs || isIdleExpired) {
            db.prepare('DELETE FROM PhienDangNhap WHERE TokenHash = ?').run(tokenHash);
        }
        return null;
    }
    // Cập nhật mốc hoạt động trượt (tối đa mỗi 60 giây để không gây áp lực ghi SQLite)
    if (!lastActive || (nowMs - lastActive) > 60000) {
        try {
            db.prepare('UPDATE PhienDangNhap SET LastActiveAt = ? WHERE TokenHash = ?').run(nowMs, tokenHash);
        } catch {}
    }
    try {
        return {
            scope: row.Scope,
            userId: row.UserId,
            role: row.Role,
            ip: row.Ip || '',
            expiresAt: Number(row.ExpiresAt || 0),
            lastActiveAt: lastActive || nowMs,
            user: JSON.parse(row.UserJson)
        };
    } catch {
        return null;
    }
}

function deleteSession(token) {
    if (!token) return;
    openDB();
    db.prepare('DELETE FROM PhienDangNhap WHERE TokenHash = ?').run(sec.hashSessionToken(token));
}

function deleteUserSessions(scope, userId, exceptToken = '') {
    if (!scope || !userId) return 0;
    openDB();
    if (exceptToken) {
        const keepHash = sec.hashSessionToken(exceptToken);
        const info = db.prepare('DELETE FROM PhienDangNhap WHERE Scope = ? AND UserId = ? AND TokenHash <> ?')
            .run(scope, String(userId), keepHash);
        return Number(info?.changes || 0);
    }
    const info = db.prepare('DELETE FROM PhienDangNhap WHERE Scope = ? AND UserId = ?')
        .run(scope, String(userId));
    return Number(info?.changes || 0);
}

function listActiveSessions() {
    openDB();
    purgeExpiredSessions();
    const nowMs = Date.now();
    const rows = db.prepare('SELECT TokenHash, Scope, UserId, Role, UserJson, ExpiresAt, LastActiveAt, Ip FROM PhienDangNhap WHERE ExpiresAt > ? ORDER BY LastActiveAt DESC').all(nowMs);
    return rows.map(r => {
        let hoTen = r.UserId;
        try {
            const u = JSON.parse(r.UserJson);
            hoTen = u.HoTen || u.username || r.UserId;
        } catch {}
        return {
            sessionId: String(r.TokenHash || '').slice(0, 10),
            scope: r.Scope,
            userId: r.UserId,
            role: r.Role,
            name: hoTen,
            ip: r.Ip || '—',
            lastActiveAt: Number(r.LastActiveAt || 0),
            expiresAt: Number(r.ExpiresAt || 0)
        };
    });
}

function recordSecurityEvent({ event, severity = 'info', ip = '', scope = '', userId = '', role = '', path: reqPath = '', status = 200, detail = '' }) {
    try {
        openDB();
        const now = new Date().toISOString();
        db.prepare('INSERT INTO NhatKyBaoMat (ThoiGian, SuKien, MucDo, Ip, Scope, UserId, Role, DuongDan, TrangThai, ChiTiet) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(
                now,
                String(event || 'UNKNOWN').slice(0, 60),
                String(severity || 'info').slice(0, 16),
                String(ip || '').slice(0, 64),
                String(scope || '').slice(0, 16),
                String(userId || '').slice(0, 40),
                String(role || '').slice(0, 32),
                String(reqPath || '').slice(0, 120),
                Number(status || 200),
                String(detail || '').slice(0, 400)
            );
        // Giữ tối đa 2000 bản ghi gần nhất
        db.prepare('DELETE FROM NhatKyBaoMat WHERE Id NOT IN (SELECT Id FROM NhatKyBaoMat ORDER BY Id DESC LIMIT 2000)').run();
    } catch {}
}

function getSecurityAuditLogs(limit = 100) {
    openDB();
    const safeLimit = Math.max(1, Math.min(300, Number(limit || 100)));
    return db.prepare('SELECT Id, ThoiGian, SuKien, MucDo, Ip, Scope, UserId, Role, DuongDan, TrangThai, ChiTiet FROM NhatKyBaoMat ORDER BY Id DESC LIMIT ?').all(safeLimit);
}

function authenticateCustomer(username, password) {
    openDB();
    const cleanUser = String(username || '').trim().toLowerCase();
    const customers = parseKey('KhachHang', []);
    if (!cleanUser || !Array.isArray(customers)) {
        sec.verifyPassword(password, sec.DUMMY_SCRYPT_HASH);
        return null;
    }
    const found = customers.find(c => String(c.username || '').toLowerCase() === cleanUser);
    const ok = sec.verifyPassword(password, found ? found.password : sec.DUMMY_SCRYPT_HASH);
    if (!found || !ok) return null;
    return sec.stripCustomerSecrets(found);
}

function changeCustomerPassword(userId, currentPassword, newPassword) {
    openDB();
    const check = sec.validateStrongPassword(newPassword, { requireComplexity: true });
    if (!check.ok) throw badRequestError(check.error);
    if (String(currentPassword || '') === String(newPassword || '')) {
        throw badRequestError('Mật khẩu mới phải khác mật khẩu hiện tại.');
    }
    const customers = parseKey('KhachHang', []);
    const idx = customers.findIndex(c => c.MaKH === userId);
    if (idx < 0) throw badRequestError('Không tìm thấy tài khoản khách hàng.');
    if (!sec.verifyPassword(currentPassword, customers[idx].password)) {
        const err = new Error('Mật khẩu hiện tại không chính xác.');
        err.statusCode = 401;
        throw err;
    }
    customers[idx].password = sec.hashPassword(newPassword);
    const now = new Date().toISOString();
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('KhachHang', JSON.stringify(customers), now);
    syncRelationalTables();
    stateVersion += 1;
    return sec.stripCustomerSecrets(customers[idx]);
}

function registerCustomer(payload) {
    openDB();
    const HoTen = String(payload?.HoTen || '').trim().slice(0, 80);
    const SDT = String(payload?.SDT || '').trim().slice(0, 20);
    const Email = String(payload?.Email || '').trim().slice(0, 100);
    const username = String(payload?.username || '').trim().toLowerCase();
    const password = String(payload?.password || '');

    if (!HoTen || !SDT) throw badRequestError('Vui lòng nhập đầy đủ họ tên và số điện thoại.');
    if (Email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(Email)) {
        throw badRequestError('Địa chỉ email không hợp lệ. Vui lòng kiểm tra lại.');
    }
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        throw badRequestError('Tên đăng nhập chỉ dùng chữ, số, dấu gạch dưới và dài 3–20 ký tự.');
    }
    if (password.length < 6 || password.length > 100) {
        throw badRequestError('Mật khẩu phải từ 6 đến 100 ký tự.');
    }

    const customers = parseKey('KhachHang', []);
    if (customers.some(c => String(c.username || '').toLowerCase() === username)) {
        throw badRequestError('Tên đăng nhập này đã tồn tại. Vui lòng chọn tên khác.');
    }
    if (Email && customers.some(c => String(c.Email || '').trim().toLowerCase() === Email.toLowerCase())) {
        throw badRequestError('Địa chỉ email này đã được đăng ký cho tài khoản khác.');
    }
    const maxNum = customers.reduce((m, c) => {
        const hit = String(c.MaKH || '').match(/^KH(\d+)$/);
        return hit ? Math.max(m, Number(hit[1])) : m;
    }, 0);
    const newCustomer = {
        MaKH: `KH${String(maxNum + 1).padStart(2, '0')}`,
        username,
        password: sec.hashPassword(password),
        HoTen,
        SDT,
        Email
    };
    customers.push(newCustomer);
    const now = new Date().toISOString();
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('KhachHang', JSON.stringify(customers), now);
    syncRelationalTables();
    stateVersion += 1;
    return sec.stripCustomerSecrets(newCustomer);
}

function authenticateStaffWith2fa(username, password, totpCode = '') {
    openDB();
    const cleanUser = String(username || '').trim().toLowerCase();
    const staffList = parseKey('NhanVien', []);
    if (!cleanUser || !Array.isArray(staffList)) {
        sec.verifyPassword(password, sec.DUMMY_SCRYPT_HASH);
        return { ok: false, requireTotp: false, staff: null, error: 'Sai tên đăng nhập hoặc mật khẩu nhân viên.' };
    }
    const idx = staffList.findIndex(s =>
        String(s.ChucDanh || '').toLowerCase() === cleanUser ||
        String(s.MaNV || '').toLowerCase() === cleanUser
    );
    const found = idx >= 0 ? staffList[idx] : null;
    const ok = sec.verifyPassword(password, found ? found.pass : sec.DUMMY_SCRYPT_HASH);
    if (!found || !ok) {
        return { ok: false, requireTotp: false, staff: null, error: 'Sai tên đăng nhập hoặc mật khẩu nhân viên.' };
    }
    if (found.totpEnabled && found.totpSecret) {
        const cleanOtp = String(totpCode || '').replace(/[\s-]+/g, '');
        if (!cleanOtp) {
            return {
                ok: false,
                requireTotp: true,
                staffId: found.MaNV,
                error: 'Tài khoản này đã bật 2FA. Vui lòng nhập mã OTP 6 chữ số từ ứng dụng Authenticator.'
            };
        }
        const verified = sec.verifyTotpCode(found.totpSecret, cleanOtp, { window: 1 });
        if (!verified.valid || (typeof found.totpLastStep === 'number' && found.totpLastStep === verified.step)) {
            return {
                ok: false,
                requireTotp: true,
                staffId: found.MaNV,
                error: 'Mã OTP 2FA không chính xác hoặc đã được sử dụng.'
            };
        }
        staffList[idx].totpLastStep = verified.step;
        const now = new Date().toISOString();
        db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
            .run('NhanVien', JSON.stringify(staffList), now);
    }
    return { ok: true, requireTotp: false, staff: sec.stripStaffSecrets(found) };
}

function getStaffTotpStatus(userId) {
    openDB();
    const staffList = parseKey('NhanVien', []);
    const found = staffList.find(s => s.MaNV === userId);
    if (!found) return { enabled: false, pending: false };
    return {
        enabled: Boolean(found.totpEnabled && found.totpSecret),
        pending: Boolean(found.totpPendingSecret)
    };
}

function beginStaffTotpSetup(userId) {
    openDB();
    const staffList = parseKey('NhanVien', []);
    const idx = staffList.findIndex(s => s.MaNV === userId);
    if (idx < 0) throw badRequestError('Không tìm thấy tài khoản nhân viên.');
    const secret = sec.generateTotpSecret();
    staffList[idx].totpPendingSecret = secret;
    const now = new Date().toISOString();
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('NhanVien', JSON.stringify(staffList), now);
    const accountName = `${staffList[idx].ChucDanh || staffList[idx].MaNV}@ssahotel.id.vn`;
    return {
        secret,
        accountName,
        otpauthUrl: sec.buildOtpAuthUri({ secret, accountName })
    };
}

function confirmStaffTotpSetup(userId, totpCode) {
    openDB();
    const staffList = parseKey('NhanVien', []);
    const idx = staffList.findIndex(s => s.MaNV === userId);
    if (idx < 0) throw badRequestError('Không tìm thấy tài khoản nhân viên.');
    const pending = staffList[idx].totpPendingSecret;
    if (!pending) throw badRequestError('Chưa khởi tạo bí mật 2FA. Hãy bấm "Tạo mã bí mật 2FA" trước.');
    const check = sec.verifyTotpCode(pending, totpCode, { window: 1 });
    if (!check.valid) throw badRequestError('Mã OTP 6 chữ số không khớp với khóa bí mật vừa tạo.');
    staffList[idx].totpSecret = pending;
    staffList[idx].totpEnabled = true;
    staffList[idx].totpLastStep = check.step;
    delete staffList[idx].totpPendingSecret;
    const now = new Date().toISOString();
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('NhanVien', JSON.stringify(staffList), now);
    stateVersion += 1;
    return { enabled: true, staff: sec.stripStaffSecrets(staffList[idx]) };
}

function disableStaffTotp(userId, currentPassword, totpCode = '') {
    openDB();
    const staffList = parseKey('NhanVien', []);
    const idx = staffList.findIndex(s => s.MaNV === userId);
    if (idx < 0) throw badRequestError('Không tìm thấy tài khoản nhân viên.');
    if (!sec.verifyPassword(currentPassword, staffList[idx].pass)) {
        const err = new Error('Mật khẩu hiện tại không chính xác.');
        err.statusCode = 401;
        throw err;
    }
    if (staffList[idx].totpEnabled && staffList[idx].totpSecret) {
        const check = sec.verifyTotpCode(staffList[idx].totpSecret, totpCode, { window: 1 });
        if (!check.valid) throw badRequestError('Cần nhập đúng mã OTP 6 số hiện tại để tắt 2FA.');
    }
    staffList[idx].totpEnabled = false;
    delete staffList[idx].totpSecret;
    delete staffList[idx].totpPendingSecret;
    delete staffList[idx].totpLastStep;
    const now = new Date().toISOString();
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('NhanVien', JSON.stringify(staffList), now);
    stateVersion += 1;
    return { enabled: false, staff: sec.stripStaffSecrets(staffList[idx]) };
}

function createPasswordResetToken(scope, identifier, issuedBy = '') {
    openDB();
    const cleanScope = scope === 'admin' ? 'admin' : scope === 'guest' ? 'guest' : '';
    const key = String(identifier || '').trim().toLowerCase();
    if (!cleanScope || !key) throw badRequestError('Thiếu phân hệ hoặc tên tài khoản cần đặt lại mật khẩu.');

    let userId = '';
    let accountName = '';
    let displayName = '';
    if (cleanScope === 'guest') {
        const customers = parseKey('KhachHang', []);
        const found = customers.find(c =>
            String(c.username || '').toLowerCase() === key ||
            String(c.MaKH || '').toLowerCase() === key
        );
        if (!found) throw badRequestError('Không tìm thấy tài khoản khách hàng tương ứng.');
        userId = found.MaKH;
        accountName = found.username || found.MaKH;
        displayName = found.HoTen || accountName;
    } else {
        const staffList = parseKey('NhanVien', []);
        const found = staffList.find(s =>
            String(s.ChucDanh || '').toLowerCase() === key ||
            String(s.MaNV || '').toLowerCase() === key
        );
        if (!found) throw badRequestError('Không tìm thấy tài khoản nhân viên tương ứng.');
        userId = found.MaNV;
        accountName = found.ChucDanh || found.MaNV;
        displayName = found.HoTen || accountName;
    }

    const nowMs = Date.now();
    // Hủy các mã cũ chưa dùng của cùng tài khoản + dọn mã hết hạn
    db.prepare('DELETE FROM MaDatLaiMatKhau WHERE ExpiresAt <= ? OR (Scope = ? AND UserId = ? AND UsedAt = 0)')
        .run(nowMs, cleanScope, userId);

    const rawToken = sec.generateResetToken();
    const tokenHash = sec.hashSessionToken(rawToken);
    const expiresAt = nowMs + sec.RESET_TOKEN_TTL_MS;
    const createdAt = new Date(nowMs).toISOString();
    db.prepare('INSERT INTO MaDatLaiMatKhau (TokenHash, Scope, UserId, IssuedBy, ExpiresAt, UsedAt, CreatedAt) VALUES (?, ?, ?, ?, ?, 0, ?)')
        .run(tokenHash, cleanScope, userId, String(issuedBy || '').slice(0, 40), expiresAt, createdAt);

    return {
        token: rawToken,
        scope: cleanScope,
        userId,
        accountName,
        displayName,
        expiresAt
    };
}

function consumePasswordResetToken(scope, identifier, rawToken, newPassword) {
    openDB();
    const cleanScope = scope === 'admin' ? 'admin' : scope === 'guest' ? 'guest' : '';
    const key = String(identifier || '').trim().toLowerCase();
    const trimmedToken = String(rawToken || '').trim();
    if (!cleanScope || !key || !trimmedToken) {
        throw badRequestError('Vui lòng nhập đầy đủ tên tài khoản, mã đặt lại mật khẩu và mật khẩu mới.');
    }
    const checkPw = sec.validateStrongPassword(newPassword, { requireComplexity: true });
    if (!checkPw.ok) throw badRequestError(checkPw.error);

    let targetId = '';
    if (cleanScope === 'guest') {
        const customers = parseKey('KhachHang', []);
        const found = customers.find(c =>
            String(c.username || '').toLowerCase() === key ||
            String(c.MaKH || '').toLowerCase() === key
        );
        targetId = found ? found.MaKH : '';
    } else {
        const staffList = parseKey('NhanVien', []);
        const found = staffList.find(s =>
            String(s.ChucDanh || '').toLowerCase() === key ||
            String(s.MaNV || '').toLowerCase() === key
        );
        targetId = found ? found.MaNV : '';
    }

    const tokenHash = sec.hashSessionToken(trimmedToken);
    const row = db.prepare('SELECT TokenHash, Scope, UserId, ExpiresAt, UsedAt FROM MaDatLaiMatKhau WHERE TokenHash = ?').get(tokenHash);
    const nowMs = Date.now();
    if (!row || !targetId || row.Scope !== cleanScope || row.UserId !== targetId || Number(row.UsedAt || 0) !== 0 || Number(row.ExpiresAt || 0) <= nowMs) {
        const err = new Error('Mã đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc đã được sử dụng.');
        err.statusCode = 400;
        throw err;
    }

    // Khóa nguyên tử chống dùng lặp cùng 1 token
    const mark = db.prepare('UPDATE MaDatLaiMatKhau SET UsedAt = ? WHERE TokenHash = ? AND UsedAt = 0').run(nowMs, tokenHash);
    if (Number(mark?.changes || 0) !== 1) {
        throw badRequestError('Mã đặt lại mật khẩu đã được sử dụng.');
    }

    const nowIso = new Date(nowMs).toISOString();
    let safeResult = null;
    if (cleanScope === 'guest') {
        const customers = parseKey('KhachHang', []);
        const idx = customers.findIndex(c => c.MaKH === targetId);
        if (idx < 0) throw badRequestError('Không tìm thấy tài khoản khách hàng.');
        customers[idx].password = sec.hashPassword(newPassword);
        db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
            .run('KhachHang', JSON.stringify(customers), nowIso);
        safeResult = sec.stripCustomerSecrets(customers[idx]);
    } else {
        const staffList = parseKey('NhanVien', []);
        const idx = staffList.findIndex(s => s.MaNV === targetId);
        if (idx < 0) throw badRequestError('Không tìm thấy tài khoản nhân viên.');
        staffList[idx].pass = sec.hashPassword(newPassword);
        db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
            .run('NhanVien', JSON.stringify(staffList), nowIso);
        safeResult = sec.stripStaffSecrets(staffList[idx]);
    }

    deleteUserSessions(cleanScope, targetId);
    syncRelationalTables();
    stateVersion += 1;
    return safeResult;
}

function findCustomerByIdentifier(identifier) {
    const key = String(identifier || '').trim().toLowerCase();
    if (!key) return null;
    const customers = parseKey('KhachHang', []);
    return customers.find(c =>
        String(c.Email || '').trim().toLowerCase() === key ||
        String(c.username || '').trim().toLowerCase() === key ||
        String(c.MaKH || '').trim().toLowerCase() === key
    ) || null;
}

function requestGuestEmailOtp(identifier) {
    openDB();
    const found = findCustomerByIdentifier(identifier);
    if (!found) {
        throw badRequestError('Không tìm thấy tài khoản khách hàng với email hoặc tên đăng nhập này.');
    }
    const email = String(found.Email || '').trim();
    if (!email || !email.includes('@')) {
        throw badRequestError('Tài khoản này chưa cập nhật địa chỉ email để nhận mã xác thực.');
    }
    const nowMs = Date.now();
    // Hủy các mã OTP cũ chưa dùng của tài khoản này và dọn mã hết hạn
    db.prepare('DELETE FROM MaDatLaiMatKhau WHERE ExpiresAt <= ? OR (Scope = ? AND UserId = ? AND UsedAt = 0)')
        .run(nowMs, 'guest_otp', found.MaKH);

    const otp = sec.generateEmailOtp6();
    const tokenHash = sec.hashSessionToken(`guest_otp:${found.MaKH}:${otp}`);
    const expiresAt = nowMs + sec.EMAIL_OTP_TTL_MS;
    db.prepare('INSERT INTO MaDatLaiMatKhau (TokenHash, Scope, UserId, IssuedBy, ExpiresAt, UsedAt, FailedAttempts, CreatedAt) VALUES (?, ?, ?, ?, ?, 0, 0, ?)')
        .run(tokenHash, 'guest_otp', found.MaKH, 'email_otp', expiresAt, new Date(nowMs).toISOString());

    return {
        userId: found.MaKH,
        username: found.username || '',
        hoTen: found.HoTen || found.username || 'Quý khách',
        email,
        otp,
        expiresAt
    };
}

function revokeGuestEmailOtp(userId) {
    if (!userId) return 0;
    openDB();
    const info = db.prepare('DELETE FROM MaDatLaiMatKhau WHERE Scope = ? AND UserId = ? AND UsedAt = 0')
        .run('guest_otp', String(userId));
    return Number(info?.changes || 0);
}

const MAX_EMAIL_OTP_ATTEMPTS = 5;

function resetGuestPasswordWithEmailOtp(identifier, rawOtp, newPassword) {
    openDB();
    const cleanOtp = String(rawOtp || '').replace(/[\s-]+/g, '');
    if (!/^\d{6}$/.test(cleanOtp)) {
        throw badRequestError('Mã xác thực phải gồm đúng 6 chữ số.');
    }
    const checkPw = sec.validateStrongPassword(newPassword, { requireComplexity: true });
    if (!checkPw.ok) throw badRequestError(checkPw.error);

    const found = findCustomerByIdentifier(identifier);
    if (!found) {
        throw badRequestError('Mã xác thực không hợp lệ hoặc đã hết hạn.');
    }
    const nowMs = Date.now();
    const activeRow = db.prepare(
        'SELECT TokenHash, Scope, UserId, ExpiresAt, UsedAt, FailedAttempts FROM MaDatLaiMatKhau WHERE Scope = ? AND UserId = ? AND UsedAt = 0 ORDER BY ExpiresAt DESC LIMIT 1'
    ).get('guest_otp', found.MaKH);

    if (!activeRow || Number(activeRow.ExpiresAt || 0) <= nowMs) {
        if (activeRow) {
            db.prepare('DELETE FROM MaDatLaiMatKhau WHERE TokenHash = ?').run(activeRow.TokenHash);
        }
        throw badRequestError('Mã xác thực đã hết hạn hoặc chưa được yêu cầu. Vui lòng bấm Lấy mã để nhận mã mới.');
    }

    const expectedHash = sec.hashSessionToken(`guest_otp:${found.MaKH}:${cleanOtp}`);
    if (!sec.safeTimingEqualStr(activeRow.TokenHash, expectedHash)) {
        const nextFailed = Number(activeRow.FailedAttempts || 0) + 1;
        if (nextFailed >= MAX_EMAIL_OTP_ATTEMPTS) {
            db.prepare('DELETE FROM MaDatLaiMatKhau WHERE TokenHash = ?').run(activeRow.TokenHash);
            throw badRequestError(`Bạn đã nhập sai mã xác thực ${MAX_EMAIL_OTP_ATTEMPTS} lần. Mã OTP cũ đã bị hủy, vui lòng bấm Lấy mã để nhận mã mới.`);
        }
        db.prepare('UPDATE MaDatLaiMatKhau SET FailedAttempts = ? WHERE TokenHash = ?').run(nextFailed, activeRow.TokenHash);
        throw badRequestError(`Mã xác thực 6 chữ số không chính xác (còn ${MAX_EMAIL_OTP_ATTEMPTS - nextFailed} lần thử).`);
    }

    const mark = db.prepare('UPDATE MaDatLaiMatKhau SET UsedAt = ? WHERE TokenHash = ? AND UsedAt = 0').run(nowMs, activeRow.TokenHash);
    if (Number(mark?.changes || 0) !== 1) {
        throw badRequestError('Mã xác thực đã được sử dụng.');
    }

    const customers = parseKey('KhachHang', []);
    const idx = customers.findIndex(c => c.MaKH === found.MaKH);
    if (idx < 0) throw badRequestError('Không tìm thấy tài khoản khách hàng.');
    customers[idx].password = sec.hashPassword(newPassword);
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('KhachHang', JSON.stringify(customers), new Date(nowMs).toISOString());

    deleteUserSessions('guest', found.MaKH);
    syncRelationalTables();
    stateVersion += 1;
    return sec.stripCustomerSecrets(customers[idx]);
}

function authenticateStaff(username, password) {
    const res = authenticateStaffWith2fa(username, password, '');
    return res.ok ? res.staff : null;
}

function changeStaffPassword(userId, currentPassword, newPassword) {
    openDB();
    const check = sec.validateStrongPassword(newPassword, { requireComplexity: true });
    if (!check.ok) throw badRequestError(check.error);
    if (String(currentPassword || '') === String(newPassword || '')) {
        throw badRequestError('Mật khẩu mới phải khác mật khẩu hiện tại.');
    }
    const staffList = parseKey('NhanVien', []);
    const idx = staffList.findIndex(s => s.MaNV === userId);
    if (idx < 0) throw badRequestError('Không tìm thấy tài khoản nhân viên.');
    if (!sec.verifyPassword(currentPassword, staffList[idx].pass)) {
        const err = new Error('Mật khẩu hiện tại không chính xác.');
        err.statusCode = 401;
        throw err;
    }
    staffList[idx].pass = sec.hashPassword(newPassword);
    const now = new Date().toISOString();
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('NhanVien', JSON.stringify(staffList), now);
    syncRelationalTables();
    stateVersion += 1;
    return sec.stripStaffSecrets(staffList[idx]);
}

function getScopedStorage(scope, session) {
    openDB();
    if (scope === 'admin') {
        if (!session || session.scope !== 'admin') {
            return { version: stateVersion, authRequired: true, items: {} };
        }
        const rows = db.prepare('SELECT Khoa, GiaTriJson FROM HeThongLuuTru').all();
        const items = {};
        for (const r of rows) {
            if (!ALLOWED_KEYS.has(r.Khoa)) continue;
            if (r.Khoa === 'KhachHang') {
                const list = parseKey('KhachHang', []);
                items.KhachHang = JSON.stringify(list.map(sec.stripCustomerSecrets));
            } else if (r.Khoa === 'NhanVien') {
                const list = parseKey('NhanVien', []);
                items.NhanVien = JSON.stringify(list.map(sec.stripStaffSecrets));
            } else {
                items[r.Khoa] = r.GiaTriJson;
            }
        }
        return { version: stateVersion, items };
    }

    // Guest scope: KHÔNG bao giờ lộ NhanVien, mật khẩu, hoặc PII/hồ sơ của khách hàng khác
    const myId = session && session.scope === 'guest' ? session.userId : null;
    const customers = parseKey('KhachHang', []);
    const types = parseKey('LoaiPhong', []);
    const rooms = parseKey('Phong', []);
    const bookings = parseKey('PhieuDatPhong', []);
    const incidents = parseKey('SuCoKyThuat', []);
    const extra = parseKey('SSA_Workflows_v1', {}) || {};
    const reviews = parseKey('SSA_Reviews_v1', []);
    const userVouchers = parseKey('SSA_UserVouchers_v1', {});

    const myCustomer = myId ? customers.find(c => c.MaKH === myId) : null;
    const safeCustomers = myCustomer ? [sec.stripCustomerSecrets(myCustomer)] : [];

    const ownBookingIds = new Set();
    const reviewedBookingIds = new Set((Array.isArray(reviews) ? reviews : []).map(r => r.MaPDP));
    const businessDate = extra.businessDate || todayStr();
    const safeBookings = [];
    let anonIdx = 1;
    for (const b of bookings) {
        if (myId && b.MaKH === myId) {
            ownBookingIds.add(b.MaPDP);
            safeBookings.push(b);
        } else {
            const isActiveSlot = b.TrangThai === 'Chờ nhận phòng' || b.TrangThai === 'Đã nhận phòng';
            const isTodayPromo = Boolean(b.MaKhuyenMai) && b.TrangThai !== 'Đã hủy' && (b.NgayDatKM === businessDate || String(b.NgayTao || '').slice(0, 10) === businessDate);
            const hasPublicReview = b.TrangThai === 'Đã trả phòng' && reviewedBookingIds.has(b.MaPDP);
            if (isActiveSlot || isTodayPromo || hasPublicReview) {
                safeBookings.push({
                    MaPDP: hasPublicReview ? b.MaPDP : `OCC-${anonIdx++}`,
                    MaKH: hasPublicReview ? 'VERIFIED' : 'OTHER',
                    MaPhong: b.MaPhong,
                    MaLoaiPhong: b.MaLoaiPhong,
                    NgayNhanDuKien: b.NgayNhanDuKien,
                    NgayTraDuKien: b.NgayTraDuKien,
                    TrangThai: b.TrangThai,
                    MaKhuyenMai: b.MaKhuyenMai || '',
                    NgayDatKM: b.NgayDatKM || '',
                    NgayTao: String(b.NgayTao || '').slice(0, 10)
                });
            }
        }
    }

    const safeReviews = (Array.isArray(reviews) ? reviews : []).map(r => ({
        ...r,
        MaKH: (myId && r.MaKH === myId) ? myId : 'VERIFIED'
    }));

    const safeIncidents = incidents
        .filter(i => i.TrangThai !== 'Quản lý xác nhận hoàn tất' && i.MaPhong)
        .map((i, idx) => ({ MaSC: `BLK-${idx + 1}`, MaPhong: i.MaPhong, TrangThai: i.TrangThai }));

    const safeWorkflows = {
        version: extra.version || 1,
        businessDate,
        promotions: Array.isArray(extra.promotions) ? extra.promotions : [],
        menu: Array.isArray(extra.menu) ? extra.menu : [],
        settings: extra.settings || { tax: 0, credit: 2000 },
        lines: (extra.lines || []).filter(l => ownBookingIds.has(l.booking)),
        payments: (extra.payments || []).filter(p => ownBookingIds.has(p.booking)),
        invoices: (extra.invoices || []).filter(inv => ownBookingIds.has(inv.booking)),
        requests: (extra.requests || []).filter(reqItem => ownBookingIds.has(reqItem.booking)),
        logs: [],
        reports: [],
        tasks: [],
        orders: [],
        snapshots: [],
        supplies: [],
        nfcLogs: []
    };

    const safeVouchers = (myId && userVouchers && typeof userVouchers === 'object' && userVouchers[myId])
        ? { [myId]: userVouchers[myId] }
        : {};

    return {
        version: stateVersion,
        guestAuthenticated: Boolean(myCustomer),
        items: {
            KhachHang: JSON.stringify(safeCustomers),
            LoaiPhong: JSON.stringify(types),
            Phong: JSON.stringify(rooms),
            PhieuDatPhong: JSON.stringify(safeBookings),
            SuCoKyThuat: JSON.stringify(safeIncidents),
            SSA_Workflows_v1: JSON.stringify(safeWorkflows),
            SSA_Reviews_v1: JSON.stringify(safeReviews),
            SSA_UserVouchers_v1: JSON.stringify(safeVouchers)
        }
    };
}

function safeParseMaybeString(val, fallback) {
    if (val === null || val === undefined) return fallback;
    if (typeof val !== 'string') return val;
    try {
        return JSON.parse(val);
    } catch {
        return fallback;
    }
}

const SAFE_ID_RE = /^[A-Za-z0-9_-]{3,40}$/;
const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function roundMoney(v) {
    return Math.round((Number(v) + Number.EPSILON) * 100) / 100;
}

function isValidIsoDate(val) {
    if (!DATE_ISO_RE.test(String(val || ''))) return false;
    const ms = Date.parse(val + 'T00:00:00Z');
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === val;
}

function calcNights(start, end) {
    if (!isValidIsoDate(start) || !isValidIsoDate(end)) return 0;
    return Math.round((Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000);
}

function forbiddenError(msg) {
    const err = new Error(msg);
    err.statusCode = 403;
    return err;
}

function badRequestError(msg) {
    const err = new Error(msg);
    err.statusCode = 400;
    return err;
}

function deepEqualJson(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}

function mergeAppendOnly(existingArr, incomingArr, idKey) {
    const out = Array.isArray(existingArr) ? existingArr.slice() : [];
    const seen = new Set(out.map(item => item && item[idKey]).filter(Boolean));
    for (const item of (Array.isArray(incomingArr) ? incomingArr : [])) {
        if (!item || !item[idKey] || seen.has(item[idKey])) continue;
        out.push(item);
        seen.add(item[idKey]);
    }
    return out;
}

const ADMIN_KEY_ROLES = {
    NhanVien: new Set(['admin']),
    LoaiPhong: new Set(['admin']),
    KhachHang: new Set(['admin', 'letan', 'truongca']),
    Phong: new Set(['admin', 'letan', 'truongca', 'buongphong', 'giamsattang', 'kythuat', 'thungan']),
    PhieuDatPhong: new Set(['admin', 'letan', 'truongca', 'buongphong', 'thungan', 'kiemtoan']),
    SuCoKyThuat: new Set(['admin', 'letan', 'truongca', 'buongphong', 'giamsattang', 'kythuat']),
    SSA_Reviews_v1: new Set(['admin']),
    SSA_UserVouchers_v1: new Set(['admin'])
};

const WF_FIELD_ROLES = {
    settings: new Set(['admin']),
    menu: new Set(['admin']),
    promotions: new Set(['admin', 'truongca']),
    supplies: new Set(['admin', 'giamsattang']),
    businessDate: new Set(['admin', 'kiemtoan']),
    reports: new Set(['admin', 'kiemtoan']),
    snapshots: new Set(['admin', 'kiemtoan']),
    invoices: new Set(['admin', 'letan', 'truongca', 'thungan']),
    payments: new Set(['admin', 'letan', 'truongca', 'thungan']),
    lines: new Set(['admin', 'letan', 'truongca', 'thungan', 'phucvu', 'buongphong']),
    orders: new Set(['admin', 'letan', 'truongca', 'thungan', 'phucvu']),
    requests: new Set(['admin', 'letan', 'truongca'])
};

function updateScopedStorage(updates, scope, session) {
    openDB();
    if (!session || session.scope !== scope) {
        const err = new Error('Yêu cầu đăng nhập để thực hiện thay đổi dữ liệu.');
        err.statusCode = 401;
        throw err;
    }
    const now = new Date().toISOString();
    const upsert = db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)');

    if (scope === 'admin') {
        const role = String(session.role || '');
        let adminMutated = false;

        for (const [k, v] of Object.entries(updates || {})) {
            if (!ALLOWED_KEYS.has(k) || v === null || v === undefined) continue;

            if (k === 'NhanVien') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const existing = parseKey('NhanVien', []);
                const existingSafe = existing.map(sec.stripStaffSecrets);
                const incomingSafe = incoming.map(sec.stripStaffSecrets);
                if (deepEqualJson(incomingSafe, existingSafe) && incoming.every(s => !s.pass)) continue;
                if (!ADMIN_KEY_ROLES.NhanVien.has(role)) {
                    throw forbiddenError('Tài khoản không có quyền chỉnh sửa danh sách nhân viên.');
                }
                if (!incoming.length && existing.length) continue;
                const existingMap = new Map(existing.map(s => [s.MaNV, s]));
                const merged = incoming.map(s => {
                    const prev = existingMap.get(s.MaNV);
                    const rawPass = s.pass ? sec.hashPassword(s.pass) : (prev ? prev.pass : sec.hashPassword('123'));
                    const out = { ...s, pass: rawPass };
                    if (prev) {
                        if (prev.totpSecret) out.totpSecret = prev.totpSecret;
                        if (prev.totpPendingSecret) out.totpPendingSecret = prev.totpPendingSecret;
                        if (typeof prev.totpEnabled === 'boolean') out.totpEnabled = prev.totpEnabled;
                        if (typeof prev.totpLastStep === 'number') out.totpLastStep = prev.totpLastStep;
                    }
                    return out;
                });
                upsert.run('NhanVien', JSON.stringify(merged), now);
                adminMutated = true;
                continue;
            }

            if (k === 'KhachHang') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const existing = parseKey('KhachHang', []);
                const existingSafe = existing.map(sec.stripCustomerSecrets);
                const incomingSafe = incoming.map(sec.stripCustomerSecrets);
                if (deepEqualJson(incomingSafe, existingSafe)) continue;
                if (!ADMIN_KEY_ROLES.KhachHang.has(role)) {
                    throw forbiddenError('Tài khoản không có quyền cập nhật hồ sơ khách hàng.');
                }
                if (!incoming.length && existing.length) continue;
                const existingMap = new Map(existing.map(c => [c.MaKH, c]));
                const merged = incoming.map(c => {
                    const prev = existingMap.get(c.MaKH);
                    // Tuyệt đối không ghi đè mật khẩu của khách hàng hiện hữu qua API đồng bộ admin
                    const rawPwd = prev ? prev.password : (c.password ? sec.hashPassword(c.password) : '');
                    return { ...c, password: rawPwd };
                });
                upsert.run('KhachHang', JSON.stringify(merged), now);
                adminMutated = true;
                continue;
            }

            if (k === 'LoaiPhong' || k === 'Phong') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const existing = parseKey(k, []);
                if (deepEqualJson(incoming, existing)) continue;
                if (!ADMIN_KEY_ROLES[k].has(role)) {
                    throw forbiddenError(`Vai trò "${role}" không có quyền thay đổi ${k}.`);
                }
                if (!incoming.length && existing.length) continue;
                upsert.run(k, JSON.stringify(incoming), now);
                adminMutated = true;
                continue;
            }

            if (k === 'PhieuDatPhong') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const existing = parseKey('PhieuDatPhong', []);
                const cleaned = incoming.filter(b =>
                    b &&
                    b.MaPDP &&
                    !String(b.MaPDP).startsWith('OCC-') &&
                    b.MaKH !== 'OTHER' &&
                    b.MaKH !== 'VERIFIED'
                );
                if (deepEqualJson(cleaned, existing)) continue;
                if (!ADMIN_KEY_ROLES.PhieuDatPhong.has(role)) {
                    throw forbiddenError(`Vai trò "${role}" không có quyền cập nhật phiếu đặt phòng.`);
                }
                for (const b of cleaned) {
                    if (!SAFE_ID_RE.test(String(b.MaPDP))) {
                        throw badRequestError('Mã phiếu đặt phòng chứa ký tự không hợp lệ.');
                    }
                }
                upsert.run('PhieuDatPhong', JSON.stringify(cleaned), now);
                adminMutated = true;
                continue;
            }

            if (k === 'SuCoKyThuat') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const existing = parseKey('SuCoKyThuat', []);
                const cleaned = incoming.filter(i => i && i.MaSC && !String(i.MaSC).startsWith('BLK-'));
                if (deepEqualJson(cleaned, existing)) continue;
                if (!ADMIN_KEY_ROLES.SuCoKyThuat.has(role)) {
                    throw forbiddenError(`Vai trò "${role}" không có quyền cập nhật sự cố kỹ thuật.`);
                }
                for (const item of cleaned) {
                    if (!SAFE_ID_RE.test(String(item.MaSC))) {
                        throw badRequestError('Mã sự cố kỹ thuật chứa ký tự không hợp lệ.');
                    }
                }
                upsert.run('SuCoKyThuat', JSON.stringify(cleaned), now);
                adminMutated = true;
                continue;
            }

            if (k === 'SSA_Workflows_v1') {
                const incoming = safeParseMaybeString(v, null);
                if (!incoming || typeof incoming !== 'object') continue;
                const existing = parseKey('SSA_Workflows_v1', {}) || {};
                if (deepEqualJson(incoming, existing)) continue;

                const next = { ...existing };
                let wfMutated = false;

                for (const keyName of ['settings', 'menu', 'supplies']) {
                    if (Object.prototype.hasOwnProperty.call(incoming, keyName) && !deepEqualJson(incoming[keyName], existing[keyName])) {
                        if (!WF_FIELD_ROLES[keyName].has(role)) {
                            throw forbiddenError(`Vai trò "${role}" không có quyền thay đổi cấu hình ${keyName}.`);
                        }
                        next[keyName] = incoming[keyName];
                        wfMutated = true;
                    }
                }

                if (Object.prototype.hasOwnProperty.call(incoming, 'businessDate') && incoming.businessDate !== existing.businessDate) {
                    if (!WF_FIELD_ROLES.businessDate.has(role)) {
                        throw forbiddenError(`Vai trò "${role}" không có quyền chuyển ngày kinh doanh.`);
                    }
                    if (!isValidIsoDate(incoming.businessDate)) {
                        throw badRequestError('Ngày kinh doanh không hợp lệ.');
                    }
                    next.businessDate = incoming.businessDate;
                    if (next.reopenedDate && next.businessDate > next.reopenedDate) {
                        delete next.reopenedDate;
                    }
                    wfMutated = true;
                }

                if (Object.prototype.hasOwnProperty.call(incoming, 'promotions') && !deepEqualJson(incoming.promotions, existing.promotions)) {
                    if (!WF_FIELD_ROLES.promotions.has(role)) {
                        throw forbiddenError(`Vai trò "${role}" không có quyền quản lý khuyến mãi.`);
                    }
                    const prevPromos = Array.isArray(existing.promotions) ? existing.promotions : [];
                    const prevMap = new Map(prevPromos.map(p => [p.id, p]));
                    const inPromos = Array.isArray(incoming.promotions) ? incoming.promotions : prevPromos;
                    if (role !== 'admin') {
                        // Trưởng ca được lập khuyến mãi mới ở trạng thái Chờ duyệt, không tự duyệt hoặc sửa KM đã duyệt
                        next.promotions = inPromos.map(p => {
                            const prevP = prevMap.get(p.id);
                            if (prevP && prevP.status === 'Đã duyệt') {
                                return { ...prevP, usedByDate: p.usedByDate || prevP.usedByDate || {} };
                            }
                            return { ...p, status: 'Chờ duyệt', approvedBy: '' };
                        });
                    } else {
                        next.promotions = inPromos;
                    }
                    wfMutated = true;
                }

                // Khóa bất biến (append-only) cho báo cáo đã chốt, snapshot và nhật ký thao tác
                if (Object.prototype.hasOwnProperty.call(incoming, 'reports') && !deepEqualJson(incoming.reports, existing.reports)) {
                    if (!WF_FIELD_ROLES.reports.has(role)) {
                        throw forbiddenError(`Vai trò "${role}" không có quyền lập báo cáo kiểm toán.`);
                    }
                    next.reports = mergeAppendOnly(existing.reports, incoming.reports, 'date');
                    wfMutated = true;
                }

                if (Object.prototype.hasOwnProperty.call(incoming, 'snapshots') && !deepEqualJson(incoming.snapshots, existing.snapshots)) {
                    if (!WF_FIELD_ROLES.snapshots.has(role)) {
                        throw forbiddenError(`Vai trò "${role}" không có quyền tạo Snapshot Night Audit.`);
                    }
                    next.snapshots = mergeAppendOnly(existing.snapshots, incoming.snapshots, 'id');
                    wfMutated = true;
                }

                if (Object.prototype.hasOwnProperty.call(incoming, 'logs') && !deepEqualJson(incoming.logs, existing.logs)) {
                    next.logs = mergeAppendOnly(existing.logs, incoming.logs, 'id');
                    wfMutated = true;
                }

                // nfcLogs chỉ do máy chủ ghi qua /api/nfc/verify (server-authoritative, chống giả mạo từ client)
                next.nfcLogs = Array.isArray(existing.nfcLogs) ? existing.nfcLogs : [];

                for (const finKey of ['invoices', 'payments']) {
                    if (Object.prototype.hasOwnProperty.call(incoming, finKey) && !deepEqualJson(incoming[finKey], existing[finKey])) {
                        if (!WF_FIELD_ROLES[finKey].has(role)) {
                            throw forbiddenError(`Vai trò "${role}" không có quyền ghi nhận ${finKey}.`);
                        }
                        next[finKey] = mergeAppendOnly(existing[finKey], incoming[finKey], 'id');
                        wfMutated = true;
                    }
                }

                for (const opKey of ['lines', 'orders', 'requests']) {
                    if (Object.prototype.hasOwnProperty.call(incoming, opKey) && !deepEqualJson(incoming[opKey], existing[opKey])) {
                        if (!WF_FIELD_ROLES[opKey].has(role)) {
                            throw forbiddenError(`Vai trò "${role}" không có quyền cập nhật ${opKey}.`);
                        }
                        next[opKey] = incoming[opKey];
                        wfMutated = true;
                    }
                }

                if (Object.prototype.hasOwnProperty.call(incoming, 'tasks') && !deepEqualJson(incoming.tasks, existing.tasks)) {
                    next.tasks = incoming.tasks;
                    wfMutated = true;
                }

                if (wfMutated) {
                    upsert.run('SSA_Workflows_v1', JSON.stringify(next), now);
                    adminMutated = true;
                }
                continue;
            }

            if (k === 'SSA_Reviews_v1' || k === 'SSA_UserVouchers_v1') {
                const incoming = safeParseMaybeString(v, null);
                const existing = parseKey(k, k === 'SSA_Reviews_v1' ? [] : {});
                if (deepEqualJson(incoming, existing)) continue;
                if (!ADMIN_KEY_ROLES[k].has(role)) {
                    throw forbiddenError(`Vai trò "${role}" không có quyền chỉnh sửa ${k}.`);
                }
                upsert.run(k, JSON.stringify(incoming), now);
                adminMutated = true;
            }
        }
        if (adminMutated) {
            syncRelationalTables();
            stateVersion += 1;
        }
        return { version: stateVersion };
    }

    // Guest scope: chỉ cho phép tạo đặt phòng (server tính lại giá), gửi yêu cầu lễ tân, lưu voucher hợp lệ và đánh giá của chính tài khoản đang đăng nhập
    const myId = session.userId;
    let mutated = false;
    let newlyAddedBookingPromoCounts = {};

    if (Object.prototype.hasOwnProperty.call(updates || {}, 'PhieuDatPhong')) {
        const incomingBookings = safeParseMaybeString(updates.PhieuDatPhong, null);
        if (Array.isArray(incomingBookings)) {
            const serverBookings = parseKey('PhieuDatPhong', []);
            const existingIds = new Set(serverBookings.map(b => b.MaPDP));
            const serverRooms = parseKey('Phong', []);
            const serverTypes = parseKey('LoaiPhong', []);
            const serverIncidents = parseKey('SuCoKyThuat', []);
            const serverWf = parseKey('SSA_Workflows_v1', {}) || {};
            const businessDate = serverWf.businessDate || todayStr();
            const promos = Array.isArray(serverWf.promotions) ? serverWf.promotions : [];
            const taxRate = Number(serverWf.settings?.tax || 0);
            const pendingBatchPromoUsed = {};

            for (const b of incomingBookings) {
                if (!b || b.MaKH !== myId || !b.MaPDP || existingIds.has(b.MaPDP)) continue;
                if (!SAFE_ID_RE.test(String(b.MaPDP))) {
                    throw badRequestError('Mã đặt phòng không hợp lệ.');
                }
                if (b.TrangThai && b.TrangThai !== 'Chờ nhận phòng') continue;

                const srvRoom = serverRooms.find(r => r.MaPhong === b.MaPhong);
                if (!srvRoom) throw badRequestError('Phòng được chọn không tồn tại.');
                const roomType = serverTypes.find(t => t.MaLoaiPhong === srvRoom.MaLoaiPhong);
                if (!roomType) throw badRequestError('Hạng phòng không hợp lệ.');

                const start = String(b.NgayNhanDuKien || '');
                const end = String(b.NgayTraDuKien || '');
                const stayNights = calcNights(start, end);
                if (stayNights < 1 || stayNights > 90 || start < businessDate) {
                    throw badRequestError('Khoảng ngày nhận/trả phòng không hợp lệ.');
                }

                const guests = Number(b.SoKhach || 1);
                if (!Number.isInteger(guests) || guests < 1 || guests > Number(roomType.SucChua || 2)) {
                    throw badRequestError('Số lượng khách vượt quá sức chứa hạng phòng.');
                }

                const hasIncidentBlock = serverIncidents.some(i =>
                    i.MaPhong === srvRoom.MaPhong && i.TrangThai !== 'Quản lý xác nhận hoàn tất'
                );
                if (hasIncidentBlock) {
                    const incErr = new Error(`Phòng ${srvRoom.MaPhong} đang bảo trì, vui lòng chọn phòng khác.`);
                    incErr.statusCode = 409;
                    throw incErr;
                }

                const hasOverlap = serverBookings.some(ex =>
                    ex.MaPhong === srvRoom.MaPhong &&
                    (ex.TrangThai === 'Chờ nhận phòng' || ex.TrangThai === 'Đã nhận phòng') &&
                    String(ex.NgayNhanDuKien) < end &&
                    start < String(ex.NgayTraDuKien)
                );
                if (hasOverlap) {
                    const conflictErr = new Error(`Phòng ${srvRoom.MaPhong} vừa có khách khác giữ chỗ trong khoảng ngày này. Vui lòng chọn lại.`);
                    conflictErr.statusCode = 409;
                    throw conflictErr;
                }

                // Server tự tính giá gốc & kiểm tra mã khuyến mãi (chống giả mạo giá 0đ)
                const baseRate = Number(roomType.GiaTieuChuan || 0);
                const floorRate = Number(roomType.GiaSan || 0);
                let finalRate = baseRate;
                let appliedPromoCode = '';
                const requestedPromo = String(b.MaKhuyenMai || '').trim().toUpperCase();

                if (requestedPromo) {
                    const promoObj = promos.find(p =>
                        String(p.code || '').toUpperCase() === requestedPromo &&
                        p.status === 'Đã duyệt' &&
                        p.type === roomType.MaLoaiPhong &&
                        p.start <= start &&
                        p.end >= start
                    );
                    if (!promoObj) {
                        throw badRequestError(`Mã khuyến mãi "${requestedPromo}" không hợp lệ cho hạng phòng hoặc ngày nhận này.`);
                    }
                    const dailyLimit = Number(promoObj.dailyLimit || 0);
                    const usedCount = Number(promoObj.usedByDate?.[businessDate] || 0) + (pendingBatchPromoUsed[requestedPromo] || 0);
                    if (dailyLimit > 0 && usedCount >= dailyLimit) {
                        throw badRequestError(`Mã khuyến mãi "${requestedPromo}" đã hết suất trong ngày.`);
                    }
                    const discounted = roundMoney(baseRate * (1 - Number(promoObj.percent || 0) / 100));
                    if (discounted < floorRate) {
                        throw badRequestError('Giá sau khuyến mãi thấp hơn giá sàn quy định.');
                    }
                    finalRate = discounted;
                    appliedPromoCode = promoObj.code;
                    pendingBatchPromoUsed[requestedPromo] = (pendingBatchPromoUsed[requestedPromo] || 0) + 1;
                }

                const totalEstimate = roundMoney(finalRate * stayNights);
                const sanitized = {
                    MaPDP: String(b.MaPDP),
                    MaKH: myId,
                    MaPhong: srvRoom.MaPhong,
                    MaLoaiPhong: roomType.MaLoaiPhong,
                    NgayNhanDuKien: start,
                    NgayTraDuKien: end,
                    SoDem: stayNights,
                    SoKhach: guests,
                    DonGia: finalRate,
                    TongTienDuKien: totalEstimate,
                    TienCoc: 0,
                    TrangThai: 'Chờ nhận phòng',
                    GhiChu: String(b.GhiChu || '').slice(0, 2000),
                    NgayTao: now,
                    NgayDatKM: appliedPromoCode ? businessDate : '',
                    ThueSuat: taxRate,
                    MaKhuyenMai: appliedPromoCode,
                    LichGia: [{ start, end, room: srvRoom.MaPhong, rate: finalRate }]
                };
                serverBookings.push(sanitized);
                existingIds.add(sanitized.MaPDP);
                if (appliedPromoCode) {
                    const key = `${appliedPromoCode}::${businessDate}`;
                    newlyAddedBookingPromoCounts[key] = (newlyAddedBookingPromoCounts[key] || 0) + 1;
                }
                mutated = true;
            }
            if (mutated) {
                upsert.run('PhieuDatPhong', JSON.stringify(serverBookings), now);
            }
        }
    }

    if (Object.prototype.hasOwnProperty.call(updates || {}, 'SSA_Workflows_v1')) {
        const incomingWf = safeParseMaybeString(updates.SSA_Workflows_v1, null);
        if (incomingWf && typeof incomingWf === 'object') {
            const serverWf = parseKey('SSA_Workflows_v1', {}) || {};
            const serverBookings = parseKey('PhieuDatPhong', []);
            const myBookingIds = new Set(serverBookings.filter(b => b.MaKH === myId).map(b => b.MaPDP));
            const businessDate = serverWf.businessDate || todayStr();
            let wfChanged = false;

            // 1. Merge guest requests belonging to this customer's bookings
            serverWf.requests = Array.isArray(serverWf.requests) ? serverWf.requests : [];
            const existingReqIds = new Set(serverWf.requests.map(r => r.id));
            if (Array.isArray(incomingWf.requests)) {
                for (const reqItem of incomingWf.requests.slice(-20)) {
                    if (!reqItem || !reqItem.id || existingReqIds.has(reqItem.id)) continue;
                    if (!myBookingIds.has(reqItem.booking)) continue;
                    serverWf.requests.push({
                        id: String(reqItem.id).slice(0, 60),
                        booking: String(reqItem.booking),
                        customer: myId,
                        kind: String(reqItem.kind || 'Yêu cầu').slice(0, 80),
                        note: String(reqItem.note || '').slice(0, 2000),
                        date: businessDate,
                        status: 'Chờ xử lý',
                        response: ''
                    });
                    existingReqIds.add(reqItem.id);
                    wfChanged = true;
                }
            }

            // 2. Apply daily promo usage increments tied strictly to newly created bookings
            if (Object.keys(newlyAddedBookingPromoCounts).length && Array.isArray(serverWf.promotions)) {
                for (const [k, delta] of Object.entries(newlyAddedBookingPromoCounts)) {
                    const [code, pDate] = k.split('::');
                    const promo = serverWf.promotions.find(p => p.code === code);
                    if (promo && Number(promo.dailyLimit || 0) > 0) {
                        promo.usedByDate ||= {};
                        promo.usedByDate[pDate] = Number(promo.usedByDate[pDate] || 0) + delta;
                        wfChanged = true;
                    }
                }
            }

            // 3. Append sanitized guest audit logs authored by this customer (tối đa 10 dòng / request)
            serverWf.logs = Array.isArray(serverWf.logs) ? serverWf.logs : [];
            const existingLogIds = new Set(serverWf.logs.map(l => l.id));
            if (Array.isArray(incomingWf.logs)) {
                let addedLogs = 0;
                for (const entry of incomingWf.logs.slice(-20)) {
                    if (addedLogs >= 10) break;
                    if (!entry || !entry.id || existingLogIds.has(entry.id) || entry.actor !== myId) continue;
                    serverWf.logs.push({
                        id: String(entry.id).slice(0, 60),
                        at: String(entry.at || now).slice(0, 40),
                        date: businessDate,
                        actor: myId,
                        name: String(entry.name || '').slice(0, 80),
                        role: 'khachhang',
                        action: String(entry.action || '').slice(0, 80),
                        target: String(entry.target || '').slice(0, 80),
                        details: String(entry.details || '').slice(0, 300)
                    });
                    existingLogIds.add(entry.id);
                    addedLogs += 1;
                    wfChanged = true;
                }
            }

            if (wfChanged) {
                upsert.run('SSA_Workflows_v1', JSON.stringify(serverWf), now);
                mutated = true;
            }
        }
    }

    if (Object.prototype.hasOwnProperty.call(updates || {}, 'SSA_UserVouchers_v1')) {
        const incomingV = safeParseMaybeString(updates.SSA_UserVouchers_v1, null);
        if (incomingV && typeof incomingV === 'object') {
            const serverV = parseKey('SSA_UserVouchers_v1', {}) || {};
            const serverWf = parseKey('SSA_Workflows_v1', {}) || {};
            const businessDate = serverWf.businessDate || todayStr();
            const validPromoCodes = new Set(
                (Array.isArray(serverWf.promotions) ? serverWf.promotions : [])
                    .filter(p => p.status === 'Đã duyệt' && p.start <= businessDate && p.end >= businessDate)
                    .map(p => String(p.code || '').toUpperCase())
            );
            if (Object.prototype.hasOwnProperty.call(incomingV, myId) && incomingV[myId] && typeof incomingV[myId] === 'object') {
                const prevUserWallet = (serverV[myId] && typeof serverV[myId] === 'object') ? { ...serverV[myId] } : {};
                const todayCodes = incomingV[myId][businessDate];
                if (Array.isArray(todayCodes)) {
                    const sanitizedCodes = [];
                    for (const rawCode of todayCodes.slice(0, 15)) {
                        const c = String(rawCode || '').trim().toUpperCase();
                        if (validPromoCodes.has(c) && !sanitizedCodes.includes(c)) {
                            sanitizedCodes.push(c);
                        }
                    }
                    prevUserWallet[businessDate] = sanitizedCodes;
                    serverV[myId] = prevUserWallet;
                    upsert.run('SSA_UserVouchers_v1', JSON.stringify(serverV), now);
                    mutated = true;
                }
            }
        }
    }

    if (Object.prototype.hasOwnProperty.call(updates || {}, 'SSA_Reviews_v1')) {
        const incomingRev = safeParseMaybeString(updates.SSA_Reviews_v1, null);
        if (Array.isArray(incomingRev)) {
            const serverRev = parseKey('SSA_Reviews_v1', []);
            const serverBookings = parseKey('PhieuDatPhong', []);
            const existingBookings = new Set(serverRev.map(r => r.MaPDP));
            const eligibleMyBookings = new Set(
                serverBookings.filter(b => b.MaKH === myId && b.TrangThai === 'Đã trả phòng').map(b => b.MaPDP)
            );
            let revChanged = false;
            for (const r of incomingRev) {
                if (!r || !r.MaPDP || existingBookings.has(r.MaPDP)) continue;
                if (!eligibleMyBookings.has(r.MaPDP)) continue;
                const stars = Number(r.SoSao);
                if (!Number.isInteger(stars) || stars < 1 || stars > 5) continue;
                serverRev.push({
                    MaPDP: String(r.MaPDP),
                    MaKH: myId,
                    SoSao: stars,
                    NhanXet: String(r.NhanXet || '').trim().slice(0, 1000),
                    NgayDanhGia: String(r.NgayDanhGia || now)
                });
                existingBookings.add(r.MaPDP);
                revChanged = true;
            }
            if (revChanged) {
                upsert.run('SSA_Reviews_v1', JSON.stringify(serverRev), now);
                mutated = true;
            }
        }
    }

    if (mutated) {
        syncRelationalTables();
        stateVersion += 1;
    }
    return { version: stateVersion };
}

function getAllStorage() {
    openDB();
    const rows = db.prepare('SELECT Khoa, GiaTriJson FROM HeThongLuuTru').all();
    const items = {};
    for (const r of rows) {
        items[r.Khoa] = r.GiaTriJson;
    }
    return { version: stateVersion, items };
}

function parseKey(key, fallback) {
    const row = db.prepare('SELECT GiaTriJson FROM HeThongLuuTru WHERE Khoa = ?').get(key);
    if (!row) return fallback;
    try {
        return JSON.parse(row.GiaTriJson);
    } catch {
        return fallback;
    }
}

function syncRelationalTables() {
    const customers = parseKey('KhachHang', []);
    const staff = parseKey('NhanVien', []);
    const types = parseKey('LoaiPhong', []);
    const rooms = parseKey('Phong', []);
    const bookings = parseKey('PhieuDatPhong', []);
    const incidents = parseKey('SuCoKyThuat', []);
    const extra = parseKey('SSA_Workflows_v1', {}) || {};

    db.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;');
    try {
        db.exec(`
            DELETE FROM HoaDonTong;
            DELETE FROM PhieuDichVu;
            DELETE FROM PhieuTieuHao;
            DELETE FROM PhieuBaoTri;
            DELETE FROM PhieuDatPhong;
            DELETE FROM Phong;
            DELETE FROM LoaiPhong;
            DELETE FROM NhanVien;
            DELETE FROM KhachHang;
            DELETE FROM BaoCaoKiemToan;
        `);

        const insKH = db.prepare('INSERT OR REPLACE INTO KhachHang (MaKH, HoTen, NgaySinh, SoGiayTo, SDT, Email, TaiKhoan, MatKhau) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        for (const c of customers) {
            insKH.run(String(c.MaKH || ''), String(c.HoTen || ''), String(c.NgaySinh || '1999-01-01'), String(c.SoGiayTo || '079203001234'), String(c.SDT || '0900000000'), String(c.Email || ''), String(c.username || ''), String(c.password || ''));
        }

        const insNV = db.prepare('INSERT OR REPLACE INTO NhanVien (MaNV, HoTen, PhongBan, ChucDanh, MatKhau) VALUES (?, ?, ?, ?, ?)');
        for (const s of staff) {
            insNV.run(String(s.MaNV || ''), String(s.HoTen || ''), String(s.PhongBan || 'Vận Hành'), String(s.ChucDanh || 'letan'), String(s.pass || '123'));
        }

        const insLP = db.prepare('INSERT OR REPLACE INTO LoaiPhong (MaLoaiPhong, TenLoai, SucChua, GiaSan, GiaTieuChuan) VALUES (?, ?, ?, ?, ?)');
        for (const t of types) {
            const rate = Number(t.GiaTieuChuan || 100);
            const floor = Number(t.GiaSan ?? 0);
            insLP.run(String(t.MaLoaiPhong || ''), String(t.TenLoai || ''), Math.max(1, Number(t.SucChua || 2)), floor, Math.max(floor, rate));
        }

        const insP = db.prepare('INSERT OR REPLACE INTO Phong (MaPhong, MaLoaiPhong, TrangThaiVeSinh) VALUES (?, ?, ?)');
        for (const r of rooms) {
            insP.run(String(r.MaPhong || ''), String(r.MaLoaiPhong || ''), String(r.TrangThaiVeSinh || 'Sẵn Sàng Đón Khách'));
        }

        const insPDP = db.prepare(`INSERT OR REPLACE INTO PhieuDatPhong
            (MaPDP, MaKH, MaPhong, MaLoaiPhong, NgayNhanDuKien, NgayTraDuKien, SoDem, SoLuongKhach, DonGia, TongTienDuKien, TienCoc, TrangThai, GiayTo, QuyenMoPhong, KhaiBaoTamTru, GhiChu)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const b of bookings) {
            insPDP.run(
                String(b.MaPDP || ''),
                String(b.MaKH || ''),
                String(b.MaPhong || ''),
                String(b.MaLoaiPhong || ''),
                String(b.NgayNhanDuKien || todayStr()),
                String(b.NgayTraDuKien || todayStr()),
                Math.max(1, Number(b.SoDem || 1)),
                Math.max(1, Number(b.SoKhach || 1)),
                Number(b.DonGia || 0),
                Number(b.TongTienDuKien || 0),
                Number(b.TienCoc || 0),
                String(b.TrangThai || 'Chờ nhận phòng'),
                String(b.GiayTo || ''),
                String(b.QuyenMoPhong || ''),
                b.KhaiBaoTamTru ? JSON.stringify(b.KhaiBaoTamTru) : '',
                String(b.GhiChu || '')
            );
        }

        const insPDV = db.prepare('INSERT OR REPLACE INTO PhieuDichVu (MaPDV, MaPDP, ThoiGian, TenDichVu, SoLuong, DonGia, ThanhTien, KhachXacNhan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        const insPTH = db.prepare('INSERT OR REPLACE INTO PhieuTieuHao (MaPTH, MaPDP, MaSanPham, SoLuong, DonGia, ThanhTien, ThoiGian) VALUES (?, ?, ?, ?, ?, ?, ?)');
        for (const line of (extra.lines || [])) {
            if (line.kind === 'minibar') {
                insPTH.run(String(line.id || ''), String(line.booking || ''), String(line.label || ''), Math.max(1, Number(line.quantity || 1)), Number(line.unitPrice || line.amount || 0), Number(line.amount || 0), String(line.date || todayStr()));
            } else {
                insPDV.run(String(line.id || ''), String(line.booking || ''), String(line.date || todayStr()), String(line.label || ''), Math.max(1, Number(line.quantity || 1)), Number(line.unitPrice || line.amount || 0), Number(line.amount || 0), String(line.confirmedBy || ''));
            }
        }

        const insPBT = db.prepare('INSERT OR REPLACE INTO PhieuBaoTri (MaPBT, MaPhong, MaThietBi, MaNV, MoTa, ThoiGianBao, ThoiGianHoanTat, TrangThai) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        for (const i of incidents) {
            insPBT.run(String(i.MaSC || ''), String(i.MaPhong || ''), String(i.NhomSuCo || i.KhuVuc || 'Thiết bị'), String(i.MaNVBao || 'NV01'), String(i.MoTa || ''), String(i.NgayTao || ''), String(i.NgayCapNhat || ''), String(i.TrangThai || ''));
        }

        const insHD = db.prepare('INSERT OR REPLACE INTO HoaDonTong (MaHD, MaPDP, TongTienPhong, TongTienDichVu, Thue, TienCocCanTru, SoTienQuyetToan, PhuongThucThanhToan, MaGiaoDich, NgayThanhToan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        for (const inv of (extra.invoices || [])) {
            insHD.run(
                String(inv.id || ''),
                String(inv.booking || ''),
                Number(inv.roomTotal || 0),
                Number(inv.service || 0),
                Number(inv.tax || 0),
                Number(inv.deposit || 0),
                Number(inv.due || 0),
                String(inv.payment?.method || 'Tiền mặt'),
                String(inv.payment?.ref || ''),
                String(inv.issuedAt || inv.date || todayStr())
            );
        }

        const insBC = db.prepare('INSERT OR REPLACE INTO BaoCaoKiemToan (MaKy, NgayChotSo, TongDoanhThu, DoanhThuPhong, DoanhThuDV, ThucThu, TyLeLapDay, TrangThai) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        for (const r of (extra.reports || [])) {
            const roomRev = Number(r.roomRevenue || 0);
            const svcRev = Number(r.services || 0);
            insBC.run(String(r.id || ''), String(r.date || todayStr()), roomRev + svcRev, roomRev, svcRev, Number(r.receipts || 0), Math.min(100, Math.max(0, Number(r.occupancy || 0))), 'Đã khóa sổ');
        }

        db.exec('COMMIT;');
    } catch (err) {
        try { db.exec('ROLLBACK;'); } catch {}
        throw err;
    }

    syncToSqlServer({ customers, staff, types, rooms, bookings, incidents, extra });
}

function updateStorage(updates) {
    openDB();
    const now = new Date().toISOString();
    const upsert = db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)');
    const del = db.prepare('DELETE FROM HeThongLuuTru WHERE Khoa = ?');
    for (const [k, v] of Object.entries(updates || {})) {
        if (!ALLOWED_KEYS.has(k)) continue;
        if (v === null || v === undefined) {
            del.run(k);
        } else {
            const raw = typeof v === 'string' ? v : JSON.stringify(v);
            upsert.run(k, raw, now);
        }
    }
    syncRelationalTables();
    stateVersion += 1;
    return { version: stateVersion };
}

function resetToSeed() {
    openDB();
    const seed = SEED_DATA();
    const now = new Date().toISOString();
    const upsert = db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)');
    for (const [k, v] of Object.entries(seed)) {
        upsert.run(k, JSON.stringify(v), now);
    }
    ensureHashedPasswords();
    syncRelationalTables();
    stateVersion += 1;
    return { version: stateVersion };
}

function getRelationalSummary() {
    openDB();
    const tables = ['KhachHang', 'NhanVien', 'LoaiPhong', 'Phong', 'PhieuDatPhong', 'PhieuDichVu', 'PhieuTieuHao', 'PhieuBaoTri', 'HoaDonTong', 'BaoCaoKiemToan'];
    const result = {};
    for (const t of tables) {
        const rows = db.prepare(`SELECT * FROM ${t}`).all();
        result[t] = (t === 'KhachHang' || t === 'NhanVien')
            ? rows.map(r => ({ ...r, MatKhau: '[ĐÃ BĂM BẢO MẬT]' }))
            : rows;
    }
    return { dbFile: path.basename(DB_FILE), sqlServer: MSSQL_SERVER, sqlDatabase: 'SSA_Hotel_PMS', version: stateVersion, tables: result };
}

function getOrCreateServerSecret(name) {
    openDB();
    const key = `__ServerSecret_${String(name || 'default').replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const row = db.prepare('SELECT GiaTriJson FROM HeThongLuuTru WHERE Khoa = ?').get(key);
    if (row && row.GiaTriJson) {
        try {
            const parsed = JSON.parse(row.GiaTriJson);
            if (typeof parsed === 'string' && parsed.length >= 32) return parsed;
        } catch {}
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run(key, JSON.stringify(fresh), new Date().toISOString());
    return fresh;
}

function prevIsoDate(isoDate) {
    const ts = Date.parse(`${isoDate}T00:00:00Z`);
    if (!Number.isFinite(ts)) throw badRequestError('Ngày kinh doanh không hợp lệ.');
    return new Date(ts - 86400000).toISOString().slice(0, 10);
}

function reopenLastNightAudit({ staffUserId, staffName = '', password = '', reason = '' }) {
    openDB();
    const staffList = parseKey('NhanVien', []);
    const staff = staffList.find(s => s.MaNV === staffUserId);
    if (!staff || String(staff.ChucDanh || '').trim().toLowerCase() !== 'admin') {
        throw forbiddenError('Chỉ tài khoản Ban Giám Đốc (admin) mới có quyền hoàn tác khóa sổ Night Audit.');
    }
    if (!sec.verifyPassword(password, staff.pass)) {
        const err = new Error('Mật khẩu xác nhận Ban Giám Đốc không chính xác.');
        err.statusCode = 401;
        throw err;
    }
    const cleanReason = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (cleanReason.length < 10) {
        throw badRequestError('Vui lòng nhập lý do hoàn tác khóa sổ rõ ràng (tối thiểu 10 ký tự).');
    }

    const extra = parseKey('SSA_Workflows_v1', {}) || {};
    const bookings = parseKey('PhieuDatPhong', []);
    const currentDate = String(extra.businessDate || todayStr());
    const targetDate = prevIsoDate(currentDate);
    const reports = Array.isArray(extra.reports) ? extra.reports : [];

    if (reports.some(r => String(r.date || '') >= currentDate)) {
        throw badRequestError(`Ngày ${currentDate} đã có báo cáo khóa sổ, không thể hoàn tác kỳ trước đó.`);
    }
    const targetIdx = reports.findIndex(r => r.date === targetDate);
    if (targetIdx < 0) {
        throw badRequestError(`Không tìm thấy kỳ khóa sổ gần nhất (${targetDate}) để hoàn tác.`);
    }
    const removed = reports[targetIdx];
    const lockedAt = String(removed.at || '');

    // Kiểm tra an toàn: chặn hoàn tác nếu ngày mới (D+1) đã phát sinh giao dịch tài chính hoặc lưu trú mới
    const blockers = [];
    const newInvoices = (extra.invoices || []).filter(inv =>
        String(inv.date || '') >= currentDate || (lockedAt && String(inv.issuedAt || '') > lockedAt)
    );
    if (newInvoices.length) blockers.push(`${newInvoices.length} hóa đơn mới (${newInvoices.slice(0, 2).map(x => x.id).join(', ')})`);

    const newPayments = (extra.payments || []).filter(p =>
        String(p.date || '') >= currentDate || (lockedAt && String(p.at || '') > lockedAt)
    );
    if (newPayments.length) blockers.push(`${newPayments.length} bút toán thanh toán/cọc mới`);

    const newOrders = (extra.orders || []).filter(o =>
        String(o.date || '') >= currentDate ||
        String(o.settlement?.date || '') >= currentDate ||
        (lockedAt && String(o.at || '') > lockedAt)
    );
    if (newOrders.length) blockers.push(`${newOrders.length} đơn POS mới`);

    const newLines = (extra.lines || []).filter(l =>
        String(l.date || '') >= currentDate || (lockedAt && String(l.at || '') > lockedAt)
    );
    if (newLines.length) blockers.push(`${newLines.length} phụ phí/minibar/điều chỉnh Folio mới`);

    const newBookingActs = (Array.isArray(bookings) ? bookings : []).filter(b =>
        String(b.NgayDatKM || '') >= currentDate ||
        (lockedAt && (
            String(b.NgayTao || '') > lockedAt ||
            String(b.NgayCheckIn || '') > lockedAt ||
            String(b.NgayCheckOut || '') > lockedAt
        ))
    );
    if (newBookingActs.length) blockers.push(`${newBookingActs.length} thao tác đặt/nhận/trả phòng mới (${newBookingActs.slice(0, 2).map(x => x.MaPDP).join(', ')})`);

    if (blockers.length) {
        const err = new Error(`Không thể hoàn tác khóa sổ ngày ${targetDate} vì ngày kinh doanh ${currentDate} đã phát sinh giao dịch mới: ${blockers.join('; ')}.`);
        err.statusCode = 409;
        throw err;
    }

    const nowIso = new Date().toISOString();
    extra.reports = reports.filter((_, idx) => idx !== targetIdx);
    extra.businessDate = targetDate;
    extra.reopenedDate = targetDate;
    extra.logs = Array.isArray(extra.logs) ? extra.logs : [];
    extra.logs.push({
        id: `LOG-REOPEN-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        at: nowIso,
        date: targetDate,
        by: staff.MaNV,
        name: staff.HoTen || staffName || 'Ban Giám Đốc',
        action: 'Hoàn tác khóa sổ Night Audit',
        target: `${removed.id} (${targetDate}) · Lý do: ${cleanReason}`
    });

    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('SSA_Workflows_v1', JSON.stringify(extra), nowIso);
    syncRelationalTables();
    stateVersion += 1;

    return {
        reopenedDate: targetDate,
        previousBusinessDate: currentDate,
        removedReport: removed,
        version: stateVersion
    };
}

function appendNfcAccessLog(entry) {
    openDB();
    const extra = parseKey('SSA_Workflows_v1', {}) || {};
    extra.nfcLogs = Array.isArray(extra.nfcLogs) ? extra.nfcLogs : [];
    extra.nfcLogs.push(entry);
    if (extra.nfcLogs.length > 500) {
        extra.nfcLogs = extra.nfcLogs.slice(-500);
    }
    const now = new Date().toISOString();
    db.prepare('INSERT OR REPLACE INTO HeThongLuuTru (Khoa, GiaTriJson, CapNhatLuc) VALUES (?, ?, ?)')
        .run('SSA_Workflows_v1', JSON.stringify(extra), now);
    stateVersion += 1;
    return entry;
}

module.exports = {
    openDB,
    getAllStorage,
    getScopedStorage,
    updateStorage,
    updateScopedStorage,
    getOrCreateServerSecret,
    todayStr,
    reopenLastNightAudit,
    appendNfcAccessLog,
    resetToSeed,
    getRelationalSummary,
    createSession,
    getSession,
    deleteSession,
    deleteUserSessions,
    listActiveSessions,
    recordSecurityEvent,
    getSecurityAuditLogs,
    authenticateCustomer,
    registerCustomer,
    changeCustomerPassword,
    authenticateStaff,
    authenticateStaffWith2fa,
    getStaffTotpStatus,
    beginStaffTotpSetup,
    confirmStaffTotpSetup,
    disableStaffTotp,
    changeStaffPassword,
    createPasswordResetToken,
    consumePasswordResetToken,
    requestGuestEmailOtp,
    revokeGuestEmailOtp,
    resetGuestPasswordWithEmailOtp,
    getVersion: () => stateVersion
};
