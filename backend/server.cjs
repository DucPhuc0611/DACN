'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./database/db.cjs');
const sec = require('./security.cjs');
const ai = require('./ai.cjs');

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
        .replace(/url\('assets\//g, "url('/assets/");
}

function rewriteAdminHtml(html) {
    return html
        .replace(/href="workflows\.css(?:\?[^"]*)?"/g, 'href="/assets/pms-ui.css"')
        .replace(/href="rooms\.css(?:\?[^"]*)?"/g, 'href="/assets/pms-rooms.css"')
        .replace(/href="luxury\.css(?:\?[^"]*)?"/g, 'href="/assets/pms-theme.css"')
        .replace(/src="\.\.\/shared\/db-sync\.js(?:\?[^"]*)?"/g, 'src="/assets/sync.js"')
        .replace(/src="\.\.\/shared\/pms\.js(?:\?[^"]*)?"/g, 'src="/assets/engine.js"')
        .replace(/src="admin\.js(?:\?[^"]*)?"/g, 'src="/assets/pms-core.js"')
        .replace(/src="workflows\.js(?:\?[^"]*)?"/g, 'src="/assets/pms-flow.js"')
        .replace(/src="rooms\.js(?:\?[^"]*)?"/g, 'src="/assets/pms-rooms.js"');
}

function serveHtmlPage(req, res, filePath, transform, options = {}) {
    fs.readFile(filePath, 'utf8', (error, html) => {
        if (error) {
            sec.applySecurityHeaders(req, res, { isHtml: false });
            res.writeHead(500).end('Service unavailable');
            return;
        }
        sec.applySecurityHeaders(req, res, { isHtml: true, allowCamera: Boolean(options.allowCamera) });
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
        });
        res.end(transform(html));
    });
}

