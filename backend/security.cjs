'use strict';
const crypto = require('node:crypto');

const GUEST_COOKIE = 'ssa_guest_sid';
const STAFF_COOKIE = 'ssa_staff_sid';
const CSRF_COOKIE = 'ssa_csrf';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // Tối đa 8 giờ tuyệt đối
const STAFF_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // Tự hết hạn nếu nhân viên không thao tác 2 giờ
const GUEST_IDLE_TTL_MS = 4 * 60 * 60 * 1000; // Tự hết hạn nếu khách không thao tác 4 giờ
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // Mã đặt lại mật khẩu hết hạn sau 15 phút (dùng 1 lần)
const EMAIL_OTP_TTL_MS = 10 * 60 * 1000; // Mã OTP 6 chữ số qua email hết hạn sau 10 phút
const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 phút
const RATE_MAX_ATTEMPTS = 10;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const loginAttempts = new Map();
const rateBuckets = new Map();

// Băm giả dùng để cân bằng thời gian phản hồi khi tên đăng nhập không tồn tại (chống timing enumeration)
const DUMMY_SCRYPT_HASH = `scrypt$${'00'.repeat(16)}$${crypto.scryptSync('ssa-dummy-timing-guard', '00'.repeat(16), 64).toString('hex')}`;

function isPasswordHashed(value) {
    return typeof value === 'string' && value.startsWith('scrypt$') && value.split('$').length === 3;
}

