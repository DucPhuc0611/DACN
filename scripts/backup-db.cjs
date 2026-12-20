'use strict';
/**
 * SSA Hotel PMS — Script sao lưu cơ sở dữ liệu SQLite nhất quán (Nguyên tắc 3-2-1)
 * Dùng `VACUUM INTO` của SQLite (Node 24 built-in `node:sqlite`) để tạo bản sao lưu nguyên tử
 * không làm khóa hay hỏng dữ liệu đang hoạt động, kèm checksum SHA-256 và tùy chọn đồng bộ offsite.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..');
const SOURCE_DB = process.env.SSA_DB_PATH || path.join(ROOT, 'backend', 'database', 'ssa_hotel.db');
const BACKUP_DIR = process.env.SSA_BACKUP_DIR || path.join(ROOT, 'backups');
const OFFSITE_DIR = process.env.SSA_BACKUP_OFFSITE_DIR || '';
const KEEP_COUNT = Math.max(3, Number(process.env.SSA_BACKUP_KEEP || 14));

function sha256File(filePath) {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(filePath));
    return hash.digest('hex');
}

function sqlLiteralPath(p) {
    return "'" + String(p).replaceAll("'", "''") + "'";
}

function runBackup() {
    if (!fs.existsSync(SOURCE_DB)) {
        throw new Error(`Không tìm thấy tệp cơ sở dữ liệu nguồn: ${SOURCE_DB}`);
    }
    fs.mkdirSync(BACKUP_DIR, { recursive: true });

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
    const outFile = path.join(BACKUP_DIR, `ssa_hotel_${stamp}.db`);
    const metaFile = outFile + '.sha256.json';

    const db = new DatabaseSync(SOURCE_DB);
    try {
        // Tạo bản sao lưu nguyên tử kể cả khi DB đang chạy WAL mode
        db.exec(`VACUUM INTO ${sqlLiteralPath(outFile)};`);
    } finally {
        db.close();
    }

    // Kiểm tra toàn vẹn ngay bản sao lưu vừa tạo
    const verifyDb = new DatabaseSync(outFile, { readOnly: true });
    let integrity = 'error';
    const counts = {};
    try {
        const res = verifyDb.prepare('PRAGMA integrity_check').get();
        integrity = res ? Object.values(res)[0] : 'error';
        for (const tbl of ['KhachHang', 'NhanVien', 'Phong', 'PhieuDatPhong', 'HoaDonTong', 'BaoCaoKiemToan', 'NhatKyBaoMat']) {
            try {
                counts[tbl] = verifyDb.prepare(`SELECT COUNT(*) AS n FROM ${tbl}`).get().n;
            } catch {
                counts[tbl] = null;
            }
        }
    } finally {
        verifyDb.close();
    }

    if (integrity !== 'ok') {
        try { fs.unlinkSync(outFile); } catch {}
        throw new Error(`Bản sao lưu không đạt kiểm tra integrity_check: ${integrity}`);
    }

    const stat = fs.statSync(outFile);
    const sha256 = sha256File(outFile);
    const metadata = {
        file: path.basename(outFile),
        createdAt: new Date().toISOString(),
        sizeBytes: stat.size,
        sha256,
        integrity,
        counts
    };
    fs.writeFileSync(metaFile, JSON.stringify(metadata, null, 2), 'utf8');

    // Bản sao offsite (phục vụ quy tắc 3-2-1 nếu cấu hình thư mục đồng bộ / ổ gắn ngoài / mount S3)
    let offsiteCopied = false;
    if (OFFSITE_DIR) {
        fs.mkdirSync(OFFSITE_DIR, { recursive: true });
        fs.copyFileSync(outFile, path.join(OFFSITE_DIR, path.basename(outFile)));
        fs.copyFileSync(metaFile, path.join(OFFSITE_DIR, path.basename(metaFile)));
        offsiteCopied = true;
    }

    // Xoay vòng bản sao lưu cũ vượt ngưỡng KEEP_COUNT
    const existing = fs.readdirSync(BACKUP_DIR)
        .filter(f => /^ssa_hotel_.*\.db$/.test(f))
        .sort()
        .reverse();
    for (const oldFile of existing.slice(KEEP_COUNT)) {
        try { fs.unlinkSync(path.join(BACKUP_DIR, oldFile)); } catch {}
        try { fs.unlinkSync(path.join(BACKUP_DIR, oldFile + '.sha256.json')); } catch {}
    }

    console.log(JSON.stringify({
        ok: true,
        backupFile: outFile,
        metaFile,
        sha256,
        sizeBytes: stat.size,
        integrity,
        counts,
        offsiteCopied
    }, null, 2));
}

if (require.main === module) {
    try {
        runBackup();
    } catch (err) {
        console.error('LỖI SAO LƯU:', err.message);
        process.exit(1);
    }
}

module.exports = { runBackup, sha256File };
