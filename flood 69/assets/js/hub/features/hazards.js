/**
 * Camera Hub — ภัยพิบัติ: แผ่นดินไหว · สภาพอากาศ (อุณหภูมิ ฝน เมฆ ลม ความกดอากาศ) · น้ำในเขื่อน · แผนที่อากาศ Windy
 *
 * แผง "ภัยพิบัติ" และชั้นข้อมูล quakes / temps / dams
 * แถบเตือนแผ่นดินไหว: ขึ้นเมื่อมีเหตุในไทย (ขนาด 3.0+) ประเทศรอบข้าง (5.0+) หรือที่ใดในโลก (7.0+) ภายใน 12 ชั่วโมง — ปิดแล้วไม่ขึ้นซ้ำสำหรับเหตุเดิม
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, isMobile, setSnap, setTopic, nearCamButtons, updateInsetsSoon, LAYERS, FL, body } = A;

    const data = { quakes: null, temps: null, dams: null };
    FL.quakeRange = H.store.get('quakeRange', 'region');
    FL.tempMetric = H.store.get('tempMetric', 'temp');

    /* =====================================================================
     * แผ่นดินไหว
     * ===================================================================== */
    const MAG = [
        { min: 7, th: 'รุนแรงมาก', color: '#b91c1c' }, { min: 6, th: 'รุนแรง', color: '#ef4444' }, { min: 5, th: 'ปานกลาง', color: '#f97316' },
        { min: 4, th: 'ค่อนข้างเล็ก', color: '#f59e0b' }, { min: 3, th: 'เล็ก', color: '#facc15' }, { min: -9, th: 'เล็กมาก', color: '#94a3b8' }
    ];
    const magInfo = m => MAG.find(x => m >= x.min);
    const REGION = { th: 'ในประเทศไทย', near: 'ประเทศรอบข้าง', world: 'ที่อื่นในเอเชีย/โลก' };
    const ageMs = it => Date.now() - Date.parse(it.t);
    const quakeStyle = it => {
        const fresh = ageMs(it) < 86400000;
        return { color: magInfo(it.mag).color, label: it.mag.toFixed(1), r: Math.max(3, it.mag * 1.9), opacity: fresh ? 0.95 : 0.55,
            rank: it.mag * 10 + (fresh ? 30 : 0) + (it.region === 'th' ? 25 : 0), strong: it.mag >= 5, pinZoom: it.mag >= 5 ? 3 : it.region === 'th' ? 6 : 5 };
    };
    const quakeList = d => d.items.filter(it => (FL.quakeRange === 'all' || it.region !== 'world') && H.Time.within(it.t));
    H.Time.feed('quakes', () => (data.quakes ? data.quakes.items.filter(it => FL.quakeRange === 'all' || it.region !== 'world').map(it => Date.parse(it.t)) : []));
    async function setQuakes(on) {
        FL.quakes = on;
        sync(['optQuakes', 'layerQuakes'], on);
        document.querySelectorAll('#quakeRange .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.qr === FL.quakeRange)));
        const box = $('quakesSummary');
        if (!on) { H.Map.setPoi('quakes', null); box.innerHTML = '<p class="panel-note">แผ่นดินไหว 7 วันล่าสุดในไทย ประเทศรอบข้าง และเหตุใหญ่ทั่วโลก จากกรมอุตุนิยมวิทยาและ USGS</p>'; return; }
        if (!data.quakes) box.innerHTML = loadingHtml('กำลังโหลดแผ่นดินไหว…');
        try {
            const d = data.quakes = await H.loadQuakes();
            if (!FL.quakes) return;
            const list = quakeList(d);
            H.Map.setPoi('quakes', list, { event: 'map:clickQuake', minPinZoom: 5, max: 70, style: quakeStyle,
                attribution: 'แผ่นดินไหว: <a href="https://earthquake.tmd.go.th/" target="_blank" rel="noopener">กรมอุตุนิยมวิทยา</a> · <a href="https://earthquake.usgs.gov/" target="_blank" rel="noopener">USGS</a>' });
            const day = list.filter(it => ageMs(it) < 86400000);
            const inRegion = r => list.filter(it => it.region === r).length;
            box.innerHTML = `<p class="layer-count"><strong>${num(list.length)}</strong> ครั้งใน ${H.Time.label()} ล่าสุด <small>${H.Time.hours > 24 ? '24 ชม. ล่าสุด ' + num(day.length) + ' ครั้ง · ' : ''}ในไทย ${num(inRegion('th'))} · รอบข้าง ${num(inRegion('near'))}${FL.quakeRange === 'all' ? ' · ที่อื่น ' + num(inRegion('world')) : ''}${H.Time.hours < 168 ? ' · ข้อมูลมีย้อนหลัง 7 วัน (เปลี่ยนที่ปุ่มช่วงเวลา)' : ''}</small></p>
                <ul class="report-list">${list.slice(0, 12).map(it => `<li><button type="button" data-quake="${esc(it.id)}">
                    <i class="mag-dot" style="--c:${magInfo(it.mag).color}">${it.mag.toFixed(1)}</i>
                    <span><b>${esc(it.place)}</b><small>${REGION[it.region]} · ลึก ${it.depth != null ? num(it.depth) + ' กม.' : '–'}${it.tsunami ? ' · มีประกาศเกี่ยวกับสึนามิ' : ''}</small></span>
                    <time>${H.fmtAge(ageMs(it)).replace('ที่แล้ว', '')}</time></button></li>`).join('')}</ul>
                <p class="panel-note">${esc(d.note)} · ดึงข้อมูล ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.quakes && !data.quakes) box.innerHTML = errorHtml('โหลดข้อมูลแผ่นดินไหวไม่ได้', 'retry-quakes');
        }
    }
    /**
     * ประมาณระดับความรุนแรงของการสั่น (MMI) ที่ระยะห่างจากจุดเหนือศูนย์กลาง — ตามแนวสมการทำนายความรุนแรงของ Allen, Wald & Worden (2012)
     * สำหรับแผ่นดินไหวตื้นในเปลือกโลก ใช้ระยะถึงจุดกำเนิด (รวมความลึก) · เป็นค่าเฉลี่ยโดยประมาณ ไม่รวมผลของชั้นดินอ่อนและอาคารสูง
     */
    const mmiAt = (mag, depth, km) => { const r = Math.hypot(km, depth > 0 ? depth : 10); return 2.085 + 1.428 * mag - 1.402 * Math.log(Math.sqrt(r * r + (1 + 0.078 * Math.exp(mag - 5)) ** 2)); };
    const IMPACT = [
        { mmi: 6, th: 'สั่นแรง อาจเกิดความเสียหาย', color: '#ef4444' },
        { mmi: 4.5, th: 'สั่นชัดเจน ของในบ้านสั่นไหว', color: '#f97316' },
        { mmi: 3, th: 'รู้สึกได้ โดยเฉพาะบนอาคารสูง', color: '#facc15' }
    ];
    /** รัศมี (กม.) ที่ความรุนแรงยังถึงระดับ mmi — 0 = ไม่ถึงแม้ที่จุดเหนือศูนย์กลาง */
    function impactRadius(it, mmi) {
        if (mmiAt(it.mag, it.depth, 0) < mmi) return 0;
        let lo = 0, hi = 3000;
        for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (mmiAt(it.mag, it.depth, mid) >= mmi) lo = mid; else hi = mid; }
        return lo;
    }
    const impactOf = it => IMPACT.map(lv => ({ ...lv, km: impactRadius(it, lv.mmi) })).filter(lv => lv.km >= 1);
    let quakeRings = null;
    function drawImpact(it) {
        if (quakeRings) { H.Map.map.removeLayer(quakeRings); quakeRings = null; }
        const rings = it ? impactOf(it) : [];
        if (!rings.length) return;
        quakeRings = L.layerGroup();
        // วงกว้างก่อน ให้วงแคบ (แรงกว่า) อยู่บน
        for (const lv of [...rings].reverse()) {
            L.circle([it.lat, it.lng], { radius: lv.km * 1000, pane: 'bounds', color: lv.color, weight: 1.5, opacity: 0.9, fillColor: lv.color, fillOpacity: 0.07, dashArray: lv.mmi < 4.5 ? '6 6' : null, interactive: false }).addTo(quakeRings);
        }
        quakeRings.addTo(H.Map.map);
    }
    /** จังหวัดและเมืองรอบข้างที่อยู่ในรัศมีของแต่ละระดับ (ใช้จุดกลางจังหวัดจากชั้นสภาพอากาศ ถ้าโหลดไว้แล้ว) */
    function impactPlaces(it, rings) {
        const places = (data.temps || over.t || { items: [] }).items;
        if (!places.length || !rings.length) return '';
        const rows = [];
        let inner = 0;
        for (const lv of rings) {
            const names = places.filter(p => { const d = H.km([it.lat, it.lng], [p.lat, p.lng]); return d <= lv.km && d > inner; }).sort((a, b) => H.km([it.lat, it.lng], [a.lat, a.lng]) - H.km([it.lat, it.lng], [b.lat, b.lng])).map(p => p.name);
            inner = lv.km;
            if (names.length) rows.push(`<li><i class="lg-dot" style="--c:${lv.color}"></i><span>${esc(names.slice(0, 14).join(' '))}${names.length > 14 ? ` และอีก ${num(names.length - 14)} แห่ง` : ''}</span></li>`);
        }
        return rows.length ? `<ul class="legend-rows impact-places">${rows.join('')}</ul>` : '<p class="pop-sub">ไม่มีจุดกลางจังหวัดอยู่ในรัศมีที่ประมาณได้</p>';
    }
    function impactHtml(it) {
        const rings = impactOf(it);
        if (!rings.length) return '<p class="pop-sub">ขนาดและความลึกระดับนี้โดยทั่วไปไม่รู้สึกถึงการสั่น หรือรู้สึกได้เฉพาะใกล้จุดเกิดมาก</p>';
        return `<div class="impact-box"><small>รัศมีที่คาดว่าได้รับผลกระทบ (ค่าประมาณ)</small>
            <ul class="legend-rows">${rings.map(lv => `<li><i class="lg-dot" style="--c:${lv.color}"></i><span>${esc(lv.th)}</span><b>~${num(lv.km >= 20 ? Math.round(lv.km / 10) * 10 : Math.round(lv.km))} กม.</b></li>`).join('')}</ul>
            ${impactPlaces(it, rings)}
            <p class="pop-sub">ประมาณจากขนาดและความลึกด้วยสมการเฉลี่ย (Allen และคณะ 2012) — พื้นที่ดินอ่อนและอาคารสูง (เช่น กรุงเทพฯ) รู้สึกได้ไกลกว่านี้</p></div>`;
    }
    function quakePopupHtml(it) {
        const m = magInfo(it.mag);
        return `<div class="pop"><span class="wchip" style="--w:${m.color}">แผ่นดินไหวขนาด ${it.mag.toFixed(1)} · ${m.th}</span>
            <h3>${esc(it.place)}</h3>
            <p class="pop-sub">${H.fmtDateTime(it.t)} · ${H.fmtAge(ageMs(it))}</p>
            <div class="facts"><div><small>ความลึก</small><strong>${it.depth != null ? num(it.depth) + ' กม.' : '–'}</strong></div>
                <div><small>ห่างจากกรุงเทพฯ</small><strong>${num(it.kmBangkok)} กม.</strong></div>
                ${it.felt ? `<div><small>ผู้รายงานว่ารู้สึก</small><strong>${num(it.felt)} ราย</strong></div>` : ''}</div>
            ${it.tsunami ? '<p class="pop-desc"><b>USGS ระบุว่ามีประกาศเกี่ยวกับสึนามิสำหรับเหตุนี้</b> — ตรวจประกาศของศูนย์เตือนภัยพิบัติแห่งชาติ</p>' : ''}
            ${impactHtml(it)}
            <p class="pop-sub">ที่มา: ${it.src === 'tmd' ? 'กองเฝ้าระวังแผ่นดินไหว กรมอุตุนิยมวิทยา' : 'USGS'}${it.also ? ' · ' + esc(it.also) : ''} · ค่าเบื้องต้น อาจถูกปรับภายหลัง</p>
            <a class="pop-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> รายละเอียดที่หน่วยงานต้นทาง</a>
            <button type="button" class="btn btn-sm btn-block" data-ask-news="แผ่นดินไหว ${esc(it.place.replace(/^ห่าง\s+/, '').split(' ')[0])}"><i class="fa-solid fa-newspaper"></i> ค้นข่าวเหตุการณ์นี้</button></div>`;
    }
    /** แถบเตือนแผ่นดินไหว — เหตุที่สำคัญที่สุดใน 12 ชั่วโมง ที่ผู้ใช้ยังไม่ได้ปิด */
    let alertQuake = null;
    const dismissed = () => H.store.get('quakeSeen', []);
    function pickAlert(d) {
        const seen = new Set(dismissed());
        return d.items.filter(it => ageMs(it) < 12 * 3600000 && !seen.has(it.id)
            && ((it.region === 'th' && it.mag >= 3) || (it.region === 'near' && it.mag >= 5) || it.mag >= 7))
            .sort((a, b) => (b.region === 'th') - (a.region === 'th') || b.mag - a.mag)[0] || null;
    }
    function renderQuakeAlert() {
        const box = $('quakeAlert');
        const was = box.hidden;
        alertQuake = data.quakes ? pickAlert(data.quakes) : null;
        box.hidden = !alertQuake;
        if (alertQuake) {
            const m = magInfo(alertQuake.mag);
            box.style.setProperty('--c', m.color);
            $('quakeAlertTitle').textContent = `แผ่นดินไหวขนาด ${alertQuake.mag.toFixed(1)} ${alertQuake.region === 'th' ? 'ในประเทศไทย' : alertQuake.region === 'near' ? 'ใกล้ประเทศไทย' : ''}`;
            // ทราบตำแหน่งของเครื่อง (จากการเตือนฝน) → บอกระยะจากผู้ใช้ ไม่งั้นบอกจากกรุงเทพฯ
            const me = A.devicePoint && A.devicePoint();
            $('quakeAlertSub').textContent = `${alertQuake.place} · ${H.fmtAge(ageMs(alertQuake))} · ` + (me ? `ห่างจากคุณ ${num(H.km(me, [alertQuake.lat, alertQuake.lng]))} กม.` : `ห่างกรุงเทพฯ ${num(alertQuake.kmBangkok)} กม.`);
        }
        if (was !== box.hidden) updateInsetsSoon();
    }
    async function watchQuakes() {
        try { data.quakes = await H.loadQuakes(); } catch (e) { return; }
        renderQuakeAlert();
        H.emit('hazard:quakes', data.quakes);
    }
    function showQuake(id) {
        const it = data.quakes && data.quakes.items.find(x => x.id === id);
        if (!it) return;
        if (it.region === 'world' && FL.quakeRange !== 'all') { FL.quakeRange = 'all'; H.store.set('quakeRange', 'all'); }
        Promise.resolve(setQuakes(true)).then(A.refreshLayerUi);
        H.Map.focus([it.lat, it.lng], Math.max(Math.min(H.Map.map.getZoom(), 9), it.region === 'th' ? 8 : 6));
        if (isMobile()) setSnap('peek');
        openQuake(it, 350);
    }
    /** เปิด popup ของแผ่นดินไหวพร้อมวงรัศมีผลกระทบบนแผนที่ (วงหายเมื่อปิด popup) */
    function openQuake(it, delay = 0) {
        const show = () => {
            H.Map.popup([it.lat, it.lng], quakePopupHtml(it));
            drawImpact(it);
            H.Map.map.once('popupclose', () => drawImpact(null));
        };
        // จุดกลางจังหวัด (สำหรับบอกว่ารัศมีถึงจังหวัดใด) มาจากชั้นสภาพอากาศ — โหลดไว้ก่อนถ้ายังไม่มี
        Promise.resolve(data.temps || over.t || H.loadTemps().then(d => { over.t = d; }).catch(() => null)).then(() => setTimeout(show, delay));
    }

    /* =====================================================================
     * อุณหภูมิ · ลมหนาว
     * ===================================================================== */
    const TEMP_CLASS = { vcold: '#7c3aed', cold: '#3b82f6', cool: '#38bdf8', normal: '#34d399', hot: '#f97316', vhot: '#dc2626', none: '#64748b' };
    /** สีไล่ตามอุณหภูมิ: ≤8 ม่วง · 16 น้ำเงิน · 23 ฟ้า · 29 เขียว · 34 เหลือง · 38 ส้ม · ≥41 แดง */
    function tempColor(t) {
        const stops = [[8, [124, 58, 237]], [16, [59, 130, 246]], [23, [56, 189, 248]], [29, [52, 211, 153]], [34, [250, 204, 21]], [38, [249, 115, 22]], [41, [220, 38, 38]]];
        if (t == null) return TEMP_CLASS.none;
        if (t <= stops[0][0]) return `rgb(${stops[0][1]})`;
        for (let i = 1; i < stops.length; i++) {
            if (t <= stops[i][0]) {
                const [t0, c0] = stops[i - 1], [t1, c1] = stops[i], k = (t - t0) / (t1 - t0);
                return `rgb(${c0.map((v, j) => Math.round(v + (c1[j] - v) * k))})`;
            }
        }
        return `rgb(${stops[stops.length - 1][1]})`;
    }
    const WIND_DIR = ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'];
    /** สีจากช่วงค่า: stops = [[ขอบบน, สี], …] ค่าเกินขอบสุดท้ายใช้สี last */
    const band = (v, stops, last) => { if (v == null) return TEMP_CLASS.none; for (const [max, color] of stops) if (v <= max) return color; return last; };
    // ค่าที่เลือกแสดงบนหมุดของชั้นสภาพอากาศ — ฝนรายวันใช้เกณฑ์ของกรมอุตุฯ (เล็กน้อย ≤ 10 · ปานกลาง ≤ 35 · หนัก ≤ 90 · หนักมาก > 90 มม.)
    const METRIC = {
        temp:     { th: 'อุณหภูมิ', unit: '°C', dp: 1, get: it => it.temp, label: v => Math.round(v) + '°', color: tempColor, top: 'สูงสุด', desc: false },
        rain:     { th: 'ฝนวันนี้', unit: 'มม.', dp: 1, get: it => it.rainToday, label: v => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + '', top: 'มากสุด', desc: true,
            color: v => band(v, [[0.09, '#64748b'], [10, '#7dd3fc'], [35, '#3b82f6'], [90, '#f59e0b']], '#ef4444') },
        cloud:    { th: 'เมฆ', unit: '%', dp: 0, get: it => it.cloud, label: v => Math.round(v) + '', top: 'มากสุด', desc: true,
            color: v => band(v, [[20, '#38bdf8'], [50, '#94a3b8'], [80, '#cbd5e1']], '#f1f5f9') },
        wind:     { th: 'ความเร็วลม', unit: 'กม./ชม.', dp: 0, get: it => it.wind, label: v => Math.round(v) + '', top: 'แรงสุด', desc: true,
            color: v => band(v, [[11, '#34d399'], [28, '#facc15'], [49, '#f97316']], '#ef4444') },
        pressure: { th: 'ความกดอากาศ', unit: 'hPa', dp: 1, get: it => it.pressure, label: v => Math.round(v) + '', top: 'ต่ำสุด', desc: false,
            color: v => band(v, [[1002, '#a855f7'], [1006, '#6366f1'], [1010, '#38bdf8'], [1014, '#34d399']], '#facc15') }
    };
    const metric = () => METRIC[FL.tempMetric] || METRIC.temp;
    const tempStyle = it => {
        const m = metric(), v = m.get(it);
        return { color: m.color(v), label: v != null ? m.label(v) : '–', r: 5, strong: true, pinZoom: 4,
            rank: (it.country === 'ไทย' ? 5 : 0) + (FL.tempMetric === 'temp' ? Math.abs((v ?? 28) - 28) : FL.tempMetric === 'pressure' ? (1013 - (v ?? 1013)) : (v ?? 0) / 10) };
    };
    async function setTemps(on) {
        FL.temps = on;
        sync(['optTemps', 'layerTemps'], on);
        if (!METRIC[FL.tempMetric]) FL.tempMetric = 'temp';
        document.querySelectorAll('#tempMetric .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tm === FL.tempMetric)));
        const box = $('tempsSummary');
        if (!on) { H.Map.setPoi('temps', null); box.innerHTML = '<p class="panel-note">อุณหภูมิ ฝน เมฆ ความเร็วลม และความกดอากาศของ 77 จังหวัดกับเมืองหลักประเทศรอบข้าง พร้อมสัญญาณลมหนาว (อุณหภูมิต่ำสุดพรุ่งนี้ลดลง 3 °C ขึ้นไป)</p>'; return; }
        if (!data.temps) box.innerHTML = loadingHtml('กำลังโหลดสภาพอากาศ…');
        try {
            const d = data.temps = await H.loadTemps();
            if (!FL.temps) return;
            H.Map.setPoi('temps', d.items, { event: 'map:clickTemp', minPinZoom: 4, max: 120, style: tempStyle, attribution: 'สภาพอากาศ: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>' });
            if (FL.tempMetric !== 'temp') {
                // ค่าอื่นนอกจากอุณหภูมิ: จัดอันดับจังหวัดตามค่านั้น
                const m = metric();
                const ranked = d.items.filter(it => it.country === 'ไทย' && m.get(it) != null).sort((a, b) => (m.desc ? m.get(b) - m.get(a) : m.get(a) - m.get(b)));
                const head = ranked[0];
                box.innerHTML = `<p class="layer-count"><strong>${head ? num(m.get(head), m.dp) + ' ' + m.unit : '–'}</strong> ${esc(m.th)}${esc(m.top)}ที่ ${esc(head ? head.name : '–')}
                        <small>${FL.tempMetric === 'rain' ? 'ฝนรวมของวันนี้ตามแบบจำลอง (ที่ตกแล้ว + ที่คาดว่าจะตกถึงเที่ยงคืน)' : FL.tempMetric === 'pressure' ? 'ความกดอากาศที่ระดับน้ำทะเล — ต่ำกว่ารอบข้างมาก = หย่อมความกดอากาศต่ำ/พายุ' : FL.tempMetric === 'cloud' ? 'สัดส่วนท้องฟ้าที่มีเมฆปกคลุม' : 'ความเร็วลมเฉลี่ยที่สูง 10 เมตร'}</small></p>
                    <ul class="report-list">${ranked.slice(0, 8).map(it => `<li><button type="button" data-temp="${esc(it.name)}"><i class="lg-dot" style="--c:${m.color(m.get(it))}"></i>
                        <span><b>${esc(it.name)}</b><small>${num(it.temp, 1)} °C · ฝนชั่วโมงล่าสุด ${num(it.rain, 1)} มม. · เมฆ ${num(it.cloud)}% · ลม ${num(it.wind)} กม./ชม.</small></span><time>${num(m.get(it), m.dp)}</time></button></li>`).join('')}</ul>
                    <p class="panel-note">${esc(d.note)} · อัปเดต ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
                return;
            }
            const thai = d.items.filter(it => it.country === 'ไทย' && it.min != null);
            const coldest = [...thai].sort((a, b) => a.min - b.min).slice(0, 5), hottest = [...thai].sort((a, b) => b.max - a.max).slice(0, 3);
            const row = (it, value, cls) => `<li><button type="button" data-temp="${esc(it.name)}"><i class="lg-dot" style="--c:${tempColor(value)}"></i>
                <span><b>${esc(it.name)}</b><small>ตอนนี้ ${num(it.temp, 1)} °C · ลม ${num(it.wind)} กม./ชม.${it.cooling ? ' · พรุ่งนี้เย็นลง' : ''}</small></span><time>${cls} ${num(value, 1)}°</time></button></li>`;
            box.innerHTML = `<p class="layer-count"><strong>${d.lowestMin ? num(d.lowestMin.value, 1) + ' °C' : '–'}</strong> ต่ำสุดวันนี้ที่ ${esc(d.lowestMin ? d.lowestMin.name : '–')} <small>สูงสุดตอนนี้ ${d.hottest ? num(d.hottest.value, 1) + ' °C ที่' + esc(d.hottest.name) : '–'} · ลมกระโชกแรงสุด ${d.windiest ? num(d.windiest.value) + ' กม./ชม. ที่' + esc(d.windiest.name) : '–'}</small></p>
                ${d.cooling.length ? `<p class="hz-flag"><i class="fa-solid fa-wind"></i> ลมหนาวกำลังมา: พรุ่งนี้อุณหภูมิต่ำสุดลดลง 3 °C ขึ้นไปใน ${num(d.cooling.length)} จังหวัด — ${esc(d.cooling.slice(0, 8).join(' '))}${d.cooling.length > 8 ? ' …' : ''}</p>` : ''}
                <h3 class="list-title sub">อุณหภูมิต่ำสุดวันนี้ (เย็นที่สุด)</h3><ul class="report-list">${coldest.map(it => row(it, it.min, 'ต่ำสุด')).join('')}</ul>
                <h3 class="list-title sub">อุณหภูมิสูงสุดวันนี้ (ร้อนที่สุด)</h3><ul class="report-list">${hottest.map(it => row(it, it.max, 'สูงสุด')).join('')}</ul>
                <p class="panel-note">${esc(d.note)} · เกณฑ์กรมอุตุฯ: หนาวจัด &lt; 8 · หนาว 8–15.9 · เย็น 16–22.9 · ร้อน 35–39.9 · ร้อนจัด ≥ 40 °C · อัปเดต ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.temps && !data.temps) box.innerHTML = errorHtml('โหลดอุณหภูมิไม่ได้', 'retry-temps');
        }
    }
    function tempPopupHtml(it) {
        const d = data.temps, cls = d && d.classes[it.minCls !== 'normal' ? it.minCls : it.cls];
        return `<div class="pop"><span class="wchip" style="--w:${tempColor(it.temp)}">${it.temp != null ? num(it.temp, 1) + ' °C' : 'ไม่มีค่า'}${cls && (it.cls !== 'normal' || it.minCls !== 'normal') ? ' · ' + esc(cls.split(' ')[0]) : ''}</span>
            <h3>${esc(it.name)}</h3><p class="pop-sub">${it.country === 'ไทย' ? 'จุดกลางจังหวัด' : esc(it.country)} · รู้สึกเหมือน ${num(it.feels, 1)} °C</p>
            <div class="facts"><div><small>วันนี้ ต่ำสุด / สูงสุด</small><strong>${num(it.min, 1)} / ${num(it.max, 1)} °C</strong></div>
                <div><small>พรุ่งนี้ ต่ำสุด / สูงสุด</small><strong>${num(it.minTomorrow, 1)} / ${num(it.maxTomorrow, 1)} °C</strong></div>
                <div><small>ลม</small><strong>${num(it.wind)} กม./ชม.${it.windDir != null ? ' จากทิศ' + WIND_DIR[Math.round(it.windDir / 45) % 8] : ''}</strong></div>
                <div><small>ลมกระโชก</small><strong>${num(it.gust)} กม./ชม.</strong></div>
                <div><small>ฝน ชั่วโมงล่าสุด / วันนี้</small><strong>${it.rain != null ? num(it.rain, 1) : '–'} / ${it.rainToday != null ? num(it.rainToday, 1) : '–'} มม.</strong></div>
                <div><small>ฝนพรุ่งนี้ (คาดการณ์)</small><strong>${it.rainTomorrow != null ? num(it.rainTomorrow, 1) + ' มม.' : '–'}</strong></div>
                <div><small>เมฆ</small><strong>${it.cloud != null ? num(it.cloud) + '%' : '–'}</strong></div>
                <div><small>ความกดอากาศ</small><strong>${it.pressure != null ? num(it.pressure, 1) + ' hPa' : '–'}</strong></div>
                <div><small>ความชื้นสัมพัทธ์</small><strong>${it.humidity != null ? num(it.humidity) + '%' : '–'}</strong></div></div>
            ${it.cooling ? '<p class="pop-desc"><i class="fa-solid fa-wind"></i> พรุ่งนี้อุณหภูมิต่ำสุดลดลงจากวันนี้ 3 °C ขึ้นไป</p>' : ''}
            <p class="pop-sub">ค่าจากแบบจำลองสภาพอากาศ (Open-Meteo) ไม่ใช่ค่าที่สถานีวัดได้</p>
            <button type="button" class="btn btn-sm btn-block" data-windy="temp" data-lat="${it.lat}" data-lng="${it.lng}"><i class="fa-solid fa-wind"></i> ดูแผนที่อากาศ Windy ตรงนี้</button></div>`;
    }

    /* =====================================================================
     * น้ำในเขื่อน
     * ===================================================================== */
    const DAM = { over: '#ef4444', high: '#f59e0b', ok: '#22c55e', low: '#ca8a04' };
    const damStyle = it => ({ color: DAM[it.status], label: it.size === 'large' ? Math.round(it.pct) + '' : null, icon: 'fa-water', r: it.size === 'large' ? 6 : 3.5,
        strong: it.size === 'large', rank: (it.size === 'large' ? 50 : 0) + Math.min(it.pct, 130) / 10, pinZoom: it.size === 'large' ? 6 : 10 });
    async function setDams(on) {
        FL.dams = on;
        sync(['optDams', 'layerDams'], on);
        const box = $('damsSummary');
        if (!on) { H.Map.setPoi('dams', null); box.innerHTML = '<p class="panel-note">ปริมาณน้ำในเขื่อนขนาดใหญ่และอ่างเก็บน้ำขนาดกลางทั่วประเทศ เทียบความจุ พร้อมน้ำไหลเข้าและการระบาย</p>'; return; }
        if (!data.dams) box.innerHTML = loadingHtml('กำลังโหลดข้อมูลเขื่อน…');
        try {
            const d = data.dams = await H.loadDams();
            if (!FL.dams) return;
            H.Map.setPoi('dams', d.items, { event: 'map:clickDam', minPinZoom: 6, max: 90, style: damStyle, attribution: 'เขื่อน: กรมชลประทาน · กฟผ. ผ่าน <a href="https://www.thaiwater.net/water/dam/large" target="_blank" rel="noopener">ThaiWater</a>' });
            const large = d.items.filter(it => it.size === 'large');
            box.innerHTML = `<p class="layer-count"><strong>${d.largeCapacity ? Math.round(d.largeStorage / d.largeCapacity * 100) : '–'}%</strong> ของความจุเขื่อนใหญ่ ${num(d.large)} แห่ง <small>${num(d.largeStorage)} จาก ${num(d.largeCapacity)} ล้าน ลบ.ม. · อ่างขนาดกลาง ${num(d.medium)} แห่ง</small></p>
                <ul class="legend-rows">${Object.entries(d.statuses).map(([k, th]) => `<li><i class="lg-dot" style="--c:${DAM[k]}"></i><span>${esc(th)}</span><b>${num(d.byStatus[k])}</b></li>`).join('')}</ul>
                <h3 class="list-title sub">เขื่อนใหญ่ที่น้ำมากที่สุด</h3>
                <ul class="report-list">${large.slice(0, 8).map(it => `<li><button type="button" data-dam="${esc(it.id)}"><i class="lg-dot" style="--c:${DAM[it.status]}"></i>
                    <span><b>${esc(it.name)}</b><small>จ.${esc(it.province)} · ไหลเข้า ${it.inflow != null ? num(it.inflow, 1) : '–'} · ระบาย ${it.released != null ? num(it.released, 1) : '–'} ล้าน ลบ.ม./วัน</small></span>
                    <time>${num(it.pct)}%</time></button></li>`).join('')}</ul>
                <p class="panel-note">${esc(d.note)} · ข้อมูลวันที่ ${esc(large[0] ? large[0].date : '–')}${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.dams && !data.dams) box.innerHTML = errorHtml('โหลดข้อมูลเขื่อนไม่ได้', 'retry-dams');
        }
    }
    function damPopupHtml(it) {
        const th = data.dams ? data.dams.statuses[it.status] : '';
        return `<div class="pop"><span class="wchip" style="--w:${DAM[it.status]}">${num(it.pct, 1)}% · ${esc(th.split(' (')[0])}</span>
            <h3>${esc(it.name)}</h3><p class="pop-sub">จ.${esc(it.province)} · ${it.size === 'large' ? 'เขื่อนขนาดใหญ่' : 'อ่างเก็บน้ำขนาดกลาง'} · ${esc(it.agency)}</p>
            <div class="dam-bar" style="--p:${Math.min(it.pct, 100)}%;--c:${DAM[it.status]}"><span></span></div>
            <div class="facts"><div><small>ปริมาณน้ำ</small><strong>${it.storage != null ? num(it.storage, 1) : '–'} ล้าน ลบ.ม.</strong></div>
                <div><small>ความจุเก็บกักปกติ</small><strong>${it.capacity != null ? num(it.capacity, 1) : '–'} ล้าน ลบ.ม.</strong></div>
                <div><small>น้ำไหลเข้า</small><strong>${it.inflow != null ? num(it.inflow, 2) + ' ล้าน ลบ.ม./วัน' : '–'}</strong></div>
                <div><small>ระบาย</small><strong>${it.released != null ? num(it.released, 2) + ' ล้าน ลบ.ม./วัน' : '–'}</strong></div></div>
            <p class="pop-sub">ข้อมูลวันที่ ${esc(it.date)} · รายงานวันละครั้ง</p>${nearCamButtons(it.lat, it.lng, 5)}</div>`;
    }

    /* ---- ภาพรวมบนสุดของแผง: วาดทันทีด้วยข้อมูลที่มี แล้ววาดซ้ำเมื่อแต่ละแหล่งตอบกลับ (แหล่งที่ช้าไม่ถ่วงแหล่งอื่น) ---- */
    const over = {};
    function paintOverview() {
        if (body.dataset.topic !== 'hazard') return;
        const { q, t, r, c, w, a } = over;
        const urgent = w ? w.byStatus.critical + w.byStatus.danger : 0;
        const worstAir = a && a.worst && a.worst[0];
        const airCls = v => (v == null ? 0 : v <= 25 ? 1 : v <= 50 ? 2 : v <= 100 ? 3 : v <= 200 ? 4 : 5);
        const wait = 'กำลังโหลด…';
        const tile = (icon, color, head, text, attr) => `<button type="button" class="hz-tile" style="--c:${color}" ${attr}><i class="fa-solid ${icon}"></i><span><b>${head}</b><small>${text}</small></span></button>`;
        const strong = q && q.strongest24h, storms = c && (c.storms || []);
        $('hazardOverview').innerHTML = [
            tile('fa-cloud-showers-heavy', r && r.raining ? H.RAIN_NOW[r.level].color : '#64748b', r === undefined ? 'ฝน' : r ? (r.raining ? `ฝนตก ${num(r.provinces.length)} จังหวัด` : 'ไม่พบฝนขณะนี้') : 'ฝน: ไม่มีข้อมูล', r === undefined ? wait : r && r.raining ? esc(r.levelTh + ' · ' + r.provinces.slice(0, 3).map(p => p.name).join(' ')) : 'สถานี + เรดาร์', 'data-go-topic="rain"'),
            tile('fa-house-crack', strong ? magInfo(strong.mag).color : '#64748b', q === undefined ? 'แผ่นดินไหว' : strong ? `แผ่นดินไหว ${strong.mag.toFixed(1)}` : q ? 'ไม่มีแผ่นดินไหวใกล้ไทยใน 24 ชม.' : 'แผ่นดินไหว: ไม่มีข้อมูล', q === undefined ? wait : strong ? esc(strong.place) + ' · ' + H.fmtAge(ageMs(strong)) : (q ? `7 วัน ${num(q.byRegion.th + q.byRegion.near)} ครั้งในไทยและรอบข้าง` : ''), strong ? `data-quake="${esc(strong.id)}"` : 'data-hz-on="quakes"'),
            tile('fa-hurricane', storms && storms.length ? '#a855f7' : '#64748b', c === undefined ? 'พายุ' : storms ? (storms.length ? `พายุ ${num(storms.length)} ลูกในระบบ` : 'ไม่มีพายุหมุนเขตร้อน') : 'พายุ: ไม่มีข้อมูล', c === undefined ? wait : storms && storms.length ? esc(storms.slice(0, 2).map(st => st.name).join(' · ')) : 'GDACS', 'data-go-topic="rain"'),
            tile('fa-temperature-half', t && t.lowestMin ? tempColor(t.lowestMin.value) : '#64748b', t === undefined ? 'อุณหภูมิ' : t && t.lowestMin ? `ต่ำสุด ${num(t.lowestMin.value, 1)} °C` : 'อุณหภูมิ: ไม่มีข้อมูล', t === undefined ? wait : t ? esc((t.lowestMin ? t.lowestMin.name : '') + (t.cooling.length ? ` · ลมหนาวมา ${t.cooling.length} จังหวัด` : t.hottest ? ` · สูงสุด ${num(t.hottest.value, 1)} °C ${t.hottest.name}` : '')) : '', 'data-hz-on="temps"'),
            tile('fa-ruler-vertical', w ? H.DDPM[urgent ? (w.byStatus.critical ? 'critical' : 'danger') : w.byStatus.high ? 'high' : w.byStatus.medium ? 'medium' : 'low'].color : '#64748b',
                w === undefined ? 'ระดับน้ำ ปภ.' : w ? (urgent ? `ระดับอพยพ ${num(urgent)} สถานี` : w.byStatus.high ? `เตรียมพร้อม ${num(w.byStatus.high)} สถานี` : 'ไม่มีสถานีถึงระดับเตรียมพร้อม') : 'ระดับน้ำ ปภ.: ไม่มีข้อมูล',
                w === undefined ? wait : w ? esc((w.items.filter(it => it.level >= 3).slice(0, 2).map(it => it.province).join(' · ') || `เฝ้าระวัง ${w.byStatus.medium} สถานี`) + ` · ${w.count} สถานี`) : '', 'data-hz-on="ddpmwater"'),
            tile('fa-smog', worstAir ? H.AQI[airCls(worstAir.aqi)].color : '#64748b',
                a === undefined ? 'คุณภาพอากาศ' : worstAir ? `AQI สูงสุด ${num(worstAir.aqi)}` : 'คุณภาพอากาศ: ไม่มีข้อมูล',
                a === undefined ? wait : worstAir ? esc(`${worstAir.province || worstAir.name} · PM2.5 เฉลี่ย ${a.avgPm25 != null ? num(a.avgPm25, 1) : '–'} µg/m³`) : '', 'data-hz-on="air"')
        ].join('');
    }
    function renderOverview() {
        paintOverview();
        const track = (key, promise) => promise.then(v => v, () => null).then(v => { over[key] = v; if (key === 'q' && v) { data.quakes = v; renderQuakeAlert(); } paintOverview(); });
        track('q', H.loadQuakes()); track('t', H.loadTemps()); track('r', H.loadRainNow()); track('c', H.loadCyclones());
        track('w', H.loadDdpmLevels()); track('a', H.loadAir());
    }

    function show(kind, find, zoom, html) {
        const it = data[kind] && data[kind].items.find(find);
        if (!it) return;
        if (!LAYERS[kind].get()) Promise.resolve(LAYERS[kind].set(true)).then(A.refreshLayerUi);
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), zoom));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], html(it)), 350);
    }
    function openWindy(overlay, lat, lng) {
        const c = H.Map.visibleCenter();
        H.Windy.open({ overlay: overlay || 'wind', lat: Number.isFinite(lat) ? lat : c.lat, lng: Number.isFinite(lng) ? lng : c.lng, zoom: Number.isFinite(lat) ? 8 : Math.max(4, H.Map.map.getZoom() - 1) });
    }

    /* ---- ลงทะเบียน ---- */
    A.layer('quakes', { get: () => !!FL.quakes, set: on => setQuakes(on) });
    A.layer('temps', { get: () => !!FL.temps, set: on => setTemps(on) });
    A.layer('dams', { get: () => !!FL.dams, set: on => setDams(on) });
    A.onTopic('hazard', renderOverview);
    A.onClick('quake', showQuake);
    A.onClick('temp', name => show('temps', x => x.name === name, 8, tempPopupHtml));
    A.onClick('dam', id => show('dams', x => x.id === id, 10, damPopupHtml));
    A.onClick('windy', (overlay, el) => openWindy(overlay, parseFloat(el.dataset.lat), parseFloat(el.dataset.lng)));
    A.onClick('go-topic', topic => setTopic(topic));
    A.onClick('hz-on', key => { Promise.resolve(LAYERS[key].set(true)).then(A.refreshLayerUi); const el = $({ quakes: 'optQuakes', temps: 'optTemps', dams: 'optDams', ddpmwater: 'optDdpm', air: 'optAir' }[key]); if (el) el.closest('.card').scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    A.onClick('ask-news', q => { H.Map.closePopup(); A.aiCommand(q, 'search'); });
    A.onAction('retry-quakes', () => setQuakes(true));
    A.onAction('retry-temps', () => setTemps(true));
    A.onAction('retry-dams', () => setDams(true));
    A.onEscape(() => H.Windy.close());
    A.onInit(() => {
        for (const id of ['optQuakes', 'layerQuakes']) $(id).addEventListener('change', e => setQuakes(e.target.checked));
        for (const id of ['optTemps', 'layerTemps']) $(id).addEventListener('change', e => setTemps(e.target.checked));
        for (const id of ['optDams', 'layerDams']) $(id).addEventListener('change', e => setDams(e.target.checked));
        $('tempMetric').addEventListener('click', e => { const b = e.target.closest('[data-tm]'); if (b) { FL.tempMetric = b.dataset.tm; H.store.set('tempMetric', FL.tempMetric); setTemps(true).then(A.refreshLayerUi); } });
        $('quakeRange').addEventListener('click', e => { const b = e.target.closest('[data-qr]'); if (b) { FL.quakeRange = b.dataset.qr; H.store.set('quakeRange', FL.quakeRange); setQuakes(true).then(A.refreshLayerUi); } });
        if ($('ctlWindy')) $('ctlWindy').addEventListener('click', () => openWindy('wind'));
        $('quakeAlertGo').addEventListener('click', () => { if (alertQuake) { setTopic('hazard'); showQuake(alertQuake.id); } });
        $('quakeAlertClose').addEventListener('click', () => {
            if (alertQuake) H.store.set('quakeSeen', [...dismissed(), alertQuake.id].slice(-40));
            renderQuakeAlert();
        });
        setQuakes(false); setTemps(false); setDams(false);
        H.on('map:clickQuake', it => openQuake(it));
        H.on('map:clickTemp', it => H.Map.popup([it.lat, it.lng], tempPopupHtml(it)));
        H.on('map:clickDam', it => H.Map.popup([it.lat, it.lng], damPopupHtml(it)));
        document.addEventListener('visibilitychange', () => { if (!document.hidden) watchQuakes(); });
        H.on('device:located', renderQuakeAlert);
    });
    // เฝ้าแผ่นดินไหวทุก 3 นาที แม้ไม่ได้เปิดชั้นข้อมูล (ไฟล์เล็ก ~15 KB)
    A.onStart(() => { setTimeout(watchQuakes, 2500); setInterval(() => { if (!document.hidden) watchQuakes(); }, 180000); });
})();
