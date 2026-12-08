/**
 * Camera Hub — คุณภาพอากาศ: AQI · PM2.5 · PM10 · O3 · CO · NO2 · SO2 (api/air.php)
 *
 * ชั้นข้อมูล air: สถานีของกรมควบคุมมลพิษและ กทม. ~170 สถานี (ค่าที่วัดได้) + เมืองหลักประเทศรอบข้าง (ค่าจากแบบจำลอง)
 * เลือกค่าที่แสดงบนหมุดได้ — สีของ AQI ใช้ชั้นของกรมควบคุมมลพิษ ค่าอื่นเทียบช่วงค่าของสารนั้นในตารางดัชนีเดียวกัน
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, isMobile, setSnap, LAYERS, FL } = A;
    const CLS = H.AQI;
    // ขอบบนของชั้น ดีมาก / ดี / ปานกลาง / เริ่มมีผลกระทบ ของแต่ละสาร (ตารางดัชนีคุณภาพอากาศ กรมควบคุมมลพิษ)
    const PARAMS = {
        aqi:  { th: 'AQI', unit: '', dp: 0, breaks: [25, 50, 100, 200] },
        pm25: { th: 'PM2.5', unit: 'µg/m³', dp: 1, breaks: [15, 25, 37.5, 75] },
        pm10: { th: 'PM10', unit: 'µg/m³', dp: 0, breaks: [50, 80, 120, 180] },
        o3:   { th: 'O3', unit: 'ppb', dp: 0, breaks: [35, 50, 70, 120] },
        co:   { th: 'CO', unit: 'ppm', dp: 2, breaks: [4.4, 6.4, 9, 30] },
        no2:  { th: 'NO2', unit: 'ppb', dp: 0, breaks: [60, 106, 170, 340] },
        so2:  { th: 'SO2', unit: 'ppb', dp: 0, breaks: [100, 200, 300, 400] }
    };
    const FULL = { aqi: 'ดัชนีคุณภาพอากาศ', pm25: 'ฝุ่นละอองขนาดไม่เกิน 2.5 ไมครอน', pm10: 'ฝุ่นละอองขนาดไม่เกิน 10 ไมครอน', o3: 'ก๊าซโอโซน', co: 'ก๊าซคาร์บอนมอนอกไซด์', no2: 'ก๊าซไนโตรเจนไดออกไซด์', so2: 'ก๊าซซัลเฟอร์ไดออกไซด์' };
    let data = null;
    FL.airParam = PARAMS[H.store.get('airParam', 'aqi')] ? H.store.get('airParam', 'aqi') : 'aqi';

    const classOf = (key, v) => { if (v == null) return 0; const b = PARAMS[key].breaks; return v <= b[0] ? 1 : v <= b[1] ? 2 : v <= b[2] ? 3 : v <= b[3] ? 4 : 5; };
    const value = (it, key = FL.airParam) => it[key];
    const text = (key, v) => (v == null ? '–' : num(v, PARAMS[key].dp));
    const style = it => {
        const v = value(it), c = classOf(FL.airParam, v);
        return { color: CLS[c].color, label: v == null ? '–' : String(FL.airParam === 'co' ? Math.round(v * 10) / 10 : Math.round(v)), r: c >= 4 ? 6 : 4, opacity: v == null ? 0.4 : it.model ? 0.7 : 0.95,
            strong: c >= 4, rank: c * 20 + (v == null ? -50 : 0) + (it.model ? -5 : 0) + Math.min(19, (v || 0) / (PARAMS[FL.airParam].breaks[3] / 19)), pinZoom: c >= 4 ? 5 : it.model ? 4 : 8 };
    };
    const age = it => (it.t ? H.fmtTime(it.t) + ' น.' : 'ไม่ทราบเวลา');

    async function setAir(on) {
        FL.air = on;
        sync(['optAir', 'layerAir'], on);
        document.querySelectorAll('#airParam .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ap === FL.airParam)));
        const box = $('airSummary');
        if (!on) { H.Map.setPoi('air', null); box.innerHTML = '<p class="panel-note">ค่า AQI, PM2.5, PM10, O3, CO, NO2 และ SO2 จากสถานีตรวจวัดคุณภาพอากาศทั่วประเทศ รายชั่วโมง พร้อมเมืองหลักประเทศรอบข้าง</p>'; return; }
        if (!data) box.innerHTML = loadingHtml('กำลังโหลดคุณภาพอากาศ…');
        try {
            const d = data = await H.loadAir();
            if (!FL.air) return;
            H.Map.setPoi('air', d.items, { event: 'map:clickAir', minPinZoom: 8, max: 90, style,
                attribution: 'คุณภาพอากาศ: <a href="http://air4thai.pcd.go.th/" target="_blank" rel="noopener">Air4Thai กรมควบคุมมลพิษ</a> · CAMS ผ่าน Open-Meteo' });
            const key = FL.airParam, p = PARAMS[key];
            const thai = d.items.filter(it => !it.model && value(it) != null).sort((a, b) => value(b) - value(a));
            const count = [0, 0, 0, 0, 0, 0];
            for (const it of d.items) if (!it.model) count[classOf(key, value(it))]++;
            const over = count[4] + count[5];
            box.innerHTML = `<p class="layer-count"><strong>${thai.length ? text(key, value(thai[0])) : '–'}</strong> ${esc(p.th)}${p.unit ? ' ' + p.unit : ''} สูงสุดตอนนี้${thai.length ? ' ที่' + esc(thai[0].name) : ''}
                    <small>${over ? `เกินเกณฑ์ ${num(over)} สถานี` : 'ไม่มีสถานีเกินเกณฑ์'} · PM2.5 เฉลี่ยทั้งประเทศ ${d.avgPm25 != null ? num(d.avgPm25, 1) + ' µg/m³' : '–'} · รายงาน ${num(thai.length)} จาก ${num(d.measured)} สถานี</small></p>
                ${key === 'aqi' && d.overLimit.length ? `<p class="hz-flag"><i class="fa-solid fa-smog"></i> AQI เกิน 100 (เริ่มมีผลกระทบต่อสุขภาพ) ใน ${num(d.overLimit.length)} จังหวัด — ${esc(d.overLimit.slice(0, 8).join(' '))}${d.overLimit.length > 8 ? ' …' : ''}</p>` : ''}
                <ul class="legend-rows">${[5, 4, 3, 2, 1].map(c => `<li><i class="lg-dot" style="--c:${CLS[c].color}"></i><span>${esc(CLS[c].th)} <em>${c === 5 ? '> ' + p.breaks[3] : (c === 1 ? '0' : '> ' + p.breaks[c - 2]) + '–' + p.breaks[c - 1]}${p.unit ? ' ' + p.unit : ''}</em></span><b>${num(count[c])}</b></li>`).join('')}</ul>
                <h3 class="list-title sub">${esc(FULL[key])} — สูงสุด 8 สถานี</h3>
                <ul class="report-list">${thai.slice(0, 8).map(it => `<li><button type="button" data-air="${esc(it.id)}"><i class="lg-dot" style="--c:${CLS[classOf(key, value(it))].color}"></i>
                    <span><b>${esc(it.name)}</b><small>${esc(it.province || it.area)} · ${esc(age(it))}</small></span><time>${text(key, value(it))}</time></button></li>`).join('') || '<li class="panel-note">ไม่มีสถานีที่รายงานค่านี้</li>'}</ul>
                <p class="panel-note">${esc(d.note)} · สีของ ${esc(p.th)} เทียบช่วงค่าในตารางดัชนีคุณภาพอากาศของกรมควบคุมมลพิษ · อัปเดต ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.air && !data) box.innerHTML = errorHtml('โหลดคุณภาพอากาศไม่ได้', 'retry-air');
        }
    }
    function popupHtml(it) {
        const c = CLS[it.cls];
        const row = key => { const v = it[key], k = classOf(key, v); return `<div><small><i class="aq-dot" style="--c:${CLS[k].color}"></i>${esc(PARAMS[key].th)}</small><strong>${text(key, v)}${v != null ? ' ' + PARAMS[key].unit : ''}</strong></div>`; };
        return `<div class="pop"><span class="wchip" style="--w:${c.color}">AQI ${it.aqi != null ? num(it.aqi) : '–'} · ${esc(c.th)}</span>
            <h3>${esc(it.name)}</h3><p class="pop-sub">${esc(it.area)}${it.main ? ' · สารหลัก ' + esc(it.main) : ''}</p>
            <div class="facts">${['pm25', 'pm10', 'o3', 'co', 'no2', 'so2'].map(row).join('')}</div>
            <p class="pop-sub">${it.model ? 'ค่าจากแบบจำลอง CAMS (Open-Meteo) ไม่ใช่ค่าที่วัดได้ · AQI คำนวณจาก PM2.5 รายชั่วโมงโดยประมาณ' : 'สถานีของ' + esc(it.owner) + ' · ค่าที่วัดได้'} · ${esc(age(it))}${it.aqi == null && !it.model ? ' · สถานีไม่ส่งค่าเกิน 6 ชั่วโมง' : ''}</p>
            <button type="button" class="btn btn-sm btn-block" data-windy="pm2p5" data-lat="${it.lat}" data-lng="${it.lng}"><i class="fa-solid fa-smog"></i> ดูแผนที่ฝุ่น PM2.5 (Windy) ตรงนี้</button>
            ${it.model ? '' : '<a class="pop-link" href="http://air4thai.pcd.go.th/webV3/#/Home" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> Air4Thai กรมควบคุมมลพิษ</a>'}</div>`;
    }
    function showStation(id) {
        const it = data && data.items.find(x => x.id === id);
        if (!it) return;
        if (!LAYERS.air.get()) Promise.resolve(LAYERS.air.set(true)).then(A.refreshLayerUi);
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 11));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], popupHtml(it)), 350);
    }

    A.layer('air', { get: () => !!FL.air, set: on => setAir(on) });
    A.onClick('air', showStation);
    A.onAction('retry-air', () => setAir(true));
    A.onInit(() => {
        for (const id of ['optAir', 'layerAir']) $(id).addEventListener('change', e => setAir(e.target.checked));
        $('airParam').addEventListener('click', e => {
            const b = e.target.closest('[data-ap]');
            if (!b) return;
            FL.airParam = b.dataset.ap; H.store.set('airParam', FL.airParam);
            Promise.resolve(setAir(true)).then(A.refreshLayerUi);
        });
        setAir(false);
        H.on('map:clickAir', it => H.Map.popup([it.lat, it.lng], popupHtml(it)));
    });
})();
