/**
 * Camera Hub — ระดับน้ำและระดับเตือนจากสถานีกล้องวัดระดับน้ำของ ปภ. (api/ddpm.php)
 *
 * ชั้นข้อมูล ddpmwater: ~180 สถานีริมแม่น้ำและชุมชนเสี่ยงทั่วประเทศ สีตามระดับเตือนที่ ปภ. ประเมิน
 * แตะสถานี → ระดับน้ำล่าสุด ระดับตลิ่ง เกณฑ์เตือน 4 ขั้น กราฟ 24 ชม. และภาพจากกล้องของสถานี (เปิดกล้องได้จากตรงนั้น)
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, isMobile, setSnap, LAYERS, FL } = A;
    const LV = H.DDPM;
    const ORDER = ['critical', 'danger', 'high', 'medium', 'low', 'none'];
    let data = null, openCode = null;

    const style = it => ({ color: LV[it.status].color, icon: 'fa-ruler-vertical', r: it.level >= 3 ? 6 : 4, opacity: it.online ? 0.95 : 0.45,
        strong: it.level >= 3, rank: it.level * 10 + (it.online ? 1 : 0), pinZoom: it.level >= 4 ? 5 : it.level >= 3 ? 6 : 9 });

    async function setDdpm(on) {
        FL.ddpmwater = on;
        sync(['optDdpm', 'layerDdpm'], on);
        const box = $('ddpmSummary');
        if (!on) { H.Map.setPoi('ddpmwater', null); box.innerHTML = '<p class="panel-note">ระดับน้ำจากกล้องวัดระดับน้ำของ ปภ. ราว 180 สถานีริมแม่น้ำและชุมชนเสี่ยงทั่วประเทศ พร้อมเกณฑ์เตือนของแต่ละสถานี</p>'; return; }
        if (!data) box.innerHTML = loadingHtml('กำลังโหลดระดับน้ำของ ปภ.…');
        try {
            const d = data = await H.loadDdpmLevels();
            if (!FL.ddpmwater) return;
            H.Map.setPoi('ddpmwater', d.items, { event: 'map:clickDdpm', minPinZoom: 9, max: 70, style,
                attribution: 'ระดับน้ำ: <a href="https://cctv.disaster.go.th/" target="_blank" rel="noopener">ปภ.</a>' });
            const alert = d.items.filter(it => it.level >= 2);
            const urgent = d.byStatus.critical + d.byStatus.danger;
            box.innerHTML = `<p class="layer-count"><strong>${num(urgent)}</strong> สถานีอยู่ในระดับอพยพ <small>เตรียมพร้อม ${num(d.byStatus.high)} · เฝ้าระวัง ${num(d.byStatus.medium)} · จาก ${num(d.count)} สถานี (ออฟไลน์ ${num(d.offline)})</small></p>
                <ul class="legend-rows">${ORDER.map(k => `<li><i class="lg-dot" style="--c:${LV[k].color}"></i><span>${esc(LV[k].th)}</span><b>${num(d.byStatus[k])}</b></li>`).join('')}</ul>
                ${alert.length ? `<h3 class="list-title sub">สถานีที่ระดับน้ำถึงเกณฑ์เฝ้าระวังขึ้นไป</h3>
                <ul class="report-list">${alert.slice(0, 14).map(it => `<li><button type="button" data-ddpm="${esc(it.code)}"><i class="lg-dot" style="--c:${LV[it.status].color}"></i>
                    <span><b>${esc(it.name)}</b><small>จ.${esc(it.province)}${it.basin ? ' · ' + esc(it.basin) : ''}</small></span><time>${esc(LV[it.status].th)}</time></button></li>`).join('')}</ul>` : '<p class="panel-note">ไม่มีสถานีที่ระดับน้ำถึงเกณฑ์เฝ้าระวัง</p>'}
                <p class="panel-note">${esc(d.note)} · อัปเดต ${H.fmtTime(d.fetchedAt)} น.${d.stale ? ' (ข้อมูลเดิม)' : ''}</p>`;
        } catch (e) {
            if (FL.ddpmwater && !data) box.innerHTML = errorHtml('โหลดระดับน้ำของ ปภ. ไม่ได้', 'retry-ddpm');
        }
    }

    /** แถบระดับน้ำเทียบเกณฑ์ของสถานี: ขีดบอกเกณฑ์ 4 ขั้นและระดับตลิ่ง */
    function gaugeHtml(d) {
        const t = d.thresholds, marks = [['medium', t.medium], ['high', t.high], ['danger', t.danger], ['critical', t.critical]].filter(m => m[1] != null && m[1] > 0);
        const top = Math.max(d.waterLevel || 0, d.bank || 0, ...marks.map(m => m[1])) * 1.08;
        if (!(top > 0) || d.waterLevel == null) return '';
        const pct = v => Math.max(0, Math.min(100, v / top * 100)).toFixed(1);
        return `<div class="lvl-bar" style="--p:${pct(d.waterLevel)}%;--c:${LV[d.status].color}" role="img" aria-label="ระดับน้ำ ${num(d.waterLevel, 2)} เมตร">
            <span></span>${marks.map(([k, v]) => `<i style="left:${pct(v)}%;--c:${LV[k].color}" title="${esc(LV[k].th)} ${num(v, 2)} ม."></i>`).join('')}
            ${d.bank != null ? `<em style="left:${pct(d.bank)}%" title="ระดับตลิ่ง ${num(d.bank, 2)} ม."></em>` : ''}</div>`;
    }
    /** กราฟเส้นระดับน้ำเฉลี่ยรายชั่วโมง 24 ชม. */
    function sparkHtml(d) {
        const pts = d.graph.filter(g => g.avg != null);
        if (pts.length < 4) return '';
        const lo = Math.min(...pts.map(g => g.avg)), hi = Math.max(...pts.map(g => g.avg)), span = hi - lo || 1;
        const xy = pts.map((g, i) => `${(i / (pts.length - 1) * 200).toFixed(1)},${(34 - (g.avg - lo) / span * 30).toFixed(1)}`).join(' ');
        return `<figure class="lvl-spark"><svg viewBox="0 0 200 38" preserveAspectRatio="none" aria-hidden="true"><polyline points="${xy}" fill="none" stroke="${LV[d.status].color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>
            <figcaption>24 ชม. ล่าสุด · ต่ำสุด ${num(lo, 2)} · สูงสุด ${num(hi, 2)} ม. (เฉลี่ยรายชั่วโมง)</figcaption></figure>`;
    }
    function popupHtml(it, d, failed) {
        const lv = LV[(d || it).status];
        const head = `<span class="wchip" style="--w:${lv.color}">${esc(lv.th)}${d && d.statusTh ? ' · ' + esc(d.statusTh) : ''}</span>
            <h3>${esc(it.name)}</h3><p class="pop-sub">${esc([it.place, it.province && 'จ.' + it.province, it.basin].filter(Boolean).join(' · '))} · รหัส ${esc(it.code)}</p>`;
        if (!d) return `<div class="pop" data-ddpm-pop="${esc(it.code)}">${head}${failed ? '<p class="pop-desc">โหลดระดับน้ำของสถานีนี้ไม่ได้ในขณะนี้</p>' : loadingHtml('กำลังโหลดระดับน้ำ…')}
            <a class="pop-link" href="https://cctv.disaster.go.th/stations/${esc(it.code)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> เปิดสถานีนี้ที่เว็บของ ปภ.</a></div>`;
        const msl = v => (v != null && d.mslOffset != null ? ` <small>(${num(v + d.mslOffset, 2)} ม.รทก.)</small>` : '');
        const t = d.thresholds;
        const cams = d.cameras.filter(c => c.online && H.state.byKey.has('ddpm:' + c.id));
        return `<div class="pop" data-ddpm-pop="${esc(it.code)}">${head}
            ${d.online ? '' : '<p class="pop-desc"><b>สถานีออฟไลน์</b> — ไม่มีค่าระดับน้ำปัจจุบัน</p>'}
            ${gaugeHtml(d)}
            <div class="facts"><div><small>ระดับน้ำ</small><strong>${d.waterLevel != null ? num(d.waterLevel, 2) + ' ม.' + msl(d.waterLevel) : '–'}</strong></div>
                <div><small>ระดับตลิ่ง</small><strong>${d.bank != null ? num(d.bank, 2) + ' ม.' : '–'}</strong></div>
                <div><small>${d.waterLevel != null && d.bank != null && d.waterLevel > d.bank ? 'สูงกว่าตลิ่ง' : 'ต่ำกว่าตลิ่ง'}</small><strong>${d.waterLevel != null && d.bank != null ? num(Math.abs(d.bank - d.waterLevel), 2) + ' ม.' : '–'}</strong></div>
                <div><small>เฝ้าระวัง / เตรียมพร้อม</small><strong>${t.medium != null ? num(t.medium, 2) : '–'} / ${t.high != null ? num(t.high, 2) : '–'} ม.</strong></div>
                <div><small>ให้อพยพ / ต้องอพยพ</small><strong>${t.danger != null ? num(t.danger, 2) : '–'} / ${t.critical != null ? num(t.critical, 2) : '–'} ม.</strong></div></div>
            ${sparkHtml(d)}
            ${cams.length ? `<button type="button" class="pop-photo-btn" data-open="ddpm:${esc(cams[0].id)}" aria-label="เปิดกล้องของสถานี">
                <img class="pop-photo" src="./api/metropolitan-media.php?id=${encodeURIComponent(cams[0].id)}&mode=snapshot" alt="ภาพจากกล้องของสถานี ${esc(it.name)}" loading="lazy" onerror="this.closest('.pop-photo-btn').remove()">
                <span><i class="fa-solid fa-expand"></i> กล้องของสถานี — แตะเพื่อเปิด</span></button>
                <div class="lvl-cams">${cams.map((c, i) => `<button type="button" class="btn btn-sm" data-open="ddpm:${esc(c.id)}"><i class="fa-solid fa-camera"></i> กล้อง ${i + 1}</button>`).join('')}</div>` : ''}
            <p class="pop-sub">${d.t ? 'วัดเมื่อ ' + H.fmtDateTime(d.t) + ' · ' : ''}ระดับน้ำอ่านจากภาพกล้อง หน่วยเมตรเทียบเสาวัดของสถานี · ไม่ใช่ประกาศเตือนภัยทางการ</p>
            <a class="pop-link" href="${esc(d.sourceUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> เปิดสถานีนี้ที่เว็บของ ปภ.</a></div>`;
    }
    async function openStation(it) {
        openCode = it.code;
        H.Map.popup([it.lat, it.lng], popupHtml(it, null));
        const d = await H.loadDdpmStation(it.code).catch(() => null);
        // popup อาจยังรอให้แผนที่หยุดเคลื่อนก่อนเปิด — รอจนเปิดแล้วจึงแทนเนื้อหา (เลิกรอเมื่อผู้ใช้เปิดสถานีอื่นหรือครบ 4 วินาที)
        for (let i = 0; i < 16 && openCode === it.code; i++) {
            const pop = H.Map.map._popup, el = pop && pop.isOpen() && pop.getElement();
            if (el && el.querySelector(`[data-ddpm-pop="${it.code}"]`)) { pop.setContent(popupHtml(it, d, !d)); return; }
            await new Promise(r => setTimeout(r, 250));
        }
    }
    function showStation(code) {
        const it = data && data.items.find(x => x.code === code);
        if (!it) return;
        if (!LAYERS.ddpmwater.get()) Promise.resolve(LAYERS.ddpmwater.set(true)).then(A.refreshLayerUi);
        H.Map.focus([it.lat, it.lng], Math.max(H.Map.map.getZoom(), 12));
        if (isMobile()) setSnap('peek');
        setTimeout(() => openStation(it), 350);
    }

    A.layer('ddpmwater', { get: () => !!FL.ddpmwater, set: on => setDdpm(on) });
    A.onClick('ddpm', showStation);
    A.onAction('retry-ddpm', () => setDdpm(true));
    A.onInit(() => {
        for (const id of ['optDdpm', 'layerDdpm']) $(id).addEventListener('change', e => setDdpm(e.target.checked));
        setDdpm(false);
        H.on('map:clickDdpm', openStation);
    });
})();
