'use strict';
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

const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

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
    if (process.env.NODE_ENV === 'test') return;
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

function openDB() {
    if (db) return db;
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    db = new DatabaseSync(DB_FILE);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');
    db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
    const count = db.prepare('SELECT COUNT(*) AS c FROM HeThongLuuTru').get().c;
    if (!count) {
        resetToSeed();
    } else {
        ensureSeedCustomers();
        ensureCleanRoomStates();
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

function createSession(scope, safeUser) {
    openDB();
    purgeExpiredSessions();
    const token = sec.generateSessionToken();
    const tokenHash = sec.hashSessionToken(token);
    const userId = String(safeUser.MaNV || safeUser.MaKH || '');
    const role = String(safeUser.ChucDanh || 'guest');
    const expiresAt = Date.now() + sec.SESSION_TTL_MS;
    db.prepare('INSERT OR REPLACE INTO PhienDangNhap (TokenHash, Scope, UserId, Role, UserJson, ExpiresAt) VALUES (?, ?, ?, ?, ?, ?)')
        .run(tokenHash, scope, userId, role, JSON.stringify(safeUser), expiresAt);
    return token;
}

function getSession(token, expectedScope) {
    if (!token) return null;
    openDB();
    const tokenHash = sec.hashSessionToken(token);
    const row = db.prepare('SELECT Scope, UserId, Role, UserJson, ExpiresAt FROM PhienDangNhap WHERE TokenHash = ?').get(tokenHash);
    if (!row) return null;
    if (Number(row.ExpiresAt || 0) <= Date.now() || (expectedScope && row.Scope !== expectedScope)) {
        if (Number(row.ExpiresAt || 0) <= Date.now()) {
            db.prepare('DELETE FROM PhienDangNhap WHERE TokenHash = ?').run(tokenHash);
        }
        return null;
    }
    try {
        return {
            scope: row.Scope,
            userId: row.UserId,
            role: row.Role,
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

function authenticateCustomer(username, password) {
    openDB();
    const cleanUser = String(username || '').trim().toLowerCase();
    const customers = parseKey('KhachHang', []);
    if (!cleanUser || !Array.isArray(customers)) return null;
    const found = customers.find(c => String(c.username || '').toLowerCase() === cleanUser);
    if (!found || !sec.verifyPassword(password, found.password)) return null;
    return sec.stripCustomerSecrets(found);
}

function registerCustomer(payload) {
    openDB();
    const HoTen = String(payload?.HoTen || '').trim().slice(0, 80);
    const SDT = String(payload?.SDT || '').trim().slice(0, 20);
    const Email = String(payload?.Email || '').trim().slice(0, 100);
    const username = String(payload?.username || '').trim().toLowerCase();
    const password = String(payload?.password || '');

    if (!HoTen || !SDT) throw new Error('Vui lòng nhập đầy đủ họ tên và số điện thoại.');
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        throw new Error('Tên đăng nhập chỉ dùng chữ, số, dấu gạch dưới và dài 3–20 ký tự.');
    }
    if (password.length < 3 || password.length > 100) {
        throw new Error('Mật khẩu phải từ 3 đến 100 ký tự.');
    }

    const customers = parseKey('KhachHang', []);
    if (customers.some(c => String(c.username || '').toLowerCase() === username)) {
        throw new Error('Tên đăng nhập này đã tồn tại. Vui lòng chọn tên khác.');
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

function authenticateStaff(username, password) {
    openDB();
    const cleanUser = String(username || '').trim().toLowerCase();
    const staffList = parseKey('NhanVien', []);
    if (!cleanUser || !Array.isArray(staffList)) return null;
    const found = staffList.find(s =>
        String(s.ChucDanh || '').toLowerCase() === cleanUser ||
        String(s.MaNV || '').toLowerCase() === cleanUser
    );
    if (!found || !sec.verifyPassword(password, found.pass)) return null;
    return sec.stripStaffSecrets(found);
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
        supplies: []
    };

    const safeVouchers = (myId && userVouchers && typeof userVouchers === 'object' && userVouchers[myId])
        ? { [myId]: userVouchers[myId] }
        : {};

    return {
        version: stateVersion,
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
        for (const [k, v] of Object.entries(updates || {})) {
            if (!ALLOWED_KEYS.has(k) || v === null || v === undefined) continue;
            if (k === 'NhanVien') {
                if (session.role !== 'admin') continue;
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const existing = parseKey('NhanVien', []);
                if (!incoming.length && existing.length) continue;
                const existingMap = new Map(existing.map(s => [s.MaNV, s]));
                const merged = incoming.map(s => {
                    const prev = existingMap.get(s.MaNV);
                    const rawPass = s.pass ? sec.hashPassword(s.pass) : (prev ? prev.pass : sec.hashPassword('123'));
                    return { ...s, pass: rawPass };
                });
                upsert.run('NhanVien', JSON.stringify(merged), now);
                continue;
            }
            if (k === 'KhachHang') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const existing = parseKey('KhachHang', []);
                if (!incoming.length && existing.length) continue;
                const existingMap = new Map(existing.map(c => [c.MaKH, c]));
                const merged = incoming.map(c => {
                    const prev = existingMap.get(c.MaKH);
                    const rawPwd = c.password ? sec.hashPassword(c.password) : (prev ? prev.password : '');
                    return { ...c, password: rawPwd };
                });
                upsert.run('KhachHang', JSON.stringify(merged), now);
                continue;
            }
            if (k === 'LoaiPhong' || k === 'Phong') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const existing = parseKey(k, []);
                if (!incoming.length && existing.length) continue;
                upsert.run(k, JSON.stringify(incoming), now);
                continue;
            }
            if (k === 'PhieuDatPhong') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const cleaned = incoming.filter(b =>
                    b &&
                    b.MaPDP &&
                    !String(b.MaPDP).startsWith('OCC-') &&
                    b.MaKH !== 'OTHER' &&
                    b.MaKH !== 'VERIFIED'
                );
                upsert.run('PhieuDatPhong', JSON.stringify(cleaned), now);
                continue;
            }
            if (k === 'SuCoKyThuat') {
                const incoming = safeParseMaybeString(v, null);
                if (!Array.isArray(incoming)) continue;
                const cleaned = incoming.filter(i => i && i.MaSC && !String(i.MaSC).startsWith('BLK-'));
                upsert.run('SuCoKyThuat', JSON.stringify(cleaned), now);
                continue;
            }
            const raw = typeof v === 'string' ? v : JSON.stringify(v);
            upsert.run(k, raw, now);
        }
        syncRelationalTables();
        stateVersion += 1;
        return { version: stateVersion };
    }

    // Guest scope: chỉ cho phép hợp nhất phiếu đặt phòng mới, yêu cầu lễ tân, ví voucher và đánh giá của chính tài khoản đang đăng nhập
    const myId = session.userId;
    let mutated = false;
    let newlyAddedBookingPromoCounts = {};

    if (Object.prototype.hasOwnProperty.call(updates || {}, 'PhieuDatPhong')) {
        const incomingBookings = safeParseMaybeString(updates.PhieuDatPhong, null);
        if (Array.isArray(incomingBookings)) {
            const serverBookings = parseKey('PhieuDatPhong', []);
            const existingIds = new Set(serverBookings.map(b => b.MaPDP));
            const serverRooms = new Set(parseKey('Phong', []).map(r => r.MaPhong));
            const businessDate = (parseKey('SSA_Workflows_v1', {}) || {}).businessDate || todayStr();

            for (const b of incomingBookings) {
                if (!b || b.MaKH !== myId || !b.MaPDP || existingIds.has(b.MaPDP)) continue;
                if (b.TrangThai && b.TrangThai !== 'Chờ nhận phòng') continue;
                if (!serverRooms.has(b.MaPhong)) continue;
                const hasOverlap = serverBookings.some(ex =>
                    ex.MaPhong === b.MaPhong &&
                    (ex.TrangThai === 'Chờ nhận phòng' || ex.TrangThai === 'Đã nhận phòng') &&
                    String(ex.NgayNhanDuKien) < String(b.NgayTraDuKien) &&
                    String(b.NgayNhanDuKien) < String(ex.NgayTraDuKien)
                );
                if (hasOverlap) {
                    const conflictErr = new Error(`Phòng ${b.MaPhong} vừa có khách khác giữ chỗ trong khoảng ngày này. Vui lòng chọn lại.`);
                    conflictErr.statusCode = 409;
                    throw conflictErr;
                }
                const sanitized = {
                    ...b,
                    MaKH: myId,
                    TienCoc: 0,
                    TrangThai: 'Chờ nhận phòng',
                    GhiChu: String(b.GhiChu || '').slice(0, 2000)
                };
                serverBookings.push(sanitized);
                existingIds.add(sanitized.MaPDP);
                if (sanitized.MaKhuyenMai) {
                    const pDate = sanitized.NgayDatKM || businessDate;
                    const key = `${sanitized.MaKhuyenMai}::${pDate}`;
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
            let wfChanged = false;

            // 1. Merge guest requests belonging to this customer's bookings
            serverWf.requests = Array.isArray(serverWf.requests) ? serverWf.requests : [];
            const existingReqIds = new Set(serverWf.requests.map(r => r.id));
            if (Array.isArray(incomingWf.requests)) {
                for (const reqItem of incomingWf.requests) {
                    if (!reqItem || !reqItem.id || existingReqIds.has(reqItem.id)) continue;
                    if (!myBookingIds.has(reqItem.booking)) continue;
                    serverWf.requests.push({
                        id: String(reqItem.id),
                        booking: String(reqItem.booking),
                        customer: myId,
                        kind: String(reqItem.kind || 'Yêu cầu').slice(0, 80),
                        note: String(reqItem.note || '').slice(0, 2000),
                        date: serverWf.businessDate || todayStr(),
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

            // 3. Append guest audit logs authored by this customer
            serverWf.logs = Array.isArray(serverWf.logs) ? serverWf.logs : [];
            const existingLogIds = new Set(serverWf.logs.map(l => l.id));
            if (Array.isArray(incomingWf.logs)) {
                for (const entry of incomingWf.logs) {
                    if (!entry || !entry.id || existingLogIds.has(entry.id) || entry.actor !== myId) continue;
                    serverWf.logs.push(entry);
                    existingLogIds.add(entry.id);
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
            if (Object.prototype.hasOwnProperty.call(incomingV, myId)) {
                serverV[myId] = incomingV[myId];
                upsert.run('SSA_UserVouchers_v1', JSON.stringify(serverV), now);
                mutated = true;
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

module.exports = {
    openDB,
    getAllStorage,
    getScopedStorage,
    updateStorage,
    updateScopedStorage,
    resetToSeed,
    getRelationalSummary,
    createSession,
    getSession,
    deleteSession,
    authenticateCustomer,
    registerCustomer,
    authenticateStaff,
    getVersion: () => stateVersion
};
