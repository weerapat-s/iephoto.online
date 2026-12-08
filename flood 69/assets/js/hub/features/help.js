/**
 * Camera Hub — จุดช่วยเหลือและการเดินทาง: ศูนย์พักพิงชั่วคราว · ที่จอดรถ · เหตุบนถนน
 *
 * การ์ดในแผง "น้ำท่วม" และชั้นข้อมูล shelters / parking / incidents
 * ศูนย์พักพิงและที่จอดรถมาจากฐานข้อมูลของ กทม. (สถานที่ที่เตรียมไว้ — ไม่ได้ยืนยันว่าเปิดอยู่) รวมกับรายการที่เทศบาลยืนยันเองใน config/help-places.json
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, isMobile, setSnap, nearCamButtons, refPoint, hasUserPoint, FL } = A;

    const data = { shelters: null, parking: null, incidents: null };
    // เหตุบนถนนแยกเป็น 4 กลุ่มให้เลือกแสดงบนแผนที่ (จำไว้ในเครื่อง)
    const INC_GROUP = {
        water: { th: 'น้ำท่วม · ฝน', color: '#38bdf8', icon: 'fa-water', kinds: ['flood', 'rain'] },
        crash: { th: 'อุบัติเหตุ · ไฟไหม้ · รถเสีย', color: '#ef4444', icon: 'fa-car-burst', kinds: ['accident', 'fire', 'carbreakdown'] },
        road:  { th: 'ปิดถนน · เบี่ยง · ก่อสร้าง', color: '#f59e0b', icon: 'fa-road-barrier', kinds: ['roadclosed', 'diversion', 'construction'] },
        other: { th: 'อื่น ๆ', color: '#94a3b8', icon: 'fa-circle-info', kinds: [] }
    };
    const incGroup = kind => Object.keys(INC_GROUP).find(g => INC_GROUP[g].kinds.includes(kind)) || 'other';
    FL.incGroups = new Set((H.store.get('incGroups', Object.keys(INC_GROUP)) || []).filter(g => INC_GROUP[g]));
    if (!FL.incGroups.size) FL.incGroups = new Set(Object.keys(INC_GROUP));
    let incidentsAll = [];
    H.Time.feed('incidents', () => incidentsAll.map(it => Date.parse(it.t)));
    const STATUS = { open: { th: 'เปิดรับ', color: '#22c55e' }, full: { th: 'เต็ม', color: '#f59e0b' }, closed: { th: 'ปิดแล้ว', color: '#64748b' } };
    const INCIDENT = {
        flood:        { color: '#38bdf8', icon: 'fa-water', rank: 6 },
        roadclosed:   { color: '#ef4444', icon: 'fa-road-barrier', rank: 5 },
        accident:     { color: '#ef4444', icon: 'fa-car-burst', rank: 4 },
        fire:         { color: '#f97316', icon: 'fa-fire', rank: 4 },
        diversion:    { color: '#f59e0b', icon: 'fa-diamond-turn-right', rank: 3 },
        carbreakdown: { color: '#f59e0b', icon: 'fa-car-on', rank: 2 },
        construction: { color: '#f59e0b', icon: 'fa-person-digging', rank: 1 },
        rain:         { color: '#7dd3fc', icon: 'fa-cloud-rain', rank: 2 },
        event:        { color: '#a78bfa', icon: 'fa-people-group', rank: 1 },
        information:  { color: '#94a3b8', icon: 'fa-circle-info', rank: 0 }
    };
    const dirUrl = it => `https://www.google.com/maps/dir/?api=1&destination=${it.lat},${it.lng}`;
    const dirLink = it => `<a class="pop-link" href="${dirUrl(it)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-diamond-turn-right"></i> นำทางไปที่นี่ (Google Maps)</a>`;
    const telLinks = tel => String(tel || '').split(',').map(t => t.trim()).filter(Boolean).map(t => `<a href="tel:${esc(t.replace(/[^0-9+]/g, ''))}">${esc(t)}</a>`).join(' · ');
    const whereTh = it => [it.road || it.address, it.subdistrict && 'แขวง' + it.subdistrict, it.district && (it.province && it.province !== 'กรุงเทพมหานคร' ? 'อ.' : 'เขต') + it.district, it.province && it.province !== 'กรุงเทพมหานคร' ? 'จ.' + it.province : ''].filter(Boolean).join(' ');
    const curatedChip = it => it.curated ? `<span class="wchip" style="--w:${(STATUS[it.status] || STATUS.open).color}">ยืนยันแล้ว${it.status ? ' · ' + STATUS[it.status].th : ''}</span>`
        : it.user ? '<span class="wchip" style="--w:#22d3ee">ศูนย์พักพิง · ผู้ใช้เว็บนี้เพิ่ม</span>' : '';
    const sourceLine = it => it.user ? `<p class="pop-sub">${esc(it.source)} · ${esc(it.updated)}${it.confirms ? ` · มีผู้ยืนยันอีก ${num(it.confirms)} คน` : ''} · โทรสอบถามก่อนเดินทาง</p>` : it.curated && it.source ? `<p class="pop-sub">ที่มา: ${it.sourceUrl ? `<a href="${esc(it.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(it.source)}</a>` : esc(it.source)}${it.updated ? ' · ตรวจสอบ ' + esc(it.updated) : ''}</p>` : '';
    /** รายการที่ใกล้จุดอ้างอิงที่สุด (ตำแหน่งผู้ใช้ ถ้าไม่มีใช้กลางแผนที่) */
    function nearest(items, n) {
        const ref = refPoint();
        return items.map(it => ({ it, d: H.km(ref, [it.lat, it.lng]) })).sort((a, b) => (b.it.curated || b.it.user ? 1 : 0) - (a.it.curated || a.it.user ? 1 : 0) || a.d - b.d).slice(0, n);
    }
    const nearTitle = () => hasUserPoint() ? 'ใกล้ตำแหน่งของคุณที่สุด' : 'ใกล้กลางแผนที่ที่สุด';

    /* ---- ศูนย์พักพิงชั่วคราว ---- */
    const shelterStyle = it => it.curated
        ? { color: (STATUS[it.status] || STATUS.open).color, icon: 'fa-people-roof', rank: 9, strong: true }
        : it.user ? { color: '#22d3ee', icon: 'fa-people-roof', rank: 8.5, strong: true, pinZoom: 9 }
        : { color: '#34d399', icon: 'fa-people-roof', rank: Math.min(8, Math.round((it.capacity || 0) / 150)) };
    async function setShelters(on) {
        FL.shelters = on;
        sync(['optShelters', 'layerShelters'], on);
        const box = $('sheltersSummary');
        if (!on) { H.Map.setPoi('shelters', null); box.innerHTML = '<p class="panel-note">โรงเรียน วัด และศูนย์กีฬาที่ กทม. กำหนดไว้เป็นศูนย์พักพิงชั่วคราว พร้อมความจุ เบอร์ติดต่อ และเส้นทาง</p>'; return; }
        if (!data.shelters) box.innerHTML = loadingHtml('กำลังโหลดศูนย์พักพิง…');
        try {
            const d = data.shelters = await H.loadShelters();
            if (!FL.shelters) return;
            H.Map.setPoi('shelters', d.items, { event: 'map:clickShelter', minPinZoom: 12, max: 90, style: shelterStyle, attribution: 'ศูนย์พักพิง · ที่จอดรถ: <a href="https://bmagis.bangkok.go.th/" target="_blank" rel="noopener">BKK Risk Map กทม.</a>' });
            box.innerHTML = `<p class="layer-count"><strong>${num(d.count)}</strong> แห่ง <small>ฐานข้อมูล กทม. รองรับรวมราว ${num(d.capacity)} คน${d.curated ? ` · เทศบาลยืนยันแล้ว ${num(d.curated)} แห่ง` : ''}${d.userAdded ? ` · ผู้ใช้เพิ่ม ${num(d.userAdded)} แห่ง` : ''}</small></p>
                <button type="button" class="btn btn-sm btn-block" data-action="add-shelter"><i class="fa-solid fa-plus"></i> เพิ่มศูนย์พักพิงเอง</button>
                <h3 class="list-title sub">${nearTitle()}</h3>
                <ul class="report-list">${nearest(d.items, 6).map(({ it, d: km }) => `<li><button type="button" data-shelter="${esc(it.id)}">
                    <i class="lg-dot" style="--c:${shelterStyle(it).color}"></i>
                    <span><b>${esc(it.name)}</b><small>${esc([it.user ? it.source : '', it.district && 'เขต' + it.district, it.capacity ? 'รองรับ ' + num(it.capacity) + ' คน' : '', it.curated && it.status ? STATUS[it.status].th : ''].filter(Boolean).join(' · '))}</small></span>
                    <time>${H.fmtDist(km)}</time></button></li>`).join('')}</ul>
                <p class="panel-note">${esc(d.note)}${d.stale ? ' · ข้อมูลเดิม รอบล่าสุดดึงไม่สำเร็จ' : ''}</p>`;
        } catch (e) {
            if (FL.shelters && !data.shelters) box.innerHTML = errorHtml('โหลดศูนย์พักพิงไม่ได้', 'retry-shelters');
        }
    }
    function shelterPopupHtml(it) {
        return `<div class="pop">${curatedChip(it) || '<span class="wchip" style="--w:#34d399">ศูนย์พักพิงชั่วคราว (ที่เตรียมไว้)</span>'}
            <h3>${esc(it.name)}</h3>
            <p class="pop-sub">${esc(whereTh(it))}</p>
            <div class="facts">${it.capacity ? `<div><small>รองรับได้</small><strong>${num(it.capacity)} คน</strong></div>` : ''}${it.tel ? `<div><small>ติดต่อ${it.contact ? ' (' + esc(it.contact) + ')' : ''}</small><strong>${telLinks(it.tel)}</strong></div>` : ''}</div>
            ${it.has && it.has.length ? `<p class="pop-desc">มี: ${esc(it.has.join(' · '))}</p>` : ''}
            ${it.note ? `<p class="pop-desc">${esc(it.note)}</p>` : ''}
            ${it.curated || it.user ? sourceLine(it) : '<p class="pop-sub">เป็นสถานที่ที่ กทม. เตรียมไว้ ไม่ได้ยืนยันว่าเปิดรับอยู่ขณะนี้ — โทรสอบถามก่อนเดินทาง หรือโทร 1555</p>'}
            ${dirLink(it)}
            ${it.user ? `<button type="button" class="btn btn-sm btn-block" data-shelter-gone="${esc(it.id)}"><i class="fa-solid fa-ban"></i> แจ้งว่าปิดแล้ว / ข้อมูลไม่ถูกต้อง</button>` : ''}
            ${nearCamButtons(it.lat, it.lng, 2)}</div>`;
    }

    /* ---- ที่จอดรถ ---- */
    const parkingStyle = it => it.curated
        ? { color: it.free ? '#22c55e' : '#60a5fa', icon: 'fa-square-parking', rank: 9, strong: true }
        : { color: it.building ? '#60a5fa' : '#94a3b8', icon: 'fa-square-parking', rank: it.building ? 3 : 1 };
    async function setParking(on) {
        FL.parking = on;
        sync(['optParking', 'layerParking'], on);
        const box = $('parkingSummary');
        if (!on) { H.Map.setPoi('parking', null); box.innerHTML = '<p class="panel-note">ที่ตั้งอาคารและลานจอดรถในกรุงเทพฯ สำหรับหาที่ย้ายรถขึ้นที่สูง — จุดที่ประกาศให้จอดฟรีช่วงน้ำท่วมจะมีป้าย “ยืนยันแล้ว”</p>'; return; }
        if (!data.parking) box.innerHTML = loadingHtml('กำลังโหลดที่จอดรถ…');
        try {
            const d = data.parking = await H.loadParking();
            if (!FL.parking) return;
            H.Map.setPoi('parking', d.items, { event: 'map:clickParking', minPinZoom: 13, max: 70, style: parkingStyle });
            box.innerHTML = `<p class="layer-count"><strong>${num(d.count)}</strong> แห่ง <small>เป็นอาคารจอดรถ ${num(d.buildings)} แห่ง${d.curated ? ` · ประกาศให้จอดช่วงน้ำท่วม ${num(d.curated)} แห่ง` : ''}</small></p>
                <ul class="legend-rows">
                    <li><i class="lg-dot" style="--c:#22c55e"></i><span>ยืนยันแล้วว่าจอดฟรีช่วงน้ำท่วม</span><b>${num(d.items.filter(it => it.curated && it.free).length)}</b></li>
                    <li><i class="lg-dot" style="--c:#60a5fa"></i><span>อาคารจอดรถ (สูงกว่าระดับถนน)</span><b>${num(d.buildings)}</b></li>
                    <li><i class="lg-dot" style="--c:#94a3b8"></i><span>ลานจอดรถ</span><b>${num(d.count - d.buildings - d.curated)}</b></li>
                </ul>
                <h3 class="list-title sub">${nearTitle()}</h3>
                <ul class="report-list">${nearest(d.items.filter(it => it.curated || it.building), 6).map(({ it, d: km }) => `<li><button type="button" data-parking="${esc(it.id)}">
                    <i class="lg-dot" style="--c:${parkingStyle(it).color}"></i>
                    <span><b>${esc(it.name)}</b><small>${esc([it.address, it.district && 'เขต' + it.district].filter(Boolean).join(' · '))}</small></span>
                    <time>${H.fmtDist(km)}</time></button></li>`).join('')}</ul>
                <p class="panel-note">${esc(d.note)}${d.stale ? ' · ข้อมูลเดิม รอบล่าสุดดึงไม่สำเร็จ' : ''}</p>`;
        } catch (e) {
            if (FL.parking && !data.parking) box.innerHTML = errorHtml('โหลดที่จอดรถไม่ได้', 'retry-parking');
        }
    }
    function parkingPopupHtml(it) {
        return `<div class="pop">${it.curated ? curatedChip(it) : `<span class="wchip" style="--w:${parkingStyle(it).color}">${it.building ? 'อาคารจอดรถ' : 'ลานจอดรถ'}</span>`}
            <h3>${esc(it.name)}</h3>
            <p class="pop-sub">${esc(whereTh(it))}</p>
            ${it.tel ? `<div class="facts"><div><small>ติดต่อ</small><strong>${telLinks(it.tel)}</strong></div></div>` : ''}
            ${it.note ? `<p class="pop-desc">${esc(it.note)}</p>` : ''}
            ${it.curated ? sourceLine(it) : '<p class="pop-sub">ที่ตั้งจากฐานข้อมูล กทม. (สำรวจปี 2561) ไม่ได้ยืนยันว่าเปิดให้จอดฟรีช่วงน้ำท่วม — ตรวจประกาศของสถานที่ก่อน</p>'}
            ${dirLink(it)}${nearCamButtons(it.lat, it.lng, 2)}</div>`;
    }

    /* ---- เหตุบนถนน (Longdo Traffic / iTIC) ---- */
    const incidentStyle = it => INCIDENT[it.kind] || INCIDENT.information;
    async function setIncidents(on) {
        FL.incidents = on;
        sync(['optIncidents', 'layerIncidents'], on);
        const box = $('incidentsSummary');
        if (!on) { H.Map.setPoi('incidents', null); box.innerHTML = '<p class="panel-note">น้ำท่วม อุบัติเหตุ ปิดถนน และเบี่ยงจราจรที่ผู้ใช้ถนนและเจ้าหน้าที่รายงานเข้ามาทั่วประเทศ อัปเดตทุก 2 นาที</p>'; return; }
        if (!data.incidents) box.innerHTML = loadingHtml('กำลังโหลดเหตุบนถนน…');
        try {
            const raw = await H.loadIncidents();
            if (!FL.incidents) return;
            incidentsAll = raw.items;
            const d = data.incidents = H.Time.clip(raw);
            if (d.timeHidden) { d.count = d.items.length; d.byKind = d.items.reduce((m, it) => { m[it.kind] = (m[it.kind] || 0) + 1; return m; }, {}); }
            A.renderSubs('incidents');
            H.Map.setPoi('incidents', d.items.filter(it => FL.incGroups.has(incGroup(it.kind))), { event: 'map:clickIncident', minPinZoom: 10, max: 120, style: incidentStyle, attribution: 'เหตุบนถนน: <a href="https://traffic.longdo.com/" target="_blank" rel="noopener">Longdo Traffic</a> · iTIC' });
            box.innerHTML = `<p class="layer-count"><strong>${num(d.count)}</strong> เหตุที่ยังไม่สิ้นสุด</p>
                <ul class="legend-rows">${Object.entries(d.byKind || {}).map(([k, n]) => `<li><i class="lg-dot" style="--c:${(INCIDENT[k] || INCIDENT.information).color}"></i><span>${esc(d.kinds[k] || k)}</span><b>${num(n)}</b></li>`).join('')}</ul>
                ${d.items.length ? `<h3 class="list-title sub">แจ้งล่าสุด</h3>
                <ul class="report-list">${d.items.slice(0, 10).map(it => `<li><button type="button" data-incident="${esc(it.id)}">
                    <i class="lg-dot" style="--c:${incidentStyle(it).color}"></i>
                    <span><b>${esc(it.title)}</b><small>${esc(it.place.slice(0, 70))}</small></span>
                    <time>${H.fmtAge(Date.now() - Date.parse(it.t)).replace('ที่แล้ว', '')}</time></button></li>`).join('')}</ul>` : '<p class="layer-empty">ไม่มีเหตุที่รายงานอยู่ในขณะนี้</p>'}
                <p class="panel-note">${esc(d.note)} · ดึงข้อมูล ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.incidents && !data.incidents) box.innerHTML = errorHtml('โหลดเหตุบนถนนไม่ได้', 'retry-incidents');
        }
    }
    function incidentPopupHtml(it) {
        const st = incidentStyle(it);
        return `<div class="pop"><span class="wchip" style="--w:${st.color}"><i class="fa-solid ${st.icon}"></i> ${esc(it.kindTh)}</span>
            <h3>${esc(it.title)}</h3>
            <p class="pop-sub">${esc(it.place)}</p>
            <div class="facts"><div><small>แจ้งเมื่อ</small><strong>${H.fmtDateTime(it.t)}</strong></div>${it.until ? `<div><small>คาดว่าถึง</small><strong>${H.fmtDateTime(it.until)}</strong></div>` : ''}</div>
            <p class="pop-sub">${it.official ? 'รายงานโดยเจ้าหน้าที่ iTIC' : 'รายงานโดยผู้ใช้ถนน'} ผ่าน Longdo Traffic · สภาพจริงอาจเปลี่ยนไปแล้ว</p>
            <button type="button" class="btn btn-sm btn-block" data-ask-news="${esc(it.title)}"><i class="fa-solid fa-newspaper"></i> ค้นข่าวเหตุการณ์นี้</button>
            ${nearCamButtons(it.lat, it.lng, 2)}</div>`;
    }

    function show(kind, id, zoom, html) {
        const it = data[kind] && data[kind].items.find(x => x.id === id);
        if (!it) return;
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), zoom));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], html(it)), 350);
    }

    /* ---- ลงทะเบียน ---- */
    A.layer('shelters', { get: () => !!FL.shelters, set: on => setShelters(on) });
    A.layer('parking', { get: () => !!FL.parking, set: on => setParking(on) });
    A.layer('incidents', { get: () => !!FL.incidents, set: on => setIncidents(on) });
    A.onClick('shelter', id => show('shelters', id, 15, shelterPopupHtml));
    A.onClick('parking', id => show('parking', id, 16, parkingPopupHtml));
    A.onClick('incident', id => show('incidents', id, 15, incidentPopupHtml));
    A.onAction('retry-shelters', () => setShelters(true));
    A.onAction('retry-parking', () => setParking(true));
    A.onAction('retry-incidents', () => setIncidents(true));
    A.onInit(() => {
        A.sub('incidents', {
            items: () => Object.entries(INC_GROUP).map(([g, x]) => ({ v: g, th: x.th, color: x.color, icon: x.icon,
                n: data.incidents ? data.incidents.items.filter(it => incGroup(it.kind) === g).length : null })),
            get: () => FL.incGroups,
            apply: set => { FL.incGroups = set; H.store.set('incGroups', [...set]); if (FL.incidents) setIncidents(true); }
        });
        for (const id of ['optShelters', 'layerShelters']) $(id).addEventListener('change', e => setShelters(e.target.checked));
        for (const id of ['optParking', 'layerParking']) $(id).addEventListener('change', e => setParking(e.target.checked));
        for (const id of ['optIncidents', 'layerIncidents']) $(id).addEventListener('change', e => setIncidents(e.target.checked));
        setShelters(false); setParking(false); setIncidents(false);
        H.on('map:clickShelter', it => H.Map.popup([it.lat, it.lng], shelterPopupHtml(it)));
        H.on('map:clickParking', it => H.Map.popup([it.lat, it.lng], parkingPopupHtml(it)));
        H.on('map:clickIncident', it => H.Map.popup([it.lat, it.lng], incidentPopupHtml(it)));
        // ได้ตำแหน่งผู้ใช้แล้ว — เรียงรายการ "ใกล้ที่สุด" ใหม่
        H.on('user:located', () => { if (FL.shelters) setShelters(true); if (FL.parking) setParking(true); });
    });
})();