function hashPassword(plain) {
    const raw = String(plain ?? '');
    if (isPasswordHashed(raw)) return raw;
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(raw, salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain, stored) {
    const raw = String(plain ?? '');
    const target = String(stored ?? '');
    if (!target) {
        // Vẫn chạy scrypt giả để giữ thời gian xác thực đồng đều
        try { crypto.scryptSync(raw, '00'.repeat(16), 64); } catch {}
        return false;
    }
    if (isPasswordHashed(target)) {
        const parts = target.split('$');
        const salt = parts[1];
        const expectedHex = parts[2];
        if (!salt || !expectedHex) return false;
        const derived = crypto.scryptSync(raw, salt, 64);
        const expected = Buffer.from(expectedHex, 'hex');
        if (derived.length !== expected.length) return false;
        return crypto.timingSafeEqual(derived, expected);
    }
    const a = crypto.createHash('sha256').update(raw).digest();
    const b = crypto.createHash('sha256').update(target).digest();
    return crypto.timingSafeEqual(a, b);
}

function validateStrongPassword(password, { requireComplexity = true } = {}) {
    const raw = String(password ?? '');
    if (raw.length < 6 || raw.length > 100) {
        return { ok: false, error: 'Mật khẩu mới phải từ 6 đến 100 ký tự.' };
    }
    if (requireComplexity && (!/[A-Za-z]/.test(raw) || !/\d/.test(raw))) {
        return { ok: false, error: 'Mật khẩu mới phải gồm cả chữ cái và chữ số để tăng độ an toàn.' };
    }
    return { ok: true };
}

function generateSessionToken() {
    return crypto.randomBytes(32).toString('hex');
}

function generateCsrfToken() {
    return crypto.randomBytes(24).toString('hex');
}

function generateResetToken() {
    return crypto.randomBytes(24).toString('base64url');
}

function generateEmailOtp6() {
    return String(crypto.randomInt(100000, 1000000));
}

function base32Encode(buf) {
    const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    let bits = 0;
    let value = 0;
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
        value = (value << 8) | bytes[i];
        bits += 8;
        while (bits >= 5) {
            out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) {
        out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return out;
}

function base32Decode(str) {
    const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = 0;
    let value = 0;
    const out = [];
    for (let i = 0; i < clean.length; i++) {
        const idx = BASE32_ALPHABET.indexOf(clean[i]);
        if (idx < 0) continue;
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            out.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(out);
}

function generateTotpSecret() {
    return base32Encode(crypto.randomBytes(20));
}

function generateTotpCode(secretBase32, timeMs = Date.now(), stepSec = 30, digits = 6) {
    const key = base32Decode(secretBase32);
    const counter = Math.floor(timeMs / 1000 / stepSec);
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binCode = ((hmac[offset] & 0x7f) << 24)
        | ((hmac[offset + 1] & 0xff) << 16)
        | ((hmac[offset + 2] & 0xff) << 8)
        | (hmac[offset + 3] & 0xff);
    return String(binCode % (10 ** digits)).padStart(digits, '0');
}

function verifyTotpCode(secretBase32, userCode, { window = 1, timeMs = Date.now(), stepSec = 30, digits = 6 } = {}) {
    const clean = String(userCode || '').replace(/[\s-]+/g, '');
    if (!/^\d{6}$/.test(clean) || !secretBase32) {
        return { valid: false, step: null };
    }
    const baseStep = Math.floor(timeMs / 1000 / stepSec);
    for (let delta = -window; delta <= window; delta++) {
        const step = baseStep + delta;
        if (step < 0) continue;
        const expected = generateTotpCode(secretBase32, step * stepSec * 1000, stepSec, digits);
        if (safeTimingEqualStr(expected, clean)) {
            return { valid: true, step };
        }
    }
    return { valid: false, step: null };
}

function buildOtpAuthUri({ secret, accountName, issuer = 'SSA Hotel PMS' }) {
    const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
    return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

function hashSessionToken(token) {
    return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function parseCookies(req) {
    const out = {};
    const header = String(req.headers.cookie || '');
    if (!header) return out;
    for (const pair of header.split(';')) {
        const idx = pair.indexOf('=');
        if (idx <= 0) continue;
        const key = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        try {
            out[key] = decodeURIComponent(val);
        } catch {
            out[key] = val;
        }
    }
    return out;
}

function isHttpsRequest(req) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    return proto === 'https' || Boolean(req.socket && req.socket.encrypted);
}

function buildSessionCookie(name, token, req, maxAgeSec = Math.floor(SESSION_TTL_MS / 1000)) {
    const attrs = [
        `${name}=${encodeURIComponent(token)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${maxAgeSec}`
    ];
    if (isHttpsRequest(req)) attrs.push('Secure');
    return attrs.join('; ');
}

function buildCsrfCookie(token, req, maxAgeSec = Math.floor(SESSION_TTL_MS / 1000)) {
    const attrs = [
        `${CSRF_COOKIE}=${encodeURIComponent(token)}`,
        'Path=/',
        'SameSite=Lax',
        `Max-Age=${maxAgeSec}`
    ];
    if (isHttpsRequest(req)) attrs.push('Secure');
    return attrs.join('; ');
}

function buildClearCookie(name, req) {
    const attrs = [
        `${name}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0'
    ];
    if (isHttpsRequest(req)) attrs.push('Secure');
    return attrs.join('; ');
}

function getRequestHost(req) {
    return String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
}

function getClientIp(req) {
    // Ưu tiên header đáng tin cậy từ reverse proxy (Cloudflare/Render); dùng hop cuối cùng của XFF để chống giả mạo IP đầu chuỗi
    const cfIp = String(req.headers['cf-connecting-ip'] || req.headers['true-client-ip'] || '').trim();
    if (cfIp) return cfIp;
    const xff = String(req.headers['x-forwarded-for'] || '').trim();
    if (xff) {
        const parts = xff.split(',').map(s => s.trim()).filter(Boolean);
        if (parts.length) return parts[parts.length - 1];
    }
    return String(req.socket?.remoteAddress || 'unknown').trim();
}

function safeTimingEqualStr(a, b) {
    const sa = String(a || '');
    const sb = String(b || '');
    if (!sa || !sb) return false;
    const ba = Buffer.from(sa, 'utf8');
    const bb = Buffer.from(sb, 'utf8');
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
}

function verifyCsrfToken(req) {
    const cookies = parseCookies(req);
    const cookieToken = cookies[CSRF_COOKIE] || '';
    const headerToken = String(req.headers['x-csrf-token'] || '').trim();
    return safeTimingEqualStr(cookieToken, headerToken);
}

function isSameOriginRequest(req) {
    const fetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
    if (fetchSite === 'cross-site') return false;
    const expectedHost = getRequestHost(req);
    if (!expectedHost) return true;
    const origin = req.headers.origin;
    if (origin) {
        try {
            return new URL(origin).host.toLowerCase() === expectedHost;
        } catch {
            return false;
        }
    }
    const referer = req.headers.referer;
    if (referer) {
        try {
            return new URL(referer).host.toLowerCase() === expectedHost;
        } catch {
            return false;
        }
    }
    // Khi trình duyệt không gửi cả Origin lẫn Referer: chỉ cho phép nếu khớp Double-Submit CSRF Token hoặc Sec-Fetch-Site: same-origin
    if (fetchSite === 'same-origin') return true;
    return verifyCsrfToken(req);
}

function sanitizeJsonValue(value, depth = 0) {
    if (depth > 20 || value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
        return value.map(item => sanitizeJsonValue(item, depth + 1));
    }
    const clean = Object.create(null);
    for (const [k, v] of Object.entries(value)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        clean[k] = sanitizeJsonValue(v, depth + 1);
    }
    return { ...clean };
}

function checkRateLimit(key, maxAttempts = RATE_MAX_ATTEMPTS) {
    const now = Date.now();
    const rec = loginAttempts.get(key);
    if (!rec) return { allowed: true, retryAfterSec: 0 };
    if (now > rec.resetAt) {
        loginAttempts.delete(key);
        return { allowed: true, retryAfterSec: 0 };
    }
    if (rec.count >= maxAttempts) {
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((rec.resetAt - now) / 1000)) };
    }
    return { allowed: true, retryAfterSec: 0 };
}

function recordLoginFailure(key, windowMs = RATE_WINDOW_MS) {
    const now = Date.now();
    if (loginAttempts.size > 5000) {
        for (const [k, v] of loginAttempts.entries()) {
            if (now > v.resetAt) loginAttempts.delete(k);
        }
    }
    const rec = loginAttempts.get(key);
    if (!rec || now > rec.resetAt) {
        loginAttempts.set(key, { count: 1, resetAt: now + windowMs });
    } else {
        rec.count += 1;
    }
}

function clearLoginFailures(key) {
    loginAttempts.delete(key);
}

function peekRateLimit(bucketName, key, maxAttempts = 20) {
    const now = Date.now();
    const composite = `${bucketName}|${key}`;
    const rec = rateBuckets.get(composite);
    if (!rec || now > rec.resetAt) {
        return { allowed: true, retryAfterSec: 0 };
    }
    if (rec.count >= maxAttempts) {
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((rec.resetAt - now) / 1000)) };
    }
    return { allowed: true, retryAfterSec: 0 };
}

function consumeRateLimit(bucketName, key, maxAttempts = 20, windowMs = RATE_WINDOW_MS) {
    const now = Date.now();
    const composite = `${bucketName}|${key}`;
    if (rateBuckets.size > 5000) {
        for (const [k, v] of rateBuckets.entries()) {
            if (now > v.resetAt) rateBuckets.delete(k);
        }
    }
    let rec = rateBuckets.get(composite);
    if (!rec || now > rec.resetAt) {
        rec = { count: 0, resetAt: now + windowMs };
        rateBuckets.set(composite, rec);
    }
    if (rec.count >= maxAttempts) {
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((rec.resetAt - now) / 1000)) };
    }
    rec.count += 1;
    return { allowed: true, retryAfterSec: 0 };
}

function applySecurityHeaders(req, res, options = {}) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const cameraPolicy = options.allowCamera ? 'camera=(self)' : 'camera=()';
    res.setHeader('Permissions-Policy', `${cameraPolicy}, microphone=(), geolocation=(), payment=()`);
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Download-Options', 'noopen');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-XSS-Protection', '0');
    if (isHttpsRequest(req)) {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (options.isHtml) {
        res.setHeader(
            'Content-Security-Policy',
            [
                "default-src 'self'",
                "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com",
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
                "font-src 'self' https://fonts.gstatic.com data:",
                "img-src 'self' data: blob: https:",
                "media-src 'self' blob:",
                "connect-src 'self'",
                "frame-src https://www.google.com https://maps.google.com",
                "object-src 'none'",
                "base-uri 'self'",
                "form-action 'self'",
                "frame-ancestors 'none'"
            ].join('; ')
        );
    }
}

function stripCustomerSecrets(c) {
    if (!c || typeof c !== 'object') return null;
    const { password: _p, MatKhau: _m, ...safe } = c;
    return safe;
}

function stripStaffSecrets(s) {
    if (!s || typeof s !== 'object') return null;
    const {
        pass: _p,
        password: _pw,
        MatKhau: _m,
        totpSecret: _ts,
        totpPendingSecret: _tps,
        totpLastStep: _tls,
        ...safe
    } = s;
    safe.totpEnabled = Boolean(s.totpEnabled && s.totpSecret);
    return safe;
}

module.exports = {
    GUEST_COOKIE,
    STAFF_COOKIE,
    CSRF_COOKIE,
    SESSION_TTL_MS,
    STAFF_IDLE_TTL_MS,
    GUEST_IDLE_TTL_MS,
    RESET_TOKEN_TTL_MS,
    EMAIL_OTP_TTL_MS,
    DUMMY_SCRYPT_HASH,
    isPasswordHashed,
    hashPassword,
    verifyPassword,
    validateStrongPassword,
    generateSessionToken,
    generateCsrfToken,
    generateResetToken,
    generateEmailOtp6,
    base32Encode,
    base32Decode,
    generateTotpSecret,
    generateTotpCode,
    verifyTotpCode,
    buildOtpAuthUri,
    hashSessionToken,
    parseCookies,
    isHttpsRequest,
    buildSessionCookie,
    buildCsrfCookie,
    buildClearCookie,
    getRequestHost,
    getClientIp,
    safeTimingEqualStr,
    verifyCsrfToken,
    isSameOriginRequest,
    sanitizeJsonValue,
    checkRateLimit,
    recordLoginFailure,
    clearLoginFailures,
    peekRateLimit,
    consumeRateLimit,
    applySecurityHeaders,
    stripCustomerSecrets,
    stripStaffSecrets
};
