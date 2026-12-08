/**
 * Camera Hub — เครื่องบินที่กำลังบิน (api/flights.php — สัญญาณ ADS-B จากเครือข่ายอาสาสมัคร)
 *
 * ชั้นข้อมูล flights: ไอคอนเครื่องบินหันตามทิศที่บิน รูปร่างตามประเภทเครื่อง อัปเดตทุก ~20 วินาที · วาดเฉพาะลำที่อยู่ในจอ (จำกัดจำนวน)
 * แตะเครื่องบิน → ต้นทาง–ปลายทาง สายการบิน เส้นทางที่บินมาจริง (เส้นทึบ) และแนวไปปลายทาง (เส้นประ) บนแผนที่
 * เครื่องที่แจ้งเหตุฉุกเฉิน (squawk 7500/7600/7700) เป็นสีแดงและขึ้นในสรุปเสมอ
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, isMobile, setSnap, FL } = A;
    const EMERGENCY = { hijack: 'แจ้งเหตุปล้นยึดอากาศยาน (7500)', radio: 'วิทยุสื่อสารขัดข้อง (7600)', general: 'เหตุฉุกเฉินทั่วไป (7700)' };
    let data = null, layer = null, drawBound = null;

    const altText = it => (it.ground ? 'อยู่บนพื้น' : it.alt != null ? `${num(it.alt)} ฟุต (${num(Math.round(it.alt * 0.3048 / 10) * 10)} ม.)` : 'ไม่ทราบความสูง');
    const colorOf = it => (it.emergency ? '#ef4444' : it.ground ? '#cbd5e1' : it.alt != null && it.alt < 10000 ? '#fde047' : '#22d3ee');
    /**
     * ประเภทเครื่อง — จากรหัสแบบเครื่อง (ICAO type designator) ก่อน แล้วจึงใช้หมวดของ ADS-B (A1 เบา · A2 เล็ก · A3 ใหญ่ · A5 หนัก · A7 เฮลิคอปเตอร์)
     * รูปหันขึ้นทิศเหนือ (หมุนตามทิศที่บิน) ขอบเข้ม + เงาขาว ให้เห็นชัดบนแผนที่ทุกแบบ · size = ขนาดไอคอน (px)
     */
    const KIND = {
        heavy:   { th: 'ลำตัวกว้าง', size: 34, d: 'M12 .8c1 0 1.9 1.4 1.9 3.2v4.4l8.9 5.6v2.5l-8.9-2.8v4.3l3.1 2.2v2L12 21l-5 1.2v-2l3.1-2.2v-4.3l-8.9 2.8V14l8.9-5.6V4c0-1.8.9-3.2 1.9-3.2zM5.9 10.4h1.5v2.5H5.9zM16.6 10.4h1.5v2.5h-1.5z' },
        jet:     { th: 'เครื่องบินโดยสาร', size: 28, d: 'M12 1.5c.9 0 1.6 1.2 1.6 2.8v4.9l8.4 5v2.3l-8.4-2.6v4.6l2.6 1.9v1.9L12 21.2l-4.2 1.1v-1.9l2.6-1.9v-4.6L2 16.5v-2.3l8.4-5V4.3c0-1.6.7-2.8 1.6-2.8z' },
        bizjet:  { th: 'เจ็ตส่วนตัว', size: 24, d: 'M12 1.8c.7 0 1.2 1 1.2 2.5v5.9l7.6 5.2v1.7L13.2 15v3.2c1 .2 3.2 1.3 3.2 1.3v1.6L12 20l-4.4 1.1v-1.6s2.2-1.1 3.2-1.3V15l-7.6 2.1v-1.7l7.6-5.2V4.3c0-1.5.5-2.5 1.2-2.5zM9.2 14.6h1.2v3H9.2zM13.6 14.6h1.2v3h-1.2z' },
        prop:    { th: 'ใบพัด', size: 26, d: 'M12 2c.8 0 1.4 1 1.4 2.4v4.3H22v2.6h-8.6v6.4l3.2 1.4v1.7L12 20l-4.6.8v-1.7l3.2-1.4v-6.4H2V8.7h8.6V4.4C10.6 3 11.2 2 12 2zM5.6 6.9h1.6v1.8H5.6zM16.8 6.9h1.6v1.8h-1.6z' },
        light:   { th: 'เครื่องบินเล็ก', size: 22, d: 'M12 3.2c.6 0 1 .7 1 1.6v3.4h8v2.4h-8v6.2l2.6.9v1.6H8.4v-1.6l2.6-.9v-6.2H3V8.2h8V4.8c0-.9.4-1.6 1-1.6zM9.6 2.4h4.8v.9H9.6z' },
        heli:    { th: 'เฮลิคอปเตอร์', size: 26, d: 'M12 6.2c1.8 0 2.8 1.6 2.8 3.6 0 1.7-.7 3.1-1.9 3.6v5.4h2.3v1.5H8.8v-1.5h2.3v-5.4c-1.2-.5-1.9-1.9-1.9-3.6 0-2 1-3.6 2.8-3.6zM3.2 4.6l1-1L12 8.9l7.8-5.3 1 1L13.4 10l7.4 5.4-1 1L12 11.1l-7.8 5.3-1-1L10.6 10z' }
    };
    const TYPE_RULES = [
        ['heli', /^(H\d|EC\d|AS\d|B06|B407|B412|B429|B505|R22|R44|R66|S76|S92|A109|A139|A169|A189|AW\d|BK17|MI8|MI17|UH\d|CH47|EC[A-Z]|H1[2-9])/],
        ['heavy', /^(A30|A31|A33|A34|A35|A38|B74|B76|B77|B78|IL96|MD11|A124|C17|C5M|B52)/],
        ['prop', /^(AT4|AT7|DH8|SF34|SB20|B190|C208|PC12|PC6|D328|AN2|AN3|L410|E120|C130|C295|CN35|DHC|BE20|B350|JS\d)/],
        ['bizjet', /^(GLF|GL\dT|GLEX|GA\d|C25|C5\d\d|C6\d\d|C68|C7\d\d|LJ\d|F2TH|F900|FA\d|E50P|E55P|E35L|H25|CL\d\d|PC24|HDJT|PRM1)/],
        ['light', /^(C1\d\d|C2\d\d|P28|PA\d|DA4|DA2|DA6|SR2|TB\d|C42|TECN|DV20|AA5|M20|BE3|BE5|RV\d|ULAC|GLID)/]
    ];
    const kindOf = it => {
        const t = String(it.type || '').toUpperCase();
        for (const [k, re] of TYPE_RULES) if (re.test(t)) return k;
        return { A7: 'heli', A5: 'heavy', A4: 'heavy', A1: 'light', A2: t ? 'jet' : 'light' }[it.cat] || 'jet';
    };
    const planeHtml = (it, label) => {
        const k = KIND[kindOf(it)], size = it.emergency ? k.size + 6 : it.ground ? Math.round(k.size * 0.72) : k.size;
        return `<span class="plane-pin${it.emergency ? ' sos' : ''}${it.ground ? ' parked' : ''}" style="--c:${colorOf(it)};--s:${size}px">
            <svg viewBox="0 0 24 24" style="transform:rotate(${Math.round(it.track ?? 0)}deg)" aria-hidden="true"><path d="${k.d}"/></svg>${label ? `<b>${esc(label)}</b>` : ''}</span>`;
    };
    const kindIcon = k => `<svg class="plane-mini" viewBox="0 0 24 24" aria-hidden="true"><path d="${KIND[k].d}"/></svg>`;
    function draw() {
        if (!layer) return;
        layer.clearLayers();
        if (!data) return;
        const map = H.Map.map, view = map.getBounds().pad(0.1), max = H.PERF.light ? 60 : 180;
        // ฉุกเฉินก่อน แล้วลำที่กำลังบิน (ลำที่จอดอยู่แสดงเมื่อซูมใกล้)
        const list = data.items.filter(it => view.contains([it.lat, it.lng]) && (it.emergency || !it.ground || map.getZoom() >= 11))
            .sort((a, b) => (b.emergency - a.emergency) || (a.ground - b.ground)).slice(0, max);
        // ป้ายชื่อเรียกขาน: เมื่อซูมใกล้พอ หรือมีไม่กี่ลำในจอ (ลำที่แจ้งเหตุฉุกเฉินมีป้ายเสมอ)
        const labels = map.getZoom() >= 8 || list.length <= 25;
        for (const it of list) {
            const m = L.marker([it.lat, it.lng], { keyboard: false, zIndexOffset: it.emergency ? 3000 : it.ground ? 1200 : 2000, title: it.flight || it.reg || it.hex,
                icon: L.divIcon({ className: 'sensor-wrap', iconSize: [34, 34], iconAnchor: [17, 17], html: planeHtml(it, labels || it.emergency ? (it.flight || it.reg || '') : '') }) });
            m.on('click', e => { L.DomEvent.stopPropagation(e); openFlight(it); });
            layer.addLayer(m);
        }
    }
    /* ---------------- เส้นทางของเที่ยวบินที่เลือก ---------------- */
    let routeLayer = null, openHex = null, routeBounds = null, keepRoute = false;
    function clearRoute() { if (routeLayer) { H.Map.map.removeLayer(routeLayer); routeLayer = null; } routeBounds = null; }
    /** จุดตามแนววงกลมใหญ่จาก a ไป b (ลองจิจูดต่อเนื่อง ไม่กระโดดข้าม ±180°) */
    function greatCircle(a, b, n = 48) {
        const rad = Math.PI / 180, [la1, lo1, la2, lo2] = [a[0] * rad, a[1] * rad, b[0] * rad, b[1] * rad];
        const d = 2 * Math.asin(Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2));
        if (!(d > 0)) return [a, b];
        const out = [];
        for (let i = 0; i <= n; i++) {
            const f = i / n, A1 = Math.sin((1 - f) * d) / Math.sin(d), B1 = Math.sin(f * d) / Math.sin(d);
            const x = A1 * Math.cos(la1) * Math.cos(lo1) + B1 * Math.cos(la2) * Math.cos(lo2), y = A1 * Math.cos(la1) * Math.sin(lo1) + B1 * Math.cos(la2) * Math.sin(lo2), z = A1 * Math.sin(la1) + B1 * Math.sin(la2);
            let lng = Math.atan2(y, x) / rad;
            if (out.length) { const prev = out[out.length - 1][1]; while (lng - prev > 180) lng -= 360; while (lng - prev < -180) lng += 360; }
            out.push([Math.atan2(z, Math.sqrt(x * x + y * y)) / rad, lng]);
        }
        return out;
    }
    const airportPin = (ap, role) => L.marker([ap.lat, ap.lng], { keyboard: false, interactive: false, zIndexOffset: 1500,
        icon: L.divIcon({ className: 'sensor-wrap', iconSize: [10, 10], iconAnchor: [5, 5], html: `<span class="airport-pin ${role}"><b>${esc(ap.iata || ap.icao)}</b></span>` }) });
    function drawRoute(it, d) {
        clearRoute();
        routeLayer = L.layerGroup();
        const here = [it.lat, it.lng], color = colorOf(it);
        const track = (d.track || []).map(p => [p[0], p[1]]);
        if (track.length > 1) {
            // ช่วงจากสนามบินต้นทางถึงจุดแรกที่มีบันทึก (ถ้าบันทึกไม่ได้เริ่มที่สนามบิน) เป็นเส้นประจาง
            if (d.origin && H.km([d.origin.lat, d.origin.lng], track[0]) > 30) L.polyline(greatCircle([d.origin.lat, d.origin.lng], track[0]), { pane: 'rivers', color, weight: 2, opacity: 0.45, dashArray: '2 7', interactive: false }).addTo(routeLayer);
            L.polyline(track.concat([here]), { pane: 'rivers', color: '#0b1220', weight: 5.5, opacity: 0.55, interactive: false }).addTo(routeLayer);
            L.polyline(track.concat([here]), { pane: 'rivers', color, weight: 3, opacity: 0.95, interactive: false }).addTo(routeLayer);
        } else if (d.origin) L.polyline(greatCircle([d.origin.lat, d.origin.lng], here), { pane: 'rivers', color, weight: 2, opacity: 0.5, dashArray: '2 7', interactive: false }).addTo(routeLayer);
        if (d.destination) L.polyline(greatCircle(here, [d.destination.lat, d.destination.lng]), { pane: 'rivers', color: '#e2e8f0', weight: 2.2, opacity: 0.85, dashArray: '8 8', interactive: false }).addTo(routeLayer);
        if (d.origin) airportPin(d.origin, 'from').addTo(routeLayer);
        if (d.destination) airportPin(d.destination, 'to').addTo(routeLayer);
        routeLayer.addTo(H.Map.map);
        routeBounds = L.latLngBounds([here]);
        track.forEach(p => routeBounds.extend(p));
        if (d.origin) routeBounds.extend([d.origin.lat, d.origin.lng]);
        if (d.destination) routeBounds.extend([d.destination.lat, d.destination.lng]);
    }
    const place = ap => `${esc(ap.iata || ap.icao)} <small>${esc(ap.city || ap.name)}${ap.country ? ', ' + esc(ap.country) : ''}</small>`;
    function routeHtml(it, d, failed) {
        if (failed) return '<p class="pop-sub">โหลดเส้นทางของเที่ยวบินนี้ไม่ได้ในขณะนี้</p>';
        if (!d) return loadingHtml('กำลังหาต้นทาง–ปลายทางและเส้นทางที่บินมา…');
        const eta = d.remainingKm != null && it.kmh > 150 ? Math.round(d.remainingKm / it.kmh * 60) : null;
        const arrive = eta != null ? new Date(Date.now() + eta * 60000).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }) : null;
        const ac = d.aircraft;
        return `${d.origin && d.destination ? `<div class="fl-route"><span>${place(d.origin)}</span><i class="fa-solid fa-plane"></i><span>${place(d.destination)}</span></div>
                ${d.progress != null ? `<div class="fl-bar" style="--p:${Math.max(2, Math.min(100, d.progress))}%;--c:${colorOf(it)}" role="img" aria-label="บินมาแล้ว ${d.progress}%"><span></span></div>` : ''}
                <div class="facts">${d.airline ? `<div><small>สายการบิน</small><strong>${esc(d.airline)}${d.flightNo ? ' · ' + esc(d.flightNo) : ''}</strong></div>` : ''}
                    <div><small>ระยะทางทั้งหมด</small><strong>${num(d.totalKm)} กม.</strong></div>
                    ${d.remainingKm != null ? `<div><small>เหลือถึงปลายทาง</small><strong>${num(d.remainingKm)} กม.</strong></div>` : ''}
                    ${eta != null ? `<div><small>ถึงโดยประมาณ</small><strong>${eta >= 60 ? Math.floor(eta / 60) + ' ชม. ' : ''}${eta % 60} นาที (~${esc(arrive)} น.)</strong></div>` : ''}</div>
                ${d.routeUncertain ? '<p class="pop-desc"><i class="fa-solid fa-triangle-exclamation"></i> ตำแหน่งปัจจุบันอยู่ห่างแนวเส้นทางนี้มาก — ต้นทาง/ปลายทางในฐานข้อมูลอาจไม่ใช่ของเที่ยวบินวันนี้</p>' : ''}`
            : '<p class="pop-sub">ฐานข้อมูลไม่มีต้นทาง–ปลายทางของชื่อเรียกขานนี้ (เช่น เที่ยวบินเช่าเหมาลำ เครื่องส่วนตัว หรือทหาร)</p>'}
            ${d.destination || (d.track && d.track.length > 1) ? '<button type="button" class="btn btn-sm btn-block" data-action="flight-fit"><i class="fa-solid fa-expand"></i> ดูทั้งเส้นทางบนแผนที่</button>' : ''}
            <p class="pop-sub">${d.track && d.track.length > 1 ? `เส้นทึบ = เส้นทางที่บินมาจริง ${num(d.flownKm)} กม.` : 'ยังไม่มีบันทึกเส้นทางที่บินมา'}${d.destination ? ' · เส้นประ = แนวตรงไปปลายทาง (ไม่ใช่แผนการบินจริง)' : ''}</p>
            ${ac && (ac.type || ac.owner) ? `<p class="pop-sub">${esc([ac.manufacturer, ac.type].filter(Boolean).join(' '))}${ac.owner ? ' · ' + esc(ac.owner) : ''}</p>` : ''}
            ${ac && ac.photoThumb ? `<a class="fl-photo" href="${esc(ac.photo || ac.photoThumb)}" target="_blank" rel="noopener noreferrer"><img src="${esc(ac.photoThumb)}" alt="ภาพเครื่องบินทะเบียน ${esc(ac.reg || '')}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.fl-photo').remove()"><small>ภาพเครื่องลำนี้ · airport-data.com</small></a>` : ''}`;
    }
    function popupHtml(it, d, failed) {
        const name = it.flight || it.reg || it.hex.toUpperCase(), k = kindOf(it);
        return `<div class="pop pop-wide" data-flight-pop="${esc(it.hex)}"><span class="wchip" style="--w:${colorOf(it)}">${it.emergency ? esc(EMERGENCY[it.emergencyKind] || 'แจ้งเหตุฉุกเฉิน') : it.ground ? 'อยู่บนพื้น' : 'กำลังบิน'}</span>
            <h3>${kindIcon(k)} ${esc(name)}</h3>
            <p class="pop-sub">${esc([KIND[k].th, it.type, it.reg && 'ทะเบียน ' + it.reg, 'ICAO ' + it.hex.toUpperCase()].filter(Boolean).join(' · '))}</p>
            ${routeHtml(it, d, failed)}
            <div class="facts"><div><small>ความสูง</small><strong>${esc(altText(it))}</strong></div>
                <div><small>ความเร็วเทียบพื้น</small><strong>${it.kmh != null ? num(it.kmh) + ' กม./ชม.' : '–'}</strong></div>
                <div><small>ทิศที่บิน</small><strong>${it.track != null ? num(it.track) + '°' : '–'}</strong></div>
                <div><small>ไต่ / ลด</small><strong>${it.vrate != null && !it.ground ? (it.vrate > 100 ? '▲ ' : it.vrate < -100 ? '▼ ' : '') + num(Math.abs(it.vrate)) + ' ฟุต/นาที' : '–'}</strong></div>
                <div><small>Squawk</small><strong>${esc(it.squawk || '–')}</strong></div></div>
            <a class="pop-link" href="https://adsb.lol/?icao=${esc(it.hex)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> ติดตามลำนี้บน adsb.lol</a>
            <p class="pop-sub">ต้นทาง–ปลายทางจากฐานข้อมูลชื่อเรียกขาน (adsbdb) อาจไม่ตรงกับเที่ยวบินจริง · ตำแหน่งจากสัญญาณ ADS-B · ห้ามใช้เพื่อการเดินอากาศ</p></div>`;
    }
    /** เปิด popup ทันทีด้วยข้อมูลที่มี แล้วเติมต้นทาง–ปลายทางและวาดเส้นทางเมื่อโหลดเสร็จ · เส้นทางหายเมื่อปิด popup */
    async function openFlight(it) {
        openHex = it.hex; keepRoute = false;
        clearRoute();
        const map = H.Map.map;
        H.Map.popup([it.lat, it.lng], popupHtml(it, null));
        const d = await H.loadFlightDetail(it.hex, it.flight).catch(() => null);
        for (let i = 0; i < 16 && openHex === it.hex; i++) {
            const pop = map._popup, el = pop && pop.isOpen() && pop.getElement();
            if (el && el.querySelector(`[data-flight-pop="${it.hex}"]`)) {
                pop.setContent(popupHtml(it, d, !d));
                // เส้นทางหายเมื่อปิด popup — ยกเว้นตอนกด "ดูทั้งเส้นทาง" (ปิด popup เพื่อให้เห็นทั้งเส้น เส้นค้างไว้จนเลือกลำอื่น กด Esc หรือปิดชั้นข้อมูล)
                if (d) { drawRoute(it, d); map.once('popupclose', () => { if (openHex === it.hex && !keepRoute) { openHex = null; clearRoute(); } }); }
                return;
            }
            await new Promise(r => setTimeout(r, 250));
        }
    }
    async function setFlights(on) {
        FL.flights = on;
        sync(['optFlights', 'layerFlights'], on);
        const box = $('flightSummary'), map = H.Map.map;
        if (!on) {
            clearRoute(); openHex = null;
            if (layer) { map.removeLayer(layer); layer = null; }
            if (drawBound) { map.off('moveend', drawBound); drawBound = null; }
            box.innerHTML = '<p class="panel-note">ตำแหน่งเครื่องบินเหนือไทยและประเทศรอบข้างแบบสด จากสัญญาณ ADS-B (ข้อมูลเปิด adsb.lol)</p>';
            return;
        }
        if (!layer) { layer = L.layerGroup([], { attribution: 'เครื่องบิน: <a href="https://adsb.lol/" target="_blank" rel="noopener">adsb.lol</a> (ODbL)' }).addTo(map); drawBound = draw; map.on('moveend', drawBound); }
        if (!data) box.innerHTML = loadingHtml('กำลังโหลดตำแหน่งเครื่องบิน…');
        try {
            const d = data = await H.loadFlights();
            if (!FL.flights) return;
            draw();
            const low = d.items.filter(it => !it.ground && it.alt != null && it.alt < 10000).length;
            box.innerHTML = `<p class="layer-count"><strong>${num(d.airborne)}</strong> ลำกำลังบิน <small>บนพื้น ${num(d.ground)} · ต่ำกว่า 10,000 ฟุต ${num(low)} ลำ · อัปเดตทุก ~20 วินาที</small></p>
                ${d.emergencies.length ? `<p class="hz-flag"><i class="fa-solid fa-triangle-exclamation"></i> แจ้งเหตุฉุกเฉิน ${num(d.emergencies.length)} ลำ: ${d.emergencies.slice(0, 4).map(e => `<button type="button" class="link-btn" data-flight="${esc(e.hex)}">${esc(e.flight || e.hex.toUpperCase())} (${esc(e.squawk || '')})</button>`).join(' ')}</p>` : ''}
                <div class="fl-kinds">${Object.keys(KIND).map(k => [k, d.items.filter(it => kindOf(it) === k).length]).filter(([, n]) => n).map(([k, n]) => `<span title="${esc(KIND[k].th)}">${kindIcon(k)} ${esc(KIND[k].th)} <b>${num(n)}</b></span>`).join('')}</div>
                <ul class="legend-rows"><li><i class="lg-dot" style="--c:#22d3ee"></i><span>กำลังบิน (สูงกว่า 10,000 ฟุต)</span></li><li><i class="lg-dot" style="--c:#fde047"></i><span>บินต่ำ — ขึ้น/ลงใกล้สนามบิน</span></li><li><i class="lg-dot" style="--c:#cbd5e1"></i><span>จอดอยู่บนพื้น (เห็นเมื่อซูมใกล้)</span></li><li><i class="lg-dot" style="--c:#ef4444"></i><span>แจ้งเหตุฉุกเฉิน (squawk 7500 / 7600 / 7700)</span></li></ul>
                <p class="panel-note">แตะเครื่องบินเพื่อดูต้นทาง–ปลายทางและเส้นทางที่บินมา · ${esc(d.note)} · ต้นทาง ${esc(d.via)} · ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.flights && !data) box.innerHTML = errorHtml('โหลดตำแหน่งเครื่องบินไม่ได้', 'retry-flights');
        }
    }
    function showFlight(hex) {
        const it = data && data.items.find(x => x.hex === hex);
        if (!it) return;
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 9));
        if (isMobile()) setSnap('peek');
        setTimeout(() => openFlight(it), 350);
    }

    A.layer('flights', { get: () => !!FL.flights, set: on => setFlights(on) });
    A.onClick('flight', showFlight);
    A.onAction('retry-flights', () => setFlights(true));
    A.onAction('flight-fit', () => {
        if (!routeBounds) return;
        const b = routeBounds;
        keepRoute = true;
        H.Map.closePopup();
        if (isMobile()) setSnap('peek');
        H.Map.fitKeys([b.getSouthWest(), b.getNorthEast()], 9);   // เว้นขอบตามแผงที่เปิดอยู่
        A.toast('แสดงทั้งเส้นทาง — แตะเครื่องบินอีกครั้งเพื่อดูรายละเอียด · กด Esc หรือเลือกลำอื่นเพื่อล้างเส้น');
    });
    A.onEscape(() => { if (routeLayer && keepRoute) { keepRoute = false; openHex = null; clearRoute(); return true; } return false; });
    A.onInit(() => {
        for (const id of ['optFlights', 'layerFlights']) $(id).addEventListener('change', e => setFlights(e.target.checked));
        setFlights(false);
    });
})();
