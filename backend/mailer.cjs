'use strict';
/**
 * SSA Hotel — Bộ gửi email OTP không phụ thuộc thư viện ngoài (Node.js built-in).
 * Hỗ trợ đa nhà cung cấp qua HTTPS (cổng 443 — tương thích 100% Render Free) & SMTP:
 *  1) Resend HTTPS API   : RESEND_API_KEY (+ MAIL_FROM)
 *  2) Brevo HTTPS API    : BREVO_API_KEY (+ MAIL_FROM hoặc BREVO_SENDER_EMAIL)
 *  3) Mail Webhook HTTPS : MAIL_WEBHOOK_URL (+ MAIL_WEBHOOK_SECRET — ví dụ Google Apps Script Gmail)
 *  4) SMTP trực tiếp     : SMTP_HOST, SMTP_PORT (465 TLS / 587 STARTTLS), SMTP_USER, SMTP_PASS (+ MAIL_FROM)
 *  5) Chế độ dự phòng    : khi chưa cấu hình nhà cung cấp nào, trả về mode='demo'.
 */
const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');
const https = require('node:https');
const http = require('node:http');

const MAIL_TIMEOUT_MS = 12000;
const MAX_WEBHOOK_REDIRECTS = 3;

function maskEmail(email) {
    const raw = String(email || '').trim();
    const at = raw.indexOf('@');
    if (at <= 1) return '***';
    const local = raw.slice(0, at);
    const domain = raw.slice(at);
    const keep = local.length <= 3 ? 1 : 2;
    return `${local.slice(0, keep)}***${domain}`;
}

function sanitizeMailError(err) {
    let msg = String(err?.message || err || 'Lỗi gửi email không xác định');
    const secrets = [
        process.env.RESEND_API_KEY,
        process.env.BREVO_API_KEY,
        process.env.SMTP_PASS,
        process.env.MAIL_WEBHOOK_SECRET
    ].map(s => String(s || '').trim()).filter(s => s.length >= 6);
    for (const s of secrets) {
        msg = msg.split(s).join('[REDACTED]');
    }
    msg = msg.replace(/\b(re_[A-Za-z0-9_-]{8,}|xkeysib-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,})\b/g, '[REDACTED]');
    return msg.slice(0, 260);
}

