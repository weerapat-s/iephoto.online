/**
 * Camera Hub — เหตุการณ์และพื้นที่ผลกระทบ (api/events.php) · ไฟฟ้า (api/power.php)
 *
 * หัวข้อ "เหตุการณ์": อุบัติเหตุ ไฟไหม้ การชุมนุม งานใหญ่ การปิดถนน ไฟดับ ขนส่งขัดข้อง ที่ AI คัดจากพาดหัวข่าว รวมกับเหตุบนถนนที่มีผู้รายงาน
 * ชั้นข้อมูล events: ขอบเขตของสถานที่ + เส้นถนนสายหลักรอบเหตุการณ์ สีตามความน่าจะเป็นที่รถจะติดของถนนแต่ละเส้น + หมุดประเภทเหตุการณ์
 * เฝ้าเหตุการณ์ทุก 5 นาทีแม้ไม่ได้เปิดหัวข้อนี้: มีเหตุใหม่ระดับปานกลางขึ้นไป = แจ้งบนจอ และ AI เขียนบทวิเคราะห์ใหม่ (ฝั่งเซิร์ฟเวอร์)
 * ชั้นข้อมูล outages: จุดประกาศดับไฟของการไฟฟ้านครหลวง
 * การ์ดไฟฟ้า: กำลังผลิตของระบบ กฟผ. ขณะนี้ เทียบแผนและค่าสูงสุด
 * ชั้นข้อมูล traffic: สีสภาพจราจรจริงของ Longdo Traffic · popup เหตุการณ์: ความเร็วจริงที่จุดเกิดเหตุ และเส้นทางรถฉุกเฉิน
 * (Longdo ผ่าน api/longdo.php — key หมดอายุ/ใช้ไม่ได้: เส้นทางใช้ OSRM แทน ส่วนสีจราจรและความเร็วจริงไม่มีทางสำรอง)
 * เหตุใหม่ (เห็นครั้งแรกไม่เกิน 30 นาที) ระดับปานกลางขึ้นไป: วงคลื่นกระจายออกจากจุดเกิดเหตุ
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, isMobile, setSnap, nearCamButtons, LAYERS, FL, body } = A;

    const LEVEL = { high: { th: 'สูง', color: '#ef4444' }, medium: { th: 'ปานกลาง', color: '#f59e0b' }, low: { th: 'ต่ำ', color: '#94a3b8' } };
    const CAT = {
        closure: 'fa-road-barrier', protest: 'fa-people-group', accident: 'fa-car-burst', fire: 'fa-fire', festival: 'fa-champagne-glasses', concert: 'fa-music',
        transport: 'fa-train-subway', meeting: 'fa-landmark', outage: 'fa-plug-circle-xmark', other: 'fa-circle-exclamation'
    };
    const PHASE = { now: 'กำลังเกิด', upcoming: 'กำลังจะเกิด', ended: 'จบแล้ว', unknown: 'ไม่ทราบช่วงเวลา' };
    const PRECISION = { venue: 'สถานที่ที่รู้จัก', point: 'จุด/ถนนที่ระบุ', place: 'ระดับย่าน', district: 'ระดับเขต/อำเภอ', province: 'ทราบเฉพาะจังหวัด' };
    // ผลตรวจข่าวไขว้ (api/events.php confirm.level) — ไม่ได้ตัดสินว่าข่าวจริงหรือปลอม บอกเพียงว่ามีหลักฐานจากทางอื่นกี่ทาง
    const CONFIRM = { confirmed: ['ยืนยันแล้ว', '#22c55e', 'fa-circle-check'], likely: ['น่าจะจริง', '#38bdf8', 'fa-circle-half-stroke'], unverified: ['ยังไม่ยืนยัน', '#94a3b8', 'fa-circle-question'], report: ['รายงานจากต้นทาง', '#a78bfa', 'fa-tower-broadcast'] };
    const confirmChip = it => { const c = it.confirm && CONFIRM[it.confirm.level]; return c ? `<em class="ev-conf" style="--c:${c[1]}" title="${esc((it.confirm.signals || []).join(' · ') || 'ยังไม่มีแหล่งอื่นยืนยัน')}"><i class="fa-solid ${c[2]}"></i> ${c[0]}</em>` : ''; };
    let data = null, power = null, outages = null;
    // เหตุที่มาจากการค้นหา/คลัง (ไม่อยู่ในรอบล่าสุด) — แสดงบนแผนที่ร่วมกับรายการปกติจนกว่าจะปิดชั้น
    const extra = new Map();
    const findEv = id => (data && data.items.find(x => x.id === id)) || extra.get(id) || null;
    const COLORS = Object.fromEntries(Object.entries(LEVEL).map(([k, v]) => [k, v.color]));
    FL.eventCat = 'all';

    const visible = d => d.items.filter(it => FL.eventCat === 'all' || it.cat === FL.eventCat).concat([...extra.values()].filter(it => !d.items.some(x => x.id === it.id)));
    const when = it => (it.start ? (it.startHasTime ? H.fmtDateTime(it.start) : new Date(it.start).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' })) : 'รายงาน ' + H.fmtAge(Date.now() - Date.parse(it.t)));
    const style = it => ({ color: LEVEL[it.level].color, icon: CAT[it.cat] || CAT.other, r: it.level === 'high' ? 6 : 4.5, strong: it.level === 'high', opacity: it.phase === 'ended' ? 0.45 : 0.95,
        rank: it.prob, pinZoom: it.level === 'high' ? 6 : it.level === 'medium' ? 9 : 11 });

    async function setEvents(on) {
        FL.events = on;
        sync(['optEvents', 'layerEvents'], on);
        if (!on) { extra.clear(); H.Map.setPoi('events', null); H.Map.setImpactAreas(null); H.Map.setPulses('events', null); H.Map.setRoutes('emergency', null); H.Map.setCascade(null); cascadeShown = null; if (data) render(); return; }
        await refresh();
    }
    function render() {
        const box = $('eventsSummary');
        if (!data) return;
        const d = data, list = visible(d);
        document.querySelectorAll('#eventCats .chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ec === FL.eventCat)));
        $('eventCats').innerHTML = `<button type="button" class="chip" data-ec="all" aria-pressed="${FL.eventCat === 'all'}">ทั้งหมด ${num(d.count)}</button>`
            + Object.entries(d.cats).filter(([k]) => d.byCat[k]).map(([k, th]) => `<button type="button" class="chip" data-ec="${k}" aria-pressed="${FL.eventCat === k}"><i class="fa-solid ${CAT[k]}"></i> ${esc(th)} ${num(d.byCat[k])}</button>`).join('');
        $('badgeEvents').textContent = d.byLevel.high ? String(d.byLevel.high) : '';
        const an = d.analysis;
        $('eventsAnalysis').innerHTML = an && an.headline ? `<p class="an-head"><i class="fa-solid fa-wand-magic-sparkles"></i> ${esc(an.headline)}</p>
            ${an.summary ? `<p class="an-text">${esc(an.summary)}</p>` : ''}
            ${an.hotspots && an.hotspots.length ? `<ol class="an-spots">${an.hotspots.map(h => `<li><b>${esc(h.area)}</b> — ${esc(h.reason)}${h.roads && h.roads !== h.area ? ` <small>ถนน: ${esc(h.roads)}</small>` : ''}</li>`).join('')}</ol>` : ''}
            ${an.advice && an.advice.length ? `<ul class="an-advice">${an.advice.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
            <p class="panel-note">${an.model ? `AI วิเคราะห์เมื่อ ${H.fmtTime(an.at)} น. จาก ${num(an.events || 0)} เหตุการณ์ · เขียนใหม่อัตโนมัติเมื่อมีเหตุใหม่หรือเหตุจบ · อาจคลาดเคลื่อน` : `อัปเดต ${H.fmtTime(an.at)} น.`}</p>`
            : '<p class="panel-note">ยังไม่มีบทวิเคราะห์ — AI จะเขียนเมื่อมีเหตุการณ์ระดับปานกลางขึ้นไป</p>';
        const isNew = it => Date.now() - Date.parse(it.firstSeen) < 30 * 60000;
        box.innerHTML = `<p class="layer-count"><strong>${num(d.byLevel.high)}</strong> จุดเสี่ยงรถติดสูง <small>ปานกลาง ${num(d.byLevel.medium)} · ต่ำ ${num(d.byLevel.low)} · จากพาดหัว ${num(d.headlines)} ข่าว${d.aiRead ? ` (AI คัดไว้ ${num(d.aiRead)})` : d.aiReady ? '' : ' · ยังไม่ได้ตั้งค่า AI จึงจำแนกด้วยคำสำคัญ'}</small></p>
            ${list.length ? `<ul class="report-list ev-list">${list.slice(0, 40).map(it => `<li><button type="button" data-event="${esc(it.id)}">
                <i class="ev-prob" style="--c:${LEVEL[it.level].color}">${it.prob}%</i>
                <span><b><i class="fa-solid ${CAT[it.cat] || CAT.other}"></i> ${isNew(it) ? '<em class="ev-new">ใหม่</em> ' : ''}${esc(it.title)}</b><small>${it.origin === 'news' ? confirmChip(it) + ' ' : ''}${esc(it.place || '')}${it.precision === 'province' ? ' · ไม่ทราบจุดแน่ชัด' : it.radius ? ' · รัศมี ~' + num(it.radius >= 1000 ? it.radius / 1000 : it.radius, it.radius >= 1000 ? 1 : 0) + (it.radius >= 1000 ? ' กม.' : ' ม.') : ''} · ${esc(PHASE[it.phase])}</small></span>
                <time>${esc(when(it).replace('รายงาน ', '').replace('ที่แล้ว', ''))}</time></button></li>`).join('')}</ul>` : '<p class="panel-note">ไม่พบเหตุการณ์ในประเภทนี้</p>'}
            <p class="panel-note">${esc(d.method)}</p>
            <p class="panel-note">${esc(d.note)} · อัปเดต ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        if (FL.events) {
            H.Map.setPoi('events', list, { event: 'map:clickEvent', minPinZoom: 9, max: 70, style,
                attribution: 'เหตุการณ์: พาดหัวข่าวผ่าน Google News · <a href="https://traffic.longdo.com/" target="_blank" rel="noopener">Longdo Traffic</a> · จำแนกโดย AI' });
            H.Map.setImpactAreas(list, COLORS);
            H.Map.setPulses('events', list.filter(it => isNew(it) && it.level !== 'low' && it.precision !== 'province' && it.phase !== 'ended').map(it => ({ lat: it.lat, lng: it.lng, color: LEVEL[it.level].color })));
        }
    }
    async function refresh() {
        if (!data) $('eventsSummary').innerHTML = loadingHtml('กำลังให้ AI อ่านข่าวและคำนวณพื้นที่ผลกระทบ… (ครั้งแรกอาจใช้ราว 1 นาที)');
        try { data = await H.loadEvents(); render(); }
        catch (e) { if (!data) $('eventsSummary').innerHTML = errorHtml('โหลดเหตุการณ์ไม่ได้', 'retry-events'); }
    }
    /** ถนนที่คาดว่าได้รับผลกระทบ: รวมท่อนที่ชื่อเดียวกัน ใช้ค่าสูงสุดของชื่อนั้น */
    function roadsHtml(it) {
        const roads = it.area && it.area.roads;
        if (!roads) return it.radius ? '<p class="pop-sub">กำลังเตรียมเส้นถนนรอบจุดนี้ — จะขึ้นในรอบอัปเดตถัดไป</p>' : '';
        const byName = new Map();
        for (const rd of roads) { if (!rd.name) continue; const cur = byName.get(rd.name); if (!cur || rd.prob > cur.prob) byName.set(rd.name, rd); }
        const top = [...byName.values()].sort((a, b) => b.prob - a.prob).slice(0, 7);
        if (!top.length) return '<p class="pop-sub">ไม่มีถนนสายหลักที่มีชื่อในรัศมีนี้</p>';
        return `<div class="ev-roads"><small>ถนนที่คาดว่าได้รับผลกระทบ (โอกาสรถติด)</small>${top.map(rd => `<div><span style="--c:${LEVEL[rd.level].color}"></span><b>${esc(rd.name)}</b><em>${rd.prob}%</em></div>`).join('')}</div>`;
    }
    /** กล้องในพื้นที่ผลกระทบ (ในรัศมีของเหตุการณ์ ไม่เกิน 5 ตัว ใกล้ก่อน) — ไม่มีในรัศมีจึงใช้กล้องใกล้ที่สุด */
    function areaCamsHtml(it) {
        const limit = (it.radius || 800) / 1000;
        const near = H.state.cameras.map(c => ({ c, d: H.km([it.lat, it.lng], [c.lat, c.lng]) })).filter(x => x.d <= limit).sort((a, b) => a.d - b.d);
        if (!near.length) return nearCamButtons(it.lat, it.lng, 3, true);
        return `<div class="pop-cams"><small>กล้องในพื้นที่ผลกระทบ ${num(near.length)} ตัว</small>${near.slice(0, 5).map(({ c, d }) => `<button type="button" class="btn btn-sm btn-block" data-open="${esc(c.key)}"><i class="fa-solid ${c.live ? 'fa-video' : 'fa-camera'}"></i> ${esc(c.name)} · ${H.fmtDist(d)}</button>`).join('')}</div>`;
    }
    function roadPopupHtml({ it, road }) {
        const lv = LEVEL[road.level];
        return `<div class="pop"><span class="wchip" style="--w:${lv.color}">โอกาสรถติด ${road.prob}% · ${esc(lv.th)}</span>
            <h3>${esc(road.name || 'ถนนไม่ทราบชื่อ')}</h3>
            <p class="pop-sub">ห่างจุดเกิดเหตุ ~${num(road.dist)} ม. · จากเหตุการณ์: ${esc(it.title.slice(0, 90))}</p>
            <button type="button" class="btn btn-sm btn-block" data-event="${esc(it.id)}"><i class="fa-solid fa-circle-info"></i> ดูเหตุการณ์นี้</button>
            <p class="pop-sub">ค่าของถนน = ค่าของเหตุการณ์ (${it.prob}%) × ชั้นถนน × ระยะจากจุดเกิดเหตุ · เป็นการคาดการณ์ ไม่ใช่ข้อมูลจราจรจริง</p></div>`;
    }
    function popupHtml(it) {
        const lv = LEVEL[it.level];
        const mapUrl = `https://www.google.com/maps/@${it.lat},${it.lng},15z/data=!5m1!1e1`;
        return `<div class="pop pop-wide"><span class="wchip" style="--w:${lv.color}">โอกาสรถติด ${it.prob}% · ${esc(lv.th)}</span>
            <h3>${esc(it.title)}</h3>
            <p class="pop-sub"><i class="fa-solid ${CAT[it.cat] || CAT.other}"></i> ${esc(it.catTh)} · ${esc(PHASE[it.phase])} · ${esc(when(it))}</p>
            ${it.stale ? `<p class="pop-sub ev-stale"><i class="fa-solid fa-box-archive"></i> จากคลังเหตุการณ์ — ระบบเห็นเหตุนี้ล่าสุด ${esc(H.fmtAge(Date.now() - Date.parse(it.lastSeen || it.t)))} สถานะอาจเปลี่ยนไปแล้ว</p>` : ''}
            <div class="ev-photos" data-evph="${esc(it.id)}">${photoCams(it)}</div>
            ${it.note ? `<p class="pop-desc">${esc(it.note)}</p>` : ''}
            <div class="facts"><div><small>ตำแหน่ง</small><strong>${esc(it.place || '–')}</strong></div>
                <div><small>ความแม่นของตำแหน่ง</small><strong>${esc(PRECISION[it.precision] || it.precision)}</strong></div>
                <div><small>ขอบเขตที่ประเมิน</small><strong>${it.radius ? 'ถนนสายหลักในระยะ ~' + num(it.radius) + ' ม.' : 'ประเมินไม่ได้'}</strong></div>
                ${it.road ? `<div><small>ถนน</small><strong>${esc(it.road)}</strong></div>` : ''}
                ${it.speed ? `<div><small>ความเร็ว${it.speed.live ? 'จริงตอนนี้' : 'ที่คาด (ไม่มีค่าวัดจริง)'}</small><strong>${num(it.speed.kmh)} กม./ชม.${it.speed.road ? ' <small>' + esc(it.speed.road) + '</small>' : ''}</strong></div>` : ''}</div>
            ${it.geoVia === 'longdo' && it.poi ? `<p class="pop-sub">ปักหมุดจากสถานที่ใน Longdo Map: ${esc(it.poi)}</p>` : ''}
            ${roadsHtml(it)}
            ${it.confirm ? `<div class="ev-confirm">${confirmChip(it)}<small>${it.confirm.signals && it.confirm.signals.length ? esc(it.confirm.signals.join(' · ')) : 'ข่าวเดียว ยังไม่มีรายงานบนถนน ความเร็วจริง หรือสำนักข่าวอื่นยืนยัน — อาจเป็นข่าวเก่าที่ถูกแชร์ซ้ำหรือคลาดเคลื่อน'}</small></div>` : ''}
            <details class="ev-why"><summary>ที่มาของตัวเลข ${it.prob}%</summary><ul>${it.factors.map(([label, v]) => `<li><span>${esc(label)}</span><b>${esc(String(v))}</b></li>`).join('')}</ul></details>
            <div class="ev-src"><small>${it.ai ? 'AI จำแนกจากพาดหัว' : it.origin === 'news' ? 'จำแนกด้วยคำสำคัญจากพาดหัว' : 'รายงานจากต้นทาง'}</small>
                ${it.sources.slice(0, 3).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.source || 'แหล่งข่าว')}: ${esc(s.title.slice(0, 70))}</a>`).join('')}</div>
            ${it.phase !== 'ended' && ['point', 'venue', 'place'].includes(it.precision) ? `<button type="button" class="btn btn-sm btn-block" data-action="event-cascade" data-ev="${esc(it.id)}"><i class="fa-solid fa-route"></i> คาดการณ์รถติดลาม 15 · 30 · 60 นาที</button><div class="ev-cascade" data-cs="${esc(it.id)}"></div>` : ''}
            ${it.precision !== 'province' ? `<button type="button" class="btn btn-sm btn-block" data-action="event-emergency" data-ev="${esc(it.id)}"><i class="fa-solid fa-truck-medical"></i> เส้นทางรถฉุกเฉินจากหน่วยที่ใกล้ที่สุด</button><div class="ev-em" data-em="${esc(it.id)}"></div>` : ''}
            ${areaCamsHtml(it)}
            <a class="pop-link" href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> ดูสภาพจราจรจริงบริเวณนี้ (Google Maps)</a>
            <p class="pop-sub">คาดการณ์จากข่าว ไม่ใช่ข้อมูลจราจรจริง — ตำแหน่งจากชื่อสถานที่ในข่าวคลาดเคลื่อนได้</p></div>`;
    }
    function showEvent(id) {
        const it = findEv(id);
        if (it) showEventItem(it);
    }
    /**
     * พาไปที่จุดเกิดเหตุ: เปิดชั้นเหตุการณ์ · ซูม · popup พร้อมภาพประกอบ · พื้นที่ถนนที่คาดว่ารถติด
     * analyse = เหตุยังไม่จบและรู้ตำแหน่งละเอียด → คาดการณ์รถติดลาม 15/30/60 นาทีให้เลย (ใช้จากการค้นหาเหตุ)
     */
    function showEventItem(it, { analyse = false } = {}) {
        if (!data || !data.items.some(x => x.id === it.id)) extra.set(it.id, it);
        const ready = LAYERS.events.get() ? Promise.resolve() : Promise.resolve(LAYERS.events.set(true)).then(A.refreshLayerUi);
        ready.then(() => { if (data) render(); else H.Map.setImpactAreas([it], COLORS); });
        H.Map.focus([it.lat, it.lng], it.precision === 'province' ? 9 : Math.max(Math.min(H.Map.map.getZoom(), 15), it.radius > 1200 ? 13 : 14));
        if (isMobile()) setSnap('peek');
        // popup เปิดจริงหลังแผนที่เลื่อนเสร็จ (H.Map.popup รอ moveend) — ทำงานต่อเมื่อ popup ของเหตุนี้เปิดแล้ว
        const onOpen = e => {
            const el = e.popup.getElement();
            if (!el || !el.querySelector(`[data-evph="${CSS.escape(it.id)}"]`)) return;
            H.Map.map.off('popupopen', onOpen);
            fillPhotos(it);
            if (!analyse || it.stale || it.phase === 'ended' || !['point', 'venue', 'place'].includes(it.precision)) return;
            const btn = el.querySelector('[data-action="event-cascade"]');
            if (btn) showCascade(btn);
        };
        H.Map.map.on('popupopen', onOpen);
        setTimeout(() => H.Map.map.off('popupopen', onOpen), 15000);
        setTimeout(() => H.Map.popup([it.lat, it.lng], popupHtml(it)), 380);
    }
    /* ---- ภาพประกอบใน popup: ภาพสดจากกล้องใกล้จุดเกิดเหตุ + ภาพข่าวของสำนักข่าว (จากฟีดของสำนักข่าวโดยตรง) ที่หัวข้อใกล้เคียง ---- */
    function photoCams(it) {
        // ภาพนิ่งของกล้อง กทม. (bkk) ต้องเปิดผ่านตัวเล่น จึงใช้เฉพาะแหล่งที่มีภาพนิ่งโดยตรง · ในรัศมีผลกระทบก่อน ไม่มีจึงขยายเป็น 4 กม.
        const lim = Math.max(1.5, (it.radius || 800) / 1000);
        const all = H.state.cameras.filter(c => c.snapshot && c.src !== 'bkk').map(c => ({ c, d: H.km([it.lat, it.lng], [c.lat, c.lng]) })).sort((a, b) => a.d - b.d);
        const inside = all.filter(x => x.d <= lim);
        const near = (inside.length ? inside : all.filter(x => x.d <= 4)).slice(0, 3);
        return near.map(({ c, d }) => `<button type="button" class="ev-ph" data-open="${esc(c.key)}" aria-label="เปิดกล้อง ${esc(c.name)}">
            <img src="${esc(c.snapshot.url)}" alt="ภาพจากกล้อง ${esc(c.name)}" loading="lazy" onerror="this.closest('.ev-ph').remove()">
            <span><i class="fa-solid ${c.live ? 'fa-video' : 'fa-camera'}"></i> ${esc(c.name)} · ${H.fmtDist(d)}</span></button>`).join('');
    }
    const words = t => new Set(String(t || '').replace(/[^\u0E00-\u0E7Fa-z0-9 ]/gi, ' ').split(/\s+/).filter(w => w.length >= 3));
    async function fillPhotos(it) {
        let news;
        try { news = await H.loadNews(); } catch (e) { return; }
        const mine = words(it.title + ' ' + (it.place || ''));
        const hits = (news.items || []).filter(n => n.img && n.origin === 'feed').map(n => {
            let shared = 0;
            for (const w of words(n.title)) if (mine.has(w)) shared++;
            const near = H.hasLL(n) && H.km([it.lat, it.lng], [n.lat, n.lng]) < 3;
            return { n, score: shared + (near ? 1 : 0) };
        }).filter(x => x.score >= 3).sort((a, b) => b.score - a.score).slice(0, 2);
        const box = document.querySelector(`.leaflet-popup [data-evph="${CSS.escape(it.id)}"]`);
        if (!box || !hits.length) return;
        box.insertAdjacentHTML('beforeend', hits.map(({ n }) => `<a class="ev-ph" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">
            <img src="${esc(H.thumbUrl(n.img, 120))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.ev-ph').remove()">
            <span><i class="fa-solid fa-newspaper"></i> ${esc(n.source || 'ภาพข่าว')}</span></a>`).join(''));
    }

    /* ---------------- คาดการณ์รถติดลาม 15 / 30 / 60 นาที (api/cascade.php) ---------------- */
    let cascadeShown = null;
    async function showCascade(btn) {
        const it = findEv(btn.dataset.ev);
        const box = btn.parentElement && btn.parentElement.querySelector(`[data-cs="${CSS.escape(btn.dataset.ev)}"]`);
        if (!it || !box) return;
        box.innerHTML = loadingHtml('กำลังเดินตามโครงข่ายถนนรอบจุดเกิดเหตุ…');
        try {
            const d = await H.loadCascade(it.id);
            const waves = H.Map.setCascade(d.segments);
            cascadeShown = waves ? it.id : null;
            if (!waves) { box.innerHTML = `<p class="pop-sub">${esc((d.factors && d.factors.length ? d.factors[d.factors.length - 1][0] : '') || 'ไม่มีถนนที่คาดว่าจะได้รับผล')}</p>`; return; }
            // ซูมให้เห็นแถวรถทั้งหมด แล้วเลื่อนให้ popup กลับมาอยู่ในจอ
            H.Map.map.once('moveend', () => { const pop = H.Map.map._popup; if (pop && pop.isOpen() && pop._adjustPan) pop._adjustPan(); });
            H.Map.fitKeys([[it.lat, it.lng], ...d.segments.map(x => [x[4], x[5]])], 16);
            box.innerHTML = `<ul class="ev-cs-list">${d.stages.map(s => `<li><i style="--c:${H.Map.CASCADE[s.min]}"></i><span><b>ภายใน ${s.min} นาที${s.roadKm ? ` · ถนนติดเพิ่ม ~${num(s.roadKm, 1)} กม.` : ''}</b>
                    <small>${s.roads.length ? esc(s.roads.slice(0, 4).map(r => r.name).join(' · ')) : 'ไม่ลามเพิ่ม'}${s.reachKm ? ` · ไกลสุดราว ${num(s.reachKm, 1)} กม. จากจุดเกิดเหตุ` : ''}</small></span></li>`).join('')}</ul>
                ${d.upcoming ? `<p class="pop-sub">เหตุยังไม่เริ่ม — นับเวลาตั้งแต่ ${H.fmtDateTime(d.upcoming)}</p>` : ''}
                <details class="ev-why"><summary>แถวรถลามราว ${num(d.speedKmh, 1)} กม./ชม. — ที่มาของตัวเลข</summary><ul>${d.factors.map(([l, v]) => `<li><span>${esc(l)}</span><b>${esc(String(v))}</b></li>`).join('')}</ul></details>
                <div class="ev-cs-tools"><button type="button" class="btn btn-sm" data-action="cascade-replay" data-ev="${esc(it.id)}"><i class="fa-solid fa-rotate-right"></i> เล่นอีกครั้ง</button>
                    <button type="button" class="btn btn-sm" data-action="cascade-clear"><i class="fa-solid fa-xmark"></i> ซ่อนเส้น</button></div>
                <p class="pop-sub">${esc(d.note)}</p>`;
        } catch (e) {
            box.innerHTML = '<p class="pop-sub">คาดการณ์ไม่ได้ในขณะนี้ (ดึงถนนรอบจุดไม่สำเร็จ) — ลองใหม่อีกครั้ง</p>';
        }
    }

    /* ---------------- เส้นทางรถฉุกเฉิน (Longdo · สำรอง OSRM) ---------------- */
    const UNIT = { hospital: { th: 'โรงพยาบาล', color: '#f43f5e', icon: 'fa-hospital' }, fire: { th: 'สถานีดับเพลิง', color: '#fb923c', icon: 'fa-fire-extinguisher' } };
    async function showEmergency(btn) {
        const it = findEv(btn.dataset.ev);
        const box = btn.parentElement && btn.parentElement.querySelector(`[data-em="${CSS.escape(btn.dataset.ev)}"]`);
        if (!it || !box) return;
        box.innerHTML = loadingHtml('กำลังหาหน่วยที่ใกล้ที่สุดและคำนวณเส้นทาง…');
        try {
            const d = await H.loadEmergencyRoutes(it.lat, it.lng);
            const units = d.units.filter(u => u.route);
            H.Map.setRoutes('emergency', units.map(u => ({ line: u.route.line, color: UNIT[u.kind].color })));
            box.innerHTML = units.length ? `<ul class="ev-em-list">${units.map(u => `<li><i class="fa-solid ${UNIT[u.kind].icon}" style="color:${UNIT[u.kind].color}"></i>
                    <span><b>${esc(u.name)}</b><small>${esc(UNIT[u.kind].th)} · ${num(u.route.km, 1)} กม. · ราว ${num(u.route.min)} นาที${u.route.traffic ? ' (คิดสภาพจราจรตอนนี้)' : ' (ไม่รู้สภาพจราจร)'}${u.route.steps.length ? ' · ผ่าน ' + esc(u.route.steps.slice(0, 3).map(x => x.road).filter(Boolean).join(' → ')) : ''}</small></span></li>`).join('')}</ul>
                <p class="pop-sub">${esc(d.note)}${d.fallback ? ' · ' + esc(d.fallback) : ''}</p>`
                : '<p class="pop-sub">ไม่พบโรงพยาบาลหรือสถานีดับเพลิงใน OpenStreetMap ในรัศมี 15 กม. หรือหาเส้นทางไม่ได้</p>';
            if (units.length) {
                // ซูมให้เห็นหน่วยและจุดเกิดเหตุ แล้วเลื่อนให้ popup กลับมาอยู่ในจอ (popup ยาวขึ้นหลังมีรายการเส้นทาง)
                H.Map.map.once('moveend', () => { const pop = H.Map.map._popup; if (pop && pop.isOpen() && pop._adjustPan) pop._adjustPan(); });
                H.Map.fitKeys([[it.lat, it.lng], ...units.flatMap(u => [u.route.line[0], u.route.line[u.route.line.length - 1]])], 15);
            }
        } catch (e) {
            box.innerHTML = '<p class="pop-sub">หาเส้นทางไม่ได้ในขณะนี้ — ลองใหม่อีกครั้ง</p>';
        }
    }

    /* ---------------- สภาพจราจรจริง (Longdo Traffic) ---------------- */
    let longdo = null;
    async function renderLongdo() {
        try { longdo = await H.loadLongdoStatus(); } catch (e) { longdo = null; }
        const box = $('trafficSummary');
        if (!box) return;
        const opt = $('optTraffic'), lay = $('layerTraffic');
        const ok = !!(longdo && longdo.active);
        [opt, lay].forEach(el => { if (el) { el.disabled = !ok; el.closest('label').classList.toggle('is-disabled', !ok); } });
        box.innerHTML = !longdo ? '<p class="panel-note">ตรวจสถานะบริการแผนที่ไม่ได้</p>'
            : ok ? `<p class="panel-note">ข้อมูลจาก Longdo Traffic อัปเดตทุก 2 นาที (ซูม 8 ขึ้นไป · ประเทศไทย)${longdo.expiresSoon ? ` · <b>key ของ Longdo จะหมดอายุในอีก ${num(longdo.daysLeft)} วัน (${esc(longdo.expires)})</b> — หลังจากนั้นชั้นนี้ปิดเอง ส่วนการค้นหาสถานที่ ที่อยู่ และเส้นทางสลับไปใช้ข้อมูลสำรอง` : longdo.expires ? ` · key ใช้ได้ถึง ${esc(longdo.expires)}` : ''}</p>`
            : `<p class="layer-error"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(longdo.message || 'ใช้ Longdo ไม่ได้ขณะนี้')} — ชั้นสีจราจรและความเร็วจริงปิดอยู่ · ค้นหาสถานที่และที่อยู่ใช้ OpenStreetMap · เส้นทางใช้ OSRM (ไม่รู้สภาพจราจร) · เหตุบนถนนยังแสดงตามปกติ</p>`;
        if (!ok && FL.traffic) setTraffic(false);
    }
    async function setTraffic(on) {
        if (on && (!longdo || !longdo.active)) await renderLongdo();
        if (on && !(longdo && longdo.active)) { on = false; A.toast('สีสภาพจราจรใช้ไม่ได้ขณะนี้ — ' + (longdo && longdo.message ? longdo.message : 'ตรวจสถานะบริการแผนที่ไม่ได้')); }
        FL.traffic = on;
        sync(['optTraffic', 'layerTraffic'], on);
        H.Map.setTrafficTiles(on);
    }

    /* ---------------- ไฟฟ้า: กำลังผลิตของระบบ + ประกาศดับไฟ ---------------- */
    function sparkSvg(d) {
        const pts = d.series, plan = d.planSeries || [];
        if (pts.length < 4) return '';
        const all = pts.map(p => p[1]).concat(plan.map(p => p[1])), lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
        const xy = list => list.map(p => `${(p[0] / 1440 * 240).toFixed(1)},${(52 - (p[1] - lo) / span * 46).toFixed(1)}`).join(' ');
        return `<figure class="lvl-spark pw-spark"><svg viewBox="0 0 240 56" preserveAspectRatio="none" aria-hidden="true">
            ${plan.length ? `<polyline points="${xy(plan)}" fill="none" stroke="#64748b" stroke-width="1.2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>` : ''}
            <polyline points="${xy(pts)}" fill="none" stroke="#facc15" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>
            <figcaption>เส้นทึบ = กำลังผลิตจริงของวันนี้ · เส้นประ = แผน · ${num(lo)}–${num(hi)} MW</figcaption></figure>`;
    }
    async function renderPower() {
        const box = $('powerSummary');
        if (!power) box.innerHTML = loadingHtml('กำลังโหลดกำลังผลิตไฟฟ้า…');
        try {
            const d = power = await H.loadPower();
            box.innerHTML = `<p class="layer-count"><strong>${num(d.mw)}</strong> MW ขณะนี้ (${esc(d.time)} น.) <small>${d.ofAllTime != null ? num(d.ofAllTime, 1) + '% ของค่าสูงสุดตลอดกาล' : ''}${d.vsPlan != null ? ` · ${d.vsPlan >= 0 ? 'สูง' : 'ต่ำ'}กว่าแผน ${num(Math.abs(d.vsPlan), 1)}%` : ''}${d.temp != null ? ' · ' + num(d.temp, 1) + ' °C' : ''}</small></p>
                ${sparkSvg(d)}
                <div class="facts"><div><small>สูงสุดของวันนี้</small><strong>${num(d.todayMax.mw)} MW · ${esc(d.todayMax.time)} น.</strong></div>
                    ${d.peakYear ? `<div><small>สูงสุดของปีนี้</small><strong>${num(d.peakYear.mw)} MW · ${esc(d.peakYear.date)}</strong></div>` : ''}
                    ${d.peakAllTime ? `<div><small>สูงสุดตลอดกาล</small><strong>${num(d.peakAllTime.mw)} MW · ${esc(d.peakAllTime.date)}</strong></div>` : ''}</div>
                <p class="panel-note">${esc(d.note)} · อัปเดต ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (!power) box.innerHTML = errorHtml('โหลดกำลังผลิตไฟฟ้าไม่ได้', 'retry-power');
        }
    }
    const outageStyle = it => ({ color: it.phase === 'now' ? '#ef4444' : it.phase === 'upcoming' ? '#f59e0b' : '#64748b', icon: 'fa-plug-circle-xmark', r: 4, strong: it.phase === 'now', rank: it.phase === 'now' ? 3 : it.phase === 'upcoming' ? 2 : 1, pinZoom: 11 });
    const outageWhen = it => `${H.fmtDateTime(it.start)} – ${H.fmtTime(it.end)} น.`;
    async function setOutages(on) {
        FL.outages = on;
        sync(['optOutages', 'layerOutages'], on);
        const box = $('outageSummary');
        if (!on) { H.Map.setPoi('outages', null); box.innerHTML = '<p class="panel-note">ประกาศดับไฟเพื่อปฏิบัติงานของการไฟฟ้านครหลวง (กรุงเทพฯ นนทบุรี สมุทรปราการ)</p>'; return; }
        if (!outages) box.innerHTML = loadingHtml('กำลังโหลดประกาศดับไฟ…');
        try {
            const d = outages = await H.loadOutages();
            if (!FL.outages) return;
            H.Map.setPoi('outages', d.items.filter(it => it.lat != null), { event: 'map:clickOutage', minPinZoom: 11, max: 60, style: outageStyle,
                attribution: 'ดับไฟ: <a href="https://www.mea.or.th/" target="_blank" rel="noopener">การไฟฟ้านครหลวง</a>' });
            const live = d.items.filter(it => it.phase !== 'ended');
            box.innerHTML = `<p class="layer-count"><strong>${num(d.byPhase.now)}</strong> จุดกำลังดับไฟ <small>กำลังจะถึง ${num(d.byPhase.upcoming)} · เพิ่งเสร็จ ${num(d.byPhase.ended)} · มีตำแหน่งบนแผนที่ ${num(d.located)} จาก ${num(d.count)}</small></p>
                ${live.length ? `<ul class="report-list">${live.slice(0, 15).map(it => `<li><button type="button" data-outage="${esc(it.id)}"><i class="lg-dot" style="--c:${outageStyle(it).color}"></i>
                    <span><b>${esc(it.area)}</b><small>${esc(it.province)} · ${esc(outageWhen(it))}${it.lat == null ? ' · ยังไม่มีตำแหน่ง' : ''}</small></span><time>${it.phase === 'now' ? 'ตอนนี้' : 'จะถึง'}</time></button></li>`).join('')}</ul>`
                    : '<p class="panel-note">ขณะนี้ไม่มีประกาศดับไฟที่กำลังดำเนินการหรือใกล้จะถึง</p>'}
                <p class="panel-note">${esc(d.note)} · <a href="${esc(d.peaUrl)}" target="_blank" rel="noopener noreferrer">ประกาศของการไฟฟ้าส่วนภูมิภาค</a> · อัปเดต ${H.fmtTime(d.fetchedAt)} น.</p>`;
        } catch (e) {
            if (FL.outages && !outages) box.innerHTML = errorHtml('โหลดประกาศดับไฟไม่ได้', 'retry-outages');
        }
    }
    const outagePopupHtml = it => `<div class="pop"><span class="wchip" style="--w:${outageStyle(it).color}">${it.phase === 'now' ? 'กำลังดับไฟ' : it.phase === 'upcoming' ? 'จะดับไฟ' : 'ดำเนินการแล้ว'}</span>
        <h3>${esc(it.area)}</h3><p class="pop-sub">${esc(it.province)} · ${esc(outageWhen(it))}</p>
        <p class="pop-sub">ดับไฟเพื่อปฏิบัติงานตามแผนของการไฟฟ้านครหลวง · หมุดประมาณจากชื่อซอย/ถนนในประกาศ · สัญญาณไฟจราจรในบริเวณอาจดับ</p>${nearCamButtons(it.lat, it.lng, 2)}</div>`;
    function showOutage(id) {
        const it = outages && outages.items.find(x => x.id === id);
        if (!it || it.lat == null) { if (it) A.toast('ประกาศนี้ยังหาตำแหน่งบนแผนที่ไม่ได้'); return; }
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 15));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], outagePopupHtml(it)), 350);
    }

    /** เฝ้าเหตุการณ์เบื้องหลัง: ป้ายตัวเลขบนแถบหัวข้อ · ส่งรอบใหม่ให้ระบบแจ้งเตือน (alerts.js) · วาดใหม่ถ้าเปิดชั้นข้อมูลอยู่ */
    let watched = false;
    async function watch() {
        if (document.hidden) return;
        H.forget('events');
        let d;
        try { d = await H.loadEvents(); } catch (e) { return; }
        data = d;
        $('badgeEvents').textContent = d.byLevel.high ? String(d.byLevel.high) : '';
        // การแจ้งเตือนเหตุใหม่อยู่ที่ features/alerts.js (การ์ดเด้ง · เสียง · แจ้งเตือนบนเครื่อง · ติดตาม) — ส่งรอบใหม่ไปให้
        H.emit('events:update', d);
        watched = true;
        if (FL.events || body.dataset.topic === 'events') render();
    }

    A.layer('events', { get: () => !!FL.events, set: on => setEvents(on) });
    A.layer('outages', { get: () => !!FL.outages, set: on => setOutages(on) });
    A.layer('traffic', { get: () => !!FL.traffic, set: on => setTraffic(on) });
    A.onTopic('events', () => { if (!FL.events) setEvents(true).then(A.refreshLayerUi); else refresh(); renderPower(); renderLongdo(); });
    A.onClick('event', showEvent);
    Object.assign(A, { showEventItem });
    A.onClick('outage', showOutage);
    A.onAction('retry-events', refresh);
    A.onAction('event-emergency', btn => showEmergency(btn));
    A.onAction('event-cascade', btn => showCascade(btn));
    A.onAction('cascade-replay', async btn => { const d = await H.loadCascade(btn.dataset.ev).catch(() => null); if (d) H.Map.setCascade(d.segments); });
    A.onAction('cascade-clear', () => { H.Map.setCascade(null); cascadeShown = null; });
    A.onEscape(() => { if (!cascadeShown) return false; H.Map.setCascade(null); cascadeShown = null; return true; });
    A.onAction('retry-power', renderPower);
    A.onAction('retry-outages', () => setOutages(true));
    A.onInit(() => {
        for (const id of ['optEvents', 'layerEvents']) $(id).addEventListener('change', e => setEvents(e.target.checked));
        for (const id of ['optOutages', 'layerOutages']) $(id).addEventListener('change', e => setOutages(e.target.checked));
        for (const id of ['optTraffic', 'layerTraffic']) $(id).addEventListener('change', e => Promise.resolve(setTraffic(e.target.checked)).then(A.refreshLayerUi));
        sync(['optTraffic', 'layerTraffic'], false);
        $('eventCats').addEventListener('click', e => { const b = e.target.closest('[data-ec]'); if (b) { FL.eventCat = b.dataset.ec; render(); } });
        sync(['optEvents', 'layerEvents'], false);
        setOutages(false);
        H.on('map:clickEvent', it => H.Map.popup([it.lat, it.lng], popupHtml(it)));
        H.on('map:clickImpactRoad', info => H.Map.popup(info.latlng, roadPopupHtml(info)));
        document.addEventListener('visibilitychange', () => { if (!document.hidden && watched) watch(); });
        H.on('map:clickOutage', it => H.Map.popup([it.lat, it.lng], outagePopupHtml(it)));
    });
    // กำลังผลิตไฟฟ้า: อัปเดตทุก 2 นาทีขณะเปิดหัวข้อนี้
    A.onStart(() => {
        setInterval(() => { if (!document.hidden && body.dataset.topic === 'events' && body.classList.contains('drawer-open')) renderPower(); }, 120000);
        // เหตุการณ์: ตรวจครั้งแรกหลังหน้าเว็บนิ่ง แล้วทุก 5 นาที
        setTimeout(watch, 12000);
        setInterval(watch, 5 * 60000);
    });
})();
