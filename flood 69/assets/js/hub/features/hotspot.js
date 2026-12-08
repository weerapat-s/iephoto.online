/**
 * Camera Hub — จุดรวมเหตุ (ช่องหกเหลี่ยม): รวมจุดจากหลายชั้นเป็นช่องหกเหลี่ยมขนาดคงที่บนจอ เพื่อดูว่าบริเวณไหนมีเหตุหนาแน่นเมื่อซูมออก
 *
 * ชั้นข้อมูล hexes · การ์ดในแผง "เหตุการณ์" (สวิตช์ ตัวเลือกแหล่ง และ 5 บริเวณที่หนาแน่นที่สุดทั่วประเทศ)
 * น้ำหนักต่อจุด (ปรับตามความใหม่: ≤ 3 ชม. ×1 · ≤ 24 ชม. ×0.7 · เก่ากว่า ×0.4)
 *   เหตุการณ์จากข่าว (AI)  1 + 2 × ความน่าจะเป็น (จบแล้ว ×0.4)
 *   เหตุบนถนน            1.2 (เจ้าหน้าที่รายงาน 1.5)
 *   รายงานระดับน้ำ         1 (≥ 50 ซม. 1.5) · รายงานว่าน้ำลดแล้วไม่นับ
 *   ข่าว                  0.4 (ระดับเขต/อำเภอ) – 0.6 (ระบุสถานที่) · ข่าว/เหตุการณ์ที่รู้แค่จังหวัดไม่นับ (ตำแหน่งเป็นกลางจังหวัด)
 *   เรื่องร้องเรียน Traffy   0.4 (ปิดไว้ตั้งต้น — มีเฉพาะ กทม. และจำนวนมาก)
 * คะแนนบอกความหนาแน่นของรายงาน ไม่ใช่ความรุนแรงจริงของเหตุ
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, toast, isMobile, setSnap, FL } = A;

    // ตำแหน่งระดับจังหวัด/ประเทศ = จุดกลางจังหวัด ไม่ใช่ที่เกิดเหตุ — ไม่นำมารวม (จะกลายเป็นจุดร้อนปลอมที่กลางจังหวัด)
    const COARSE = new Set(['province', 'country']);
    const SRC = {
        events:    { th: 'เหตุการณ์ (AI)', color: '#f97316', icon: 'fa-person-circle-exclamation', load: () => H.loadEvents(), skip: it => COARSE.has(it.precision),
            w: it => (1 + 2 * Math.min(1, (it.prob || 30) / 100)) * (it.phase === 'ended' ? 0.4 : 1), text: it => it.title, place: it => it.province },
        incidents: { th: 'เหตุบนถนน', color: '#ef4444', icon: 'fa-car-burst', load: () => H.loadIncidents(),
            w: it => (it.official ? 1.5 : 1.2), text: it => it.title + (it.place ? ' — ' + it.place : '') },
        crowd:     { th: 'รายงานระดับน้ำ', color: '#2dd4bf', icon: 'fa-users', load: () => H.loadCrowd(),
            skip: it => it.cleared, w: it => ((it.cm || 0) >= 50 ? 1.5 : 1), text: it => it.text || it.place || 'รายงานระดับน้ำ', place: it => it.place },
        news:      { th: 'ข่าว', color: '#fb7185', icon: 'fa-newspaper', load: () => H.loadNews(), skip: it => COARSE.has(it.level),
            w: it => (it.level === 'district' ? 0.4 : 0.6), text: it => it.title, place: it => it.place },
        traffy:    { th: 'ร้องเรียน Traffy', color: '#f59e0b', icon: 'fa-bullhorn', load: () => H.loadTraffy(24),
            w: () => 0.4, text: it => it.desc || it.addr || 'เรื่องร้องเรียน', place: it => it.district }
    };
    const ALL = Object.keys(SRC), DEF = ['events', 'incidents', 'crowd', 'news'];
    FL.hexSrc = new Set((H.store.get('hexSrc', DEF) || DEF).filter(k => SRC[k]));
    if (!FL.hexSrc.size) FL.hexSrc = new Set(DEF);
    const counts = {};
    let points = [], openCell = null;

    const recency = t => { const age = Date.now() - Date.parse(t); return !(age >= 0) || age <= 3 * 3600000 ? 1 : age <= 24 * 3600000 ? 0.7 : 0.4; };

    async function collect() {
        const keys = [...FL.hexSrc];
        const got = await Promise.all(keys.map(k => SRC[k].load().then(d => H.Time.clip(d), () => null)));
        const out = [];
        got.forEach((d, i) => {
            const k = keys[i], s = SRC[k];
            if (!d) { counts[k] = null; return; }
            let n = 0;
            for (const it of d.items || []) {
                if (!H.hasLL(it) || (s.skip && s.skip(it))) continue;
                n++;
                out.push({ lat: it.lat, lng: it.lng, src: k, t: it.t, text: String(s.text(it) || ''), place: s.place ? String(s.place(it) || '').trim() : '', w: s.w(it) * recency(it.t) });
            }
            counts[k] = n;
        });
        return { out, failed: keys.filter(k => counts[k] === null) };
    }

    async function setHexes(on) {
        FL.hexes = on;
        sync(['optHexes', 'layerHexes'], on);
        const box = $('hexSummary');
        if (!on) { H.Map.setHexes(null); points = []; box.innerHTML = '<p class="panel-note">รวมเหตุการณ์จากข่าว (AI) เหตุบนถนน รายงานระดับน้ำ และข่าว เป็นช่องหกเหลี่ยม — สีเข้ม = เหตุหนาแน่นและใหม่ · ซูมเข้าใกล้จะเห็นเป็นหมุดรายจุดแทน</p>'; return; }
        if (!points.length) box.innerHTML = loadingHtml('กำลังรวมจุดจากชั้นต่าง ๆ…');
        try {
            const { out, failed } = await collect();
            if (!FL.hexes) return;
            points = out;
            H.Map.setHexes(points, { event: 'map:clickHex', maxZoom: 13, floor: 5 });
            A.renderSubs('hexes');
            renderSummary(failed);
        } catch (e) {
            if (FL.hexes) box.innerHTML = errorHtml('รวมจุดเหตุไม่สำเร็จ', 'retry-hexes');
        }
    }

    /** 5 บริเวณที่หนาแน่นที่สุดทั่วประเทศ — จัดช่องที่ซูม 9 (รัศมีราว 10 กม.) ไม่ขึ้นกับซูมที่ผู้ใช้ดูอยู่ */
    function renderSummary(failed = []) {
        const box = $('hexSummary');
        const cells = H.Map.hexBin(points, 9, 34).sort((a, b) => b.score - a.score).slice(0, 5);
        box.innerHTML = `<p class="layer-count"><strong>${num(points.length)}</strong> จุดจาก ${[...FL.hexSrc].filter(k => counts[k] != null).length} แหล่ง</p>
            ${cells.length ? `<h3 class="list-title sub">บริเวณที่มีเหตุหนาแน่นที่สุด</h3>
            <ul class="report-list">${cells.map((c, i) => `<li><button type="button" data-hexgo="${i}">
                <span class="hex-rank">${i + 1}</span>
                <span><b>${esc(cellPlace(c))}</b><small>${srcBreakdown(c).map(([k, n]) => `${esc(SRC[k].th)} ${num(n)}`).join(' · ')}</small></span>
                <time>${num(c.items.length)} จุด</time></button></li>`).join('')}</ul>` : '<p class="layer-empty">ไม่มีจุดเหตุในช่วงเวลาที่เลือก</p>'}
            ${failed.length ? `<p class="panel-note">โหลดไม่ได้: ${failed.map(k => esc(SRC[k].th)).join(' · ')}</p>` : ''}
            <p class="panel-note">คะแนนของช่อง = ผลรวมน้ำหนักของจุด (เหตุการณ์ AI 1–3 ตามความน่าจะเป็น · เหตุบนถนน 1.2–1.5 · รายงานระดับน้ำ 1–1.5 · ข่าว 0.4–0.6 · Traffy 0.4) ลดลงตามอายุของรายงาน — บอกความหนาแน่นของรายงาน ไม่ใช่ความรุนแรงจริง · ข่าวและเหตุการณ์ที่ระบุได้แค่ระดับจังหวัดไม่นำมารวม (ตำแหน่งเป็นกลางจังหวัด)</p>`;
        box._cells = cells;
    }
    const srcBreakdown = c => Object.entries(c.items.reduce((m, p) => { m[p.src] = (m[p.src] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
    /** ชื่อบริเวณ: ชื่อพื้นที่ที่ต้นทางระบุบ่อยที่สุดในช่อง (ชื่อกว้าง ๆ อย่าง "กทม." นับน้อยกว่า) — ไม่เรียกบริการภายนอก */
    const GENERIC = /^(กทม\.?|กรุงเทพ(มหานคร|ฯ)?|ตำแหน่งที่.*)$/;
    function cellPlace(c) {
        const tally = {};
        for (const p of c.items) if (p.place) tally[p.place] = (tally[p.place] || 0) + (GENERIC.test(p.place) ? 0.3 : 1);
        const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
        return best ? best[0] : `ใกล้ ${c.lat.toFixed(2)}, ${c.lng.toFixed(2)}`;
    }

    function cellPopup(c) {
        const top = c.items.slice().sort((a, b) => b.w - a.w).slice(0, 5);
        return `<div class="pop"><span class="wchip" style="--w:#f97316">จุดรวมเหตุ</span>
            <h3>${num(c.items.length)} จุดในช่องนี้</h3>
            <p class="pop-sub" data-hexaddr>คะแนน ${num(c.score, 1)}</p>
            <div class="hex-src">${srcBreakdown(c).map(([k, n]) => `<span style="--c:${SRC[k].color}">${H.icon(SRC[k].icon)} ${esc(SRC[k].th)} <b>${num(n)}</b></span>`).join('')}</div>
            <ul class="hex-items">${top.map(p => `<li><span style="--c:${SRC[p.src].color}">${H.icon(SRC[p.src].icon)}</span><span>${esc(p.text.slice(0, 90))}${p.text.length > 90 ? '…' : ''}</span>${p.t ? `<time>${H.fmtAge(Date.now() - Date.parse(p.t)).replace('ที่แล้ว', '')}</time>` : ''}</li>`).join('')}</ul>
            <p class="pop-sub">ความหนาแน่นของรายงาน ไม่ใช่ความรุนแรงจริง · เปิดชั้นของแต่ละแหล่งแล้วซูมเข้าเพื่อดูรายจุด</p>
            <button type="button" class="btn btn-sm" data-goto="${c.lat.toFixed(5)},${c.lng.toFixed(5)}"><i class="fa-solid fa-magnifying-glass-plus"></i> ซูมเข้า</button></div>`;
    }
    function showCell(c) {
        openCell = c;
        H.Map.popup([c.lat, c.lng], cellPopup(c));
        // ชื่อที่อยู่ของกลางช่อง (Longdo หรือ OpenStreetMap ตามสถานะของ key) — โหลดไม่ได้ก็แสดงคะแนนอย่างเดียว
        H.loadAddress(c.lat, c.lng).then(a => {
            const el = document.querySelector('.leaflet-popup [data-hexaddr]');
            if (el && openCell === c && a && a.label) el.textContent = a.label + ' · คะแนน ' + num(c.score, 1);
        }, () => {});
    }

    A.layer('hexes', { get: () => !!FL.hexes, set: on => setHexes(on) });
    A.onAction('retry-hexes', () => setHexes(true));
    A.onClick('hexgo', (i) => {
        const c = ($('hexSummary')._cells || [])[+i];
        if (!c) return;
        H.Map.focus([c.lat, c.lng], 10);
        if (isMobile()) setSnap('peek');
        setTimeout(() => showCell(c), 400);
    });
    A.onInit(() => {
        ['optHexes', 'layerHexes'].forEach(id => $(id).addEventListener('change', e => {
            Promise.resolve(setHexes(e.target.checked)).then(A.refreshLayerUi);
            if (e.target.checked) toast('จุดรวมเหตุ: สีเข้ม = รายงานหนาแน่นและใหม่ · แตะช่องเพื่อดูว่ามีอะไรบ้าง');
        }));
        A.sub('hexes', {
            items: () => ALL.map(k => ({ v: k, th: SRC[k].th, color: SRC[k].color, icon: SRC[k].icon, n: FL.hexSrc.has(k) ? counts[k] : null })),
            get: () => FL.hexSrc,
            apply: set => { FL.hexSrc = set; H.store.set('hexSrc', [...set]); if (FL.hexes) setHexes(true); }
        });
        H.on('map:clickHex', showCell);   // ช่วงเวลาที่แสดงเปลี่ยน → timeline.js เรียก set(true) ของชั้นนี้ใหม่ (อยู่ใน TIMED)
    });
})();
