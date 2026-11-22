const guestPms = HotelPMS.create(localStorage);
async function guestWrite(run){if(navigator.locks)return navigator.locks.request('ssa-pms-write',run);return run();}

// Keep the booking form and room cards using the same inventory checks as the PMS.
demPhongTrongKhoangNgay=(type,a,b)=>docDuLieu('Phong').filter(r=>r.MaLoaiPhong===type&&guestPms.available(r.MaPhong,a,b)).length;
timNhieuPhongTrong=(type,a,b,n)=>docDuLieu('Phong').filter(r=>r.MaLoaiPhong===type&&guestPms.available(r.MaPhong,a,b)).slice(0,n);

function statusBadgeStyle(status){
    if(status===HotelPMS.S.staying)return 'background:#e8f5e9;color:#1b5e20;border:1px solid #a5d6a7;';
    if(status===HotelPMS.S.pending)return 'background:#fff8e1;color:#8d6e00;border:1px solid #ffe082;';
    if(status===HotelPMS.S.closed)return 'background:#eceff1;color:#37474f;border:1px solid #cfd8dc;';
    return 'background:#ffebee;color:#b71c1c;border:1px solid #ef9a9a;';
}

function hienThiXacNhanDatPhong(ids){
    const d=guestPms.load();
    const created=ids.map(id=>d.bookings.find(b=>b.MaPDP===id)).filter(Boolean);
    const dialog=document.getElementById('guest-request-dialog');
    if(!dialog||!created.length)return;
    const total=created.reduce((s,b)=>s+guestPms.bill(b.MaPDP).total,0);
    const first=created[0];
    const typeName=d.types.find(t=>t.MaLoaiPhong===first.MaLoaiPhong)?.TenLoai||first.MaLoaiPhong;
    dialog.innerHTML=`
        <h2>Đặt phòng thành công</h2>
        <p class="pms-note">Phòng đã được giữ chỗ ở trạng thái <strong>${escapeHTML(first.TrangThai)}</strong>. Khoản tiền cọc chưa được thu trực tuyến; vui lòng đối chiếu với lễ tân khi nhận phòng.</p>
        <div class="pms-panel" style="margin:12px 0;font-size:14px;">
            <p><strong>Mã phiếu:</strong> ${escapeHTML(ids.join(', '))}</p>
            <p><strong>Hạng phòng:</strong> ${escapeHTML(typeName)} (${created.length} phòng: ${escapeHTML(created.map(x=>x.MaPhong).join(', '))})</p>
            <p><strong>Lịch lưu trú:</strong> ${escapeHTML(first.NgayNhanDuKien)} → ${escapeHTML(first.NgayTraDuKien)} (${first.SoDem} đêm)</p>
            <p><strong>Tổng chi phí dự kiến:</strong> ${formatTien(total)} · <strong>Cọc đã thu:</strong> ${formatTien(0)}</p>
        </div>
        <div class="pms-actions">
            <button type="button" class="pms-btn primary" id="confirm-open-profile">Xem hồ sơ &amp; lịch sử</button>
            <button type="button" class="pms-btn" id="confirm-close">Đóng</button>
        </div>`;
    dialog.querySelector('#confirm-close').onclick=()=>dialog.close();
    dialog.querySelector('#confirm-open-profile').onclick=()=>{dialog.close();moModal('profile-modal');};
    if(!dialog.open)dialog.showModal();
}

function renderGuestServices(){
    const box=document.getElementById('guest-menu-list');
    if(!box)return;
    const menu=guestPms.load().extra.menu||[];
    if(!menu.length){
        box.innerHTML='<p class="text-sm text-gray-500">Danh mục dịch vụ đang được cập nhật.</p>';
        return;
    }
    box.innerHTML=menu.map(item=>{
        const groupLabel=item.kind==='minibar'?'Minibar tại phòng':'Nhà hàng / Spa';
        return `<article class="border border-gray-200 bg-white p-5 flex flex-col justify-between gap-2 shadow-sm">
            <div>
                <p class="text-[11px] uppercase tracking-[0.18em] text-gold font-semibold">${escapeHTML(groupLabel)}</p>
                <h3 class="font-serif text-xl text-dark mt-1">${escapeHTML(item.name)}</h3>
            </div>
            <p class="text-base font-semibold text-dark mt-2">${formatTien(item.price)} <span class="text-xs font-normal text-gray-500">/ lượt</span></p>
        </article>`;
    }).join('');
}

