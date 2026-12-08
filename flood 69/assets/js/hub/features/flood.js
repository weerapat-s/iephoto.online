/**
 * Camera Hub — น้ำท่วม: เซนเซอร์ถนน · ถนนน้ำท่วม · Traffy · รายงานระดับน้ำ · ดาวเทียม GISTDA · พื้นที่เสี่ยง · ระบบระบายน้ำ
 *
 * แผง "น้ำท่วม" และชั้นข้อมูล sensors / roads / traffy / crowd / gistda / freq / elev / risk / infra / hyacinth
 * รวมถึงการแตะแผนที่เพื่อดูรายละเอียดแปลงน้ำท่วม (identify)
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, toast, isMobile, setSnap, nearCamButtons, FL, S, body } = A;

    let traffyData = null, roadsData = null, sensorData = null, crowdData = null, infraData = null, traffyHours = 0;
    const INFRA_KINDS = ['pumps', 'gates', 'dykes', 'tunnels'];
    FL.infraKinds = new Set((H.store.get('infraKinds', INFRA_KINDS) || INFRA_KINDS).filter(k => INFRA_KINDS.includes(k)));
    if (!FL.infraKinds.size) FL.infraKinds = new Set(INFRA_KINDS);
    let crowdAll = [], traffyAll = [], roadsAll = [];   // ชุดเต็มก่อนกรองตามช่วงเวลา — ใช้วาดกราฟของตัวเลือกช่วงเวลา
    H.Time.feed('crowd', () => crowdAll.map(it => Date.parse(it.t)));
    H.Time.feed('traffy', () => traffyAll.map(it => Date.parse(it.t)));
    H.Time.feed('roads', () => roadsAll.map(f => f.properties.updated));

    /* =====================================================================
     * น้ำท่วม: GISTDA · Floodboard · Traffy Fondue · พื้นที่เสี่ยง กทม.
     * ===================================================================== */


    /* ---- กทม. เซนเซอร์น้ำท่วมถนน ---- */
    async function setSensors(on) {
        FL.sensors = on;
        sync(['optSensors', 'layerSensors'], on);
        const box = $('sensorsSummary');
        if (!on) { H.Map.setSensors(null); box.innerHTML = '<p class="panel-note">เซนเซอร์วัดระดับน้ำบนผิวถนนและอุโมงค์ของสำนักการระบายน้ำ กทม. (ค่าที่ตรวจวัดจริง)</p>'; return; }
        if (!sensorData) box.innerHTML = loadingHtml('กำลังโหลดเซนเซอร์…');
        try {
            sensorData = await H.loadBmaSensors();
            if (!FL.sensors) return;
            H.Map.setSensors(sensorData.items);
            const c = {};
            for (const it of sensorData.items) c[it.status] = (c[it.status] || 0) + 1;
            const wet = sensorData.items.filter(it => it.status === 'flooding' || it.status === 'minor_flood').sort((a, b) => (b.cm || 0) - (a.cm || 0));
            const broken = (c.malfunction || 0) + (c.temporary_malfunction || 0);
            box.innerHTML = `<ul class="legend-rows">
                    <li><i class="lg-dot" style="--c:#ef4444"></i><span>น้ำท่วม</span><b>${num(c.flooding)} จุด</b></li>
                    <li><i class="lg-dot" style="--c:#f59e0b"></i><span>น้ำท่วมขังเล็กน้อย</span><b>${num(c.minor_flood)} จุด</b></li>
                    <li><i class="lg-dot" style="--c:#22c55e"></i><span>ปกติ (แห้ง)</span><b>${num(c.normal)} จุด</b></li>
                    <li><i class="lg-dot" style="--c:#64748b"></i><span>เซนเซอร์ขัดข้อง — ไม่ทราบสถานะ</span><b>${num(broken)} จุด</b></li>
                </ul>
                ${wet.length ? `<ul class="report-list">${wet.slice(0, 10).map(it => `<li><button type="button" data-sensor="${esc(it.code)}">
                    <i class="lg-dot" style="--c:${H.Map.SENSOR_STATUS[it.status].color}"></i>
                    <span><b>${esc(it.name.replace(/\s*\*$/, ''))}</b><small>${esc(it.district ? 'เขต' + it.district : '')}${it.since ? ' · ท่วมมา ' + H.fmtAge(Date.now() - Date.parse(it.since)).replace('ที่แล้ว', '') : ''}</small></span>
                    <time>${it.cm != null ? num(it.cm) + ' ซม.' : ''}</time></button></li>`).join('')}</ul>` : '<p class="layer-empty">ตอนนี้ไม่มีเซนเซอร์ที่รายงานน้ำท่วม</p>'}
                <p class="panel-note">ดึงข้อมูล ${H.fmtTime(sensorData.fetchedAt)} น.${sensorData.stale ? ' (ข้อมูลเดิม)' : ''} · จุดที่ไม่มีเซนเซอร์หรือเซนเซอร์ขัดข้อง ไม่ได้แปลว่าไม่ท่วม</p>`;
        } catch (e) {
            if (FL.sensors) box.innerHTML = errorHtml('โหลดเซนเซอร์น้ำท่วมถนนของ กทม. ไม่ได้', 'retry-sensors');
        }
    }
    function sensorPopupHtml(it) {
        const st = H.Map.SENSOR_STATUS[it.status] || H.Map.SENSOR_STATUS.malfunction;
        return `<div class="pop"><span class="wchip" style="--w:${st.color}">${st.th}</span>
            <h3>${esc(it.name.replace(/\s*\*$/, ''))}</h3>
            <p class="pop-sub">${esc([it.code, it.district && 'เขต' + it.district, it.tunnel ? 'อุโมงค์' : ''].filter(Boolean).join(' · '))}</p>
            ${it.cm != null ? `<div class="facts"><div><small>ระดับน้ำบนถนน</small><strong>${num(it.cm)} ซม.</strong></div><div><small>สูงสุดรอบนี้</small><strong>${num(it.maxCm)} ซม.</strong></div><div><small>เริ่มท่วม</small><strong>${it.since ? H.fmtDateTime(it.since) : '–'}</strong></div></div>` : ''}
            ${it.cm > 0 ? H.Scene.street({ cm: it.cm, source: 'sensor' }) : ''}
            ${nearCamButtons(it.lat, it.lng, 2, !(it.cm > 0))}</div>`;
    }
    function showSensor(code) {
        const it = sensorData && sensorData.items.find(x => x.code === code);
        if (!it) return;
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 15));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], sensorPopupHtml(it)), 350);
    }

    function provinceCenter(name) {
        const n = String(name).replace(/^จ\./, '').trim();
        const pts = S.stations.filter(st => st.province === n);
        if (!pts.length) return null;
        return [pts.reduce((a, st) => a + st.lat, 0) / pts.length, pts.reduce((a, st) => a + st.lng, 0) / pts.length];
    }
    const passDate = raw => /^\d{8}$/.test(String(raw || '')) ? new Date(`${String(raw).slice(0, 4)}-${String(raw).slice(4, 6)}-${String(raw).slice(6, 8)}T12:00:00+07:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '–';

    /* ---- GISTDA น้ำท่วมจากดาวเทียม ---- */
    function setGistda(on) {
        FL.gistda = on;
        sync(['optGistda', 'layerGistda'], on);
        H.Map.setGistdaFlood(on ? FL.period : null);
        document.querySelectorAll('#gistdaPeriod .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.period === FL.period)));
        renderGistdaSummary();
    }
    let gistdaReq = 0;
    async function renderGistdaSummary() {
        const box = $('gistdaSummary');
        const req = ++gistdaReq;
        if (!FL.gistda) { box.innerHTML = '<p class="panel-note">ขอบเขตน้ำที่ดาวเทียมเรดาร์ตรวจพบ (ตรวจวัดจริง ไม่ใช่การพยากรณ์) เลือกช่วง 1, 3, 7 หรือ 30 วันล่าสุด</p>'; return; }
        box.innerHTML = loadingHtml('กำลังอ่านข้อมูลจาก GISTDA…');
        const days = { flood1: '1 วัน', flood3: '3 วัน', flood7: '7 วัน', flood30: '30 วัน' }[FL.period];
        try {
            const counts = await H.gistdaCounts();
            if (req !== gistdaReq) return;
            const info = counts.layers[FL.period] || {};
            const updated = info.updatedAt ? `GISTDA ปรับปรุงข้อมูล ${H.fmtDateTime(info.updatedAt)}` : '';
            if (info.error) throw new Error('count');
            if (!info.count) {
                box.innerHTML = `<p class="layer-empty">ไม่มีแปลงน้ำท่วมจากภาพดาวเทียมในรอบ ${days}</p>
                    <p class="panel-note">อาจยังไม่มีดาวเทียมผ่านหรือยังประมวลผลไม่เสร็จ ไม่ได้แปลว่าไม่มีน้ำท่วม — ลองช่วง 3 หรือ 7 วัน</p>`;
                return;
            }
            const head = `<p class="layer-count"><strong>${num(info.count)}</strong> แปลงที่ตรวจพบในรอบ ${days}</p>`;
            box.innerHTML = head + loadingHtml('กำลังสรุปพื้นที่รายจังหวัด…');
            const sum = await H.gistdaSummary(FL.period, p => {
                if (req === gistdaReq) box.innerHTML = head + loadingHtml(`กำลังสรุปพื้นที่รายจังหวัด ${Math.round((p.progress || 0) * 100)}%`);
            });
            if (req !== gistdaReq) return;
            box.innerHTML = `<p class="layer-count"><strong>${num(sum.areaRai)}</strong> ไร่ <small>(${num(sum.areaSqKm, 1)} ตร.กม.) · ${sum.provinces.length} จังหวัด · ${sum.tambons ? num(sum.tambons) + ' ตำบล' : num(sum.cells) + ' แปลง'}</small></p>
                ${sum.buildings != null ? `<div class="facts"><div><small>อาคารในพื้นที่น้ำ</small><strong>${num(sum.buildings)}</strong></div><div><small>ประชากรโดยประมาณ</small><strong>${num(sum.population)}</strong></div><div><small>นาข้าว</small><strong>${num(sum.riceRai)} ไร่</strong></div></div>` : ''}
                <ul class="rank-list">${sum.provinces.slice(0, 8).map(p => `<li><button type="button" data-province="${esc(p.province)}"><span>${esc(p.province)}</span><b>${num(p.areaRai)} ไร่</b></button></li>`).join('')}</ul>
                ${sum.provinces.length > 8 ? `<p class="panel-note">และอีก ${sum.provinces.length - 8} จังหวัด</p>` : ''}
                <p class="panel-note">${sum.lastPass ? 'ดาวเทียมผ่านล่าสุด ' + passDate(sum.lastPass) + ' · ' : ''}${updated} · แตะชื่อจังหวัดเพื่อย้ายแผนที่ · ตัวเลขผลกระทบเป็นค่าที่ GISTDA ประเมินจากภาพดาวเทียม ไม่ใช่ยอดสำรวจภาคสนาม</p>`;
        } catch (e) {
            console.error('[Hub] gistda summary', e);
            if (req === gistdaReq) box.innerHTML = errorHtml('อ่านข้อมูลสรุปจาก GISTDA ไม่ได้ (ภาพบนแผนที่ยังแสดงตามปกติ)', 'retry-gistda');
        }
    }
    function setElev(on) {
        FL.elev = on;
        sync(['optElev', 'layerElev'], on);
        H.Map.setElevation(on);
        if (on && H.Map.map.getZoom() < 7) toast('ซูมเข้าระดับจังหวัดเพื่อเห็นชั้นความสูงพื้นที่');
    }
    function setFreq(on) {
        FL.freq = on;
        sync(['optFreq', 'layerFreq'], on);
        H.Map.setGistdaFreq(on);
        if (on && H.Map.map.getZoom() < 8) toast('ซูมเข้าระดับจังหวัดเพื่อเห็นรายละเอียดพื้นที่น้ำท่วมซ้ำซาก');
    }

    /* ---- Floodboard ถนนน้ำท่วม ---- */
    function lineKm(geom) {
        let km = 0;
        for (const line of geom.type === 'MultiLineString' ? geom.coordinates : [geom.coordinates]) {
            for (let i = 1; i < line.length; i++) km += H.km([line[i - 1][1], line[i - 1][0]], [line[i][1], line[i][0]]);
        }
        return km;
    }
    async function setRoads(on) {
        FL.roads = on;
        sync(['optRoads', 'layerRoads'], on);
        const box = $('roadsSummary');
        if (!on) { H.Map.setRoads(null); box.innerHTML = '<p class="panel-note">ช่วงถนนที่มีรายงานน้ำท่วม พร้อมระดับน้ำและประเภทรถที่ผ่านได้ (รวมจากเซนเซอร์ กทม. Traffy และรายงานผู้ใช้ถนน)</p>'; return; }
        if (!roadsData) box.innerHTML = loadingHtml('กำลังโหลดถนนน้ำท่วม…');
        try {
            const rawRoads = await H.loadFloodRoads();
            if (!FL.roads) return;
            roadsAll = rawRoads.features;
            roadsData = H.Time.clip(rawRoads, 'features', f => f.properties.updated);
            H.Map.setRoads(roadsData);
            const km = {}, count = {};
            const siteRoads = roadsData.features.filter(f => f.properties.site).sort((a, b) => b.properties.updated - a.properties.updated);
            let newest = 0;
            for (const f of roadsData.features) {
                const st = H.Map.roadStatus(f.properties);
                km[st] = (km[st] || 0) + lineKm(f.geometry);
                count[st] = (count[st] || 0) + 1;
                newest = Math.max(newest, f.properties.updated || 0);
            }
            box.innerHTML = `<ul class="legend-rows">${Object.entries(H.Map.ROAD_STATUS).map(([k, v]) => `<li><i class="lg-line${v.dash ? ' dashed' : ''}" style="--c:${v.color}"></i><span>${v.th}</span><b>${num(km[k], 1)} กม.</b><small>${num(count[k])} ช่วง</small></li>`).join('')}</ul>
                ${siteRoads.length ? `<h3 class="list-title sub">ผู้ใช้เว็บนี้รายงาน ${num(siteRoads.length)} ช่วงถนน</h3>
                <ul class="report-list">${siteRoads.slice(0, 8).map(f => { const p = f.properties, st = H.Map.ROAD_STATUS[H.Map.roadStatus(p)]; return `<li><button type="button" data-site-road="${esc(p.id)}">
                    <i class="lg-dot" style="--c:${st.color}"></i><span><b>${esc(p.name)}</b><small>${p.cleared ? 'น้ำลดแล้ว' : esc(p.depthTh || '') + ' · ' + st.th}</small></span>
                    <time>${H.fmtAge(Date.now() - p.updated).replace('ที่แล้ว', '')}</time></button></li>`; }).join('')}</ul>` : ''}
                <p class="panel-note">อัปเดตล่าสุด ${newest ? H.fmtTime(newest) + ' น.' : '–'} · รายงานจากปุ่ม “รายงานน้ำท่วม” ของเว็บนี้ขึ้นเป็นช่วงถนนทันที (รูปถนน © OpenStreetMap) · ${roadsData.floodboardOk ? 'ที่เหลือเป็นข้อมูลเปิดจาก <a href="https://www.floodboard.org/" target="_blank" rel="noopener">floodboard.org</a> ซึ่งรวมหลายแหล่งและมีระดับความมั่นใจต่างกัน' : 'ขณะนี้ดึงข้อมูลจาก floodboard.org ไม่ได้ จึงแสดงเฉพาะรายงานของเว็บนี้'} · แตะเส้นถนนเพื่อดูที่มา</p>`;
        } catch (e) {
            if (FL.roads) box.innerHTML = errorHtml('โหลดข้อมูลถนนน้ำท่วมจาก Floodboard ไม่ได้', 'retry-roads');
        }
    }
    function roadPopupHtml(p, latlng) {
        const st = H.Map.ROAD_STATUS[H.Map.roadStatus(p)];
        const v = p.verdict || {};
        const vTh = { blocked: 'ผ่านไม่ได้', risky: 'เสี่ยง', caution: 'ระวัง', ok: 'ผ่านได้' };
        const vColor = { blocked: '#ef4444', risky: '#f97316', caution: '#facc15', ok: '#22c55e' };
        const cars = [['motorbike', 'fa-motorcycle', 'จยย.'], ['sedan', 'fa-car-side', 'เก๋ง'], ['pickup', 'fa-truck-pickup', 'กระบะ'], ['truck', 'fa-truck', 'รถใหญ่']];
        const srcTh = { crowd: 'ผู้ใช้ถนนแจ้ง', traffy: 'Traffy Fondue', cluster: 'รวมจากรายงานใกล้เคียง', bma_sensor: 'เซนเซอร์ กทม.', news: 'ข่าว', longdo: 'Longdo Traffic', site: 'ผู้ใช้เว็บนี้รายงาน' };
        return `<div class="pop"><span class="wchip" style="--w:${st.color}">${st.th}</span>
            <h3>${esc(p.name || 'ถนนไม่ทราบชื่อ')}</h3>
            <p class="pop-sub">${p.depthCm != null ? 'ระดับน้ำประมาณ ' + num(p.depthCm) + ' ซม.' : 'ไม่มีข้อมูลระดับน้ำ'}${p.estimated ? ' (ประมาณ)' : ''} · อัปเดต ${p.updated ? H.fmtAge(Date.now() - p.updated) : '–'}</p>
            <div class="veh-row">${cars.map(([k, icon, th]) => `<span style="--w:${vColor[v[k]] || '#64748b'}"><i class="fa-solid ${icon}"></i>${th}<b>${vTh[v[k]] || '–'}</b></span>`).join('')}</div>
            ${p.site && (p.note || p.closedAll || p.closedSmall) ? `<p class="pop-desc">${esc([p.closedAll ? 'ผู้แจ้งระบุว่ารถผ่านไม่ได้' : p.closedSmall ? 'ผู้แจ้งระบุว่ารถเล็กผ่านไม่ได้' : '', p.note].filter(Boolean).join(' · '))}</p>` : ''}
            <p class="pop-sub">ที่มา: ${esc((p.sources || []).map(x => srcTh[x] || x).join(', ') || '–')}${p.site ? (p.confirms ? ` · มีผู้ยืนยันอีก ${num(p.confirms)} คน` : '') + (p.lengthM ? ` · ช่วงถนนยาวราว ${num(p.lengthM)} ม. รอบจุดที่แจ้ง` : '') : ` · ความมั่นใจ ${Math.round((p.conf || 0) * 100)}%`}</p>
            ${p.site && !p.cleared ? `<button type="button" class="btn btn-sm btn-block" data-report-clear="${esc(p.id)}"><i class="fa-solid fa-check"></i> แจ้งว่าน้ำลดแล้ว</button>` : ''}
            ${nearCamButtons(latlng.lat, latlng.lng)}</div>`;
    }

    /* ---- Traffy Fondue เรื่องร้องเรียน ---- */
    async function setTraffy(on) {
        FL.traffy = on;
        sync(['optTraffy', 'layerTraffy'], on);
        document.querySelectorAll('#traffyPeriod .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.hours) === FL.hours)));
        const box = $('traffySummary');
        if (!on) { H.Map.setReports(null); H.Map.setHeat(null); box.innerHTML = '<p class="panel-note">จุดที่ประชาชนแจ้งปัญหาน้ำท่วมผ่าน Traffy Fondue ในกรุงเทพฯ พร้อมรูปและสถานะการแก้ไข</p>'; return; }
        const hours = FL.hours;
        if (!traffyData || traffyHours !== hours) box.innerHTML = loadingHtml('กำลังโหลดเรื่องร้องเรียน…');
        try {
            const raw = await H.loadTraffy(hours);
            if (!FL.traffy || hours !== FL.hours) return;
            traffyAll = raw.items;
            // ช่วงเวลาที่แสดง (timeline) สั้นกว่าช่วงของชั้นนี้ → ตัดรายการและนับสถานะใหม่จากที่เหลือ
            const data = H.Time.clip(raw);
            if (data.timeHidden) { data.shown = data.items.length; data.states = data.items.reduce((m, it) => { m[it.st] = (m[it.st] || 0) + 1; return m; }, {}); }
            traffyData = data; traffyHours = hours;
            document.querySelectorAll('#traffyPeriod [data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === FL.view)));
            if (FL.view === 'heat') {
                H.Map.setReports(null);
                // เรื่องที่ยังค้างมีน้ำหนักมากกว่าเรื่องที่ปิดแล้ว
                H.Map.setHeat(data.items.map(it => [it.lat, it.lng, it.st === 'finish' ? 0.3 : it.st === 'start' ? 1 : 0.75])).catch(() => { toast('โหลดตัววาด heat map ไม่ได้ — กลับไปแสดงเป็นจุด'); FL.view = 'points'; H.Map.setReports(data.items); });
            } else { H.Map.setHeat(null); H.Map.setReports(data.items, { photos: FL.view === 'photos' }); }
            if (FL.view === 'photos') { box.innerHTML = traffyPhotosHtml(data, hours); return; }
            const st = data.states || {};
            const open = (st.start || 0), doing = (st.inprogress || 0) + (st.forward || 0) + (st.follow || 0), done = st.finish || 0;
            box.innerHTML = `<p class="layer-count"><strong>${num(data.shown)}</strong> เรื่องใน ${hours === 24 ? '24 ชั่วโมง' : '3 วัน'}ล่าสุด${data.truncated ? ' <small>(แสดง 3,000 เรื่องล่าสุด)</small>' : ''}</p>
                <ul class="legend-rows">
                    <li><i class="lg-dot" style="--c:#f43f5e"></i><span>รอรับเรื่อง</span><b>${num(open)}</b></li>
                    <li><i class="lg-dot" style="--c:#f59e0b"></i><span>กำลังดำเนินการ / ส่งต่อ</span><b>${num(doing)}</b></li>
                    <li><i class="lg-dot" style="--c:#22c55e"></i><span>เสร็จสิ้น</span><b>${num(done)}</b></li>
                </ul>
                <h3 class="list-title sub">แจ้งล่าสุด</h3>
                <ul class="report-list">${data.items.slice(0, 12).map(it => `<li><button type="button" data-report="${esc(it.id)}">
                    <i class="lg-dot" style="--c:${(H.Map.REPORT_STATE[it.st] || H.Map.REPORT_STATE.inprogress).color}"></i>
                    <span><b>${esc(it.district ? 'เขต' + it.district : it.addr)}</b><small>${esc(it.desc.slice(0, 70))}${it.desc.length > 70 ? '…' : ''}</small></span>
                    <time>${H.fmtAge(Date.now() - Date.parse(it.t)).replace('ที่แล้ว', '')}</time></button></li>`).join('')}</ul>
                <p class="panel-note">ดึงข้อมูล ${H.fmtTime(data.fetchedAt)} น.${data.stale ? ' (ข้อมูลเดิม — รอบล่าสุดดึงไม่สำเร็จ)' : ''} · เป็นเรื่องที่ประชาชนแจ้ง ยังไม่ได้แปลว่าหน่วยงานตรวจสอบแล้ว</p>`;
        } catch (e) {
            if (FL.traffy) box.innerHTML = errorHtml('โหลดเรื่องร้องเรียนจาก Traffy Fondue ไม่ได้', 'retry-traffy');
        }
    }
    /** มุมมองรูป: รูปน้ำท่วมล่าสุดที่ประชาชนแนบมากับเรื่องร้องเรียน เรียงจากใหม่ไปเก่า สีกรอบบอกความใหม่ */
    function traffyPhotosHtml(data, hours) {
        const R = H.Map;
        const photos = data.items.filter(it => it.photo).sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
        const count = R.PHOTO_AGE.map(a => photos.filter(it => R.photoAge(it.t) === a).length);
        return `<p class="layer-count"><strong>${num(photos.length)}</strong> รูปน้ำท่วมใน ${hours === 24 ? '24 ชั่วโมง' : '3 วัน'}ล่าสุด</p>
            <ul class="legend-rows">${R.PHOTO_AGE.map((a, i) => `<li><i class="lg-dot" style="--c:${a.color}"></i><span>${a.th}</span><b>${num(count[i])}</b></li>`).join('')}</ul>
            ${photos.length ? `<h3 class="list-title sub">รูปล่าสุด</h3>
            <div class="photo-grid">${photos.slice(0, H.PERF.light ? 8 : 12).map(it => `<button type="button" data-report="${esc(it.id)}" style="--c:${R.photoAge(it.t).color}">
                <img src="${esc(H.reportThumb(it.photo, 320))}" alt="รูปน้ำท่วม ${esc(it.district ? 'เขต' + it.district : it.addr)}" loading="lazy" decoding="async" onerror="this.closest('button').remove()">
                <span>${esc(it.district ? 'เขต' + it.district : 'กรุงเทพฯ')} · ${H.fmtAge(Date.now() - Date.parse(it.t)).replace('ที่แล้ว', '')}</span></button>`).join('')}</div>` : '<p class="layer-empty">ยังไม่มีรูปในช่วงนี้</p>'}
            <p class="panel-note">รูปที่ประชาชนแนบมากับเรื่องร้องเรียนผ่าน Traffy Fondue ยังไม่ได้ตรวจสอบ และสถานการณ์เปลี่ยนเร็ว · ซูมเข้าแล้วจุดจะกลายเป็นรูป · รูปเป็นของกรุงเทพมหานครและผู้แจ้ง · ดึงข้อมูล ${H.fmtTime(data.fetchedAt)} น.${data.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
    }
    function reportPopupHtml(it) {
        const st = H.Map.REPORT_STATE[it.st] || H.Map.REPORT_STATE.inprogress;
        return `<div class="pop pop-report"><span class="wchip" style="--w:${st.color}">${esc(it.state || st.th)}</span>
            <p class="pop-sub">${H.fmtDateTime(it.t)} · ${H.fmtAge(Date.now() - Date.parse(it.t))}</p>
            ${it.photo ? `<a class="pop-photo-link" href="${esc(it.photo)}" target="_blank" rel="noopener noreferrer" title="เปิดรูปเต็ม"><img class="pop-photo" src="${esc(H.reportThumb(it.photo, 640))}" alt="ภาพที่ผู้แจ้งแนบ" loading="lazy" onerror="this.closest('a').remove()"></a>` : ''}
            <p class="pop-desc">${esc(it.desc)}</p>
            <p class="pop-sub">${esc(it.addr)}${it.id ? ' · เลขเรื่อง ' + esc(it.id) : ''}</p>
            ${nearCamButtons(it.lat, it.lng)}</div>`;
    }
    function showReport(id) {
        const it = traffyData && traffyData.items.find(x => x.id === id);
        if (!it) return;
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 15));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], reportPopupHtml(it)), 350);
    }

    /* ---- รายงานระดับน้ำจากประชาชน (Floodboard open data) ---- */
    /** ข้อมูลต้นทางมีแต่พิกัด — เซิร์ฟเวอร์เติมชื่อเขต/อำเภอให้เมื่อรู้จัก ที่เหลือบอกด้วยชื่อกล้องที่ใกล้ที่สุด */
    function placeLabel(lat, lng) {
        let best = null, bestD = 2.5;
        for (const c of S.cameras) { const d = H.km([lat, lng], [c.lat, c.lng]); if (d < bestD) { bestD = d; best = c; } }
        return best ? 'ใกล้ ' + best.name : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    }
    function renderCrowdSummary() {
        const data = crowdData;
        if (!data || !FL.crowd) return;
        const D = H.Map;
        const count = {};
        for (const it of data.items) { const k = D.depthClass(it).key; count[k] = (count[k] || 0) + 1; }
        const wet = data.items.filter(it => !it.cleared && it.cm > 0).sort((a, b) => b.cm - a.cm || Date.parse(b.t) - Date.parse(a.t));
        // หลายคนแจ้งจุดเดียวกัน — รายการแสดงจุดละครั้ง (ห่างกันไม่ถึง 200 ม. ถือเป็นจุดเดียว)
        const top = [];
        for (const it of wet) {
            if (top.length >= 10) break;
            if (!top.some(x => H.km([x.lat, x.lng], [it.lat, it.lng]) < 0.2)) top.push(it);
        }
        const active = data.items.filter(it => !it.cleared).length;
        // เขต/อำเภอที่ยังมีรายงานน้ำมากที่สุด (นับจุดที่ยังไม่มีผู้แจ้งว่าลดแล้ว) + จุดลึกสุดของแต่ละเขต
        const areas = {};
        for (const it of data.items) {
            if (it.cleared || !it.place) continue;
            const a = areas[it.place] || (areas[it.place] = { n: 0, max: 0, lat: 0, lng: 0 });
            a.n++; a.lat += it.lat; a.lng += it.lng; a.max = Math.max(a.max, it.cm || 0);
        }
        const ranked = Object.entries(areas).sort((a, b) => b[1].n - a[1].n).slice(0, 6);
        const oldest = data.items.length ? Date.parse(data.items[data.items.length - 1].t) : Date.now();
        const hours = Math.max(1, Math.ceil((Date.now() - oldest) / 3600000));
        const classes = [...D.DEPTH_STEPS.slice(1).reverse(), D.DEPTH_UNKNOWN];
        $('crowdSummary').innerHTML = `<p class="layer-count"><strong>${num(active)}</strong> จุดที่ยังมีรายงานน้ำ <small>จาก ${num(data.items.length)} รายงานใน ${hours} ชม. ล่าสุด</small></p>
            <ul class="legend-rows">
                ${classes.map(c => `<li><i class="lg-dot ring" style="--c:${c.color}"></i><span>${c.th}${c.range ? ` <em>${c.range} ซม.</em>` : ''}</span><b>${num(count[c.key])}</b></li>`).join('')}
                <li><i class="lg-dot dashed" style="--c:#22c55e"></i><span>มีผู้แจ้งว่าน้ำลดแล้ว</span><b>${num(count.dry)}</b></li>
            </ul>
            ${ranked.length ? `<h3 class="list-title sub">เขต/อำเภอที่มีรายงานมากที่สุด</h3>
            <ul class="rank-list">${ranked.map(([name, a]) => `<li><button type="button" data-goto="${(a.lat / a.n).toFixed(4)},${(a.lng / a.n).toFixed(4)}"><span>${esc(name)}</span><b>${num(a.n)} จุด${a.max ? ' · ลึกสุด ' + num(a.max) + ' ซม.' : ''}</b></button></li>`).join('')}</ul>` : ''}
            ${wet.length ? `<h3 class="list-title sub">ลึกที่สุดตอนนี้</h3>
            <ul class="report-list">${top.map(it => `<li><button type="button" data-crowd="${esc(it.id)}">
                <i class="lg-dot ring" style="--c:${D.depthClass(it).color}"></i>
                <span><b>${esc(it.place || placeLabel(it.lat, it.lng))}</b><small>${esc(it.text || D.depthClass(it).th)} · ${H.fmtAge(Date.now() - Date.parse(it.t))}</small></span>
                <time>${num(it.cm)} ซม.</time></button></li>`).join('')}</ul>` : '<p class="layer-empty">ตอนนี้ไม่มีรายงานที่ระบุความลึก</p>'}
            <p class="panel-note">ดึงข้อมูล ${H.fmtTime(data.fetchedAt)} น.${data.stale ? ' (ข้อมูลเดิม — รอบล่าสุดดึงไม่สำเร็จ)' : ''} · ข้อมูลเปิดจาก <a href="https://www.floodboard.org/" target="_blank" rel="noopener">floodboard.org</a> (CC BY 4.0) ครอบคลุมกรุงเทพฯ และปริมณฑล · เป็นรายงานจากผู้ใช้ ยังไม่ผ่านการตรวจสอบ ความลึกเป็นค่าที่ผู้แจ้งประมาณ · รายงานที่เก่ากว่า 2 และ 4 ชม. จะจางลง</p>`;
    }
    async function setCrowd(on) {
        FL.crowd = on;
        sync(['optCrowd', 'layerCrowd'], on);
        const box = $('crowdSummary');
        if (!on) { H.Map.setCrowd(null); box.innerHTML = '<p class="panel-note">จุดที่ประชาชนและผู้ใช้ถนนรายงานระดับน้ำ (ข้อเท้า/เข่า/เอว/อก) พร้อมความลึกเป็นเซนติเมตร และจุดที่มีผู้แจ้งว่าน้ำลดแล้ว — กรุงเทพฯ และปริมณฑล</p>'; return; }
        if (!crowdData) box.innerHTML = loadingHtml('กำลังโหลดรายงานระดับน้ำ…');
        try {
            const raw = await H.loadCrowd();
            if (!FL.crowd) return;
            crowdAll = raw.items;
            const data = H.Time.clip(raw);
            crowdData = data;
            H.Map.setCrowd(data.items);
            renderCrowdSummary();
        } catch (e) {
            if (FL.crowd) box.innerHTML = errorHtml('โหลดรายงานระดับน้ำจาก Floodboard ไม่ได้', 'retry-crowd');
        }
    }
    function crowdPopupHtml(it) {
        const cls = H.Map.depthClass(it);
        const wet = !it.cleared && it.cm > 0;
        const flag = it.closedAll ? 'ผู้แจ้งระบุว่ารถทุกชนิดผ่านไม่ได้' : it.closedSmall ? 'ผู้แจ้งระบุว่ารถเล็กผ่านไม่ได้' : '';
        return `<div class="pop pop-report"><span class="wchip" style="--w:${cls.color}">${cls.th}</span>
            <h3>${it.cleared ? 'มีผู้แจ้งว่าน้ำลดแล้ว' : it.cm != null ? 'ระดับน้ำประมาณ ' + num(it.cm) + ' ซม.' : 'มีน้ำท่วม (ไม่ระบุความลึก)'}</h3>
            <p class="pop-sub">${it.place ? esc(it.place) + ' · ' : ''}${H.fmtDateTime(it.t)} · ${H.fmtAge(Date.now() - Date.parse(it.t))} · ${{ longdo: 'Longdo Traffic ผ่าน Floodboard', popnix: 'ผู้ใช้ POPNIX Flood', site: 'ผู้ใช้เว็บนี้รายงาน' }[it.src] || 'ผู้ใช้แจ้ง ผ่าน Floodboard'}</p>
            ${it.text ? `<p class="pop-desc">${esc(it.text)}</p>` : ''}
            ${flag && !it.cleared ? `<p class="pop-flag"><i class="fa-solid fa-ban"></i> ${flag}</p>` : ''}
            ${wet ? H.Scene.street({ cm: it.cm, source: 'crowd' }) : ''}
            ${it.src === 'site' && !it.cleared ? `<button type="button" class="btn btn-sm btn-block" data-report-clear="${esc(it.id)}"><i class="fa-solid fa-check"></i> แจ้งว่าน้ำลดแล้ว</button>` : ''}
            ${nearCamButtons(it.lat, it.lng, 2, !wet)}</div>`;
    }
    function showCrowd(id) {
        const it = crowdData && crowdData.items.find(x => x.id === id);
        if (!it) return;
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 15));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], crowdPopupHtml(it)), 350);
    }

    /* ---- กทม. ระบบระบายน้ำ (ข้อมูลอ้างอิงตำแหน่ง) ---- */
    async function setInfra(on) {
        FL.infra = on;
        sync(['optInfra', 'layerInfra'], on);
        const box = $('infraSummary');
        const note = '<p class="panel-note">ตำแหน่งสถานีสูบน้ำ ประตูระบายน้ำ แนวคันป้องกันน้ำท่วม และอุโมงค์ระบายน้ำในกรุงเทพฯ เป็นข้อมูลอ้างอิงตำแหน่ง ไม่ได้บอกว่าขณะนี้เปิดหรือกำลังสูบอยู่</p>';
        if (!on) { H.Map.setInfra(null); box.innerHTML = note; return; }
        if (!infraData) box.innerHTML = loadingHtml('กำลังโหลดระบบระบายน้ำ…');
        try {
            infraData = await H.loadBmaInfra();
            if (!FL.infra) return;
            H.Map.setInfra(infraData, FL.infraKinds);
            A.renderSubs('infra');
            const I = H.Map.INFRA, unit = { pumps: 'แห่ง', gates: 'แห่ง', dykes: 'แนว', tunnels: 'สาย' };
            box.innerHTML = `<ul class="legend-rows">${INFRA_KINDS.map(k => `<li${FL.infraKinds.has(k) ? '' : ' class="is-off"'}><i class="lg-ic" style="--c:${I[k].color}">${H.icon(I[k].icon)}</i><span>${I[k].th}${k === 'dykes' ? ' (เส้นทึบ)' : k === 'tunnels' ? ' (เส้นประ)' : ''}</span><b>${num(infraData[k].length)} ${unit[k]}</b></li>`).join('')}</ul>
                <p class="panel-note">ซูมเข้า (ระดับ 14 ขึ้นไป) จุดสีจะเปลี่ยนเป็นไอคอน · แตะชิปด้านบนเพื่อเลือกประเภทที่แสดง</p>${note}`;
            if (!H.Map.visibleBounds().intersects(L.latLngBounds([13.49, 100.32], [13.96, 100.94]))) toast('ระบบระบายน้ำมีเฉพาะในเขตกรุงเทพฯ — เลือกพื้นที่ “กรุงเทพฯ” ด้านบน');
        } catch (e) {
            if (FL.infra) box.innerHTML = errorHtml('โหลดข้อมูลระบบระบายน้ำของ กทม. ไม่ได้', 'retry-infra');
        }
    }
    function infraPopupHtml({ kind, name, latlng }) {
        const I = H.Map.INFRA[kind];
        return `<div class="pop"><span class="wchip" style="--w:${I.color}">${I.th}</span>
            <h3>${esc(name || I.th)}</h3>
            <p class="pop-sub">ข้อมูลตำแหน่งจากสำนักการวางผังและพัฒนาเมือง กทม. · ไม่มีสถานะการทำงานขณะนี้</p>
            ${nearCamButtons(latlng.lat, latlng.lng, 1)}</div>`;
    }

    /* ---- กทม. พื้นที่เสี่ยงตามคาบอุบัติ ---- */
    async function setRisk(years, on) {
        FL.risk = on ? [...new Set([...FL.risk, years])] : FL.risk.filter(y => y !== years);
        sync(['layerRisk'], FL.risk.length > 0);
        const box = $('riskSummary');
        if (!FL.risk.length) { H.Map.setRisk(null, []); box.innerHTML = ''; return; }
        try {
            const data = await H.loadBmaRisk();
            H.Map.setRisk(data, FL.risk);
            box.innerHTML = `<ul class="legend-rows">${['10', '25', '100'].filter(y => FL.risk.includes(y) && data.layers[y]).map(y => {
                const p = data.layers[y].features[0].properties;
                return `<li><i class="lg-area" style="--c:${{ '10': '#3b82f6', '25': '#60a5fa', '100': '#93c5fd' }[y]}"></i><span>คาบ ${y} ปี</span><b>${num(p.areakm, 0)} ตร.กม.</b></li>`;
            }).join('')}</ul>`;
            const b = H.Map.visibleBounds();
            if (!b.intersects(L.latLngBounds([13.49, 100.32], [13.96, 100.94]))) toast('พื้นที่เสี่ยงมีเฉพาะในเขตกรุงเทพฯ — เลือกพื้นที่ “กรุงเทพฯ” ด้านบน');
        } catch (e) {
            box.innerHTML = errorHtml('โหลดพื้นที่เสี่ยงจาก กทม. ไม่ได้', 'retry-risk');
        }
    }

    /** เปิด/ปิดพื้นที่เสี่ยงทั้ง 3 คาบพร้อมกัน (ใช้จากรายการชั้นข้อมูลและ preset) */
    async function setRiskAll(on) {
        document.querySelectorAll('#riskToggles [data-risk]').forEach(el => { el.checked = on; });
        sync(['layerRisk'], on);
        if (!on) { FL.risk = ['10']; await setRisk('10', false); return; }
        FL.risk = ['10', '25'];
        await setRisk('100', true);
    }

    /* ---- GISTDA ผักตบชวา ---- */
    async function setHyacinth(on) {
        FL.hyacinth = on;
        sync(['optHyacinth', 'layerHyacinth'], on);
        const box = $('hyacinthSummary');
        if (!on) { H.Map.setHyacinth(null); box.innerHTML = '<p class="panel-note">ตำแหน่งผักตบชวาและวัชพืชที่กีดขวางทางน้ำ ซึ่ง GISTDA แปลจากภาพดาวเทียม</p>'; return; }
        box.innerHTML = loadingHtml('กำลังโหลดตำแหน่งผักตบชวา…');
        try {
            const data = await H.loadHyacinth();
            if (!FL.hyacinth) return;
            H.Map.setHyacinth(data);
            const img = data.latestImage ? new Date(data.latestImage + 'T12:00:00+07:00') : null;
            const oldDays = img ? Math.round((Date.now() - img.getTime()) / 86400000) : null;
            box.innerHTML = `<p class="layer-count"><strong>${num(data.points.length)}</strong> จุดทั่วประเทศ</p>
                <p class="panel-note${oldDays > 60 ? ' warn' : ''}">ภาพดาวเทียมล่าสุดของชุดข้อมูลนี้ ${img ? img.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : 'ไม่ทราบวันที่'}${oldDays > 60 ? ` (${num(oldDays)} วันก่อน) — สภาพจริงอาจเปลี่ยนไปแล้ว ใช้เป็นข้อมูลอ้างอิง` : ''}</p>`;
        } catch (e) {
            if (FL.hyacinth) box.innerHTML = errorHtml('โหลดข้อมูลผักตบชวาจาก GISTDA ไม่ได้', 'retry-hyacinth');
        }
    }

    /* ---- แตะแผนที่เพื่อดูรายละเอียดแปลง GISTDA ---- */
    let identifyReq = 0;
    async function identifyAt(latlng) {
        if (body.dataset.topic !== 'flood' || !body.classList.contains('drawer-open') && !isMobile()) return;
        // ชั้นน้ำท่วมซ้ำซาก (7.8 ล้านแปลง) ค้นตามพื้นที่ที่ต้นทางไม่ทันเวลา จึงดูรายละเอียดได้เฉพาะชั้นน้ำท่วมตามช่วงเวลา
        const keys = FL.gistda ? [FL.period] : [];
        if (!keys.length) return;
        if (H.Map.map.getZoom() < 10) { toast('ซูมเข้าอีกเพื่อแตะดูรายละเอียดแปลงน้ำท่วม'); return; }
        const req = ++identifyReq;
        const sectionHtml = (key, r) => {
            if (!r) return loadingHtml('กำลังอ่านข้อมูลแปลงจาก GISTDA…' + (['flood7', 'flood30'].includes(key) ? ' (ช่วงนี้ข้อมูลมาก ใช้ราว 5–10 วินาที)' : ''));
            if (r.error) return '<p class="layer-error">อ่านข้อมูลแปลงจาก GISTDA ไม่ได้ในขณะนี้</p>';
            const it = r.items[0];
            if (!it) return '<p class="pop-sub">ไม่พบแปลงน้ำท่วมจากดาวเทียมที่จุดนี้ในช่วงที่เลือก</p>';
            const passes = String(it.file_name || '').split(',').map(x => (/_(\d{8})_/.exec(x) || [])[1]).filter(Boolean).sort();
            return `<span class="wchip" style="--w:#38bdf8">น้ำท่วมจากดาวเทียม</span>
                <h3>${esc([it.tb_tn, it.ap_tn, it.pv_tn].filter(Boolean).join(' '))}</h3>
                <div class="facts">
                    <div><small>พื้นที่น้ำในแปลงนี้</small><strong>${num((it.f_area || 0) / 1600, 1)} ไร่</strong></div>
                    <div><small>ดาวเทียมผ่านล่าสุด</small><strong>${passDate(passes[passes.length - 1])}</strong></div>
                    ${it.building ? `<div><small>อาคารในแปลง</small><strong>${num(it.building)}</strong></div>` : ''}
                    ${it.population ? `<div><small>ประชากรโดยประมาณ</small><strong>${num(it.population)}</strong></div>` : ''}
                </div>`;
        };
        // แสดงผลทีละชุดทันทีที่ได้ — ชุดน้ำท่วมซ้ำซากตอบช้ากว่ามาก ไม่ควรถ่วงชุดอื่น
        const results = {};
        const render = () => {
            if (req !== identifyReq) return;
            H.Map.popup(latlng, `<div class="pop pop-identify">${keys.map(k => `<section>${sectionHtml(k, results[k])}</section>`).join('')}${nearCamButtons(latlng.lat, latlng.lng)}</div>`);
        };
        render();
        keys.forEach(k => H.gistdaIdentify(k, latlng.lat, latlng.lng)
            .then(r => { results[k] = r; }, () => { results[k] = { error: true }; })
            .then(render));
    }


    /* ---- ลงทะเบียน ---- */
    A.layer('gistda', { get: () => FL.gistda, set: on => setGistda(on) });
    A.layer('traffy', { get: () => FL.traffy, set: on => setTraffy(on) });
    A.layer('crowd', { get: () => FL.crowd, set: on => setCrowd(on) });
    A.layer('sensors', { get: () => FL.sensors, set: on => setSensors(on) });
    A.layer('roads', { get: () => FL.roads, set: on => setRoads(on) });
    A.layer('freq', { get: () => FL.freq, set: on => setFreq(on) });
    A.layer('elev', { get: () => FL.elev, set: on => setElev(on) });
    A.layer('risk', { get: () => FL.risk.length > 0, set: on => setRiskAll(on) });
    A.layer('infra', { get: () => FL.infra, set: on => setInfra(on) });
    A.layer('hyacinth', { get: () => FL.hyacinth, set: on => setHyacinth(on) });
    A.onClick('report', showReport);
    A.onClick('crowd', showCrowd);
    A.onClick('sensor', showSensor);
    A.onClick('province', value => {
        const c = provinceCenter(value);
        if (c) { H.Map.focus(c, 9); if (isMobile()) setSnap('peek'); } else toast('ไม่มีพิกัดอ้างอิงของจังหวัดนี้ — เลื่อนแผนที่ไปดูเอง');
    });
    A.onAction('retry-gistda', () => renderGistdaSummary());
    A.onAction('retry-roads', () => setRoads(true));
    A.onAction('retry-traffy', () => setTraffy(true));
    A.onClick('site-road', id => {
        const f = roadsData && roadsData.features.find(x => x.properties.site && x.properties.id === id);
        if (!f) return;
        const mid = f.geometry.coordinates[Math.floor(f.geometry.coordinates.length / 2)], latlng = { lat: mid[1], lng: mid[0] };
        H.Map.focus([latlng.lat, latlng.lng], Math.max(H.Map.map.getZoom(), 16));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([latlng.lat, latlng.lng], roadPopupHtml(f.properties, latlng)), 350);
    });
    A.onAction('retry-crowd', () => setCrowd(true));
    A.onAction('retry-infra', () => setInfra(true));
    A.onAction('retry-hyacinth', () => setHyacinth(true));
    A.onAction('retry-risk', () => setRisk(FL.risk[0], true));
    A.onAction('retry-sensors', () => setSensors(true));
    A.onInit(() => {
        for (const id of ['optGistda', 'layerGistda']) $(id).addEventListener('change', e => setGistda(e.target.checked));
        $('gistdaPeriod').addEventListener('click', e => {
            const b = e.target.closest('[data-period]');
            if (!b) return;
            FL.period = b.dataset.period; H.store.set('gistdaPeriod', FL.period);
            setGistda(true);
        });
        for (const id of ['optFreq', 'layerFreq']) $(id).addEventListener('change', e => setFreq(e.target.checked));
        for (const id of ['optRoads', 'layerRoads']) $(id).addEventListener('change', e => setRoads(e.target.checked));
        for (const id of ['optTraffy', 'layerTraffy']) $(id).addEventListener('change', e => setTraffy(e.target.checked));
        $('traffyPeriod').addEventListener('click', e => {
            const b = e.target.closest('[data-hours], [data-view]');
            if (!b) return;
            if (b.dataset.hours) FL.hours = Number(b.dataset.hours); else FL.view = b.dataset.view;
            setTraffy(true);
        });
        for (const id of ['optCrowd', 'layerCrowd']) $(id).addEventListener('change', e => setCrowd(e.target.checked));
        for (const id of ['optInfra', 'layerInfra']) $(id).addEventListener('change', e => setInfra(e.target.checked));
        for (const id of ['optElev', 'layerElev']) $(id).addEventListener('change', e => setElev(e.target.checked));
        $('elevLegend').innerHTML = H.Map.ELEV_STEPS.map(st => `<li><i style="--c:${st.color}"></i>${st.label}</li>`).join('');
        $('layerRisk').addEventListener('change', e => setRiskAll(e.target.checked));
        $('riskToggles').addEventListener('change', e => { if (e.target.dataset.risk) setRisk(e.target.dataset.risk, e.target.checked); });
        for (const id of ['optHyacinth', 'layerHyacinth']) $(id).addEventListener('change', e => setHyacinth(e.target.checked));
        for (const id of ['optSensors', 'layerSensors']) $(id).addEventListener('change', e => setSensors(e.target.checked));
        // ข้อความอธิบายเริ่มต้นของแต่ละชั้น (ยังไม่โหลดข้อมูลจนกว่าผู้ใช้จะเปิด)
        if (!['flood1', 'flood3', 'flood7', 'flood30'].includes(FL.period)) FL.period = 'flood3';
        setSensors(false); setGistda(false); setRoads(false); setTraffy(false); setHyacinth(false); setCrowd(false); setInfra(false);
        H.on('map:click', identifyAt);
        H.on('map:clickRoad', ({ props, latlng }) => H.Map.popup(latlng, roadPopupHtml(props, latlng)));
        H.on('map:clickReport', it => H.Map.popup([it.lat, it.lng], reportPopupHtml(it)));
        H.on('map:clickCrowd', it => H.Map.popup([it.lat, it.lng], crowdPopupHtml(it)));
        H.on('map:clickInfra', info => H.Map.popup(info.latlng, infraPopupHtml(info)));
        A.sub('infra', {
            items: () => INFRA_KINDS.map(k => ({ v: k, th: H.Map.INFRA[k].th, color: H.Map.INFRA[k].color, icon: H.Map.INFRA[k].icon, n: infraData ? infraData[k].length : null })),
            get: () => FL.infraKinds,
            apply: set => { FL.infraKinds = set; H.store.set('infraKinds', [...set]); if (FL.infra) setInfra(true); }
        });
        H.on('map:clickSensor', it => H.Map.popup([it.lat, it.lng], sensorPopupHtml(it)));
        H.on('map:clickHyacinth', h => H.Map.popup([h.lat, h.lng], `<div class="pop"><span class="wchip" style="--w:#4ade80">ผักตบชวา / วัชพืชน้ำ</span>
            <h3>${esc(h.name || 'แหล่งน้ำไม่ทราบชื่อ')}</h3>
            <p class="pop-sub">${esc([h.district && 'อ.' + h.district, h.province && 'จ.' + h.province].filter(Boolean).join(' '))}</p>
            <div class="facts"><div><small>พื้นที่ปกคลุม</small><strong>${num(h.areaSqm / 1600, 1)} ไร่</strong></div><div><small>วันที่ภาพดาวเทียม</small><strong>${h.imageDate ? new Date(h.imageDate + 'T12:00:00+07:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '–'}</strong></div></div>
            ${nearCamButtons(h.lat, h.lng, 1)}</div>`));
        H.on('cameras', renderCrowdSummary);   // ชื่อตำแหน่งในรายการอ้างจากกล้องที่ใกล้ที่สุด
    });

})();
