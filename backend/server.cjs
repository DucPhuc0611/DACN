'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Tự động nạp tệp .env cục bộ (nếu có), không ghi đè biến môi trường đã cấu hình sẵn trên Render/Docker
(function loadLocalEnvFile() {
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

const db = require('./database/db.cjs');
const sec = require('./security.cjs');
const ai = require('./ai.cjs');
const mailer = require('./mailer.cjs');
const minifier = require('./asset-minifier.cjs');

let cachedNfcSecret = '';

function getNfcSecret() {
    if (cachedNfcSecret) return cachedNfcSecret;
    const fromEnv = String(process.env.SSA_NFC_SECRET || '').trim();
    cachedNfcSecret = fromEnv || db.getOrCreateServerSecret('nfc_hmac_secret');
    return cachedNfcSecret;
}

const todayVnStr = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

function signNfcToken({ bookingId, room, identity, physicalUid, mode }) {
    const cleanRoom = String(room || '').trim().toUpperCase();
    const cleanId = String(identity || '').trim();
    const cleanUid = String(physicalUid || '').replace(/[^A-Za-z0-9:_-]/g, '').slice(0, 64);
    const mac = crypto.createHmac('sha256', getNfcSecret())
        .update(`${bookingId}|${cleanRoom}|${cleanId}|${cleanUid}`)
        .digest('hex')
        .toUpperCase();
    const resolvedMode = cleanUid
        ? (mode === 'ios-corenfc' ? 'ios-corenfc' : 'web-nfc')
        : (mode === 'ios-ndef' ? 'ios-ndef' : 'cccd-token');
    return {
        token: `NFC-${cleanRoom}-${mac.slice(0, 12)}`,
        uid: cleanUid || `CCCD-${mac.slice(12, 20)}`,
        mode: resolvedMode,
        cccdLast4: cleanId.slice(-4),
        room: cleanRoom
    };
}

function maskCredential(raw) {
    const s = String(raw || '').trim();
    if (!s) return '—';
    if (s.length <= 6) return '***' + s.slice(-2);
    if (s.startsWith('NFC-')) return s;
    return '***' + s.slice(-4);
}

const feRoot = path.resolve(__dirname, '../frontend');
const userHtmlFile = path.join(feRoot, 'User', 'index.html');
const adminHtmlFile = path.join(feRoot, 'Admin', 'admin.html');
const mediaDir = path.join(feRoot, 'User', 'assets');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8'
};

// Danh sách tệp tĩnh được ánh xạ qua đường dẫn ảo trung lập (không lộ cấu trúc thư mục /User, /Admin, /shared)
const VIRTUAL_ASSETS = new Map([
    ['/assets/guest.css', path.join(feRoot, 'User', 'luxury.css')],
    ['/assets/ui.css', path.join(feRoot, 'Admin', 'workflows.css')],
    ['/assets/sync.js', path.join(feRoot, 'shared', 'db-sync.js')],
    ['/assets/engine.js', path.join(feRoot, 'shared', 'pms.js')],
    ['/assets/guest-core.js', path.join(feRoot, 'User', 'app.js')],
    ['/assets/guest-flow.js', path.join(feRoot, 'User', 'workflows.js')],
    ['/assets/guest-reviews.js', path.join(feRoot, 'User', 'reviews.js')],
    ['/assets/pms-ui.css', path.join(feRoot, 'Admin', 'workflows.css')],
    ['/assets/pms-rooms.css', path.join(feRoot, 'Admin', 'rooms.css')],
    ['/assets/pms-theme.css', path.join(feRoot, 'Admin', 'luxury.css')],
    ['/assets/pms-core.js', path.join(feRoot, 'Admin', 'admin.js')],
    ['/assets/pms-flow.js', path.join(feRoot, 'Admin', 'workflows.js')],
    ['/assets/pms-rooms.js', path.join(feRoot, 'Admin', 'rooms.js')]
]);

// Tài nguyên nghiệp vụ nội bộ PMS: chỉ phục vụ sau khi nhân viên đã xác thực phiên hợp lệ
const STAFF_ONLY_ASSETS = new Set([
    '/assets/pms-flow.js',
    '/assets/pms-rooms.js'
]);

const minifiedAssetCache = new Map();

function ensureCsrfCookie(req) {
    const cookies = sec.parseCookies(req);
    const existing = cookies[sec.CSRF_COOKIE] || '';
    if (existing && existing.length >= 24) {
        return { token: existing, setCookie: null };
    }
    const fresh = sec.generateCsrfToken();
    return { token: fresh, setCookie: sec.buildCsrfCookie(fresh, req) };
}

function safeErrorMessage(err, fallback = 'Không thể xử lý yêu cầu tại máy chủ.') {
    if (err && typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500 && err.message) {
        return err.message;
    }
    return fallback;
}

function sendJson(req, res, status, payload, extraHeaders = {}) {
    sec.applySecurityHeaders(req, res, { isHtml: false });
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...extraHeaders
    });
    res.end(JSON.stringify(payload));
}

function sendRedirect(req, res, status, location) {
    sec.applySecurityHeaders(req, res, { isHtml: false });
    res.writeHead(status, { Location: location, 'Cache-Control': 'no-store' });
    res.end();
}

function rewriteGuestHtml(html) {
    return html
        .replace(/href="luxury\.css(?:\?[^"]*)?"/g, 'href="/assets/guest.css"')
        .replace(/href="\.\.\/Admin\/workflows\.css(?:\?[^"]*)?"/g, 'href="/assets/ui.css"')
        .replace(/src="\.\.\/shared\/db-sync\.js(?:\?[^"]*)?"/g, 'src="/assets/sync.js"')
        .replace(/src="\.\.\/shared\/pms\.js(?:\?[^"]*)?"/g, 'src="/assets/engine.js"')
        .replace(/src="app\.js(?:\?[^"]*)?"/g, 'src="/assets/guest-core.js"')
        .replace(/src="workflows\.js(?:\?[^"]*)?"/g, 'src="/assets/guest-flow.js"')
        .replace(/src="reviews\.js(?:\?[^"]*)?"/g, 'src="/assets/guest-reviews.js"')
        .replace(/href="assets\//g, 'href="/assets/')
        .replace(/url\('assets\//g, "url('/assets/")
        .replace(/<script>if \(location\.pathname\.endsWith\('\/User\/index\.html'\)\)[^<]*<\/script>/g, '');
}

function rewriteAdminHtml(html, { isAuthed = false } = {}) {
    let out = html
        .replace(/href="workflows\.css(?:\?[^"]*)?"/g, 'href="/assets/pms-ui.css"')
        .replace(/href="rooms\.css(?:\?[^"]*)?"/g, 'href="/assets/pms-rooms.css"')
        .replace(/href="luxury\.css(?:\?[^"]*)?"/g, 'href="/assets/pms-theme.css"')
        .replace(/src="\.\.\/shared\/db-sync\.js(?:\?[^"]*)?"/g, 'src="/assets/sync.js"')
        .replace(/src="\.\.\/shared\/pms\.js(?:\?[^"]*)?"/g, 'src="/assets/engine.js"')
        .replace(/src="admin\.js(?:\?[^"]*)?"/g, 'src="/assets/pms-core.js"')
        .replace(/src="workflows\.js(?:\?[^"]*)?"/g, 'src="/assets/pms-flow.js"')
        .replace(/src="rooms\.js(?:\?[^"]*)?"/g, 'src="/assets/pms-rooms.js"');

    // Chưa đăng nhập nhân viên: không nhúng thẻ tải mã nghiệp vụ PMS nội bộ
    if (!isAuthed) {
        out = out
            .replace(/<script\s+src="\/assets\/pms-flow\.js"><\/script>/g, '')
            .replace(/<script\s+src="\/assets\/pms-rooms\.js"><\/script>/g, '');
    }
    return out;
}

function serveHtmlPage(req, res, filePath, transform, options = {}) {
    fs.readFile(filePath, 'utf8', (error, html) => {
        if (error) {
            sec.applySecurityHeaders(req, res, { isHtml: false });
            res.writeHead(500).end('Service unavailable');
            return;
        }
        const csrf = ensureCsrfCookie(req);
        const headers = {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
        };
        if (csrf.setCookie) headers['Set-Cookie'] = csrf.setCookie;
        sec.applySecurityHeaders(req, res, { isHtml: true, allowCamera: Boolean(options.allowCamera) });
        res.writeHead(200, headers);
        res.end(minifier.minifyHtml(transform(html)));
    });
}