function moFormDatBanSpa(){
    const user=docDuLieu('CurrentUser',null);
    if(!user){moModal('login-modal');return;}
    const d=guestPms.load();
    const activeBookings=d.bookings.filter(b=>b.MaKH===user.MaKH&&[HotelPMS.S.pending,HotelPMS.S.staying].includes(b.TrangThai));
    const dialog=document.getElementById('guest-request-dialog');
    if(!activeBookings.length){
        dialog.innerHTML=`<h2>Đặt bàn / suất hẹn Spa</h2>
            <p class="pms-note">Bạn cần có ít nhất một lượt lưu trú đang hoạt động (Chờ nhận phòng hoặc Đã nhận phòng) để liên kết phiếu đặt bàn / suất hẹn Spa với hồ sơ khách hàng.</p>
            <div class="pms-actions"><button type="button" class="pms-btn primary" id="svc-go-book">Chọn phòng ngay</button><button type="button" class="pms-btn" id="svc-close">Đóng</button></div>`;
        dialog.querySelector('#svc-close').onclick=()=>dialog.close();
        dialog.querySelector('#svc-go-book').onclick=()=>{dialog.close();location.hash='#booking';};
        dialog.showModal();
        return;
    }
    const todayDate=d.extra.businessDate||guestPms.today();
    dialog.innerHTML=`<h2>Đặt bàn nhà hàng / Suất hẹn Spa</h2>
        <p class="pms-note">Yêu cầu đặt bàn hoặc suất hẹn Spa sẽ được gửi trực tiếp sang hệ thống PMS của bộ phận phục vụ để giữ chỗ.</p>
        <form class="pms-form">
            <label>Lượt lưu trú áp dụng
                <select name="booking" required>${activeBookings.map(b=>`<option value="${escapeHTML(b.MaPDP)}">${escapeHTML(b.MaPhong+' · '+b.MaPDP+' ('+b.TrangThai+')')}</option>`).join('')}</select>
            </label>
            <label>Loại dịch vụ
                <select name="area" required><option value="Đặt bàn Nhà hàng">Đặt bàn Nhà hàng</option><option value="Đặt suất hẹn Spa">Đặt suất hẹn Spa</option><option value="Phục vụ tại phòng (Room Service)">Phục vụ tại phòng (Room Service)</option></select>
            </label>
            <label>Ngày &amp; giờ dự kiến<input name="time" type="datetime-local" required value="${escapeHTML(todayDate+'T19:00')}"></label>
            <label>Số lượng khách<input name="guests" type="number" min="1" max="20" value="2" required></label>
            <label>Ghi chú món ăn / yêu cầu riêng<textarea name="note" required maxlength="1000" placeholder="Ví dụ: bàn gần cửa sổ, không dùng hải sản, massage thư giãn 60 phút..."></textarea></label>
            <p role="alert" class="pms-error" hidden></p>
            <div class="pms-actions"><button type="submit" class="pms-btn primary">Gửi yêu cầu giữ chỗ</button><button type="button" class="pms-btn" id="svc-cancel">Đóng</button></div>
        </form>`;
    dialog.querySelector('#svc-cancel').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async ev=>{
        ev.preventDefault();
        const btn=ev.submitter;btn.disabled=true;
        try{
            const f=Object.fromEntries(new FormData(ev.target));
            const summary=`[${f.area}] Thời gian: ${f.time.replace('T',' ')} · ${f.guests} khách · ${f.note.trim()}`;
            await guestWrite(()=>guestPms.request(user,f.booking,'Dịch vụ',summary));
            dialog.close();
            taiDuLieuProfile();
            moModal('profile-modal');
        }catch(err){
            const box=ev.target.querySelector('[role=alert]');box.hidden=false;box.textContent=err.message;
        }finally{btn.disabled=false;}
    };
    dialog.showModal();
}

