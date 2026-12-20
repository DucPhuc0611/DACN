'use strict';
/**
 * SSA Hotel — Bộ gửi email không phụ thuộc thư viện ngoài (Node.js built-in).
 * Hỗ trợ:
 *  1) Resend HTTPS API (biến môi trường RESEND_API_KEY + MAIL_FROM)
 *  2) SMTP trực tiếp qua TLS (cổng 465) hoặc STARTTLS (cổng 587) — tương thích Gmail App Password
 *     (biến môi trường SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM)
 *  3) Khi chưa cấu hình máy chủ mail: trả về mode='demo' để server thông báo rõ ràng.
 */
const net = require('node:net');
const tls = require('node:tls');
const https = require('node:https');

const MAIL_TIMEOUT_MS = 12000;

function maskEmail(email) {
    const raw = String(email || '').trim();
    const at = raw.indexOf('@');
    if (at <= 1) return '***';
    const local = raw.slice(0, at);
    const domain = raw.slice(at);
    const keep = local.length <= 3 ? 1 : 2;
    return `${local.slice(0, keep)}***${domain}`;
}

function isResendConfigured() {
    return Boolean(String(process.env.RESEND_API_KEY || '').trim());
}

function isSmtpConfigured() {
    return Boolean(
        String(process.env.SMTP_HOST || '').trim() &&
        String(process.env.SMTP_USER || '').trim() &&
        String(process.env.SMTP_PASS || '').trim()
    );
}

function isMailerConfigured() {
    return isResendConfigured() || isSmtpConfigured();
}

function encodeHeaderUtf8(text) {
    return `=?UTF-8?B?${Buffer.from(String(text || ''), 'utf8').toString('base64')}?=`;
}

function buildResetEmailContent({ guestName, otpCode, ttlMinutes = 10 }) {
    const safeName = String(guestName || 'Quý khách').replace(/[<>]/g, '');
    const subject = `[SSA Hotel] Mã xác thực đặt lại mật khẩu: ${otpCode}`;
    const text = [
        `Xin chào ${safeName},`,
        '',
        `Mã xác thực 6 chữ số để đặt lại mật khẩu tài khoản SSA Hotel của bạn là: ${otpCode}`,
        `Mã có hiệu lực trong ${ttlMinutes} phút và chỉ sử dụng được một lần duy nhất.`,
        '',
        'Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.',
        'Trân trọng,',
        'SSA Hotel · 86 Lê Thánh Tôn, Quận 1, TP. Hồ Chí Minh'
    ].join('\n');
    const html = `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #dedbd1;padding:24px;color:#1f332b;background:#ffffff;">
            <p style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#8b6d43;margin:0 0 8px;">SSA HOTEL · QUẬN 1 · SÀI GÒN</p>
            <h2 style="margin:0 0 14px;font-size:20px;color:#1f332b;">Mã xác thực đặt lại mật khẩu</h2>
            <p style="font-size:14px;line-height:1.6;">Xin chào <strong>${safeName}</strong>,</p>
            <p style="font-size:14px;line-height:1.6;">Bạn vừa yêu cầu đặt lại mật khẩu tài khoản tại SSA Hotel. Vui lòng nhập mã xác thực 6 chữ số dưới đây:</p>
            <div style="margin:20px 0;padding:16px;background:#f7f6f1;border:1px solid #d6d2c6;text-align:center;">
                <span style="font-family:monospace;font-size:32px;font-weight:700;letter-spacing:0.35em;color:#1f332b;">${otpCode}</span>
            </div>
            <p style="font-size:13px;color:#5c655f;line-height:1.6;">Mã có hiệu lực trong <strong>${ttlMinutes} phút</strong> và chỉ sử dụng một lần. Không chia sẻ mã này cho bất kỳ ai.</p>
            <hr style="border:none;border-top:1px solid #e5e2d9;margin:18px 0;">
            <p style="font-size:12px;color:#7a827d;margin:0;">SSA Hotel · 86 Lê Thánh Tôn, Phường Bến Nghé, Quận 1, TP. HCM</p>
        </div>
    `.trim();
    return { subject, text, html };
}

function sendViaResend({ to, subject, text, html }) {
    const apiKey = String(process.env.RESEND_API_KEY || '').trim();
    const from = String(process.env.MAIL_FROM || 'SSA Hotel <onboarding@resend.dev>').trim();
    const payload = Buffer.from(JSON.stringify({ from, to: [to], subject, text, html }), 'utf8');

    return new Promise((resolve, reject) => {
        const req = https.request({
            hostname: 'api.resend.com',
            port: 443,
            path: '/emails',
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'Content-Length': String(payload.length)
            }
        }, res => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                const raw = Buffer.concat(chunks).toString('utf8');
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve({ sent: true, mode: 'resend' });
                } else {
                    reject(new Error(`Resend HTTP ${res.statusCode}: ${raw.slice(0, 180)}`));
                }
            });
        });
        req.setTimeout(MAIL_TIMEOUT_MS, () => req.destroy(new Error('Hết thời gian kết nối Resend.')));
        req.on('error', reject);
        req.write(payload);
        req.end();
    });
}

