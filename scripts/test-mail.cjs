'use strict';
/**
 * SSA Hotel — Công cụ kiểm thử gửi email OTP 6 chữ số (CLI).
 * Cách dùng:
 *   npm run mail:test -- email_nhan@gmail.com
 *   node scripts/test-mail.cjs email_nhan@gmail.com
 */
const fs = require('node:fs');
const path = require('node:path');

(function loadLocalEnv() {
    try {
        const envPath = path.resolve(__dirname, '../.env');
        if (!fs.existsSync(envPath)) return;
        const raw = fs.readFileSync(envPath, 'utf8');
        for (const line of raw.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx <= 0) continue;
            const key = trimmed.slice(0, eqIdx).trim();
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
            if (process.env[key] !== undefined && process.env[key] !== '') continue;
            let val = trimmed.slice(eqIdx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1);
            }
            process.env[key] = val;
        }
    } catch {}
})();

const mailer = require('../backend/mailer.cjs');
const sec = require('../backend/security.cjs');

async function main() {
    const to = String(process.argv[2] || '').trim();
    const status = mailer.getMailerStatus();
    console.log('=== SSA Hotel Mailer Status ===');
    console.log(JSON.stringify(status, null, 2));

    if (!to) {
        console.log('\nCú pháp gửi thử: node scripts/test-mail.cjs <email_nhan>');
        process.exit(0);
    }

    const otpCode = sec.generateEmailOtp6();
    console.log(`\nĐang gửi thử email OTP tới ${mailer.maskEmail(to)}...`);
    try {
        const result = await mailer.sendPasswordResetOtpEmail({
            to,
            guestName: 'Khách hàng kiểm thử SSA Hotel',
            otpCode,
            ttlMinutes: 10
        });
        console.log('Kết quả:', JSON.stringify(result, null, 2));
        if (!result.sent) {
            console.log('Ghi chú: Máy chủ hiện ở chế độ demo (chưa gắn khóa API/SMTP). Xem docs/EMAIL_OTP_SETUP.md.');
            process.exit(2);
        }
        console.log('Gửi email OTP thành công! Kiểm tra hộp thư đến (hoặc Spam).');
    } catch (err) {
        console.error('Gửi email thất bại:', mailer.sanitizeMailError(err));
        process.exit(1);
    }
}

main();
