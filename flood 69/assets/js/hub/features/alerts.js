/**
 * Camera Hub — แจ้งเตือนเหตุใหม่ (อุบัติเหตุ ไฟไหม้ ปิดถนน น้ำท่วมถนน ชุมนุม)
 *
 * แหล่ง: เหตุบนถนนที่ผู้ใช้ถนนและเจ้าหน้าที่รายงาน (Longdo Traffic · iTIC — มีพิกัดจริง) ตรวจทุก 2 นาที
 *        และเหตุการณ์จากข่าวที่ AI จำแนก ระดับปานกลางขึ้นไป (events.js ส่ง 'events:update' ทุก 5 นาที)
 * เหตุใหม่ = ไม่เคยเห็นบนเครื่องนี้ และรายงานไม่เกิน 30 นาที (ข่าว: ระบบเห็นครั้งแรกไม่เกิน 30 นาที)
 *   → การ์ดเด้งกลางจอด้านบน (ปุ่มไปที่จุดเกิดเหตุ / ติดตาม) · วงคลื่นที่จุดเกิดเหตุ · ตัวเลขบนปุ่มกระดิ่ง · ตัวเลขบนชื่อแท็บ
 *   → เสียงเตือนและการแจ้งเตือนบนเครื่อง เปิดเองได้ที่ ตั้งค่า (ปิดไว้ตั้งต้น)
 * ติดตาม: เหตุที่กดติดตามจะถูกตรวจทุกรอบ — สถานะเปลี่ยน/หายจากรายงาน = แจ้ง
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, toast, isMobile, setSnap, LAYERS } = A;

    const KIND = {
        accident: { th: 'อุบัติเหตุ', icon: 'fa-car-burst', color: '#ef4444' },
        fire:     { th: 'ไฟไหม้', icon: 'fa-fire', color: '#f97316' },
        closure:  { th: 'ปิดถนน · เบี่ยงจราจร', icon: 'fa-road-barrier', color: '#f59e0b' },
        flood:    { th: 'น้ำท่วมถนน', icon: 'fa-water', color: '#38bdf8' },
        protest:  { th: 'ชุมนุม · ประท้วง', icon: 'fa-people-group', color: '#c084fc' },
        other:    { th: 'เหตุอื่น', icon: 'fa-circle-exclamation', color: '#94a3b8' }
    };
    const INC_KIND = { accident: 'accident', fire: 'fire', roadclosed: 'closure', diversion: 'closure', flood: 'flood' };
    const EV_KIND = { accident: 'accident', fire: 'fire', closure: 'closure', protest: 'protest' };
    const FRESH_MS = 30 * 60000, MAX_CARDS = 3, CARD_MS = 25000;

    const read = (k, d) => { const v = H.store.get(k, d); return v == null ? d : v; };
    const cfg = Object.assign({ kinds: ['accident', 'fire', 'closure', 'flood', 'protest'], sound: false, notify: false, view: false }, read('alertCfg', {}));
    let seen = read('alertSeen', {});           // id → เวลาที่เห็น (ms) เก็บ 2 วัน
    let log = read('alertLog', []);             // แจ้งเตือนล่าสุด 60 รายการ (ใหม่ก่อน)
    let follow = read('alertFollow', {});       // id → รายการที่ติดตาม (สถานะล่าสุด)
    let unread = 0, tab = 'recent', incTimer = null;
    // เครื่องที่ไม่เคยเห็นแหล่งนี้มาก่อน: รอบแรกจำเหตุที่มีอยู่แล้วโดยไม่เด้ง
    const primed = { inc: Object.keys(seen).some(k => k.startsWith('inc:')), ev: Object.keys(seen).some(k => k.startsWith('ev:')) };
    const rawById = new Map();                  // รายการเต็มของรอบล่าสุด (ไม่เก็บลงเครื่อง — ใหญ่)
    const save = () => {
        const cut = Date.now() - 2 * 86400000;
        seen = Object.fromEntries(Object.entries(seen).filter(([, t]) => t > cut));
        H.store.set('alertSeen', seen); H.store.set('alertLog', log.slice(0, 60)); H.store.set('alertFollow', follow); H.store.set('alertCfg', cfg);
    };

    /* ---------------- แปลงรายการของแต่ละแหล่งเป็นแจ้งเตือน ---------------- */
    const fromIncident = it => {
        const kind = INC_KIND[it.kind];
        return kind ? { id: 'inc:' + it.id, src: 'inc', kind, title: it.title, place: String(it.place || '').slice(0, 120), lat: it.lat, lng: it.lng, t: it.t,
            sev: kind === 'accident' || kind === 'fire' || kind === 'closure' ? 'high' : 'medium', via: 'Longdo Traffic · iTIC', raw: it } : null;
    };
    const fromEvent = it => {
        const kind = EV_KIND[it.cat];
        if (!kind || it.level === 'low' || it.phase === 'ended' || it.precision === 'province' || it.origin !== 'news') return null;
        return { id: 'ev:' + it.id, src: 'ev', kind, title: it.title, place: it.place || '', lat: it.lat, lng: it.lng, t: it.firstSeen || it.t, sev: it.level === 'high' ? 'high' : 'medium',
            via: 'ข่าว · AI จำแนก' + (it.confirm && it.confirm.level === 'confirmed' ? ' · ยืนยันหลายทาง' : ''), prob: it.prob, phase: it.phase, raw: it };
    };
    const inView = a => !cfg.view || H.Map.visibleBounds().pad(0.2).contains([a.lat, a.lng]);

    /** รอบใหม่จากแหล่งหนึ่ง: หาเหตุใหม่ + ตรวจเหตุที่ติดตาม */
    function ingest(src, list) {
        const now = Date.now(), fresh = [], quiet = !primed[src];
        primed[src] = true;
        for (const a of list) {
            rawById.set(a.id, a.raw);
            delete a.raw;
            if (seen[a.id]) continue;
            seen[a.id] = now;
            const age = now - Date.parse(a.t);
            if (quiet || !(age < FRESH_MS) || !cfg.kinds.includes(a.kind) || !inView(a)) continue;
            fresh.push(a);
        }
        // เหตุที่ติดตาม: สถานะเปลี่ยน / ไม่อยู่ในรายงานแล้ว
        for (const [id, f] of Object.entries(follow)) {
            if (f.src !== src) continue;
            const cur = list.find(a => a.id === id);
            if (!cur) { if (!f.gone) { f.gone = now; push({ ...f, upd: 'ไม่อยู่ในรายงานล่าสุดแล้ว (อาจเคลียร์แล้ว)' }); } continue; }
            const changes = [];
            if (cur.phase && f.phase && cur.phase !== f.phase) changes.push('สถานะ: ' + ({ now: 'กำลังเกิด', upcoming: 'กำลังจะเกิด', ended: 'จบแล้ว' }[cur.phase] || cur.phase));
            if (cur.prob != null && f.prob != null && Math.abs(cur.prob - f.prob) >= 15) changes.push(`โอกาสรถติด ${f.prob}% → ${cur.prob}%`);
            Object.assign(f, { phase: cur.phase, prob: cur.prob, gone: null, title: cur.title });
            if (changes.length) push({ ...f, upd: changes.join(' · ') });
        }
        fresh.sort((a, b) => (a.sev === 'high' ? 0 : 1) - (b.sev === 'high' ? 0 : 1) || Date.parse(b.t) - Date.parse(a.t));
        fresh.forEach(push);
        if (fresh.length) {
            H.Map.setPulses('alerts', log.filter(a => now - (a.at || 0) < 10 * 60000).map(a => ({ lat: a.lat, lng: a.lng, color: KIND[a.kind].color })));
            beep(fresh.some(a => a.sev === 'high'));
            notifyDevice(fresh);
        }
        save();
        renderBell();
        if (!$('alertPanel').hidden) renderPanel();
    }
    function push(a) {
        const rec = { ...a, at: Date.now() };
        log = [rec, ...log.filter(x => !(x.id === a.id && !a.upd && !x.upd))].slice(0, 60);
        unread++;
        showCard(rec);
    }

    /* ---------------- การ์ดเด้ง ---------------- */
    function cardHtml(a) {
        const k = KIND[a.kind] || KIND.other;
        const age = H.fmtAge(Math.max(0, Date.now() - Date.parse(a.t)));
        return `<article class="alert-card sev-${a.sev}" style="--c:${k.color}" data-aid="${esc(a.id)}" role="alert">
            <span class="ac-ic"><i class="fa-solid ${k.icon}"></i></span>
            <div class="ac-tx"><b>${a.upd ? 'อัปเดตเหตุที่ติดตาม' : esc(k.th) + ' · เหตุใหม่'}</b>
                <p>${esc(a.title.slice(0, 120))}</p>
                <small>${a.upd ? esc(a.upd) + ' · ' : ''}${a.place && a.place !== a.title ? esc(a.place.slice(0, 70)) + ' · ' : ''}${esc(age)} · ${esc(a.via)}${a.prob != null ? ' · โอกาสรถติด ' + a.prob + '%' : ''}</small>
                <div class="ac-btns"><button type="button" class="btn btn-sm btn-primary" data-alert-go="${esc(a.id)}"><i class="fa-solid fa-location-crosshairs"></i> ไปที่จุดเกิดเหตุ</button>
                    <button type="button" class="btn btn-sm" data-alert-follow="${esc(a.id)}"><i class="fa-solid fa-thumbtack"></i> ${follow[a.id] ? 'เลิกติดตาม' : 'ติดตาม'}</button></div></div>
            <button type="button" class="icon-btn ac-x" data-alert-close="${esc(a.id)}" aria-label="ปิดการแจ้งเตือนนี้"><i class="fa-solid fa-xmark"></i></button>
            <span class="ac-timer"></span></article>`;
    }
    function showCard(a) {
        const stack = $('alertStack');
        stack.querySelectorAll(`[data-aid="${CSS.escape(a.id)}"]`).forEach(el => el.remove());
        stack.insertAdjacentHTML('afterbegin', cardHtml(a));
        const cards = stack.querySelectorAll('.alert-card');
        cards.forEach((el, i) => { if (i >= MAX_CARDS) el.remove(); });
        const el = stack.querySelector('.alert-card');
        let left = CARD_MS, last = Date.now(), held = false;
        el.addEventListener('mouseenter', () => { held = true; });
        el.addEventListener('mouseleave', () => { held = false; last = Date.now(); });
        el.addEventListener('focusin', () => { held = true; });
        const tick = () => {
            if (!el.isConnected) return;
            if (!held && !document.hidden) { left -= Date.now() - last; }
            last = Date.now();
            el.style.setProperty('--left', Math.max(0, left / CARD_MS));
            if (left <= 0) { el.classList.add('out'); setTimeout(() => el.remove(), 250); return; }
            setTimeout(tick, 250);
        };
        tick();
    }

    /* ---------------- เสียง · แจ้งเตือนบนเครื่อง · ชื่อแท็บ ---------------- */
    let audio = null;
    function beep(high) {
        if (!cfg.sound) return;
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            const t0 = audio.currentTime;
            (high ? [880, 660, 880] : [660, 880]).forEach((f, i) => {
                const o = audio.createOscillator(), g = audio.createGain();
                o.type = 'sine'; o.frequency.value = f;
                g.gain.setValueAtTime(0.0001, t0 + i * 0.18); g.gain.exponentialRampToValueAtTime(0.18, t0 + i * 0.18 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.18 + 0.16);
                o.connect(g).connect(audio.destination); o.start(t0 + i * 0.18); o.stop(t0 + i * 0.18 + 0.17);
            });
        } catch (e) { /* เบราว์เซอร์ไม่อนุญาตเสียง — เงียบไว้ */ }
    }
    function notifyDevice(list) {
        if (!cfg.notify || !('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
        const a = list[0], k = KIND[a.kind] || KIND.other;
        try {
            const n = new Notification(`${k.th}: ${a.title.slice(0, 80)}`, { body: `${a.place ? a.place.slice(0, 80) + ' · ' : ''}${list.length > 1 ? 'และอีก ' + (list.length - 1) + ' เหตุ · ' : ''}${a.via}`, tag: a.id });
            n.onclick = () => { window.focus(); go(a.id); n.close(); };
        } catch (e) { /* บางเบราว์เซอร์ต้องใช้ service worker */ }
    }
    const baseTitle = document.title;
    function renderBell() {
        const btn = $('ctlAlerts');
        if (unread) btn.dataset.count = unread > 99 ? '99+' : String(unread); else delete btn.dataset.count;
        btn.classList.toggle('ringing', unread > 0);
        $('alertFollowN').textContent = Object.keys(follow).length || '';
        document.title = unread ? `(${unread}) ${baseTitle}` : baseTitle;
    }

    /* ---------------- รายการ / ติดตาม / ตั้งค่า ---------------- */
    function rowHtml(a, followTab) {
        const k = KIND[a.kind] || KIND.other;
        return `<li class="${a.gone ? 'gone' : ''}"><button type="button" data-alert-go="${esc(a.id)}">
            <i class="ac-dot" style="--c:${k.color}"><i class="fa-solid ${k.icon}"></i></i>
            <span><b>${a.upd && !followTab ? 'อัปเดต: ' : ''}${esc(a.title.slice(0, 100))}</b><small>${esc(k.th)} · ${a.upd && !followTab ? esc(a.upd) + ' · ' : ''}${a.gone ? 'ไม่อยู่ในรายงานล่าสุด · ' : ''}${esc(a.via)}</small></span>
            <time>${esc(H.fmtAge(Math.max(0, Date.now() - (followTab ? Date.parse(a.t) : a.at))).replace('ที่แล้ว', ''))}</time></button>
            <button type="button" class="icon-btn" data-alert-follow="${esc(a.id)}" aria-label="${follow[a.id] ? 'เลิกติดตาม' : 'ติดตาม'}" title="${follow[a.id] ? 'เลิกติดตาม' : 'ติดตาม'}"><i class="fa-solid fa-thumbtack${follow[a.id] ? '' : ' off'}"></i></button></li>`;
    }
    function renderPanel() {
        document.querySelectorAll('#alertTabs [data-alert-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.alertTab === tab)));
        const box = $('alertBody');
        if (tab === 'recent') {
            box.innerHTML = log.length ? `<ul class="alert-list">${log.slice(0, 40).map(a => rowHtml(a, false)).join('')}</ul>`
                : '<p class="panel-note">ยังไม่มีเหตุใหม่ตั้งแต่เปิดเว็บบนเครื่องนี้ — ระบบตรวจเหตุบนถนนทุก 2 นาที และข่าวทุก 5 นาที แล้วเด้งแจ้งที่กลางจอด้านบน</p>';
        } else if (tab === 'follow') {
            const list = Object.values(follow);
            box.innerHTML = list.length ? `<ul class="alert-list">${list.map(a => rowHtml(a, true)).join('')}</ul><p class="panel-note">เหตุที่ติดตามถูกตรวจทุกรอบ — สถานะเปลี่ยนหรือหายจากรายงานจะเด้งแจ้ง</p>`
                : '<p class="panel-note">ยังไม่ได้ติดตามเหตุใด — กด <i class="fa-solid fa-thumbtack"></i> ที่การแจ้งเตือนเพื่อติดตามความคืบหน้า</p>';
        } else {
            const perm = 'Notification' in window ? Notification.permission : 'unsupported';
            box.innerHTML = `<h3>ประเภทที่แจ้ง</h3><div class="chip-row">${Object.entries(KIND).filter(([k]) => k !== 'other').map(([k, x]) => `<button type="button" class="lp-sub" style="--c:${x.color}" data-alert-kind="${k}" aria-pressed="${cfg.kinds.includes(k)}"><i class="fa-solid ${x.icon}"></i> ${esc(x.th)}</button>`).join('')}</div>
                <label class="switch"><input type="checkbox" data-alert-cfg="view"${cfg.view ? ' checked' : ''}><span></span>แจ้งเฉพาะเหตุในพื้นที่ที่ดูอยู่บนแผนที่</label>
                <label class="switch"><input type="checkbox" data-alert-cfg="sound"${cfg.sound ? ' checked' : ''}><span></span>เสียงเตือน</label>
                <label class="switch"><input type="checkbox" data-alert-cfg="notify"${cfg.notify && perm === 'granted' ? ' checked' : ''}${perm === 'unsupported' || perm === 'denied' ? ' disabled' : ''}><span></span>แจ้งเตือนบนเครื่องเมื่อไม่ได้เปิดแท็บนี้อยู่</label>
                ${perm === 'denied' ? '<p class="panel-note">เบราว์เซอร์ปิดการแจ้งเตือนของเว็บนี้ไว้ — เปิดได้ที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์</p>' : ''}
                <button type="button" class="btn btn-sm" data-action="alerts-test"><i class="fa-solid fa-bell"></i> ทดลองแจ้งเตือน</button>
                <p class="panel-note">แจ้งเหตุที่รายงานไม่เกิน 30 นาที: เหตุบนถนนจาก Longdo Traffic / iTIC (มีพิกัดจริง ตรวจทุก 2 นาที) และเหตุการณ์จากข่าวที่ AI จำแนกระดับปานกลางขึ้นไป (ทุก 5 นาที) — ตั้งค่าเก็บไว้ในเครื่องนี้เท่านั้น · ไม่ใช่ระบบเตือนภัยทางการ</p>`;
        }
    }
    function openPanel(open) {
        $('alertPanel').hidden = !open;
        $('ctlAlerts').setAttribute('aria-expanded', String(open));
        if (open) { unread = 0; renderBell(); renderPanel(); }
    }

    /* ---------------- ไปที่จุดเกิดเหตุ / ติดตาม ---------------- */
    function find(id) { return log.find(a => a.id === id) || follow[id] || null; }
    /** รายการเต็มของเหตุ: จากรอบล่าสุดในหน่วยความจำ ไม่มี (เปิดเว็บใหม่) = ถามแหล่งเดิมอีกครั้ง / คลังเหตุการณ์ */
    async function rawOf(a) {
        if (rawById.get(a.id)) return rawById.get(a.id);
        const id = a.id.slice(a.id.indexOf(':') + 1);
        try {
            if (a.src === 'inc') return ((await H.loadIncidents()).items || []).find(x => x.id === id) || null;
            if (a.src === 'ev') return ((await H.loadEvents()).items || []).find(x => x.id === id) || ((await H.loadEventArchive(30)).items || []).find(x => x.id === id) || null;
        } catch (e) { /* ไม่มีรายการเต็ม — พาไปที่พิกัดอย่างเดียว */ }
        return null;
    }
    async function go(id) {
        const a = find(id);
        if (!a) return;
        $('alertStack').querySelectorAll(`[data-aid="${CSS.escape(id)}"]`).forEach(el => el.remove());
        if (isMobile()) openPanel(false);
        const raw = await rawOf(a);
        if (a.src === 'ev' && raw) { A.showEventItem(raw, { analyse: true }); return; }
        H.Map.focus([a.lat, a.lng], 16);
        if (isMobile()) setSnap('peek');
        if (a.src === 'inc' && LAYERS.incidents && !LAYERS.incidents.get()) Promise.resolve(LAYERS.incidents.set(true)).then(A.refreshLayerUi);
        if (raw) setTimeout(() => H.emit('map:clickIncident', raw), 350);
        else if (a.src !== 'test') toast('เหตุนี้ไม่อยู่ในรายงานล่าสุดแล้ว — แสดงตำแหน่งที่รายงานไว้');
    }
    function toggleFollow(id) {
        const a = find(id);
        if (!a) return;
        if (follow[id]) { delete follow[id]; toast('เลิกติดตามแล้ว'); }
        else { follow[id] = { id: a.id, src: a.src, kind: a.kind, title: a.title, place: a.place, lat: a.lat, lng: a.lng, t: a.t, via: a.via, prob: a.prob, phase: a.phase, sev: a.sev }; toast('ติดตามเหตุนี้แล้ว — สถานะเปลี่ยนจะเด้งแจ้ง'); }
        save(); renderBell();
        document.querySelectorAll(`[data-alert-follow="${CSS.escape(id)}"]`).forEach(b => {
            if (b.classList.contains('icon-btn')) b.querySelector('i').classList.toggle('off', !follow[id]);
            else b.innerHTML = `<i class="fa-solid fa-thumbtack"></i> ${follow[id] ? 'เลิกติดตาม' : 'ติดตาม'}`;
        });
        if (!$('alertPanel').hidden) renderPanel();
    }

    /* ---------------- ตรวจเหตุบนถนนทุก 2 นาที ---------------- */
    async function pollIncidents() {
        if (document.hidden) return;
        H.forget('incidents');
        try {
            const d = await H.loadIncidents();
            H.emit('incidents:update', d);
            ingest('inc', (d.items || []).filter(H.hasLL).map(fromIncident).filter(Boolean));
        } catch (e) { /* รอบหน้าลองใหม่ */ }
    }

    A.onAction('alerts-close', () => openPanel(false));
    A.onAction('alerts-test', () => {
        const c = H.Map.map.getCenter();
        push({ id: 'test:' + Date.now(), src: 'test', kind: 'accident', title: 'ทดลองแจ้งเตือน — ไม่ใช่เหตุจริง', place: 'กลางแผนที่ที่ดูอยู่', lat: c.lat, lng: c.lng, t: new Date().toISOString(), sev: 'high', via: 'ทดลอง' });
        beep(true); renderBell();
    });
    A.onClick('alert-go', go);
    A.onClick('alert-follow', toggleFollow);
    A.onClick('alert-close', id => $('alertStack').querySelectorAll(`[data-aid="${CSS.escape(id)}"]`).forEach(el => { el.classList.add('out'); setTimeout(() => el.remove(), 250); }));
    A.onClick('alert-tab', t => { tab = t; renderPanel(); });
    A.onClick('alert-kind', k => {
        cfg.kinds = cfg.kinds.includes(k) ? cfg.kinds.filter(x => x !== k) : [...cfg.kinds, k];
        save(); renderPanel();
    });
    A.onEscape(() => { if ($('alertPanel').hidden) return false; openPanel(false); return true; });
    A.onInit(() => {
        $('ctlAlerts').addEventListener('click', e => { e.stopPropagation(); openPanel($('alertPanel').hidden); });
        document.addEventListener('click', e => { if (!$('alertPanel').hidden && e.target.isConnected && !e.target.closest('#alertPanel, #ctlAlerts, .alert-card')) openPanel(false); });
        $('alertBody').addEventListener('change', async e => {
            const key = e.target.dataset.alertCfg;
            if (!key) return;
            if (key === 'notify' && e.target.checked && 'Notification' in window && Notification.permission !== 'granted') {
                const p = await Notification.requestPermission().catch(() => 'denied');   // ผู้ใช้กดอนุญาตเองบนหน้าต่างของเบราว์เซอร์
                if (p !== 'granted') { e.target.checked = false; toast('เบราว์เซอร์ไม่ได้อนุญาตการแจ้งเตือน'); }
            }
            cfg[key] = e.target.checked;
            if (key === 'sound' && cfg.sound) beep(false);
            save();
        });
        H.on('events:update', d => ingest('ev', (d.items || []).map(fromEvent).filter(Boolean)));
        renderBell();
    });
    A.onStart(() => {
        // รอบแรก: จำเหตุที่มีอยู่แล้วโดยไม่เด้ง (ครั้งแรกของเครื่องนี้) แล้วตรวจทุก 2 นาที
        setTimeout(pollIncidents, 8000);
        incTimer = setInterval(pollIncidents, 2 * 60000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) { pollIncidents(); if (!unread) document.title = baseTitle; } });
    });
    Object.assign(A, { alertGo: go, alertsTimer: () => incTimer });
})();