function parseFromAddress(rawFrom, fallbackEmail, fallbackName = 'SSA Hotel') {
    const raw = String(rawFrom || '').trim();
    if (raw) {
        const match = raw.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
        if (match) {
            const name = match[1].trim().replace(/^["']|["']$/g, '') || fallbackName;
            const email = match[2].trim();
            return { name, email, formatted: `${name} <${email}>` };
        }
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
            return { name: fallbackName, email: raw, formatted: `${fallbackName} <${raw}>` };
        }
    }
    const email = String(fallbackEmail || '').trim();
    return { name: fallbackName, email, formatted: email ? `${fallbackName} <${email}>` : fallbackName };
}

function isResendConfigured() {
    return Boolean(String(process.env.RESEND_API_KEY || '').trim());
}

function isBrevoConfigured() {
    return Boolean(String(process.env.BREVO_API_KEY || '').trim());
}

function isWebhookConfigured() {
    const url = String(process.env.MAIL_WEBHOOK_URL || '').trim();
    return /^https?:\/\/.+/i.test(url);
}

function isSmtpConfigured() {
    return Boolean(
        String(process.env.SMTP_HOST || '').trim() &&
        String(process.env.SMTP_USER || '').trim() &&
        String(process.env.SMTP_PASS || '').trim()
    );
}

function getConfiguredProviders() {
    const available = [];
    if (isResendConfigured()) available.push('resend');
    if (isBrevoConfigured()) available.push('brevo');
    if (isWebhookConfigured()) available.push('webhook');
    if (isSmtpConfigured()) available.push('smtp');

    const preferred = String(process.env.MAIL_PROVIDER || '').trim().toLowerCase();
    if (preferred && available.includes(preferred)) {
        return [preferred, ...available.filter(p => p !== preferred)];
    }
    return available;
}

function isMailerConfigured() {
    return getConfiguredProviders().length > 0;
}

function getMailerStatus() {
    const providers = getConfiguredProviders();
    const sender = parseFromAddress(
        process.env.MAIL_FROM,
        process.env.BREVO_SENDER_EMAIL || process.env.SMTP_USER || 'onboarding@resend.dev'
    );
    return {
        configured: providers.length > 0,
        providers,
        activeProvider: providers[0] || 'demo',
        sender: sender.email ? maskEmail(sender.email) : ''
    };
}

function encodeHeaderUtf8(text) {
    const raw = String(text || '');
    if (/^[\x20-\x7E]*$/.test(raw)) return raw;
    return `=?UTF-8?B?${Buffer.from(raw, 'utf8').toString('base64')}?=`;
}

function formatFromHeader(name, email) {
    const cleanName = String(name || 'SSA Hotel').replace(/[\r\n<>"]/g, '').trim() || 'SSA Hotel';
    const cleanEmail = String(email || '').replace(/[\r\n<>]/g, '').trim();
    const encodedName = /^[\x20-\x7E]*$/.test(cleanName) ? `"${cleanName}"` : encodeHeaderUtf8(cleanName);
    return `${encodedName} <${cleanEmail}>`;
}

function wrapBase64Mime(str, lineLen = 76) {
    const b64 = Buffer.from(String(str || ''), 'utf8').toString('base64');
    const chunks = [];
    for (let i = 0; i < b64.length; i += lineLen) {
        chunks.push(b64.slice(i, i + lineLen));
    }
    return chunks.join('\r\n');
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function buildResetEmailContent({ guestName, otpCode, ttlMinutes = 10 }) {
    const safeName = String(guestName || 'Quý khách').replace(/[\r\n<>]/g, '').trim() || 'Quý khách';
    const safeHtmlName = escapeHtml(safeName);
    const cleanOtp = String(otpCode || '').replace(/\D/g, '').slice(0, 6);
    const subject = `[SSA Hotel] Mã xác thực đặt lại mật khẩu: ${cleanOtp}`;
    const text = [
        `Xin chào ${safeName},`,
        '',
        `Mã xác thực 6 chữ số để đặt lại mật khẩu tài khoản SSA Hotel của bạn là: ${cleanOtp}`,
        `Mã có hiệu lực trong ${ttlMinutes} phút và chỉ sử dụng được một lần duy nhất.`,
        '',
        'Lưu ý bảo mật: Tuyệt đối không chia sẻ mã OTP này cho bất kỳ ai.',
        'Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này — mật khẩu hiện tại của bạn vẫn an toàn.',
        '',
        'Trân trọng,',
        'SSA Hotel · 86 Lê Thánh Tôn, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
        'Website: https://ssahotel.id.vn'
    ].join('\n');
    const html = [
        '<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;border:1px solid #dedbd1;padding:24px;color:#1f332b;background:#ffffff;">',
        '  <p style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#8b6d43;margin:0 0 8px;">SSA HOTEL · QUẬN 1 · SÀI GÒN</p>',
        '  <h2 style="margin:0 0 14px;font-size:20px;color:#1f332b;font-weight:700;">Mã xác thực đặt lại mật khẩu</h2>',
        `  <p style="font-size:14px;line-height:1.6;margin:0 0 10px;">Xin chào <strong>${safeHtmlName}</strong>,</p>`,
        '  <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">Bạn vừa yêu cầu đặt lại mật khẩu tài khoản tại <strong>SSA Hotel</strong>. Vui lòng nhập mã xác thực 6 chữ số dưới đây:</p>',
        '  <div style="margin:20px 0;padding:18px;background:#f7f6f1;border:1px solid #d6d2c6;text-align:center;">',
        `    <span style="font-family:\'Courier New\',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:0.35em;color:#1f332b;">${cleanOtp}</span>`,
        '  </div>',
        `  <p style="font-size:13px;color:#4f5a54;line-height:1.6;margin:0 0 12px;">Mã có hiệu lực trong <strong>${ttlMinutes} phút</strong> và chỉ sử dụng được một lần duy nhất (tự hủy sau 5 lần nhập sai). Không chia sẻ mã này cho bất kỳ ai.</p>`,
        '  <p style="font-size:12px;color:#7a827d;line-height:1.5;margin:0;">Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.</p>',
        '  <hr style="border:none;border-top:1px solid #e5e2d9;margin:18px 0;">',
        '  <p style="font-size:12px;color:#7a827d;margin:0;">SSA Hotel · 86 Lê Thánh Tôn, Phường Bến Nghé, Quận 1, TP. HCM · https://ssahotel.id.vn</p>',
        '</div>'
    ].join('\n');
    return { subject, text, html };
}

function httpJsonRequest(urlStr, { method = 'POST', headers = {}, body = null, timeoutMs = MAIL_TIMEOUT_MS, redirectsLeft = 0 } = {}) {
    return new Promise((resolve, reject) => {
        const u = new URL(urlStr);
        const isHttps = u.protocol === 'https:';
        const transport = isHttps ? https : http;
        const payload = body !== null && body !== undefined
            ? Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')
            : null;
        const reqHeaders = { ...headers };
        if (payload && !reqHeaders['Content-Length']) {
            reqHeaders['Content-Length'] = String(payload.length);
        }

        const req = transport.request({
            protocol: u.protocol,
            hostname: u.hostname,
            port: u.port || (isHttps ? 443 : 80),
            path: u.pathname + u.search,
            method,
            family: 4,
            headers: reqHeaders
        }, res => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                const raw = Buffer.concat(chunks).toString('utf8');
                const status = res.statusCode || 0;
                const loc = res.headers?.location;
                if ([301, 302, 303, 307, 308].includes(status) && loc && redirectsLeft > 0) {
                    const nextUrl = new URL(loc, urlStr).toString();
                    // Google Apps Script trả 302 chuyển sang script.googleusercontent.com dùng GET
                    const nextMethod = status === 307 || status === 308 ? method : 'GET';
                    const nextBody = nextMethod === 'GET' ? null : body;
                    const nextHeaders = nextMethod === 'GET' ? { Accept: 'application/json' } : headers;
                    httpJsonRequest(nextUrl, {
                        method: nextMethod,
                        headers: nextHeaders,
                        body: nextBody,
                        timeoutMs,
                        redirectsLeft: redirectsLeft - 1
                    }).then(resolve, reject);
                    return;
                }
                let json = null;
                try {
                    json = raw ? JSON.parse(raw) : null;
                } catch {}
                resolve({ status, raw, json });
            });
        });

        req.setTimeout(timeoutMs, () => {
            req.destroy(new Error(`Hết thời gian kết nối máy chủ email (${Math.round(timeoutMs / 1000)}s).`));
        });
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

async function sendViaResend({ to, subject, text, html }) {
    const apiKey = String(process.env.RESEND_API_KEY || '').trim();
    const sender = parseFromAddress(process.env.MAIL_FROM, 'onboarding@resend.dev');
    const resp = await httpJsonRequest('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json'
        },
        body: {
            from: sender.formatted,
            to: [to],
            subject,
            text,
            html
        }
    });
    if (resp.status >= 200 && resp.status < 300) {
        return { sent: true, mode: 'resend', messageId: String(resp.json?.id || '') };
    }
    const detail = resp.json?.message || resp.raw.slice(0, 180);
    throw new Error(`Resend HTTP ${resp.status}: ${detail}`);
}

async function sendViaBrevo({ to, guestName, subject, text, html }) {
    const apiKey = String(process.env.BREVO_API_KEY || '').trim();
    const sender = parseFromAddress(
        process.env.BREVO_SENDER_EMAIL || process.env.MAIL_FROM,
        process.env.SMTP_USER || 'no-reply@ssahotel.id.vn'
    );
    if (!sender.email) {
        throw new Error('Thiếu địa chỉ người gửi hợp lệ (MAIL_FROM hoặc BREVO_SENDER_EMAIL) cho Brevo.');
    }
    const resp = await httpJsonRequest('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            'api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json'
        },
        body: {
            sender: { name: sender.name, email: sender.email },
            to: [{ email: to, name: String(guestName || '').trim() || undefined }],
            subject,
            textContent: text,
            htmlContent: html
        }
    });
    if (resp.status >= 200 && resp.status < 300) {
        return { sent: true, mode: 'brevo', messageId: String(resp.json?.messageId || '') };
    }
    const detail = resp.json?.message || resp.raw.slice(0, 180);
    throw new Error(`Brevo HTTP ${resp.status}: ${detail}`);
}