function serveStaticFile(req, res, filePath, cacheControl = 'no-store', { minify = false } = {}) {
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext];
    if (!mime) {
        sec.applySecurityHeaders(req, res, { isHtml: false });
        res.writeHead(404).end();
        return;
    }

    if (minify && (ext === '.js' || ext === '.css')) {
        fs.stat(filePath, (statErr, stat) => {
            if (statErr) {
                sec.applySecurityHeaders(req, res, { isHtml: false });
                res.writeHead(404).end('Not found');
                return;
            }
            const cacheKey = `${filePath}|${stat.mtimeMs}|${stat.size}`;
            const cached = minifiedAssetCache.get(cacheKey);
            if (cached) {
                sec.applySecurityHeaders(req, res, { isHtml: false });
                res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': cacheControl });
                res.end(cached);
                return;
            }
            fs.readFile(filePath, 'utf8', (readErr, rawText) => {
                if (readErr) {
                    sec.applySecurityHeaders(req, res, { isHtml: false });
                    res.writeHead(404).end('Not found');
                    return;
                }
                const compact = ext === '.js' ? minifier.minifyJs(rawText) : minifier.minifyCss(rawText);
                const buf = Buffer.from(compact, 'utf8');
                // Xóa cache cũ của cùng filePath trước khi lưu bản mới
                for (const k of minifiedAssetCache.keys()) {
                    if (k.startsWith(filePath + '|')) minifiedAssetCache.delete(k);
                }
                minifiedAssetCache.set(cacheKey, buf);
                sec.applySecurityHeaders(req, res, { isHtml: false });
                res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': cacheControl });
                res.end(buf);
            });
        });
        return;
    }

    fs.readFile(filePath, (error, data) => {
        if (error) {
            sec.applySecurityHeaders(req, res, { isHtml: false });
            res.writeHead(404).end('Not found');
            return;
        }
        sec.applySecurityHeaders(req, res, { isHtml: false });
        res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': cacheControl });
        res.end(data);
    });
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        let aborted = false;
        req.on('data', chunk => {
            if (aborted) return;
            total += chunk.length;
            if (total > maxBytes) {
                aborted = true;
                const err = new Error('Dữ liệu gửi lên vượt quá dung lượng cho phép.');
                err.statusCode = 413;
                reject(err);
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (aborted) return;
            try {
                const raw = Buffer.concat(chunks).toString('utf8');
                resolve(raw ? sec.sanitizeJsonValue(JSON.parse(raw)) : {});
            } catch {
                const err = new Error('Dữ liệu JSON không hợp lệ.');
                err.statusCode = 400;
                reject(err);
            }
        });
        req.on('error', err => {
            if (!aborted) reject(err);
        });
    });
}

let aiMonitorCache = { version: -1, at: 0, payload: null };

function buildAiState() {
    const scoped = db.getScopedStorage('admin', { scope: 'admin', role: 'admin' });
    const parse = (k, fallback) => {
        try {
            return scoped.items?.[k] ? JSON.parse(scoped.items[k]) : fallback;
        } catch {
            return fallback;
        }
    };
    return {
        version: scoped.version,
        customers: parse('KhachHang', []),
        types: parse('LoaiPhong', []),
        rooms: parse('Phong', []),
        bookings: parse('PhieuDatPhong', []),
        incidents: parse('SuCoKyThuat', []),
        extra: parse('SSA_Workflows_v1', {}),
        reviews: parse('SSA_Reviews_v1', []),
        securityLogs: db.getSecurityAuditLogs(100)
    };
}

function getSessions(req) {
    const cookies = sec.parseCookies(req);
    return {
        guestToken: cookies[sec.GUEST_COOKIE] || '',
        staffToken: cookies[sec.STAFF_COOKIE] || '',
        guest: db.getSession(cookies[sec.GUEST_COOKIE], 'guest'),
        staff: db.getSession(cookies[sec.STAFF_COOKIE], 'admin')
    };
}

db.openDB();

