/**
 * Camera Hub — ระดับน้ำ: สถานีกรมทรัพยากรน้ำ · คลอง กทม. (POPNIX Flood) · สถานีแม่น้ำ/อัตราการไหล (ThaiWater) · เส้นแม่น้ำ
 *
 * แผง "ระดับน้ำ" ทั้งสามแท็บ การ์ด "แม่น้ำเจ้าพระยาตอนนี้" และชั้นข้อมูล rivers / tw / canals / stations
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, toast, isMobile, setSnap, refreshLayerUi, camImageHtml, nearCamButtons, stationFacts, FL, S, body } = A;

    let waterNet = 'dwr', waterFilter = 'alert';
    let twData = null, canalsData = null, canalsFailed = false, cpyData = null;
    let klong = null;   // แผนผังคลองของ กทม.: เครื่องสูบ ประตูน้ำ ระดับน้ำด้านนอก (ตามรหัสจุดวัดเดียวกับชั้นคลอง) + จุดวัดอัตราการไหล + สถานีสูบน้ำ
    const klongOf = id => (klong && klong.byId.get(Number(id))) || null;
    /** หมุดอัตราการไหลและสถานีสูบน้ำ แสดงคู่กับชั้นคลอง */
    async function setKlongExtras(on) {
        if (!on) { H.Map.setPoi('klongflow', null); return; }
        try {
            const k = await H.loadKlong();
            klong = { ...k, byId: new Map(k.stations.map(s => [s.id, s])) };
            if (!FL.canals) return;
            const items = [...k.flows.map(f => ({ ...f, kind: 'flow' })), ...k.pumps.map(p => ({ ...p, kind: 'pump' }))];
            H.Map.setPoi('klongflow', items, { event: 'map:clickKlong', minPinZoom: 11, max: 40,
                style: it => it.kind === 'flow' ? { color: '#38bdf8', icon: 'fa-arrows-left-right', rank: 2 } : { color: it.running ? '#22c55e' : '#94a3b8', icon: 'fa-fan', rank: 3 },
                attribution: 'คลอง กทม.: <a href="https://weather.bangkok.go.th/KlongMap" target="_blank" rel="noopener">สำนักการระบายน้ำ กทม.</a>' });
        } catch (e) { /* ข้อมูลเสริม — ไม่มีก็ยังแสดงชั้นคลองได้ */ }
    }
    function klongPopupHtml(it) {
        const when = it.t ? H.fmtDateTime(it.t) : '–';
        if (it.kind === 'flow') {
            return `<div class="pop"><span class="wchip" style="--w:#38bdf8">อัตราการไหลในคลอง</span><h3>${esc(it.name)}</h3>
                <div class="facts"><div><small>อัตราการไหล</small><strong>${it.flow != null ? num(Math.abs(it.flow), 1) + ' ลบ.ม./วินาที' : 'ไม่มีค่า'}</strong></div>
                    <div><small>ทิศทาง</small><strong>${it.flow == null ? '–' : it.flow < 0 ? 'ไหลย้อนทิศอ้างอิง' : 'ไหลตามทิศอ้างอิง'}</strong></div>
                    <div><small>ระดับน้ำ</small><strong>${it.wl != null ? it.wl.toFixed(2) + ' ม.รทก.' : '–'}</strong></div><div><small>วัดเมื่อ</small><strong>${when}</strong></div></div>
                <p class="pop-sub">ข้อมูล: สำนักการระบายน้ำ กทม. (แผนผังคลอง)</p>${nearCamButtons(it.lat, it.lng, 2)}</div>`;
        }
        return `<div class="pop"><span class="wchip" style="--w:${it.running ? '#22c55e' : '#94a3b8'}">${it.running ? 'กำลังสูบ ' + num(it.running) + ' เครื่อง' : 'ไม่ได้เดินเครื่องสูบ'}</span><h3>${esc(it.name)}</h3>
            <p class="pop-sub">${it.district ? 'เขต' + esc(it.district) + ' · ' : ''}เครื่องสูบน้ำ ${num(it.pumps)} เครื่อง</p>
            <div class="facts"><div><small>เดินเครื่องอยู่</small><strong>${num(it.running)} จาก ${num(it.pumps)} เครื่อง</strong></div><div><small>รายงานเมื่อ</small><strong>${when}</strong></div></div>
            <p class="pop-sub">ข้อมูล: สำนักการระบายน้ำ กทม. (แผนผังคลอง) — ต้นทางรายงานสถานะเครื่องสูบเฉพาะบางสถานี</p>${nearCamButtons(it.lat, it.lng, 2)}</div>`;
    }

    /* =====================================================================
     * ระดับน้ำ
     * ===================================================================== */
    function stnRow(st, net) {
        const key = net === 'dwr' ? H.stationStatus(st) : H.bkkStatus(st);
        const w = H.WATER[key];
        const cam = net === 'dwr' && S.byKey.get('dwr:' + st.id);
        const val = net === 'dwr'
            ? [st.cap != null && key !== 'nodata' ? st.cap + '%' : '', st.wl != null && key !== 'nodata' ? st.wl.toFixed(2) + ' ม.รทก.' : ''].filter(Boolean).join(' · ')
            : (typeof st.value === 'number' ? st.value.toFixed(2) + ' ' + (st.unit || 'ม.') : '');
        const where = net === 'dwr' ? [st.district && 'อ.' + st.district, st.province].filter(Boolean).join(' ') : [st.district && 'เขต' + st.district, st.river].filter(Boolean).join(' · ');
        return `<li><button type="button" class="stn-row" data-stn="${net}:${esc(st.id)}">
            <span class="sdot" style="--w:${w.color}"></span>
            <span class="cam-txt"><span class="cam-name">${esc(st.name)}</span><span class="cam-sub">${esc(where)}${val ? ' · ' + esc(val) : ''}</span></span>
            <span class="cam-tags"><span class="wchip" style="--w:${w.color}">${w.th}</span>${cam ? '<span class="stn-cam" title="มีกล้องที่สถานี"><i class="fa-solid fa-video"></i></span>' : ''}</span>
        </button></li>`;
    }
    function twRow(it) {
        const w = H.WATER[H.twStatus(it)];
        const trend = it.msl != null && it.prev != null ? it.msl - it.prev : null;
        return `<li><button type="button" class="stn-row" data-tw="${it.id}">
            <span class="sdot" style="--w:${w.color}"></span>
            <span class="cam-txt"><span class="cam-name">${esc((it.code ? it.code + ' · ' : '') + it.name)}</span>
                <span class="cam-sub">${esc([it.river, it.province].filter(Boolean).join(' · '))}${it.q != null ? ' · ' + num(it.q) + ' ลบ.ม./วิ' : ''}</span></span>
            <span class="cam-tags"><span class="wchip" style="--w:${w.color}">${w.th}</span>${trend ? `<span class="trend ${trend > 0 ? 'up' : 'down'}">${trend > 0 ? '▲' : '▼'} ${Math.abs(trend).toFixed(2)} ม.</span>` : ''}</span>
        </button></li>`;
    }
    async function renderWaterTw() {
        document.querySelectorAll('[data-net]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.net === 'tw')));
        if (!twData) {
            $('waterKpis').innerHTML = ''; $('stnList').innerHTML = `<li>${loadingHtml('กำลังโหลดสถานีจาก ThaiWater…')}</li>`; $('waterSub').textContent = 'คลังข้อมูลน้ำแห่งชาติ (สสน.)';
            try { twData = await H.loadThaiWater(); } catch (e) { $('stnList').innerHTML = `<li>${errorHtml('โหลดข้อมูล ThaiWater ไม่ได้', 'retry-tw')}</li>`; return; }
            if (waterNet !== 'tw') return;
        }
        if (!FL.tw) setTw(true);
        const counts = {};
        for (const it of twData.items) { const k = H.twStatus(it); counts[k] = (counts[k] || 0) + 1; }
        $('waterKpis').innerHTML = `<button type="button" class="kpi${waterFilter === 'alert' ? ' on' : ''}" data-wf="alert" aria-pressed="${waterFilter === 'alert'}"><strong>${num((counts.overflow || 0) + (counts.high || 0))}</strong><small>ต้องเฝ้าระวัง</small></button>`
            + `<button type="button" class="kpi${waterFilter === 'flow' ? ' on' : ''}" data-wf="flow" aria-pressed="${waterFilter === 'flow'}"><strong>${num(twData.items.filter(it => it.q != null).length)}</strong><small>มีอัตราการไหล</small></button>`
            + ['overflow', 'high', 'normal', 'low', 'crit_low'].map(k => `<button type="button" class="kpi${waterFilter === k ? ' on' : ''}" data-wf="${k}" aria-pressed="${waterFilter === k}" style="--w:${H.WATER[k].color}"><strong>${num(counts[k])}</strong><small>${H.WATER[k].th}</small></button>`).join('');
        const filtered = twData.items.filter(it => waterFilter === 'alert' ? ['overflow', 'high'].includes(H.twStatus(it)) : waterFilter === 'flow' ? it.q != null : H.twStatus(it) === waterFilter)
            .sort((a, b) => waterFilter === 'flow' ? (b.q || 0) - (a.q || 0) : H.WATER[H.twStatus(b)].rank - H.WATER[H.twStatus(a)].rank || (b.pct || 0) - (a.pct || 0));
        $('stnList').innerHTML = filtered.length ? filtered.slice(0, 150).map(twRow).join('')
            + (filtered.length > 150 ? `<li class="panel-note">แสดง 150 จาก ${num(filtered.length)} สถานี</li>` : '')
            : '<li class="empty"><i class="fa-solid fa-check"></i><strong>ไม่มีสถานีในกลุ่มนี้</strong></li>';
        $('waterSub').textContent = `${num(twData.items.length)} สถานี · ThaiWater (สสน. กรมชลประทาน กฟผ.) · ดึงข้อมูล ${H.fmtTime(twData.fetchedAt)}${twData.stale ? ' (ข้อมูลเดิม)' : ''}`;
    }
    function twPopupHtml(it) {
        const w = H.WATER[H.twStatus(it)];
        const trend = it.msl != null && it.prev != null ? it.msl - it.prev : null;
        const rows = [
            ['อัตราการไหล', it.q != null ? num(it.q) + ' ลบ.ม./วิ' : 'ไม่มีข้อมูล'],
            ['เทียบความจุลำน้ำ', it.pct != null ? num(it.pct, 1) + ' %' : '–'],
            [it.bankText ? it.bankText.replace(' (ม.)', '') : 'เทียบตลิ่ง', it.bank != null ? num(Math.abs(it.bank), 2) + ' ม.' : '–'],
            ['ระดับน้ำ', it.msl != null ? num(it.msl, 2) + ' ม.รทก.' : '–'],
            ['เทียบครั้งก่อน', trend == null ? '–' : trend === 0 ? 'ทรงตัว' : (trend > 0 ? '▲ ขึ้น ' : '▼ ลง ') + Math.abs(trend).toFixed(2) + ' ม.'],
            ['เวลาตรวจวัด', it.time ? H.fmtDateTime(it.time.replace(' ', 'T') + ':00+07:00') : '–']
        ];
        return `<div class="pop pop-wide"><span class="wchip" style="--w:${w.color}">${w.th}</span>
            <h3>${esc((it.code ? it.code + ' · ' : '') + it.name)}</h3>
            <p class="pop-sub">${esc([it.river, it.amphoe && 'อ.' + it.amphoe, it.province && 'จ.' + it.province].filter(Boolean).join(' · '))} · ${esc(it.agency || '')}</p>
            <div class="facts">${rows.map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>
            ${nearCamButtons(it.lat, it.lng, 2, true)}
            <a class="pop-link" href="https://sites.research.google/floods/l/${it.lat}/${it.lng}/11" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> พยากรณ์น้ำในแม่น้ำของ Google Flood Hub ที่จุดนี้</a></div>`;
    }
    function showTw(id) {
        const it = twData && twData.items.find(x => String(x.id) === String(id));
        if (!it) return;
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 12));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([it.lat, it.lng], twPopupHtml(it)), 350);
    }
    /** ชั้นสถานีแม่น้ำ/อัตราการไหล (ThaiWater) */
    async function setTw(on) {
        FL.tw = on;
        sync(['layerTw'], on);
        if (!on) { H.Map.setFlowStations(null); return; }
        try {
            twData = await H.loadThaiWater();
            if (FL.tw) H.Map.setFlowStations(twData.items);
        } catch (e) { toast('โหลดสถานีจาก ThaiWater ไม่ได้ในขณะนี้'); FL.tw = false; sync(['layerTw'], false); refreshLayerUi(); }
    }
    /** เส้นแม่น้ำ + ทิศน้ำไหล (สีตามสถานี ThaiWater บนแม่น้ำสายเดียวกัน) */
    async function setRivers(on) {
        FL.rivers = on;
        sync(['optRivers', 'layerRivers'], on);
        if (!on) { H.Map.setRivers(null); return; }
        try {
            const [rivers, tw] = await Promise.all([H.loadRivers(), H.loadThaiWater().catch(() => null)]);
            if (!FL.rivers) return;
            if (tw) twData = tw;
            H.Map.setRivers(rivers, tw ? tw.items : []);
            if (!tw) toast('โหลดสถานะสถานีไม่ได้ — แสดงเส้นแม่น้ำแบบไม่มีสี');
        } catch (e) { toast('โหลดเส้นแม่น้ำไม่ได้ในขณะนี้'); sync(['optRivers', 'layerRivers'], false); FL.rivers = false; }
    }

    /* =====================================================================
     * POPNIX Flood (ข้อมูลเปิด): คลอง กทม. · แม่น้ำเจ้าพระยา · ฝนรายสถานี
     * ===================================================================== */
    /** กราฟเส้นขนาดเล็กเป็น SVG — values เรียงเก่า→ใหม่ (null = ไม่มีค่า เว้นช่วง) · lines = เส้นเกณฑ์แนวนอน [{ v, color }] */
    function lineChartSvg(values, { w = 236, h = 70, color = '#38bdf8', lines = [], labels = [] } = {}) {
        const nums = values.filter(v => v != null);
        if (nums.length < 2) return '<p class="pop-sub">ยังไม่มีค่าพอสำหรับวาดกราฟ</p>';
        let lo = Math.min(...nums), hi = Math.max(...nums);
        // เส้นเกณฑ์ที่อยู่ใกล้ช่วงข้อมูลให้เห็นด้วย (ไกลเกินไม่ดึงสเกลจนเส้นกราฟแบน)
        const span = Math.max(hi - lo, 0.1);
        for (const l of lines) if (l.v != null && l.v > lo - span * 1.5 && l.v < hi + span * 1.5) { lo = Math.min(lo, l.v); hi = Math.max(hi, l.v); }
        const pad = Math.max((hi - lo) * 0.12, 0.02); lo -= pad; hi += pad;
        const x = i => (i / (values.length - 1)) * (w - 8) + 4;
        const y = v => (h - 16) - ((v - lo) / (hi - lo)) * (h - 22) + 3;
        let d = '', pen = false, last = 0;
        values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; last = i; });
        return `<svg class="mini-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="กราฟระดับน้ำย้อนหลัง">
            ${lines.filter(l => l.v != null && l.v >= lo && l.v <= hi).map(l => `<line x1="0" x2="${w}" y1="${y(l.v).toFixed(1)}" y2="${y(l.v).toFixed(1)}" stroke="${l.color}" stroke-width="1" stroke-dasharray="4 3" opacity="0.85"/>`).join('')}
            <path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
            <circle cx="${x(last).toFixed(1)}" cy="${y(values[last]).toFixed(1)}" r="2.8" fill="${color}" stroke="#0b1220" stroke-width="1"/>
            ${labels.length ? `<text x="4" y="${h - 3}" class="mc-t">${esc(labels[0])}</text><text x="${w - 4}" y="${h - 3}" class="mc-t" text-anchor="end">${esc(labels[1])}</text>` : ''}
        </svg>`;
    }
    const canalTrend = st => st.online !== false && st.delta != null && st.trend && st.trend !== 'flat'
        ? `<span class="trend ${st.trend}">${st.trend === 'up' ? '▲' : '▼'} ${Math.abs(st.delta * 100).toFixed(0)} ซม./ชม.</span>` : '';
    function canalRow(st) {
        const lv = H.CANAL[H.canalLevel(st)];
        return `<li><button type="button" class="stn-row" data-canal="${esc(st.id)}">
            <span class="sdot" style="--w:${lv.color}"></span>
            <span class="cam-txt"><span class="cam-name">${esc(st.name)}</span><span class="cam-sub">${esc(st.river || '')}${st.wl != null ? ' · ' + st.wl.toFixed(2) + ' ม.รทก.' : ''}${st.online === false && st.measured_at ? ' · ค่าล่าสุด ' + H.fmtDateTime(H.thaiTime(st.measured_at)) : ''}</span></span>
            <span class="cam-tags"><span class="wchip" style="--w:${lv.color}">${st.online === false ? 'ไม่ส่งค่า' : lv.th}</span>${canalTrend(st)}</span>
        </button></li>`;
    }
    /** แท็บ "คลอง กทม." — จุดวัดของสำนักการระบายน้ำ พร้อมแนวโน้มเทียบ 1 ชม.ก่อน (ต้นทางดึงไม่ได้จะกลับไปใช้ชุดเดิม) */
    function renderWaterCanals() {
        document.querySelectorAll('[data-net]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.net === 'bkk')));
        H.Map.setStationNet('none');   // จุดคลองวาดจากชั้น canals แทนหมุดสถานีชุดเดิม
        if (!canalsData) {
            $('waterKpis').innerHTML = ''; $('stnList').innerHTML = `<li>${loadingHtml('กำลังโหลดระดับน้ำคลอง…')}</li>`; $('waterSub').textContent = 'สำนักการระบายน้ำ กทม. ผ่าน POPNIX Flood';
            setCanals(true);
            return;
        }
        if (!FL.canals) setCanals(true);
        const list = canalsData.stations, sum = canalsData.summary || {};
        const level = H.canalLevel, live = st => level(st) !== 'none';
        const count = {};
        for (const st of list) count[level(st)] = (count[level(st)] || 0) + 1;
        const kpi = (key, n, label, color) => `<button type="button" class="kpi${waterFilter === key ? ' on' : ''}" data-wf="${key}" aria-pressed="${waterFilter === key}"${color ? ` style="--w:${color}"` : ''}><strong>${num(n)}</strong><small>${label}</small></button>`;
        $('waterKpis').innerHTML = kpi('alert', (count.crit || 0) + (count.warn || 0), 'ต้องเฝ้าระวัง') + kpi('up', list.filter(st => live(st) && st.trend === 'up').length, 'น้ำกำลังขึ้น', '#fca5a5')
            + kpi('crit', count.crit, 'วิกฤต', H.CANAL.crit.color) + kpi('warn', count.warn, 'เฝ้าระวัง', H.CANAL.warn.color)
            + kpi('ok', count.ok, 'ต่ำกว่าเกณฑ์', H.CANAL.ok.color) + kpi('off', (count.unk || 0) + (count.none || 0), 'ไม่มีเกณฑ์/ไม่ส่งค่า', H.CANAL.none.color);
        const match = st => waterFilter === 'alert' ? (level(st) === 'crit' || level(st) === 'warn') : waterFilter === 'up' ? live(st) && st.trend === 'up'
            : waterFilter === 'off' ? (level(st) === 'unk' || level(st) === 'none') : level(st) === waterFilter;
        const filtered = list.filter(match).sort((a, b) => H.CANAL[level(b)].rank - H.CANAL[level(a)].rank || (b.delta || 0) - (a.delta || 0));
        $('stnList').innerHTML = filtered.length ? filtered.slice(0, 150).map(canalRow).join('')
            + (filtered.length > 150 ? `<li class="panel-note">แสดง 150 จาก ${num(filtered.length)} จุดวัด</li>` : '')
            : '<li class="empty"><i class="fa-solid fa-check"></i><strong>ไม่มีจุดวัดในกลุ่มนี้</strong></li>';
        $('waterSub').textContent = `${num(list.length)} จุดวัด · สนน. กทม. ${canalsData.via === 'bma' ? '(ตรงจาก กทม. — POPNIX ดึงไม่ได้)' : 'ผ่าน POPNIX Flood'} · วัดล่าสุด ${sum.latest ? H.fmtTime(H.thaiTime(sum.latest)) : '–'}${sum.stale || canalsData.stale ? ' (ข้อมูลไม่สด)' : ''}`;
    }
    async function setCanals(on) {
        FL.canals = on;
        sync(['layerCanals'], on);
        if (!on) { H.Map.setCanals(null); setKlongExtras(false); return; }
        try {
            canalsData = await H.loadCanals();
            canalsFailed = false;
            if (FL.canals) H.Map.setCanals(canalsData.stations);
            if (FL.canals) setKlongExtras(true);
        } catch (e) {
            if (!canalsData) { canalsFailed = true; FL.canals = false; sync(['layerCanals'], false); refreshLayerUi(); toast('โหลดระดับน้ำคลองไม่ได้ทั้งจาก POPNIX Flood และ กทม. — ใช้ข้อมูลชุดเดิมแทน'); }
        }
        if (body.dataset.topic === 'water' && waterNet === 'bkk') renderWater();
    }
    /* ---- เส้นคลอง กทม.–ปริมณฑล และทิศน้ำไหล (OpenStreetMap + ระดับน้ำของจุดวัด กทม.) ---- */
    let canalLineInfo = null;
    async function setCanalLines(on) {
        FL.canallines = on;
        sync(['optCanalLines', 'layerCanalLines'], on);
        const note = $('canalLinesNote');
        if (!on) { H.Map.setCanalLines(null); note.textContent = ''; return; }
        try {
            const [lines, canals] = await Promise.all([H.loadCanalLines(), H.loadCanals().catch(() => null)]);
            if (!FL.canallines) return;
            if (canals) canalsData = canals;
            canalLineInfo = H.Map.setCanalLines(lines, canals ? canals.stations : []);
            note.textContent = canals
                ? `${num(canalLineInfo.canals)} คลอง · ${num(canalLineInfo.withStations)} เส้นมีจุดวัดระดับน้ำ · ${num(canalLineInfo.withDirection)} เส้นแสดงทิศน้ำไหล (ซูมเข้าเพื่อเห็นลายน้ำไหล) — แตะเส้นคลองเพื่อดูชื่อและจุดวัด`
                : `${num(canalLineInfo.canals)} คลอง · โหลดระดับน้ำของจุดวัดไม่ได้ จึงแสดงเฉพาะแนวคลอง`;
        } catch (e) { toast('โหลดเส้นคลองไม่ได้ในขณะนี้'); FL.canallines = false; sync(['optCanalLines', 'layerCanalLines'], false); }
    }
    function canalLinePopupHtml({ name, km, stations, span }) {
        const wl = st => (st.wl != null && st.online !== false ? st.wl.toFixed(2) + ' ม.รทก.' : 'ไม่มีค่า');
        let flow = '<p class="pop-desc">ช่วงนี้มีจุดวัดระดับน้ำไม่ถึง 2 จุด จึงไม่ทราบทิศน้ำไหล</p>';
        if (span.dir != null && span.a && span.b) {
            const [hi, lo] = span.a.wl >= span.b.wl ? [span.a, span.b] : [span.b, span.a];
            flow = span.dir
                ? `<p class="pop-desc"><i class="fa-solid fa-arrow-right-long"></i> น้ำไหลจาก <b>${esc(hi.name)}</b> (${wl(hi)}) ไปทาง <b>${esc(lo.name)}</b> (${wl(lo)}) — ระดับต่างกัน ${Math.round(Math.abs(hi.wl - lo.wl) * 100)} ซม.</p>`
                : `<p class="pop-desc">ระดับน้ำที่ ${esc(span.a.name)} และ ${esc(span.b.name)} ต่างกันไม่ถึง 2 ซม. — น้ำเกือบนิ่งหรือไหลช้ามาก</p>`;
        }
        const rows = stations.slice(0, 8).map(st => { const lv = H.CANAL[H.canalLevel(st)]; return `<button type="button" class="btn btn-sm btn-block" data-canal="${esc(st.id)}"><i class="lg-dot" style="--c:${lv.color}"></i> ${esc(st.name)} · ${esc(wl(st))}</button>`; }).join('');
        return `<div class="pop"><span class="wchip" style="--w:${span.st ? H.CANAL[H.canalLevel(span.st)].color : '#38bdf8'}">${span.st ? esc(H.CANAL[H.canalLevel(span.st)].th) : 'ไม่มีจุดวัดบนคลองนี้'}</span>
            <h3>${esc(name)}</h3><p class="pop-sub">ยาวรวมประมาณ ${num(km, 1)} กม. (เฉพาะในพื้นที่ กทม.–ปริมณฑล)</p>
            ${stations.length ? flow + `<div class="pop-cams"><small>จุดวัดระดับน้ำบนคลองนี้</small>${rows}</div>` : ''}
            <p class="pop-sub">ทิศน้ำไหลคำนวณจากระดับน้ำของจุดวัดสองจุดที่คร่อมช่วงนี้ (สูง → ต่ำ) เป็นค่าโดยประมาณ ประตูระบายน้ำหรือเครื่องสูบระหว่างทางทำให้ต่างจากนี้ได้ · แนวคลอง © OpenStreetMap</p></div>`;
    }
    function canalPopupHtml(st) {
        const lv = H.CANAL[H.canalLevel(st)];
        const at = H.thaiTime(st.measured_at);
        const rows = [
            ['ระดับน้ำ', st.wl != null ? st.wl.toFixed(2) + ' ม.รทก.' : 'ไม่มีค่า'],
            ['เทียบ 1 ชม.ก่อน', st.delta == null ? '–' : st.trend === 'flat' ? 'ทรงตัว' : (st.trend === 'up' ? '▲ ขึ้น ' : '▼ ลง ') + Math.abs(st.delta * 100).toFixed(0) + ' ซม.'],
            ['เฝ้าระวัง / วิกฤต', (st.warn != null ? st.warn.toFixed(2) : '–') + ' / ' + (st.crit != null ? st.crit.toFixed(2) : '–') + ' ม.'],
            ['ระดับตลิ่ง', st.bank != null ? st.bank.toFixed(2) + ' ม.รทก.' : '–'],
            ['สูงสุดวันนี้', st.max_day != null ? st.max_day.toFixed(2) + ' ม.' : '–'],
            ['วัดเมื่อ', at ? H.fmtDateTime(at) : '–']
        ];
        // จากแผนผังคลองของ กทม.: จุดที่เป็นสถานีสูบน้ำ/ประตูระบายน้ำ และระดับน้ำด้านนอกประตู
        const k = klongOf(st.id);
        if (k && (k.pumps || k.gates)) rows.push(['เครื่องสูบ / ประตูน้ำ', `${num(k.pumps)} เครื่อง / ${num(k.gates)} บาน`]);
        if (k && k.wlOut != null) rows.push(['ระดับน้ำด้านนอก', k.wlOut.toFixed(2) + ' ม.รทก.' + (k.critOut != null && k.wlOut >= k.critOut ? ' (เกินวิกฤต)' : k.warnOut != null && k.wlOut >= k.warnOut ? ' (เฝ้าระวัง)' : '')]);
        return `<div class="pop pop-wide"><span class="wchip" style="--w:${lv.color}">${st.online === false ? 'ไม่ส่งค่าเกิน 3 ชม. — ค่าด้านล่างเป็นค่าล่าสุดที่ได้' : lv.th}</span>
            <h3>${esc(st.name)}</h3>
            <p class="pop-sub">${esc(st.river || 'จุดวัดระดับน้ำคลอง')}</p>
            <div class="facts">${rows.map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>
            <div class="chart-box" id="canalChart" data-id="${esc(st.id)}"><small>6 ชั่วโมงล่าสุด · เส้นประ = เกณฑ์เฝ้าระวัง/วิกฤต</small>${lineChartSvg(st.spark || [], { color: lv.color, lines: [{ v: st.warn, color: H.CANAL.warn.color }, { v: st.crit, color: H.CANAL.crit.color }] })}</div>
            ${nearCamButtons(st.lat, st.lng, 2, true)}
            <p class="pop-sub">ข้อมูล: สำนักการระบายน้ำ กทม. ผ่าน <a href="https://flood.pop.in.th/" target="_blank" rel="noopener">POPNIX Flood</a> · ค่าของจุดวัดเท่านั้น ไม่ใช่ประกาศทางการ</p></div>`;
    }
    /** เปิด popup ด้วยกราฟ 6 ชม. ที่มีอยู่แล้ว แล้วเปลี่ยนเป็นกราฟ 24 ชม. เมื่อโหลดเสร็จ (สูงเท่าเดิม popup ไม่ขยับ) */
    async function openCanal(st) {
        H.Map.popup([st.lat, st.lng], canalPopupHtml(st));
        try {
            const hist = await H.loadCanalHistory(st.id, 24);
            const box = document.getElementById('canalChart');
            const pts = (hist.points || []).filter(p => p.wl != null);
            if (!box || box.dataset.id !== String(st.id) || pts.length < 3) return;
            const lv = H.CANAL[H.canalLevel(st)];
            box.innerHTML = `<small>24 ชั่วโมงล่าสุด · เส้นประ = เกณฑ์เฝ้าระวัง/วิกฤต</small>` + lineChartSvg(hist.points.map(p => p.wl), {
                color: lv.color, lines: [{ v: st.warn, color: H.CANAL.warn.color }, { v: st.crit, color: H.CANAL.crit.color }],
                labels: [H.fmtDateTime(H.thaiTime(pts[0].t)), H.fmtTime(H.thaiTime(pts[pts.length - 1].t)) + ' น.']
            });
        } catch (e) { /* กราฟ 6 ชม. ยังอยู่ */ }
    }
    function showCanal(id) {
        const st = canalsData && canalsData.stations.find(x => String(x.id) === String(id));
        if (!st) return;
        if (!H.hasLL(st)) { toast('ต้นทางไม่ได้ให้พิกัดของจุดวัดนี้ จึงแสดงบนแผนที่ไม่ได้'); return; }
        H.Map.focus([st.lat, st.lng], Math.max(H.Map.map.getZoom(), 13));
        if (isMobile()) setSnap('peek');
        setTimeout(() => openCanal(st), 350);
    }
    /** การ์ด "แม่น้ำเจ้าพระยาตอนนี้" บนแผงระดับน้ำ: การระบายท้ายเขื่อน อัตราการไหลผ่านกรุงเทพฯ สถานีที่ใกล้ตลิ่งสุด และน้ำขึ้นสูงสุดวันนี้ */
    async function renderCpyCard() {
        const box = $('cpyCard');
        const [cpy, canals] = await Promise.all([H.loadChaoPhraya().catch(() => null), H.loadCanals().catch(() => null)]);
        if (cpy) cpyData = cpy;
        if (canals && !canalsData) canalsData = canals;
        if (!cpyData) { box.hidden = true; return; }
        const d = cpyData, cells = [];
        const dam = d.notes && d.notes.dam_release;
        const flow = (d.flows || []).find(f => f.river === 'แม่น้ำเจ้าพระยา' && f.flow != null);
        const worst = d.summary && d.summary.worst;
        const tide = canals && canals.summary && canals.summary.tide;
        if (dam && dam.v != null) cells.push(['ระบายท้ายเขื่อนเจ้าพระยา', num(Number(dam.v)) + ' ลบ.ม./วิ', 'สถานี C.13 · ' + H.fmtTime(H.thaiTime(dam.as_of)) + ' น.']);
        if (flow) cells.push(['ไหลผ่าน' + flow.name, num(flow.flow) + ' ลบ.ม./วิ', (flow.speed != null ? 'เร็ว ' + flow.speed.toFixed(1) + ' ม./วิ · ' : '') + H.fmtTime(H.thaiTime(flow.measured_at)) + ' น.']);
        if (worst && worst.diff != null) cells.push([worst.diff > 0 ? 'สูงกว่าตลิ่งมากที่สุด' : 'ใกล้ตลิ่งที่สุด', (worst.diff > 0 ? '+' : '') + worst.diff.toFixed(2) + ' ม.', worst.name]);
        if (tide) {
            // น้ำขึ้นสูงสุดรอบถัดไปของวันนี้ (ถ้าผ่านไปแล้วทั้งสองรอบ แสดงรอบค่ำ)
            const nowHm = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
            const next = [tide.high_am, tide.high_pm].filter(Boolean).find(t => t.t >= nowHm) || tide.high_pm || tide.high_am;
            if (next) cells.push(['น้ำทะเลหนุนสูงสุด' + (next.t >= nowHm ? 'รอบถัดไป' : 'วันนี้'), next.t + ' น.', (next.v > 0 ? '+' : '') + Number(next.v).toFixed(2) + ' ม.รทก.']);
        }
        if (!cells.length) { box.hidden = true; return; }
        box.innerHTML = `<div class="card-head"><strong>แม่น้ำเจ้าพระยาตอนนี้</strong><span class="src-tag">สสน. · กทม.</span></div>
            <div class="facts facts-sub">${cells.map(([k, v, sub]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong><small>${esc(sub)}</small></div>`).join('')}</div>
            <p class="panel-note">ข้อมูล สสน. และสำนักการระบายน้ำ กทม. ผ่าน <a href="https://flood.pop.in.th/" target="_blank" rel="noopener">POPNIX Flood</a>${d.stale ? ' · ข้อมูลเดิม (รอบล่าสุดดึงไม่สำเร็จ)' : ''} · ไม่ใช่ประกาศทางการ</p>`;
        box.hidden = false;
    }

    function renderWater() {
        if ($('cpyCard').hidden && !cpyData) renderCpyCard();
        if (waterNet === 'tw') { renderWaterTw(); return; }
        if (waterNet === 'bkk' && !canalsFailed) { renderWaterCanals(); return; }
        H.Map.setStationNet(waterNet);
        const list = waterNet === 'dwr' ? S.stations : S.bkkStations;
        const status = st => waterNet === 'dwr' ? H.stationStatus(st) : H.bkkStatus(st);
        const counts = {};
        for (const st of list) { const k = status(st); counts[k] = (counts[k] || 0) + 1; }
        const kpis = waterNet === 'dwr' ? ['overflow', 'high', 'normal', 'low', 'crit_low', 'nodata'] : ['overflow', 'high', 'normal', 'nodata'];
        const label = k => (waterNet === 'bkk' && k === 'overflow') ? 'วิกฤต' : (waterNet === 'bkk' && k === 'high') ? 'เฝ้าระวัง' : H.WATER[k].th;
        $('waterKpis').innerHTML = `<button type="button" class="kpi${waterFilter === 'alert' ? ' on' : ''}" data-wf="alert" aria-pressed="${waterFilter === 'alert'}"><strong>${((counts.overflow || 0) + (counts.high || 0)).toLocaleString('th-TH')}</strong><small>ต้องเฝ้าระวัง</small></button>`
            + kpis.map(k => `<button type="button" class="kpi${waterFilter === k ? ' on' : ''}" data-wf="${k}" aria-pressed="${waterFilter === k}" style="--w:${H.WATER[k].color}"><strong>${(counts[k] || 0).toLocaleString('th-TH')}</strong><small>${label(k)}</small></button>`).join('');
        const filtered = list.filter(st => waterFilter === 'alert' ? ['overflow', 'high'].includes(status(st)) : status(st) === waterFilter)
            .sort((a, b) => H.WATER[status(b)].rank - H.WATER[status(a)].rank || (b.cap || b.value || 0) - (a.cap || a.value || 0));
        $('stnList').innerHTML = filtered.length ? filtered.slice(0, 150).map(st => stnRow(st, waterNet)).join('')
            + (filtered.length > 150 ? `<li class="panel-note">แสดง 150 จาก ${filtered.length.toLocaleString('th-TH')} สถานี</li>` : '')
            : '<li class="empty"><i class="fa-solid fa-check"></i><strong>ไม่มีสถานีในกลุ่มนี้</strong></li>';
        const h = S.health.water;
        $('waterSub').textContent = list.length
            ? `${list.length.toLocaleString('th-TH')} สถานี · ${waterNet === 'dwr' ? 'กรมทรัพยากรน้ำ' : 'สำนักการระบายน้ำ กทม.'}${h && h.at && waterNet === 'dwr' ? ' · ดึงข้อมูล ' + H.fmtTime(h.at) : ''}`
            : 'กำลังโหลด…';
        document.querySelectorAll('[data-net]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.net === waterNet)));
    }
    function stationPopupHtml(net, st) {
        const key = net === 'dwr' ? H.stationStatus(st) : H.bkkStatus(st);
        const w = H.WATER[key];
        const cam = net === 'dwr' && S.byKey.get('dwr:' + st.id);
        let body = '';
        if (net === 'dwr') body = stationFacts(st).html;
        else body = `<div class="facts"><div><small>ระดับน้ำ</small><strong>${typeof st.value === 'number' ? st.value.toFixed(2) + ' ' + esc(st.unit || 'ม.') : '–'}</strong></div>
            <div><small>เกณฑ์เฝ้าระวัง</small><strong>${st.warning != null ? st.warning : '–'}</strong></div>
            <div><small>เวลา</small><strong>${st.observedAt ? H.fmtTime(st.observedAt) : '–'}</strong></div></div>`;
        let action = '';
        if (cam) action = `${camImageHtml(cam)}<button type="button" class="btn btn-sm btn-primary btn-block" data-open="${esc(cam.key)}"><i class="fa-solid fa-video"></i> ดูกล้องที่สถานีนี้</button>`;
        else {
            const ll = [Number(st.lat), Number(st.lng)];
            const near = S.cameras.map(c => ({ c, d: H.km(ll, [c.lat, c.lng]) })).sort((a, b) => a.d - b.d)[0];
            if (near && near.d < 15) action = `<button type="button" class="btn btn-sm btn-block" data-open="${esc(near.c.key)}"><i class="fa-solid fa-video"></i> กล้องใกล้สุด ${H.fmtDist(near.d)} · ${esc(near.c.name)}</button>`;
        }
        return `<div class="pop"><span class="wchip" style="--w:${w.color}">${w.th}</span><h3>${esc(st.name)}</h3>
            <p class="pop-sub">${esc(net === 'dwr' ? [st.district && 'อ.' + st.district, st.province].filter(Boolean).join(' จ.') : [st.district && 'เขต' + st.district, st.river].filter(Boolean).join(' · '))}</p>
            ${body}${action}</div>`;
    }
    function showStation(net, id) {
        const st = net === 'dwr' ? S.stationById.get(id) : S.bkkStations.find(s => String(s.id) === id);
        if (!st) return;
        const ll = [Number(st.lat), Number(st.lng)];
        if (!$('layerStations').checked) setStations(true);
        H.Map.focus(ll, Math.max(H.Map.map.getZoom(), 13));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup(ll, stationPopupHtml(net, st)), 350);
    }

    function setStations(on) {
        $('layerStations').checked = on;
        H.Map.setStationsVisible(on);
    }

    /* ---- ลงทะเบียน ---- */
    A.layer('rivers', { get: () => FL.rivers, set: on => setRivers(on) });
    A.layer('tw', { get: () => FL.tw, set: on => setTw(on) });
    A.layer('canals', { get: () => FL.canals, set: on => setCanals(on) });
    A.layer('canallines', { get: () => !!FL.canallines, set: on => setCanalLines(on) });
    A.layer('stations', { get: () => $('layerStations').checked, set: on => setStations(on) });
    A.onTopic('water', renderWater);
    A.onClick('stn', value => { const [net, ...id] = value.split(':'); showStation(net, id.join(':')); });
    A.onClick('tw', showTw);
    A.onClick('canal', showCanal);
    A.onAction('retry-tw', () => { twData = null; renderWater(); });
    A.onInit(() => {
        $('waterKpis').addEventListener('click', e => { const b = e.target.closest('[data-wf]'); if (b) { waterFilter = b.dataset.wf; renderWater(); } });
        document.querySelectorAll('[data-net]').forEach(b => b.addEventListener('click', () => { waterNet = b.dataset.net; waterFilter = 'alert'; renderWater(); }));
        $('layerCanals').addEventListener('change', e => setCanals(e.target.checked));
        for (const id of ['optRivers', 'layerRivers']) $(id).addEventListener('change', e => setRivers(e.target.checked));
        for (const id of ['optCanalLines', 'layerCanalLines']) $(id).addEventListener('change', e => setCanalLines(e.target.checked));
        H.on('map:clickCanalLine', info => H.Map.popup(info.latlng, canalLinePopupHtml(info)));
        $('layerTw').addEventListener('change', e => setTw(e.target.checked));
        $('layerStations').addEventListener('change', e => setStations(e.target.checked));
        H.on('map:clickStation', ({ net, st }) => {
            const cam = net === 'dwr' && S.byKey.get('dwr:' + st.id);
            H.Map.popup([Number(st.lat), Number(st.lng)], stationPopupHtml(net, st));
            if (cam && !isMobile()) H.Map.hover(cam);
        });
        H.on('map:clickTw', it => H.Map.popup([it.lat, it.lng], twPopupHtml(it)));
        H.on('map:clickCanal', openCanal);
        H.on('map:clickKlong', it => H.Map.popup([it.lat, it.lng], klongPopupHtml(it)));
        const rerender = () => { if (body.dataset.topic === 'water') renderWater(); };
        H.on('stations', rerender);
        H.on('bkkStations', rerender);
    });

    Object.assign(A, { renderCpyCard, lineChartSvg, stnRow });
})();
