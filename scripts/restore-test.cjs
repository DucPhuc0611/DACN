'use strict';
/**
 * SSA Hotel PMS — Script kiểm thử khôi phục sao lưu (Restore Drill)
 * Mặc định chạy ở chế độ kiểm thử không ghi đè DB chính (an toàn cho diễn tập định kỳ).
 * Truyền `--apply` để thực sự khôi phục vào SSA_DB_PATH (có tự tạo bản .pre-restore.bak trước khi ghi đè).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..');
const TARGET_DB = process.env.SSA_DB_PATH || path.join(ROOT, 'backend', 'database', 'ssa_hotel.db');
const BACKUP_DIR = process.env.SSA_BACKUP_DIR || path.join(ROOT, 'backups');

const REQUIRED_TABLES = [
    'HeThongLuuTru',
    'KhachHang',
    'NhanVien',
    'LoaiPhong',
    'Phong',
    'PhieuDatPhong',
    'PhieuDichVu',
    'PhieuTieuHao',
    'PhieuBaoTri',
    'HoaDonTong',
    'BaoCaoKiemToan',
    'PhienDangNhap',
    'NhatKyBaoMat',
    'MaDatLaiMatKhau'
];

function sha256File(filePath) {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(filePath));
    return hash.digest('hex');
}

function findLatestBackup(dir) {
    if (!fs.existsSync(dir)) return '';
    const files = fs.readdirSync(dir)
        .filter(f => /^ssa_hotel_.*\.db$/.test(f))
        .sort()
        .reverse();
    return files.length ? path.join(dir, files[0]) : '';
}

function runRestoreCheck({ backupPath = '', apply = false } = {}) {
    const candidate = backupPath || findLatestBackup(BACKUP_DIR);
    if (!candidate || !fs.existsSync(candidate)) {
        throw new Error(`Không tìm thấy tệp sao lưu để kiểm thử trong ${BACKUP_DIR}. Hãy chạy "npm run backup" trước.`);
    }

    // 1. Xác thực SHA-256 nếu có file metadata
    const metaPath = candidate + '.sha256.json';
    const actualHash = sha256File(candidate);
    let checksumVerified = false;
    if (fs.existsSync(metaPath)) {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (meta.sha256 && meta.sha256 !== actualHash) {
            throw new Error(`Sai lệch SHA-256! Kỳ vọng ${meta.sha256}, thực tế ${actualHash}. Bản sao lưu có thể đã bị hỏng hoặc sửa đổi.`);
        }
        checksumVerified = true;
    }

    // 2. Diễn tập khôi phục sang tệp tạm và kiểm tra cấu trúc + toàn vẹn
    const sandboxFile = path.join(os.tmpdir(), `ssa_restore_drill_${Date.now()}.db`);
    fs.copyFileSync(candidate, sandboxFile);
    let summary;
    try {
        const db = new DatabaseSync(sandboxFile, { readOnly: true });
        try {
            const intRow = db.prepare('PRAGMA integrity_check').get();
            const integrity = intRow ? Object.values(intRow)[0] : 'error';
            if (integrity !== 'ok') throw new Error(`PRAGMA integrity_check thất bại: ${integrity}`);

            const tables = new Set(
                db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name)
            );
            const missingTables = REQUIRED_TABLES.filter(t => !tables.has(t));
            if (missingTables.length) {
                throw new Error(`Bản sao lưu thiếu bảng bắt buộc: ${missingTables.join(', ')}`);
            }

            // Đảm bảo không có mật khẩu dạng rõ chưa băm
            const unhashedGuests = db.prepare("SELECT COUNT(*) AS n FROM KhachHang WHERE MatKhau <> '' AND MatKhau NOT LIKE 'scrypt$%'").get().n;
            const unhashedStaff = db.prepare("SELECT COUNT(*) AS n FROM NhanVien WHERE MatKhau <> '' AND MatKhau NOT LIKE 'scrypt$%'").get().n;
            if (unhashedGuests > 0 || unhashedStaff > 0) {
                throw new Error(`Phát hiện mật khẩu chưa băm scrypt trong bản sao lưu (KH=${unhashedGuests}, NV=${unhashedStaff}).`);
            }

            summary = {
                ok: true,
                mode: apply ? 'RESTORED' : 'DRY_RUN_VERIFIED',
                backupFile: candidate,
                sha256: actualHash,
                checksumVerified,
                integrity,
                tableCount: tables.size,
                unhashedPasswords: 0
            };
        } finally {
            db.close();
        }
    } finally {
        try { fs.unlinkSync(sandboxFile); } catch {}
    }

    // 3. Chỉ ghi đè DB chính khi có cờ `--apply`
    if (apply) {
        if (fs.existsSync(TARGET_DB)) {
            const preBak = `${TARGET_DB}.pre-restore.${Date.now()}.bak`;
            fs.copyFileSync(TARGET_DB, preBak);
            summary.previousBackup = preBak;
        }
        fs.copyFileSync(candidate, TARGET_DB);
        summary.restoredTo = TARGET_DB;
    }

    console.log(JSON.stringify(summary, null, 2));
    return summary;
}

if (require.main === module) {
    try {
        const args = process.argv.slice(2);
        const apply = args.includes('--apply');
        const fileArg = args.find(a => !a.startsWith('--')) || '';
        runRestoreCheck({ backupPath: fileArg, apply });
    } catch (err) {
        console.error('LỖI KIỂM THỬ KHÔI PHỤC:', err.message);
        process.exit(1);
    }
}

module.exports = { runRestoreCheck };
