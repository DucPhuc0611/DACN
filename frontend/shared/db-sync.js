/* Scoped, Session-Aware SQLite Database <-> Browser Sync Layer for SSA Hotel */
(function () {
    'use strict';
    if (typeof window === 'undefined' || !window.localStorage || window.location.protocol === 'file:') return;

    const IS_ADMIN_PORTAL = /^(admin|pms|quanly)\./i.test(window.location.hostname)
        || /^\/(admin|pms|Admin)(\/|$)/.test(window.location.pathname);
    const SCOPE = IS_ADMIN_PORTAL ? 'admin' : 'guest';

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

    const rawSetItem = Storage.prototype.setItem;
    const rawRemoveItem = Storage.prototype.removeItem;
    let currentVersion = 0;
    let isHydrating = false;
    let pendingUpdates = {};
    let flushScheduled = false;
    let serverMode = false;

    function clearSensitiveLocalCache() {
        isHydrating = true;
        try {
            ['KhachHang', 'NhanVien', 'PhieuDatPhong', 'SuCoKyThuat', 'SSA_Workflows_v1', 'SSA_UserVouchers_v1'].forEach(k => {
                rawRemoveItem.call(window.localStorage, k);
            });
        } finally {
            isHydrating = false;
        }
    }

    function applyServerItems(data, dispatchEvents) {
        if (!data) return;
        isHydrating = true;
        const changedKeys = [];
        try {
            if (SCOPE === 'guest') {
                // Tuyệt đối không lưu danh sách nhân viên ở cổng khách hàng
                rawRemoveItem.call(window.localStorage, 'NhanVien');
            }
            if (SCOPE === 'admin' && data.authRequired) {
                clearSensitiveLocalCache();
                if (typeof data.version === 'number') currentVersion = data.version;
                return;
            }
            const items = data.items || {};
            for (const [k, v] of Object.entries(items)) {
                if (!HYDRATE_KEYS.has(k)) continue;
                const oldVal = window.localStorage.getItem(k);
                if (oldVal !== v) {
                    rawSetItem.call(window.localStorage, k, v);
                    changedKeys.push(k);
                }
            }
            if (typeof data.version === 'number') {
                currentVersion = data.version;
            }
        } finally {
            isHydrating = false;
        }
        if (dispatchEvents && changedKeys.length) {
            changedKeys.forEach(key => {
                window.dispatchEvent(new StorageEvent('storage', { key }));
            });
        }
    }

    function syncSessionFromServer(me) {
        if (!me || typeof me !== 'object') return;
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

    // 1. Nạp đồng bộ phiên đăng nhập & dữ liệu phân quyền từ backend trước khi script trang chạy
    try {
        const authXhr = new XMLHttpRequest();
        authXhr.open('GET', '/api/auth/me', false);
        authXhr.send(null);
        if (authXhr.status === 200) {
            serverMode = true;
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

    function flushToServer() {
        flushScheduled = false;
        if (!serverMode) {
            pendingUpdates = {};
            return;
        }
        const payload = pendingUpdates;
        pendingUpdates = {};
        if (!Object.keys(payload).length) return;
        fetch('/api/storage', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scope: SCOPE, items: payload })
        })
            .then(r => (r.ok ? r.json() : null))
            .then(res => {
                if (res && typeof res.version === 'number') {
                    currentVersion = Math.max(currentVersion, res.version);
                }
            })
            .catch(() => {});
    }

    function scheduleSave(key, value) {
        if (!serverMode || isHydrating || !SYNC_KEYS.has(key)) return;
        pendingUpdates[key] = value;
        if (!flushScheduled) {
            flushScheduled = true;
            queueMicrotask(flushToServer);
        }
    }

    // 2. Chỉ đẩy các khóa được phép theo phạm vi (scope) khi localStorage thay đổi
    Storage.prototype.setItem = function (key, value) {
        const strVal = String(value);
        rawSetItem.call(this, key, strVal);
        if (this === window.localStorage) {
            scheduleSave(key, strVal);
        }
    };

    Storage.prototype.removeItem = function (key) {
        rawRemoveItem.call(this, key);
        if (this === window.localStorage) {
            scheduleSave(key, null);
        }
    };

    // 3. Hàm làm mới dữ liệu chủ động sau khi đăng nhập / đăng ký / đăng xuất
    async function refreshFromServer(dispatchEvents = true) {
        if (!serverMode) return null;
        try {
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

    // 4. Đồng bộ nền đa thiết bị (polling mỗi 2.5 giây khi có kết nối backend)
    function pollRemoteChanges() {
        if (!serverMode || flushScheduled || document.hidden) return;
        fetch('/api/version', { credentials: 'same-origin', cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(info => {
                if (info && typeof info.version === 'number' && info.version > currentVersion) {
                    return refreshFromServer(true);
                }
            })
            .catch(() => {});
    }

    window.SSASync = {
        scope: SCOPE,
        get serverMode() { return serverMode; },
        refresh: refreshFromServer,
        clearSensitiveLocalCache
    };

    window.addEventListener('load', () => {
        if (serverMode) {
            setTimeout(() => {
                setInterval(pollRemoteChanges, 2500);
            }, 1800);
        }
        try {
            console.log('%cDỪNG LẠI!', 'color:#b42318;font-size:28px;font-weight:700;');
            console.log('%cĐây là tính năng dành cho nhà phát triển. Không dán mã lạ vào cửa sổ này để tránh lộ phiên đăng nhập của bạn.', 'font-size:13px;color:#1f332b;');
        } catch {}
    });
})();
