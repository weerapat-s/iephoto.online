/**
 * Camera Hub — คาดการณ์ฝนล่วงหน้า 3 ชั่วโมง จากเรดาร์รวมของกรมอุตุนิยมวิทยา (ระบบของ สทนช.) — api/nowcast.php
 *
 * การ์ดในแผง "ฝนและพายุ": ฝนที่ตำแหน่งของเครื่อง (หรือจุดกลางแผนที่) รายช่วง 15 นาที · จังหวัดที่ฝนตก/กำลังจะตก
 * ชั้นข้อมูล nowcast: ภาพเรดาร์ของเวลาที่เลือก (ตอนนี้ ถึง +3 ชม.) วางบนแผนที่ครั้งละภาพเดียว
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, FL, body } = A;
    const RAIN = H.RAIN_NOW;
    let data = null, overlay = null, overlayUrl = '', point = null, pointAt = null;
    FL.nowcastOffset = 60;

    /*
     * เวลา: ต้นทางนับ "ตอนนี้" จากรอบข้อมูลของตัวเอง ซึ่งมักช้ากว่าเวลาจริง 1–3 ชม. — ที่นี่ทุกอย่างนับจากนาฬิกาของเครื่อง
     * ปุ่ม "ตอนนี้ / +1 ชม." = ภาพที่ใกล้ (เวลาจริง + ช่วงที่เลือก) ที่สุด · ไม่มีภาพในระยะ 20 นาที = ต้นทางยังไม่มีผลคาดการณ์ของช่วงนั้น
     */
    const TOLERANCE = 20 * 60;
    const nowSec = () => Date.now() / 1000;
    function pickFrame(d, offset) {
        const target = nowSec() + offset * 60;
        const f = d.frames.reduce((best, x) => (Math.abs(x.t - target) < Math.abs(best.t - target) ? x : best), d.frames[0]);
        return { f, ok: Math.abs(f.t - target) <= TOLERANCE };
    }
    const frameOf = d => pickFrame(d, FL.nowcastOffset).f;
    /** ช่วงที่เลือกไว้ไม่มีภาพ (ต้นทางล่าช้า) → ถอยไปช่วงที่ไกลที่สุดที่ยังมีภาพ */
    function settleOffset(d) {
        if (!d.frames.length || pickFrame(d, FL.nowcastOffset).ok) return;
        const alt = [120, 60, 30, 0].find(o => o < FL.nowcastOffset && pickFrame(d, o).ok);
        if (alt != null) FL.nowcastOffset = alt;
    }
    const clock = t => H.fmtTime(t * 1000);
    const span = min => (min >= 60 ? Math.floor(min / 60) + ' ชม.' + (min % 60 ? ' ' + (min % 60) + ' นาที' : '') : min + ' นาที');
    function clearOverlay() { if (overlay) { H.Map.map.removeLayer(overlay); overlay = null; overlayUrl = ''; } }
    function drawOverlay(d) {
        if (!d.frames.length || !d.bounds) { clearOverlay(); return; }
        const f = frameOf(d);
        // c = รอบข้อมูลของต้นทาง: ภาพคาดการณ์ของเวลาเดียวกันเปลี่ยนเมื่อมีรอบใหม่
        const url = `./api/nowcast.php?frame=${f.t}&w=${H.PERF.light ? 1024 : 1536}&c=${Math.round(Date.parse(d.base) / 1000) || 0}`;
        if (url === overlayUrl) return;
        const next = L.imageOverlay(url, d.bounds, { opacity: 0.78, interactive: false, className: 'nowcast-img', pane: 'weather',
            attribution: 'คาดการณ์ฝน: <a href="https://clpp-radar.onwr.go.th/" target="_blank" rel="noopener">สทนช. · กรมอุตุนิยมวิทยา</a>' });
        const old = overlay;
        overlay = next; overlayUrl = url;
        // เก็บไว้บนแผนที่ครั้งละภาพเดียว: ภาพเดิมถูกถอดเมื่อภาพใหม่โหลดเสร็จ (หรือโหลดไม่ได้)
        const drop = () => { if (old) H.Map.map.removeLayer(old); };
        next.once('load', drop); next.once('error', drop);
        next.addTo(H.Map.map);
    }

    /** ฝนที่จุดเดียว: แท่งรายช่วง 15 นาทีตามเวลาจริงของแต่ละช่วง · เส้นประ = เวลาปัจจุบัน */
    function pointHtml(p, label) {
        const now = nowSec(), line = p.timeline;
        let ni = -1;
        line.forEach((x, i) => { if (Math.abs(x.t - now) <= 22 * 60 && (ni < 0 || Math.abs(x.t - now) < Math.abs(line[ni].t - now))) ni = i; });
        const top = Math.max(10, ...line.map(x => x.mm));
        const bars = line.map((x, i) => `<i class="${i === ni ? 'now' : x.t < now ? 'past' : ''}" style="--h:${x.mm > 0 ? Math.max(12, Math.round(Math.sqrt(x.mm / top) * 100)) : 4}%;--c:${x.level ? RAIN[x.level].color : 'rgba(148,163,184,.35)'}" title="${clock(x.t)} น.: ${num(x.mm, 1)} มม./ชม."></i>`).join('');
        const future = line.filter(x => x.t - now > 7.5 * 60), last = line[line.length - 1];
        const cur = ni >= 0 ? line[ni] : null;
        const inMin = x => Math.max(5, Math.round((x.t - now) / 300) * 5);
        let headline;
        if (!future.length) headline = `ผลคาดการณ์ของต้นทางสิ้นสุดที่ ${clock(last.t)} น. — ยังบอกฝนข้างหน้าไม่ได้จนกว่าเรดาร์รอบใหม่จะมา`;
        else if (cur && cur.level >= 1) {
            const dry = future.find(x => x.mm < 0.1);
            headline = `${RAIN[cur.level].th}ตอนนี้ (${num(cur.mm, 1)} มม./ชม.)${dry ? ` · คาดว่าซาราว ${clock(dry.t)} น.` : ` · คาดว่าตกต่อเนื่องอย่างน้อยถึง ${clock(last.t)} น.`}`;
        } else {
            const start = future.find(x => x.mm >= 0.5), peak = Math.max(...future.map(x => x.mm));
            headline = start ? `คาดว่าฝนจะเริ่มราว ${clock(start.t)} น. (อีก ~${inMin(start)} นาที · แรงสุด ${num(peak, 1)} มม./ชม.)`
                : `ไม่พบฝนจนถึง ${clock(last.t)} น.${p.horizonMin >= 165 ? ' (3 ชม. ข้างหน้า)' : ` (ผลคาดการณ์เหลืออีก ${span(Math.max(15, p.horizonMin))})`}`;
        }
        const at = ni >= 0 ? (ni + 0.5) / line.length * 100 : null;
        return `<p class="nc-head"><i class="fa-solid fa-location-crosshairs"></i> <b>${esc(label)}</b> — ${esc(headline)}</p>
            <div class="nc-bars" role="img" aria-label="ความแรงฝนรายช่วง 15 นาที ${clock(line[0].t)} ถึง ${clock(last.t)} น.">${bars}</div>
            <div class="nc-axis">${at == null || at > 22 ? `<span>${clock(line[0].t)} น.</span>` : '<span></span>'}${at != null ? `<span class="nc-now" style="left:${Math.min(92, Math.max(8, at)).toFixed(1)}%">ตอนนี้ ${clock(now)} น.</span>` : ''}${at == null || at < 72 ? `<span>${clock(last.t)} น.</span>` : '<span></span>'}</div>
            ${p.lagMin > 45 ? `<p class="panel-note"><b>เรดาร์ของต้นทางล่าช้า ${span(p.lagMin)}</b> — ภาพจริงล่าสุด ${p.radarAt ? H.fmtTime(p.radarAt) : '–'} น. แท่งหลังจากนั้นรวมถึง "ตอนนี้" เป็นผลคาดการณ์</p>` : ''}`;
    }
    async function renderPoint(useCentre) {
        const box = $('nowcastPoint');
        const me = !useCentre && A.devicePoint && A.devicePoint();
        const c = H.Map.visibleCenter();
        const ll = me || [c.lat, c.lng];
        pointAt = { ll, label: me ? 'ตำแหน่งของคุณ' : 'จุดกลางแผนที่' };
        if (!point) box.innerHTML = loadingHtml('กำลังตรวจฝนที่จุดนี้…');
        try {
            point = await H.loadNowcastPoint(ll[0], ll[1]);
            box.innerHTML = pointHtml(point, pointAt.label) + `<button type="button" class="btn btn-sm" data-action="nowcast-centre"><i class="fa-solid fa-crosshairs"></i> ตรวจที่จุดกลางแผนที่</button>`;
        } catch (e) {
            box.innerHTML = `<p class="panel-note">${esc(pointAt.label)}อยู่นอกพื้นที่ของเรดาร์ หรือดึงผลคาดการณ์ไม่ได้ <button type="button" class="btn btn-sm" data-action="nowcast-centre">ตรวจที่จุดกลางแผนที่</button></p>`;
        }
    }
    function renderSummary(d) {
        const has = d.frames.length > 0;
        document.querySelectorAll('#nowcastFrame .seg-btn').forEach(b => {
            const off = Number(b.dataset.nf), ok = has && pickFrame(d, off).ok;
            b.setAttribute('aria-pressed', String(off === FL.nowcastOffset));
            b.disabled = !ok;
            b.title = ok ? '' : 'ต้นทางยังไม่มีภาพของช่วงเวลานี้ (เรดาร์ล่าช้า)';
        });
        const sel = has ? pickFrame(d, FL.nowcastOffset) : null, f = sel && sel.f;
        const wet = d.items.filter(it => it.levelNow >= 1 || it.levelNext >= 1);
        const lag = d.lagMin, late = lag != null ? lag > 45 : (d.upstreamStale || (d.ageMin != null && d.ageMin > 75));
        const horizon = d.horizonMin == null ? 180 : d.horizonMin;
        const v = x => (x == null ? '–' : num(x, 1));
        const ahead = horizon >= 165 ? '3 ชม. ข้างหน้า' : horizon >= 15 ? span(horizon) + 'ข้างหน้า' : null;
        $('nowcastSummary').innerHTML = `${ahead ? `<p class="layer-count"><strong>${num(d.rainNext)}</strong> จังหวัดมีฝนใน ${ahead} <small>ตอนนี้ ${d.asOf ? num(d.rainingNow) + ' จังหวัด' : 'ไม่มีข้อมูล'}${d.heavyNext.length ? ' · ฝนหนัก: ' + esc(d.heavyNext.slice(0, 5).join(' ')) : ''}</small></p>`
                : '<p class="layer-count"><strong>–</strong> ผลคาดการณ์ของต้นทางหมดช่วงแล้ว <small>รอเรดาร์รอบใหม่</small></p>'}
            ${late && lag != null ? `<p class="hz-flag"><i class="fa-solid fa-clock"></i> เรดาร์ของต้นทางล่าช้า ${span(lag)} (ภาพจริงล่าสุด ${d.radarAt ? H.fmtTime(d.radarAt) : '–'} น.) — ค่า "ตอนนี้" เป็นผลคาดการณ์จากภาพนั้น${horizon >= 15 ? ' และคาดการณ์ได้อีกเพียง ' + span(horizon) : ''}</p>` : ''}
            ${d.starting.length ? `<p class="hz-flag"><i class="fa-solid fa-cloud-rain"></i> ฝนกำลังจะเริ่ม: ${esc(d.starting.slice(0, 6).map(s => `${s.name} (อีก ~${s.in} นาที)`).join(' · '))}</p>` : ''}
            ${wet.length ? `<ul class="report-list">${wet.slice(0, 12).map(it => `<li><button type="button" data-nc-prov="${esc(it.name)}"><i class="lg-dot" style="--c:${RAIN[Math.max(it.levelNow, it.levelNext)].color}"></i>
                <span><b>${esc(it.name)}</b><small>ตอนนี้ ${v(it.now)} · 1 ชม. ${v(it.h1)} · 2 ชม. ${v(it.h2)} · 3 ชม. ${v(it.h3)} มม./ชม.</small></span>
                <time>${esc(RAIN[Math.max(it.levelNow, it.levelNext)].th.replace('ฝน', ''))}</time></button></li>`).join('')}</ul>` : '<p class="panel-note">ไม่พบกลุ่มฝนในประเทศไทยในช่วงที่มีผลคาดการณ์</p>'}
            <p class="panel-note">รอบข้อมูลของต้นทาง ${d.base ? H.fmtTime(d.base) + ' น.' : '–'}${f && FL.nowcast ? ' · ภาพบนแผนที่: ' + clock(f.t) + ' น.' + (f.kind === 'nowcast' ? ' (คาดการณ์)' : ' (ภาพเรดาร์จริง)') + (sel.ok ? '' : ' — ต้นทางยังไม่มีภาพของช่วงที่เลือก จึงแสดงภาพที่ใกล้ที่สุด') : ''} · ช่วงเวลาทั้งหมดนับจากเวลาจริง · ${esc(d.note)}${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
    }
    async function refresh() {
        if (!data) $('nowcastSummary').innerHTML = loadingHtml('กำลังโหลดผลคาดการณ์ฝน…');
        try {
            const d = data = await H.loadNowcast();
            settleOffset(d);
            if (FL.nowcast) drawOverlay(d); else clearOverlay();
            renderSummary(d);
        } catch (e) {
            if (!data) $('nowcastSummary').innerHTML = errorHtml('โหลดผลคาดการณ์ฝนไม่ได้', 'retry-nowcast');
        }
    }
    async function setNowcast(on) {
        FL.nowcast = on;
        sync(['optNowcast', 'layerNowcast'], on);
        if (!on) { clearOverlay(); if (data) renderSummary(data); return; }
        await refresh();
    }
    async function goProvince(name) {
        try {
            const it = (await H.loadTemps()).items.find(x => x.name === name);
            if (it) H.Map.focus([it.lat, it.lng], Math.max(8, Math.min(H.Map.map.getZoom(), 10)));
        } catch (e) { /* ไม่มีจุดกลางจังหวัดให้พาไป */ }
    }

    A.layer('nowcast', { get: () => !!FL.nowcast, set: on => setNowcast(on) });
    A.onTopic('rain', () => { refresh(); renderPoint(false); });
    A.onClick('nc-prov', goProvince);
    A.onAction('retry-nowcast', refresh);
    A.onAction('nowcast-centre', () => { point = null; renderPoint(true); });
    A.onInit(() => {
        for (const id of ['optNowcast', 'layerNowcast']) $(id).addEventListener('change', e => setNowcast(e.target.checked));
        $('nowcastFrame').addEventListener('click', e => {
            const b = e.target.closest('[data-nf]');
            if (!b) return;
            FL.nowcastOffset = Number(b.dataset.nf);
            Promise.resolve(setNowcast(true)).then(A.refreshLayerUi);
        });
        sync(['optNowcast', 'layerNowcast'], false);
        H.on('device:located', () => { if (body.dataset.topic === 'rain') { point = null; renderPoint(false); } });
    });
})();
