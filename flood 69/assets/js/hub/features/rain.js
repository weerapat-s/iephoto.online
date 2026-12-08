/**
 * Camera Hub — ฝนตอนนี้: เตือนเมื่อฝนกำลังตก (ใกล้จุดเฝ้าฝน / ที่ไหนก็ได้ในประเทศ) พร้อมอนิเมชันฝนตก
 *
 * ข้อมูลจาก api/rain.php?src=now (สถานีวัดฝนทั่วประเทศ + เรดาร์) ดึงใหม่ทุก 2 นาทีขณะหน้าเว็บเปิดอยู่
 * "จุดเฝ้าฝน" = ตำแหน่งของเครื่องที่เปิดเว็บ: ขอตำแหน่งจากเบราว์เซอร์ตอนเข้าเว็บ และอัปเดตทุก ~10 นาที
 * ไม่ได้รับอนุญาต/หาตำแหน่งไม่ได้ = เตือนแบบภาพรวมทั้งประเทศ (ไม่เดาตำแหน่งแทน)
 * ระยะห่างคำนวณในเบราว์เซอร์นี้ ตำแหน่งไม่ถูกส่งไปที่เซิร์ฟเวอร์
 *
 * ลำดับการเตือน: ฝนตกใกล้จุดเฝ้าฝน (รัศมี ~12 กม.) > กลุ่มฝนอยู่รอบ ๆ (ไม่เกิน 45 กม.) > ฝนตกที่อื่นในประเทศ
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, toast, isMobile, setSnap, setTopic, refreshLayerUi, updateInsetsSoon, LAYERS, FL, body } = A;

    const NEAR_KM = 12, AROUND_KM = 45, POLL_MS = 120000, SNOOZE_MS = 30 * 60000;
    const DIRS = ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'];

    let nowData = null, alertNow = null, lastAt = 0, busy = false, shownRank = 0, showAll = false;
    // ตำแหน่งล่าสุดของเครื่องที่จำไว้ (ปัดเหลือ ~100 ม.) — ใช้ไปก่อนระหว่างรอตำแหน่งใหม่จากเบราว์เซอร์
    let home = (() => {
        const saved = H.store.get('rainHome', null);
        return saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lng) ? { lat: saved.lat, lng: saved.lng, at: saved.at || 0 } : null;
    })();
    let locating = false;
    const opt = { alert: H.store.get('rainAlert', true), fx: H.store.get('rainFx', true) };
    const snooze = (() => { try { return JSON.parse(sessionStorage.getItem('hub.rainSnooze')) || {}; } catch (e) { return {}; } })();

    const levelInfo = lv => H.RAIN_NOW[lv] || H.RAIN_NOW[1];
    const whoseTh = () => 'คุณ';
    function bearingTh(from, to) {
        const y = Math.sin((to[1] - from[1]) * Math.PI / 180) * Math.cos(to[0] * Math.PI / 180);
        const x = Math.cos(from[0] * Math.PI / 180) * Math.sin(to[0] * Math.PI / 180) - Math.sin(from[0] * Math.PI / 180) * Math.cos(to[0] * Math.PI / 180) * Math.cos((to[1] - from[1]) * Math.PI / 180);
        return DIRS[Math.round(((Math.atan2(y, x) * 180 / Math.PI + 360) % 360) / 45) % 8];
    }

    /**
     * ประเมินฝนรอบจุดเฝ้าฝนจากช่องเรดาร์และสถานีที่ฝนกำลังตก
     * คืน { kind: 'near' | 'around' | 'country' | 'none', level, ... }
     */
    function evaluate(data) {
        if (!data || !data.raining) return { kind: 'none', level: 0 };
        const provincesAll = data.provinces || [];
        if (!home) {   // ยังไม่ทราบตำแหน่งของเครื่อง — บอกได้แค่ภาพรวมทั้งประเทศ
            const first = provincesAll[0];
            return { kind: 'country', level: data.level || 1, count: provincesAll.length, top: first, target: first && first.lat != null ? [first.lat, first.lng] : null };
        }
        const ref = [home.lat, home.lng];
        let nearLevel = 0, nearStation = null, radarNear = false;
        let best = null;   // จุดฝนที่ใกล้ที่สุดนอกรัศมี "ใกล้"
        const consider = (ll, level, km) => { if (!best || km < best.km) best = { ll, level, km }; };

        const radar = data.radar || {};
        if (!radar.stale) {
            const step = radar.step || 0.1;
            for (const [cy, cx, lv] of radar.cells || []) {
                const lat = (cy + 0.5) * step, lng = (cx + 0.5) * step;
                if (Math.abs(lat - ref[0]) > 0.6 || Math.abs(lng - ref[1]) > 0.6) continue;
                const km = H.km(ref, [lat, lng]);
                if (km <= NEAR_KM) { radarNear = true; nearLevel = Math.max(nearLevel, lv); }
                else if (km <= AROUND_KM) consider([lat, lng], lv, km - 5);   // ขอบช่องอยู่ใกล้กว่าจุดกลางช่อง ~5 กม.
            }
        }
        for (const st of (data.gauges && data.gauges.top) || []) {
            if (Math.abs(st.lat - ref[0]) > 0.6 || Math.abs(st.lng - ref[1]) > 0.6) continue;
            const km = H.km(ref, [st.lat, st.lng]);
            if (km <= NEAR_KM) {
                nearLevel = Math.max(nearLevel, st.level);
                if (!nearStation || st.r1h > nearStation.r1h) nearStation = { ...st, km };
            } else if (km <= AROUND_KM) consider([st.lat, st.lng], st.level, km);
        }
        const provinces = data.provinces || [];
        if (nearLevel) return { kind: 'near', level: nearLevel, station: nearStation, radar: radarNear, target: ref, count: provinces.length };
        if (best) return { kind: 'around', level: best.level, km: Math.max(1, Math.round(best.km)), dir: bearingTh(ref, best.ll), target: best.ll, count: provinces.length };
        const top = provinces[0];
        return { kind: 'country', level: data.level || 1, count: provinces.length, top, target: top && top.lat != null ? [top.lat, top.lng] : null };
    }
    const rankOf = a => ({ near: 20, around: 10, country: 0, none: -1 }[a.kind]) + a.level;

    function alertText(a) {
        if (a.kind === 'near') {
            const st = a.station;
            return {
                title: `ฝนกำลังตกใกล้${whoseTh()}`,
                sub: `${levelInfo(a.level).th} · ` + (st ? `สถานี${st.name} ${num(st.r1h, 1)} มม./ชม. ห่าง ${H.fmtDist(st.km)}` : `เรดาร์พบกลุ่มฝนในรัศมี ${NEAR_KM} กม.`)
            };
        }
        if (a.kind === 'around') {
            return { title: `กลุ่มฝนห่างจาก${whoseTh()} ~${num(a.km)} กม.`, sub: `ทางทิศ${a.dir} · ${levelInfo(a.level).th} · ทั่วประเทศฝนตก ${num(a.count)} จังหวัด` };
        }
        const names = (nowData.provinces || []).slice(0, 3).map(p => p.name.replace('กรุงเทพมหานคร', 'กรุงเทพฯ'));
        return { title: `ฝนกำลังตกใน ${num(a.count)} จังหวัด`, sub: `${levelInfo(a.level).th}ที่${names[0] || ''}${names.length > 1 ? ' · ' + names.slice(1).join(' · ') : ''}` };
    }

    /* ---- แถบเตือนบนแผนที่ + อนิเมชัน ---- */
    function renderAlert() {
        const box = $('rainAlert');
        const a = alertNow;
        const rank = a ? rankOf(a) : -1;
        const snoozed = snooze.until > Date.now() && rank <= (snooze.rank ?? -1);
        if (!opt.alert || !a || a.kind === 'none' || snoozed) {
            if (!box.hidden) { box.hidden = true; updateInsetsSoon(); }
            if (!a || a.kind === 'none') shownRank = 0;
            return;
        }
        const text = alertText(a), info = levelInfo(a.level);
        $('rainAlertTitle').textContent = text.title;
        $('rainAlertSub').textContent = text.sub;
        box.style.setProperty('--c', info.color);
        box.dataset.kind = a.kind;
        box.dataset.level = String(a.level);
        const first = box.hidden;
        box.hidden = false;
        if (first) updateInsetsSoon();
        // เล่นฝนตกเต็มแผนที่เมื่อเตือนครั้งแรก หรือเมื่อสถานการณ์ขยับขึ้น (เช่น จาก "ที่อื่นในประเทศ" เป็น "ใกล้คุณ")
        if ((first || rank > shownRank) && opt.fx && !document.hidden) H.RainFx.play(a.level, a.kind === 'near' ? 14000 : 8000);
        shownRank = rank;
    }
    function goAlert() {
        const a = alertNow;
        if (!a || a.kind === 'none') return;
        FL.gaugePeriod = 'r1h';
        H.store.set('gaugePeriod', 'r1h');
        if (!LAYERS.radar.get()) LAYERS.radar.set(true);
        Promise.resolve(LAYERS.gauges.set(true)).then(refreshLayerUi);
        if (a.target) H.Map.focus(a.target, a.kind === 'country' ? 9 : 11);
        setTopic('rain');
        if (isMobile()) setSnap('peek');
    }
    function dismissAlert() {
        snooze.until = Date.now() + SNOOZE_MS;
        snooze.rank = alertNow ? rankOf(alertNow) : 0;
        try { sessionStorage.setItem('hub.rainSnooze', JSON.stringify(snooze)); } catch (e) { /* โหมดส่วนตัว */ }
        H.RainFx.stop();
        renderAlert();
        toast('ปิดการเตือนฝน 30 นาที — จะเตือนอีกครั้งถ้าฝนเข้าใกล้กว่าเดิม');
    }

    /* ---- การ์ด "ฝนตอนนี้ทั่วประเทศ" ในแผงฝน/พายุ ---- */
    function renderCard() {
        const box = $('rainNowSummary');
        $('optRainAlert').checked = opt.alert;
        $('optRainFx').checked = opt.fx;
        $('optRainFx').disabled = !H.RainFx.allowed();
        $('rainHomeLine').innerHTML = home
            ? `จุดเฝ้าฝน: <b>ตำแหน่งของเครื่องนี้</b>${home.at ? ' <small>(' + H.fmtTime(home.at) + ' น.)</small>' : ''}`
            : (H.store.get('rainLocate', true) ? 'ยังไม่ทราบตำแหน่งของเครื่อง — เตือนแบบภาพรวมทั้งประเทศ' : 'ปิดการใช้ตำแหน่งไว้ — เตือนแบบภาพรวมทั้งประเทศ');
        $('rainHomeSet').innerHTML = `<i class="fa-solid fa-location-arrow"></i> ${home ? 'อัปเดตตำแหน่ง' : 'ใช้ตำแหน่งของเครื่อง'}`;
        $('rainHomeReset').hidden = !home;
        if (!nowData) { box.innerHTML = nowData === false ? A.errorHtml('โหลดข้อมูลฝนไม่ได้', 'retry-rain-now') : A.loadingHtml('กำลังตรวจฝนทั่วประเทศ…'); return; }
        const d = nowData, list = d.provinces || [], a = alertNow || { kind: 'none', level: 0 };
        const head = a.kind === 'none' ? esc(d.summary) : esc(alertText(a).title) + (a.kind !== 'country' ? ` <small>ทั่วประเทศฝนตก ${num(list.length)} จังหวัด</small>` : '');
        const shown = showAll ? list : list.slice(0, 12);
        const row = p => {
            const info = levelInfo(p.level);
            const facts = [p.stations ? `สถานีวัดได้ ${num(p.stations)} แห่ง สูงสุด ${num(p.max1h, 1)} มม./ชม.` : '', p.cells ? `เรดาร์ ~${num(p.cells * 120)} ตร.กม.` : ''].filter(Boolean).join(' · ');
            return `<li><button type="button" data-rain-prov="${esc(p.name)}"><i class="lg-dot" style="--c:${info.color}"></i>
                <span><b>${esc(p.name)}</b><small>${esc(facts)}</small></span><time>${info.th.replace('ฝน', '')}</time></button></li>`;
        };
        const radar = d.radar || {}, g = d.gauges || {};
        box.innerHTML = `<p class="layer-count${a.kind === 'near' ? ' rain-near' : ''}"><strong>${head}</strong></p>
            ${list.length ? `<ul class="report-list">${shown.map(row).join('')}</ul>
                ${list.length > 12 ? `<button type="button" class="btn btn-sm btn-block" data-action="rain-more">${showAll ? 'ย่อรายการ' : `ดูทั้งหมด ${num(list.length)} จังหวัด`}</button>` : ''}` : ''}
            <ul class="legend-rows rain-levels">${H.RAIN_NOW.slice(1).map(l => `<li><i class="lg-dot" style="--c:${l.color}"></i><span>${l.th} <em>${l.range}</em></span></li>`).join('')}</ul>
            <p class="panel-note">เรดาร์ ${radar.time && !radar.stale ? H.fmtTime(Date.parse(radar.time)) + ' น.' : 'ไม่มีภาพล่าสุด'} · สถานีวัดล่าสุด ${g.latest ? H.fmtTime(H.thaiTime(g.latest)) + ' น.' : '–'} (${num(g.wet)} จาก ${num(g.fresh)} สถานีที่รายงานในชั่วโมงนี้)${d.stale ? ' · ข้อมูลเดิม รอบล่าสุดดึงไม่สำเร็จ' : ''}<br>${esc(d.note || '')}</p>`;
    }

    /* ---- ดึงข้อมูล ---- */
    async function refresh(force = false) {
        // เครื่องอาจเคลื่อนที่ — ขอตำแหน่งใหม่เงียบ ๆ เมื่อค่าเดิมเก่ากว่า 10 นาที
        if (home && Date.now() - (home.at || 0) > 600000) locateDevice(true);
        if (busy) return;
        if (!force && Date.now() - lastAt < POLL_MS - 3000) return;
        busy = true; lastAt = Date.now();
        try {
            nowData = await H.loadRainNow();
            alertNow = evaluate(nowData);
        } catch (e) {
            if (!nowData) nowData = false;
        } finally { busy = false; }
        renderAlert();
        if (body.dataset.topic === 'rain') renderCard();
        H.emit('rain:now', { data: nowData || null, alert: alertNow });
    }
    const wanted = () => opt.alert || body.dataset.topic === 'rain';
    function setHome(next) {
        home = next;
        H.store.set('rainHome', next ? { lat: next.lat, lng: next.lng, at: next.at } : null);
        if (nowData) alertNow = evaluate(nowData);
        renderAlert(); renderCard();
        H.emit('device:located', next ? [next.lat, next.lng] : null);
    }
    /**
     * ขอตำแหน่งของเครื่องจากเบราว์เซอร์ — silent = ไม่แจ้งเมื่อไม่สำเร็จ (ตอนเข้าเว็บและตอนอัปเดตตามรอบ)
     * เก็บแบบปัดเหลือ ~100 เมตร ในเบราว์เซอร์นี้เท่านั้น
     */
    function locateDevice(silent) {
        if (!navigator.geolocation) { if (!silent) toast('เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง'); return; }
        if (locating) return;
        locating = true;
        $('rainHomeSet').disabled = true;
        navigator.geolocation.getCurrentPosition(pos => {
            locating = false; $('rainHomeSet').disabled = false;
            const first = !home;
            setHome({ lat: Math.round(pos.coords.latitude * 1000) / 1000, lng: Math.round(pos.coords.longitude * 1000) / 1000, at: Date.now() });
            if (!silent || first) toast('เตือนฝนตามตำแหน่งของเครื่องนี้แล้ว');
        }, err => {
            locating = false; $('rainHomeSet').disabled = false;
            if (home) home.at = Date.now();   // ไม่ถามซ้ำถี่ ๆ เมื่อหาตำแหน่งไม่ได้
            if (!silent) toast(err.code === 1 ? 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง — เปิดสิทธิ์ตำแหน่งของเว็บนี้ในเบราว์เซอร์แล้วลองใหม่' : 'หาตำแหน่งไม่ได้ในขณะนี้');
            else renderCard();
        }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
    }

    /* ---- ลงทะเบียน ---- */
    A.onTopic('rain', () => { renderCard(); refresh(); });
    A.onAction('retry-rain-now', () => { nowData = null; renderCard(); refresh(true); });
    A.onAction('rain-more', () => { showAll = !showAll; renderCard(); });
    A.onClick('rain-prov', name => {
        const p = nowData && (nowData.provinces || []).find(x => x.name === name);
        if (!p || p.lat == null) return;
        if (!LAYERS.radar.get()) LAYERS.radar.set(true);
        H.Map.focus([p.lat, p.lng], 9);
        if (isMobile()) setSnap('peek');
    });
    A.onInit(() => {
        $('rainAlertGo').addEventListener('click', goAlert);
        $('rainAlertClose').addEventListener('click', dismissAlert);
        $('optRainAlert').addEventListener('change', e => {
            opt.alert = e.target.checked; H.store.set('rainAlert', opt.alert);
            if (opt.alert) { snooze.until = 0; refresh(true); } else H.RainFx.stop();
            renderAlert();
        });
        $('optRainFx').addEventListener('change', e => {
            opt.fx = e.target.checked; H.store.set('rainFx', opt.fx);
            if (!opt.fx) H.RainFx.stop();
            else if (alertNow && alertNow.kind !== 'none') H.RainFx.play(alertNow.level, 6000);
        });
        $('rainHomeSet').addEventListener('click', () => { H.store.set('rainLocate', true); locateDevice(false); });
        $('rainHomeReset').addEventListener('click', () => { H.store.set('rainLocate', false); setHome(null); toast('เลิกใช้ตำแหน่งของเครื่อง — เตือนแบบภาพรวมทั้งประเทศ'); });
        // กด "ตรวจใกล้ฉัน" แล้วได้ตำแหน่งละเอียดกว่า — ใช้ค่านั้นด้วย
        H.on('user:located', ll => { if (H.store.get('rainLocate', true)) setHome({ lat: Math.round(ll[0] * 1000) / 1000, lng: Math.round(ll[1] * 1000) / 1000, at: Date.now() }); });
        document.addEventListener('visibilitychange', () => { if (!document.hidden && wanted()) refresh(); });
    });
    A.onStart(() => {
        // ขอตำแหน่งของเครื่องตอนเข้าเว็บ (เบราว์เซอร์จะถามสิทธิ์ครั้งแรก) — ผู้ใช้ที่กด "เลิกใช้ตำแหน่ง" ไว้จะไม่ถูกถามอีก
        if (opt.alert && H.store.get('rainLocate', true)) setTimeout(() => locateDevice(true), 1200);
        if (wanted()) setTimeout(() => refresh(true), 1500);   // หลังชั้นข้อมูลหลักเริ่มโหลดไปแล้ว
        setInterval(() => { if (!document.hidden && wanted()) refresh(); }, 30000);
    });

    Object.assign(A, { refreshRain: () => refresh(true), devicePoint: () => (home ? [home.lat, home.lng] : null) });
})();
