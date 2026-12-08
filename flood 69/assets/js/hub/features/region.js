/**
 * Camera Hub — ภูมิภาคลุ่มน้ำโขง (CLMTV: กัมพูชา ลาว เมียนมา ไทย เวียดนาม) จาก api/region.php
 *
 * ชั้นข้อมูล: mekong (ระดับน้ำแม่น้ำโขงสายหลัก + พยากรณ์ของ MRC) · plants (โรงไฟฟ้า) · grid (สายส่งแรงสูง) · regdams (เขื่อน/โรงผลิตน้ำประปา)
 *            checkpoints (มูลค่าการค้ารายด่าน/รายจังหวัดจากชุดข้อมูลเปิดของจังหวัดชายแดน)
 *            borders (ด่านพรมแดน) · corridors (ระเบียงเศรษฐกิจตามทางหลวงเอเชีย) · nightlights (แสงไฟกลางคืนและช่องที่ผิดปกติ)
 * แผง "ภูมิภาค": สรุปของแต่ละชั้น การค้าชายแดน/การค้าระหว่างประเทศรายเดือน และการ์ด "สิ่งที่ควรดูตอนนี้" ที่เชื่อมข้ามชั้น
 * (สถานีน้ำที่ใกล้ระดับเตือนกับสิ่งปลูกสร้างรอบข้าง การค้าที่เปลี่ยนมาก ช่องที่แสงลด)
 *
 * หลักการวาด: จุดหลายพันจุดแสดงตามระดับซูม (โรงใหญ่ก่อน) · สายส่งทั้งชั้นแรงดันเป็นวัตถุเดียวบนผ้าใบร่วม
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, isMobile, setSnap, LAYERS, FL } = A;

    const CC = { KH: 'กัมพูชา', LA: 'ลาว', MM: 'เมียนมา', TH: 'ไทย', VN: 'เวียดนาม', CN: 'จีน', MY: 'มาเลเซีย', ALL: 'รวม' };
    const MK = {
        flood: { th: 'ถึงระดับท่วม', color: '#ef4444' }, alarm: { th: 'ถึงระดับเตือน', color: '#f97316' }, near: { th: 'ใกล้ระดับเตือน', color: '#facc15' },
        normal: { th: 'ปกติ', color: '#38bdf8' }, none: { th: 'ไม่มีค่า', color: '#64748b' }
    };
    const SRC = {
        hydro: ['พลังน้ำ', '#38bdf8', 'fa-water'], solar: ['แสงอาทิตย์', '#facc15', 'fa-solar-panel'], wind: ['ลม', '#5eead4', 'fa-wind'],
        coal: ['ถ่านหิน', '#a8a29e', 'fa-industry'], gas: ['ก๊าซธรรมชาติ', '#fb923c', 'fa-fire-flame-simple'], oil: ['น้ำมัน', '#b45309', 'fa-oil-can'],
        bio: ['ชีวมวล · ขยะ', '#84cc16', 'fa-leaf'], nuclear: ['นิวเคลียร์', '#e879f9', 'fa-atom'], geo: ['ความร้อนใต้พิภพ', '#fb7185', 'fa-temperature-high'],
        other: ['ไม่ระบุเชื้อเพลิง', '#cbd5e1', 'fa-bolt']
    };
    const KV = { 5: ['400–500 kV', '#f43f5e', 2.4, 0], 2: ['200–399 kV', '#f59e0b', 1.7, 0], 1: ['100–199 kV', '#a78bfa', 1, 8] };
    const CORRIDOR_COLORS = ['#22d3ee', '#f472b6', '#a3e635', '#fbbf24', '#c084fc', '#fb7185', '#34d399'];
    const NIGHT = { drop: ['แสงลดผิดปกติ', '#ef4444'], unstable: ['แสงไม่นิ่ง', '#f59e0b'], darkNear: ['ชุมชนที่ไม่เห็นแสง ใกล้สายส่ง', '#a78bfa'], darkFar: ['ชุมชนที่ไม่เห็นแสง ไกลสายส่ง', '#64748b'] };
    const BOUNDS = [[5.6, 92.2], [28.4, 109.6]];
    const NEAR_KM = 40;

    const NB = { LA: '#38bdf8', KH: '#f472b6', MM: '#facc15', MY: '#34d399', CN: '#f87171', VN: '#c084fc' };
    const data = { mekong: null, infra: null, lines: null, corridors: null, profiles: null, night: null, trade: null, checkpoints: null, fires: null, aq: null };
    let openCode = null;

    const monthTh = p => { const [y, m] = p.split('-').map(Number); return ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][m - 1] + ' ' + (y + 543); };
    const dayTh = d => new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' });
    const signed = (v, dp = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), dp);
    const unflat = (arr, from = 0) => { const pts = []; for (let i = from; i + 1 < arr.length; i += 2) pts.push([arr[i], arr[i + 1]]); return pts; };
    const sparkPath = (values, w, h, lo, hi) => values.map((v, i) => `${(values.length > 1 ? i / (values.length - 1) * w : 0).toFixed(1)},${(h - 2 - (v - lo) / ((hi - lo) || 1) * (h - 4)).toFixed(1)}`).join(' ');

    /* =====================================================================
     * แม่น้ำโขงสายหลัก
     * ===================================================================== */
    const mekongStyle = it => ({ color: MK[it.status].color, icon: 'fa-water', r: it.status === 'normal' || it.status === 'none' ? 5 : 7, opacity: it.status === 'none' ? 0.5 : 0.95,
        strong: it.status === 'flood' || it.status === 'alarm', rank: (it.hazard || 0) * 100 + (it.status === 'near' ? 50 : 0) + (30 - it.order) / 100, pinZoom: 6 });

    function renderMekong() {
        const d = data.mekong, box = $('mekongSummary');
        if (!d) return;
        const high = d.byStatus.flood + d.byStatus.alarm;
        $('badgeRegion').textContent = high ? String(high) : '';
        const trend = it => it.change == null || Math.abs(it.change) < 0.03 ? '' : (it.change > 0 ? ' ▲' : ' ▼') + num(Math.abs(it.change), 2);
        box.innerHTML = `<p class="layer-count"><strong>${num(high)}</strong> สถานีถึงระดับเตือนหรือระดับท่วม <small>ใกล้ระดับเตือน ${num(d.byStatus.near)} · ปกติ ${num(d.byStatus.normal)} · จาก ${num(d.count)} สถานี (ต้นน้ำ → ปลายน้ำ)</small></p>
            <ul class="report-list rg-rows">${d.items.map(it => `<li><button type="button" data-mekong="${esc(it.code)}"><i class="lg-dot" style="--c:${MK[it.status].color}"></i>
                <span><b>${esc(it.name)}</b><small>${esc(CC[it.country] || it.country)}${it.river && it.river !== 'โขง' ? ' · ' + esc(it.river) : ''}${it.toAlarm != null ? ' · ' + (it.toAlarm > 0 ? 'อีก ' + num(it.toAlarm, 2) + ' ม. ถึงระดับเตือน' : 'เกินระดับเตือน ' + num(-it.toAlarm, 2) + ' ม.') : ''}</small></span>
                <time>${it.level != null ? num(it.level, 2) + ' ม.' + trend(it) : '–'}</time></button></li>`).join('')}</ul>
            <p class="panel-note">${esc(d.note)} · วัดเมื่อ ${d.latest ? dayTh(d.latest) + ' 07:00 น.' : '–'}${d.stale ? ' (ข้อมูลเดิม)' : ''} · <a href="${esc(d.creditUrl)}" target="_blank" rel="noopener noreferrer">MRC</a></p>`;
    }
    async function loadMekong() {
        if (!data.mekong) $('mekongSummary').innerHTML = loadingHtml('กำลังโหลดระดับน้ำแม่น้ำโขง…');
        try { data.mekong = await H.loadMekong(); renderMekong(); renderCross(); return data.mekong; }
        catch (e) { if (!data.mekong) $('mekongSummary').innerHTML = errorHtml('โหลดระดับน้ำแม่น้ำโขงไม่ได้', 'retry-mekong'); return null; }
    }
    async function setMekong(on) {
        FL.mekong = on;
        sync(['optMekong', 'layerMekong'], on);
        if (!on) { H.Map.setPoi('mekong', null); return; }
        const d = await loadMekong();
        if (!d || !FL.mekong) return;
        H.Map.setPoi('mekong', d.items, { event: 'map:clickMekong', minPinZoom: 6, max: 30, style: mekongStyle,
            attribution: 'แม่น้ำโขง: <a href="https://ffw.mrcmekong.org/" target="_blank" rel="noopener">MRC</a>' });
    }
    function mekongPopup(it) {
        const s = MK[it.status];
        const all = [...it.obs, ...it.forecast].map(p => p.v);
        let bar = '', spark = '';
        if (it.level != null && it.alarm != null && it.flood != null) {
            const lo = Math.min(it.level, it.avg != null ? it.avg : it.level, ...all) - (it.flood - it.alarm) * 0.6, hi = it.flood + (it.flood - lo) * 0.06;
            const pct = v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)).toFixed(1);
            bar = `<div class="lvl-bar" style="--p:${pct(it.level)}%;--c:${s.color}" role="img" aria-label="ระดับน้ำ ${num(it.level, 2)} เมตร เทียบระดับเตือน ${num(it.alarm, 2)} และระดับท่วม ${num(it.flood, 2)}">
                <span></span><i style="left:${pct(it.alarm)}%;--c:${MK.alarm.color}" title="ระดับเตือน ${num(it.alarm, 2)} ม."></i><i style="left:${pct(it.flood)}%;--c:${MK.flood.color}" title="ระดับท่วม ${num(it.flood, 2)} ม."></i>
                ${it.avg != null ? `<em style="left:${pct(it.avg)}%" title="ค่าเฉลี่ยของวันนี้ ${num(it.avg, 2)} ม."></em>` : ''}</div>`;
        }
        if (all.length >= 4) {
            const lo = Math.min(...all), hi = Math.max(...all), n = all.length, w = 200;
            const xy = sparkPath(all, w, 40, lo, hi).split(' ');
            const cut = it.obs.length;
            spark = `<figure class="lvl-spark"><svg viewBox="0 0 ${w} 40" preserveAspectRatio="none" aria-hidden="true">
                <polyline points="${xy.slice(0, cut).join(' ')}" fill="none" stroke="${s.color}" stroke-width="1.8" vector-effect="non-scaling-stroke"/>
                ${it.forecast.length ? `<polyline points="${xy.slice(cut - 1).join(' ')}" fill="none" stroke="${s.color}" stroke-width="1.6" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>` : ''}</svg>
                <figcaption>${dayTh(it.obs[0].d)} – ${dayTh((it.forecast[it.forecast.length - 1] || it.obs[n - 1]).d)} · เส้นทึบ = วัดจริง${it.forecast.length ? ' · เส้นประ = พยากรณ์ของ MRC' : ''} · ต่ำสุด ${num(lo, 2)} สูงสุด ${num(hi, 2)} ม.</figcaption></figure>`;
        }
        return `<div class="pop"><span class="wchip" style="--w:${s.color}">${esc(s.th)}</span>
            <h3>${esc(it.name)} <small>${esc(it.nameEn)}</small></h3><p class="pop-sub">${esc(CC[it.country] || it.country)} · แม่น้ำ${esc(it.river)} · สถานีที่ ${it.order} จากต้นน้ำ</p>
            ${bar}
            <div class="facts"><div><small>ระดับน้ำ${it.date ? ' ' + dayTh(it.date) : ''}</small><strong>${it.level != null ? num(it.level, 2) + ' ม.' : '–'}</strong></div>
                <div><small>${it.toAlarm != null && it.toAlarm < 0 ? 'เกินระดับเตือน' : 'ถึงระดับเตือนอีก'}</small><strong>${it.toAlarm != null ? num(Math.abs(it.toAlarm), 2) + ' ม.' : '–'}</strong></div>
                <div><small>ระดับเตือน / ท่วม</small><strong>${it.alarm != null ? num(it.alarm, 2) : '–'} / ${it.flood != null ? num(it.flood, 2) : '–'} ม.</strong></div>
                <div><small>เทียบค่าเฉลี่ยของวันนี้</small><strong>${it.vsAvg != null ? signed(it.vsAvg) + ' ม.' : '–'}</strong></div>
                <div><small>เปลี่ยนจากวันก่อน</small><strong>${it.change != null ? signed(it.change) + ' ม.' : '–'}</strong></div>
                <div><small>พยากรณ์สูงสุด 5 วัน</small><strong>${it.peak ? num(it.peak.v, 2) + ' ม. (' + dayTh(it.peak.d) + ')' : '–'}</strong></div></div>
            ${spark}
            ${nearbyHtml(it)}
            <p class="pop-sub">${it.datum === 'msl' ? 'หน่วยเมตรเหนือระดับน้ำทะเล' : 'หน่วยเมตรเทียบศูนย์เสาวัดของสถานี'} วัดเวลา 07:00 น. · ไม่ใช่ประกาศเตือนภัยทางการ</p>
            <a class="pop-link" href="${esc(it.sourceUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> เปิดสถานีนี้ที่เว็บของ MRC</a></div>`;
    }
    function showStation(code) {
        const it = data.mekong && data.mekong.items.find(x => x.code === code);
        if (!it) return;
        if (!LAYERS.mekong.get()) Promise.resolve(LAYERS.mekong.set(true)).then(A.refreshLayerUi);
        openCode = code;
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 8));
        if (isMobile()) setSnap('peek');
        setTimeout(() => { if (openCode === code) H.Map.popup([it.lat, it.lng], mekongPopup(it)); }, 350);
    }

    /* =====================================================================
     * โครงสร้างพื้นฐาน (โรงไฟฟ้า เขื่อน โรงผลิตน้ำ ด่าน) และสายส่ง
     * ===================================================================== */
    const plantStyle = it => {
        const mw = it.mw || 0, s = SRC[it.src] || SRC.other;
        return { color: s[1], icon: s[2], r: mw >= 1000 ? 7 : mw >= 300 ? 6 : mw >= 50 ? 4.5 : 3.5, opacity: 0.9, strong: mw >= 1000,
            rank: mw, minZoom: mw >= 500 ? 0 : mw >= 100 ? 6 : mw >= 20 ? 7.5 : 9, pinZoom: mw >= 500 ? 8 : 10 };
    };
    const INFRA_KIND = {
        dam: { th: 'เขื่อน', color: '#60a5fa', icon: 'fa-bridge-water', minZoom: 7 }, water: { th: 'โรงผลิตน้ำประปา', color: '#2dd4bf', icon: 'fa-faucet-drip', minZoom: 8 },
        border: { th: 'ด่านพรมแดน', color: '#f472b6', icon: 'fa-road-barrier', minZoom: 0 }
    };
    const kindStyle = it => { const k = INFRA_KIND[it.k]; return { color: k.color, icon: k.icon, r: 4, opacity: 0.9, rank: 1, minZoom: k.minZoom, pinZoom: 9 }; };
    const OSM_ATTR = 'โครงสร้างพื้นฐาน: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

    async function loadInfra() {
        try { data.infra = await H.loadRegionInfra(); renderEnergy(); renderCross(); A.renderSubs('plants'); A.renderSubs('regdams'); return data.infra; }
        catch (e) { if (!data.infra) $('energySummary').innerHTML = errorHtml('โหลดโครงสร้างพื้นฐานไม่ได้', 'retry-infra'); return null; }
    }
    /** pick(it) = เงื่อนไขเพิ่มจากตัวเลือกย่อย (เชื้อเพลิง/ประเภท) */
    function infraLayer(flag, ids, poiKey, kinds, style, pick = () => true) {
        return async on => {
            FL[flag] = on;
            sync(ids, on);
            if (!on) { H.Map.setPoi(poiKey, null); return; }
            const d = data.infra || await loadInfra();
            if (!d || !FL[flag]) return;
            H.Map.setPoi(poiKey, d.items.filter(it => kinds.includes(it.k) && pick(it)), { event: 'map:clickRegionInfra', minPinZoom: 9, max: 50, viewOnly: true, style, attribution: OSM_ATTR });
        };
    }
    // ตัวเลือกย่อย (จำไว้ในเครื่อง): เชื้อเพลิงของโรงไฟฟ้า · ประเภทเขื่อน/โรงผลิตน้ำ · ระดับแรงดันสายส่ง
    const storedSet = (key, all) => { const v = (H.store.get(key, all) || all).filter(x => all.includes(x)); return new Set(v.length ? v : all); };
    const srcOf = it => (SRC[it.src] ? it.src : 'other');
    FL.rgPlantSrc = storedSet('rgPlantSrc', Object.keys(SRC));
    FL.rgDamKinds = storedSet('rgDamKinds', ['dam', 'water']);
    FL.rgKv = storedSet('rgKv', ['5', '2', '1']);
    const setPlants = infraLayer('rgPlants', ['optPlants', 'layerPlants'], 'rgplants', ['plant'], plantStyle, it => FL.rgPlantSrc.has(srcOf(it)));
    const setRegDams = infraLayer('rgDams', ['optRegDams', 'layerRegDams'], 'rgdams', ['dam', 'water'], kindStyle, it => FL.rgDamKinds.has(it.k));
    const setBorders = infraLayer('rgBorders', ['optBorders', 'layerBorders'], 'rgborders', ['border'], kindStyle);

    function infraPopup(it) {
        const isPlant = it.k === 'plant', s = isPlant ? (SRC[it.src] || SRC.other) : null, k = INFRA_KIND[it.k];
        return `<div class="pop"><span class="wchip" style="--w:${isPlant ? s[1] : k.color}">${isPlant ? 'โรงไฟฟ้า · ' + esc(s[0]) : esc(k.th)}</span>
            <h3>${esc(it.name || (isPlant ? 'โรงไฟฟ้า (ไม่มีชื่อใน OSM)' : k.th))}</h3>
            <p class="pop-sub">${esc(CC[it.c] || it.c)}${it.local ? ' · ' + esc(it.local) : ''}</p>
            ${isPlant ? `<div class="facts"><div><small>กำลังผลิตติดตั้ง</small><strong>${it.mw != null ? num(it.mw, it.mw < 10 ? 2 : 0) + ' MW' : 'ไม่ระบุ'}</strong></div>
                <div><small>เชื้อเพลิง</small><strong>${esc(s[0])}</strong></div>${it.op ? `<div><small>ผู้ดำเนินการ</small><strong>${esc(it.op)}</strong></div>` : ''}</div>` : ''}
            <p class="pop-sub">ตำแหน่งและคุณสมบัติตามที่บันทึกใน OpenStreetMap — อาจไม่ครบหรือไม่เป็นปัจจุบัน</p>
            <a class="pop-link" href="https://www.openstreetmap.org/${esc(it.id)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> ดูใน OpenStreetMap</a></div>`;
    }

    async function setGrid(on) {
        FL.rgGrid = on;
        sync(['optGrid', 'layerGrid'], on);
        if (!on) { H.Map.setLineGroups('rggrid', null); return; }
        try {
            const d = data.lines = data.lines || await H.loadRegionLines();
            if (!FL.rgGrid) return;
            const byCls = { 5: [], 2: [], 1: [] };
            for (const c of Object.values(d.countries)) for (const l of c.lines) if (byCls[l[0]]) byCls[l[0]].push(unflat(l, 1));
            H.Map.setLineGroups('rggrid', [1, 2, 5].filter(cls => FL.rgKv.has(String(cls))).map(cls => ({ lines: byCls[cls], color: KV[cls][1], weight: KV[cls][2], opacity: cls === 1 ? 0.7 : 0.85,
                minZoom: KV[cls][3] + (KV[cls][3] && H.PERF.light ? 1 : 0), event: 'map:clickGrid', data: cls })),
                'สายส่ง: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>');
            renderEnergy();
        } catch (e) {
            if (FL.rgGrid) { sync(['optGrid', 'layerGrid'], false); FL.rgGrid = false; A.toast('โหลดสายส่งไม่ได้ — ลองใหม่อีกครั้ง'); }
        }
    }

    function renderEnergy() {
        const d = data.infra, box = $('energySummary');
        if (!d) return;
        const rows = Object.keys(d.countries).map(cc => {
            const mw = d.mwBySource[cc] || {}, total = Object.values(mw).reduce((a, b) => a + b, 0);
            const top = Object.entries(mw).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `<i class="lg-dot" style="--c:${(SRC[k] || SRC.other)[1]}" title="${esc((SRC[k] || SRC.other)[0])} ${num(v)} MW"></i>`).join('');
            const lines = data.lines && data.lines.countries[cc] ? data.lines.countries[cc].lines.length : null;
            return `<tr><th scope="row">${esc(d.countries[cc])}</th><td>${num((d.byKind.plant || {})[cc] || 0)}</td><td>${num(total)}</td><td class="rg-dots">${top}</td><td>${lines != null ? num(lines) : '–'}</td></tr>`;
        }).join('');
        const used = Object.keys(SRC).filter(k => d.items.some(it => it.k === 'plant' && it.src === k));
        box.innerHTML = `<div class="rg-scroll"><table class="rg-table"><thead><tr><th scope="col">ประเทศ</th><th scope="col">โรงไฟฟ้า</th><th scope="col">MW ที่ระบุ</th><th scope="col">เชื้อเพลิงหลัก</th><th scope="col">ท่อนสายส่ง</th></tr></thead><tbody>${rows}</tbody></table></div>
            <ul class="legend-rows rg-legend rg-src">${used.map(k => `<li><i class="lg-dot" style="--c:${SRC[k][1]}"></i><span>${esc(SRC[k][0])}</span></li>`).join('')}</ul>
            <p class="panel-note">${esc(d.note)} · ซูมไกลแสดงเฉพาะโรงขนาดใหญ่ ซูมเข้าจึงเห็นโรงเล็ก · ดึงเมื่อ ${H.fmtDateTime(d.fetchedAt)}</p>`;
    }

    /* =====================================================================
     * ระเบียงเศรษฐกิจ
     * ===================================================================== */
    /** โปรไฟล์ของระเบียง (api/region.php?src=corridors): แสงไฟตามแนว การค้าของด่านบนแนว โรงไฟฟ้า สถานีแม่น้ำโขง */
    const profileOf = ref => (data.profiles ? data.profiles.items.find(x => x.ref === ref) : null);
    const tradeTags = x => [x.scope === 'province' ? 'ทั้งจังหวัด' : '', x.kind === 'transit' ? 'ผ่านแดน' : '', x.importOnly ? 'เฉพาะนำเข้า' : ''].filter(Boolean).join(' · ');
    function renderCorridors() {
        const d = data.corridors, box = $('corridorSummary');
        if (!d) return;
        const borders = data.infra ? data.infra.items.filter(it => it.k === 'border').length : null;
        box.innerHTML = `<ul class="report-list rg-rows">${d.items.map((c, i) => {
            const p = profileOf(c.ref);
            const facts = p ? [p.light ? `ช่องชุมชนเห็นแสง ${num(p.light.litShare)}%` : '', p.trade.places.length ? `การค้าที่มีข้อมูล ${num(p.trade.total)} ลบ. (${num(p.trade.places.length)} ด่าน)` : 'ไม่มีข้อมูลการค้าของด่านบนแนว',
                p.plants.count ? `โรงไฟฟ้าใกล้แนว ${num(p.plants.mw)} MW` : ''].filter(Boolean).join(' · ') : '';
            return `<li><button type="button" data-corridor="${esc(c.ref)}"><i class="lg-line" style="--c:${CORRIDOR_COLORS[i % CORRIDOR_COLORS.length]}"></i>
                <span><b>${esc(c.label)}</b><small class="wrap">${esc(c.route)}${facts ? '<br>' + esc(facts) : ''}</small></span><time>${esc(c.ref)}</time></button></li>`;
        }).join('')}</ul>
            <p class="panel-note">แตะระเบียงเพื่อดูโปรไฟล์ · ${esc(d.note)}${borders != null ? ` · ด่านพรมแดนที่มีชื่อใน OpenStreetMap ${num(borders)} จุด` : ''}${data.profiles ? ' · ' + esc(data.profiles.note) : ''}</p>`;
    }
    async function loadCorridors() {
        try {
            data.corridors = await H.loadRegionCorridors();
            renderCorridors();
            H.loadCorridorProfiles().then(p => { data.profiles = p; renderCorridors(); renderCross(); }).catch(() => {});
            return data.corridors;
        } catch (e) { $('corridorSummary').innerHTML = '<p class="panel-note">ยังไม่มีไฟล์แนวระเบียงเศรษฐกิจ</p>'; return null; }
    }
    function corridorPopup(c) {
        const p = profileOf(c.ref);
        const head = `<span class="wchip" style="--w:#22d3ee">ระเบียงเศรษฐกิจ</span><h3>${esc(c.label)}</h3><p class="pop-sub">${esc(c.route)} · ทางหลวงเอเชีย ${esc(c.ref)}</p>`;
        if (!p) return `<div class="pop">${head}<p class="pop-sub">แนวเส้นจาก OpenStreetMap</p></div>`;
        const L = p.light;
        return `<div class="pop">${head}
            <div class="facts">${L ? `<div><small>ช่องชุมชนที่เห็นแสง</small><strong>${num(L.litShare)}% <small>(${num(L.lit)}/${num(L.cells)} ช่อง)</small></strong></div>
                <div><small>แสงเฉลี่ยต่อช่อง</small><strong>${num(L.meanRad, 2)}</strong></div>
                <div><small>แสงรวมเทียบค่าฐาน</small><strong>${L.chg != null ? signed(L.chg, 1) + '%' : '–'}</strong></div>` : ''}
                <div><small>การค้าของด่านบนแนว (ขั้นต่ำ)</small><strong>${p.trade.places.length ? num(p.trade.total) + ' ลบ.' : 'ไม่มีข้อมูล'}</strong></div>
                <div><small>โรงไฟฟ้าในระยะ 25 กม.</small><strong>${num(p.plants.count)} แห่ง · ${num(p.plants.mw)} MW</strong></div></div>
            ${L && L.byCountry.length > 1 ? `<div class="rg-scroll"><table class="rg-table"><thead><tr><th scope="col">ประเทศ</th><th scope="col">ช่องชุมชน</th><th scope="col">เห็นแสง</th><th scope="col">แสงเฉลี่ย</th></tr></thead><tbody>
                ${L.byCountry.map(b => `<tr><th scope="row">${esc(CC[b.c] || b.c)}</th><td>${num(b.n)}</td><td>${num(b.litShare)}%</td><td>${num(b.meanRad, 2)}</td></tr>`).join('')}</tbody></table></div>` : ''}
            ${p.trade.places.length ? `<ul class="report-list rg-rows">${p.trade.places.map(x => `<li><button type="button" data-checkpoint="${esc(x.id)}"><i class="lg-dot" style="--c:${NB[x.neighbor[0]] || '#cbd5e1'}"></i>
                <span><b>${esc(x.name)}</b><small class="wrap">จ.${esc(x.province)}${tradeTags(x) ? ' · ' + esc(tradeTags(x)) : ''} · ห่างแนว ${num(x.km, 1)} กม.</small></span>
                <time>${x.size != null ? num(x.size) : '–'}<br><small>${x.sizeYear ? 'ปี ' + (Number(x.sizeYear) + 543) : ''}</small></time></button></li>`).join('')}</ul>` : ''}
            ${p.bordersNoData.length ? `<p class="pop-desc"><b>ด่านบนแนวที่ยังไม่มีข้อมูลการค้า:</b> ${esc(p.bordersNoData.join(' · '))}</p>` : ''}
            ${p.gauges.length ? `<p class="pop-desc"><b>แม่น้ำโขงใกล้แนว:</b> ${p.gauges.map(g => `<button type="button" class="btn btn-sm" data-mekong="${esc(g.code)}"><i class="lg-dot" style="--c:${MK[g.status].color}"></i> ${esc(g.name)}${g.toAlarm != null ? ' · อีก ' + num(g.toAlarm, 1) + ' ม.' : ''}</button>`).join(' ')}</p>` : ''}
            <p class="pop-sub">แสงไฟ: ช่องกริด 0.25° ที่เส้นทางผ่านและมีชุมชน หน่วย nW·cm⁻²·sr⁻¹ ${data.profiles.nightDate ? '(คืนวันที่ ' + dayTh(data.profiles.nightDate) + ')' : ''} · การค้า: มูลค่าปีเต็มล่าสุดของด่านที่มีข้อมูลในระยะ 15 กม. จึงเป็นขั้นต่ำ ไม่ใช่ยอดรวมของระเบียง · ไม่มีข้อมูลปริมาณรถบรรทุก</p></div>`;
    }
    async function setCorridors(on) {
        FL.rgCorridors = on;
        sync(['optCorridors', 'layerCorridors'], on);
        if (!on) { H.Map.setLineGroups('rgcorridors', null); return; }
        const d = data.corridors || await loadCorridors();
        if (!d || !FL.rgCorridors) return;
        H.Map.setLineGroups('rgcorridors', d.items.map((c, i) => ({ lines: c.lines.map(l => unflat(l)), color: CORRIDOR_COLORS[i % CORRIDOR_COLORS.length], weight: 4, opacity: 0.75, event: 'map:clickCorridor', data: c.ref })),
            'ระเบียงเศรษฐกิจ: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>');
    }
    function showCorridor(ref) {
        const c = data.corridors && data.corridors.items.find(x => x.ref === ref);
        if (!c) return;
        if (!LAYERS.corridors.get()) Promise.resolve(LAYERS.corridors.set(true)).then(A.refreshLayerUi);
        H.Map.fitKeys(c.lines.flatMap(l => unflat(l)), 9);
        if (isMobile()) setSnap('peek');
        // โปรไฟล์เปิดที่จุดกึ่งกลางของท่อนที่ยาวที่สุด
        const longest = c.lines.reduce((a, b) => (b.length > a.length ? b : a), c.lines[0]), mid = Math.floor(longest.length / 4) * 2;
        setTimeout(() => H.Map.popup([longest[mid], longest[mid + 1]], corridorPopup(c)), 900);
    }

    /* =====================================================================
     * การค้า
     * ===================================================================== */
    function renderTrade() {
        const d = data.trade, box = $('tradeSummary');
        if (!d) return;
        let html = '';
        const b = d.border, periods = Object.keys(b.months);
        if (b.latest) {
            const now = b.months[b.latest], all = now.ALL;
            const order = ['MY', 'LA', 'MM', 'KH'].filter(c => now[c]);
            const top = Math.max(...order.map(c => now[c].total), 1);
            html += `${all ? `<p class="layer-count"><strong>${num(all.total)}</strong> ล้านบาท <small>การค้าชายแดนไทย ${monthTh(b.latest)} · ส่งออก ${num(all.export)} · นำเข้า ${num(all.import)}${b.yoy.ALL != null ? ' · ' + signed(b.yoy.ALL, 1) + '% เทียบปีก่อน' : ''}</small></p>` : ''}
                <ul class="rg-trade">${order.map(c => {
                    const r = now[c], series = periods.map(p => (b.months[p][c] || {}).total).filter(v => v != null);
                    const yoy = b.yoy[c];
                    return `<li><div class="rg-trade-head"><b>${esc(CC[c])}</b><span>${num(r.total)}</span>${yoy != null ? `<em class="${yoy <= -15 ? 'down' : yoy >= 15 ? 'up' : ''}">${signed(yoy, 1)}%</em>` : ''}</div>
                        <div class="rg-bar" role="img" aria-label="ส่งออก ${num(r.export)} นำเข้า ${num(r.import)} ล้านบาท"><i style="width:${(r.export / top * 100).toFixed(1)}%"></i><u style="width:${(r.import / top * 100).toFixed(1)}%"></u></div>
                        ${series.length >= 4 ? `<svg class="rg-spark" viewBox="0 0 120 22" preserveAspectRatio="none" aria-hidden="true"><polyline points="${sparkPath(series, 120, 22, 0, Math.max(...series))}" fill="none" stroke="currentColor" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg>` : ''}</li>`;
                }).join('')}</ul>
                <p class="panel-note rg-key"><i class="rg-key-x"></i> ส่งออก <i class="rg-key-m"></i> นำเข้า · เส้น = มูลค่ารวม ${periods.length} เดือน (${monthTh(periods[0])} – ${monthTh(b.latest)})</p>`;
        }
        const bi = d.bilateral;
        if (bi.latest) {
            const rows = bi.months[bi.latest];
            html += `<h3 class="list-title sub">การค้าทั้งหมดของไทยกับคู่ค้า · ${monthTh(bi.latest)} (ล้านดอลลาร์)</h3>
                <div class="rg-scroll"><table class="rg-table"><thead><tr><th scope="col">คู่ค้า</th><th scope="col">ส่งออก</th><th scope="col">นำเข้า</th><th scope="col">ดุล</th></tr></thead><tbody>
                ${['KH', 'LA', 'MM', 'VN', 'MY', 'CN'].filter(c => rows[c]).map(c => { const x = rows[c].export || 0, m = rows[c].import || 0; return `<tr><th scope="row">${esc(CC[c])}</th><td>${num(x)}</td><td>${num(m)}</td><td>${signed(x - m, 0)}</td></tr>`; }).join('')}</tbody></table></div>`;
        }
        box.innerHTML = html + `<p class="panel-note">${esc(d.note)} · <a href="${esc(b.creditUrl)}" target="_blank" rel="noopener noreferrer">กรมการค้าต่างประเทศ</a> · <a href="${esc(bi.creditUrl)}" target="_blank" rel="noopener noreferrer">UN Comtrade</a></p>`;
    }
    async function loadTrade() {
        try { data.trade = await H.loadRegionTrade(); renderTrade(); renderCross(); }
        catch (e) { if (!data.trade) $('tradeSummary').innerHTML = errorHtml('โหลดสถิติการค้าไม่ได้', 'retry-trade'); }
    }

    /* =====================================================================
     * การค้ารายด่าน / รายจังหวัด (ชุดข้อมูลเปิดของจังหวัดชายแดน)
     * ===================================================================== */
    const cpPeriod = (pl, p) => (p.length === 7 ? monthTh(p) : (pl.fiscal ? 'ปีงบ ' : 'ปี ') + (Number(p) + 543));
    const cpValue = r => (r.total != null ? r.total : r.import != null ? r.import : r.export);
    const cpFlow = r => (r.total != null ? '' : r.import != null ? 'นำเข้า ' : 'ส่งออก ');
    const cpNeighbors = pl => pl.neighbor.map(c => CC[c] || c).join(' · ');
    /** ข้อมูลเก่า: แหล่งรายเดือนที่เดือนล่าสุดเกิน 12 เดือน · แหล่งรายปีที่ปีล่าสุดห่างจากปีนี้ตั้งแต่ 2 ปี */
    const cpOld = pl => {
        const now = new Date(), y = Number(pl.latest.p.slice(0, 4));
        return pl.latest.p.length === 7 ? (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - Number(pl.latest.p.slice(5))) > 12 : y <= now.getFullYear() - 2;
    };
    const cpStyle = pl => {
        const v = pl.size != null ? pl.size : cpValue(pl.latest) || 0;
        return { color: NB[pl.neighbor[0]] || '#cbd5e1', icon: 'fa-truck-ramp-box', r: v >= 50000 ? 9 : v >= 10000 ? 7.5 : v >= 1000 ? 6 : 4.5, opacity: cpOld(pl) ? 0.6 : 0.95, strong: v >= 50000, rank: v, pinZoom: 7 };
    };
    /** ระเบียงเศรษฐกิจที่ผ่านใกล้จุดนี้ (ไม่เกิน 15 กม.) — ระยะถึงท่อนเส้นแบบระนาบ พอสำหรับระยะสั้น */
    function corridorNear(ll) {
        if (!data.corridors) return null;
        const kx = 111.3 * Math.cos(ll[0] * Math.PI / 180), ky = 110.6;
        let best = null;
        for (const c of data.corridors.items) {
            for (const l of c.lines) {
                for (let i = 0; i + 3 < l.length; i += 2) {
                    const ax = (l[i + 1] - ll[1]) * kx, ay = (l[i] - ll[0]) * ky, bx = (l[i + 3] - ll[1]) * kx, by = (l[i + 2] - ll[0]) * ky;
                    if (Math.min(Math.abs(ax), Math.abs(bx)) > 60 && Math.sign(ax) === Math.sign(bx)) continue;
                    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
                    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
                    const d = Math.hypot(ax + t * dx, ay + t * dy);
                    if (d <= 15 && (!best || d < best.km)) best = { c, km: d };
                }
            }
        }
        return best;
    }
    function renderCheckpoints() {
        const d = data.checkpoints, box = $('checkpointSummary');
        if (!d) return;
        box.innerHTML = `<p class="layer-count"><strong>${num(d.count)}</strong> ด่านและจังหวัดชายแดน <small>${num(d.provinces.length)} จังหวัด · ปักหมุดได้ ${num(d.pinned)} จุด · หน่วยล้านบาท เรียงตามมูลค่าของปีเต็มล่าสุด</small></p>
            <ul class="report-list rg-rows">${d.places.map(pl => {
                const main = pl.size != null ? `${num(pl.size)}` : `${cpFlow(pl.latest)}${num(cpValue(pl.latest))}`;
                const when = pl.size != null ? cpPeriod(pl, pl.sizeYear) : cpPeriod(pl, pl.latest.p);
                const tags = [pl.scope === 'province' ? 'ทั้งจังหวัด' : '', pl.kind === 'transit' ? 'ผ่านแดน' : '', pl.lat == null ? 'ไม่มีหมุด' : '', cpOld(pl) ? 'ข้อมูลเก่า' : ''].filter(Boolean).join(' · ');
                return `<li><button type="button" data-checkpoint="${esc(pl.id)}"><i class="lg-dot" style="--c:${NB[pl.neighbor[0]] || '#cbd5e1'}"></i>
                    <span><b>${esc(pl.name)}</b><small class="wrap">จ.${esc(pl.province)} · ${esc(cpNeighbors(pl))}${tags ? ' · ' + esc(tags) : ''}${pl.freq === 'month' ? ` · ล่าสุด ${monthTh(pl.latest.p)}: ${cpFlow(pl.latest)}${num(cpValue(pl.latest))}` : ''}</small></span>
                    <time>${main}<br><small>${esc(when)}${pl.yoy != null && pl.freq === 'year' ? ' · ' + signed(pl.yoy, 0) + '%' : ''}</small></time></button></li>`;
            }).join('')}</ul>
            <p class="panel-note">${esc(d.note)}</p>
            <p class="panel-note">${esc(d.missing)}${d.skipped.length ? ' · ไม่ได้ใช้: ' + d.skipped.map(x => esc(x.province) + ' (' + esc(x.why) + ')').join(' · ') : ''} · <a href="${esc(d.creditUrl)}" target="_blank" rel="noopener noreferrer">data.go.th</a></p>`;
    }
    async function loadCheckpoints() {
        try { data.checkpoints = await H.loadRegionCheckpoints(); renderCheckpoints(); renderCross(); return data.checkpoints; }
        catch (e) { if (!data.checkpoints) $('checkpointSummary').innerHTML = errorHtml('โหลดการค้ารายด่านไม่ได้', 'retry-checkpoints'); return null; }
    }
    async function setCheckpoints(on) {
        FL.rgCp = on;
        sync(['optCheckpoints', 'layerCheckpoints'], on);
        if (!on) { H.Map.setPoi('rgcp', null); return; }
        const d = data.checkpoints || await loadCheckpoints();
        if (!d || !FL.rgCp) return;
        if (!data.corridors) loadCorridors();
        H.Map.setPoi('rgcp', d.places.filter(pl => pl.lat != null), { event: 'map:clickCheckpoint', minPinZoom: 7, max: 40, style: cpStyle,
            attribution: 'การค้ารายด่าน: สำนักงานพาณิชย์จังหวัด / ด่านศุลกากร ผ่าน <a href="https://data.go.th/" target="_blank" rel="noopener">data.go.th</a>' });
    }
    /** แท่งรายปี: ส่งออก (ฟ้า) ซ้อนนำเข้า (ส้ม) หรือแท่งเดียวเมื่อมีแต่ยอดรวม · ปีที่ไม่ครบจางลง */
    function cpBars(pl) {
        const rows = pl.annual.slice(-8), top = Math.max(...rows.map(r => cpValue(r) || 0), 1);
        return `<div class="cp-bars" role="img" aria-label="มูลค่ารายปี ${rows.length} ปี">${rows.map(r => {
            const v = cpValue(r) || 0, partial = !!r.partial || (r.n != null && r.n < 12);
            const split = r.export != null && r.import != null && v > 0;
            return `<div class="${partial ? 'partial' : ''}" title="${esc(cpPeriod(pl, r.p))}: ${num(v)} ล้านบาท${split ? ` (ส่งออก ${num(r.export)} · นำเข้า ${num(r.import)})` : ''}${partial ? ' — ไม่ครบปี' : ''}">
                <span style="height:${(v / top * 100).toFixed(1)}%">${split ? `<i style="height:${(r.export / v * 100).toFixed(1)}%"></i><u style="height:${(r.import / v * 100).toFixed(1)}%"></u>` : '<b></b>'}</span>
                <small>${String(Number(r.p) + 543).slice(2)}${partial ? '*' : ''}</small></div>`;
        }).join('')}</div>`;
    }
    function checkpointPopup(pl) {
        const l = pl.latest, near = pl.lat != null ? corridorNear([pl.lat, pl.lng]) : null;
        const months = pl.monthly ? pl.monthly.map(cpValue).filter(v => v != null) : [];
        return `<div class="pop"><span class="wchip" style="--w:${NB[pl.neighbor[0]] || '#cbd5e1'}">${pl.scope === 'province' ? 'ยอดทั้งจังหวัด' : 'รายด่าน'}${pl.kind === 'transit' ? ' · การค้าผ่านแดน' : ''}</span>
            <h3>${esc(pl.name)}</h3><p class="pop-sub">จ.${esc(pl.province)} · ค้ากับ${esc(cpNeighbors(pl))}${near ? ` · อยู่บนแนว ${esc(near.c.label)}` : ''}</p>
            <div class="facts">${pl.size != null ? `<div><small>${esc(cpPeriod(pl, pl.sizeYear))} (ปีเต็มล่าสุด)</small><strong>${num(pl.size)} ลบ.</strong></div>` : ''}
                <div><small>ล่าสุด ${esc(cpPeriod(pl, l.p))}${l.partial ? ' (ยังไม่ครบปี)' : ''}</small><strong>${cpFlow(l)}${num(cpValue(l))} ลบ.</strong></div>
                ${l.export != null && l.import != null ? `<div><small>ส่งออก / นำเข้า</small><strong>${num(l.export)} / ${num(l.import)}</strong></div>` : ''}
                ${pl.yoy != null ? `<div><small>เทียบ${pl.freq === 'month' ? 'เดือนเดียวกันปีก่อน' : 'ปีก่อน'}</small><strong>${signed(pl.yoy, 1)}%</strong></div>` : ''}
                ${l.transit != null ? `<div><small>การค้าผ่านแดน (เดือนเดียวกัน)</small><strong>${num(l.transit)} ลบ.</strong></div>` : ''}</div>
            ${cpBars(pl)}
            <p class="panel-note rg-key"><i class="rg-key-x"></i> ส่งออก <i class="rg-key-m"></i> นำเข้า · ตัวเลขใต้แท่ง = ปี พ.ศ. · * = ไม่ครบปี</p>
            ${months.length >= 6 ? `<figure class="lvl-spark"><svg viewBox="0 0 200 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${sparkPath(months, 200, 34, 0, Math.max(...months))}" fill="none" stroke="${NB[pl.neighbor[0]] || '#cbd5e1'}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>
                <figcaption>รายเดือน ${monthTh(pl.monthly[0].p)} – ${monthTh(pl.monthly[pl.monthly.length - 1].p)}</figcaption></figure>` : ''}
            ${pl.note ? `<p class="pop-desc">${esc(pl.note)}</p>` : ''}
            <p class="pop-sub">${pl.lat == null ? 'ไม่มีหมุดบนแผนที่: ' : pl.approx ? 'ตำแหน่งโดยประมาณ: ' : 'ตำแหน่ง: '}${esc(pl.coord || '–')}${pl.dropped ? ` · ตัดแถวที่ยอดไม่ลงตัวออก ${num(pl.dropped)} แถว` : ''} · ${esc(pl.source.org)}${pl.source.modified ? ' ปรับปรุง ' + H.fmtDateTime(pl.source.modified.replace(' ', 'T') + (/[zZ+]/.test(pl.source.modified) ? '' : 'Z')) : ''}</p>
            <a class="pop-link" href="${esc(pl.source.url)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> เปิดชุดข้อมูลต้นทาง</a></div>`;
    }
    function showCheckpoint(id) {
        const pl = data.checkpoints && data.checkpoints.places.find(x => x.id === id);
        if (!pl) return;
        if (pl.lat == null) {                                   // ไม่มีพิกัด: แสดงรายละเอียดที่จุดกลางแผนที่ที่มองเห็น
            const c = H.Map.visibleCenter();
            H.Map.popup([c.lat, c.lng], checkpointPopup(pl));
            return;
        }
        if (!LAYERS.checkpoints.get()) Promise.resolve(LAYERS.checkpoints.set(true)).then(A.refreshLayerUi);
        H.Map.focus([pl.lat, pl.lng], Math.max(H.Map.map.getZoom(), 8));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([pl.lat, pl.lng], checkpointPopup(pl)), 350);
    }

    /* =====================================================================
     * แสงไฟกลางคืน
     * ===================================================================== */
    function renderNight() {
        const d = data.night, box = $('nightSummary');
        if (!d) return;
        const total = k => Object.values(d.byCountry).reduce((a, c) => a + (c[k] || 0), 0);
        const flagged = d.items.filter(it => it.cls === 'drop' || it.cls === 'unstable').slice(0, 8);
        box.innerHTML = `<p class="layer-count"><strong>${num(total('drop'))}</strong> ช่องที่แสงลดผิดปกติ <small>ภาพคืนวันที่ ${dayTh(d.date)} · ค่าฐานจาก ${num(Math.max(0, d.days - 1))} คืนก่อนหน้า · ชุมชนที่ไม่เห็นแสง ${num(total('dark'))} จาก ${num(total('settled'))} ช่องที่มีชุมชน</small></p>
            <div class="rg-scroll"><table class="rg-table"><thead><tr><th scope="col">ประเทศ</th><th scope="col">แสงรวมเทียบค่าฐาน</th><th scope="col">ไม่เห็นแสง ใกล้สายส่ง</th><th scope="col">ไม่เห็นแสง ไกลสายส่ง</th><th scope="col">แสงลด</th></tr></thead><tbody>
            ${Object.keys(d.countries).map(cc => { const c = d.byCountry[cc]; return `<tr><th scope="row">${esc(d.countries[cc])}</th><td>${c.chg != null ? signed(c.chg, 1) + '%' : '–'}</td><td>${num(c.darkNear)}</td><td>${num(c.darkFar)}</td><td>${num(c.drop)}</td></tr>`; }).join('')}</tbody></table></div>
            ${flagged.length ? `<h3 class="list-title sub">ช่องที่แสงเปลี่ยนมากที่สุด</h3><ul class="report-list rg-rows">${flagged.map(it => `<li><button type="button" data-nightcell="${it.i}"><i class="lg-dot" style="--c:${NIGHT[it.cls][1]}"></i>
                <span><b>${esc(NIGHT[it.cls][0])} · ${esc(CC[it.c] || it.c)}</b><small>${num(it.lat, 2)}°, ${num(it.lng, 2)}° · หมู่บ้าน ${num(it.v)} เมือง ${num(it.t)}</small></span><time>${it.chg != null ? it.chg + '%' : '–'}</time></button></li>`).join('')}</ul>` : ''}
            <p class="panel-note">ช่องกริด ${d.cell}° (ราว 27 กม.) นับเฉพาะช่องที่ OpenStreetMap มีชุมชน · ${esc(d.note)} · <a href="${esc(d.creditUrl)}" target="_blank" rel="noopener noreferrer">NASA Black Marble</a></p>`;
    }
    async function loadNight() {
        if (!data.night) $('nightSummary').innerHTML = loadingHtml('กำลังประมวลผลแสงไฟกลางคืน…');
        try { data.night = await H.loadRegionNight(); renderNight(); renderCross(); return data.night; }
        catch (e) { if (!data.night) $('nightSummary').innerHTML = errorHtml('โหลดแสงไฟกลางคืนไม่ได้', 'retry-night'); return null; }
    }
    async function setNight(on) {
        FL.rgNight = on;
        sync(['optNight', 'layerNight'], on);
        if (!on) { H.Map.setNightTiles(null); H.Map.setCells('rgnight', null); return; }
        const d = await loadNight();
        if (!d || !FL.rgNight) return;
        H.Map.setNightTiles(d.tiles, d.tileMaxZoom);
        H.Map.setCells('rgnight', d.items, { size: d.cell, event: 'map:clickNightCell', style: it => ({ color: NIGHT[it.cls][1], fill: it.cls === 'drop' ? 0.45 : it.cls === 'unstable' ? 0.35 : 0.18 }) });
    }
    function nightPopup(it) {
        const d = data.night, n = NIGHT[it.cls];
        const rule = it.cls === 'drop' ? d.rules.drop : it.cls === 'unstable' ? d.rules.unstable : d.rules.dark + ' · ' + d.rules.near;
        return `<div class="pop"><span class="wchip" style="--w:${n[1]}">${esc(n[0])}</span>
            <h3>ช่อง ${num(it.lat, 2)}°, ${num(it.lng, 2)}°</h3><p class="pop-sub">${esc(CC[it.c] || it.c)} · ช่องกริด ${d.cell}° · ภาพคืนวันที่ ${dayTh(d.date)}</p>
            <div class="facts"><div><small>แสงคืนล่าสุด</small><strong>${num(it.rad, 2)}</strong></div><div><small>ค่าฐาน (มัธยฐาน)</small><strong>${num(it.base, 2)}</strong></div>
                <div><small>เปลี่ยนจากค่าฐาน</small><strong>${it.chg != null ? it.chg + '%' : '–'}</strong></div><div><small>ต่างจากช่องรอบข้าง</small><strong>${it.chg != null ? signed(it.local, 0) + ' จุด' : '–'}</strong></div>
                <div><small>ชุมชนใน OSM</small><strong>หมู่บ้าน ${num(it.v)} · เมือง ${num(it.t)}</strong></div>
                <div><small>สายส่งในระยะ ~40 กม.</small><strong>${it.grid & 2 ? '≥ 200 kV' : it.grid & 1 ? '100–199 kV' : 'ไม่พบใน OSM'}</strong></div></div>
            <p class="pop-sub">หน่วย nW·cm⁻²·sr⁻¹ เฉลี่ยทั้งช่อง · เกณฑ์: ${esc(rule)} · เป็นตัวชี้ให้ตรวจต่อ ไม่ใช่การวัดไฟดับหรือการเข้าถึงไฟฟ้า</p></div>`;
    }
    function showNightCell(idx) {
        const it = data.night && data.night.items.find(x => String(x.i) === String(idx));
        if (!it) return;
        if (!LAYERS.nightlights.get()) Promise.resolve(LAYERS.nightlights.set(true)).then(A.refreshLayerUi);
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 8));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], nightPopup(it)), 350);
    }

    /* =====================================================================
     * เชื่อมข้ามชั้นข้อมูล
     * ===================================================================== */
    /** สิ่งปลูกสร้างในรัศมี NEAR_KM รอบจุด */
    function assetsNear(ll) {
        const out = { plants: 0, mw: 0, water: 0, dams: 0, borders: [] };
        if (!data.infra) return null;
        for (const it of data.infra.items) {
            if (Math.abs(it.lat - ll[0]) > 0.5 || Math.abs(it.lng - ll[1]) > 0.5 || H.km(ll, [it.lat, it.lng]) > NEAR_KM) continue;
            if (it.k === 'plant') { out.plants++; out.mw += it.mw || 0; }
            else if (it.k === 'water') out.water++;
            else if (it.k === 'dam') out.dams++;
            else if (it.k === 'border' && it.name) out.borders.push(it.name);
        }
        return out;
    }
    const assetsText = a => [a.plants ? `โรงไฟฟ้า ${num(a.plants)} แห่ง${a.mw ? ' (' + num(a.mw) + ' MW)' : ''}` : '', a.water ? `โรงผลิตน้ำ ${num(a.water)}` : '', a.dams ? `เขื่อน ${num(a.dams)}` : '',
        a.borders.length ? `ด่าน ${esc([...new Set(a.borders)].slice(0, 3).join(', '))}` : ''].filter(Boolean).join(' · ');
    function nearbyHtml(it) {
        const a = assetsNear([it.lat, it.lng]);
        if (!a) return '';
        const text = assetsText(a);
        const drops = data.night ? data.night.items.filter(c => c.cls === 'drop' && H.km([it.lat, it.lng], [c.lat, c.lng]) <= NEAR_KM).length : 0;
        return `<p class="pop-desc"><b>ในรัศมี ${NEAR_KM} กม.</b> ${text || 'ไม่พบโรงไฟฟ้า โรงผลิตน้ำ หรือด่านใน OpenStreetMap'}${drops ? ` · แสงไฟลดผิดปกติ ${num(drops)} ช่อง` : ''}</p>`;
    }
    function renderCross() {
        const box = $('regionCross'), rows = [];
        const m = data.mekong;
        if (m) {
            const live = m.items.filter(it => it.level != null && it.toAlarm != null);
            const hot = live.filter(it => it.status !== 'normal').sort((a, b) => a.toAlarm - b.toAlarm);
            const focus = (hot.length ? hot : [...live].sort((a, b) => a.toAlarm - b.toAlarm)).slice(0, 3);
            for (const it of focus) {
                const a = assetsNear([it.lat, it.lng]), text = a ? assetsText(a) : '';
                rows.push(`<li><button type="button" data-mekong="${esc(it.code)}"><i class="lg-dot" style="--c:${MK[it.status].color}"></i>
                    <span><b>${esc(it.name)} (${esc(CC[it.country] || it.country)}) — ${it.toAlarm > 0 ? 'อีก ' + num(it.toAlarm, 2) + ' ม. ถึงระดับเตือน' : 'เกินระดับเตือน ' + num(-it.toAlarm, 2) + ' ม.'}</b>
                    <small class="wrap">${text ? 'รัศมี ' + NEAR_KM + ' กม.: ' + text : (a ? 'ไม่พบสิ่งปลูกสร้างสำคัญในรัศมี ' + NEAR_KM + ' กม.' : 'กำลังโหลดสิ่งปลูกสร้างรอบสถานี…')}</small></span></button></li>`);
            }
            const below = live.filter(it => it.vsAvg != null && it.vsAvg < 0), withAvg = live.filter(it => it.vsAvg != null);
            if (withAvg.length >= 5 && below.length / withAvg.length >= 0.6) {
                const mean = below.reduce((s, it) => s + it.vsAvg, 0) / below.length;
                rows.push(`<li><div class="rg-fact"><i class="lg-dot" style="--c:#eab308"></i><span><b>แม่น้ำโขงต่ำกว่าค่าเฉลี่ยของช่วงนี้ ${num(below.length)} จาก ${num(withAvg.length)} สถานี</b>
                    <small class="wrap">เฉลี่ยต่ำกว่า ${num(Math.abs(mean), 2)} ม. — กระทบการเดินเรือสินค้าและการผลิตไฟฟ้าพลังน้ำมากกว่าความเสี่ยงน้ำท่วม</small></span></div></li>`);
            }
        }
        const t = data.trade;
        if (t && t.border.latest) {
            for (const c of ['KH', 'LA', 'MM', 'MY']) {
                const yoy = t.border.yoy[c];
                if (yoy == null || Math.abs(yoy) < 15) continue;
                rows.push(`<li><div class="rg-fact"><i class="lg-dot" style="--c:${yoy < 0 ? '#ef4444' : '#22c55e'}"></i><span><b>การค้าชายแดนไทย–${esc(CC[c])} ${yoy < 0 ? 'ลดลง' : 'เพิ่มขึ้น'} ${num(Math.abs(yoy), 1)}% เทียบปีก่อน</b>
                    <small class="wrap">${monthTh(t.border.latest)}: ${num(t.border.months[t.border.latest][c].total)} ล้านบาท</small></span></div></li>`);
            }
        }
        const cp = data.checkpoints;
        if (cp) {
            // ด่านขนาดใหญ่ (≥ 1,000 ล้านบาทต่อปี) ที่ข้อมูลยังใหม่และเปลี่ยนเกิน 25% เทียบปีก่อน
            const moved = cp.places.filter(pl => pl.yoy != null && Math.abs(pl.yoy) >= 25 && (pl.size || 0) >= 1000 && !cpOld(pl) && pl.src !== 'chiangrai-all').slice(0, 2);
            for (const pl of moved) rows.push(`<li><button type="button" data-checkpoint="${esc(pl.id)}"><i class="lg-dot" style="--c:${pl.yoy < 0 ? '#ef4444' : '#22c55e'}"></i>
                <span><b>${esc(pl.name)} ${pl.yoy < 0 ? 'ลดลง' : 'เพิ่มขึ้น'} ${num(Math.abs(pl.yoy), 1)}% เทียบ${pl.freq === 'month' ? 'เดือนเดียวกันปีก่อน' : 'ปีก่อน'}</b>
                <small class="wrap">${esc(cpPeriod(pl, pl.latest.p))}: ${cpFlow(pl.latest)}${num(cpValue(pl.latest))} ล้านบาท · จ.${esc(pl.province)}</small></span></button></li>`);
        }
        if (data.profiles) {
            // ระเบียงที่ช่องชุมชนสองฝั่งพรมแดนเห็นแสงต่างกันมากที่สุด (ประเทศละอย่างน้อย 5 ช่อง)
            let gap = null;
            for (const p of data.profiles.items) {
                const by = p.light ? p.light.byCountry.filter(b => b.n >= 5) : [];
                if (by.length < 2) continue;
                const hi = by.reduce((a, b) => (b.litShare > a.litShare ? b : a)), lo = by.reduce((a, b) => (b.litShare < a.litShare ? b : a));
                if (!gap || hi.litShare - lo.litShare > gap.d) gap = { p, hi, lo, d: hi.litShare - lo.litShare };
            }
            if (gap && gap.d >= 20) rows.push(`<li><button type="button" data-corridor="${esc(gap.p.ref)}"><i class="lg-dot" style="--c:#22d3ee"></i>
                <span><b>${esc(gap.p.label)}: แสงไฟสองฝั่งพรมแดนต่างกัน ${num(gap.d)} จุด</b>
                <small class="wrap">ช่องชุมชนตามแนวที่เห็นแสง — ${esc(CC[gap.hi.c] || gap.hi.c)} ${num(gap.hi.litShare)}% · ${esc(CC[gap.lo.c] || gap.lo.c)} ${num(gap.lo.litShare)}%</small></span></button></li>`);
        }
        const n = data.night;
        if (n) {
            const drops = n.items.filter(it => it.cls === 'drop');
            if (drops.length) rows.push(`<li><button type="button" data-nightcell="${drops[0].i}"><i class="lg-dot" style="--c:${NIGHT.drop[1]}"></i><span><b>แสงไฟกลางคืนลดผิดปกติ ${num(drops.length)} ช่อง</b>
                <small class="wrap">ช่องที่มีชุมชนมากที่สุดอยู่ใน${esc(CC[drops[0].c] || drops[0].c)} (${drops[0].chg}% จากค่าฐาน) — ยังแยกไม่ได้ว่าเป็นไฟดับ เมฆ หรือหมอกควัน</small></span></button></li>`);
        }
        box.innerHTML = rows.length ? `<ul class="report-list rg-rows">${rows.join('')}</ul>` : '<p class="panel-note">กำลังรอข้อมูล…</p>';
    }

    /* =====================================================================
     * ลงทะเบียน
     * ===================================================================== */
    const REGION_LAYERS = ['mekong', 'plants', 'grid', 'regdams', 'borders', 'checkpoints', 'corridors', 'nightlights'];
    /* =====================================================================
     * จุดความร้อน (NASA FIRMS) — ซูมไกล: ช่องกริด 0.25° สีตามจำนวน · ซูม 7 ขึ้นไป: จุดรายดาวเทียมสีตาม FRP
     * ===================================================================== */
    const fireColor = frp => (frp > 30 ? '#ef4444' : frp >= 5 ? '#fb923c' : '#fde047');
    const FIRE_CC = { ...CC, XX: 'นอก 5 ประเทศ' };
    function drawFires() {
        const d = data.fires, far = H.Map.map.getZoom() < 7;
        H.Map.setCells('rgfires', far ? d.cells.map(([lat, lng, n, f]) => ({ lat, lng, n, f })) : null, { size: 0.25, event: 'map:clickFireCell',
            style: it => ({ color: it.n >= 20 ? '#ef4444' : it.n >= 6 ? '#fb923c' : '#fde047', fill: Math.min(0.65, 0.2 + it.n / 40) }), attribution: 'จุดความร้อน: NASA FIRMS' });
        H.Map.setPoi('rgfires', far ? null : d.items.map(([lat, lng, frp, conf, t, sat, cc, dn]) => ({ lat, lng, frp, conf, t, sat, cc, dn })), {
            event: 'map:clickFire', minPinZoom: 12, max: 60, viewOnly: true, attribution: 'จุดความร้อน: <a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noopener">NASA FIRMS</a>',
            style: it => ({ color: fireColor(it.frp), icon: 'fa-fire', r: it.frp > 30 ? 5.5 : it.frp >= 5 ? 4.2 : 3.2, opacity: it.conf === 'l' ? 0.55 : 0.95, rank: it.frp, strong: it.frp > 30, pinZoom: 12 })
        });
    }
    async function setFires(on) {
        FL.rgFires = on;
        sync(['optFires', 'layerFires'], on);
        const box = $('firesSummary');
        if (!on) { H.Map.setCells('rgfires', null); H.Map.setPoi('rgfires', null); box.innerHTML = '<p class="panel-note">จุดที่ร้อนผิดปกติจากดาวเทียม VIIRS (ไฟป่า การเผาในที่โล่ง) 24 ชม. ล่าสุด ทั้งไทยและประเทศรอบข้าง — ต้นเหตุสำคัญของหมอกควันข้ามพรมแดน</p>'; return; }
        if (!data.fires) box.innerHTML = loadingHtml('กำลังโหลดจุดความร้อนจาก NASA FIRMS…');
        try {
            const d = data.fires = await H.loadFires();
            if (!FL.rgFires) return;
            drawFires();
            const max = Math.max(1, ...Object.values(d.byCountry));
            box.innerHTML = `<p class="layer-count"><strong>${num(d.count)}</strong> จุดความร้อนใน 24 ชม. <small>ดาวเทียม ${esc(d.satellites.join(' · '))}</small></p>
                <ul class="fire-bars">${Object.entries(d.byCountry).map(([cc, n]) => `<li><span>${esc(FIRE_CC[cc] || cc)}</span><i style="--w:${(n / max * 100).toFixed(1)}%;--c:${cc === 'TH' ? '#f97316' : '#fb923c'}"></i><b>${num(n)}</b></li>`).join('')}</ul>
                ${d.cells.length ? `<h3 class="list-title sub">บริเวณที่มีจุดความร้อนหนาแน่น (ช่อง ~27 กม.)</h3><ul class="report-list">${d.cells.slice(0, 6).map((c, i) => `<li><button type="button" data-fire-cell="${i}">
                    <i class="lg-dot" style="--c:${c[2] >= 20 ? '#ef4444' : '#fb923c'}"></i><span><b>${num(c[0], 2)}°, ${num(c[1], 2)}°</b><small>FRP รวม ${num(c[3])} MW</small></span><time>${num(c[2])} จุด</time></button></li>`).join('')}</ul>` : ''}
                <p class="panel-note">${esc(d.note)} · ${esc(d.credit)} · ดึงเมื่อ ${H.fmtDateTime(d.fetchedAt)}${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.rgFires && !data.fires) box.innerHTML = errorHtml('โหลดจุดความร้อนไม่ได้', 'retry-fires');
        }
    }
    const SAT = { S: 'Suomi NPP', 20: 'NOAA-20', 21: 'NOAA-21' };
    const firePopup = it => `<div class="pop"><span class="wchip" style="--w:${fireColor(it.frp)}">จุดความร้อน · FRP ${num(it.frp, 1)} MW</span>
        <h3>${esc(FIRE_CC[it.cc] || it.cc)} · ${num(it.lat, 3)}°, ${num(it.lng, 3)}°</h3>
        <p class="pop-sub">ดาวเทียม ${esc(SAT[it.sat] || it.sat)} ผ่านเมื่อ ${H.fmtDateTime(it.t + ':00+07:00')} (${it.dn === 'N' ? 'กลางคืน' : 'กลางวัน'}) · ความเชื่อมั่น ${it.conf === 'h' ? 'สูง' : it.conf === 'l' ? 'ต่ำ' : 'ปกติ'}</p>
        <p class="pop-sub">จุดที่ร้อนผิดปกติขนาด ~375 ม. — อาจเป็นไฟป่า การเผาในที่โล่ง หรือแหล่งความร้อนอื่น ไม่ได้ยืนยันว่าเป็นไฟป่า</p></div>`;
    const fireCellPopup = it => `<div class="pop"><span class="wchip" style="--w:#fb923c">จุดความร้อน ${num(it.n)} จุด</span>
        <h3>ช่อง ${num(it.lat, 2)}°, ${num(it.lng, 2)}°</h3><p class="pop-sub">FRP รวม ${num(it.f)} MW ใน 24 ชม. · ซูมเข้า (ระดับ 7 ขึ้นไป) เพื่อดูรายจุด</p>
        <button type="button" class="btn btn-sm btn-block" data-goto="${it.lat},${it.lng}"><i class="fa-solid fa-magnifying-glass-plus"></i> ซูมเข้า</button></div>`;
    A.onClick('fire-cell', i => {
        const c = data.fires && data.fires.cells[+i];
        if (!c) return;
        H.Map.focus([c[0], c[1]], 9);
        if (isMobile()) setSnap('peek');
    });
    A.onAction('retry-fires', () => setFires(true));

    /* =====================================================================
     * ฝุ่น PM2.5 ของเมืองในประเทศเพื่อนบ้าน (แบบจำลอง CAMS ผ่าน Open-Meteo)
     * ===================================================================== */
    // เกณฑ์ PM2.5 เฉลี่ย 24 ชม. ของไทย (กรมควบคุมมลพิษ, μg/m³) ใช้สีเดียวกับชั้นคุณภาพอากาศของไทย
    const PM = [[15, '#38bdf8', 'ดีมาก'], [25, '#22c55e', 'ดี'], [37.5, '#facc15', 'ปานกลาง'], [75, '#f97316', 'เริ่มมีผลต่อสุขภาพ'], [Infinity, '#ef4444', 'มีผลต่อสุขภาพ']];
    const pmClass = v => PM.find(x => v <= x[0]);
    function aqSpark(it) {
        const s = it.series.map((v, i) => [i, v]).filter(p => p[1] != null);
        if (s.length < 6) return '';
        const hi = Math.max(...s.map(p => p[1]), 40);
        const xy = s.map(([i, v]) => `${(i / (it.series.length - 1) * 240).toFixed(1)},${(50 - v / hi * 46).toFixed(1)}`).join(' ');
        return `<figure class="lvl-spark pw-spark"><svg viewBox="0 0 240 54" preserveAspectRatio="none" aria-hidden="true">
            <line x1="120" x2="120" y1="0" y2="54" stroke="#64748b" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>
            <polyline points="${xy}" fill="none" stroke="${pmClass(it.pm25)[1]}" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>
            <figcaption>PM2.5 ย้อน 24 ชม. | พยากรณ์ 24 ชม. (เส้นประ = ตอนนี้) · สูงสุดข้างหน้า ${num(it.max24, 1)} μg/m³</figcaption></figure>`;
    }
    const aqPopup = it => `<div class="pop"><span class="wchip" style="--w:${pmClass(it.pm25)[1]}">PM2.5 ${num(it.pm25, 1)} μg/m³ · ${esc(pmClass(it.pm25)[2])}</span>
        <h3>${esc(it.name)}</h3><p class="pop-sub">${esc(data.aq.countries[it.cc] || it.cc)} · ${esc(it.time.replace('T', ' '))} น.${it.aqi != null ? ' · US AQI ' + it.aqi : ''}${it.pm10 != null ? ' · PM10 ' + num(it.pm10, 1) : ''}</p>
        ${aqSpark(it)}<p class="pop-sub">${esc(data.aq.note)}</p></div>`;
    async function setAqRegion(on) {
        FL.rgAq = on;
        sync(['optAqRegion', 'layerAqRegion'], on);
        const box = $('aqRegionSummary');
        if (!on) { H.Map.setPoi('rgaq', null); box.innerHTML = '<p class="panel-note">ค่าฝุ่น PM2.5 จากแบบจำลองของ 42 เมืองในลาว กัมพูชา เมียนมา เวียดนาม มาเลเซีย และจีนตอนใต้ — ดูหมอกควันข้ามพรมแดนคู่กับจุดความร้อน</p>'; return; }
        if (!data.aq) box.innerHTML = loadingHtml('กำลังโหลดค่าฝุ่นของเมืองในประเทศเพื่อนบ้าน…');
        try {
            const d = data.aq = await H.loadRegionAq();
            if (!FL.rgAq) return;
            H.Map.setPoi('rgaq', d.items, { event: 'map:clickAqCity', minPinZoom: 5, max: 50, attribution: 'ฝุ่นเมืองเพื่อนบ้าน: Open-Meteo / CAMS',
                style: it => ({ color: pmClass(it.pm25)[1], label: Math.round(it.pm25), r: 6, rank: it.pm25, strong: it.pm25 > 37.5, pinZoom: 5 }) });
            box.innerHTML = `<p class="layer-count"><strong>${num(d.items.filter(it => it.pm25 > 37.5).length)}</strong> เมืองที่ PM2.5 เกิน 37.5 μg/m³ <small>จาก ${num(d.count)} เมือง</small></p>
                <ul class="report-list">${d.items.slice(0, 10).map(it => `<li><button type="button" data-goto="${it.lat},${it.lng}">
                    <i class="lg-dot" style="--c:${pmClass(it.pm25)[1]}"></i><span><b>${esc(it.name)}</b><small>${esc(d.countries[it.cc] || it.cc)} · พยากรณ์สูงสุด 24 ชม. ${num(it.max24, 1)}</small></span><time>${num(it.pm25, 1)}</time></button></li>`).join('')}</ul>
                <p class="panel-note">${esc(d.note)} · ${esc(d.credit)} · ดึงเมื่อ ${H.fmtDateTime(d.fetchedAt)}${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.rgAq && !data.aq) box.innerHTML = errorHtml('โหลดค่าฝุ่นของเมืองเพื่อนบ้านไม่ได้', 'retry-aqregion');
        }
    }
    A.onAction('retry-aqregion', () => setAqRegion(true));

    A.layer('mekong', { get: () => !!FL.mekong, set: setMekong });
    A.layer('plants', { get: () => !!FL.rgPlants, set: setPlants });
    A.layer('grid', { get: () => !!FL.rgGrid, set: setGrid });
    A.layer('regdams', { get: () => !!FL.rgDams, set: setRegDams });
    A.layer('borders', { get: () => !!FL.rgBorders, set: setBorders });
    A.layer('corridors', { get: () => !!FL.rgCorridors, set: setCorridors });
    A.layer('checkpoints', { get: () => !!FL.rgCp, set: setCheckpoints });
    A.layer('nightlights', { get: () => !!FL.rgNight, set: setNight });
    A.layer('fires', { get: () => !!FL.rgFires, set: setFires });
    A.layer('aqregion', { get: () => !!FL.rgAq, set: setAqRegion });

    A.onClick('mekong', showStation);
    A.onClick('corridor', showCorridor);
    A.onClick('nightcell', showNightCell);
    A.onClick('checkpoint', showCheckpoint);
    A.onAction('retry-checkpoints', loadCheckpoints);
    A.onAction('retry-mekong', loadMekong);
    A.onAction('retry-infra', loadInfra);
    A.onAction('retry-trade', loadTrade);
    A.onAction('retry-night', loadNight);
    A.onAction('region-fit', () => { H.Map.fitKeys(BOUNDS, 7); if (isMobile()) setSnap('peek'); });
    A.onAction('region-all', async () => {
        await Promise.all(REGION_LAYERS.filter(k => !LAYERS[k].get()).map(k => Promise.resolve(LAYERS[k].set(true)).catch(() => {})));
        A.refreshLayerUi();
        H.Map.fitKeys(BOUNDS, 7);
        if (isMobile()) setSnap('peek');
    });
    // เปิดแผง: โหลดข้อมูลของการ์ดทุกใบ (ไม่ขึ้นกับว่าชั้นบนแผนที่เปิดอยู่หรือไม่)
    A.onTopic('region', () => { loadMekong(); loadInfra(); loadTrade(); loadCheckpoints(); loadCorridors(); loadNight(); });
    A.onInit(() => {
        const wire = (ids, fn) => ids.forEach(id => $(id).addEventListener('change', e => Promise.resolve(fn(e.target.checked)).then(A.refreshLayerUi)));
        wire(['optMekong', 'layerMekong'], setMekong);
        wire(['optPlants', 'layerPlants'], setPlants);
        wire(['optGrid', 'layerGrid'], setGrid);
        wire(['optRegDams', 'layerRegDams'], setRegDams);
        wire(['optBorders', 'layerBorders'], setBorders);
        wire(['optCorridors', 'layerCorridors'], setCorridors);
        wire(['optCheckpoints', 'layerCheckpoints'], setCheckpoints);
        wire(['optNight', 'layerNight'], setNight);
        wire(['optFires', 'layerFires'], setFires);
        wire(['optAqRegion', 'layerAqRegion'], setAqRegion);
        H.on('map:clickFire', it => H.Map.popup([it.lat, it.lng], firePopup(it)));
        H.on('map:clickFireCell', it => H.Map.popup([it.lat, it.lng], fireCellPopup(it)));
        H.on('map:clickAqCity', it => H.Map.popup([it.lat, it.lng], aqPopup(it)));
        H.Map.map.on('zoomend', () => { if (FL.rgFires && data.fires) drawFires(); });
        const plantCount = k => (data.infra ? data.infra.items.filter(it => it.k === 'plant' && srcOf(it) === k).length : null);
        A.sub('plants', {
            items: () => Object.keys(SRC).filter(k => !data.infra || plantCount(k) > 0).map(k => ({ v: k, th: SRC[k][0], color: SRC[k][1], icon: SRC[k][2], n: plantCount(k) })),
            get: () => FL.rgPlantSrc,
            apply: set => { FL.rgPlantSrc = set; H.store.set('rgPlantSrc', [...set]); if (FL.rgPlants) setPlants(true); }
        });
        A.sub('regdams', {
            items: () => ['dam', 'water'].map(k => ({ v: k, th: INFRA_KIND[k].th, color: INFRA_KIND[k].color, icon: INFRA_KIND[k].icon, n: data.infra ? data.infra.items.filter(it => it.k === k).length : null })),
            get: () => FL.rgDamKinds,
            apply: set => { FL.rgDamKinds = set; H.store.set('rgDamKinds', [...set]); if (FL.rgDams) setRegDams(true); }
        });
        A.sub('grid', {
            items: () => ['5', '2', '1'].map(k => ({ v: k, th: KV[k][0], color: KV[k][1], icon: 'ic-pylon' })),
            get: () => FL.rgKv,
            apply: set => { FL.rgKv = set; H.store.set('rgKv', [...set]); if (FL.rgGrid) setGrid(true); }
        });
        H.on('map:clickMekong', it => { openCode = it.code; H.Map.popup([it.lat, it.lng], mekongPopup(it)); });
        H.on('map:clickRegionInfra', it => H.Map.popup([it.lat, it.lng], infraPopup(it)));
        H.on('map:clickNightCell', it => H.Map.popup([it.lat, it.lng], nightPopup(it)));
        H.on('map:clickCheckpoint', pl => H.Map.popup([pl.lat, pl.lng], checkpointPopup(pl)));
        H.on('map:clickGrid', ({ data: cls, latlng }) => H.Map.popup([latlng.lat, latlng.lng],
            `<div class="pop"><span class="wchip" style="--w:${KV[cls][1]}">สายส่งไฟฟ้า</span><h3>${KV[cls][0]}</h3><p class="pop-sub">ตามที่บันทึกใน OpenStreetMap — แนวสายอาจไม่ครบทุกเส้น</p></div>`));
        H.on('map:clickCorridor', ({ data: ref, latlng }) => {
            const c = data.corridors && data.corridors.items.find(x => x.ref === ref);
            if (c) H.Map.popup([latlng.lat, latlng.lng], corridorPopup(c));
        });
    });
})();