const server = http.createServer(async (req, res) => {
    let parsedUrl;
    try {
        parsedUrl = new URL(req.url, 'http://localhost');
    } catch {
        sec.applySecurityHeaders(req, res, { isHtml: false });
        res.writeHead(400).end();
        return;
    }

    let pathname;
    try {
        pathname = decodeURIComponent(parsedUrl.pathname);
    } catch {
        sec.applySecurityHeaders(req, res, { isHtml: false });
        res.writeHead(400).end();
        return;
    }

    const clientIp = sec.getClientIp(req);

    // Ép chuyển hướng HTTP -> HTTPS khi bật FORCE_HTTPS=1 sau reverse proxy (bỏ qua localhost)
    const forceHttps = process.env.FORCE_HTTPS === '1' || process.env.FORCE_HTTPS === 'true';
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const reqHostHeader = sec.getRequestHost(req);
    const isLocalHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(reqHostHeader);
    if (forceHttps && forwardedProto === 'http' && reqHostHeader && !isLocalHost) {
        sendRedirect(req, res, 301, `https://${reqHostHeader}${req.url}`);
        return;
    }

    // Chặn CSRF cùng nguồn + Double-Submit X-CSRF-Token + Content-Type JSON cho mọi yêu cầu ghi lên /api/*
    if (pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        const cookies = sec.parseCookies(req);
        const hasCsrfCookie = Boolean(cookies[sec.CSRF_COOKIE]);
        const hasAuthCookie = Boolean(cookies[sec.GUEST_COOKIE] || cookies[sec.STAFF_COOKIE]);
        const sameOriginOk = sec.isSameOriginRequest(req);
        const csrfTokenRequired = hasCsrfCookie || hasAuthCookie;
        const csrfTokenOk = !csrfTokenRequired || sec.verifyCsrfToken(req);

        if (!sameOriginOk || !csrfTokenOk) {
            const sessions = getSessions(req);
            const active = sessions.staff || sessions.guest;
            db.recordSecurityEvent({
                event: 'CSRF_BLOCKED',
                severity: 'high',
                ip: clientIp,
                scope: active?.scope || '',
                userId: active?.userId || '',
                role: active?.role || '',
                path: pathname,
                status: 403,
                detail: !sameOriginOk
                    ? 'Sai nguồn gốc yêu cầu (Origin/Referer/Sec-Fetch-Site).'
                    : 'Thiếu hoặc không khớp mã chống giả mạo X-CSRF-Token.'
            });
            sendJson(req, res, 403, { error: 'Yêu cầu bị từ chối bởi cơ chế bảo vệ chống giả mạo CSRF.' });
            return;
        }

        const hasBody = Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding']);
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (hasBody && !contentType.includes('application/json')) {
            db.recordSecurityEvent({
                event: 'CSRF_BLOCKED',
                severity: 'medium',
                ip: clientIp,
                path: pathname,
                status: 415,
                detail: `Từ chối Content-Type không phải JSON: ${contentType || 'trống'}`
            });
            sendJson(req, res, 415, { error: 'API chỉ chấp nhận dữ liệu định dạng application/json.' });
            return;
        }
    }

    // =========================================================
    // AUTHENTICATION API (HttpOnly Session + Double-Submit CSRF + scrypt)
    // =========================================================
    if (pathname === '/api/auth/me' && req.method === 'GET') {
        const sessions = getSessions(req);
        const csrf = ensureCsrfCookie(req);
        const extraHeaders = csrf.setCookie ? { 'Set-Cookie': csrf.setCookie } : {};
        sendJson(req, res, 200, {
            customer: sessions.guest ? sessions.guest.user : null,
            staff: sessions.staff ? sessions.staff.user : null,
            csrfToken: csrf.token
        }, extraHeaders);
        return;
    }

    if (pathname === '/api/auth/customer/login' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req, 64 * 1024);
            const username = String(body.username || '').trim().toLowerCase();
            const rateKey = `${clientIp}|guest|${username}`;
            const acctKey = `acct|guest|${username}`;
            const ipLimit = sec.checkRateLimit(rateKey, 10);
            const acctLimit = sec.checkRateLimit(acctKey, 15);
            if (!ipLimit.allowed || !acctLimit.allowed) {
                const waitSec = Math.max(ipLimit.retryAfterSec, acctLimit.retryAfterSec);
                db.recordSecurityEvent({
                    event: 'RATE_LIMITED_429',
                    severity: 'medium',
                    ip: clientIp,
                    scope: 'guest',
                    userId: username,
                    path: pathname,
                    status: 429,
                    detail: `Khóa tạm thời đăng nhập khách @${username} (${waitSec}s).`
                });
                sendJson(req, res, 429, { error: `Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau ${waitSec} giây.` });
                return;
            }
            const user = db.authenticateCustomer(username, body.password);
            if (!user) {
                sec.recordLoginFailure(rateKey);
                sec.recordLoginFailure(acctKey);
                db.recordSecurityEvent({
                    event: 'LOGIN_FAILED',
                    severity: 'low',
                    ip: clientIp,
                    scope: 'guest',
                    userId: username,
                    path: pathname,
                    status: 401,
                    detail: `Sai thông tin đăng nhập khách hàng @${username || '?'}.`
                });
                sendJson(req, res, 401, { error: 'Tên đăng nhập hoặc mật khẩu không đúng.' });
                return;
            }
            sec.clearLoginFailures(rateKey);
            sec.clearLoginFailures(acctKey);
            // Xoay vòng phiên cũ để chống Session Fixation
            const prevSessions = getSessions(req);
            if (prevSessions.guestToken) db.deleteSession(prevSessions.guestToken);
            const token = db.createSession('guest', user, clientIp);
            const csrfToken = sec.generateCsrfToken();
            db.recordSecurityEvent({
                event: 'LOGIN_SUCCESS',
                severity: 'info',
                ip: clientIp,
                scope: 'guest',
                userId: user.MaKH,
                role: 'guest',
                path: pathname,
                status: 200,
                detail: `Khách hàng ${user.HoTen} (@${user.username}) đăng nhập thành công.`
            });
            sendJson(req, res, 200, { user, csrfToken }, {
                'Set-Cookie': [
                    sec.buildSessionCookie(sec.GUEST_COOKIE, token, req),
                    sec.buildCsrfCookie(csrfToken, req)
                ]
            });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/customer/register' && req.method === 'POST') {
        try {
            const regLimit = sec.consumeRateLimit('register', clientIp, 10, 60 * 60 * 1000);
            if (!regLimit.allowed) {
                db.recordSecurityEvent({
                    event: 'RATE_LIMITED_429',
                    severity: 'medium',
                    ip: clientIp,
                    scope: 'guest',
                    path: pathname,
                    status: 429,
                    detail: 'Vượt giới hạn đăng ký tài khoản theo giờ.'
                });
                sendJson(req, res, 429, { error: `Bạn đã đăng ký quá nhiều lần. Vui lòng thử lại sau ${regLimit.retryAfterSec} giây.` });
                return;
            }
            const body = await readJsonBody(req, 64 * 1024);
            const user = db.registerCustomer(body);
            const token = db.createSession('guest', user, clientIp);
            const csrfToken = sec.generateCsrfToken();
            db.recordSecurityEvent({
                event: 'REGISTER_SUCCESS',
                severity: 'info',
                ip: clientIp,
                scope: 'guest',
                userId: user.MaKH,
                role: 'guest',
                path: pathname,
                status: 201,
                detail: `Đăng ký mới tài khoản khách ${user.HoTen} (@${user.username}).`
            });
            sendJson(req, res, 201, { user, csrfToken }, {
                'Set-Cookie': [
                    sec.buildSessionCookie(sec.GUEST_COOKIE, token, req),
                    sec.buildCsrfCookie(csrfToken, req)
                ]
            });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/customer/logout' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (sessions.guestToken) {
            db.deleteSession(sessions.guestToken);
            if (sessions.guest) {
                db.recordSecurityEvent({
                    event: 'LOGOUT',
                    severity: 'info',
                    ip: clientIp,
                    scope: 'guest',
                    userId: sessions.guest.userId,
                    role: 'guest',
                    path: pathname,
                    status: 200,
                    detail: 'Khách hàng đăng xuất phiên hiện tại.'
                });
            }
        }
        sendJson(req, res, 200, { ok: true }, { 'Set-Cookie': sec.buildClearCookie(sec.GUEST_COOKIE, req) });
        return;
    }

    if (pathname === '/api/auth/customer/logout-all' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.guest) {
            sendJson(req, res, 401, { error: 'Vui lòng đăng nhập để thực hiện thao tác này.' });
            return;
        }
        const revoked = db.deleteUserSessions('guest', sessions.guest.userId);
        db.recordSecurityEvent({
            event: 'LOGOUT_ALL_SESSIONS',
            severity: 'info',
            ip: clientIp,
            scope: 'guest',
            userId: sessions.guest.userId,
            role: 'guest',
            path: pathname,
            status: 200,
            detail: `Thu hồi toàn bộ ${revoked} phiên đăng nhập của khách hàng.`
        });
        sendJson(req, res, 200, { ok: true, revoked }, { 'Set-Cookie': sec.buildClearCookie(sec.GUEST_COOKIE, req) });
        return;
    }

    if (pathname === '/api/auth/customer/forgot-password/request' && req.method === 'POST') {
        const ipLim = sec.consumeRateLimit('guest-otp-req-ip', clientIp, 5, 15 * 60 * 1000);
        if (!ipLim.allowed) {
            db.recordSecurityEvent({
                event: 'RATE_LIMITED_429',
                severity: 'medium',
                ip: clientIp,
                scope: 'guest',
                path: pathname,
                status: 429,
                detail: 'Vượt giới hạn yêu cầu gửi mã OTP quên mật khẩu.'
            });
            sendJson(req, res, 429, {
                error: `Bạn yêu cầu mã quá nhiều lần. Vui lòng thử lại sau ${ipLim.retryAfterSec} giây.`,
                retryAfterSec: ipLim.retryAfterSec
            });
            return;
        }
        try {
            const body = await readJsonBody(req, 8 * 1024);
            const identifier = String(body.identifier || '').trim();
            if (!identifier) {
                sendJson(req, res, 400, { error: 'Vui lòng nhập email hoặc tên đăng nhập trước khi lấy mã.' });
                return;
            }
            const coolKey = `${clientIp}|${identifier.toLowerCase()}`;
            const coolPeek = sec.peekRateLimit('guest-otp-cooldown', coolKey, 1);
            if (!coolPeek.allowed) {
                sendJson(req, res, 429, {
                    error: `Vui lòng đợi ${coolPeek.retryAfterSec} giây trước khi yêu cầu gửi lại mã mới.`,
                    retryAfterSec: coolPeek.retryAfterSec
                });
                return;
            }
            const issued = db.requestGuestEmailOtp(identifier);
            const maskedEmail = mailer.maskEmail(issued.email);
            const allowDemoOtp = process.env.ALLOW_DEMO_OTP !== '0';
            if (!mailer.isMailerConfigured() && !allowDemoOtp) {
                db.revokeGuestEmailOtp(issued.userId);
                sendJson(req, res, 503, { error: 'Hệ thống gửi email xác thực chưa được cấu hình. Vui lòng liên hệ lễ tân hỗ trợ.' });
                return;
            }
            let mailResult;
            try {
                mailResult = await mailer.sendPasswordResetOtpEmail({
                    to: issued.email,
                    guestName: issued.hoTen,
                    otpCode: issued.otp,
                    ttlMinutes: 10
                });
            } catch (mailErr) {
                db.revokeGuestEmailOtp(issued.userId);
                const safeReason = mailer.sanitizeMailError(mailErr);
                db.recordSecurityEvent({
                    event: 'PASSWORD_RESET_MAIL_ERROR',
                    severity: 'medium',
                    ip: clientIp,
                    scope: 'guest',
                    userId: issued.userId,
                    path: pathname,
                    status: 502,
                    detail: `Lỗi gửi email OTP tới ${maskedEmail}: ${safeReason}`
                });
                sendJson(req, res, 502, { error: 'Không thể gửi email xác thực lúc này. Vui lòng kiểm tra cấu hình máy chủ gửi thư hoặc thử lại sau ít phút.' });
                return;
            }
            // Chỉ kích hoạt bộ đếm chống spam 45 giây sau khi đã phát hành/gửi mã thành công
            sec.consumeRateLimit('guest-otp-cooldown', coolKey, 1, 45 * 1000);
            // Không ghi mã OTP 6 số vào nhật ký an ninh
            db.recordSecurityEvent({
                event: 'PASSWORD_RESET_OTP_SENT',
                severity: 'info',
                ip: clientIp,
                scope: 'guest',
                userId: issued.userId,
                role: 'guest',
                path: pathname,
                status: 200,
                detail: `Cấp mã OTP 6 chữ số đặt lại mật khẩu tới ${maskedEmail} (${mailResult.mode}).`
            });
            const ttlSeconds = Math.round(sec.EMAIL_OTP_TTL_MS / 1000);
            if (mailResult.sent) {
                sendJson(req, res, 200, {
                    ok: true,
                    delivery: mailResult.mode,
                    maskedEmail,
                    expiresAt: issued.expiresAt,
                    ttlSeconds,
                    cooldownSeconds: 45,
                    message: `Đã gửi mã xác thực 6 chữ số về email ${maskedEmail} (hiệu lực 10 phút).`
                });
            } else {
                sendJson(req, res, 200, {
                    ok: true,
                    delivery: 'demo',
                    maskedEmail,
                    expiresAt: issued.expiresAt,
                    ttlSeconds,
                    cooldownSeconds: 45,
                    demoOtp: issued.otp,
                    message: `Đã tạo mã xác thực 6 chữ số cho email ${maskedEmail} (hiệu lực 10 phút · chế độ demo chưa gắn SMTP/API mail).`
                });
            }
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/customer/forgot-password/reset' && req.method === 'POST') {
        const lim = sec.consumeRateLimit('guest-otp-reset', clientIp, 5, 15 * 60 * 1000);
        if (!lim.allowed) {
            db.recordSecurityEvent({
                event: 'RATE_LIMITED_429',
                severity: 'high',
                ip: clientIp,
                scope: 'guest',
                path: pathname,
                status: 429,
                detail: 'Vượt giới hạn thử mã OTP 6 số quên mật khẩu.'
            });
            sendJson(req, res, 429, {
                error: `Thử sai quá nhiều lần. Vui lòng đợi ${lim.retryAfterSec} giây.`,
                retryAfterSec: lim.retryAfterSec
            });
            return;
        }
        try {
            const body = await readJsonBody(req, 16 * 1024);
            const updated = db.resetGuestPasswordWithEmailOtp(body.identifier, body.otp, body.newPassword);
            db.recordSecurityEvent({
                event: 'PASSWORD_RESET_SUCCESS',
                severity: 'info',
                ip: clientIp,
                scope: 'guest',
                userId: updated.MaKH,
                role: 'guest',
                path: pathname,
                status: 200,
                detail: `Khách hàng ${updated.HoTen} đặt lại mật khẩu bằng mã OTP email và thu hồi phiên cũ.`
            });
            sendJson(req, res, 200, {
                ok: true,
                username: updated.username || '',
                message: 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.'
            });
        } catch (err) {
            db.recordSecurityEvent({
                event: 'PASSWORD_RESET_FAILED',
                severity: 'medium',
                ip: clientIp,
                scope: 'guest',
                path: pathname,
                status: err.statusCode || 400,
                detail: safeErrorMessage(err, 'Mã OTP 6 số không khớp, hết hạn hoặc mật khẩu mới chưa đạt chuẩn.')
            });
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/customer/change-password' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.guest) {
            sendJson(req, res, 401, { error: 'Vui lòng đăng nhập để đổi mật khẩu.' });
            return;
        }
        const pwLimit = sec.consumeRateLimit('pw-change-guest', `${clientIp}|${sessions.guest.userId}`, 5, 15 * 60 * 1000);
        if (!pwLimit.allowed) {
            db.recordSecurityEvent({
                event: 'RATE_LIMITED_429',
                severity: 'medium',
                ip: clientIp,
                scope: 'guest',
                userId: sessions.guest.userId,
                role: 'guest',
                path: pathname,
                status: 429,
                detail: 'Vượt giới hạn thử đổi mật khẩu khách hàng.'
            });
            sendJson(req, res, 429, { error: `Thử đổi mật khẩu quá nhiều lần. Vui lòng đợi ${pwLimit.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 16 * 1024);
            const updatedUser = db.changeCustomerPassword(sessions.guest.userId, body.currentPassword, body.newPassword);
            // Thu hồi toàn bộ phiên cũ trên mọi thiết bị và cấp phiên mới (session rotation)
            db.deleteUserSessions('guest', updatedUser.MaKH);
            const newToken = db.createSession('guest', updatedUser, clientIp);
            const csrfToken = sec.generateCsrfToken();
            db.recordSecurityEvent({
                event: 'PASSWORD_CHANGED',
                severity: 'info',
                ip: clientIp,
                scope: 'guest',
                userId: updatedUser.MaKH,
                role: 'guest',
                path: pathname,
                status: 200,
                detail: 'Khách hàng đổi mật khẩu thành công và xoay vòng toàn bộ phiên đăng nhập.'
            });
            sendJson(req, res, 200, { ok: true, user: updatedUser, csrfToken }, {
                'Set-Cookie': [
                    sec.buildSessionCookie(sec.GUEST_COOKIE, newToken, req),
                    sec.buildCsrfCookie(csrfToken, req)
                ]
            });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/staff/login' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req, 64 * 1024);
            const username = String(body.username || '').trim().toLowerCase();
            const rateKey = `${clientIp}|staff|${username}`;
            const acctKey = `acct|staff|${username}`;
            const ipLimit = sec.checkRateLimit(rateKey, 10);
            const acctLimit = sec.checkRateLimit(acctKey, 15);
            if (!ipLimit.allowed || !acctLimit.allowed) {
                const waitSec = Math.max(ipLimit.retryAfterSec, acctLimit.retryAfterSec);
                db.recordSecurityEvent({
                    event: 'RATE_LIMITED_429',
                    severity: 'high',
                    ip: clientIp,
                    scope: 'admin',
                    userId: username,
                    path: pathname,
                    status: 429,
                    detail: `Khóa tạm thời đăng nhập PMS tài khoản "${username}" (${waitSec}s).`
                });
                sendJson(req, res, 429, { error: `Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau ${waitSec} giây.` });
                return;
            }
            const authRes = db.authenticateStaffWith2fa(username, body.password, body.totpCode);
            if (!authRes.ok) {
                if (authRes.requireTotp && !String(body.totpCode || '').trim()) {
                    sendJson(req, res, 401, { requireTotp: true, error: authRes.error });
                    return;
                }
                sec.recordLoginFailure(rateKey);
                sec.recordLoginFailure(acctKey);
                db.recordSecurityEvent({
                    event: authRes.requireTotp ? 'TOTP_FAILED' : 'LOGIN_FAILED',
                    severity: 'medium',
                    ip: clientIp,
                    scope: 'admin',
                    userId: authRes.staffId || username,
                    path: pathname,
                    status: 401,
                    detail: authRes.requireTotp
                        ? `Nhập sai mã OTP 2FA cho tài khoản "${username || '?'}".`
                        : `Đăng nhập thất bại vào cổng PMS với tài khoản "${username || '?'}".`
                });
                sendJson(req, res, 401, { requireTotp: Boolean(authRes.requireTotp), error: authRes.error });
                return;
            }
            const staff = authRes.staff;
            sec.clearLoginFailures(rateKey);
            sec.clearLoginFailures(acctKey);
            const prevSessions = getSessions(req);
            if (prevSessions.staffToken) db.deleteSession(prevSessions.staffToken);
            const token = db.createSession('admin', staff, clientIp);
            const csrfToken = sec.generateCsrfToken();
            db.recordSecurityEvent({
                event: 'LOGIN_SUCCESS',
                severity: 'info',
                ip: clientIp,
                scope: 'admin',
                userId: staff.MaNV,
                role: staff.ChucDanh,
                path: pathname,
                status: 200,
                detail: `Nhân viên ${staff.HoTen} (${staff.ChucDanh}) đăng nhập PMS${staff.totpEnabled ? ' (đã xác thực 2FA)' : ''}.`
            });
            sendJson(req, res, 200, { staff, csrfToken }, {
                'Set-Cookie': [
                    sec.buildSessionCookie(sec.STAFF_COOKIE, token, req),
                    sec.buildCsrfCookie(csrfToken, req)
                ]
            });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/staff/logout' && req.method === 'POST') {
        const sessions = getSessions(req);
        let requestedUserId = '';
        try {
            const body = await readJsonBody(req, 16 * 1024);
            requestedUserId = String(body?.userId || '').trim();
        } catch {}
        if (sessions.staff && requestedUserId && sessions.staff.userId && sessions.staff.userId !== requestedUserId) {
            sendJson(req, res, 200, { ok: true, preservedOtherSession: true });
            return;
        }
        if (sessions.staffToken) {
            db.deleteSession(sessions.staffToken);
            if (sessions.staff) {
                db.recordSecurityEvent({
                    event: 'LOGOUT',
                    severity: 'info',
                    ip: clientIp,
                    scope: 'admin',
                    userId: sessions.staff.userId,
                    role: sessions.staff.role,
                    path: pathname,
                    status: 200,
                    detail: 'Nhân viên đăng xuất khỏi cổng PMS.'
                });
            }
        }
        sendJson(req, res, 200, { ok: true, preservedOtherSession: false }, { 'Set-Cookie': sec.buildClearCookie(sec.STAFF_COOKIE, req) });
        return;
    }

    if (pathname === '/api/auth/staff/logout-all' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Vui lòng đăng nhập nhân viên.' });
            return;
        }
        const revoked = db.deleteUserSessions('admin', sessions.staff.userId);
        db.recordSecurityEvent({
            event: 'LOGOUT_ALL_SESSIONS',
            severity: 'info',
            ip: clientIp,
            scope: 'admin',
            userId: sessions.staff.userId,
            role: sessions.staff.role,
            path: pathname,
            status: 200,
            detail: `Nhân viên thu hồi toàn bộ ${revoked} phiên đăng nhập PMS.`
        });
        sendJson(req, res, 200, { ok: true, revoked }, { 'Set-Cookie': sec.buildClearCookie(sec.STAFF_COOKIE, req) });
        return;
    }

    if (pathname === '/api/auth/staff/change-password' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Vui lòng đăng nhập nhân viên để đổi mật khẩu.' });
            return;
        }
        const pwLimit = sec.consumeRateLimit('pw-change-staff', `${clientIp}|${sessions.staff.userId}`, 5, 15 * 60 * 1000);
        if (!pwLimit.allowed) {
            db.recordSecurityEvent({
                event: 'RATE_LIMITED_429',
                severity: 'high',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 429,
                detail: 'Vượt giới hạn thử đổi mật khẩu nhân viên.'
            });
            sendJson(req, res, 429, { error: `Thử đổi mật khẩu quá nhiều lần. Vui lòng đợi ${pwLimit.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 16 * 1024);
            const updatedStaff = db.changeStaffPassword(sessions.staff.userId, body.currentPassword, body.newPassword);
            db.deleteUserSessions('admin', updatedStaff.MaNV);
            const newToken = db.createSession('admin', updatedStaff, clientIp);
            const csrfToken = sec.generateCsrfToken();
            db.recordSecurityEvent({
                event: 'PASSWORD_CHANGED',
                severity: 'info',
                ip: clientIp,
                scope: 'admin',
                userId: updatedStaff.MaNV,
                role: updatedStaff.ChucDanh,
                path: pathname,
                status: 200,
                detail: `Nhân viên ${updatedStaff.HoTen} đổi mật khẩu và xoay vòng toàn bộ phiên.`
            });
            sendJson(req, res, 200, { ok: true, staff: updatedStaff, csrfToken }, {
                'Set-Cookie': [
                    sec.buildSessionCookie(sec.STAFF_COOKIE, newToken, req),
                    sec.buildCsrfCookie(csrfToken, req)
                ]
            });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    // =========================================================
    // 2FA TOTP (RFC 6238) & SINGLE-USE PASSWORD RESET API
    // =========================================================
    if (pathname === '/api/auth/staff/2fa/status' && req.method === 'GET') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị.' });
            return;
        }
        sendJson(req, res, 200, db.getStaffTotpStatus(sessions.staff.userId));
        return;
    }

    if (pathname === '/api/auth/staff/2fa/setup' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Cố khởi tạo 2FA khi không phải admin.'
            });
            sendJson(req, res, 403, { error: 'Chỉ tài khoản quản trị (admin) được cấu hình 2FA.' });
            return;
        }
        const lim = sec.consumeRateLimit('totp-setup', `${clientIp}|${sessions.staff.userId}`, 5, 15 * 60 * 1000);
        if (!lim.allowed) {
            sendJson(req, res, 429, { error: `Thao tác quá nhiều lần. Vui lòng thử lại sau ${lim.retryAfterSec} giây.` });
            return;
        }
        try {
            const setup = db.beginStaffTotpSetup(sessions.staff.userId);
            db.recordSecurityEvent({
                event: 'TOTP_SETUP_STARTED',
                severity: 'info',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 200,
                detail: 'Admin khởi tạo khóa bí mật 2FA TOTP.'
            });
            sendJson(req, res, 200, setup);
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/staff/2fa/enable' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            sendJson(req, res, 403, { error: 'Chỉ tài khoản admin được bật 2FA.' });
            return;
        }
        const lim = sec.consumeRateLimit('totp-enable', `${clientIp}|${sessions.staff.userId}`, 10, 15 * 60 * 1000);
        if (!lim.allowed) {
            sendJson(req, res, 429, { error: `Thử sai mã OTP quá nhiều lần. Vui lòng đợi ${lim.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 8 * 1024);
            const result = db.confirmStaffTotpSetup(sessions.staff.userId, body.totpCode);
            db.recordSecurityEvent({
                event: 'TOTP_ENABLED',
                severity: 'info',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 200,
                detail: 'Admin đã kích hoạt xác thực 2 lớp (2FA TOTP).'
            });
            sendJson(req, res, 200, { ok: true, ...result });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/staff/2fa/disable' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            sendJson(req, res, 403, { error: 'Chỉ tài khoản admin được tắt 2FA.' });
            return;
        }
        const lim = sec.consumeRateLimit('totp-disable', `${clientIp}|${sessions.staff.userId}`, 5, 15 * 60 * 1000);
        if (!lim.allowed) {
            sendJson(req, res, 429, { error: `Thao tác quá nhiều lần. Vui lòng đợi ${lim.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 8 * 1024);
            const result = db.disableStaffTotp(sessions.staff.userId, body.currentPassword, body.totpCode);
            db.recordSecurityEvent({
                event: 'TOTP_DISABLED',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 200,
                detail: 'Admin đã tắt xác thực 2 lớp (2FA TOTP).'
            });
            sendJson(req, res, 200, { ok: true, ...result });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/security/issue-reset-token' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'high',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Cố cấp mã đặt lại mật khẩu khi không có quyền admin.'
            });
            sendJson(req, res, 403, { error: 'Chỉ tài khoản Ban Giám Đốc (admin) được cấp mã đặt lại mật khẩu.' });
            return;
        }
        const lim = sec.consumeRateLimit('issue-reset', `${clientIp}|${sessions.staff.userId}`, 10, 15 * 60 * 1000);
        if (!lim.allowed) {
            sendJson(req, res, 429, { error: `Cấp mã quá nhiều lần. Vui lòng đợi ${lim.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 8 * 1024);
            const issued = db.createPasswordResetToken(body.scope, body.identifier, sessions.staff.userId);
            // Tuyệt đối không ghi mã token thô vào nhật ký
            db.recordSecurityEvent({
                event: 'RESET_TOKEN_ISSUED',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 200,
                detail: `Cấp mã đặt lại mật khẩu 1 lần (hạn 15 phút) cho ${issued.scope}:${issued.userId} (${issued.accountName}).`
            });
            sendJson(req, res, 200, issued);
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/auth/password-reset/confirm' && req.method === 'POST') {
        const lim = sec.consumeRateLimit('reset-confirm', clientIp, 5, 15 * 60 * 1000);
        if (!lim.allowed) {
            db.recordSecurityEvent({
                event: 'RATE_LIMITED_429',
                severity: 'high',
                ip: clientIp,
                path: pathname,
                status: 429,
                detail: 'Vượt giới hạn thử mã đặt lại mật khẩu.'
            });
            sendJson(req, res, 429, { error: `Thử đặt lại mật khẩu quá nhiều lần. Vui lòng thử lại sau ${lim.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 16 * 1024);
            const user = db.consumePasswordResetToken(body.scope, body.identifier, body.token, body.newPassword);
            const targetId = user.MaNV || user.MaKH || '';
            db.recordSecurityEvent({
                event: 'PASSWORD_RESET_SUCCESS',
                severity: 'info',
                ip: clientIp,
                scope: body.scope === 'admin' ? 'admin' : 'guest',
                userId: targetId,
                path: pathname,
                status: 200,
                detail: `Đặt lại mật khẩu thành công bằng mã 1 lần và thu hồi toàn bộ phiên cũ (${targetId}).`
            });
            sendJson(req, res, 200, {
                ok: true,
                message: 'Đặt lại mật khẩu thành công. Toàn bộ phiên cũ đã được thu hồi; vui lòng đăng nhập bằng mật khẩu mới.'
            });
        } catch (err) {
            db.recordSecurityEvent({
                event: 'PASSWORD_RESET_FAILED',
                severity: 'medium',
                ip: clientIp,
                path: pathname,
                status: err.statusCode || 400,
                detail: 'Mã đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc mật khẩu mới không đạt chuẩn.'
            });
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    // =========================================================
    // SECURITY AUDIT & SESSION MANAGEMENT API (ADMIN ONLY)
    // =========================================================
    if (pathname === '/api/security/overview' && req.method === 'GET') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị để xem nhật ký an ninh.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Truy cập trái phép bảng điều khiển An ninh & Phiên.'
            });
            sendJson(req, res, 403, { error: 'Chỉ tài khoản Ban Giám Đốc (admin) mới có quyền giám sát an ninh hệ thống.' });
            return;
        }
        const logs = db.getSecurityAuditLogs(100);
        const activeSessions = db.listActiveSessions();
        const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
        const recent24h = logs.filter(l => {
            const t = Date.parse(l.ThoiGian || '');
            return Number.isFinite(t) && t >= cutoff24h;
        });
        const failedLogins24h = recent24h.filter(l => l.SuKien === 'LOGIN_FAILED' || l.SuKien === 'RATE_LIMITED_429').length;
        const blockedRequests24h = recent24h.filter(l =>
            l.SuKien === 'CSRF_BLOCKED' || l.SuKien === 'RBAC_DENIED_403' || l.SuKien === 'SENSITIVE_ASSET_DENIED'
        ).length;
        sendJson(req, res, 200, {
            summary: {
                totalEvents24h: recent24h.length,
                failedLogins24h,
                blockedRequests24h,
                activeSessionsCount: activeSessions.length
            },
            sessions: activeSessions,
            logs,
            totpStatus: db.getStaffTotpStatus(sessions.staff.userId)
        });
        return;
    }

    if (pathname === '/api/security/revoke-user-sessions' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'high',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Cố thu hồi phiên đăng nhập khi không có quyền admin.'
            });
            sendJson(req, res, 403, { error: 'Chỉ tài khoản admin mới được thu hồi phiên người dùng khác.' });
            return;
        }
        try {
            const body = await readJsonBody(req, 16 * 1024);
            const scope = body.scope === 'admin' ? 'admin' : body.scope === 'guest' ? 'guest' : '';
            const userId = String(body.userId || '').trim();
            if (!scope || !userId) {
                sendJson(req, res, 400, { error: 'Thiếu thông tin scope hoặc mã người dùng cần thu hồi.' });
                return;
            }
            const keepSelf = scope === 'admin' && userId === sessions.staff.userId ? sessions.staffToken : '';
            const revoked = db.deleteUserSessions(scope, userId, keepSelf);
            db.recordSecurityEvent({
                event: 'SESSIONS_REVOKED',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 200,
                detail: `Admin thu hồi ${revoked} phiên của ${scope}:${userId}.`
            });
            sendJson(req, res, 200, { ok: true, revoked });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    // =========================================================
    // SCOPED & PROTECTED STORAGE / DB API
    // =========================================================
    if (pathname === '/api/version' && req.method === 'GET') {
        sendJson(req, res, 200, { version: db.getVersion() });
        return;
    }

    if (pathname === '/api/storage' && req.method === 'GET') {
        const scope = parsedUrl.searchParams.get('scope') === 'admin' ? 'admin' : 'guest';
        const sessions = getSessions(req);
        const activeSession = scope === 'admin' ? sessions.staff : sessions.guest;
        sendJson(req, res, 200, db.getScopedStorage(scope, activeSession));
        return;
    }

    if (pathname === '/api/storage' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const scope = body.scope === 'admin' ? 'admin' : 'guest';
            const sessions = getSessions(req);
            const activeSession = scope === 'admin' ? sessions.staff : sessions.guest;
            const writeLimit = sec.consumeRateLimit('storage-write', `${clientIp}|${activeSession?.userId || 'anon'}`, 120, 60 * 1000);
            if (!writeLimit.allowed) {
                db.recordSecurityEvent({
                    event: 'RATE_LIMITED_429',
                    severity: 'medium',
                    ip: clientIp,
                    scope,
                    userId: activeSession?.userId || '',
                    role: activeSession?.role || '',
                    path: pathname,
                    status: 429,
                    detail: 'Vượt tốc độ ghi dữ liệu API (/api/storage).'
                });
                sendJson(req, res, 429, { error: `Thao tác quá nhanh. Vui lòng thử lại sau ${writeLimit.retryAfterSec} giây.` });
                return;
            }
            const result = db.updateScopedStorage(body.items || {}, scope, activeSession);
            sendJson(req, res, 200, result);
        } catch (err) {
            if (err && err.statusCode === 403) {
                const sessions = getSessions(req);
                const active = sessions.staff || sessions.guest;
                db.recordSecurityEvent({
                    event: 'RBAC_DENIED_403',
                    severity: 'high',
                    ip: clientIp,
                    scope: active?.scope || '',
                    userId: active?.userId || '',
                    role: active?.role || '',
                    path: pathname,
                    status: 403,
                    detail: err.message || 'Vi phạm phân quyền ghi dữ liệu.'
                });
            }
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/storage/reset' && req.method === 'POST') {
        if (process.env.DISABLE_DEMO_RESET === '1') {
            sendJson(req, res, 404, { error: 'Chức năng đặt lại dữ liệu demo đã bị tắt ở môi trường production.' });
            return;
        }
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị để đặt lại dữ liệu.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'high',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Cố đặt lại toàn bộ CSDL khi không có quyền admin.'
            });
            sendJson(req, res, 403, { error: 'Chỉ tài khoản Ban Giám Đốc (admin) mới có quyền đặt lại cơ sở dữ liệu.' });
            return;
        }
        const resetResult = db.resetToSeed();
        db.recordSecurityEvent({
            event: 'DB_RESET',
            severity: 'medium',
            ip: clientIp,
            scope: 'admin',
            userId: sessions.staff.userId,
            role: sessions.staff.role,
            path: pathname,
            status: 200,
            detail: 'Admin đặt lại cơ sở dữ liệu về trạng thái gốc.'
        });
        sendJson(req, res, 200, resetResult);
        return;
    }

    if (pathname === '/api/night-audit/reopen' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị để hoàn tác khóa sổ Night Audit.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'high',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Cố hoàn tác khóa sổ Night Audit khi không có quyền Ban Giám Đốc (admin).'
            });
            sendJson(req, res, 403, { error: 'Chỉ tài khoản Ban Giám Đốc (admin) mới có quyền hoàn tác khóa sổ Night Audit.' });
            return;
        }
        const lim = sec.consumeRateLimit('night-audit-reopen', `${clientIp}|${sessions.staff.userId}`, 5, 15 * 60 * 1000);
        if (!lim.allowed) {
            db.recordSecurityEvent({
                event: 'RATE_LIMITED_429',
                severity: 'high',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 429,
                detail: 'Vượt giới hạn thử hoàn tác khóa sổ Night Audit.'
            });
            sendJson(req, res, 429, { error: `Thao tác quá nhiều lần. Vui lòng thử lại sau ${lim.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 8 * 1024);
            const result = db.reopenLastNightAudit({
                staffUserId: sessions.staff.userId,
                staffName: sessions.staff.user?.HoTen || '',
                password: body?.password || '',
                reason: body?.reason || ''
            });
            const rep = result.removedReport || {};
            db.recordSecurityEvent({
                event: 'NIGHT_AUDIT_REOPENED',
                severity: 'high',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 200,
                detail: `Hoàn tác khóa sổ ngày ${result.reopenedDate} (Mã cũ: ${rep.id || '—'}, DT: $${Number(rep.totalRevenue || 0).toFixed(2)}). Lý do: ${String(body?.reason || '').trim().slice(0, 180)}`
            });
            sendJson(req, res, 200, {
                ok: true,
                ...result,
                message: `Đã hoàn tác khóa sổ ngày ${result.reopenedDate} (mã cũ ${rep.id || '—'}). Ngày kinh doanh đã quay về ${result.reopenedDate}.`
            });
        } catch (err) {
            db.recordSecurityEvent({
                event: 'NIGHT_AUDIT_REOPEN_FAILED',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: err.statusCode || 400,
                detail: safeErrorMessage(err, 'Không thể hoàn tác khóa sổ Night Audit.')
            });
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/db/tables' && req.method === 'GET') {
        if (process.env.DISABLE_DEMO_RESET === '1') {
            sendJson(req, res, 404, { error: 'API không khả dụng ở môi trường production.' });
            return;
        }
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị để truy xuất bảng cơ sở dữ liệu.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Truy xuất cấu trúc bảng DB không đúng quyền.'
            });
            sendJson(req, res, 403, { error: 'Chỉ tài khoản admin mới được truy xuất cấu trúc bảng.' });
            return;
        }
        sendJson(req, res, 200, db.getRelationalSummary());
        return;
    }

    // =========================================================
    // AI SUPERVISION, NIGHT AUDIT BRIEF & OCR API
    // =========================================================
    if (pathname === '/api/ai/status' && req.method === 'GET') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập nhân viên.' });
            return;
        }
        sendJson(req, res, 200, {
            geminiEnabled: ai.isGeminiEnabled(),
            model: ai.getModelName()
        });
        return;
    }

    if (pathname === '/api/ai/monitor' && req.method === 'GET') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị để dùng AI Giám sát.' });
            return;
        }
        if (!['admin', 'truongca', 'kiemtoan'].includes(sessions.staff.role)) {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Truy cập AI Giám sát không đúng vai trò.'
            });
            sendJson(req, res, 403, { error: 'Chỉ Admin, Trưởng ca hoặc Kiểm toán được truy cập AI Giám sát vận hành.' });
            return;
        }
        const limit = sec.consumeRateLimit('ai-monitor', sessions.staff.userId || clientIp, 30);
        if (!limit.allowed) {
            sendJson(req, res, 429, { error: `Vượt giới hạn gọi AI Giám sát. Thử lại sau ${limit.retryAfterSec} giây.` });
            return;
        }
        const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
        const state = buildAiState();
        const nowMs = Date.now();
        if (!forceRefresh && aiMonitorCache.payload && aiMonitorCache.version === state.version && (nowMs - aiMonitorCache.at) < 60000) {
            sendJson(req, res, 200, aiMonitorCache.payload);
            return;
        }
        const result = await ai.analyzeOperations(state);
        aiMonitorCache = { version: state.version, at: nowMs, payload: result };
        sendJson(req, res, 200, result);
        return;
    }

    if (pathname === '/api/ai/night-audit-brief' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị.' });
            return;
        }
        if (!['admin', 'truongca', 'kiemtoan'].includes(sessions.staff.role)) {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Tạo tóm tắt Night Audit AI không đúng vai trò.'
            });
            sendJson(req, res, 403, { error: 'Chỉ Admin, Trưởng ca hoặc Kiểm toán được tạo tóm tắt Night Audit AI.' });
            return;
        }
        const limit = sec.consumeRateLimit('ai-brief', sessions.staff.userId || clientIp, 20);
        if (!limit.allowed) {
            sendJson(req, res, 429, { error: `Vượt giới hạn gọi AI tóm tắt. Thử lại sau ${limit.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 16 * 1024);
            const result = await ai.generateNightAuditBrief(buildAiState(), String(body?.date || '').trim());
            sendJson(req, res, 200, result);
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/ai/ocr-id' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập lễ tân/quản trị để dùng AI OCR.' });
            return;
        }
        const staffRole = String(sessions.staff.role || '').trim().toLowerCase();
        if (!['admin', 'letan', 'truongca'].includes(staffRole)) {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Sử dụng AI OCR giấy tờ không đúng vai trò.'
            });
            sendJson(req, res, 403, { error: 'Chỉ Lễ tân, Trưởng ca hoặc Admin mới được quét giấy tờ OCR.' });
            return;
        }
        const limit = sec.consumeRateLimit('ai-ocr', sessions.staff.userId || clientIp, 20);
        if (!limit.allowed) {
            sendJson(req, res, 429, { error: `Quá nhiều lượt quét OCR. Thử lại sau ${limit.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 6 * 1024 * 1024);
            const result = await ai.extractIdentityDocument({
                imageBase64: body?.imageBase64,
                mimeType: body?.mimeType,
                fileName: body?.fileName,
                expectedGuestName: body?.expectedGuestName,
                existingIdentity: body?.existingIdentity
            });
            sendJson(req, res, 200, result);
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    // =========================================================
    // NFC ROOM KEY (CCCD -> NFC BINDING & DOOR VERIFICATION — Android + iOS)
    // =========================================================
    if (pathname === '/api/nfc/issue' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập lễ tân/quản trị để cấp khóa phòng NFC.' });
            return;
        }
        const staffRole = String(sessions.staff.role || '').trim().toLowerCase();
        if (!['admin', 'letan', 'truongca'].includes(staffRole)) {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Cấp khóa phòng NFC từ CCCD không đúng vai trò.'
            });
            sendJson(req, res, 403, { error: 'Chỉ Lễ tân, Trưởng ca hoặc Admin mới được cấp khóa phòng NFC từ CCCD.' });
            return;
        }
        const limit = sec.consumeRateLimit('nfc-issue', sessions.staff.userId || clientIp, 30);
        if (!limit.allowed) {
            sendJson(req, res, 429, { error: `Quá nhiều lượt cấp khóa NFC. Thử lại sau ${limit.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 32 * 1024);
            const bookingId = String(body?.bookingId || '').trim();
            const room = String(body?.room || '').trim().toUpperCase();
            const identity = String(body?.identity || '').trim();
            const physicalUid = String(body?.physicalUid || '').trim();
            const mode = String(body?.mode || '').trim();
            if (!room || !/^[A-Za-z0-9_-]{2,16}$/.test(room) || identity.length < 4 || identity.length > 30) {
                sendJson(req, res, 400, { error: 'Thiếu mã phòng hoặc số giấy tờ CCCD/Hộ chiếu không hợp lệ (4–30 ký tự).' });
                return;
            }
            const issued = signNfcToken({ bookingId, room, identity, physicalUid, mode });
            sendJson(req, res, 200, issued);
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname === '/api/nfc/verify' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập nhân viên để kiểm tra đầu đọc khóa cửa NFC.' });
            return;
        }
        const staffRole = String(sessions.staff.role || '').trim().toLowerCase();
        if (!['admin', 'letan', 'truongca', 'kiemtoan'].includes(staffRole)) {
            db.recordSecurityEvent({
                event: 'RBAC_DENIED_403',
                severity: 'medium',
                ip: clientIp,
                scope: 'admin',
                userId: sessions.staff.userId,
                role: sessions.staff.role,
                path: pathname,
                status: 403,
                detail: 'Sử dụng đầu đọc khóa cửa NFC không đúng vai trò.'
            });
            sendJson(req, res, 403, { error: 'Chỉ Lễ tân, Trưởng ca, Kiểm toán hoặc Admin được kiểm tra đầu đọc khóa cửa NFC.' });
            return;
        }
        const limit = sec.consumeRateLimit('nfc-verify', sessions.staff.userId || clientIp, 60);
        if (!limit.allowed) {
            sendJson(req, res, 429, { error: `Quá nhiều lượt quẹt thẻ. Thử lại sau ${limit.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 16 * 1024);
            const targetRoom = String(body?.room || '').trim().toUpperCase();
            const credential = String(body?.credential || '').trim();
            if (!targetRoom || !credential || credential.length > 120) {
                sendJson(req, res, 400, { error: 'Vui lòng chọn phòng và nhập/quẹt mã thẻ CCCD/NFC.' });
                return;
            }

            const state = buildAiState();
            const credLower = credential.toLowerCase();
            const businessDate = String(state.extra?.businessDate || todayVnStr());
            const customerMap = new Map((state.customers || []).map(c => [c.MaKH, c.HoTen || c.MaKH]));

            const matchesBooking = b => {
                const nfc = b.NfcCard || null;
                const candidates = [
                    nfc?.token,
                    nfc?.uid,
                    b.QuyenMoPhong,
                    nfc?.active ? b.GiayTo : ''
                ].filter(Boolean).map(v => String(v).trim().toLowerCase());
                return candidates.includes(credLower);
            };

            // Ưu tiên khớp đúng phòng targetRoom khi cùng 1 khách dùng 1 CCCD đặt nhiều phòng
            const stayingMatches = (state.bookings || []).filter(b => b.TrangThai === 'Đã nhận phòng' && matchesBooking(b));
            const stayingHit = stayingMatches.find(b => String(b.MaPhong || '').toUpperCase() === targetRoom)
                || stayingMatches[0]
                || null;

            const closedMatches = !stayingHit
                ? (state.bookings || []).slice().reverse().filter(b => b.TrangThai === 'Đã trả phòng' && matchesBooking(b))
                : [];
            const closedHit = closedMatches.find(b => String(b.MaPhong || '').toUpperCase() === targetRoom)
                || closedMatches[0]
                || null;

            const revokedMatches = !stayingHit && !closedHit
                ? (state.bookings || []).slice().reverse().filter(b =>
                    b.NfcCard && !b.NfcCard.active &&
                    [b.NfcCard.token, b.NfcCard.uid, b.GiayTo].filter(Boolean).map(v => String(v).trim().toLowerCase()).includes(credLower)
                )
                : [];
            const revokedByNfc = revokedMatches.find(b => String(b.MaPhong || '').toUpperCase() === targetRoom)
                || revokedMatches[0]
                || null;

            let granted = false;
            let reasonCode = 'DENIED_UNREGISTERED';
            let message = `Từ chối mở cửa phòng ${targetRoom}: thẻ CCCD/NFC chưa được đăng ký trong hệ thống.`;
            let hitBooking = null;

            if (stayingHit) {
                hitBooking = stayingHit;
                if (String(stayingHit.MaPhong || '').toUpperCase() !== targetRoom) {
                    reasonCode = 'DENIED_WRONG_ROOM';
                    message = `Từ chối mở cửa phòng ${targetRoom}: thẻ đang được gán cho phòng ${stayingHit.MaPhong}, không phải phòng ${targetRoom}.`;
                } else if (businessDate < String(stayingHit.NgayNhanDuKien || '') || businessDate > String(stayingHit.NgayTraDuKien || '')) {
                    reasonCode = 'DENIED_EXPIRED';
                    message = `Từ chối mở cửa phòng ${targetRoom}: khóa CCCD/NFC đã hết thời hạn lưu trú (${stayingHit.NgayNhanDuKien} → ${stayingHit.NgayTraDuKien}).`;
                } else {
                    granted = true;
                    reasonCode = 'GRANTED';
                    message = `Mở cửa phòng ${targetRoom} THÀNH CÔNG — Khách: ${customerMap.get(stayingHit.MaKH) || stayingHit.MaKH} (CCCD ***${String(stayingHit.GiayTo || '').slice(-4)}).`;
                }
            } else if (closedHit || revokedByNfc) {
                hitBooking = closedHit || revokedByNfc;
                reasonCode = 'DENIED_REVOKED';
                message = `Từ chối mở cửa phòng ${targetRoom}: khóa CCCD/NFC của phiếu ${hitBooking.MaPDP} đã bị vô hiệu hóa sau khi trả phòng.`;
            }

            const guestName = hitBooking ? (customerMap.get(hitBooking.MaKH) || hitBooking.MaKH) : 'Không xác định';
            const cccdLast4 = hitBooking ? String(hitBooking.GiayTo || '').slice(-4) : '';
            const logEntry = db.appendNfcAccessLog({
                id: 'NFC-' + crypto.randomUUID().slice(0, 8),
                at: new Date().toISOString(),
                date: businessDate,
                room: targetRoom,
                booking: hitBooking?.MaPDP || '',
                guestName,
                credentialMasked: maskCredential(credential),
                mode: hitBooking?.NfcCard?.mode || 'cccd-token',
                result: granted ? 'GRANTED' : 'DENIED',
                reasonCode,
                reason: message,
                checkedBy: sessions.staff.userId || ''
            });

            if (!granted) {
                db.recordSecurityEvent({
                    event: 'NFC_ACCESS_DENIED',
                    severity: (reasonCode === 'DENIED_WRONG_ROOM' || reasonCode === 'DENIED_REVOKED') ? 'high' : 'medium',
                    ip: clientIp,
                    scope: 'admin',
                    userId: sessions.staff.userId,
                    role: sessions.staff.role,
                    path: pathname,
                    status: 403,
                    detail: message
                });
            }

            sendJson(req, res, 200, {
                granted,
                reasonCode,
                room: targetRoom,
                booking: hitBooking?.MaPDP || '',
                guestName,
                cccdLast4,
                mode: hitBooking?.NfcCard?.mode || 'cccd-token',
                message,
                logEntry
            });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: safeErrorMessage(err) });
        }
        return;
    }

    if (pathname.startsWith('/api/')) {
        sendJson(req, res, 404, { error: 'API không tồn tại.' });
        return;
    }

    // =========================================================
    // CLEAN URL ROUTING (ẩn hoàn toàn /User/, /Admin/, /shared/)
    // =========================================================
    const reqHost = sec.getRequestHost(req).split(':')[0];
    const isAdminSubdomain = /^(admin|pms|quanly)\./.test(reqHost);

    // Chuyển hướng đường dẫn thư mục cũ sang URL sạch
    if (pathname === '/User' || pathname === '/User/' || pathname === '/User/index.html') {
        sendRedirect(req, res, 301, '/' + (parsedUrl.search || ''));
        return;
    }
    if (pathname === '/Admin' || pathname === '/Admin/' || pathname === '/Admin/index.html' || pathname === '/Admin/admin.html') {
        sendRedirect(req, res, 301, (isAdminSubdomain ? '/' : '/admin') + (parsedUrl.search || ''));
        return;
    }

    // Trang quản trị PMS (chỉ tải script nghiệp vụ nội bộ sau khi nhân viên đã đăng nhập)
    if (isAdminSubdomain && (pathname === '/' || pathname === '/admin' || pathname === '/admin/' || pathname === '/pms' || pathname === '/pms/')) {
        const isStaffAuthed = Boolean(getSessions(req).staff);
        serveHtmlPage(req, res, adminHtmlFile, html => rewriteAdminHtml(html, { isAuthed: isStaffAuthed }), { allowCamera: true });
        return;
    }
    if (pathname === '/admin' || pathname === '/admin/' || pathname === '/pms' || pathname === '/pms/') {
        const isStaffAuthed = Boolean(getSessions(req).staff);
        serveHtmlPage(req, res, adminHtmlFile, html => rewriteAdminHtml(html, { isAuthed: isStaffAuthed }), { allowCamera: true });
        return;
    }

    // Trang khách hàng phục vụ trực tiếp tại gốc "/" (https://ssahotel.id.vn/)
    if (!isAdminSubdomain && pathname === '/') {
        serveHtmlPage(req, res, userHtmlFile, rewriteGuestHtml, { allowCamera: false });
        return;
    }

    // Phục vụ tài nguyên JS/CSS qua đường dẫn ảo đã đăng ký (tự động rút gọn & xóa chú thích nguồn)
    if (VIRTUAL_ASSETS.has(pathname)) {
        if (STAFF_ONLY_ASSETS.has(pathname)) {
            const sessions = getSessions(req);
            if (!sessions.staff) {
                db.recordSecurityEvent({
                    event: 'SENSITIVE_ASSET_DENIED',
                    severity: 'medium',
                    ip: clientIp,
                    scope: 'admin',
                    path: pathname,
                    status: 401,
                    detail: 'Chặn tải mã nguồn nghiệp vụ PMS khi chưa đăng nhập nhân viên.'
                });
                sendJson(req, res, 401, { error: 'Yêu cầu đăng nhập nhân viên để truy cập phân hệ PMS.' });
                return;
            }
        }
        serveStaticFile(req, res, VIRTUAL_ASSETS.get(pathname), 'no-store', { minify: true });
        return;
    }

    // Phục vụ ảnh phòng / ảnh nền khách sạn dưới /assets/<image>
    if (pathname.startsWith('/assets/')) {
        const fileName = pathname.slice('/assets/'.length);
        if (/^[a-zA-Z0-9._-]+\.(webp|jpg|jpeg|png|svg)$/i.test(fileName)) {
            const fullMediaPath = path.resolve(mediaDir, fileName);
            if (fullMediaPath.startsWith(mediaDir + path.sep)) {
                serveStaticFile(req, res, fullMediaPath, 'public, max-age=86400');
                return;
            }
        }
    }

    // Chặn toàn bộ truy cập trực tiếp vào đường dẫn file thật (/User/*, /Admin/*, /shared/*, *.db, *.sql...)
    sec.applySecurityHeaders(req, res, { isHtml: false });
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
});

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => {
    console.log(`SSA Hotel: http://127.0.0.1:${server.address().port}`);
});
