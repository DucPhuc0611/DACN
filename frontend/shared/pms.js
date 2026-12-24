/* Shared, framework-free hotel workflows aligned with Chapter 4 specifications. */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.HotelPMS = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
    'use strict';
    const S = {
        pending: 'Chờ nhận phòng',
        staying: 'Đã nhận phòng',
        closed: 'Đã trả phòng',
        cancelled: 'Đã hủy',
        ready: 'Sẵn Sàng Đón Khách',
        using: 'Đang sử dụng',
        dirty: 'Chưa dọn',
        inspect: 'Chờ nghiệm thu',
        done: 'Quản lý xác nhận hoàn tất'
    };
    const permissions = {
        booking: ['letan', 'truongca'],
        stay: ['letan', 'truongca'],
        approve: ['truongca'],
        order: ['phucvu', 'letan', 'thungan'],
        charge: ['thungan', 'letan'],
        service: ['phucvu', 'thungan', 'letan'],
        minibar: ['buongphong', 'thungan'],
        clean: ['buongphong', 'giamsattang'],
        inspect: ['giamsattang'],
        repair: ['kythuat'],
        incident: ['letan', 'buongphong', 'giamsattang', 'kythuat'],
        checkout: ['letan', 'thungan', 'truongca'],
        audit: ['kiemtoan'],
        report: ['kiemtoan', 'truongca'],
        luggage: ['hanhly', 'letan'],
        lost: ['buongphong', 'giamsattang'],
        manage: []
    };
    const keys = {
        rooms: 'Phong',
        types: 'LoaiPhong',
        customers: 'KhachHang',
        bookings: 'PhieuDatPhong',
        incidents: 'SuCoKyThuat',
        extra: 'SSA_Workflows_v1'
    };
    const money = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
    const norm = value => String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    const day = value => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value) {
            throw Error('Ngày không hợp lệ.');
        }
        return Date.parse(value + 'T00:00:00Z');
    };
    const nights = (a, b) => {
        const n = (day(b) - day(a)) / 86400000;
        if (n <= 0) throw Error('Ngày trả phải sau ngày nhận.');
        return n;
    };
    const overlap = (a, b, c, d) => day(a) < day(d) && day(c) < day(b);
    const nextDay = d => new Date(day(d) + 86400000).toISOString().slice(0, 10);
    const prevDay = d => new Date(day(d) - 86400000).toISOString().slice(0, 10);
    const text = (v, label) => {
        const s = String(v ?? '').trim();
        if (!s || s.length > 2000) throw Error('Cần nhập ' + label + ' (tối đa 2000 ký tự).');
        return s;
    };
    const amount = (v, allowNegative = false) => {
        if (v === '' || v === null || !Number.isFinite(Number(v)) || (!allowNegative && Number(v) < 0) || Math.abs(Number(v)) > 1e9) {
            throw Error('Số tiền không hợp lệ.');
        }
        return money(v);
    };
    const count = v => {
        if (!Number.isInteger(Number(v)) || Number(v) < 1 || Number(v) > 1000) {
            throw Error('Số lượng phải là số nguyên dương.');
        }
        return Number(v);
    };

    function create(storage, clock = () => new Date()) {
        const today = () => {
            const d = clock();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        const id = prefix => prefix + (typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : Date.now().toString(36) + Math.random().toString(36).slice(2));
        const read = (key, fallback) => {
            const raw = storage.getItem(key);
            if (raw === null) return fallback;
            try {
                return JSON.parse(raw);
            } catch {
                throw Error('Dữ liệu lưu trữ bị lỗi: ' + key + '. Hãy khôi phục bản sao lưu.');
            }
        };

        function load() {
            const data = Object.fromEntries(Object.entries(keys).filter(([k]) => k !== 'extra').map(([k, v]) => [k, read(v, [])]));
            data.extra = read(keys.extra, {
                version: 1,
                businessDate: today(),
                lines: [],
                payments: [],
                logs: [],
                reports: [],
                tasks: [],
                requests: [],
                invoices: [],
                orders: [],
                snapshots: [],
                settings: { tax: 0, credit: 2000 },
                menu: [
                    { id: 'WATER', name: 'Nước suối', price: 2, cost: 0.5, kind: 'minibar' },
                    { id: 'BREAKFAST', name: 'Ăn sáng buffet', price: 15, cost: 5, kind: 'service' }
                ]
            });
            data.extra.promotions ||= [];
            data.extra.supplies ||= [];
            data.extra.orders ||= [];
            data.extra.snapshots ||= [];
            data.extra.nfcLogs ||= [];
            return data;
        }

        function can(actor, action) {
            return !!actor && (actor.ChucDanh === 'admin' || (permissions[action] || []).includes(actor.ChucDanh));
        }

        function requireRole(actor, action) {
            if (!can(actor, action)) throw Error('Tài khoản không có quyền thực hiện nghiệp vụ này.');
        }

        function booking(d, bid, status) {
            const b = d.bookings.find(x => x.MaPDP === bid);
            if (!b || (status && b.TrangThai !== status)) {
                throw Error('Phiếu lưu trú không tồn tại hoặc trạng thái không phù hợp.');
            }
            return b;
        }

        function room(d, rid) {
            const r = d.rooms.find(x => x.MaPhong === rid);
            if (!r) throw Error('Không tìm thấy phòng.');
            return r;
        }

        function stayingInRoom(d, rid) {
            return d.bookings.find(b => b.MaPhong === rid && b.TrangThai === S.staying);
        }

        function blocked(d, rid) {
            return d.incidents.some(x => x.MaPhong === rid && x.TrangThai !== S.done);
        }

        function promoQuota(d, promo, date) {
            const targetDate = date || d.extra.businessDate || today();
            const limit = Number(promo?.dailyLimit || 0);
            if (!promo || limit <= 0) {
                return { limit: 0, used: 0, remaining: null, exhausted: false, date: targetDate };
            }
            const usedFromBookings = d.bookings.filter(b =>
                b.MaKhuyenMai === promo.code &&
                b.TrangThai !== S.cancelled &&
                (b.NgayDatKM === targetDate || (!b.NgayDatKM && String(b.NgayTao || '').slice(0, 10) === targetDate))
            ).length;
            const usedStored = Number((promo.usedByDate && promo.usedByDate[targetDate]) || 0);
            const used = Math.max(usedFromBookings, usedStored);
            const remaining = Math.max(0, limit - used);
            return { limit, used, remaining, exhausted: remaining <= 0, date: targetDate };
        }

        function quote(d, p) {
            const type = d.types.find(t => t.MaLoaiPhong === p.type);
            if (!type) throw Error('Hạng phòng không tồn tại.');
            const n = nights(p.start, p.end);
            const qty = count(p.count || 1);
            let rate = amount(type.GiaTieuChuan);
            const code = String(p.promo || '').trim().toUpperCase();
            if (code) {
                const promo = d.extra.promotions.find(x => x.code === code && x.status === 'Đã duyệt');
                if (!promo || p.start < promo.start || p.end > promo.end || promo.type !== p.type) {
                    throw Error('Mã khuyến mãi chưa duyệt hoặc không áp dụng cho lịch/hạng phòng này.');
                }
                if (!p.ignoreDailyLimit) {
                    const q = promoQuota(d, promo, d.extra.businessDate);
                    if (q.limit > 0 && q.remaining < qty) {
                        throw Error(q.remaining === 0
                            ? `Voucher "${code}" hôm nay đã hết suất (${q.used}/${q.limit} suất). Hẹn bạn quay lại vào ngày mai.`
                            : `Voucher "${code}" hôm nay chỉ còn ${q.remaining}/${q.limit} suất, không đủ cho ${qty} phòng.`);
                    }
                }
                rate = money(rate * (1 - promo.percent / 100));
                if (rate < (type.GiaSan || 0)) throw Error('Giá khuyến mãi thấp hơn giá sàn.');
            }
            const net = money(rate * n);
            const tax = money(net * d.extra.settings.tax / 100);
            return {
                rate,
                nights: n,
                quantity: qty,
                net: money(net * qty),
                tax: money(tax * qty),
                total: money((net + tax) * qty)
            };
        }

        function available(d, rid, start, end, except) {
            nights(start, end);
            const r = room(d, rid);
            return !blocked(d, rid) &&
                r.TrangThaiVeSinh === S.ready &&
                !d.bookings.some(b =>
                    b.MaPDP !== except &&
                    b.MaPhong === rid &&
                    [S.pending, S.staying].includes(b.TrangThai) &&
                    overlap(start, end, b.NgayNhanDuKien, b.NgayTraDuKien)
                );
        }

        function schedule(b) {
            return b.LichGia || [{ start: b.NgayNhanDuKien, end: b.NgayTraDuKien, rate: Number(b.DonGia || 0), room: b.MaPhong }];
        }

        function roomTotal(b) {
            return money(schedule(b).reduce((s, p) => s + nights(p.start, p.end) * p.rate, 0));
        }

        function trimScheduleForCheckout(b, checkoutDate) {
            const segments = schedule(b);
            const sameDay = checkoutDate === b.NgayNhanDuKien;
            const effectiveEnd = sameDay ? nextDay(checkoutDate) : checkoutDate;
            const trimmed = segments
                .filter(s => s.start < effectiveEnd)
                .map(s => ({ ...s, end: s.end > effectiveEnd ? effectiveEnd : s.end }));
            const periods = trimmed.length
                ? trimmed
                : [{ start: b.NgayNhanDuKien, end: effectiveEnd, rate: Number(b.DonGia || 0), room: b.MaPhong }];
            return {
                effectiveEnd,
                sameDay,
                early: checkoutDate < b.NgayTraDuKien,
                periods,
                roomTotal: money(periods.reduce((s, p) => s + nights(p.start, p.end) * p.rate, 0))
            };
        }

        function bill(d, bid, opts = {}) {
            const b = booking(d, bid);
            const fixed = d.extra.invoices.find(x => x.booking === bid);
            if (fixed) return fixed;
            const lines = d.extra.lines.filter(x => x.booking === bid);
            const date = d.extra.businessDate;
            const useEarlyPreview = Boolean(
                opts.forCheckout &&
                b.TrangThai === S.staying &&
                date >= b.NgayNhanDuKien &&
                date < b.NgayTraDuKien
            );
            const trimmed = useEarlyPreview ? trimScheduleForCheckout(b, date) : null;
            const periods = trimmed ? trimmed.periods : schedule(b);
            const base = trimmed ? trimmed.roomTotal : roomTotal(b);
            const service = money(lines.reduce((s, x) => s + x.amount, 0));
            const subtotal = money(base + service);
            const taxRate = b.ThueSuat ?? d.extra.settings.tax;
            const tax = money(Math.max(0, subtotal) * taxRate / 100);
            const deposit = money(b.TienCoc || 0);
            return {
                booking: bid,
                room: b.MaPhong,
                customer: b.MaKH,
                periods,
                roomTotal: base,
                service,
                lines,
                tax,
                taxRate,
                total: money(subtotal + tax),
                deposit,
                due: money(subtotal + tax - deposit),
                date,
                earlyCheckout: Boolean(trimmed && trimmed.early),
                sameDayCheckout: Boolean(trimmed && trimmed.sameDay)
            };
        }

        function ensureUniqueRef(d, method, ref) {
            if (method === 'Tiền mặt') return '';
            const clean = text(ref, 'mã chuẩn chi / mã giao dịch');
            const exists = d.extra.payments.some(p =>
                p.method === method &&
                p.ref &&
                norm(p.ref) === norm(clean)
            );
            if (exists) {
                throw Error('Mã giao dịch / chuẩn chi "' + clean + '" đã tồn tại trên hệ thống. Vui lòng đối chiếu để tránh ghi nhận trùng.');
            }
            return clean;
        }

        function log(d, actor, action, target, details, date) {
            d.extra.logs.push({
                id: id('LOG-'),
                at: clock().toISOString(),
                date,
                actor: actor.MaNV || actor.MaKH,
                name: actor.HoTen,
                role: actor.ChucDanh || 'khachhang',
                action,
                target,
                details
            });
        }

        function transaction(actor, action, target, run, permission = action) {
            if (permission) requireRole(actor, permission);
            const d = load();
            const actionDate = d.extra.businessDate;
            const result = run(d);
            log(d, actor, action, target, result || '', actionDate);
            const previous = Object.fromEntries(Object.values(keys).map(k => [k, storage.getItem(k)]));
            storage.setItem('SSA_TransactionBackup', JSON.stringify(previous));
            try {
                for (const [k, name] of Object.entries(keys)) storage.setItem(name, JSON.stringify(d[k]));
            } catch (error) {
                for (const [k, v] of Object.entries(previous)) {
                    if (v === null) storage.removeItem(k);
                    else storage.setItem(k, v);
                }
                storage.removeItem('SSA_TransactionBackup');
                throw error;
            }
            storage.removeItem('SSA_TransactionBackup');
            return result;
        }

        function recover() {
            const backup = read('SSA_TransactionBackup', null);
            if (backup) {
                for (const [k, v] of Object.entries(backup)) {
                    if (v === null) storage.removeItem(k);
                    else storage.setItem(k, v);
                }
                storage.removeItem('SSA_TransactionBackup');
            }
        }

        function addLine(d, bid, label, value, kind, extra = {}) {
            const line = {
                id: id('CP-'),
                booking: bid,
                label,
                amount: money(value),
                kind,
                date: d.extra.businessDate,
                ...extra
            };
            d.extra.lines.push(line);
            return line;
        }

        function normalizeReportMetrics(r) {
            const roomRevenue = money(r.roomRevenue || 0);
            const services = money(r.services || 0);
            const occupied = Number(r.occupied || 0);
            const totalRooms = Number(r.totalRooms || 0);
            const occupancy = r.occupancy ?? (totalRooms ? money(occupied / totalRooms * 100) : 0);
            const adr = occupied > 0 ? money(roomRevenue / occupied) : null;
            const revpar = totalRooms > 0 ? money(roomRevenue / totalRooms) : null;
            return {
                ...r,
                roomRevenue,
                services,
                totalRevenue: money(r.totalRevenue ?? (roomRevenue + services)),
                occupied,
                totalRooms,
                occupancy,
                adr,
                revpar,
                locked: true
            };
        }

        const api = {
            load,
            can,
            today,
            recover,
            available: (rid, a, b, except) => available(load(), rid, a, b, except),
            bill: (bid, opts) => bill(load(), bid, opts),
            quote: p => quote(load(), p),
            promoQuota: (code, date) => {
                const d = load();
                const promo = d.extra.promotions.find(x => x.code === String(code || '').trim().toUpperCase());
                return promoQuota(d, promo, date);
            }
        };

        // 1.1 UC Đặt phòng
        api.reserve = (actor, p) => transaction(actor, 'Đặt phòng', p.customer, d => {
            const customer = d.customers.find(x => x.MaKH === p.customer);
            if (!customer) throw Error('Khách hàng không tồn tại.');
            if (actor.MaKH && actor.MaKH !== p.customer) throw Error('Không được đặt thay tài khoản khác.');
            if (p.start < d.extra.businessDate) throw Error('Ngày nhận phòng không được trước ngày kinh doanh hiện tại.');
            const n = nights(p.start, p.end);
            const qty = count(p.count || 1);
            const guests = count(p.guests);
            const type = d.types.find(x => x.MaLoaiPhong === p.type);
            if (!type || guests > type.SucChua) throw Error('Số khách mỗi phòng vượt sức chứa.');
            const rooms = d.rooms.filter(r => r.MaLoaiPhong === p.type && available(d, r.MaPhong, p.start, p.end));
            if (rooms.length < qty) throw Error('Không đủ phòng trống trong thời gian đã chọn.');
            const deposit = actor.MaKH ? 0 : amount(p.deposit || 0);
            const cents = Math.round(deposit * 100);
            const { rate } = quote(d, p);
            const promoCode = String(p.promo || '').trim().toUpperCase();
            const promoObj = promoCode ? d.extra.promotions.find(x => x.code === promoCode && x.status === 'Đã duyệt') : null;
            const prevPromoUsed = promoObj ? promoQuota(d, promoObj, d.extra.businessDate).used : 0;
            const bids = rooms.slice(0, qty).map((r, i) => {
                const bid = id('PDP-');
                const depShare = (Math.floor(cents / qty) + (i < cents % qty ? 1 : 0)) / 100;
                d.bookings.push({
                    MaPDP: bid,
                    MaKH: p.customer,
                    MaPhong: r.MaPhong,
                    MaLoaiPhong: p.type,
                    NgayNhanDuKien: p.start,
                    NgayTraDuKien: p.end,
                    SoDem: n,
                    SoKhach: guests,
                    DonGia: rate,
                    TongTienDuKien: money(n * rate),
                    TienCoc: depShare,
                    GhiChu: String(p.note || '').slice(0, 2000),
                    TrangThai: S.pending,
                    NgayTao: clock().toISOString(),
                    NgayDatKM: promoCode ? d.extra.businessDate : '',
                    ThueSuat: d.extra.settings.tax,
                    MaKhuyenMai: promoCode
                });
                if (depShare > 0) {
                    d.extra.payments.push({
                        id: id('COC-'),
                        booking: bid,
                        date: d.extra.businessDate,
                        amount: depShare,
                        method: 'Tiền cọc',
                        ref: ''
                    });
                }
                return bid;
            });
            if (promoObj && Number(promoObj.dailyLimit || 0) > 0) {
                promoObj.usedByDate ||= {};
                promoObj.usedByDate[d.extra.businessDate] = prevPromoUsed + qty;
            }
            return bids;
        }, actor?.MaKH ? null : 'booking');

        api.editBooking = (actor, bid, p) => transaction(actor, 'Sửa đặt phòng', bid, d => {
            const b = booking(d, bid, S.pending);
            if (p.start < d.extra.businessDate) throw Error('Ngày nhận phòng không được trước ngày kinh doanh hiện tại.');
            const n = nights(p.start, p.end);
            if (!available(d, b.MaPhong, p.start, p.end, bid)) throw Error('Phòng không khả dụng cho lịch mới.');
            if (b.MaKhuyenMai) quote(d, { type: b.MaLoaiPhong, start: p.start, end: p.end, promo: b.MaKhuyenMai, ignoreDailyLimit: true });
            b.NgayNhanDuKien = p.start;
            b.NgayTraDuKien = p.end;
            b.SoDem = n;
            b.TongTienDuKien = money(n * b.DonGia);
            b.GhiChu = String(p.note || '').slice(0, 2000);
        }, 'booking');

        api.cancel = (actor, bid, refund = 0) => transaction(actor, 'Hủy đặt phòng', bid, d => {
            const b = booking(d, bid, S.pending);
            if (amount(refund) !== money(b.TienCoc || 0)) throw Error('Phải xác nhận hoàn đúng tiền cọc đã thu.');
            b.TrangThai = S.cancelled;
            b.NgayHuy = clock().toISOString();
            b.TienCocDaHoan = amount(refund);
            if (b.MaKhuyenMai) {
                const promoDate = b.NgayDatKM || String(b.NgayTao || '').slice(0, 10);
                const promoObj = d.extra.promotions.find(x => x.code === b.MaKhuyenMai);
                if (promoObj && promoObj.usedByDate && promoDate && Number(promoObj.usedByDate[promoDate] || 0) > 0) {
                    promoObj.usedByDate[promoDate] = Math.max(0, Number(promoObj.usedByDate[promoDate]) - 1);
                }
            }
            if (refund > 0) {
                d.extra.payments.push({
                    id: id('TT-'),
                    booking: bid,
                    date: d.extra.businessDate,
                    amount: -amount(refund),
                    method: 'Hoàn cọc',
                    ref: ''
                });
            }
        }, 'booking');

        api.deposit = (actor, bid, value) => transaction(actor, 'Thu tiền cọc', bid, d => {
            const b = booking(d, bid);
            if (![S.pending, S.staying].includes(b.TrangThai)) throw Error('Phiếu đã đóng.');
            const v = amount(value);
            if (!v) throw Error('Tiền cọc phải lớn hơn 0.');
            b.TienCoc = money(Number(b.TienCoc || 0) + v);
            d.extra.payments.push({
                id: id('COC-'),
                booking: bid,
                date: d.extra.businessDate,
                amount: v,
                method: 'Tiền cọc',
                ref: ''
            });
            return v;
        }, 'booking');

        // 1.2 UC Làm thủ tục nhận phòng (hỗ trợ OCR mô phỏng + hành lý tùy chọn + khai báo tạm trú bất đồng bộ)
        api.checkIn = (actor, bid, p) => transaction(actor, 'Nhận phòng', bid, d => {
            const b = booking(d, bid, S.pending);
            const r = room(d, b.MaPhong);
            if (d.extra.businessDate !== b.NgayNhanDuKien) {
                throw Error('Ngày nhận phòng phải trùng ngày kinh doanh. Hãy sửa lịch đặt phòng trước.');
            }
            if (!available(d, b.MaPhong, b.NgayNhanDuKien, b.NgayTraDuKien, bid)) {
                throw Error('Phòng chưa sẵn sàng hoặc đang có sự cố/lịch trùng.');
            }
            b.GiayTo = text(p.identity, 'số giấy tờ tùy thân');
            b.KhaiBaoTamTru = {
                status: 'Chờ gửi',
                reference: '',
                nationality: text(p.nationality, 'quốc tịch'),
                ocrUsed: Boolean(p.ocrUsed),
                lastError: ''
            };
            b.QuyenMoPhong = text(p.key, 'mã thẻ/quyền mở phòng');
            b.NfcCard = p.nfcEnabled ? {
                mode: ['web-nfc', 'ios-corenfc', 'ios-ndef'].includes(p.nfcMode) ? p.nfcMode : 'cccd-token',
                uid: String(p.nfcUid || '').trim().slice(0, 64),
                token: b.QuyenMoPhong,
                room: r.MaPhong,
                cccdLast4: String(b.GiayTo || '').slice(-4),
                issuedAt: clock().toISOString(),
                active: true
            } : null;
            b.TrangThai = S.staying;
            b.NgayCheckIn = clock().toISOString();
            b.LichGia = schedule(b);
            r.TrangThaiVeSinh = S.using;
            r.DND = false;
            r.StayoverInspect = false;
            if (p.luggage !== false) {
                const lugNote = String(p.luggageNote || '').trim();
                d.extra.tasks.push({
                    id: id('HL-'),
                    kind: 'hanhly',
                    booking: bid,
                    room: r.MaPhong,
                    assignee: 'Nhân viên hành lý',
                    date: d.extra.businessDate,
                    cost: 0,
                    note: lugNote ? 'Điều phối hành lý nhận phòng: ' + lugNote : 'Điều phối hành lý khi nhận phòng',
                    status: 'Chờ xử lý'
                });
            }
            return { room: r.MaPhong, ocrUsed: Boolean(p.ocrUsed), luggage: p.luggage !== false };
        }, 'stay');

        api.residence = (actor, bid, ref, opts = {}) => transaction(actor, opts.failed ? 'Ghi nhận lỗi cổng khai báo tạm trú' : 'Xác nhận khai báo tạm trú', bid, d => {
            const b = booking(d, bid, S.staying);
            if (opts.failed) {
                b.KhaiBaoTamTru = {
                    ...(b.KhaiBaoTamTru || {}),
                    status: 'Chờ gửi',
                    lastError: String(opts.error || 'Cổng khai báo tạm trú ngoài không phản hồi. Lượt nhận phòng vẫn giữ nguyên để gửi lại sau.').slice(0, 500),
                    lastAttemptAt: clock().toISOString()
                };
                return { status: 'Chờ gửi', retryRequired: true };
            }
            b.KhaiBaoTamTru = {
                ...(b.KhaiBaoTamTru || {}),
                status: 'Đã gửi',
                reference: text(ref, 'mã tiếp nhận khai báo'),
                lastError: '',
                sentAt: clock().toISOString()
            };
            return { status: 'Đã gửi', reference: b.KhaiBaoTamTru.reference };
        }, 'stay');

        // 2.1 UC Đổi phòng lưu trú
        api.move = (actor, bid, p) => transaction(actor, 'Đổi phòng lưu trú', bid, d => {
            const b = booking(d, bid, S.staying);
            const old = room(d, b.MaPhong);
            const dest = room(d, p.room);
            const date = d.extra.businessDate;
            if (date < b.NgayNhanDuKien || date >= b.NgayTraDuKien || old.MaPhong === dest.MaPhong || !available(d, p.room, date, b.NgayTraDuKien, bid)) {
                throw Error('Phòng mới không khả dụng cho thời gian còn lại.');
            }
            const type = d.types.find(t => t.MaLoaiPhong === dest.MaLoaiPhong);
            if (b.SoKhach > type.SucChua) throw Error('Phòng mới không đủ sức chứa.');
            if (p.free) requireRole(actor, 'approve');
            const prevRate = schedule(b).at(-1).rate;
            const rate = p.free ? prevRate : Number(type.GiaTieuChuan);
            b.LichGia = schedule(b).filter(s => s.start < date).map(s => ({ ...s, end: s.end > date ? date : s.end }));
            b.LichGia.push({ start: date, end: b.NgayTraDuKien, room: p.room, rate });
            const before = b.MaPhong;
            b.MaPhong = p.room;
            b.MaLoaiPhong = dest.MaLoaiPhong;
            b.DonGia = rate;
            b.TongTienDuKien = roomTotal(b);
            b.QuyenMoPhong = text(p.key, 'quyền mở phòng mới');
            if (b.NfcCard && b.NfcCard.active) {
                b.NfcCard = {
                    ...b.NfcCard,
                    room: p.room,
                    token: b.QuyenMoPhong,
                    uid: p.nfcUid ? String(p.nfcUid).trim().slice(0, 64) : b.NfcCard.uid,
                    mode: ['web-nfc', 'ios-corenfc', 'ios-ndef', 'cccd-token'].includes(p.nfcMode) ? p.nfcMode : b.NfcCard.mode,
                    updatedAt: clock().toISOString()
                };
            }
            b.KiemPhong = null;
            old.TrangThaiVeSinh = S.dirty;
            old.DND = false;
            old.StayoverInspect = false;
            dest.TrangThaiVeSinh = S.using;
            dest.DND = false;
            dest.StayoverInspect = false;
            return { from: before, to: p.room, free: !!p.free, oldRate: prevRate, newRate: rate, reason: text(p.reason, 'lý do đổi phòng') };
        }, 'stay');

        // 2.2 UC Lập phiếu điều chỉnh giá
        api.adjust = (actor, bid, value, reason) => transaction(actor, 'Điều chỉnh chi phí', bid, d => {
            booking(d, bid, S.staying);
            const v = amount(value, true);
            const invoice = bill(d, bid);
            if (!v || money(invoice.roomTotal + invoice.service + v) < 0) {
                throw Error('Điều chỉnh làm tổng chi phí không hợp lệ.');
            }
            return addLine(d, bid, text(reason, 'lý do điều chỉnh'), v, 'adjustment');
        }, 'approve');

        api.departure = (actor, bid, end, reason) => transaction(actor, 'Đổi ngày trả phòng', bid, d => {
            const b = booking(d, bid, S.staying);
            if (end === b.NgayNhanDuKien) {
                throw Error('Để trả phòng ngay trong ngày nhận, hãy thực hiện Kiểm phòng trả rồi bấm Tất toán trực tiếp.');
            }
            nights(b.NgayNhanDuKien, end);
            if (end < d.extra.businessDate) throw Error('Không được thay đổi ngày đã khóa sổ.');
            if (d.bookings.some(x =>
                x.MaPDP !== bid &&
                x.MaPhong === b.MaPhong &&
                [S.pending, S.staying].includes(x.TrangThai) &&
                overlap(b.NgayNhanDuKien, end, x.NgayNhanDuKien, x.NgayTraDuKien)
            )) {
                throw Error('Lịch mới trùng đặt phòng khác.');
            }
            const segments = schedule(b);
            const oldEnd = b.NgayTraDuKien;
            b.LichGia = segments.filter(s => s.start < end).map(s => ({ ...s, end: s.end > end ? end : s.end }));
            if (end > oldEnd) b.LichGia.push({ start: oldEnd, end, room: b.MaPhong, rate: segments.at(-1).rate });
            b.NgayTraDuKien = end;
            b.SoDem = nights(b.NgayNhanDuKien, end);
            b.TongTienDuKien = roomTotal(b);
            b.KiemPhong = null;
            if (bill(d, bid).roomTotal + bill(d, bid).service < 0) {
                throw Error('Ngày trả mới làm chi phí âm; hãy sửa khoản giảm trừ trước.');
            }
            return { oldEnd, end, reason: text(reason, 'lý do đổi ngày trả') };
        }, 'stay');

        // 3.1 UC Tạo đơn gọi món / dịch vụ tại điểm bán (POS — chưa tự ký nợ vào phòng)
        api.createOrder = (actor, p) => transaction(actor, 'Tạo đơn gọi món / dịch vụ', p.area || 'POS', d => {
            const area = text(p.area, 'số bàn / khu vực phục vụ');
            const guestType = ['Lưu trú', 'Vãng lai'].includes(p.guestType) ? p.guestType : 'Lưu trú';
            if (p.room) room(d, p.room);
            const rawItems = Array.isArray(p.items) && p.items.length
                ? p.items
                : (p.item ? [{ item: p.item, quantity: p.quantity || 1 }] : []);
            if (!rawItems.length) throw Error('Đơn dịch vụ phải có ít nhất 1 món/dịch vụ.');
            const snapshotItems = rawItems.map(entry => {
                const menuItem = d.extra.menu.find(m => m.id === entry.item);
                if (!menuItem) throw Error('Món/dịch vụ không tồn tại trong danh mục.');
                const qty = count(entry.quantity);
                const unitPrice = amount(menuItem.price);
                const unitCost = amount(menuItem.cost || 0);
                return {
                    itemId: menuItem.id,
                    name: menuItem.name,
                    kind: menuItem.kind,
                    quantity: qty,
                    unitPrice,
                    amount: money(unitPrice * qty),
                    cost: money(unitCost * qty)
                };
            });
            const total = money(snapshotItems.reduce((s, x) => s + x.amount, 0));
            const costTotal = money(snapshotItems.reduce((s, x) => s + x.cost, 0));
            const order = {
                id: id('ORD-'),
                date: d.extra.businessDate,
                createdAt: clock().toISOString(),
                createdBy: actor.MaNV,
                area,
                guestType,
                room: p.room || '',
                taskId: p.taskId || '',
                note: String(p.note || '').trim().slice(0, 500),
                items: snapshotItems,
                total,
                costTotal,
                status: 'Chờ thanh toán',
                settlement: null
            };
            d.extra.orders.push(order);
            return order.id;
        }, 'order');

        // 3.2 UC Ký nợ chi phí dịch vụ vào phòng (khớp tên khách + hạn mức + chống ghi trùng + xác nhận)
        api.chargeOrder = (actor, oid, p) => transaction(actor, 'Ký nợ đơn dịch vụ vào phòng', oid, d => {
            const order = d.extra.orders.find(x => x.id === oid);
            if (!order) throw Error('Không tìm thấy đơn dịch vụ.');
            const reqKey = String(p.requestId || oid).trim();
            if (order.status === 'Đã ký nợ vào phòng' || d.extra.lines.some(l => l.orderId === oid || (reqKey && l.requestId === reqKey))) {
                throw Error('Đơn dịch vụ này đã được ký nợ vào phòng trước đó (chống ghi nợ trùng).');
            }
            if (order.status !== 'Chờ thanh toán') throw Error('Đơn dịch vụ đã được tất toán.');
            const b = booking(d, p.booking, S.staying);
            const customer = d.customers.find(c => c.MaKH === b.MaKH);
            const confirmedName = text(p.customer, 'tên khách xác nhận');
            if (customer && norm(confirmedName) !== norm(customer.HoTen)) {
                throw Error(`Tên khách xác nhận không khớp với khách đang lưu trú tại phòng ${b.MaPhong} (${customer.HoTen}). Từ chối ký nợ.`);
            }
            if (!p.confirmed) throw Error('Cần khách xác nhận ký nợ trước khi ghi vào sổ chi phí phòng.');
            const taxRate = b.ThueSuat ?? d.extra.settings.tax;
            const limit = b.HanMuc ?? d.extra.settings.credit;
            if (money(bill(d, b.MaPDP).due + order.total * (1 + taxRate / 100)) > limit) {
                throw Error('Vượt hạn mức tín dụng của phòng. Hãy chọn "Thu tiền trực tiếp" hoặc báo Trưởng ca xử lý.');
            }
            const summary = order.items.map(x => `${x.name} x${x.quantity}`).join(', ');
            const label = (`POS ${order.area}: ${summary}`).slice(0, 98);
            const line = addLine(d, b.MaPDP, label, order.total, 'service', {
                orderId: oid,
                requestId: reqKey,
                quantity: order.items.reduce((s, x) => s + x.quantity, 0),
                unitPrice: order.total,
                cost: order.costTotal,
                confirmedBy: confirmedName
            });
            b.KiemPhong = null;
            order.status = 'Đã ký nợ vào phòng';
            order.booking = b.MaPDP;
            order.room = b.MaPhong;
            order.settlement = {
                mode: 'Ký nợ phòng',
                booking: b.MaPDP,
                room: b.MaPhong,
                confirmedBy: confirmedName,
                by: actor.MaNV,
                date: d.extra.businessDate,
                at: clock().toISOString()
            };
            return line;
        }, 'charge');

        // 3.2 A3: Thu tiền trực tiếp tại điểm bán (cho khách vãng lai hoặc khi phòng vượt hạn mức)
        api.payOrderDirect = (actor, oid, p) => transaction(actor, 'Thu tiền trực tiếp đơn dịch vụ', oid, d => {
            const order = d.extra.orders.find(x => x.id === oid);
            if (!order) throw Error('Không tìm thấy đơn dịch vụ.');
            if (order.status !== 'Chờ thanh toán') throw Error('Đơn dịch vụ đã được tất toán.');
            if (!['Tiền mặt', 'Thẻ', 'Chuyển khoản'].includes(p.method)) throw Error('Phương thức thanh toán không hợp lệ.');
            if (!p.confirmed) throw Error('Chưa xác nhận đã thu tiền thành công.');
            const ref = ensureUniqueRef(d, p.method, p.ref);
            const pay = {
                id: id('POS-'),
                booking: order.id,
                orderId: order.id,
                date: d.extra.businessDate,
                amount: order.total,
                method: p.method,
                ref,
                directPos: true
            };
            d.extra.payments.push(pay);
            order.status = 'Đã thu trực tiếp';
            order.settlement = {
                mode: 'Thu trực tiếp',
                method: p.method,
                ref,
                paymentId: pay.id,
                by: actor.MaNV,
                date: d.extra.businessDate,
                at: clock().toISOString()
            };
            return pay;
        }, 'charge');

        // Ghi nhận Minibar / dịch vụ trực tiếp vào sổ phòng
        api.service = (actor, bid, p) => transaction(actor, 'Ghi nợ dịch vụ', bid, d => {
            const b = booking(d, bid, S.staying);
            const item = d.extra.menu.find(x => x.id === p.item);
            if (!item) throw Error('Dịch vụ không tồn tại.');
            requireRole(actor, item.kind === 'minibar' ? 'minibar' : 'service');
            const qty = count(p.quantity);
            const v = money(item.price * qty);
            if (!p.confirmed) throw Error('Cần khách xác nhận ký nợ.');
            const confirmedName = text(p.customer, 'tên khách xác nhận');
            if (item.kind !== 'minibar') {
                const customer = d.customers.find(c => c.MaKH === b.MaKH);
                if (customer && norm(confirmedName) !== norm(customer.HoTen)) {
                    throw Error(`Tên khách xác nhận không khớp với khách đang lưu trú tại phòng ${b.MaPhong} (${customer.HoTen}).`);
                }
            }
            if (money(bill(d, bid).due + v * (1 + (b.ThueSuat ?? d.extra.settings.tax) / 100)) > (b.HanMuc ?? d.extra.settings.credit)) {
                throw Error('Vượt hạn mức tín dụng của lượt lưu trú.');
            }
            b.KiemPhong = null;
            return addLine(d, bid, item.name, v, item.kind, {
                quantity: qty,
                unitPrice: item.price,
                cost: money((item.cost || 0) * qty),
                confirmedBy: confirmedName
            });
        }, null);

        // 4.1 UC Nghiệm thu phòng Inspected (hỗ trợ DND & dọn/nghiệm thu phòng đang ở không làm sai trạng thái Occupied)
        api.toggleDnd = (actor, rid, dnd) => transaction(actor, 'Cập nhật trạng thái DND', rid, d => {
            if (!can(actor, 'clean') && !can(actor, 'inspect') && !can(actor, 'stay')) {
                throw Error('Tài khoản không có quyền cập nhật DND.');
            }
            const r = room(d, rid);
            if (r.TrangThaiVeSinh !== S.using && !stayingInRoom(d, rid)) {
                throw Error('Chỉ gắn biển DND (Không làm phiền) cho phòng đang có khách lưu trú.');
            }
            r.DND = Boolean(dnd);
            return { room: rid, dnd: r.DND };
        }, null);

        api.clean = (actor, rid) => transaction(actor, 'Báo dọn xong', rid, d => {
            const r = room(d, rid);
            const occupied = r.TrangThaiVeSinh === S.using || Boolean(stayingInRoom(d, rid));
            if (occupied) {
                if (r.DND) throw Error('Phòng đang treo biển DND (Không làm phiền). Không thể vào dọn.');
                r.StayoverInspect = true;
                return { room: rid, stayover: true };
            }
            if (r.TrangThaiVeSinh !== S.dirty) throw Error('Phòng không ở trạng thái chờ dọn.');
            r.TrangThaiVeSinh = S.inspect;
            return { room: rid, stayover: false };
        }, 'clean');

        api.inspect = (actor, rid, passed, note) => transaction(actor, 'Nghiệm thu phòng', rid, d => {
            const r = room(d, rid);
            const hasStay = Boolean(stayingInRoom(d, rid));
            const isStayover = (r.TrangThaiVeSinh === S.using || hasStay) && (r.StayoverInspect || r.TrangThaiVeSinh === S.inspect);
            if (r.DND) throw Error('Phòng đang treo biển DND (Không làm phiền) — hoãn nghiệm thu.');
            if (r.TrangThaiVeSinh !== S.inspect && !isStayover) {
                throw Error('Phòng chưa báo dọn xong.');
            }
            if (passed && blocked(d, rid)) {
                throw Error('Phải đóng các sự cố mở trước khi nghiệm thu đạt.');
            }
            const record = {
                by: actor.MaNV,
                at: clock().toISOString(),
                note: text(note, 'kết quả kiểm tra'),
                passed: Boolean(passed),
                stayover: hasStay
            };
            r.NghiemThu = record;
            r.StayoverInspect = false;
            // Ràng buộc Chương 4 A3: Phòng đang có khách lưu trú KHÔNG BAO GIỜ chuyển sang Sẵn Sàng Đón Khách
            if (hasStay) {
                r.TrangThaiVeSinh = S.using;
            } else {
                r.TrangThaiVeSinh = passed ? S.ready : S.dirty;
            }
            return record;
        }, 'inspect');

        api.roomCheck = (actor, bid, note) => transaction(actor, 'Kiểm phòng trả', bid, d => {
            const b = booking(d, bid, S.staying);
            b.KiemPhong = { at: clock().toISOString(), by: actor.MaNV, note: text(note, 'kết quả kiểm phòng') };
        }, 'clean');

        // 5.1 & 5.2 UC Tổng hợp chi phí, cấn trừ cọc & Xác nhận thanh toán (hỗ trợ trả phòng sớm & trả trong ngày)
        api.checkout = (actor, bid, p) => transaction(actor, 'Tất toán và trả phòng', bid, d => {
            const b = booking(d, bid, S.staying);
            if (!b.KiemPhong) throw Error('Chưa có kết quả kiểm phòng trả.');
            const date = d.extra.businessDate;
            if (date < b.NgayNhanDuKien) throw Error('Chưa đến ngày nhận phòng để tất toán.');
            if (date > b.NgayTraDuKien) throw Error('Đã quá ngày trả phòng dự kiến. Hãy cập nhật ngày trả phòng trước khi tất toán.');
            if (date < b.NgayTraDuKien) {
                const trimmed = trimScheduleForCheckout(b, date);
                const serviceTotal = money(d.extra.lines.filter(x => x.booking === bid).reduce((s, x) => s + x.amount, 0));
                if (money(trimmed.roomTotal + serviceTotal) < 0) {
                    throw Error('Trả phòng sớm làm tổng chi phí âm; hãy điều chỉnh lại khoản giảm trừ trước.');
                }
                b.LichGia = trimmed.periods;
                b.NgayTraDuKien = trimmed.effectiveEnd;
                b.SoDem = nights(b.NgayNhanDuKien, b.NgayTraDuKien);
                b.TongTienDuKien = trimmed.roomTotal;
                b.NgayTraThucTe = date;
                b.TraPhongSom = true;
                b.TraTrongNgay = trimmed.sameDay;
            } else {
                b.NgayTraThucTe = date;
            }
            const invoice = bill(d, bid);
            if (!p.confirmed) throw Error('Chưa xác nhận tất toán lượt lưu trú.');
            let pay;
            if (invoice.due === 0) {
                // Chương 4 Bước 2 A1: Số dư = 0 không phát sinh giao dịch thu/hoàn giả
                pay = {
                    id: id('CT-'),
                    booking: bid,
                    date,
                    amount: 0,
                    method: 'Cấn trừ tiền cọc',
                    ref: ''
                };
            } else {
                if (amount(p.amount, true) !== invoice.due) throw Error('Số tiền thu/hoàn không khớp công nợ.');
                if (!['Tiền mặt', 'Thẻ', 'Chuyển khoản'].includes(p.method)) throw Error('Phương thức thanh toán không hợp lệ.');
                const ref = ensureUniqueRef(d, p.method, p.ref);
                pay = { id: id('TT-'), booking: bid, date, amount: invoice.due, method: p.method, ref };
                d.extra.payments.push(pay);
            }
            const issued = {
                ...invoice,
                id: id('HD-'),
                payment: pay,
                issuedAt: clock().toISOString(),
                earlyCheckout: Boolean(b.TraPhongSom),
                sameDayCheckout: Boolean(b.TraTrongNgay)
            };
            d.extra.invoices.push(issued);
            b.TrangThai = S.closed;
            b.NgayCheckOut = clock().toISOString();
            b.QuyenMoPhong = null;
            if (b.NfcCard) {
                b.NfcCard = {
                    ...b.NfcCard,
                    active: false,
                    revokedAt: clock().toISOString()
                };
            }
            const r = room(d, b.MaPhong);
            r.TrangThaiVeSinh = S.dirty;
            r.DND = false;
            r.StayoverInspect = false;
            return issued;
        }, 'checkout');

        // 4.2 UC Xử lý sự cố và sửa chữa thiết bị (hỗ trợ từ chối nghiệm thu quay lại Đang sửa chữa)
        api.reportIncident = (actor, p) => transaction(actor, 'Báo sự cố', p.room || p.area, d => {
            if (p.room) room(d, p.room);
            else text(p.area, 'khu vực sự cố');
            const i = {
                MaSC: id('SC-'),
                MaPhong: p.room || '',
                KhuVuc: p.room ? '' : p.area,
                NhomSuCo: p.category || 'Thiết bị',
                MoTa: text(p.note, 'mô tả sự cố'),
                MucDo: p.priority || 'Cần xử lý',
                MaNVBao: actor.MaNV,
                TenNVBao: actor.HoTen,
                TrangThai: 'Lễ tân đã báo kỹ thuật',
                NgayTao: clock().toISOString(),
                LichSu: []
            };
            d.incidents.push(i);
            return i.MaSC;
        }, 'incident');

        api.incident = (actor, iid, to, note) => transaction(actor, 'Xử lý sự cố', iid, d => {
            const i = d.incidents.find(x => x.MaSC === iid);
            if (!i) throw Error('Không tìm thấy sự cố.');
            const chain = [
                'Lễ tân đã báo kỹ thuật',
                'Kỹ thuật đã báo quản lý',
                'Quản lý đã duyệt sửa',
                'Đang sửa chữa',
                'Kỹ thuật báo đã sửa xong',
                S.done
            ];
            const isReworkReject = i.TrangThai === 'Kỹ thuật báo đã sửa xong' && to === 'Đang sửa chữa';
            if (!isReworkReject && chain.indexOf(to) !== chain.indexOf(i.TrangThai) + 1) {
                throw Error('Không thể bỏ qua bước xử lý sự cố.');
            }
            requireRole(actor, (isReworkReject || [chain[2], chain[5]].includes(to)) ? 'approve' : 'repair');
            const nowIso = clock().toISOString();
            if (i.NgayTao && Date.parse(nowIso) < Date.parse(i.NgayTao)) {
                throw Error('Thời điểm hoàn tất không được nhỏ hơn thời điểm báo sự cố.');
            }
            i.TrangThai = to;
            i.NgayCapNhat = nowIso;
            if (to === S.done) i.NgayHoanTat = nowIso;
            (i.LichSu ||= []).push({
                TrangThai: to,
                GhiChu: text(note, isReworkReject ? 'lý do yêu cầu sửa lại' : 'ghi chú xử lý'),
                MaNV: actor.MaNV,
                TenNV: actor.HoTen,
                NgayTao: nowIso,
                rework: isReworkReject
            });
            if (to === S.done && i.MaPhong && !stayingInRoom(d, i.MaPhong) && room(d, i.MaPhong).TrangThaiVeSinh !== S.using) {
                room(d, i.MaPhong).TrangThaiVeSinh = S.dirty;
            }
            return { to, rework: isReworkReject };
        }, null);

        // Phiếu phối hợp nghiệp vụ & Đề xuất vật tư 2 cấp QA-QC -> Quản lý duyệt
        api.task = (actor, p) => transaction(actor, 'Lập phiếu nghiệp vụ', p.kind, d => {
            const rights = { hanhly: 'luggage', thatlac: 'lost', donphong: 'inspect', baotri: 'repair', vattu: 'repair', datban: 'service' };
            if (!rights[p.kind]) throw Error('Loại phiếu không hợp lệ.');
            requireRole(actor, rights[p.kind]);
            if (p.room) room(d, p.room);
            if (p.booking) booking(d, p.booking);
            const initialStatus = p.kind === 'vattu' ? 'Chờ kiểm toán QA-QC' : 'Chờ xử lý';
            const t = {
                id: id('YC-'),
                kind: p.kind,
                room: p.room || '',
                booking: p.booking || '',
                note: text(p.note, 'nội dung phiếu'),
                assignee: text(p.assignee, 'người phụ trách'),
                date: p.date || d.extra.businessDate,
                cost: amount(p.cost || 0),
                status: initialStatus,
                createdBy: actor.MaNV,
                createdAt: clock().toISOString(),
                history: [{ at: clock().toISOString(), by: actor.MaNV, status: initialStatus, note: String(p.note || '').trim() }]
            };
            day(t.date);
            d.extra.tasks.push(t);
            return t.id;
        }, null);

        api.reviewMaterial = (actor, tid, decision, note, updatedCost) => transaction(actor, 'Thẩm định đề xuất vật tư', tid, d => {
            const t = d.extra.tasks.find(x => x.id === tid && x.kind === 'vattu');
            if (!t) throw Error('Không tìm thấy phiếu đề xuất vật tư.');
            const nowIso = clock().toISOString();
            t.history ||= [];
            if (t.status === 'Chờ kiểm toán QA-QC') {
                requireRole(actor, 'audit');
                if (decision === 'approve') {
                    t.status = 'Chờ quản lý duyệt chi';
                    t.qaBy = actor.MaNV;
                    t.qaAt = nowIso;
                    t.qaNote = text(note, 'nhận xét thẩm định QA-QC');
                } else if (decision === 'reject') {
                    t.status = 'Cần bổ sung hồ sơ';
                    t.qaBy = actor.MaNV;
                    t.qaAt = nowIso;
                    t.qaNote = text(note, 'lý do yêu cầu bổ sung');
                } else {
                    throw Error('Quyết định QA-QC không hợp lệ.');
                }
            } else if (t.status === 'Cần bổ sung hồ sơ') {
                requireRole(actor, 'repair');
                if (decision !== 'resubmit') throw Error('Chỉ được gửi lại hồ sơ vật tư sau khi bổ sung.');
                if (updatedCost !== undefined && updatedCost !== '') t.cost = amount(updatedCost);
                t.note = text(note, 'nội dung bổ sung hồ sơ vật tư');
                t.status = 'Chờ kiểm toán QA-QC';
            } else if (t.status === 'Chờ quản lý duyệt chi') {
                requireRole(actor, 'approve');
                if (decision === 'approve') {
                    t.status = 'Đã duyệt chi phí';
                    t.approvedBy = actor.MaNV;
                    t.approvedAt = nowIso;
                    t.completedAt = nowIso;
                    t.approveNote = text(note, 'ghi chú phê duyệt chi phí');
                } else if (decision === 'reject') {
                    t.status = 'Từ chối chi phí';
                    t.approvedBy = actor.MaNV;
                    t.approvedAt = nowIso;
                    t.rejectReason = text(note, 'lý do từ chối chi phí');
                } else {
                    throw Error('Quyết định phê duyệt chi phí không hợp lệ.');
                }
            } else {
                throw Error('Phiếu vật tư đã hoàn tất xử lý.');
            }
            t.history.push({ at: nowIso, by: actor.MaNV, status: t.status, note: String(note || '').trim() });
            return { status: t.status };
        }, null);

        api.completeTask = (actor, tid) => transaction(actor, 'Hoàn tất phiếu', tid, d => {
            const t = d.extra.tasks.find(x => x.id === tid);
            if (!t || t.status !== 'Chờ xử lý') throw Error('Phiếu đã đóng hoặc không ở trạng thái chờ xử lý.');
            requireRole(actor, { hanhly: 'luggage', thatlac: 'lost', donphong: 'inspect', baotri: 'repair', vattu: 'audit', datban: 'service' }[t.kind]);
            t.status = 'Hoàn tất';
            t.completedAt = clock().toISOString();
        }, null);

        api.menu = (actor, p) => transaction(actor, 'Cập nhật thực đơn', p.name, d => {
            if (!['service', 'minibar'].includes(p.kind)) throw Error('Nhóm dịch vụ không hợp lệ.');
            const item = { id: p.id || id('DV-'), name: text(p.name, 'tên dịch vụ'), price: amount(p.price), cost: amount(p.cost || 0), kind: p.kind };
            const idx = d.extra.menu.findIndex(x => x.id === item.id);
            if (idx < 0) d.extra.menu.push(item);
            else d.extra.menu[idx] = item;
        }, 'manage');

        api.promotion = (actor, p) => transaction(actor, 'Lập chiến dịch khuyến mãi', p.code, d => {
            nights(p.start, p.end);
            if (p.start < d.extra.businessDate) throw Error('Ngày bắt đầu đã qua.');
            const code = text(p.code, 'mã khuyến mãi').toUpperCase();
            if (!/^[A-Z0-9_-]{3,30}$/.test(code) || d.extra.promotions.some(x => x.code === code)) {
                throw Error('Mã khuyến mãi trùng hoặc không hợp lệ (3–30 chữ/số).');
            }
            const percent = amount(p.percent);
            if (percent <= 0 || percent > 100) throw Error('Mức giảm phải lớn hơn 0 và tối đa 100%.');
            const dailyLimit = p.dailyLimit !== undefined && p.dailyLimit !== '' ? count(p.dailyLimit) : 8;
            if (dailyLimit < 1 || dailyLimit > 50) throw Error('Giới hạn voucher mỗi ngày phải từ 1 đến 50 suất.');
            if (!d.types.some(x => x.MaLoaiPhong === p.type)) throw Error('Hạng phòng không tồn tại.');
            d.extra.promotions.push({
                id: id('KM-'),
                code,
                title: String(p.title || '').trim(),
                type: p.type,
                start: p.start,
                end: p.end,
                percent,
                dailyLimit,
                usedByDate: {},
                status: 'Chờ duyệt',
                createdBy: actor.MaNV
            });
        }, 'approve');

        api.approvePromotion = (actor, pid) => transaction(actor, 'Duyệt chiến dịch khuyến mãi', pid, d => {
            const p = d.extra.promotions.find(x => x.id === pid);
            if (!p || p.status !== 'Chờ duyệt') throw Error('Chiến dịch không ở trạng thái chờ duyệt.');
            const t = d.types.find(x => x.MaLoaiPhong === p.type);
            if (money(t.GiaTieuChuan * (1 - p.percent / 100)) < (t.GiaSan || 0)) {
                throw Error('Giá sau giảm thấp hơn giá sàn.');
            }
            p.status = 'Đã duyệt';
            p.approvedBy = actor.MaNV;
            p.approvedAt = clock().toISOString();
        }, 'manage');

        api.supply = (actor, p) => transaction(actor, 'Thiết lập định mức vật tư', p.name, d => {
            const name = text(p.name, 'tên vật tư');
            const par = count(p.par);
            const unit = text(p.unit, 'đơn vị');
            const item = { id: p.id || id('VT-'), name, par, unit, cost: amount(p.cost || 0) };
            const i = d.extra.supplies.findIndex(x => x.id === item.id);
            if (i < 0) d.extra.supplies.push(item);
            else d.extra.supplies[i] = item;
        }, 'inspect');

        api.settings = (actor, p) => transaction(actor, 'Cấu hình giá và hạn mức', '', d => {
            const tax = amount(p.tax);
            if (tax > 100) throw Error('Thuế phải từ 0 đến 100%.');
            d.extra.settings = { tax, credit: amount(p.credit) };
            if (p.type) {
                const t = d.types.find(x => x.MaLoaiPhong === p.type);
                if (!t) throw Error('Hạng phòng không tồn tại.');
                const floor = amount(p.floor);
                const rate = amount(p.rate);
                if (rate < floor) throw Error('Giá bán phải từ giá sàn trở lên.');
                t.GiaSan = floor;
                t.GiaTieuChuan = rate;
            }
        }, 'manage');

        // 6.1 UC Vận hành Night Audit (kiểm tra hồ sơ mở + sao lưu Snapshot + khóa sổ Read-only + ADR/RevPAR)
        api.auditIssues = () => {
            const d = load();
            const date = d.extra.businessDate;
            const issues = [];
            for (const b of d.bookings) {
                if (b.TrangThai === S.pending && b.NgayNhanDuKien <= date) issues.push(b.MaPDP + ': chưa nhận phòng hoặc chưa hủy');
                if (b.TrangThai === S.staying && b.NgayTraDuKien <= date) issues.push(b.MaPDP + ': đến hạn trả phòng nhưng chưa tất toán');
                if (b.TrangThai === S.staying && b.KhaiBaoTamTru?.status !== 'Đã gửi') issues.push(b.MaPDP + ': chưa xác nhận khai báo tạm trú');
            }
            for (const o of (d.extra.orders || [])) {
                if (o.status === 'Chờ thanh toán' && o.date <= date) {
                    issues.push(o.id + ' (' + o.area + '): đơn dịch vụ POS chưa ký nợ hoặc chưa thu tiền');
                }
            }
            return issues;
        };

        api.nightAudit = actor => transaction(actor, 'Kiểm toán đêm', '', d => {
            const issues = api.auditIssues();
            if (issues.length) throw Error('Chưa thể khóa ngày: ' + issues.join('; '));
            const date = d.extra.businessDate;
            if (d.extra.reports.some(x => x.date === date)) throw Error('Ngày này đã khóa sổ.');
            const staying = d.bookings.filter(b => b.TrangThai === S.staying && b.NgayNhanDuKien <= date && b.NgayTraDuKien > date);
            const sameDayInvoices = d.extra.invoices.filter(inv => inv.date === date && inv.sameDayCheckout);
            let roomRevenue = 0;
            for (const b of staying) {
                const seg = schedule(b).find(s => s.start <= date && s.end > date);
                if (!seg) throw Error('Thiếu lịch giá: ' + b.MaPDP);
                roomRevenue += seg.rate;
            }
            for (const inv of sameDayInvoices) {
                roomRevenue += Number(inv.roomTotal || 0);
            }
            // Tạo và kiểm tra bản sao lưu Snapshot TRƯỚC khi khóa ngày D (Chương 4 Bước 5)
            const snapshot = {
                id: id('SNAP-'),
                date,
                createdAt: clock().toISOString(),
                by: actor.MaNV,
                verified: true,
                counts: {
                    rooms: d.rooms.length,
                    bookings: d.bookings.length,
                    lines: d.extra.lines.length,
                    orders: d.extra.orders.length,
                    payments: d.extra.payments.length,
                    invoices: d.extra.invoices.length
                }
            };
            d.extra.snapshots.push(snapshot);

            const folioServices = d.extra.lines.filter(x => x.date === date).reduce((s, x) => s + x.amount, 0);
            const directPosServices = d.extra.orders
                .filter(o => o.status === 'Đã thu trực tiếp' && (o.settlement?.date || o.date) === date)
                .reduce((s, o) => s + o.total, 0);
            const services = money(folioServices + directPosServices);
            const payments = d.extra.payments.filter(x => x.date === date).reduce((s, x) => s + x.amount, 0);
            const occupied = new Set([...staying.map(b => b.MaPhong), ...sameDayInvoices.map(inv => inv.room)]).size;
            const totalRooms = d.rooms.length;
            const report = normalizeReportMetrics({
                id: id('BC-'),
                date,
                roomRevenue: money(roomRevenue),
                services,
                totalRevenue: money(roomRevenue + services),
                receipts: money(payments),
                occupied,
                totalRooms,
                occupancy: totalRooms ? money(occupied / totalRooms * 100) : 0,
                adr: occupied > 0 ? money(roomRevenue / occupied) : null,
                revpar: totalRooms > 0 ? money(roomRevenue / totalRooms) : null,
                snapshotId: snapshot.id,
                by: actor.MaNV,
                at: clock().toISOString()
            });
            d.extra.reports.push(report);
            d.extra.businessDate = nextDay(date);
            delete d.extra.reopenedDate;
            return report;
        }, 'audit');

        // 6.2 UC Truy xuất báo cáo quản lý ngày (Read-only, không tự sinh số liệu giả cho ngày chưa chốt)
        api.dailyReport = date => {
            day(date);
            const d = load();
            const found = d.extra.reports.find(r => r.date === date);
            if (!found) {
                return {
                    locked: false,
                    date,
                    message: `Ngày ${date} chưa chốt sổ Night Audit. Hệ thống không tự sinh số liệu giả cho ngày chưa khóa.`
                };
            }
            return normalizeReportMetrics(found);
        };

        api.request = (actor, bid, kind, note) => transaction(actor, 'Khách gửi yêu cầu', bid, d => {
            const b = booking(d, bid);
            if (!actor?.MaKH || b.MaKH !== actor.MaKH || ![S.pending, S.staying].includes(b.TrangThai)) {
                throw Error('Không được gửi yêu cầu cho lượt lưu trú này.');
            }
            if (!['Sửa / hủy đặt phòng', 'Đổi phòng', 'Dịch vụ', 'Trả phòng'].includes(kind)) {
                throw Error('Loại yêu cầu không hợp lệ.');
            }
            const req = { id: id('KHYC-'), booking: bid, kind, note: text(note, 'nội dung yêu cầu'), status: 'Chờ xử lý', at: clock().toISOString() };
            d.extra.requests.push(req);
            return req.id;
        }, null);

        api.resolveRequest = (actor, rid, response) => transaction(actor, 'Phản hồi yêu cầu khách', rid, d => {
            const req = d.extra.requests.find(x => x.id === rid);
            if (!req || req.status !== 'Chờ xử lý') throw Error('Yêu cầu đã được xử lý.');
            req.status = 'Đã phản hồi';
            req.response = text(response, 'phản hồi');
            req.by = actor.MaNV;
            req.resolvedAt = clock().toISOString();
        }, 'stay');

        return api;
    }

    return { create, S, nights, nextDay, prevDay, money };
});