function createSmtpReader(socket) {
    let buffer = '';
    let pending = null;

    function tryResolve() {
        if (!pending) return;
        const lines = buffer.split('\r\n');
        // Dòng cuối cùng có thể chưa hoàn chỉnh
        const completeCount = lines.length - 1;
        let collected = [];
        for (let i = 0; i < completeCount; i++) {
            const line = lines[i];
            collected.push(line);
            if (/^\d{3} /.test(line)) {
                buffer = lines.slice(i + 1).join('\r\n');
                const code = Number(line.slice(0, 3));
                const cb = pending;
                pending = null;
                cb.resolve({ code, response: collected.join('\n') });
                return;
            }
        }
    }

    socket.on('data', chunk => {
        buffer += chunk.toString('utf8');
        tryResolve();
    });

    socket.on('error', err => {
        if (pending) {
            const cb = pending;
            pending = null;
            cb.reject(err);
        }
    });

    socket.on('close', () => {
        if (pending) {
            const cb = pending;
            pending = null;
            cb.reject(new Error('Kết nối SMTP bị đóng đột ngột.'));
        }
    });

    return {
        readResponse() {
            return new Promise((resolve, reject) => {
                pending = { resolve, reject };
                tryResolve();
            });
        },
        async command(line, expectedCodes) {
            socket.write(line + '\r\n');
            const res = await this.readResponse();
            if (expectedCodes && !expectedCodes.includes(res.code)) {
                throw new Error(`SMTP lỗi (${res.code}): ${res.response.slice(0, 160)}`);
            }
            return res;
        }
    };
}

async function sendViaSmtp({ to, subject, text, html }) {
    const host = String(process.env.SMTP_HOST || '').trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const user = String(process.env.SMTP_USER || '').trim();
    const pass = String(process.env.SMTP_PASS || '').trim();
    const fromAddr = String(process.env.MAIL_FROM || user).trim();
    const envelopeFrom = (fromAddr.match(/<([^>]+)>/)?.[1] || fromAddr).trim();
    const useImplicitTls = port === 465 || process.env.SMTP_SECURE === '1';

    let socket = await new Promise((resolve, reject) => {
        const s = useImplicitTls
            ? tls.connect({ host, port, servername: host, timeout: MAIL_TIMEOUT_MS }, () => resolve(s))
            : net.connect({ host, port, timeout: MAIL_TIMEOUT_MS }, () => resolve(s));
        s.setTimeout(MAIL_TIMEOUT_MS, () => s.destroy(new Error('Hết thời gian kết nối máy chủ SMTP.')));
        s.once('error', reject);
    });

    try {
        let reader = createSmtpReader(socket);
        const greet = await reader.readResponse();
        if (greet.code !== 220) throw new Error(`SMTP greeting lỗi (${greet.code})`);

        await reader.command('EHLO ssahotel.id.vn', [250]);

        if (!useImplicitTls) {
            await reader.command('STARTTLS', [220]);
            socket = await new Promise((resolve, reject) => {
                const tlsSock = tls.connect({ socket, servername: host, timeout: MAIL_TIMEOUT_MS }, () => resolve(tlsSock));
                tlsSock.once('error', reject);
            });
            reader = createSmtpReader(socket);
            await reader.command('EHLO ssahotel.id.vn', [250]);
        }

        await reader.command('AUTH LOGIN', [334]);
        await reader.command(Buffer.from(user, 'utf8').toString('base64'), [334]);
        await reader.command(Buffer.from(pass, 'utf8').toString('base64'), [235]);
        await reader.command(`MAIL FROM:<${envelopeFrom}>`, [250]);
        await reader.command(`RCPT TO:<${to}>`, [250, 251]);
        await reader.command('DATA', [354]);

        const boundary = `ssa_${Date.now().toString(16)}`;
        const mime = [
            `From: ${fromAddr}`,
            `To: <${to}>`,
            `Subject: ${encodeHeaderUtf8(subject)}`,
            'MIME-Version: 1.0',
            `Content-Type: multipart/alternative; boundary="${boundary}"`,
            '',
            `--${boundary}`,
            'Content-Type: text/plain; charset="utf-8"',
            'Content-Transfer-Encoding: base64',
            '',
            Buffer.from(text, 'utf8').toString('base64'),
            `--${boundary}`,
            'Content-Type: text/html; charset="utf-8"',
            'Content-Transfer-Encoding: base64',
            '',
            Buffer.from(html, 'utf8').toString('base64'),
            `--${boundary}--`,
            '.'
        ].join('\r\n');

        await reader.command(mime, [250]);
        try { await reader.command('QUIT', [221]); } catch {}
        return { sent: true, mode: 'smtp' };
    } finally {
        try { socket.end(); } catch {}
    }
}

async function sendPasswordResetOtpEmail({ to, guestName, otpCode, ttlMinutes = 10 }) {
    const cleanTo = String(to || '').trim();
    if (!cleanTo || !cleanTo.includes('@')) {
        return { sent: false, mode: 'invalid', reason: 'Địa chỉ email không hợp lệ.' };
    }
    const content = buildResetEmailContent({ guestName, otpCode, ttlMinutes });
    if (isResendConfigured()) {
        return await sendViaResend({ to: cleanTo, ...content });
    }
    if (isSmtpConfigured()) {
        return await sendViaSmtp({ to: cleanTo, ...content });
    }
    return {
        sent: false,
        mode: 'demo',
        reason: 'Máy chủ chưa cấu hình SMTP_HOST hoặc RESEND_API_KEY.'
    };
}

module.exports = {
    maskEmail,
    isMailerConfigured,
    buildResetEmailContent,
    sendPasswordResetOtpEmail
};
