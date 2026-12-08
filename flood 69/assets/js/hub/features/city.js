/**
 * Camera Hub — เมืองเคลื่อนไหว (ภาพจำลอง) · วิทยุสื่อสารจำลอง · หน่วยฉุกเฉิน
 *
 * ชั้น citylife (ซูม 11 ขึ้นไป — ซูม 15 ขึ้นไปรวมถนนซอย):
 *   โหลดโครงข่ายถนนจริงของ OpenStreetMap ตามแผ่นที่อยู่ในจอ (api/city.php?src=net) ส่งให้ H.CitySim (citysim.js)
 *   ระดับจราจรจริงของ Longdo (api/longdo.php?src=flow) ใช้ปรับความเร็ว/ความถี่ของรถบนถนนสายหลัก
 *   สถานีตำรวจ โรงพยาบาล สถานีดับเพลิงจริง (api/city.php?src=units) = ฐานของหน่วยฉุกเฉินจำลอง
 *   เหตุจริง (เหตุบนถนนของ Longdo/iTIC และเหตุการณ์จากข่าว) ในบริเวณ = เรียกหน่วยที่ใกล้ที่สุดไปตามเส้นทางบนโครงข่าย
 *   แผงวิทยุ: ข้อความวิทยุจำลอง · เลือกคัน (แตะที่รถฉุกเฉิน) → เรียกวิทยุ / สั่งไปจุดบนแผนที่ / ติดตาม / กลับฐาน · อ่านออกเสียงได้ (ปิดไว้ตั้งต้น)
 *   ทุกคันเป็นภาพจำลอง ไม่ใช่ตำแหน่งรถจริง — ป้ายกำกับแสดงตลอดเวลาที่เปิดชั้นนี้
 * ชั้น units: สถานีตำรวจ · โรงพยาบาล · สถานีดับเพลิง จาก OpenStreetMap ซูม 10 ขึ้นไป · เลือกประเภทได้
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, sync, toast, nearCamButtons, isMobile, FL } = A;

    const UNIT = {
        police:   { th: 'สถานีตำรวจ', color: '#3b82f6', icon: 'fa-building-shield', call: '191' },
        hospital: { th: 'โรงพยาบาล', color: '#f43f5e', icon: 'fa-hospital', call: '1669' },
        fire:     { th: 'สถานีดับเพลิง', color: '#fb923c', icon: 'fa-fire-extinguisher', call: '199' }
    };
    const KINDS = Object.keys(UNIT);
    FL.unitKinds = new Set((H.store.get('unitKinds', KINDS) || KINDS).filter(k => UNIT[k]));
    if (!FL.unitKinds.size) FL.unitKinds = new Set(KINDS);
    const INC_TH = { accident: 'อุบัติเหตุ', fire: 'ไฟไหม้', closure: 'ปิดถนน/เบี่ยงจราจร', protest: 'การชุมนุม' };

    // แผ่นที่ครอบคลุมจอ (ไม่เกิน max แผ่น เรียงจากใกล้กลางจอ)
    function tilesInView(z, max, pad = 0) {
        const map = H.Map.map, b = map.getBounds().pad(pad), n = 1 << z;
        const tx = lng => Math.floor((lng + 180) / 360 * n);
        const ty = lat => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
        const c = map.getCenter(), cx = tx(c.lng), cy = ty(c.lat), out = [];
        for (let x = tx(b.getWest()); x <= tx(b.getEast()); x++) for (let y = ty(b.getNorth()); y <= ty(b.getSouth()); y++) out.push([x, y, Math.hypot(x - cx, y - cy)]);
        return out.sort((a, b2) => a[2] - b2[2]).slice(0, max);
    }

    /* ---------------- หน่วยฉุกเฉิน (OSM) ---------------- */
    const unitTiles = new Map();
    async function unitsInView() {
        const tiles = tilesInView(10, 4);
        await Promise.all(tiles.map(async ([x, y]) => {
            const key = x + '/' + y;
            if (unitTiles.has(key)) return;
            try { unitTiles.set(key, (await H.loadUnitsTile(x, y)).items || []); } catch (e) { /* แผ่นนี้ลองใหม่รอบหน้า */ }
        }));
        const seen = new Set(), out = [];
        for (const [x, y] of tiles) for (const u of unitTiles.get(x + '/' + y) || []) {
            const k = u.kind + u.lat + ',' + u.lng;
            if (!seen.has(k)) { seen.add(k); out.push(u); }
        }
        return out;
    }
    async function drawUnits() {
        if (!FL.units) return;
        if (H.Map.map.getZoom() < 10) { H.Map.setPoi('units', null); return; }
        const list = await unitsInView();
        if (!FL.units) return;
        H.Map.setPoi('units', list.filter(u => FL.unitKinds.has(u.kind)), { event: 'map:clickUnit', minPinZoom: 13, max: 90, viewOnly: true,
            attribution: 'หน่วยฉุกเฉิน: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
            tip: u => `<strong>${esc(u.name)}</strong>`,
            style: u => ({ color: UNIT[u.kind].color, icon: UNIT[u.kind].icon, r: u.kind === 'hospital' ? 4.5 : 4, rank: u.kind === 'hospital' ? 3 : u.kind === 'fire' ? 2 : 1, pinZoom: 13 }) });
        A.renderSubs('units');
    }
    async function setUnits(on) {
        FL.units = on;
        sync(['layerUnits'], on);
        if (!on) { H.Map.setPoi('units', null); return; }
        if (H.Map.map.getZoom() < 10) toast('สถานีตำรวจ โรงพยาบาล และสถานีดับเพลิง แสดงเมื่อซูมระดับจังหวัดขึ้นไป (ซูม 10+)');
        await drawUnits();
    }
    const unitPopup = u => `<div class="pop"><span class="wchip" style="--w:${UNIT[u.kind].color}">${esc(UNIT[u.kind].th)}</span>
        <h3>${esc(u.name)}</h3>
        <p class="pop-sub">โทรฉุกเฉิน ${UNIT[u.kind].call}${u.kind === 'hospital' && u.er ? ' · OpenStreetMap ระบุว่ามีห้องฉุกเฉิน' : ''} · ตำแหน่งตามที่บันทึกใน OpenStreetMap อาจไม่ครบหรือไม่เป็นปัจจุบัน</p>
        <a class="pop-link" href="tel:${UNIT[u.kind].call}"><i class="fa-solid fa-phone"></i> โทร ${UNIT[u.kind].call}</a>
        ${nearCamButtons(u.lat, u.lng, 2)}</div>`;

    /* ---------------- เมืองเคลื่อนไหว ---------------- */
    let cityTicket = 0, longdoOn = null, flowLines = new Map();
    async function loadCity() {
        if (!FL.citylife) return;
        const ticket = ++cityTicket, map = H.Map.map, z = map.getZoom();
        if (z < 11) { renderBadge('far'); return; }
        renderBadge('on');
        const add = d => { if (ticket === cityTicket && FL.citylife && d) { H.CitySim.addNetwork(d); renderBadge('on'); } };
        // โครงข่าย: ถนนสายหลัก/รถไฟ/แม่น้ำ (แผ่นซูม 12) ก่อน แล้วถนนซอย (แผ่นซูม 14) เมื่อซูม 15 ขึ้นไป — ใส่ทีละแผ่นเมื่อมาถึง รถขึ้นทันที
        const main = tilesInView(12, z >= 13 ? 6 : 9, 0.15).map(([x, y]) => H.loadNetTile('main', x, y).then(add, () => null));
        const minor = z >= 15 ? tilesInView(14, H.PERF.light ? 4 : 6, 0.1).map(([x, y]) => H.loadNetTile('minor', x, y).then(add, () => null)) : [];
        await Promise.all(main.concat(minor));
        if (ticket !== cityTicket || !FL.citylife) return;
        // ระดับจราจรจริง (Longdo) ของถนนสายหลัก
        if (longdoOn === null) { try { longdoOn = !!(await H.loadLongdoStatus()).active; } catch (e) { longdoOn = false; } }
        if (longdoOn) {
            await Promise.all(tilesInView(12, 6).map(async ([x, y]) => { try { const d = await H.loadFlowTile(x, y, false); if (d && d.lines) flowLines.set(x + '/' + y, d.lines); } catch (e) { /* ไม่มีข้อมูลแผ่นนี้ */ } }));
            if (ticket === cityTicket && flowLines.size) H.CitySim.setFlow([...flowLines.values()].flat());
        }
        // ฐานหน่วยฉุกเฉิน + เหตุจริงในบริเวณ
        if (z >= 12) {
            try { H.CitySim.setUnits(await unitsInView()); } catch (e) { /* ไม่มีฐานในบริเวณนี้ */ }
            if (ticket !== cityTicket || !FL.citylife) return;
            feedIncidents();
        }
        renderBadge('on');
    }
    async function feedIncidents() {
        if (!FL.citylife || H.Map.map.getZoom() < 12) return;
        const list = [], area = H.Map.map.getBounds().pad(0.5);
        try {
            const ev = await H.loadEvents();
            for (const it of ev.items || []) {
                if (!INC_TH[it.cat] || it.phase !== 'now' || !['point', 'venue', 'place'].includes(it.precision) || !area.contains([it.lat, it.lng])) continue;
                list.push({ id: 'ev:' + it.id, kind: it.cat, th: INC_TH[it.cat], place: (it.place || it.title).slice(0, 50), lat: it.lat, lng: it.lng });
            }
        } catch (e) { /* ไม่มีเหตุการณ์จากข่าว */ }
        try {
            const inc = await H.loadIncidents();
            const map = { accident: 'accident', fire: 'fire', roadclosed: 'closure' };
            for (const it of inc.items || []) {
                const kind = map[it.kind];
                if (!kind || !H.hasLL(it) || !area.contains([it.lat, it.lng])) continue;
                list.push({ id: 'inc:' + it.id, kind, th: INC_TH[kind], place: String(it.title || '').slice(0, 50), lat: it.lat, lng: it.lng });
            }
        } catch (e) { /* ไม่มีเหตุบนถนน */ }
        H.CitySim.incidents(list);
    }
    function renderBadge(state) {
        const el = $('cityBadge');
        if (!FL.citylife) { el.hidden = true; return; }
        el.hidden = false;
        const st = H.CitySim.stats();
        el.innerHTML = state === 'far'
            ? '<i class="fa-solid fa-car-side"></i> <b>เมืองเคลื่อนไหว</b> — ซูมเข้าระดับอำเภอ/เมือง (11 ขึ้นไป) เพื่อดูรถวิ่ง · ซูม 15 ขึ้นไปเห็นถนนซอย'
            : `<i class="fa-solid fa-car-side"></i> <b>ภาพจำลอง</b> — รถวิ่งบนถนนจริงของ OpenStreetMap ${st.edges ? `(${Math.round(st.edges / 2).toLocaleString('th-TH')} ช่วงถนน)` : '(กำลังโหลดถนน…)'}${st.congested ? ' · ช้า/ถี่ตามสภาพจราจรจริงของ Longdo' : ''} · เร่งเวลา ×6`
              + ` · หน่วยฉุกเฉินจำลอง ${st.units} คันประจำสถานีจริง${st.busy ? ` (ออกเหตุ ${st.busy})` : ''} · <u>ไม่ใช่ตำแหน่งรถจริง</u>`;
    }
    function setCityLife(on) {
        FL.citylife = on;
        sync(['layerCityLife'], on);
        $('radioPanel').hidden = !on;
        if (!on) { cityTicket++; H.CitySim.stop(); selectUnit(null); renderBadge(); return; }
        H.CitySim.start();
        if (H.Map.map.getZoom() < 11) toast('เมืองเคลื่อนไหว: ซูมเข้าระดับเมือง (11 ขึ้นไป) เพื่อดูรถวิ่ง');
        return loadCity();
    }

    /* ---------------- วิทยุจำลอง ---------------- */
    const radioLog = [];
    let voice = H.store.get('cityVoice', false), pendingSend = null, selected = null, cardTimer = null;
    function speak(text) {
        if (!voice || !('speechSynthesis' in window)) return;
        try {
            if (window.speechSynthesis.pending || window.speechSynthesis.speaking) window.speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(text.replace(/ว\.4/g, 'ว สี่'));
            u.lang = 'th-TH'; u.rate = 1.1;
            const th = window.speechSynthesis.getVoices().find(v => /^th/i.test(v.lang));
            if (th) u.voice = th;
            window.speechSynthesis.speak(u);
        } catch (e) { /* เบราว์เซอร์ไม่รองรับเสียงอ่าน */ }
    }
    function renderRadio() {
        $('radioLog').innerHTML = radioLog.length ? radioLog.slice(0, 30).map(m => `<li class="rl-${m.kind}"><time>${new Date(m.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time><b>${esc(m.from)}</b><span>${esc(m.text)}</span></li>`).join('')
            : '<li class="rl-info"><span>ยังไม่มีข้อความ — หน่วยฉุกเฉินจำลองจะรายงานเมื่อมีเหตุในบริเวณ หรือแตะรถฉุกเฉินแล้วกด "เรียกวิทยุ"</span></li>';
    }
    function renderCard() {
        const box = $('radioUnit');
        const info = selected ? H.CitySim.unitInfo(selected) : null;
        if (!info) { box.hidden = true; return; }
        box.hidden = false;
        const following = H.CitySim.following() === info.id;
        box.innerHTML = `<div class="ru-head"><span class="ru-ic ru-${info.kind}"><i class="fa-solid ${info.kind === 'police' ? 'fa-car-on' : info.kind === 'ambulance' ? 'fa-truck-medical' : 'fa-truck-droplet'}"></i></span>
                <div><b>${esc(info.sign)}</b><small>${esc(info.th)} จำลอง · ฐาน ${esc(info.station)}</small></div>
                <button type="button" class="icon-btn" data-action="radio-unselect" aria-label="ปิด"><i class="fa-solid fa-xmark"></i></button></div>
            <p class="ru-status"><em class="ru-st ru-st-${info.status}">${esc(info.statusTh)}</em> ${esc(info.road)}${info.eta ? ` · ถึงราว ${info.eta} นาที` : ''}${info.job && !['patrol', 'standby'].includes(info.status) ? `<br><small>งาน: ${esc(info.job.th)} — ${esc(info.job.place)}</small>` : ''}</p>
            <div class="ru-btns"><button type="button" class="btn btn-sm btn-primary" data-action="radio-call"><i class="fa-solid fa-walkie-talkie"></i> เรียกวิทยุ</button>
                <button type="button" class="btn btn-sm${pendingSend ? ' is-armed' : ''}" data-action="radio-send"><i class="fa-solid fa-location-crosshairs"></i> ${pendingSend ? 'แตะจุดบนแผนที่…' : 'สั่งไปที่จุด'}</button>
                <button type="button" class="btn btn-sm" data-action="radio-follow" aria-pressed="${following}"><i class="fa-solid fa-video"></i> ${following ? 'เลิกติดตาม' : 'ติดตาม'}</button>
                <button type="button" class="btn btn-sm" data-action="radio-recall"><i class="fa-solid fa-house-flag"></i> กลับฐาน</button></div>`;
    }
    function selectUnit(u) {
        selected = u;
        pendingSend = null;
        H.CitySim.select(u);
        if (!u) H.CitySim.follow(null);
        renderCard();
        clearInterval(cardTimer);
        if (u) cardTimer = setInterval(renderCard, 1000);
        if (u && isMobile()) $('radioPanel').classList.remove('collapsed');
    }

    let moveTimer = null;
    A.layer('citylife', { get: () => !!FL.citylife, set: setCityLife });
    A.layer('units', { get: () => !!FL.units, set: setUnits });
    A.onAction('radio-call', () => { if (selected) H.CitySim.call(selected.id); });
    A.onAction('radio-recall', () => { if (selected) H.CitySim.recall(selected.id); });
    A.onAction('radio-follow', () => { if (!selected) return; H.CitySim.follow(H.CitySim.following() === selected.id ? null : selected.id); renderCard(); });
    A.onAction('radio-send', () => { if (!selected) return; pendingSend = pendingSend ? null : selected.id; renderCard(); if (pendingSend) toast('แตะจุดบนแผนที่ที่ต้องการสั่งให้หน่วยนี้ไป'); });
    A.onAction('radio-unselect', () => selectUnit(null));
    A.onAction('radio-collapse', () => $('radioPanel').classList.toggle('collapsed'));
    A.onAction('radio-voice', btn => {
        voice = !voice;
        H.store.set('cityVoice', voice);
        btn.setAttribute('aria-pressed', String(voice));
        if (voice) speak('เปิดเสียงวิทยุจำลอง');
        else if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    });
    A.onEscape(() => { if (!pendingSend && !selected) return false; if (pendingSend) { pendingSend = null; renderCard(); } else selectUnit(null); return true; });
    A.onInit(() => {
        $('layerCityLife').addEventListener('change', e => Promise.resolve(setCityLife(e.target.checked)).then(A.refreshLayerUi));
        $('layerUnits').addEventListener('change', e => Promise.resolve(setUnits(e.target.checked)).then(A.refreshLayerUi));
        $('radioVoice').setAttribute('aria-pressed', String(voice));
        renderRadio();
        H.Map.map.on('moveend', () => {
            clearTimeout(moveTimer);
            moveTimer = setTimeout(() => { if (FL.citylife) loadCity(); if (FL.units) drawUnits(); }, 450);
        });
        H.Map.map.on('click', e => {
            if (!FL.citylife) return;
            if (pendingSend) {
                const id = pendingSend;
                pendingSend = null;
                H.CitySim.sendTo(id, e.latlng.lat, e.latlng.lng);
                renderCard();
                return;
            }
            const u = H.CitySim.pick(e.containerPoint);
            if (u) selectUnit(u);
        });
        H.on('map:clickUnit', u => H.Map.popup([u.lat, u.lng], unitPopup(u)));
        H.on('city:radio', m => {
            radioLog.unshift(m);
            radioLog.length = Math.min(radioLog.length, 60);
            if (FL.citylife) { renderRadio(); speak(`${m.from}. ${m.text}`); }
        });
        H.on('events:update', () => feedIncidents());
        H.on('incidents:update', () => feedIncidents());
        A.sub('units', {
            items: () => KINDS.map(k => ({ v: k, th: UNIT[k].th, color: UNIT[k].color, icon: UNIT[k].icon })),
            get: () => FL.unitKinds,
            apply: set => { FL.unitKinds = set; H.store.set('unitKinds', [...set]); drawUnits(); }
        });
    });
})();