function serveStaticFile(req, res, filePath, cacheControl = 'no-store') {
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext];
    if (!mime) {
        sec.applySecurityHeaders(req, res, { isHtml: false });
        res.writeHead(404).end();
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
                resolve(raw ? JSON.parse(raw) : {});
            } catch {
                reject(new Error('Dữ liệu JSON không hợp lệ.'));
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
        reviews: parse('SSA_Reviews_v1', [])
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

    // Chặn CSRF cùng nguồn cho mọi yêu cầu ghi lên /api/*
    if (pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        if (!sec.isSameOriginRequest(req)) {
            sendJson(req, res, 403, { error: 'Yêu cầu bị từ chối do sai nguồn gốc (CSRF protection).' });
            return;
        }
    }

    // =========================================================
    // AUTHENTICATION API (HttpOnly Session Cookie + scrypt)
    // =========================================================
    if (pathname === '/api/auth/me' && req.method === 'GET') {
        const sessions = getSessions(req);
        sendJson(req, res, 200, {
            customer: sessions.guest ? sessions.guest.user : null,
            staff: sessions.staff ? sessions.staff.user : null
        });
        return;
    }

    if (pathname === '/api/auth/customer/login' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req, 64 * 1024);
            const username = String(body.username || '').trim().toLowerCase();
            const rateKey = `${sec.getClientIp(req)}|guest|${username}`;
            const acctKey = `acct|guest|${username}`;
            const ipLimit = sec.checkRateLimit(rateKey, 10);
            const acctLimit = sec.checkRateLimit(acctKey, 15);
            if (!ipLimit.allowed || !acctLimit.allowed) {
                const waitSec = Math.max(ipLimit.retryAfterSec, acctLimit.retryAfterSec);
                sendJson(req, res, 429, { error: `Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau ${waitSec} giây.` });
                return;
            }
            const user = db.authenticateCustomer(username, body.password);
            if (!user) {
                sec.recordLoginFailure(rateKey);
                sec.recordLoginFailure(acctKey);
                sendJson(req, res, 401, { error: 'Tên đăng nhập hoặc mật khẩu không đúng.' });
                return;
            }
            sec.clearLoginFailures(rateKey);
            sec.clearLoginFailures(acctKey);
            const token = db.createSession('guest', user);
            sendJson(req, res, 200, { user }, { 'Set-Cookie': sec.buildSessionCookie(sec.GUEST_COOKIE, token, req) });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: err.message });
        }
        return;
    }

    if (pathname === '/api/auth/customer/register' && req.method === 'POST') {
        try {
            const regLimit = sec.consumeRateLimit('register', sec.getClientIp(req), 10, 60 * 60 * 1000);
            if (!regLimit.allowed) {
                sendJson(req, res, 429, { error: `Bạn đã đăng ký quá nhiều lần. Vui lòng thử lại sau ${regLimit.retryAfterSec} giây.` });
                return;
            }
            const body = await readJsonBody(req, 64 * 1024);
            const user = db.registerCustomer(body);
            const token = db.createSession('guest', user);
            sendJson(req, res, 201, { user }, { 'Set-Cookie': sec.buildSessionCookie(sec.GUEST_COOKIE, token, req) });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: err.message });
        }
        return;
    }

    if (pathname === '/api/auth/customer/logout' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (sessions.guestToken) db.deleteSession(sessions.guestToken);
        sendJson(req, res, 200, { ok: true }, { 'Set-Cookie': sec.buildClearCookie(sec.GUEST_COOKIE, req) });
        return;
    }

    if (pathname === '/api/auth/staff/login' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req, 64 * 1024);
            const username = String(body.username || '').trim().toLowerCase();
            const rateKey = `${sec.getClientIp(req)}|staff|${username}`;
            const acctKey = `acct|staff|${username}`;
            const ipLimit = sec.checkRateLimit(rateKey, 10);
            const acctLimit = sec.checkRateLimit(acctKey, 15);
            if (!ipLimit.allowed || !acctLimit.allowed) {
                const waitSec = Math.max(ipLimit.retryAfterSec, acctLimit.retryAfterSec);
                sendJson(req, res, 429, { error: `Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau ${waitSec} giây.` });
                return;
            }
            const staff = db.authenticateStaff(username, body.password);
            if (!staff) {
                sec.recordLoginFailure(rateKey);
                sec.recordLoginFailure(acctKey);
                sendJson(req, res, 401, { error: 'Sai tên đăng nhập hoặc mật khẩu nhân viên.' });
                return;
            }
            sec.clearLoginFailures(rateKey);
            sec.clearLoginFailures(acctKey);
            const token = db.createSession('admin', staff);
            sendJson(req, res, 200, { staff }, { 'Set-Cookie': sec.buildSessionCookie(sec.STAFF_COOKIE, token, req) });
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: err.message });
        }
        return;
    }

    if (pathname === '/api/auth/staff/logout' && req.method === 'POST') {
        const sessions = getSessions(req);
        let requestedUserId = '';
        try {
            const body = await readJsonBody(req);
            requestedUserId = String(body?.userId || '').trim();
        } catch {}
        if (sessions.staff && requestedUserId && sessions.staff.userId && sessions.staff.userId !== requestedUserId) {
            sendJson(req, res, 200, { ok: true, preservedOtherSession: true });
            return;
        }
        if (sessions.staffToken) db.deleteSession(sessions.staffToken);
        sendJson(req, res, 200, { ok: true, preservedOtherSession: false }, { 'Set-Cookie': sec.buildClearCookie(sec.STAFF_COOKIE, req) });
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
            const result = db.updateScopedStorage(body.items || {}, scope, activeSession);
            sendJson(req, res, 200, result);
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: err.message });
        }
        return;
    }

    if (pathname === '/api/storage/reset' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị để đặt lại dữ liệu.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
            sendJson(req, res, 403, { error: 'Chỉ tài khoản Ban Giám Đốc (admin) mới có quyền đặt lại cơ sở dữ liệu.' });
            return;
        }
        sendJson(req, res, 200, db.resetToSeed());
        return;
    }

    if (pathname === '/api/db/tables' && req.method === 'GET') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập quản trị để truy xuất bảng cơ sở dữ liệu.' });
            return;
        }
        if (sessions.staff.role !== 'admin') {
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
            sendJson(req, res, 403, { error: 'Chỉ Admin, Trưởng ca hoặc Kiểm toán được truy cập AI Giám sát vận hành.' });
            return;
        }
        const limit = sec.consumeRateLimit('ai-monitor', sessions.staff.userId || sec.getClientIp(req), 30);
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
            sendJson(req, res, 403, { error: 'Chỉ Admin, Trưởng ca hoặc Kiểm toán được tạo tóm tắt Night Audit AI.' });
            return;
        }
        const limit = sec.consumeRateLimit('ai-brief', sessions.staff.userId || sec.getClientIp(req), 20);
        if (!limit.allowed) {
            sendJson(req, res, 429, { error: `Vượt giới hạn gọi AI tóm tắt. Thử lại sau ${limit.retryAfterSec} giây.` });
            return;
        }
        try {
            const body = await readJsonBody(req, 16 * 1024);
            const result = await ai.generateNightAuditBrief(buildAiState(), String(body?.date || '').trim());
            sendJson(req, res, 200, result);
        } catch (err) {
            sendJson(req, res, err.statusCode || 400, { error: err.message });
        }
        return;
    }

    if (pathname === '/api/ai/ocr-id' && req.method === 'POST') {
        const sessions = getSessions(req);
        if (!sessions.staff) {
            sendJson(req, res, 401, { error: 'Cần đăng nhập lễ tân/quản trị để dùng AI OCR.' });
            return;
        }
        if (!['admin', 'letan', 'truongca'].includes(sessions.staff.role)) {
            sendJson(req, res, 403, { error: 'Chỉ Lễ tân, Trưởng ca hoặc Admin mới được quét giấy tờ OCR.' });
            return;
        }
        const limit = sec.consumeRateLimit('ai-ocr', sessions.staff.userId || sec.getClientIp(req), 20);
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
            sendJson(req, res, err.statusCode || 400, { error: err.message });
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

    // Trang quản trị PMS
    if (isAdminSubdomain && (pathname === '/' || pathname === '/admin' || pathname === '/admin/' || pathname === '/pms' || pathname === '/pms/')) {
        serveHtmlPage(req, res, adminHtmlFile, rewriteAdminHtml, { allowCamera: true });
        return;
    }
    if (pathname === '/admin' || pathname === '/admin/' || pathname === '/pms' || pathname === '/pms/') {
        serveHtmlPage(req, res, adminHtmlFile, rewriteAdminHtml, { allowCamera: true });
        return;
    }

    // Trang khách hàng phục vụ trực tiếp tại gốc "/" (https://ssahotel.id.vn/)
    if (!isAdminSubdomain && pathname === '/') {
        serveHtmlPage(req, res, userHtmlFile, rewriteGuestHtml, { allowCamera: false });
        return;
    }

    // Phục vụ tài nguyên JS/CSS qua đường dẫn ảo đã đăng ký
    if (VIRTUAL_ASSETS.has(pathname)) {
        serveStaticFile(req, res, VIRTUAL_ASSETS.get(pathname), 'no-store');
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
