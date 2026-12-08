/**
 * Camera Hub — ฝนและพายุ: ฝนสะสมรายสถานี · เรดาร์ฝน · พายุหมุนเขตร้อน
 *
 * แผง "ฝน/พายุ" และชั้นข้อมูล gauges / radar / cyclones
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, toast, isMobile, setSnap, refreshLayerUi, nearCamButtons, FL, S } = A;

    let gaugesData = null, cycloneData = null, radarTimer = null;

    /* ---- ฝนสะสมรายสถานี ---- */
    const GAUGE_PERIOD = { r1h: '1 ชม.', r3h: '3 ชม.', r24h: '24 ชม.' };
    const gaugeWhere = st => [st.district && (st.province === 'กรุงเทพมหานคร' ? 'เขต' : 'อ.') + st.district, st.province && st.province !== 'กรุงเทพมหานคร' ? 'จ.' + st.province : '', st.agency].filter(Boolean).join(' · ');
    async function setGauges(on) {
        FL.gauges = on;
        sync(['optGauges', 'layerGauges'], on);
        if (!GAUGE_PERIOD[FL.gaugePeriod]) FL.gaugePeriod = 'r24h';
        document.querySelectorAll('#gaugePeriod .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.gp === FL.gaugePeriod)));
        const box = $('gaugeSummary');
        if (!on) { H.Map.setGauges(null); box.innerHTML = '<p class="panel-note">ปริมาณฝนสะสมที่สถานีวัดฝนอัตโนมัติทั่วประเทศ ~4,700 สถานี (กรมทรัพยากรน้ำ สสน. ปภ. กรมชลประทาน กรมอุตุนิยมวิทยา กฟผ. และ กทม.) — เป็นค่าที่วัดได้จริงที่จุดติดตั้ง ต่างจากเรดาร์ที่เป็นภาพประมาณทั้งพื้นที่</p>'; return; }
        if (!gaugesData) box.innerHTML = loadingHtml('กำลังโหลดสถานีวัดฝน…');
        try {
            gaugesData = await H.loadGauges();
            if (!FL.gauges) return;
            const p = FL.gaugePeriod, R = H.Map;
            R.setGauges(gaugesData.stations, p);
            const wet = gaugesData.stations.filter(st => st[p] > 0).sort((a, b) => b[p] - a[p]);
            const count = {};
            for (const st of gaugesData.stations) { const c = R.rainClass(st[p]); if (c) count[c.th] = (count[c.th] || 0) + 1; }
            const sum = gaugesData.summary || {};
            box.innerHTML = `<p class="layer-count"><strong>${num(wet.length)}</strong> สถานีวัดฝนได้ใน ${GAUGE_PERIOD[p]}ล่าสุด <small>จาก ${num(gaugesData.stations.filter(st => st[p] != null).length)} สถานีทั่วประเทศที่มีค่า${p === 'r3h' ? ' (ค่า 3 ชม. มีเฉพาะสถานีของ กทม.)' : ''}</small></p>
                <ul class="legend-rows">${R.RAIN_STEPS.slice(1).reverse().map(c => `<li><i class="lg-dot" style="--c:${c.color}"></i><span>${c.th} <em>${c.range} มม.</em></span><b>${num(count[c.th])}</b></li>`).join('')}</ul>
                ${wet.length ? `<h3 class="list-title sub">ฝนมากที่สุด</h3>
                <ul class="report-list">${wet.slice(0, 10).map(st => `<li><button type="button" data-gauge="${esc(st.code)}">
                    <i class="lg-dot" style="--c:${R.rainClass(st[p]).color}"></i>
                    <span><b>${esc(st.name)}</b><small>${esc(gaugeWhere(st))}</small></span>
                    <time>${num(st[p], 1)} มม.</time></button></li>`).join('')}</ul>` : '<p class="layer-empty">ไม่มีสถานีที่วัดฝนได้ในช่วงนี้</p>'}
                <p class="panel-note">วัดล่าสุด ${sum.latest ? H.fmtTime(H.thaiTime(sum.latest)) + ' น.' : '–'}${sum.stale || gaugesData.stale ? ' (ข้อมูลไม่สด)' : ''} · ช่วงสีตามเกณฑ์ฝน 24 ชม. ของกรมอุตุนิยมวิทยา · ซูมเข้าเพื่อดูตัวเลขและสถานีที่ไม่มีฝน · ข้อมูล <a href="https://www.thaiwater.net/" target="_blank" rel="noopener">คลังข้อมูลน้ำแห่งชาติ (สสน.)</a> · สถานี กทม. ผ่าน <a href="https://flood.pop.in.th/" target="_blank" rel="noopener">POPNIX Flood</a></p>`;
        } catch (e) {
            if (FL.gauges && !gaugesData) box.innerHTML = errorHtml('โหลดสถานีวัดฝนไม่ได้', 'retry-gauges');
        }
    }
    function gaugePopupHtml(st) {
        const p = FL.gaugePeriod, cls = H.Map.rainClass(st[p]) || H.Map.RAIN_STEPS[0];
        const mm = v => v == null ? 'ไม่มีค่า' : num(v, 1) + ' มม.';
        return `<div class="pop"><span class="wchip" style="--w:${cls.color}">ฝน ${GAUGE_PERIOD[p]}: ${st[p] == null ? 'ไม่มีค่า' : cls.th}</span>
            <h3>${esc(st.name)}</h3>
            <p class="pop-sub">${esc(gaugeWhere(st))}</p>
            <div class="facts"><div><small>1 ชม.</small><strong>${mm(st.r1h)}</strong></div><div><small>3 ชม.</small><strong>${mm(st.r3h)}</strong></div><div><small>24 ชม.</small><strong>${mm(st.r24h)}</strong></div>
                <div><small>วัดเมื่อ</small><strong>${st.measured_at ? H.fmtDateTime(H.thaiTime(st.measured_at)) : '–'}</strong></div></div>
            ${nearCamButtons(st.lat, st.lng, 2)}</div>`;
    }
    function showGauge(code) {
        const st = gaugesData && gaugesData.stations.find(x => x.code === code);
        if (!st) return;
        H.Map.focus([st.lat, st.lng], Math.max(H.Map.map.getZoom(), 13));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([st.lat, st.lng], gaugePopupHtml(st)), 350);
    }


    /* ---- เรดาร์ฝน ---- */
    async function setRadar(on) {
        $('optRadar').checked = $('layerRadar').checked = on;
        if (!on) { pauseRadar(); H.Map.setRadar(false); return; }
        if (radarTimer) return;   // กำลังเล่นภาพย้อนหลัง — รอบอัปเดตอัตโนมัติไม่แทรก
        try {
            const frames = await H.Map.setRadar(true);
            const slider = $('radarSlider');
            slider.max = String(Math.max(0, frames.length - 1));
            slider.value = slider.max;
            updateRadarLabel();
        } catch (e) { toast('โหลดเรดาร์ไม่ได้ในขณะนี้'); $('optRadar').checked = $('layerRadar').checked = false; }
    }
    function updateRadarLabel() {
        const frames = S.radar || [];
        const f = frames[Number($('radarSlider').value)];
        $('radarTime').textContent = f ? (f.timeTh || '') + (f.type === 'nowcast' ? ' (คาดการณ์)' : '') : '--:--';
        if (frames.length) $('radarSub').textContent = `${frames.length} ภาพ · ล่าสุด ${frames[frames.length - 1].timeTh || ''} น.`;
    }
    function pauseRadar() {
        clearInterval(radarTimer); radarTimer = null;
        $('radarPlay').innerHTML = '<i class="fa-solid fa-play"></i>';
        $('radarPlay').setAttribute('aria-label', 'เล่นภาพเรดาร์');
    }
    function toggleRadarPlay() {
        if (radarTimer) { pauseRadar(); return; }
        if (!$('optRadar').checked) setRadar(true);
        $('radarPlay').innerHTML = '<i class="fa-solid fa-pause"></i>';
        $('radarPlay').setAttribute('aria-label', 'หยุดภาพเรดาร์');
        radarTimer = setInterval(() => {
            const s = $('radarSlider'), max = Number(s.max);
            s.value = String((Number(s.value) + 1) % (max + 1));
            H.Map.setRadarFrame(Number(s.value), true); updateRadarLabel();
        }, 700);
    }
    /* ---- พายุหมุนเขตร้อน (GDACS) ---- */
    async function setCyclones(on) {
        FL.cyclones = on;
        sync(['optCyclones', 'layerCyclones'], on);
        if (!on) H.Map.setCyclones(null);
        else {
            try { cycloneData = await H.loadCyclones(); if (FL.cyclones) H.Map.setCyclones(cycloneData.storms || []); }
            catch (e) { cycloneData = { error: true }; }
        }
        renderCycloneSummary();
    }
    async function renderCycloneSummary() {
        const box = $('cycloneSummary');
        if (!cycloneData) {
            box.innerHTML = loadingHtml('กำลังตรวจพายุในระบบ…');
            try { cycloneData = await H.loadCyclones(); } catch (e) { cycloneData = { error: true }; }
        }
        if (cycloneData.error) { box.innerHTML = errorHtml('โหลดข้อมูลพายุจาก GDACS ไม่ได้', 'retry-cyclones'); return; }
        const storms = [...(cycloneData.storms || [])].sort((a, b) => (a.distanceKm || 1e9) - (b.distanceKm || 1e9));
        box.innerHTML = `<p class="layer-count">${esc(cycloneData.summary || '')}</p>
            ${storms.length ? `<ul class="report-list">${storms.slice(0, 6).map(st => `<li><button type="button" data-cyclone="${esc(String(st.id))}">
                <i class="lg-dot" style="--c:${esc(st.color || '#a855f7')}"></i>
                <span><b>${esc(st.name)}</b><small>${esc(st.categoryTh || '')} · ลม ${num(st.windKmh)} กม./ชม.</small></span>
                <time>${st.distanceKm != null ? num(st.distanceKm) + ' กม.' : ''}</time></button></li>`).join('')}</ul>` : ''}
            <p class="panel-note">ระยะทางคือระยะจากประเทศไทย · เส้นทึบ = เส้นทางที่ผ่านมา เส้นประและกรวย = พยากรณ์ของศูนย์เตือนภัย (ผ่าน GDACS)</p>`;
    }
    function cyclonePopupHtml(st) {
        return `<div class="pop"><span class="wchip" style="--w:${esc(st.alertColor || '#a855f7')}">${esc(st.alertTh || '')}</span>
            <h3>พายุ ${esc(st.name)}</h3><p class="pop-sub">${esc(st.categoryTh || '')}</p>
            <div class="facts"><div><small>ความเร็วลม</small><strong>${num(st.windKmh)} กม./ชม.</strong></div><div><small>ห่างจากไทย</small><strong>${st.distanceKm != null ? num(st.distanceKm) + ' กม.' : '–'}</strong></div></div>
            ${st.reportUrl ? `<a class="pop-link" href="${esc(st.reportUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> รายงานฉบับเต็ม (GDACS)</a>` : ''}</div>`;
    }
    /** ภาพจากกล้องใน popup — ขอภาพเมื่อผู้ใช้เปิด popup เท่านั้น กล้อง กทม. ไม่ขอ (ต้นทางช้า 10–20 วินาที) */

    /* ---- ลมผิวพื้น (อนุภาคเคลื่อนไหว) ---- */
    async function setWind(on) {
        FL.wind = on;
        sync(['optWind', 'layerWind'], on);
        const note = $('windNote');
        if (!on) { H.Map.setWind(null); note.textContent = 'อนุภาคเคลื่อนตามทิศและความเร็วลมที่ระดับ 10 เมตร ทั่วไทยและประเทศรอบข้าง — เร็วและสีอุ่นขึ้น = ลมแรงขึ้น'; return; }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            FL.wind = false; sync(['optWind', 'layerWind'], false);
            toast('เครื่องนี้ตั้งค่าลดการเคลื่อนไหวไว้ จึงไม่แสดงลมแบบเคลื่อนไหว — ดูลมได้ที่ปุ่ม Windy');
            return;
        }
        note.textContent = 'กำลังโหลดข้อมูลลม…';
        try {
            const wind = await H.loadWind();
            if (!FL.wind) return;
            await H.Map.setWind(wind);
            const f = wind.current || {};
            note.textContent = `ลมผิวพื้น ณ ${f.timeTh || '–'} น. · แรงสุดในพื้นที่ ${num(f.maxSpeedKmh)} กม./ชม. · จากแบบจำลอง (Open-Meteo) ตารางละ 2° จึงเห็นทิศทางภาพรวม ไม่ใช่ลมเฉพาะจุด — รายละเอียดดูที่ Windy`;
        } catch (e) {
            FL.wind = false; sync(['optWind', 'layerWind'], false);
            note.textContent = 'โหลดข้อมูลลมไม่ได้ในขณะนี้';
            toast('โหลดข้อมูลลมไม่ได้ในขณะนี้');
        }
    }

    /* ---- ลงทะเบียน ---- */
    A.layer('wind', { get: () => !!FL.wind, set: on => setWind(on) });
    A.layer('radar', { get: () => $('layerRadar').checked, set: on => setRadar(on) });
    A.layer('gauges', { get: () => FL.gauges, set: on => setGauges(on) });
    A.layer('cyclones', { get: () => FL.cyclones, set: on => setCyclones(on) });
    A.onTopic('rain', renderCycloneSummary);
    A.onClick('gauge', showGauge);
    A.onClick('cyclone', value => {
        const st = cycloneData && (cycloneData.storms || []).find(x => String(x.id) === value);
        if (!st || !st.current) return;
        if (!FL.cyclones) setCyclones(true);
        // ฝั่งเดียวกับที่แผนที่วาดพายุ (ต่อเนื่องจากลองจิจูดของไทย)
        let lng = st.current.lng; while (lng - 100 > 180) lng -= 360; while (lng - 100 < -180) lng += 360;
        H.Map.focus([st.current.lat, lng], 5);
        if (isMobile()) setSnap('peek');
    });
    A.onAction('retry-gauges', () => setGauges(true));
    A.onAction('retry-cyclones', () => { cycloneData = null; renderCycloneSummary(); });
    A.onInit(() => {
        $('optRadar').addEventListener('change', e => setRadar(e.target.checked));
        $('layerRadar').addEventListener('change', e => setRadar(e.target.checked));
        $('radarPlay').addEventListener('click', toggleRadarPlay);
        $('radarSlider').addEventListener('input', e => { pauseRadar(); if (!$('optRadar').checked) setRadar(true); H.Map.setRadarFrame(Number(e.target.value), true); updateRadarLabel(); });
        for (const id of ['optGauges', 'layerGauges']) $(id).addEventListener('change', e => setGauges(e.target.checked));
        $('gaugePeriod').addEventListener('click', e => { const b = e.target.closest('[data-gp]'); if (b) { FL.gaugePeriod = b.dataset.gp; H.store.set('gaugePeriod', FL.gaugePeriod); setGauges(true).then(refreshLayerUi); } });
        for (const id of ['optCyclones', 'layerCyclones']) $(id).addEventListener('change', e => setCyclones(e.target.checked));
        for (const id of ['optWind', 'layerWind']) $(id).addEventListener('change', e => setWind(e.target.checked));
        setGauges(false); setWind(false);
        H.on('map:clickGauge', st => H.Map.popup([st.lat, st.lng], gaugePopupHtml(st)));
        H.on('map:clickCyclone', ({ storm, latlng }) => H.Map.popup(latlng, cyclonePopupHtml(storm)));
    });

})();