const originalPrepareBooking=chuanBiDatPhong;
chuanBiDatPhong=function(type){
    document.getElementById('bk-promo').value='';
    originalPrepareBooking(type);if(!docDuLieu('CurrentUser',null))return;
    const start=document.getElementById('bk-checkin'),end=document.getElementById('bk-checkout'),date=guestPms.load().extra.businessDate;
    if(start.value<date){start.min=date;start.value=date;end.min=HotelPMS.nextDay(date);end.value=end.min;capNhatTomTatDatPhong();}
};
capNhatTomTatDatPhong=function(){
    const type=document.getElementById('booking-room-id').value,start=document.getElementById('bk-checkin').value,end=document.getElementById('bk-checkout').value,qty=document.getElementById('bk-rooms').value;
    const summary=document.getElementById('booking-summary'),button=document.querySelector('#booking-form button[type=submit]');
    try{const count=demPhongTrongKhoangNgay(type,start,end),q=guestPms.quote({type,start,end,count:qty,promo:document.getElementById('bk-promo').value});
        document.getElementById('summary-nights').textContent=q.nights+' đêm · '+q.quantity+' phòng';document.getElementById('summary-price').textContent=formatTien(q.rate)+' / đêm';document.getElementById('summary-total').textContent=formatTien(q.total)+' (thuế '+formatTien(q.tax)+')';
        document.getElementById('bk-deposit').value=Math.min(q.total,Math.max(100,Math.round(q.total*.2)));document.getElementById('bk-rooms-max').value=count;document.getElementById('bk-rooms').max=Math.max(1,count);
        summary.classList.remove('hidden');button.disabled=q.quantity>count;button.title=button.disabled?'Không đủ phòng trống':'';document.getElementById('booking-validation')?.remove();
    }catch(error){summary.classList.add('hidden');button.disabled=true;let box=document.getElementById('booking-validation');if(!box){box=document.createElement('p');box.id='booking-validation';box.className='pms-error';summary.after(box);}box.textContent=error.message;}
};
xuLyDatPhong=async function(e){
    e.preventDefault();const user=docDuLieu('CurrentUser',null);if(!user){moModal('login-modal');return;}
    const button=e.submitter;button.disabled=true;
    try{
        const ids=await guestWrite(()=>guestPms.reserve(user,{customer:user.MaKH,type:document.getElementById('booking-room-id').value,start:document.getElementById('bk-checkin').value,end:document.getElementById('bk-checkout').value,guests:document.getElementById('bk-guests').value,count:document.getElementById('bk-rooms').value,note:document.getElementById('bk-note').value,promo:document.getElementById('bk-promo').value}));
        dongModal('booking-modal');document.getElementById('booking-form').reset();document.getElementById('booking-summary').classList.add('hidden');renderRooms();taiDuLieuProfile();
        hienThiXacNhanDatPhong(ids);
    }catch(error){alert(error.message);}finally{button.disabled=false;}
};
taiDuLieuProfile=function(){
    const user=docDuLieu('CurrentUser',null),list=document.getElementById('history-list');if(!list)return;
    if(!user){list.innerHTML='<p>Vui lòng đăng nhập để xem lịch sử.</p>';return;}
    document.getElementById('prof-name').textContent=user.HoTen;document.getElementById('prof-phone').textContent=user.SDT;document.getElementById('prof-email').textContent=user.Email;
    const d=guestPms.load(),bs=d.bookings.filter(b=>b.MaKH===user.MaKH).reverse();
    list.innerHTML=bs.map(b=>{
        const bill=guestPms.bill(b.MaPDP),active=[HotelPMS.S.pending,HotelPMS.S.staying].includes(b.TrangThai);
        const typeName=d.types.find(t=>t.MaLoaiPhong===b.MaLoaiPhong)?.TenLoai||b.MaLoaiPhong;
        const reqs=d.extra.requests.filter(q=>q.booking===b.MaPDP);
        const dueLabel=bill.id?'Đã tất toán':(bill.due>0?'Cần thu thêm':(bill.due<0?'Hoàn cọc dư':'Đã đủ (cân bằng)'));
        return `<article class="pms-panel" style="margin-bottom:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHTML(typeName)} · Phòng ${escapeHTML(b.MaPhong)}</strong>
                <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;${statusBadgeStyle(b.TrangThai)}">${escapeHTML(b.TrangThai)}</span>
            </div>
            <p class="pms-note" style="margin-top:4px;">Mã phiếu: ${escapeHTML(b.MaPDP)} · ${escapeHTML(b.NgayNhanDuKien)} → ${escapeHTML(b.NgayTraDuKien)}</p>
            <div style="margin:8px 0;padding:8px 10px;background:#fafafa;border:1px solid #eee;font-size:13px;">
                <p>Tiền phòng: <strong>${formatTien(bill.roomTotal)}</strong> · Dịch vụ/điều chỉnh: <strong>${formatTien(bill.service)}</strong> · Thuế (${bill.taxRate}%): <strong>${formatTien(bill.tax)}</strong></p>
                <p>Tổng chi phí: <strong>${formatTien(bill.total)}</strong> · Cọc đã thu: <strong>${formatTien(bill.deposit)}</strong> · ${dueLabel}: <strong>${formatTien(Math.abs(bill.due))}</strong></p>
                ${bill.lines.length?`<div style="margin-top:4px;border-top:1px dashed #ddd;padding-top:4px;">${bill.lines.map(l=>`<p class="pms-note">• ${escapeHTML(l.label)}: ${formatTien(l.amount)}</p>`).join('')}</div>`:''}
            </div>
            ${b.GhiChu?`<p class="pms-note">Ghi chú: ${escapeHTML(b.GhiChu)}</p>`:''}
            ${active?`<div class="pms-actions" style="margin-top:8px;"><button class="pms-btn" data-guest-request="${escapeHTML(b.MaPDP)}">Gửi yêu cầu cho khách sạn</button></div>`:''}
            ${reqs.length?`<div style="margin-top:8px;border-top:1px solid #eee;padding-top:6px;"><p class="pms-note"><strong>Yêu cầu đã gửi:</strong></p>${reqs.map(q=>`<p class="pms-note">• [${escapeHTML(q.kind)}] ${escapeHTML(q.note)} — <em>${escapeHTML(q.status)}</em>${q.response?' · Phản hồi: '+escapeHTML(q.response):''}</p>`).join('')}</div>`:''}
        </article>`;
    }).join('')||'<p>Chưa có lượt lưu trú.</p>';
};
document.addEventListener('click',e=>{
    if(e.target.closest('#btn-open-service-booking')){moFormDatBanSpa();return;}
    const button=e.target.closest('[data-guest-request]');if(!button)return;
    const dialog=document.getElementById('guest-request-dialog');
    dialog.innerHTML='<h2>Gửi yêu cầu cho khách sạn</h2><p class="pms-note">Các yêu cầu sửa/hủy/đổi phòng/dịch vụ/trả phòng sẽ được chuyển sang bộ phận Tiền sảnh xử lý và phản hồi tại đây.</p><form class="pms-form"><label>Loại yêu cầu<select name="kind"><option>Sửa / hủy đặt phòng</option><option>Đổi phòng</option><option>Dịch vụ</option><option>Trả phòng</option></select></label><label>Nội dung<textarea name="note" required maxlength="2000"></textarea></label><p role="alert" class="pms-error" hidden></p><div class="pms-actions"><button type="submit" class="pms-btn primary">Gửi yêu cầu</button><button type="button" class="pms-btn" id="guest-close">Đóng</button></div></form>';
    dialog.querySelector('#guest-close').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async event=>{event.preventDefault();event.submitter.disabled=true;try{const data=Object.fromEntries(new FormData(event.target));await guestWrite(()=>guestPms.request(docDuLieu('CurrentUser',null),button.dataset.guestRequest,data.kind,data.note));dialog.close();taiDuLieuProfile();}catch(err){const box=event.target.querySelector('[role=alert]');box.hidden=false;box.textContent=err.message;}finally{event.submitter.disabled=false;}};
    dialog.showModal();
});
window.addEventListener('DOMContentLoaded',()=>{
    guestPms.recover();
    document.body.insertAdjacentHTML('beforeend','<dialog id="guest-request-dialog" class="pms-modal"></dialog>');
    ['bk-promo','bk-rooms'].forEach(id=>document.getElementById(id)?.addEventListener('input',capNhatTomTatDatPhong));
    renderGuestServices();
});
window.addEventListener('storage',e=>{
    if(['PhieuDatPhong','SSA_Workflows_v1'].includes(e.key)){taiDuLieuProfile();renderGuestServices();}
});
