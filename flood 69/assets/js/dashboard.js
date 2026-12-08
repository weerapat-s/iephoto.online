/**
 * แดชบอร์ดศูนย์ควบคุม (/dashboard)
 *   ภาพรวม: ตัวเลขสำคัญทุกชั้น (api/dashboard.php?src=summary ทุก 60 วินาที) · กราฟเหตุการณ์รายชั่วโมง · เหตุเสี่ยงสูงสุด
 *   เหตุการณ์: คลังเหตุการณ์ + ซ่อน/ยืนยัน · เพิ่มเหตุจากหน่วยงาน (เลือกตำแหน่งบนแผนที่)
 *   รายงานประชาชน: รายงานน้ำท่วมและศูนย์พักพิงที่ผู้ใช้เพิ่ม (api/report.php) · ปิดรายงาน/ลบศูนย์พักพิง
 *   แหล่งข้อมูล: อายุของแคชทุกแหล่ง · ดึงใหม่ · สถานะ Longdo และ AI
 *   ตั้งค่า: ประกาศบนแผนที่ · ชุดชั้นข้อมูลตั้งต้น · การค้นข่าวใหม่ของ AI
 * งานที่เปลี่ยนข้อมูลบนเซิร์ฟเวอร์ใช้ AdminAuth.fetchWrite (เซสชันผู้ดูแล + CSRF) — ยังไม่เข้าสู่ระบบ = ถามรหัสผ่าน
 */
