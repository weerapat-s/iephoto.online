/**
 * Camera Hub — ตรวจใกล้ฉัน / ตรวจรอบจุดที่เลือก: สรุปข้อมูลทุกชั้นรอบพิกัดหนึ่ง
 *
 * เรียกจากปุ่มตำแหน่ง และจากการคลิกขวา/กดค้างบนแผนที่
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { esc, num, loadingHtml, nearCamButtons, nearestStation } = A;

    /* =====================================================================
     * ตำแหน่งผู้ใช้
     * ===================================================================== */
    /** ระยะ (กม.) จากจุดถึงเส้นถนน — ประมาณจากจุดยอดของเส้น (ช่วงถนนสั้น จุดยอดถี่พอ) */
    function distToLine(ll, geom) {
        let best = Infinity;
        for (const line of geom.type === 'MultiLineString' ? geom.coordinates : [geom.coordinates]) {
            for (const p of line) { const d = H.km(ll, [p[1], p[0]]); if (d < best) best = d; }
        }
        return best;
    }
    /**
     * "ตรวจใกล้ฉัน" / "ตรวจจุดนี้": สรุปสิ่งที่ข้อมูลทุกชั้นบอกเกี่ยวกับรอบจุดนั้น + กล้องที่ใกล้ที่สุด
     * ไม่พบรายงาน ≠ ไม่ท่วม — ข้อความผลลัพธ์บอกขอบเขตของข้อมูลเสมอ
     */
    let nearReq = 0;
    async function checkNear(ll, title) {
        const req = ++nearReq;
        const [lat, lng] = ll;
        H.Map.popup(ll, `<div class="pop pop-wide"><h3>${esc(title)}</h3>${loadingHtml('กำลังตรวจข้อมูลรอบจุดนี้…')}</div>`);
        const [traffy, sensors, roads, elev, sat, crowd, shelters, addr] = await Promise.all([
            H.loadTraffy(24).catch(() => null), H.loadBmaSensors().catch(() => null), H.loadFloodRoads().catch(() => null),
            H.Map.elevationAt(lat, lng), H.gistdaIdentify('flood3', lat, lng).catch(() => null), H.loadCrowd().catch(() => null),
            H.loadShelters().catch(() => null), H.loadAddress(lat, lng).catch(() => null)
        ]);
        if (req !== nearReq) return;
        const rows = [];
        let alarm = false;
        // 1) เซนเซอร์ถนน กทม. ในรัศมี 2 กม.
        if (sensors) {
            const wet = sensors.items.filter(it => it.status === 'flooding' || it.status === 'minor_flood')
                .map(it => ({ it, d: H.km(ll, [it.lat, it.lng]) })).filter(x => x.d <= 2).sort((a, b) => a.d - b.d);
            if (wet.length) { alarm = true; rows.push(['#ef4444', `เซนเซอร์ถนนพบน้ำท่วม ${wet.length} จุดในรัศมี 2 กม.`, `ใกล้สุด ${esc(wet[0].it.name.replace(/\s*\*$/, ''))} · ${wet[0].it.cm != null ? num(wet[0].it.cm) + ' ซม. · ' : ''}${H.fmtDist(wet[0].d)}`]); }
        }
        // 2) ถนนน้ำท่วมในรัศมี 1 กม.
        if (roads) {
            const near = roads.features.map(f => ({ f, st: H.Map.roadStatus(f.properties), d: distToLine(ll, f.geometry) })).filter(x => x.d <= 1 && ['blocked', 'risky', 'caution'].includes(x.st)).sort((a, b) => a.d - b.d);
            const blocked = near.filter(x => x.st === 'blocked');
            if (near.length) {
                if (blocked.length) alarm = true;
                rows.push([blocked.length ? '#ef4444' : '#f97316', `ถนนมีรายงานน้ำท่วม ${near.length} ช่วงในรัศมี 1 กม.${blocked.length ? ' (รถเก๋งผ่านไม่ได้ ' + blocked.length + ' ช่วง)' : ''}`, `ใกล้สุด ${esc(near[0].f.properties.name || 'ถนนไม่ทราบชื่อ')} · ${H.fmtDist(near[0].d)}`]);
            }
        }
        // 3) เรื่องร้องเรียน 24 ชม. ในรัศมี 1 กม.
        if (traffy) {
            const near = traffy.items.map(it => ({ it, d: H.km(ll, [it.lat, it.lng]) })).filter(x => x.d <= 1 && x.it.st !== 'finish').sort((a, b) => a.d - b.d);
            if (near.length) { if (near.length >= 3) alarm = true; rows.push(['#f59e0b', `ประชาชนแจ้งน้ำท่วม ${near.length} เรื่องในรัศมี 1 กม. (24 ชม.)`, `ใกล้สุด ${H.fmtDist(near[0].d)} · ${H.fmtAge(Date.now() - Date.parse(near[0].it.t))}`]); }
        }
        // 3.5) รายงานระดับน้ำจากประชาชน (ที่ยังไม่มีผู้แจ้งว่าลดแล้ว) ในรัศมี 1 กม.
        if (crowd) {
            const near = crowd.items.filter(it => !it.cleared).map(it => ({ it, d: H.km(ll, [it.lat, it.lng]) })).filter(x => x.d <= 1).sort((a, b) => a.d - b.d);
            if (near.length) {
                const deepest = near.reduce((m, x) => Math.max(m, x.it.cm || 0), 0);
                if (near.length >= 2 || deepest >= 30) alarm = true;
                rows.push([deepest ? H.Map.depthClass({ cm: deepest }).color : '#38bdf8', `ประชาชนรายงานระดับน้ำ ${near.length} จุดในรัศมี 1 กม.${deepest ? ' · ลึกสุดราว ' + num(deepest) + ' ซม.' : ''}`, `ใกล้สุด ${H.fmtDist(near[0].d)} · ${H.fmtAge(Date.now() - Date.parse(near[0].it.t))}`]);
            }
        }
        // 4) ดาวเทียม 3 วัน
        if (sat && sat.items && sat.items[0]) { alarm = true; rows.push(['#38bdf8', 'ดาวเทียมพบน้ำท่วมที่จุดนี้ในรอบ 3 วัน', esc([sat.items[0].tb_tn, sat.items[0].ap_tn, sat.items[0].pv_tn].filter(Boolean).join(' '))]); }
        // 5) สถานีวัดน้ำใกล้สุด
        const stn = nearestStation({ lat, lng }, 8);
        if (stn) {
            const key = stn.net === 'dwr' ? H.stationStatus(stn.st) : H.bkkStatus(stn.st);
            rows.push([H.WATER[key].color, `สถานีวัดน้ำใกล้สุด: ${H.WATER[key].th}`, `${esc(stn.st.name)} · ${H.fmtDist(stn.d)}`]);
        }
        // 6) ศูนย์พักพิงที่ใกล้ที่สุด (ฐานข้อมูล กทม. + รายการที่เทศบาลยืนยัน) ในรัศมี 10 กม.
        if (shelters) {
            const near = shelters.items.map(it => ({ it, d: H.km(ll, [it.lat, it.lng]) })).filter(x => x.d <= 10 && x.it.status !== 'closed').sort((a, b) => a.d - b.d)[0];
            if (near) rows.push(['#34d399', `ศูนย์พักพิงใกล้สุด: ${esc(near.it.name)}`, `${H.fmtDist(near.d)}${near.it.capacity ? ' · รองรับ ' + num(near.it.capacity) + ' คน' : ''} · ${near.it.curated ? 'เทศบาลยืนยันแล้ว' : 'โทรสอบถามก่อนเดินทาง'}`]);
        }
        const inMetro = lat > 13.45 && lat < 14.25 && lng > 100.2 && lng < 101.0;
        const verdict = alarm ? '<span class="wchip" style="--w:#ef4444">มีรายงานน้ำท่วมใกล้จุดนี้</span>'
            : '<span class="wchip" style="--w:#94a3b8">ไม่พบรายงานน้ำท่วมใกล้จุดนี้</span>';
        // ที่อยู่ของจุด: Longdo Map (ระบุอาคาร/ห้างใกล้จุดได้) · ใช้ Longdo ไม่ได้ = OpenStreetMap Nominatim
        const place = addr && addr.label ? `<p class="pop-sub"><i class="fa-solid fa-location-dot"></i> ${addr.aoi ? esc(addr.aoi) + ' · ' : ''}${esc(addr.label)} <small>(${addr.provider === 'longdo' ? 'Longdo Map' : 'OpenStreetMap'})</small></p>` : '';
        H.Map.popup(ll, `<div class="pop pop-wide">${verdict}<h3>${esc(title)}</h3>${place}
            ${rows.length ? `<ul class="near-facts">${rows.map(([c, a, b]) => `<li><i class="lg-dot" style="--c:${c}"></i><span><b>${a}</b><small>${b}</small></span></li>`).join('')}</ul>` : ''}
            <div class="facts">${elev != null && elev > -5 ? `<div><small>ความสูงพื้นที่โดยประมาณ</small><strong>${num(elev, 1)} ม.รทก.</strong></div>` : ''}</div>
            <p class="pop-sub">${alarm ? '' : 'ไม่พบรายงาน ไม่ได้ยืนยันว่าไม่ท่วม · '}${inMetro ? 'ตรวจจากเซนเซอร์ถนน เรื่องร้องเรียน รายงานระดับน้ำ และรายงานถนน (กทม. และใกล้เคียง) กับภาพดาวเทียม' : 'นอก กทม. และปริมณฑล มีเฉพาะภาพดาวเทียมและสถานีวัดน้ำ — เซนเซอร์ถนน เรื่องร้องเรียน และรายงานระดับน้ำครอบคลุมเฉพาะ กทม. และใกล้เคียง'}</p>
            ${nearCamButtons(lat, lng, 3, true)}</div>`);
    }

    A.onInit(() => H.on('map:context', ll => checkNear([ll.lat, ll.lng], 'รอบจุดที่เลือก')));

    Object.assign(A, { checkNear });
})();
