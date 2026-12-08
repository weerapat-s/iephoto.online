/**
 * Camera Hub — รายงานจากพื้นที่: แจ้งน้ำท่วม (บันทึกเป็นช่วงถนนทันที) และเพิ่มศูนย์พักพิงเอง (api/report.php)
 *
 * ปุ่ม "รายงาน" บนแผนที่ → การ์ดแบบฟอร์ม + เป้าเล็งกลางแผนที่ (เลื่อนแผนที่ให้เป้าตรงจุด หรือใช้ตำแหน่งของฉัน)
 *   น้ำท่วม:      เลือกระดับน้ำ → ขึ้นแผนที่ทันที 24 ชม. · จุดที่อยู่บนถนนถูกบันทึกเป็นช่วงถนนน้ำท่วมในชั้น "ถนนที่น้ำท่วม"
 *   ศูนย์พักพิง:  ชื่อสถานที่ (+ ความจุ เบอร์ติดต่อ) → ขึ้นในชั้น "ศูนย์พักพิงชั่วคราว" 14 วัน
 * ผู้ดูแลที่เข้าสู่ระบบจากแดชบอร์ดแล้ว: ศูนย์พักพิงที่เพิ่มมีป้าย "ยืนยันแล้ว" และปิด/ลบรายการใดก็ได้
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, toast, isMobile, setSnap, updateInsetsSoon, refreshLayerUi, LAYERS } = A;

    const MIN_ZOOM = 14;   // ซูมไกลกว่านี้ จุดที่เล็งคลาดได้หลายร้อยเมตร
    let target = null, mode = 'flood', depth = '', pass = '', busy = false, returnFocus = null, csrf = '';

    const isOpen = () => !$('reportCard').hidden;
    const centre = () => H.Map.visibleCenter();
    const ready = () => (mode === 'flood' ? !!depth : $('shelterName').value.trim().length >= 3);
    function sync() {
        if (!isOpen()) return;
        const c = centre(), near = H.Map.map.getZoom() >= MIN_ZOOM;
        if (target) target.setLatLng(c);
        $('reportPos').innerHTML = near
            ? `<i class="fa-solid fa-location-crosshairs"></i> จุดที่เล็ง: <b>${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}</b> — เลื่อนแผนที่ให้เป้าอยู่ตรง${mode === 'flood' ? 'จุดที่น้ำท่วม' : 'ที่ตั้งศูนย์พักพิง'}`
            : '<i class="fa-solid fa-magnifying-glass-plus"></i> ซูมเข้าให้ใกล้กว่านี้ เพื่อเล็งจุดได้แม่น';
        $('reportSend').disabled = busy || !near || !ready();
    }
    function pick(group, value) {
        document.querySelectorAll(`#reportCard [data-${group}]`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[group] === value)));
    }
    function sendLabel() {
        $('reportSend').innerHTML = mode === 'flood' ? '<i class="fa-solid fa-paper-plane"></i> ส่งรายงานน้ำท่วม' : '<i class="fa-solid fa-plus"></i> เพิ่มศูนย์พักพิง';
    }
    function setMode(next) {
        mode = next === 'shelter' ? 'shelter' : 'flood';
        $('reportCard').dataset.mode = mode;
        pick('rmode', mode);
        $('reportNote').placeholder = mode === 'flood' ? 'เช่น ปากซอย 5 น้ำไหลแรง' : 'เช่น รับสัตว์เลี้ยงได้ · มีอาหาร 3 มื้อ';
        if (target) target.getElement().querySelector('i').className = 'fa-solid ' + (mode === 'flood' ? 'fa-droplet' : 'fa-people-roof');
        sendLabel();
        // เปิดชั้นข้อมูลของสิ่งที่กำลังจะเพิ่ม จะได้เห็นว่าจุดนี้มีอยู่แล้วหรือยัง
        const key = mode === 'flood' ? 'crowd' : 'shelters';
        if (!LAYERS[key].get()) Promise.resolve(LAYERS[key].set(true)).then(refreshLayerUi);
        updateInsetsSoon();
        sync();
    }
    function open(startMode) {
        if (!isOpen()) {
            returnFocus = document.activeElement;
            depth = ''; pass = ''; pick('depth', ''); pick('pass', '');
            for (const id of ['reportNote', 'shelterName', 'shelterCapacity', 'shelterTel']) $(id).value = '';
            H.Map.closePopup();
            $('reportCard').hidden = false;
            document.body.classList.add('reporting');
            if (isMobile()) setSnap('peek');
            const map = H.Map.map;
            target = L.marker(centre(), { interactive: false, keyboard: false, zIndexOffset: 2000,
                icon: L.divIcon({ className: 'report-target-wrap', html: '<span class="report-target"><i class="fa-solid fa-droplet"></i></span>', iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(map);
            map.on('move', sync);
            if (map.getZoom() < MIN_ZOOM + 1) setTimeout(() => H.Map.focus(centre(), MIN_ZOOM + 1), 350);
            setTimeout(sync, 400);
            // ผู้ดูแลที่เข้าสู่ระบบอยู่: ขอ token ของเซสชันไว้แนบกับคำขอ (ศูนย์พักพิงที่เพิ่มจะได้ป้าย "ยืนยันแล้ว")
            fetch('./api/admin-auth.php', { credentials: 'same-origin' }).then(r => r.json()).then(s => { csrf = s && s.authenticated ? s.csrfToken || '' : ''; }).catch(() => { csrf = ''; });
        }
        setMode(startMode || mode);
    }
    function close() {
        if (!isOpen()) return false;
        $('reportCard').hidden = true;
        document.body.classList.remove('reporting');
        H.Map.map.off('move', sync);
        if (target) { H.Map.map.removeLayer(target); target = null; }
        updateInsetsSoon();
        if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
        return true;
    }
    function useMyLocation() {
        if (!navigator.geolocation) { toast('เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง'); return; }
        const btn = $('reportLocate');
        btn.disabled = true;
        navigator.geolocation.getCurrentPosition(pos => {
            btn.disabled = false;
            const ll = [pos.coords.latitude, pos.coords.longitude];
            H.Map.showUser(ll);
            H.Map.focus(ll, 17);
        }, err => {
            btn.disabled = false;
            toast(err.code === 1 ? 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง — เลื่อนแผนที่ไปยังจุดนั้นแทนได้' : 'หาตำแหน่งไม่ได้ในขณะนี้ — เลื่อนแผนที่ไปยังจุดนั้นแทนได้');
        }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
    }
    async function post(url, payload) {
        const headers = { 'Content-Type': 'application/json' };
        if (csrf) headers['X-CSRF-Token'] = csrf;
        const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(payload) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'ส่งไม่สำเร็จ ลองใหม่อีกครั้ง');
        return json;
    }
    /** โหลดชั้นข้อมูลที่เกี่ยวกับรายงานใหม่ (ล้างผลที่จำไว้ก่อน) — ชั้นที่ปิดอยู่ถูกเปิดให้เห็นผลทันที */
    async function reload(...keys) {
        H.forget('crowd', 'roads', 'shelters');
        for (const key of keys) await Promise.resolve(LAYERS[key].set(true)).catch(() => {});
        refreshLayerUi();
    }
    async function send() {
        if (busy || !ready()) return;
        const c = centre(), was = mode;
        busy = true; sync();
        $('reportSend').innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> กำลังบันทึก…';
        try {
            const base = { lat: c.lat, lng: c.lng, note: $('reportNote').value, website: $('reportWebsite').value };
            if (was === 'flood') {
                const out = await post('./api/report.php', { ...base, depth, pass: pass || null });
                close();
                toast(out.road ? `บันทึกเป็นช่วงถนนน้ำท่วมแล้ว: ${out.road.name || 'ถนนไม่ทราบชื่อ'} (${out.depthTh})` : `บันทึกจุดน้ำท่วมแล้ว (${out.depthTh}) — ${out.note || ''}`);
                await reload('crowd', 'roads');
            } else {
                await post('./api/report.php?action=shelter', { ...base, name: $('shelterName').value, capacity: $('shelterCapacity').value || null, tel: $('shelterTel').value });
                close();
                toast('เพิ่มศูนย์พักพิงแล้ว — อยู่บนแผนที่ 14 วัน');
                await reload('shelters');
            }
        } catch (e) {
            toast(e.message);
        } finally {
            busy = false;
            sendLabel();
            sync();
        }
    }
    async function clear(id) {
        try {
            const out = await post('./api/report.php?action=clear', { id });
            toast(out.done ? 'บันทึกว่าน้ำลดแล้ว — ขอบคุณ' : `รับแจ้งแล้ว — ต้องมีผู้แจ้งตรงกันอีก ${out.need} คนจึงจะเปลี่ยนสถานะ`);
            H.Map.closePopup();
            reload(...['crowd', 'roads'].filter(k => LAYERS[k].get()));
        } catch (e) { toast(e.message); }
    }
    async function shelterGone(id) {
        try {
            const out = await post('./api/report.php?action=shelter-gone', { id });
            toast(out.done ? 'นำศูนย์พักพิงนี้ออกจากแผนที่แล้ว' : `รับแจ้งแล้ว — ต้องมีผู้แจ้งตรงกันอีก ${out.need} คนจึงจะนำออก`);
            H.Map.closePopup();
            reload('shelters');
        } catch (e) { toast(e.message); }
    }

    A.onClick('report-clear', clear);
    A.onClick('shelter-gone', shelterGone);
    A.onAction('add-shelter', () => open('shelter'));
    A.onEscape(close);
    A.onInit(() => {
        $('ctlReport').addEventListener('click', () => (isOpen() ? close() : open('flood')));
        $('reportClose').addEventListener('click', close);
        $('reportLocate').addEventListener('click', useMyLocation);
        $('reportSend').addEventListener('click', send);
        $('shelterName').addEventListener('input', sync);
        $('reportCard').addEventListener('click', e => {
            const m = e.target.closest('[data-rmode]'), d = e.target.closest('[data-depth]'), p = e.target.closest('[data-pass]');
            if (m) setMode(m.dataset.rmode);
            if (d) { depth = d.dataset.depth; pick('depth', depth); sync(); }
            if (p) { pass = pass === p.dataset.pass ? '' : p.dataset.pass; pick('pass', pass); }
        });
    });

    Object.assign(A, { openReport: open });
})();