(() => {
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = (n, d = 0) => (n == null || Number.isNaN(+n) ? '–' : Number(n).toLocaleString('th-TH', { maximumFractionDigits: d }));
    const ago = t => { if (!t) return '–'; const s = Math.max(0, (Date.now() - Date.parse(t)) / 1000); return s < 90 ? 'เมื่อสักครู่' : s < 5400 ? Math.round(s / 60) + ' นาทีที่แล้ว' : s < 172800 ? Math.round(s / 3600) + ' ชม.ที่แล้ว' : Math.round(s / 86400) + ' วันที่แล้ว'; };
    const secTxt = s => (s == null ? '–' : s < 120 ? Math.round(s) + ' วินาที' : s < 7200 ? Math.round(s / 60) + ' นาที' : s < 172800 ? Math.round(s / 3600) + ' ชม.' : Math.round(s / 86400) + ' วัน');
    const fmtTime = t => (t ? new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
    const CAT_COLOR = { closure: '#f59e0b', protest: '#c084fc', accident: '#ef4444', fire: '#f97316', festival: '#22c55e', concert: '#38bdf8', transport: '#14b8a6', meeting: '#94a3b8', outage: '#facc15', other: '#64748b' };
    const CAT_ICON = { closure: 'fa-road-barrier', protest: 'fa-people-group', accident: 'fa-car-burst', fire: 'fa-fire', festival: 'fa-champagne-glasses', concert: 'fa-music', transport: 'fa-train-subway', meeting: 'fa-landmark', outage: 'fa-plug-circle-xmark', other: 'fa-circle-exclamation' };
    const LEVEL = { high: ['สูง', '#ef4444'], medium: ['ปานกลาง', '#f59e0b'], low: ['ต่ำ', '#94a3b8'] };
    const ORIGIN = { news: 'ข่าว (AI)', longdo: 'Longdo · iTIC', mea: 'กฟน.', admin: 'ผู้ดูแล' };
    let summary = null, events = null, admin = { authenticated: false, configured: true };

    function toast(msg) {
        const el = $('dashToast');
        el.textContent = msg; el.hidden = false;
        clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3800);
    }
    async function getJson(url) {
        const res = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.message || d.error || 'HTTP ' + res.status);
        return d;
    }
    /** งานของผู้ดูแล — เซสชัน + CSRF (AdminAuth ถามรหัสเมื่อยังไม่เข้าสู่ระบบ) */
    async function write(url, body) {
        if (!admin.configured) { toast('ยังไม่ได้ตั้งรหัสผ่านผู้ดูแลบนเซิร์ฟเวอร์ — ดูวิธีที่หมวด "ตั้งค่า"'); throw new Error('not configured'); }
        const res = await window.AdminAuth.fetchWrite(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const d = await res.json().catch(() => ({}));
        await refreshAdmin();
        if (!res.ok) throw new Error(d.message || d.error || 'HTTP ' + res.status);
        return d;
    }
    const act = (body) => write('./api/dashboard.php', body);

    /* ---------------- ผู้ดูแล ---------------- */
    async function refreshAdmin() {
        try { const d = await getJson('./api/admin-auth.php'); admin = { authenticated: !!d.authenticated, configured: d.configured !== false }; } catch (e) { admin = { authenticated: false, configured: true }; }
        const b = $('dashAdmin');
        b.innerHTML = admin.authenticated ? '<i class="fa-solid fa-lock-open"></i><span>ออกจากระบบ</span>' : '<i class="fa-solid fa-lock"></i><span>เข้าสู่ระบบผู้ดูแล</span>';
        b.classList.toggle('on', admin.authenticated);
        document.body.classList.toggle('is-admin', admin.authenticated);
        $('adminState').innerHTML = admin.authenticated
            ? '<header><h2><i class="fa-solid fa-lock-open"></i> เข้าสู่ระบบผู้ดูแลแล้ว</h2></header><p class="dash-note">จัดการเหตุการณ์ รายงาน แหล่งข้อมูล และค่าตั้งได้ทุกหมวด · ไม่ใช้งาน 2 ชั่วโมง = ออกจากระบบเอง</p>'
            : !admin.configured
                ? `<header><h2><i class="fa-solid fa-key"></i> ยังไม่ได้ตั้งรหัสผ่านผู้ดูแล</h2></header><p class="dash-note">ทุกคนดูแดชบอร์ดได้ แต่จัดการไม่ได้จนกว่าจะตั้งรหัสผ่าน — รันคำสั่งนี้บนเซิร์ฟเวอร์ (ในโฟลเดอร์ของเว็บ) แล้วตั้งรหัสเอง:</p><pre class="dash-code">php tools/set-admin-password.php</pre>`
                : '<header><h2><i class="fa-solid fa-lock"></i> ยังไม่ได้เข้าสู่ระบบ</h2></header><p class="dash-note">ทุกคนดูข้อมูลได้ · การซ่อน/ยืนยันเหตุ เพิ่มเหตุ ปิดรายงาน ดึงข้อมูลใหม่ และค่าตั้งต้องเข้าสู่ระบบผู้ดูแล</p><button type="button" class="dash-btn dash-primary" data-do="login"><i class="fa-solid fa-right-to-bracket"></i> เข้าสู่ระบบผู้ดูแล</button>';
    }

    /* ---------------- ภาพรวม ---------------- */
    function kpi(o) {
        return `<a class="kpi kpi-${o.tone || 'ok'}" href="${o.href || './'}" title="${esc(o.tip || 'เปิดบนแผนที่')}">
            <span class="kpi-ic"><i class="fa-solid ${o.icon}"></i></span>
            <span class="kpi-tx"><small>${esc(o.label)}</small><b>${o.value}</b><em>${o.sub || ''}</em></span></a>`;
    }
    function renderOverview() {
        const k = summary.kpi, s = summary.settings || {};
        const ann = s.announcement;
        $('dashBanner').innerHTML = (ann ? `<div class="dash-banner lvl-${ann.level}"><i class="fa-solid fa-bullhorn"></i><span><b>ประกาศบนแผนที่:</b> ${esc(ann.text)}</span><small>ถึง ${fmtTime(ann.until)}</small></div>` : '')
            + (k.events && k.events.headline ? `<div class="dash-banner lvl-ai"><i class="fa-solid fa-wand-magic-sparkles"></i><span><b>สรุปจราจรจากเหตุการณ์:</b> ${esc(k.events.headline)}</span></div>` : '');
        const ev = k.events || {}, inc = k.incidents || {}, dd = k.ddpm || {}, kl = k.klong || {}, air = k.air || {}, q = k.quakes || {}, fires = k.fires || {}, aq = k.aq || {};
        // ระดับของ ปภ.: critical/danger = ต้องอพยพ · high = เตรียมพร้อม · medium = เฝ้าระวังใกล้ชิด
        const dbs = dd.byStatus || {}, ddCrit = (dbs.critical || 0) + (dbs.danger || 0), ddWarn = (dbs.high || 0) + (dbs.medium || 0);
        const mk = k.mekong || {}, mkAlarm = ((mk.byStatus || {}).flood || 0) + ((mk.byStatus || {}).alarm || 0);
        const st = q.strongest;
        $('kpiGrid').innerHTML = [
            kpi({ label: 'เหตุเสี่ยงรถติดสูง', icon: 'fa-car-burst', value: num(ev.high), sub: `ปานกลาง ${num(ev.medium)} · ใหม่ 30 นาที ${num(ev.new30)}`, tone: ev.high ? 'bad' : 'ok', href: './#topic=events' }),
            kpi({ label: 'เหตุบนถนน', icon: 'fa-road-circle-exclamation', value: num(inc.count), sub: Object.entries(inc.byKind || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([kk, n]) => `${(inc.kinds || {})[kk] || kk} ${n}`).join(' · '), tone: inc.count > 30 ? 'warn' : 'ok', href: './#topic=flood' }),
            kpi({ label: 'ฝนกำลังตก', icon: 'fa-cloud-showers-heavy', value: k.rain ? num(k.rain.provinces) + ' <small>จังหวัด</small>' : '–', sub: k.rain ? esc(k.rain.level || '') : '', tone: k.rain && k.rain.raining ? 'warn' : 'ok', href: './#topic=rain' }),
            kpi({ label: 'คาดว่าฝนตกใน 3 ชม.', icon: 'fa-cloud-sun-rain', value: k.nowcast ? num(k.nowcast.rainNext) + ' <small>จังหวัด</small>' : '–', sub: k.nowcast && k.nowcast.heavyNext ? `ฝนหนัก ${k.nowcast.heavyNext} จังหวัด` : 'สทนช.', tone: k.nowcast && k.nowcast.heavyNext ? 'warn' : 'ok', href: './#topic=rain' }),
            kpi({ label: 'ระดับน้ำ ปภ. ระดับอพยพ', icon: 'fa-water', value: num(ddCrit), sub: `เตรียมพร้อม/เฝ้าระวัง ${num(ddWarn)} · ออฟไลน์ ${num(dd.offline)}`, tone: ddCrit ? 'bad' : ddWarn ? 'warn' : 'ok', href: './#topic=hazard' }),
            kpi({ label: 'คลอง กทม. วิกฤต', icon: 'fa-bridge-water', value: num(kl.crit), sub: `เฝ้าระวัง ${num(kl.warn)} จาก ${num(kl.count)} จุด`, tone: kl.crit ? 'bad' : kl.warn ? 'warn' : 'ok', href: './#topic=water' }),
            kpi({ label: 'ถนนมีน้ำ (เซนเซอร์ กทม.)', icon: 'fa-road', value: num(k.sensors && k.sensors.wet), sub: k.sensors && k.sensors.wet ? `ลึกสุด ${num(k.sensors.maxCm)} ซม.` : 'แห้งทุกจุด', tone: k.sensors && k.sensors.wet ? 'warn' : 'ok', href: './#topic=flood' }),
            kpi({ label: 'รายงานจากประชาชน', icon: 'fa-bullhorn', value: num(k.reports && k.reports.active), sub: `Floodboard ${num(k.crowd && k.crowd.count)} · ศูนย์พักพิง ${num(k.reports && k.reports.shelters)}`, tone: 'ok', href: 'dashboard#reports' }),
            kpi({ label: 'คุณภาพอากาศเกินเกณฑ์', icon: 'fa-smog', value: num(air.over), sub: `PM2.5 เฉลี่ย ${num(air.avgPm25, 1)} · ${num(air.count)} สถานี`, tone: air.over ? 'warn' : 'ok', href: './#topic=hazard' }),
            kpi({ label: 'แผ่นดินไหวแรงสุด 24 ชม.', icon: 'fa-house-crack', value: st ? 'M ' + num(st.mag, 1) : '–', sub: st ? esc(st.place || '') : `${num(q.count)} ครั้ง`, tone: st && st.mag >= 5 ? 'bad' : st && st.mag >= 4 ? 'warn' : 'ok', href: './#topic=hazard' }),
            kpi({ label: 'น้ำในเขื่อนใหญ่', icon: 'fa-bridge-water', value: k.dams && k.dams.pct != null ? num(k.dams.pct, 1) + '%' : '–', sub: `${num(k.dams && k.dams.large)} เขื่อน · เกินความจุ ${num(((k.dams || {}).byStatus || {}).over)}`, tone: ((k.dams || {}).byStatus || {}).over ? 'warn' : 'ok', href: './#topic=hazard' }),
            kpi({ label: 'พายุใกล้ไทย', icon: 'fa-hurricane', value: num(k.cyclones && k.cyclones.near), sub: k.cyclones ? `ในระบบ ${num(k.cyclones.total)} ลูก` : '', tone: k.cyclones && k.cyclones.near ? 'bad' : 'ok', href: './#topic=rain' }),
            kpi({ label: 'กำลังผลิตไฟฟ้า', icon: 'fa-bolt', value: k.power ? num(k.power.mw) + ' <small>MW</small>' : '–', sub: k.power && k.power.vsPlan != null ? `${k.power.vsPlan >= 0 ? 'สูง' : 'ต่ำ'}กว่าแผน ${num(Math.abs(k.power.vsPlan), 1)}%` : '', tone: 'ok', href: './#topic=events' }),
            kpi({ label: 'แม่น้ำโขงถึงระดับเตือน', icon: 'fa-earth-asia', value: num(mkAlarm), sub: `${num(mk.count)} สถานี MRC`, tone: mkAlarm ? 'warn' : 'ok', href: './#topic=region' }),
            kpi({ label: 'จุดความร้อน 24 ชม.', icon: 'fa-fire', value: num(fires.count), sub: `ไทย ${num((fires.byCountry || {}).TH)} จุด`, tone: (fires.byCountry || {}).TH > 300 ? 'warn' : 'ok', href: './#topic=region' }),
            kpi({ label: 'เมืองเพื่อนบ้าน PM2.5 เกิน', icon: 'fa-smog', value: num(aq.over), sub: aq.top && aq.top[0] ? `สูงสุด ${esc(aq.top[0].name)} ${num(aq.top[0].pm25, 1)}` : '', tone: aq.over ? 'warn' : 'ok', href: './#topic=region' }),
            kpi({ label: 'เครื่องบินในอากาศ', icon: 'fa-plane', value: num(k.flights && k.flights.airborne), sub: k.flights && k.flights.emergencies ? `<b class="t-bad">แจ้งฉุกเฉิน ${k.flights.emergencies}</b>` : 'ADS-B', tone: k.flights && k.flights.emergencies ? 'bad' : 'ok', href: './#topic=events' }),
            kpi({ label: 'คลังเหตุการณ์', icon: 'fa-box-archive', value: num(k.archive && k.archive.count), sub: 'บันทึกเองทุก 5 นาที · 30 วัน', tone: 'ok', href: 'dashboard#events' })
        ].join('');
        // เหตุเสี่ยงสูงสุด
        $('topEvents').innerHTML = (ev.top || []).length ? ev.top.map(it => `<li><a href="./#map=${it.lat},${it.lng},15&topic=events"><i class="lv" style="--c:${LEVEL[it.level][1]}">${it.prob}%</i>
            <span><b><i class="fa-solid ${CAT_ICON[it.cat] || CAT_ICON.other}"></i> ${esc(it.title)}</b><small>${esc(it.catTh)} · ${esc(it.place || '')} · ${ago(it.t)}</small></span></a></li>`).join('') : '<li class="empty">ไม่มีเหตุการณ์ในขณะนี้</li>';
        bars('chartIncidents', Object.entries(inc.byKind || {}).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([kk, n]) => [(inc.kinds || {})[kk] || kk, n, kk === 'accident' ? '#ef4444' : kk === 'flood' ? '#38bdf8' : '#f59e0b']));
        const DD_COLOR = { critical: '#7f1d1d', danger: '#ef4444', high: '#f97316', medium: '#facc15', low: '#22c55e', none: '#64748b' };
        bars('chartDdpm', ['critical', 'danger', 'high', 'medium', 'low', 'none'].filter(kk => dbs[kk] != null).map(kk => [(dd.statuses || {})[kk] || kk, dbs[kk], DD_COLOR[kk]]));
        bars('chartFires', Object.entries(fires.byCountry || {}).map(([cc, n]) => [(fires.countries || {})[cc] || cc, n, cc === 'TH' ? '#f97316' : '#fb923c']));
        bars('chartAq', (aq.top || []).map(c => [c.name, c.pm25, c.pm25 > 75 ? '#ef4444' : c.pm25 > 37.5 ? '#f97316' : c.pm25 > 25 ? '#facc15' : '#22c55e']), 1);
        spark('chartPower', (k.power && k.power.series) || []);
        $('navSources').textContent = summary.health.filter(h => h.state !== 'ok' && h.key !== 'reports').length || '';
        $('navReports').textContent = (k.reports && k.reports.active) || '';
        $('navEvents').textContent = ev.high || '';
        $('dashAt').textContent = 'อัปเดต ' + new Date(summary.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
    function bars(id, rows, dp = 0) {
        const max = Math.max(1, ...rows.map(r => r[1]));
        $(id).innerHTML = rows.length ? rows.map(([label, n, c]) => `<div class="bar"><span>${esc(label)}</span><i style="--w:${(n / max * 100).toFixed(1)}%;--c:${c}"></i><b>${num(n, dp)}</b></div>`).join('') : '<p class="dash-note">ยังไม่มีข้อมูล (ชั้นนี้ยังไม่ถูกเปิดบนแผนที่)</p>';
    }
    function spark(id, series) {
        // ตัดค่าที่ผิดปกติจากต้นทาง (ต่ำกว่า 40% ของค่ากลาง เช่น ช่วงที่ต้นทางส่งค่าไม่ครบ)
        const mid = series.map(p => p[1]).sort((a, b) => a - b)[Math.floor(series.length / 2)] || 0;
        series = series.filter(p => p[1] >= mid * 0.4);
        if (series.length < 3) { $(id).innerHTML = '<p class="dash-note">ยังไม่มีข้อมูล</p>'; return; }
        const vals = series.map(p => p[1]), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
        const pts = series.map(p => `${(p[0] / 1440 * 300).toFixed(1)},${(78 - (p[1] - lo) / span * 70).toFixed(1)}`).join(' ');
        $(id).innerHTML = `<svg viewBox="0 0 300 84" preserveAspectRatio="none" class="spark"><polyline points="${pts}" fill="none" stroke="#facc15" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><p class="dash-note">${num(lo)}–${num(hi)} MW · 00:00–24:00</p>`;
    }
    function hourly(series, cats) {
        const max = Math.max(1, ...series.map(h => Object.values(h.byCat).reduce((a, b) => a + b, 0)));
        const used = [...new Set(series.flatMap(h => Object.keys(h.byCat)))];
        const w = 100 / series.length;
        $('chartHourly').innerHTML = `<svg viewBox="0 0 100 40" preserveAspectRatio="none" class="hourly">${series.map((h, i) => {
            let y = 40;
            return Object.entries(h.byCat).map(([c, n]) => { const hh = n / max * 37; y -= hh; return `<rect x="${(i * w + w * 0.12).toFixed(2)}" y="${y.toFixed(2)}" width="${(w * 0.76).toFixed(2)}" height="${hh.toFixed(2)}" fill="${CAT_COLOR[c] || '#64748b'}"><title>${esc(fmtTime(h.t))} · ${esc(cats[c] || c)} ${n}</title></rect>`; }).join('');
        }).join('')}</svg><div class="legend">${used.map(c => `<span><i style="--c:${CAT_COLOR[c] || '#64748b'}"></i>${esc(cats[c] || c)}</span>`).join('')}<span class="muted">สูงสุด ${max} เหตุ/ชม.</span></div>`;
    }
    async function loadSummary() {
        try { summary = await getJson('./api/dashboard.php?src=summary'); renderOverview(); renderSources(); renderSettings(); $('dashLive').classList.remove('err'); }
        catch (e) { $('dashAt').textContent = 'โหลดไม่ได้ — ' + e.message; $('dashLive').classList.add('err'); }
    }

    /* ---------------- เหตุการณ์ ---------------- */
    async function loadEvents() {
        try {
            events = await getJson('./api/dashboard.php?src=events&days=' + $('evDays').value);
            const cats = (summary && summary.kpi.events && summary.kpi.events.cats) || {};
            if ($('evCat').options.length <= 1) {
                $('evCat').insertAdjacentHTML('beforeend', Object.entries(cats).map(([k, th]) => `<option value="${k}">${esc(th)}</option>`).join(''));
                $('mCat').innerHTML = Object.entries(cats).map(([k, th]) => `<option value="${k}">${esc(th)}</option>`).join('');
            }
            hourly(events.hourly, cats);
            renderEvents();
            renderManual();
        } catch (e) { $('evNote').textContent = 'โหลดคลังเหตุการณ์ไม่ได้ — ' + e.message; }
    }
    function renderEvents() {
        if (!events) return;
        const q = $('evQ').value.trim().toLowerCase(), cat = $('evCat').value, lv = $('evLevel').value, showHidden = $('evHidden').checked;
        const list = events.items.filter(it => (showHidden || !it.hidden) && (!cat || it.cat === cat) && (!lv || it.level === lv)
            && (!q || [it.title, it.place, it.road, it.province].join(' ').toLowerCase().includes(q)));
        $('evCount').textContent = `${num(list.length)} จาก ${num(events.count)} เหตุ · ${$('evDays').selectedOptions[0].text}`;
        $('evTable').tBodies[0].innerHTML = list.slice(0, 300).map(it => `<tr class="${it.hidden ? 'is-hidden' : ''}">
            <td><time>${fmtTime(it.firstSeen)}</time><small>ล่าสุด ${ago(it.lastSeen)}</small></td>
            <td><span class="cat" style="--c:${CAT_COLOR[it.cat] || '#64748b'}"><i class="fa-solid ${CAT_ICON[it.cat] || CAT_ICON.other}"></i> ${esc(it.catTh)}</span></td>
            <td class="t-title"><b>${esc(it.title)}</b><small>${esc([it.place, it.road, it.province].filter(Boolean).join(' · '))}${it.sources && it.sources[0] && it.sources[0].url && /^https:/.test(it.sources[0].url) ? ` · <a href="${esc(it.sources[0].url)}" target="_blank" rel="noopener noreferrer">${esc(it.sources[0].source || 'แหล่งข่าว')}</a>` : ''}</small></td>
            <td><span class="lv" style="--c:${(LEVEL[it.level] || LEVEL.low)[1]}">${it.prob}%</span></td>
            <td><small>${esc(ORIGIN[it.origin] || it.origin)}${it.verified ? '<br><b class="t-ok"><i class="fa-solid fa-circle-check"></i> ผู้ดูแลยืนยัน</b>' : it.confirm === 'confirmed' ? '<br>ยืนยันหลายทาง' : ''}</small></td>
            <td class="t-act"><a class="dash-btn sm" href="./#map=${it.lat},${it.lng},15&topic=events" title="เปิดบนแผนที่"><i class="fa-solid fa-map-location-dot"></i></a>
                <button type="button" class="dash-btn sm adm" data-do="verify" data-id="${it.id}" data-on="${it.verified ? 0 : 1}" title="${it.verified ? 'ยกเลิกการยืนยัน' : 'ยืนยันว่าเหตุจริง'}"><i class="fa-solid ${it.verified ? 'fa-circle-xmark' : 'fa-circle-check'}"></i></button>
                <button type="button" class="dash-btn sm adm" data-do="hide" data-id="${it.id}" data-on="${it.hidden ? 0 : 1}" title="${it.hidden ? 'แสดงบนแผนที่อีกครั้ง' : 'ซ่อนจากแผนที่'}"><i class="fa-solid ${it.hidden ? 'fa-eye' : 'fa-eye-slash'}"></i></button></td></tr>`).join('')
            || '<tr><td colspan="6" class="empty">ไม่พบเหตุการณ์ตามเงื่อนไข</td></tr>';
        $('evNote').textContent = events.note;
    }
    function renderManual() {
        const list = (events && events.manual) || [];
        $('manualList').innerHTML = list.length ? list.map(m => `<li><span class="cat" style="--c:${CAT_COLOR[m.cat]}"><i class="fa-solid ${CAT_ICON[m.cat] || CAT_ICON.other}"></i></span>
            <span><b>${esc(m.title)}</b><small>${esc(m.place || '')} · ${m.lat}, ${m.lng} · ${Date.parse(m.until) > Date.now() ? 'แสดงถึง ' + fmtTime(m.until) : 'หมดเวลาแล้ว'}</small></span>
            <button type="button" class="dash-btn sm adm" data-do="remove-manual" data-id="${m.id}" title="เอาออก"><i class="fa-solid fa-trash-can"></i></button></li>`).join('')
            : '<li class="empty">ยังไม่มีเหตุที่ผู้ดูแลเพิ่ม</li>';
    }
    let pickMap = null, pickMarker = null;
    function initPickMap() {
        if (pickMap || !window.L) return;
        pickMap = L.map('pickMap', { zoomControl: true, attributionControl: true }).setView([13.75, 100.55], 11);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(pickMap);
        pickMap.on('click', e => setPick(e.latlng.lat, e.latlng.lng));
        ['mLat', 'mLng'].forEach(id => $(id).addEventListener('change', () => { const a = +$('mLat').value, b = +$('mLng').value; if (a && b) setPick(a, b, true); }));
    }
    function setPick(lat, lng, fromInput) {
        if (!fromInput) { $('mLat').value = lat.toFixed(5); $('mLng').value = lng.toFixed(5); }
        if (pickMarker) pickMarker.setLatLng([lat, lng]); else pickMarker = L.circleMarker([lat, lng], { radius: 9, color: '#fff', weight: 2, fillColor: '#ef4444', fillOpacity: 0.9 }).addTo(pickMap);
    }

    /* ---------------- รายงานประชาชน ---------------- */
    const DEPTH = { ankle: 'ข้อเท้า ~10', shin: 'ครึ่งแข้ง ~25', knee: 'เข่า ~45', waist: 'เอว ~80', chest: 'อก 120+' };
    const PASS = { all: 'ผ่านได้ทุกคัน', big: 'รถเล็กผ่านไม่ได้', none: 'ผ่านไม่ได้' };
    async function loadReports() {
        try {
            const [r, sh] = await Promise.all([getJson('./api/report.php'), getJson('./api/report.php?format=shelters')]);
            const items = (r.items || []).filter(it => !it.cleared);
            $('repCount').textContent = `${num(items.length)} รายการ`;
            $('repTable').tBodies[0].innerHTML = items.length ? items.map(it => `<tr>
                <td><time>${fmtTime(it.t)}</time><small>${ago(it.t)}</small></td><td>${esc(DEPTH[it.depth] || it.depth || '–')} ซม.</td><td>${esc(PASS[it.pass] || '–')}</td>
                <td class="t-title"><b>${esc(it.road && it.road.name ? it.road.name : it.road ? 'ถนนไม่ทราบชื่อ' : 'ไม่ได้อยู่บนถนน')}</b><small>${esc(it.note || '')}</small></td>
                <td><small>${it.confirms ? `<b class="t-ok">มีผู้แจ้งตรงกัน ${it.confirms} คน</b>` : 'ผู้แจ้งคนเดียว'}</small></td>
                <td class="t-act"><a class="dash-btn sm" href="./#map=${it.lat},${it.lng},16&topic=flood" title="เปิดบนแผนที่"><i class="fa-solid fa-map-location-dot"></i></a>
                    <button type="button" class="dash-btn sm adm" data-do="clear-report" data-id="${esc(it.id)}" title="ปิดรายงาน (น้ำลดแล้ว/ไม่ถูกต้อง)"><i class="fa-solid fa-circle-check"></i></button></td></tr>`).join('')
                : '<tr><td colspan="6" class="empty">ไม่มีรายงานที่ยังไม่หมดอายุ</td></tr>';
            const shs = sh.items || [];
            $('shCount').textContent = `${num(shs.length)} แห่ง`;
            $('shTable').tBodies[0].innerHTML = shs.length ? shs.map(s => `<tr><td class="t-title"><b>${esc(s.name)}</b><small>${esc(s.note || '')}${s.verified ? ' · <b class="t-ok">ยืนยันแล้ว</b>' : ''}</small></td>
                <td>${s.capacity ? num(s.capacity) + ' คน' : '–'}</td><td>${s.tel ? `<a href="tel:${esc(s.tel)}">${esc(s.tel)}</a>` : '–'}</td><td>${fmtTime(s.added)}</td>
                <td class="t-act"><a class="dash-btn sm" href="./#map=${s.lat},${s.lng},16&topic=flood"><i class="fa-solid fa-map-location-dot"></i></a>
                    <button type="button" class="dash-btn sm adm danger" data-do="remove-shelter" data-id="${esc(s.id)}" data-name="${esc(s.name)}" title="ลบศูนย์พักพิงนี้"><i class="fa-solid fa-trash-can"></i></button></td></tr>`).join('')
                : '<tr><td colspan="5" class="empty">ยังไม่มีศูนย์พักพิงที่ผู้ใช้เพิ่ม</td></tr>';
        } catch (e) { $('repCount').textContent = 'โหลดไม่ได้ — ' + e.message; }
    }

    /* ---------------- แหล่งข้อมูล ---------------- */
    function renderSources() {
        const sv = summary.services;
        $('svcGrid').innerHTML = [
            kpi({ label: 'Longdo Map', icon: 'fa-map', value: sv.longdo.active ? 'ใช้งานได้' : 'ใช้ทางสำรอง', sub: sv.longdo.daysLeft != null ? `key เหลือ ${sv.longdo.daysLeft} วัน (${esc(sv.longdo.expires)})` : '', tone: !sv.longdo.active ? 'bad' : sv.longdo.daysLeft <= 7 ? 'warn' : 'ok', href: 'api-docs#longdo' }),
            kpi({ label: 'AI (Gemini / OpenRouter)', icon: 'fa-wand-magic-sparkles', value: sv.ai.ready ? 'พร้อม' : 'ยังไม่ได้ตั้งค่า', sub: summary.kpi.events && summary.kpi.events.aiModel ? 'รุ่นล่าสุด ' + esc(summary.kpi.events.aiModel) : '', tone: sv.ai.ready ? 'ok' : 'warn', href: 'api-docs' }),
            kpi({ label: 'แหล่งข้อมูลไม่สด', icon: 'fa-heart-pulse', value: num(summary.health.filter(h => h.state === 'stale').length), sub: `ยังไม่เคยโหลด ${num(summary.health.filter(h => h.state === 'missing').length)} แหล่ง`, tone: summary.health.some(h => h.state === 'stale') ? 'warn' : 'ok', href: 'dashboard#sources' })
        ].join('');
        const ST = { ok: ['สด', 't-ok'], stale: ['ไม่สด', 't-warn'], missing: ['ยังไม่มีแคช', 't-muted'] };
        $('srcTable').tBodies[0].innerHTML = summary.health.map(h => `<tr><td class="t-title"><b>${esc(h.name)}</b><small>${esc(h.file)}</small></td>
            <td><b class="${ST[h.state][1]}">${ST[h.state][0]}</b></td><td>${h.updatedAt ? fmtTime(h.updatedAt) + `<small>${secTxt(h.age)}ที่แล้ว</small>` : '–'}</td>
            <td>${h.every ? 'ทุก ' + secTxt(h.every) : 'เมื่อมีการแจ้ง'}</td><td>${h.kb != null ? num(h.kb) + ' KB' : '–'}</td><td><code>${esc(h.api)}</code></td>
            <td class="t-act">${h.refreshable ? `<button type="button" class="dash-btn sm adm" data-do="refresh" data-key="${h.key}" title="ลบแคชให้ดึงใหม่"><i class="fa-solid fa-rotate"></i> ดึงใหม่</button>` : ''}</td></tr>`).join('');
    }

    /* ---------------- ตั้งค่า ---------------- */
    function renderSettings() {
        const s = summary.settings || {};
        if (document.activeElement && document.activeElement.closest('#sysForm, #annForm')) return;
        $('sysPreset').value = s.defaultPreset || '';
        $('sysAi').checked = s.aiSearch !== false;
        const a = s.announcement;
        if (a) { const f = $('annForm'); f.text.value = a.text; f.level.value = a.level; }
    }

    /* ---------------- เหตุการณ์ของปุ่ม ---------------- */
    document.addEventListener('click', async e => {
        const tab = e.target.closest('[data-tab]');
        if (tab) { showTab(tab.dataset.tab); return; }
        const b = e.target.closest('[data-do]');
        if (!b) return;
        const id = b.dataset.id;
        try {
            if (b.dataset.do === 'login') { await window.AdminAuth.promptLogin(); await refreshAdmin(); return; }
            if (b.dataset.do === 'hide' || b.dataset.do === 'verify') {
                const field = b.dataset.do === 'hide' ? 'hidden' : 'verified', on = b.dataset.on === '1';
                await act({ action: 'event-' + b.dataset.do, id, [field]: on });
                const it = events.items.find(x => x.id === id);
                if (it) it[field] = on;
                renderEvents();
                toast(b.dataset.do === 'hide' ? (on ? 'ซ่อนจากแผนที่แล้ว' : 'แสดงบนแผนที่อีกครั้งแล้ว') : (on ? 'บันทึกว่าผู้ดูแลยืนยันแล้ว' : 'ยกเลิกการยืนยันแล้ว'));
            } else if (b.dataset.do === 'remove-manual') {
                if (!window.confirm('เอาเหตุการณ์นี้ออกจากแผนที่?')) return;
                await act({ action: 'event-remove', id });
                events.manual = events.manual.filter(m => m.id !== id); renderManual(); toast('เอาออกแล้ว — หายจากแผนที่ในรอบอัปเดตถัดไป');
            } else if (b.dataset.do === 'refresh') {
                const d = await act({ action: 'cache-refresh', source: b.dataset.key });
                toast(d.removed.length ? 'ลบแคชแล้ว — คำขอถัดไปจะดึงจากต้นทางใหม่' : 'ไม่มีแคชให้ลบ');
                loadSummary();
            } else if (b.dataset.do === 'clear-report') {
                if (!window.confirm('ปิดรายงานนี้ (ไม่แสดงบนแผนที่)?')) return;
                await write('./api/report.php?action=clear', { id });
                toast('ปิดรายงานแล้ว'); loadReports();
            } else if (b.dataset.do === 'remove-shelter') {
                if (!window.confirm(`ลบศูนย์พักพิง "${b.dataset.name}" ออกจากระบบ? ย้อนกลับไม่ได้`)) return;
                await write('./api/report.php?action=shelter-gone', { id });
                toast('ลบศูนย์พักพิงแล้ว'); loadReports();
            }
        } catch (err) { if (err.message !== 'not configured') toast('ทำไม่สำเร็จ — ' + err.message); }
    });
    $('dashAdmin').addEventListener('click', async () => {
        if (admin.authenticated) { await window.AdminAuth.logout(); await refreshAdmin(); toast('ออกจากระบบแล้ว'); return; }
        if (!admin.configured) { showTab('settings'); return; }
        await window.AdminAuth.promptLogin(); await refreshAdmin();
    });
    ['evQ', 'evCat', 'evLevel', 'evHidden'].forEach(id => $(id).addEventListener(id === 'evQ' ? 'input' : 'change', renderEvents));
    $('evDays').addEventListener('change', loadEvents);
    $('manualForm').addEventListener('submit', async e => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target));
        try {
            const d = await act({ action: 'event-add', ...f, lat: +f.lat, lng: +f.lng, scale: +f.scale, hours: +f.hours });
            $('manualMsg').textContent = 'บันทึกแล้ว — ขึ้นแผนที่ในรอบอัปเดตถัดไป';
            events.manual = (events.manual || []).concat(d.event); renderManual();
            e.target.reset();
        } catch (err) { $('manualMsg').textContent = err.message === 'not configured' ? '' : 'บันทึกไม่ได้ — ' + err.message; }
    });
    $('annForm').addEventListener('submit', async e => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target));
        try { await act({ action: 'settings', announcement: { text: f.text, level: f.level, hours: +f.hours } }); $('annMsg').textContent = f.text.trim() ? 'เผยแพร่แล้ว — ผู้เข้าชมเห็นเมื่อโหลดหน้าแผนที่' : 'ยกเลิกประกาศแล้ว'; loadSummary(); }
        catch (err) { $('annMsg').textContent = err.message === 'not configured' ? '' : 'บันทึกไม่ได้ — ' + err.message; }
    });
    $('annClear').addEventListener('click', async () => {
        try { await act({ action: 'settings', announcement: { text: '' } }); $('annForm').text.value = ''; $('annMsg').textContent = 'ยกเลิกประกาศแล้ว'; loadSummary(); }
        catch (err) { $('annMsg').textContent = err.message === 'not configured' ? '' : 'บันทึกไม่ได้ — ' + err.message; }
    });
    $('sysForm').addEventListener('submit', async e => {
        e.preventDefault();
        try { await act({ action: 'settings', defaultPreset: $('sysPreset').value || null, aiSearch: $('sysAi').checked }); $('sysMsg').textContent = 'บันทึกแล้ว'; loadSummary(); }
        catch (err) { $('sysMsg').textContent = err.message === 'not configured' ? '' : 'บันทึกไม่ได้ — ' + err.message; }
    });

    function showTab(name) {
        document.querySelectorAll('.dash-nav [data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
        document.querySelectorAll('.dash-tab').forEach(s => { s.hidden = s.dataset.panel !== name; });
        if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
        if (name === 'events') { if (!events) loadEvents(); setTimeout(() => { initPickMap(); if (pickMap) pickMap.invalidateSize(); }, 50); }
        if (name === 'reports') loadReports();
        window.scrollTo({ top: 0 });
    }

    // เริ่ม
    refreshAdmin();
    loadSummary().then(() => { if (location.hash.slice(1) !== 'events') loadEvents(); });
    const first = location.hash.slice(1);
    showTab(['overview', 'events', 'reports', 'sources', 'settings'].includes(first) ? first : 'overview');
    setInterval(() => { if (!document.hidden) loadSummary(); }, 60000);
    setInterval(() => { if (!document.hidden && !$('evQ').value && document.querySelector('[data-panel="events"]').hidden === false) loadEvents(); }, 120000);
})();