async function sendViaWebhook({ to, guestName, otpCode, ttlMinutes, subject, text, html }) {
    const webhookUrl = String(process.env.MAIL_WEBHOOK_URL || '').trim();
    const secret = String(process.env.MAIL_WEBHOOK_SECRET || '').trim();
    const sender = parseFromAddress(process.env.MAIL_FROM, process.env.SMTP_USER || '');
    const resp = await httpJsonRequest(webhookUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(secret ? { 'X-Mail-Secret': secret } : {})
        },
        body: {
            secret,
            to,
            guestName: String(guestName || ''),
            fromName: sender.name,
            subject,
            text,
            html,
            otpCode: String(otpCode || ''),
            ttlMinutes
        },
        redirectsLeft: MAX_WEBHOOK_REDIRECTS
    });
    if (resp.status >= 200 && resp.status < 300 && resp.json?.ok !== false) {
        return { sent: true, mode: 'webhook', messageId: String(resp.json?.id || '') };
    }
    const detail = resp.json?.error || resp.raw.slice(0, 180);
    throw new Error(`Mail Webhook HTTP ${resp.status}: ${detail}`);
}

function createSmtpReader(socket) {
    let buffer = '';
    let pending = null;
    let timer = null;

    function finishPending(err, result) {
        if (!pending) return;
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
        const cb = pending;
        pending = null;
        if (err) cb.reject(err);
        else cb.resolve(result);
    }

    function tryResolve() {
        if (!pending) return;
        const lines = buffer.split('\r\n');
        const completeCount = lines.length - 1;
        const collected = [];
        for (let i = 0; i < completeCount; i++) {
            const line = lines[i];
            collected.push(line);
            if (/^\d{3} /.test(line)) {
                buffer = lines.slice(i + 1).join('\r\n');
                const code = Number(line.slice(0, 3));
                finishPending(null, { code, response: collected.join('\n') });
                return;
            }
        }
    }

    const onData = chunk => {
        buffer += chunk.toString('utf8');
        tryResolve();
    };
    const onError = err => finishPending(err);
    const onClose = () => finishPending(new Error('Kết nối SMTP bị đóng đột ngột.'));

    socket.on('data', onData);
    socket.on('error', onError);
    socket.on('close', onClose);

    return {
        detach() {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            socket.off('data', onData);
            socket.off('error', onError);
            socket.off('close', onClose);
            pending = null;
        },
        readResponse() {
            return new Promise((resolve, reject) => {
                pending = { resolve, reject };
                timer = setTimeout(() => {
                    finishPending(new Error('Máy chủ SMTP phản hồi quá thời gian chờ.'));
                }, MAIL_TIMEOUT_MS);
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

function buildSmtpMime({ fromName, fromEmail, to, subject, text, html }) {
    const boundary = `ssa_${Date.now().toString(16)}_${crypto.randomBytes(6).toString('hex')}`;
    const msgDomain = (fromEmail.split('@')[1] || 'ssahotel.id.vn').replace(/[^a-zA-Z0-9.-]/g, '') || 'ssahotel.id.vn';
    const messageId = `<otp.${Date.now()}.${crypto.randomBytes(6).toString('hex')}@${msgDomain}>`;
    const body = [
        `Date: ${new Date().toUTCString()}`,
        `Message-ID: ${messageId}`,
        `From: ${formatFromHeader(fromName, fromEmail)}`,
        `To: <${to}>`,
        `Subject: ${encodeHeaderUtf8(subject)}`,
        'MIME-Version: 1.0',
        'Auto-Submitted: auto-generated',
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        '',
        `--${boundary}`,
        'Content-Type: text/plain; charset="utf-8"',
        'Content-Transfer-Encoding: base64',
        '',
        wrapBase64Mime(text, 76),
        `--${boundary}`,
        'Content-Type: text/html; charset="utf-8"',
        'Content-Transfer-Encoding: base64',
        '',
        wrapBase64Mime(html, 76),
        `--${boundary}--`
    ].join('\r\n');
    // RFC 5321 §4.5.2 dot-stuffing trước khi kết thúc bằng <CRLF>.<CRLF>
    const stuffed = body.replace(/(^|\r\n)\./g, '$1..');
    return { mime: `${stuffed}\r\n.`, messageId };
}

async function sendViaSmtp({ to, subject, text, html }) {
    const host = String(process.env.SMTP_HOST || '').trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const user = String(process.env.SMTP_USER || '').trim();
    const rawPass = String(process.env.SMTP_PASS || '').trim();
    // Gmail App Password thường được dán kèm khoảng trắng (xxxx xxxx xxxx xxxx)
    const isGmailHost = /gmail\.com$/i.test(host);
    const pass = isGmailHost ? rawPass.replace(/\s+/g, '') : rawPass;

    const parsedFrom = parseFromAddress(process.env.MAIL_FROM, user);
    // Với Gmail/Outlook/Yahoo SMTP, dùng chính SMTP_USER làm địa chỉ người gửi nếu MAIL_FROM khác miền để tránh bị từ chối DMARC/SPF
    const userDomain = (user.split('@')[1] || '').toLowerCase();
    const fromDomain = (parsedFrom.email.split('@')[1] || '').toLowerCase();
    const strictRelay = /(gmail|googlemail|outlook|office365|hotmail|yahoo)\./i.test(host);
    const effectiveFromEmail = (strictRelay && user.includes('@') && fromDomain !== userDomain)
        ? user
        : (parsedFrom.email || user);
    const useImplicitTls = port === 465 || process.env.SMTP_SECURE === '1';

    let socket = await new Promise((resolve, reject) => {
        const s = useImplicitTls
            ? tls.connect({ host, port, servername: host, family: 4, timeout: MAIL_TIMEOUT_MS }, () => resolve(s))
            : net.connect({ host, port, family: 4, timeout: MAIL_TIMEOUT_MS }, () => resolve(s));
        s.setTimeout(MAIL_TIMEOUT_MS, () => s.destroy(new Error('Hết thời gian kết nối máy chủ SMTP.')));
        s.once('error', reject);
    });

    let reader = null;
    try {
        reader = createSmtpReader(socket);
        const greet = await reader.readResponse();
        if (greet.code !== 220) throw new Error(`SMTP greeting lỗi (${greet.code})`);

        let ehlo = await reader.command('EHLO ssahotel.id.vn', [250]);

        if (!useImplicitTls) {
            await reader.command('STARTTLS', [220]);
            // Gỡ toàn bộ listener cũ trên socket TCP thô trước khi bọc TLS (sửa lỗi treo STARTTLS cổng 587)
            reader.detach();
            socket = await new Promise((resolve, reject) => {
                const tlsSock = tls.connect({ socket, servername: host, timeout: MAIL_TIMEOUT_MS }, () => resolve(tlsSock));
                tlsSock.setTimeout(MAIL_TIMEOUT_MS, () => tlsSock.destroy(new Error('Hết thời gian bắt tay STARTTLS.')));
                tlsSock.once('error', reject);
            });
            reader = createSmtpReader(socket);
            ehlo = await reader.command('EHLO ssahotel.id.vn', [250]);
        }

        const ehloUpper = String(ehlo.response || '').toUpperCase();
        const supportsPlain = /AUTH[^\n]*\bPLAIN\b/.test(ehloUpper);
        const supportsLogin = /AUTH[^\n]*\bLOGIN\b/.test(ehloUpper);

        if (supportsPlain && !supportsLogin) {
            const plainToken = Buffer.from(`\0${user}\0${pass}`, 'utf8').toString('base64');
            await reader.command(`AUTH PLAIN ${plainToken}`, [235]);
        } else {
            try {
                await reader.command('AUTH LOGIN', [334]);
                await reader.command(Buffer.from(user, 'utf8').toString('base64'), [334]);
                await reader.command(Buffer.from(pass, 'utf8').toString('base64'), [235]);
            } catch (loginErr) {
                if (!supportsPlain) throw loginErr;
                const plainToken = Buffer.from(`\0${user}\0${pass}`, 'utf8').toString('base64');
                await reader.command(`AUTH PLAIN ${plainToken}`, [235]);
            }
        }

        await reader.command(`MAIL FROM:<${effectiveFromEmail}>`, [250]);
        await reader.command(`RCPT TO:<${to}>`, [250, 251]);
        await reader.command('DATA', [354]);

        const { mime, messageId } = buildSmtpMime({
            fromName: parsedFrom.name,
            fromEmail: effectiveFromEmail,
            to,
            subject,
            text,
            html
        });

        await reader.command(mime, [250]);
        try { await reader.command('QUIT', [221]); } catch {}
        return { sent: true, mode: 'smtp', messageId };
    } finally {
        try { reader?.detach(); } catch {}
        try { socket.end(); } catch {}
    }
}

async function sendPasswordResetOtpEmail({ to, guestName, otpCode, ttlMinutes = 10 }) {
    const cleanTo = String(to || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanTo)) {
        return { sent: false, mode: 'invalid', reason: 'Địa chỉ email không hợp lệ.' };
    }
    const providers = getConfiguredProviders();
    if (!providers.length) {
        return {
            sent: false,
            mode: 'demo',
            reason: 'Máy chủ chưa cấu hình nhà cung cấp gửi email (RESEND_API_KEY, BREVO_API_KEY, MAIL_WEBHOOK_URL hoặc SMTP_HOST).'
        };
    }

    const content = buildResetEmailContent({ guestName, otpCode, ttlMinutes });
    const errors = [];

    for (const provider of providers) {
        try {
            if (provider === 'resend') {
                return await sendViaResend({ to: cleanTo, ...content });
            }
            if (provider === 'brevo') {
                return await sendViaBrevo({ to: cleanTo, guestName, ...content });
            }
            if (provider === 'webhook') {
                return await sendViaWebhook({ to: cleanTo, guestName, otpCode, ttlMinutes, ...content });
            }
            if (provider === 'smtp') {
                return await sendViaSmtp({ to: cleanTo, ...content });
            }
        } catch (err) {
            errors.push(`${provider}: ${sanitizeMailError(err)}`);
        }
    }

    throw new Error(errors.join(' | ') || 'Không thể gửi email xác thực.');
}

module.exports = {
    maskEmail,
    sanitizeMailError,
    parseFromAddress,
    wrapBase64Mime,
    buildSmtpMime,
    getConfiguredProviders,
    isMailerConfigured,
    getMailerStatus,
    buildResetEmailContent,
    sendPasswordResetOtpEmail
};
