'use strict';
const crypto = require('node:crypto');

const GUEST_COOKIE = 'ssa_guest_sid';
const STAFF_COOKIE = 'ssa_staff_sid';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 giờ
const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 phút
const RATE_MAX_ATTEMPTS = 10;

const loginAttempts = new Map();
const rateBuckets = new Map();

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
    if (!target) return false;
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
    // Dự phòng so sánh hằng thời gian nếu bản ghi cũ chưa kịp băm
    const a = crypto.createHash('sha256').update(raw).digest();
    const b = crypto.createHash('sha256').update(target).digest();
    return crypto.timingSafeEqual(a, b);
}

function generateSessionToken() {
    return crypto.randomBytes(32).toString('hex');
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
    const xff = String(req.headers['x-forwarded-for'] || '').trim();
    if (xff) {
        const parts = xff.split(',').map(s => s.trim()).filter(Boolean);
        // Dùng hop đầu tiên nếu qua 1 proxy, hoặc fallback socket khi rỗng
        if (parts.length) return parts[0];
    }
    return String(req.socket?.remoteAddress || 'unknown').trim();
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
    return true;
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
    const { pass: _p, password: _pw, MatKhau: _m, ...safe } = s;
    return safe;
}

module.exports = {
    GUEST_COOKIE,
    STAFF_COOKIE,
    SESSION_TTL_MS,
    isPasswordHashed,
    hashPassword,
    verifyPassword,
    generateSessionToken,
    hashSessionToken,
    parseCookies,
    isHttpsRequest,
    buildSessionCookie,
    buildClearCookie,
    getRequestHost,
    getClientIp,
    isSameOriginRequest,
    checkRateLimit,
    recordLoginFailure,
    clearLoginFailures,
    consumeRateLimit,
    applySecurityHeaders,
    stripCustomerSecrets,
    stripStaffSecrets
};
