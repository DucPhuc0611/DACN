/* Scoped, Isolated & Serialized SQLite <-> Browser Sync Layer for SSA Hotel */
(function () {
    'use strict';
    if (typeof window === 'undefined' || !window.localStorage || window.location.protocol === 'file:') return;

    const IS_ADMIN_PORTAL = /^(admin|pms|quanly)\./i.test(window.location.hostname)
        || /^\/(admin|pms|Admin)(\/|$)/.test(window.location.pathname);
    const SCOPE = IS_ADMIN_PORTAL ? 'admin' : 'guest';
    const KEY_PREFIX = SCOPE === 'admin' ? 'ssa_admin__' : 'ssa_guest__';

    const SCOPED_KEYS = new Set([
        'KhachHang',
        'NhanVien',
        'LoaiPhong',
        'Phong',
        'PhieuDatPhong',
        'SuCoKyThuat',
        'SSA_Workflows_v1',
        'SSA_Reviews_v1',
        'SSA_UserVouchers_v1',
        'SSA_TransactionBackup'
    ]);
    const SYNC_KEYS = new Set(
        SCOPE === 'admin'
            ? ['KhachHang', 'NhanVien', 'LoaiPhong', 'Phong', 'PhieuDatPhong', 'SuCoKyThuat', 'SSA_Workflows_v1', 'SSA_Reviews_v1', 'SSA_UserVouchers_v1']
            : ['PhieuDatPhong', 'SSA_Workflows_v1', 'SSA_Reviews_v1', 'SSA_UserVouchers_v1']
    );
    const HYDRATE_KEYS = new Set([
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

    const rawGetItem = Storage.prototype.getItem;
    const rawSetItem = Storage.prototype.setItem;
    const rawRemoveItem = Storage.prototype.removeItem;

    let currentVersion = 0;
    let isHydrating = false;
    let pendingUpdates = {};
    let flushScheduled = false;
    let activeFlushes = 0;
    let flushChain = Promise.resolve();
    let lastFlushPromise = Promise.resolve(null);
    let serverMode = false;
    let csrfTokenCache = '';

    function readCsrfCookie() {
        try {
            const pairs = String(document.cookie || '').split(';');
            for (const pair of pairs) {
                const idx = pair.indexOf('=');
                if (idx <= 0) continue;
                const name = pair.slice(0, idx).trim();
                if (name === 'ssa_csrf') {
                    return decodeURIComponent(pair.slice(idx + 1).trim());
                }
            }
        } catch {}
        return '';
    }

    function getCsrfToken() {
        return readCsrfCookie() || csrfTokenCache;
    }

    if (typeof window.fetch === 'function') {
        const rawFetch = window.fetch.bind(window);
        window.fetch = function (input, init) {
            try {
                const urlStr = typeof input === 'string'
                    ? input
                    : (input instanceof URL ? input.href : (input && typeof input.url === 'string' ? input.url : ''));
                const resolved = new URL(urlStr, window.location.origin);
                const method = String((init && init.method) || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
                if (resolved.origin === window.location.origin && resolved.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
                    const token = getCsrfToken();
                    if (token) {
                        const baseHeaders = (init && init.headers) || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined);
                        const headers = new Headers(baseHeaders);
                        if (!headers.has('X-CSRF-Token')) {
                            headers.set('X-CSRF-Token', token);
                        }
                        return rawFetch(input, { ...(init || {}), headers });
                    }
                }
            } catch {}
            return rawFetch(input, init);
        };
    }

    const channel = typeof BroadcastChannel === 'function'
        ? new BroadcastChannel('ssa-hotel-sync')
        : null;

    function physicalKey(key) {
        return (serverMode && SCOPED_KEYS.has(key)) ? (KEY_PREFIX + key) : key;
    }

    function clearLegacyUnprefixedKeys() {
        for (const k of SCOPED_KEYS) {
            rawRemoveItem.call(window.localStorage, k);
        }
    }

    function clearSensitiveLocalCache() {
        isHydrating = true;
        try {
            ['KhachHang', 'NhanVien', 'PhieuDatPhong', 'SuCoKyThuat', 'SSA_Workflows_v1', 'SSA_UserVouchers_v1', 'SSA_TransactionBackup'].forEach(k => {
                rawRemoveItem.call(window.localStorage, physicalKey(k));
            });
        } finally {
            isHydrating = false;
        }
    }

    function applyServerItems(data, dispatchEvents) {
        if (!data) return;
        isHydrating = true;
        const changedKeys = [];
        let guestSessionCleared = false;
        try {
            if (SCOPE === 'guest') {
                rawRemoveItem.call(window.localStorage, physicalKey('NhanVien'));
                if (data.guestAuthenticated === false && rawGetItem.call(window.localStorage, 'CurrentUser') !== null) {
                    rawRemoveItem.call(window.localStorage, 'CurrentUser');
                    guestSessionCleared = true;
                }
            }
            if (SCOPE === 'admin' && data.authRequired) {
                clearSensitiveLocalCache();
                rawRemoveItem.call(window.sessionStorage, 'CurrentAdminTabSession');
                document.getElementById('login-screen')?.classList.remove('hidden');
                if (typeof data.version === 'number') currentVersion = data.version;
                return;
            }
            const items = data.items || {};
            for (const [k, v] of Object.entries(items)) {
                if (!HYDRATE_KEYS.has(k)) continue;
                const pKey = physicalKey(k);
                const oldVal = rawGetItem.call(window.localStorage, pKey);
                if (oldVal !== v) {
                    rawSetItem.call(window.localStorage, pKey, v);
                    changedKeys.push(k);
                }
            }
            if (typeof data.version === 'number') {
                currentVersion = Math.max(currentVersion, data.version);
            }
        } finally {
            isHydrating = false;
        }
        if (guestSessionCleared) {
            if (typeof window.checkLoginStatus === 'function') window.checkLoginStatus();
            else window.dispatchEvent(new Event('ssa-auth-change'));
        }
        if (dispatchEvents && changedKeys.length) {
            changedKeys.forEach(key => {
                window.dispatchEvent(new StorageEvent('storage', { key }));
            });
        }
    }

    function syncSessionFromServer(me) {
        if (!me || typeof me !== 'object') return;
        if (typeof me.csrfToken === 'string' && me.csrfToken) {
            csrfTokenCache = me.csrfToken;
        }
        isHydrating = true;
        try {
            if (SCOPE === 'guest') {
                if (me.customer) {
                    rawSetItem.call(window.localStorage, 'CurrentUser', JSON.stringify(me.customer));
                } else {
                    rawRemoveItem.call(window.localStorage, 'CurrentUser');
                }
            } else {
                if (me.staff) {
                    rawSetItem.call(window.sessionStorage, 'CurrentAdminTabSession', JSON.stringify(me.staff));
                } else {
                    rawRemoveItem.call(window.sessionStorage, 'CurrentAdminTabSession');
                }
                rawRemoveItem.call(window.localStorage, 'CurrentAdmin');
                rawRemoveItem.call(window.localStorage, 'CurrentAdminTabSession');
            }
        } finally {
            isHydrating = false;
        }
    }

    // 1. Nạp đồng bộ phiên đăng nhập & dữ liệu tách biệt theo scope (guest vs admin) trước khi script trang chạy
    try {
        const authXhr = new XMLHttpRequest();
        authXhr.open('GET', '/api/auth/me', false);
        authXhr.send(null);
        if (authXhr.status === 200) {
            serverMode = true;
            clearLegacyUnprefixedKeys();
            syncSessionFromServer(JSON.parse(authXhr.responseText));
        }
    } catch {
        serverMode = false;
    }

    if (serverMode) {
        try {
            const xhr = new XMLHttpRequest();
            xhr.open('GET', `/api/storage?scope=${SCOPE}`, false);
            xhr.send(null);
            if (xhr.status === 200) {
                applyServerItems(JSON.parse(xhr.responseText), false);
            }
        } catch {}
    }

    function sendPendingToServer() {
        flushScheduled = false;
        if (!serverMode) {
            pendingUpdates = {};
            return Promise.resolve(null);
        }
        const payload = pendingUpdates;
        pendingUpdates = {};
        if (!Object.keys(payload).length) return Promise.resolve(null);

        const run = async () => {
            activeFlushes += 1;
            try {
                const res = await fetch('/api/storage', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ scope: SCOPE, items: payload })
                });
                const body = await res.json().catch(() => ({}));
                if (!res.ok) {
                    // Đồng bộ lại từ máy chủ để giao diện không bao giờ lệch với SQLite
                    await refreshFromServer(true, false);
                    if (res.status === 401 && SCOPE === 'admin') {
                        rawRemoveItem.call(window.sessionStorage, 'CurrentAdminTabSession');
                        document.getElementById('login-screen')?.classList.remove('hidden');
                    } else if (res.status === 401 && SCOPE === 'guest') {
                        rawRemoveItem.call(window.localStorage, 'CurrentUser');
                        if (typeof window.checkLoginStatus === 'function') window.checkLoginStatus();
                    }
                    throw new Error(body.error || `Không thể lưu dữ liệu lên máy chủ (HTTP ${res.status}). Vui lòng đăng nhập lại.`);
                }
                if (typeof body.version === 'number') {
                    currentVersion = Math.max(currentVersion, body.version);
                }
                if (channel) {
                    channel.postMessage({ type: 'updated', version: currentVersion, scope: SCOPE });
                }
                return body;
            } finally {
                activeFlushes = Math.max(0, activeFlushes - 1);
            }
        };

        const next = flushChain.then(run, run);
        lastFlushPromise = next;
        flushChain = next.catch(() => {});
        return next;
    }

    function scheduleSave(key, value) {
        if (!serverMode || isHydrating || !SYNC_KEYS.has(key)) return;
        pendingUpdates[key] = value;
        if (!flushScheduled) {
            flushScheduled = true;
            queueMicrotask(() => {
                sendPendingToServer().catch(() => {});
            });
        }
    }

    // 2. Tách biệt hoàn toàn bộ nhớ cục bộ của Guest (`ssa_guest__*`) và Admin (`ssa_admin__*`) khi chạy backend
    Storage.prototype.getItem = function (key) {
        if (this === window.localStorage) {
            return rawGetItem.call(this, physicalKey(String(key)));
        }
        return rawGetItem.call(this, key);
    };

    Storage.prototype.setItem = function (key, value) {
        const k = String(key);
        const strVal = String(value);
        if (this === window.localStorage) {
            rawSetItem.call(this, physicalKey(k), strVal);
            scheduleSave(k, strVal);
            return;
        }
        rawSetItem.call(this, k, strVal);
    };

    Storage.prototype.removeItem = function (key) {
        const k = String(key);
        if (this === window.localStorage) {
            rawRemoveItem.call(this, physicalKey(k));
            scheduleSave(k, null);
            return;
        }
        rawRemoveItem.call(this, k);
    };

    // 3. Làm mới dữ liệu từ máy chủ (dùng sau đăng nhập, đăng xuất hoặc khi tab khác vừa cập nhật)
    async function refreshFromServer(dispatchEvents = true, waitPending = true) {
        if (!serverMode) return null;
        try {
            if (waitPending) {
                if (Object.keys(pendingUpdates).length) {
                    await sendPendingToServer().catch(() => {});
                } else {
                    await flushChain;
                }
            }
            const res = await fetch(`/api/storage?scope=${SCOPE}`, {
                credentials: 'same-origin',
                cache: 'no-store'
            });
            if (!res.ok) return null;
            const data = await res.json();
            applyServerItems(data, dispatchEvents);
            return data;
        } catch {
            return null;
        }
    }

    // 4. Đợi toàn bộ thay đổi đang xếp hàng được lưu xác nhận vào SQLite (báo lỗi thật nếu thất bại)
    async function flushNow() {
        if (!serverMode) return null;
        if (Object.keys(pendingUpdates).length) {
            return await sendPendingToServer();
        }
        return await lastFlushPromise;
    }

    function notifyAuthChange() {
        if (channel) {
            channel.postMessage({ type: 'auth-changed', scope: SCOPE });
        }
    }

    // 5. Đồng bộ tức thì giữa các tab cùng trình duyệt qua BroadcastChannel + polling mỗi 1.5s cho đa thiết bị
    if (channel) {
        channel.onmessage = ev => {
            if (!serverMode || flushScheduled || activeFlushes > 0) return;
            if (ev.data?.type === 'updated' && (ev.data.version || 0) > currentVersion) {
                refreshFromServer(true);
            } else if (ev.data?.type === 'auth-changed' && ev.data.scope === SCOPE) {
                refreshFromServer(true);
            }
        };
    }

    function pollRemoteChanges() {
        if (!serverMode || flushScheduled || activeFlushes > 0 || document.hidden) return;
        fetch('/api/version', { credentials: 'same-origin', cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(info => {
                if (info && typeof info.version === 'number' && info.version > currentVersion && !flushScheduled && activeFlushes === 0) {
                    return refreshFromServer(true);
                }
            })
            .catch(() => {});
    }

    window.SSASync = {
        scope: SCOPE,
        get serverMode() { return serverMode; },
        getCsrfToken,
        refresh: refreshFromServer,
        flush: flushNow,
        notifyAuthChange,
        clearSensitiveLocalCache
    };

    window.addEventListener('load', () => {
        if (serverMode) {
            setTimeout(() => {
                setInterval(pollRemoteChanges, 1500);
            }, 1000);
        }
        try {
            console.log('%cDỪNG LẠI!', 'color:#b42318;font-size:28px;font-weight:700;');
            console.log('%cĐây là tính năng dành cho nhà phát triển. Không dán mã lạ vào cửa sổ này để tránh lộ phiên đăng nhập của bạn.', 'font-size:13px;color:#1f332b;');
        } catch {}
    });
})();
