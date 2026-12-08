/**
 * Camera Hub — ผู้ช่วย AI (Gemini): ถาม · ค้นข่าว · สรุปสถานการณ์ · พาไปจุดที่ถาม · ภาพจำลองระดับน้ำ · เปิดมุมมอง 3 มิติ
 *
 * แผง "ถาม AI" (หัวข้อหลักของระบบ) — เรียก api/ai.php และใช้ H.Scene / H.View3D / H.Map.setFocusArea
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, loadingHtml, errorHtml, toast, isMobile, setSnap, setTopic, camIcon, S } = A;

    /* =====================================================================
     * ผู้ช่วย AI (Gemini): สรุปสถานการณ์ · ถามจากข้อมูลในระบบ · ค้นข่าว · บันทึกในระบบ
     * ===================================================================== */
    const AI_LEVEL = { 'ปกติ': '#22c55e', 'เฝ้าระวัง': '#f59e0b', 'วิกฤต': '#ef4444' };
    const AI_KIND = { brief: ['fa-file-lines', 'สรุปสถานการณ์'], answer: ['fa-comments', 'คำถาม'], search: ['fa-magnifying-glass', 'ค้นข่าว'], incident: ['fa-location-crosshairs', 'ค้นหาเหตุ'] };
    const AI_SUGGEST = {
        ask: ['ลาดกระบัง', 'ลำลูกกาท่วมไหม', 'ถนนเจ้าคุณทหารผ่านได้ไหม', 'คลองไหนน้ำกำลังขึ้น', 'ปทุมธานีน่าห่วงตรงไหน'],
        search: ['น้ำท่วมปทุมธานีล่าสุด', 'ศูนย์พักพิงน้ำท่วม กรุงเทพ', 'เยียวยาน้ำท่วม 2569', 'ระบายน้ำเขื่อนเจ้าพระยา'],
        incident: ['อุบัติเหตุ', 'ไฟไหม้', 'ชุมนุม', 'ปิดถนน', 'อุบัติเหตุ บางนา', 'รถชน พระราม 2']
    };
    // คำที่บอกว่าเป็นการค้นหาเหตุ (พิมพ์ในช่องด้านบนแล้วกด Enter = ค้นหาเหตุแทนการถาม AI)
    const INCIDENT_RE = /อุบัติเหตุ|รถชน|ชนกัน|ชนท้าย|รถคว่ำ|พลิกคว่ำ|ไฟไหม้|เพลิงไหม้|ชุมนุม|ประท้วง|ม็อบ|ปิดถนน|ปิดการจราจร|เบี่ยงจราจร|ไฟดับ|เหตุด่วน|จุดเกิดเหตุ/;
    let aiMode = 'ask', aiBusy = false, aiBriefRec = null, aiBriefAt = 0, aiRecords = [];
    async function aiFetch(action, payload) {
        const res = await fetch('./api/ai.php?action=' + action, payload
            ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : { cache: 'no-store' });
        const data = await res.json().catch(() => ({ error: 'เซิร์ฟเวอร์ตอบไม่ถูกรูปแบบ' }));
        if (!res.ok || data.error) throw new Error(data.error || 'HTTP ' + res.status);
        return data;
    }
    // ข้อความจากโมเดลแสดงเป็นข้อความล้วนเสมอ (ไม่ตีความเป็น HTML) — ตัดเครื่องหมาย markdown ที่อาจหลุดมา
    const aiText = s => esc(String(s == null ? '' : s).replace(/\*\*|__|^#+\s*/gm, '')).replace(/\n+/g, '<br>');
    const aiList = (items, cls = 'ai-list') => items && items.length ? `<ul class="${cls}">${items.map(x => `<li>${aiText(x)}</li>`).join('')}</ul>` : '';
    function aiSavedText(saved) {
        if (!saved) return '';
        if (saved.firestore === 'saved') return 'บันทึกที่ Firebase แล้ว';
        if (saved.firestore === 'denied') return 'บันทึกบนเซิร์ฟเวอร์ (Firebase ยังไม่เปิดสิทธิ์เขียน)';
        if (saved.firestore === 'error') return 'บันทึกบนเซิร์ฟเวอร์ (ติดต่อ Firebase ไม่ได้)';
        return 'บันทึกบนเซิร์ฟเวอร์';
    }
    const aiMeta = rec => `<p class="ai-meta"><i class="fa-solid fa-wand-magic-sparkles"></i> Gemini${rec.model ? ' (' + esc(rec.model) + ')' : ''} · ${H.fmtDateTime(rec.createdAt)} · ${H.fmtAge(Date.now() - Date.parse(rec.createdAt))}${rec.saved ? ' · ' + aiSavedText(rec.saved) : ''}</p>`;
    function aiSetsHtml(sets) {
        if (!sets || !sets.length) return '';
        return `<ul class="ai-sets">${sets.map(s => `<li class="${s.ok ? '' : 'off'}"><i class="fa-solid ${s.ok ? 'fa-circle-check' : 'fa-circle-exclamation'}"></i><span>${esc(s.name)}</span><small>${s.ok ? (s.ageMin == null ? 'มีค่า' : s.ageMin + ' นาที') : 'ไม่มีข้อมูลสด'}</small></li>`).join('')}</ul>`;
    }
    function aiBriefHtml(rec) {
        const p = rec.payload || {};
        const color = AI_LEVEL[p.level] || '#94a3b8';
        return `<div class="ai-head"><span class="wchip" style="--w:${color}">สถานการณ์: ${esc(p.level || '–')}</span><span class="src-tag">สรุปโดย AI</span></div>
            <h3 class="ai-title">${aiText(p.headline)}</h3>
            <p>${aiText(p.summary)}</p>
            ${p.highlights && p.highlights.length ? `<h4>ข้อเท็จจริงสำคัญ</h4>${aiList(p.highlights)}` : ''}
            ${p.areas && p.areas.length ? `<h4>พื้นที่ที่น่าห่วง</h4><ul class="ai-areas">${p.areas.map(a => `<li><b>${aiText(a.name)}</b><span>${aiText(a.detail)}</span></li>`).join('')}</ul>` : ''}
            ${p.pathum ? `<h4>ปทุมธานี</h4><p>${aiText(p.pathum)}</p>` : ''}
            ${p.trend ? `<h4>แนวโน้ม 6–12 ชั่วโมง</h4><p>${aiText(p.trend)}</p>` : ''}
            ${p.advice && p.advice.length ? `<h4>ข้อแนะนำ</h4>${aiList(p.advice)}` : ''}
            <details class="ai-more"><summary>ข้อจำกัดและข้อมูลที่ใช้</summary>${aiList(p.caveats)}${aiSetsHtml(p.dataSets)}</details>
            ${aiMeta(rec)}
            <div class="ai-foot"><small>${esc(rec.disclaimer || 'สรุปโดย AI อาจคลาดเคลื่อน ไม่ใช่ประกาศเตือนภัยทางการ')}</small>
                <button type="button" class="btn btn-sm" data-action="ai-refresh"><i class="fa-solid fa-rotate"></i> สรุปใหม่</button></div>`;
    }
    /** ปุ่ม "พาไป" ของสถานที่ที่คำตอบเอ่ยถึง (เฉพาะชื่อที่ระบบรู้พิกัด) */
    function aiGoChips(rec) {
        const p = rec.payload || {};
        const labels = [...new Set([p.focus && p.focus.label, ...(p.places || [])].filter(Boolean))];
        if (!labels.length) return '';
        return `<div class="ai-go"><small>พาไปบนแผนที่</small><div class="chip-row">${labels.map(l => `<button type="button" class="chip chip-go" data-ai-go="${esc(l)}"><i class="fa-solid fa-location-arrow"></i> ${esc(l)}</button>`).join('')}</div></div>`;
    }
    function aiAnswerHtml(rec) {
        const p = rec.payload || {};
        const head = `<p class="ai-q"><i class="fa-solid ${AI_KIND[rec.kind][0]}"></i> ${esc(rec.q || rec.title)}</p>`;
        if (rec.kind === 'search') {
            const src = p.sources || [];
            const ref = n => { const s = src.find(x => x.n === n); return s ? `<a class="ai-ref" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="${esc(s.title + ' — ' + s.source)}">${n}</a>` : ''; };
            return `${head}<p>${aiText(p.summary)}</p>
                ${p.findings && p.findings.length ? `<ul class="ai-list">${p.findings.map(f => `<li>${aiText(f.point)} ${(f.refs || []).map(ref).join('')}</li>`).join('')}</ul>` : ''}
                ${src.length ? `<details class="ai-more" open><summary>แหล่งอ้างอิง ${src.length} รายการ</summary><ol class="ai-sources">${src.map(s => `<li value="${s.n}"><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a><small>${esc(s.source)}${s.t ? ' · ' + H.fmtDateTime(s.t) : ''}</small></li>`).join('')}</ol></details>` : ''}
                ${p.caveats && p.caveats.length ? `<details class="ai-more"><summary>ข้อจำกัด</summary>${aiList(p.caveats)}</details>` : ''}
                ${aiGoChips(rec)}
                <p class="ai-meta-sub">${esc(p.method || '')} · เป็นการสรุปจากพาดหัวและคำโปรย อ่านข่าวต้นทางเพื่อยืนยัน</p>${aiMeta(rec)}`;
        }
        return `${head}<p>${aiText(p.answer)}</p>
            <p class="ai-conf">ความมั่นใจ: <b>${esc(p.confidence || '–')}</b></p>
            ${p.basis && p.basis.length ? `<details class="ai-more"><summary>ข้อมูลที่ใช้ตอบ</summary>${aiList(p.basis)}${aiSetsHtml(p.dataSets)}</details>` : ''}
            ${aiGoChips(rec)}
            ${p.followups && p.followups.length ? `<div class="chip-row ai-follow">${p.followups.map(q => `<button type="button" class="chip" data-ai-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}
            ${aiMeta(rec)}`;
    }
    /** โหลดสรุปสถานการณ์ — เรียกข้อมูลชั้นหลักก่อน เพื่อให้แคชฝั่งเซิร์ฟเวอร์ (ที่ AI ใช้) สดใหม่ */
    async function loadAiBrief(refresh = false) {
        const box = $('aiBrief');
        if (!aiBriefRec) box.innerHTML = loadingHtml('Gemini กำลังอ่านข้อมูลและสรุปสถานการณ์… (ราว 10–30 วินาที)');
        else box.classList.add('refreshing');
        try {
            await Promise.race([
                Promise.allSettled([H.loadCanals(), H.loadBmaSensors(), H.loadCrowd(), H.loadGauges(), H.loadChaoPhraya(), H.loadNews(), H.loadThaiWater(), H.loadTraffy(24)]),
                new Promise(r => setTimeout(r, 8000))
            ]);
            aiBriefRec = await aiFetch('brief' + (refresh ? '&refresh=1' : ''));
            aiBriefAt = Date.now();
            box.innerHTML = aiBriefHtml(aiBriefRec);
            if (refresh && aiBriefRec.cached) toast('สรุปล่าสุดเพิ่งสร้างเมื่อไม่ถึง 3 นาที — ใช้ฉบับเดิม');
            if (!aiBriefRec.cached) loadAiHistory();
        } catch (e) {
            if (!aiBriefRec) box.innerHTML = errorHtml('สรุปด้วย AI ไม่ได้ในขณะนี้ — ' + esc(e.message), 'ai-retry');
            else toast('สรุปใหม่ไม่ได้: ' + e.message);
        }
        box.classList.remove('refreshing');
    }
    async function loadAiHistory() {
        try {
            const data = await aiFetch('history&limit=30');
            aiRecords = data.items || [];
            const info = data.storeInfo || {};
            $('aiStore').textContent = data.store === 'firestore' ? 'Firebase · ' + (info.collection || 'ai_reports') : 'ไฟล์บนเซิร์ฟเวอร์';
            $('aiStore').title = data.store === 'firestore' ? 'อ่านจาก Cloud Firestore' : (info.firestore === 'denied' ? 'Firebase ยังไม่เปิดสิทธิ์เขียน collection ai_reports — ต้อง deploy firestore.rules' : 'ยังไม่ได้เชื่อม Firebase');
            $('aiHistory').innerHTML = aiRecords.length ? aiRecords.map((r, i) => {
                const kind = AI_KIND[r.kind] || AI_KIND.answer;
                return `<li><button type="button" data-ai-rec="${i}"><i class="fa-solid ${kind[0]}"></i>
                    <span><b>${esc(r.title)}</b><small>${kind[1]} · ${H.fmtDateTime(r.createdAt)}${r.level ? ' · ' + esc(r.level) : ''}</small></span></button></li>`;
            }).join('') : '<li class="panel-note">ยังไม่มีบันทึก</li>';
        } catch (e) {
            $('aiHistory').innerHTML = `<li>${errorHtml('โหลดบันทึกไม่ได้', 'ai-history')}</li>`;
        }
    }
    function setAiMode(mode) {
        aiMode = mode === 'search' || mode === 'incident' ? mode : 'ask';
        document.querySelectorAll('#aiMode .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.aiMode === aiMode)));
        $('aiQ').placeholder = { ask: 'เช่น ลาดกระบังท่วมไหม · ถนนเจ้าคุณทหารผ่านได้ไหม', search: 'เช่น น้ำท่วมปทุมธานีล่าสุด', incident: 'เช่น อุบัติเหตุ บางนา · ไฟไหม้ · ชุมนุม' }[aiMode];
        $('aiSuggest').innerHTML = AI_SUGGEST[aiMode].map(q => `<button type="button" class="chip" data-ai-q="${esc(q)}">${esc(q)}</button>`).join('');
    }
    /* ---- พื้นที่ที่ AI พาไป: การ์ดตัวเลข + ภาพจำลองระดับน้ำ + ขีดขอบบนแผนที่ ---- */
    const AI_KIND_TH = { district: 'เขต', amphoe: 'อำเภอ', province: 'จังหวัด', place: 'ย่าน', road: 'ถนน', canal: 'คลอง' };
    let aiFocus = null, aiTicket = 0;
    function aiFocusStats(f) {
        const s = f.stats || {}, out = [];
        if (s.canalTotal) out.push(['fa-water', s.canalCrit ? '#f87171' : s.canalWarn ? '#fbbf24' : '#4ade80', `คลองวิกฤต ${num(s.canalCrit)} · เฝ้าระวัง ${num(s.canalWarn)}`, `จาก ${num(s.canalTotal)} จุดวัด${s.canalRising ? ' · น้ำกำลังขึ้น ' + num(s.canalRising) : ''}`]);
        if (s.roadTotal) out.push(['fa-road', s.roadFlood ? '#f87171' : '#4ade80', s.roadFlood ? `ถนนมีน้ำ ${num(s.roadFlood)} จุด${s.roadMaxCm != null ? ' · ลึกสุด ' + num(s.roadMaxCm) + ' ซม.' : ''}` : 'เซนเซอร์ถนนแห้งทุกจุด', `จาก ${num(s.roadTotal)} จุดวัดที่ใช้งานได้`]);
        if (s.crowdActive || s.crowdCleared) out.push(['fa-people-group', s.crowdActive ? '#fbbf24' : '#4ade80', `ประชาชนแจ้งยังมีน้ำ ${num(s.crowdActive)} จุด`, `${s.crowdMaxCm ? 'ลึกสุดที่แจ้ง ' + num(s.crowdMaxCm) + ' ซม. · ' : ''}แจ้งว่าลดแล้ว ${num(s.crowdCleared)} · ยังไม่ตรวจสอบ`]);
        if (s.traffyOpen != null) out.push(['fa-bullhorn', '#94a3b8', `เรื่องร้องเรียนค้าง ${num(s.traffyOpen)} เรื่อง`, 'Traffy Fondue 24 ชม.']);
        if (s.rain24Max != null) out.push(['fa-cloud-rain', '#7dd3fc', `ฝน 24 ชม. สูงสุด ${num(s.rain24Max, 1)} มม.`, `1 ชม. ล่าสุด ${s.rain1Max != null ? num(s.rain1Max, 1) : '–'} มม.`]);
        return out;
    }
    /** กล้องในพื้นที่ (ไม่เกิน 3 ตัว เรียงจากใกล้ศูนย์กลาง) */
    function aiFocusCams(f) {
        const [s, w, n, e] = f.bbox;
        const inside = S.cameras.filter(c => c.lat >= s && c.lat <= n && c.lng >= w && c.lng <= e)
            .map(c => ({ c, d: H.km(f.center, [c.lat, c.lng]) })).sort((a, b) => a.d - b.d).slice(0, 3);
        if (!inside.length) return '';
        return `<div class="pop-cams"><small>กล้องในพื้นที่นี้</small>${inside.map(({ c }) => `<button type="button" class="btn btn-sm btn-block" data-open="${esc(c.key)}"><i class="fa-solid ${camIcon(c)}"></i> ${esc(c.name)}</button>`).join('')}</div>`;
    }
    function aiFocusHtml(f) {
        const color = AI_LEVEL[f.level] || '#94a3b8';
        const sc = f.scene || {};
        const scenes = (sc.streetCm > 0 ? H.Scene.street({ cm: sc.streetCm, source: sc.streetSource, name: sc.streetName }) : '')
            + (sc.canal && sc.canal.pct != null ? H.Scene.canal({ pct: sc.canal.pct, warnPct: sc.canal.warnPct, critPct: sc.canal.critPct, name: sc.canal.name, river: sc.canal.river }) : '');
        const stats = aiFocusStats(f);
        return `<div class="card ai-focus" data-focus="${esc(f.label)}">
            <div class="ai-head"><span class="wchip" style="--w:${color}">${esc(f.level)}</span><span class="src-tag">${AI_KIND_TH[f.kind] || 'พื้นที่'} · จากจุดวัดจริง</span></div>
            <h3 class="ai-title"><i class="fa-solid fa-location-dot"></i> ${esc(f.label)}</h3>
            ${f.hasData ? `<ul class="ai-stats">${stats.map(([icon, c, head, sub]) => `<li style="--c:${c}"><i class="fa-solid ${icon}"></i><span><b>${esc(head)}</b><small>${esc(sub)}</small></span></li>`).join('')}</ul>`
                : '<p class="layer-empty">ไม่มีจุดวัดคลอง เซนเซอร์ถนน หรือรายงานของประชาชนในพื้นที่นี้ จึงบอกไม่ได้ว่าท่วมหรือไม่ — ข้อมูลรายพื้นที่ครอบคลุมกรุงเทพฯ และปริมณฑลเป็นหลัก</p>'}
            ${scenes ? `<div class="ai-scenes">${scenes}</div>` : ''}
            <div class="ai-actions">
                <button type="button" class="btn btn-sm" data-action="ai-fly"><i class="fa-solid fa-location-crosshairs"></i> ไปที่แผนที่</button>
                <button type="button" class="btn btn-sm btn-primary" data-action="ai-3d"><i class="fa-solid fa-cube"></i> ดูภาพ 3 มิติ</button>
                <button type="button" class="btn btn-sm" data-action="ai-link"><i class="fa-solid fa-link"></i> คัดลอกลิงก์</button>
                ${scenes ? '<button type="button" class="btn btn-sm" data-action="ai-replay"><i class="fa-solid fa-rotate-left"></i> เล่นภาพน้ำขึ้นอีกครั้ง</button>' : ''}
            </div>
            ${aiFocusCams(f)}
            <p class="ai-meta-sub">ตัวเลขนับจากจุดวัดและรายงานที่อยู่ในขอบเขตนี้ · ภาพจำลองใช้ค่าจุดที่หนักที่สุด เป็นภาพประกอบ ไม่ใช่ภาพจากสถานที่จริง · พื้นที่ที่ไม่มีจุดวัดไม่ได้แปลว่าไม่ท่วม</p>
        </div>`;
    }
    /** แสดงการ์ดพื้นที่ + พาแผนที่ไป (fly = false เมื่อแค่อัปเดตการ์ดจากผลของโมเดล) */
    function showAiFocus(f, { fly = true } = {}) {
        aiFocus = f;
        H.Link.set({ q: f.label });   // ลิงก์ของหน้านี้พาไปยังพื้นที่เดิมได้
        let slot = $('aiFocusSlot');
        if (!slot) { $('aiAnswer').insertAdjacentHTML('afterbegin', '<div id="aiFocusSlot"></div>'); slot = $('aiFocusSlot'); }
        slot.innerHTML = aiFocusHtml(f);
        H.Map.setFocusArea(f, { fly });
        if (fly && isMobile()) setSnap('half');
    }
    /** พาไปยังสถานที่ตามชื่อ โดยไม่เรียกโมเดล (ปุ่มสถานที่ในคำตอบ / บันทึกเก่า) */
    async function aiGo(label) {
        try {
            const d = await aiFetch('locate&q=' + encodeURIComponent(label));
            if (d.focus) { showAiFocus(d.focus); $('aiAnswer').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
            else toast('ระบบไม่รู้พิกัดของ “' + label + '”');
        } catch (e) { toast('หาตำแหน่งไม่ได้: ' + e.message); }
    }
    async function open3d(focus) {
        toast('กำลังเตรียมภาพ 3 มิติ…');
        const [canals, sensors, crowd] = await Promise.all([H.loadCanals().catch(() => null), H.loadBmaSensors().catch(() => null), H.loadCrowd().catch(() => null)]);
        H.View3D.open({ focus: focus || null, data: { canals: canals ? canals.stations : [], sensors: sensors ? sensors.items : [], crowd: crowd ? crowd.items : [] } });
    }
    /** ภาพรวมทั้งเมืองบนสุดของแผง AI: ค่ากลางของระดับน้ำคลองเทียบตลิ่ง */
    async function renderAiHero() {
        const box = $('aiHero');
        let data;
        try { data = await H.loadCanals(); } catch (e) { box.hidden = true; return; }
        const live = data.stations.filter(st => H.canalLevel(st) !== 'none');
        const pcts = live.filter(st => st.wl != null && st.bed != null && st.bank != null && st.bank > st.bed).map(st => (st.wl - st.bed) / (st.bank - st.bed)).sort((a, b) => a - b);
        if (pcts.length < 5) { box.hidden = true; return; }
        const median = pcts[Math.floor(pcts.length / 2)];
        const count = k => live.filter(st => st.level === k).length;
        const over = pcts.filter(p => p > 1).length;
        box.innerHTML = `<div class="ai-head"><strong>คลองกรุงเทพฯ ตอนนี้</strong><span class="src-tag">วัดล่าสุด ${data.summary && data.summary.latest ? H.fmtTime(H.thaiTime(data.summary.latest)) : '–'} น.</span></div>
            ${H.Scene.canal({ pct: median, title: `ค่ากลางของจุดวัด: น้ำอยู่ที่ ${Math.round(median * 100)}% ของความสูงตลิ่ง` })}
            <ul class="ai-stats ai-stats-row">
                <li style="--c:#f87171"><span><b>${num(count('crit'))}</b><small>วิกฤต</small></span></li>
                <li style="--c:#fbbf24"><span><b>${num(count('warn'))}</b><small>เฝ้าระวัง</small></span></li>
                <li style="--c:#fca5a5"><span><b>${num(live.filter(st => st.trend === 'up').length)}</b><small>น้ำกำลังขึ้น</small></span></li>
                <li style="--c:#e2e8f0"><span><b>${num(over)}</b><small>ล้นตลิ่ง</small></span></li>
            </ul>
            <div class="ai-actions"><button type="button" class="btn btn-sm btn-primary" data-action="ai-3d-city"><i class="fa-solid fa-cube"></i> ดูภาพ 3 มิติทั้งเมือง</button></div>`;
        box.hidden = false;
    }

    async function aiSubmit(question) {
        const q = (question != null ? question : $('aiQ').value).trim().replace(/\s+/g, ' ');
        if (aiBusy) return;
        if (aiMode === 'incident') { incidentSearch(q); return; }
        if (q.length < 3) { toast('พิมพ์คำถามหรือชื่อสถานที่อย่างน้อย 3 ตัวอักษร'); $('aiQ').focus(); return; }
        aiBusy = true;
        const ticket = ++aiTicket;
        $('aiQ').value = q; $('aiCount').textContent = q.length + '/300';
        $('aiSend').disabled = true;
        const box = $('aiAnswer');
        box.innerHTML = `<div id="aiFocusSlot"></div><div class="card" id="aiReply"><p class="ai-q"><i class="fa-solid ${AI_KIND[aiMode === 'ask' ? 'answer' : 'search'][0]}"></i> ${esc(q)}</p>${loadingHtml(aiMode === 'ask' ? 'Gemini กำลังหาคำตอบจากข้อมูลในระบบ…' : 'กำลังค้นข่าวและให้ Gemini สรุป…')}</div>`;
        aiFocus = null;
        H.Link.set({ q: null });
        H.Map.clearFocusArea();
        box.scrollIntoView({ block: 'start', behavior: 'smooth' });
        // 1) หาสถานที่ในคำถามทันที (ไม่ต้องรอโมเดล) → พาแผนที่ไป + ภาพจำลองระดับน้ำ
        const located = aiFetch('locate&q=' + encodeURIComponent(q)).then(d => {
            if (ticket === aiTicket && d.focus) showAiFocus(d.focus);
            return d.focus || null;
        }).catch(() => null);
        // 2) คำตอบจากโมเดล
        try {
            const rec = await aiFetch(aiMode, { q });
            if (ticket !== aiTicket) return;
            const found = await located;
            // พื้นที่จากฝั่งโมเดล (ชุดเดียวกัน) ใช้เมื่อการหาแบบทันทีไม่สำเร็จ
            if (!found && rec.payload && rec.payload.focus) showAiFocus({ ...rec.payload.focus, ...(rec.focusGeo || {}) });
            $('aiReply').innerHTML = aiAnswerHtml(rec);
            if (!rec.cached) loadAiHistory();
        } catch (e) {
            if (ticket === aiTicket && $('aiReply')) $('aiReply').innerHTML = `<p class="ai-q"><i class="fa-solid fa-comments"></i> ${esc(q)}</p><p class="layer-error"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(e.message)}</p>`;
        }
        aiBusy = false;
        $('aiSend').disabled = false;
    }
    /* ---- ค้นหาเหตุ: ค้นในคลังเหตุการณ์ของระบบ ไม่พอ = ค้นข่าวใหม่ให้ AI จำแนกและบันทึกลงระบบเอง แล้วพาไปที่จุดเกิดเหตุ ---- */
    const EV_ICON = { closure: 'fa-road-barrier', protest: 'fa-people-group', accident: 'fa-car-burst', fire: 'fa-fire', festival: 'fa-champagne-glasses', concert: 'fa-music',
        transport: 'fa-train-subway', meeting: 'fa-landmark', outage: 'fa-plug-circle-xmark', other: 'fa-circle-exclamation' };
    const EV_LEVEL = { high: '#ef4444', medium: '#f59e0b', low: '#94a3b8' };
    let evResults = [];
    function incidentRows(d) {
        return `<ul class="report-list ev-list ai-ev-list">${d.items.map((it, i) => {
            const seen = it.lastSeen || it.t;
            const tags = [it.stale ? 'พบล่าสุด ' + H.fmtAge(Date.now() - Date.parse(seen)) : '', it.nearKm != null ? `ห่าง ${num(it.nearKm, 1)} กม. จาก${esc(d.focus ? d.focus.label : 'พื้นที่ที่ค้น')}` : '',
                it.partial ? 'ตรงบางคำ' : '', it.searched ? 'เพิ่งค้นเจอและบันทึก' : ''].filter(Boolean);
            return `<li><button type="button" data-ev-hit="${i}">
                <i class="ev-prob" style="--c:${EV_LEVEL[it.level] || EV_LEVEL.low}">${it.prob}%</i>
                <span><b><i class="fa-solid ${EV_ICON[it.cat] || EV_ICON.other}"></i> ${esc(it.title)}</b><small>${esc(it.catTh || '')} · ${esc(it.place || '')}${tags.length ? ' · ' + esc(tags.join(' · ')) : ''}</small></span>
                <time>${esc(H.fmtAge(Date.now() - Date.parse(it.t)).replace('ที่แล้ว', ''))}</time></button></li>`;
        }).join('')}</ul>`;
    }
    async function incidentSearch(q, fresh = false) {
        if (q.length < 2) { toast('พิมพ์ประเภทเหตุหรือชื่อพื้นที่ เช่น อุบัติเหตุ บางนา'); return; }
        aiBusy = true;
        const ticket = ++aiTicket;
        $('aiQ').value = q; $('aiCount').textContent = q.length + '/300';
        $('aiSend').disabled = true;
        H.Map.clearFocusArea();
        const box = $('aiAnswer');
        box.innerHTML = `<div class="card" id="aiReply"><p class="ai-q"><i class="fa-solid fa-location-crosshairs"></i> ${esc(q)}</p>${loadingHtml(fresh ? 'กำลังค้นข่าวใหม่ ให้ AI จำแนก หาพิกัด แล้วบันทึกลงระบบ…' : 'กำลังค้นในคลังเหตุการณ์ของระบบ — ถ้ายังไม่มี AI จะค้นข่าวใหม่และบันทึกให้เอง…')}</div>`;
        box.scrollIntoView({ block: 'start', behavior: 'smooth' });
        try {
            const d = await H.loadEventSearch(q, fresh);
            if (ticket !== aiTicket) return;
            evResults = d.items;
            const how = d.searched ? `ค้นข่าวใหม่ ${num(d.headlines)} พาดหัว · บันทึกเหตุใหม่ลงระบบ ${num(d.added)} รายการ${d.aiModel ? ' (AI ' + esc(d.aiModel) + ')' : d.aiReady ? '' : ' (ยังไม่ได้ตั้งค่า AI จึงจำแนกด้วยคำสำคัญ)'}` : 'จากคลังเหตุการณ์ที่ระบบบันทึกไว้เอง';
            $('aiReply').innerHTML = `<p class="ai-q"><i class="fa-solid fa-location-crosshairs"></i> ${esc(d.q)}</p>
                <p class="layer-count"><strong>${num(d.count)}</strong> เหตุที่ตรงกัน <small>${how}</small></p>
                ${d.count ? incidentRows(d) : `<p class="layer-empty">ไม่พบเหตุที่ตรงกับคำค้น${d.focus ? ' — พาไปที่ ' + esc(d.focus.label) + ' แทน' : ''}</p>`}
                <div class="ai-ev-tools"><button type="button" class="btn btn-sm" data-action="ev-search-fresh"><i class="fa-solid fa-rotate"></i> ค้นข่าวใหม่อีกรอบ</button>
                    <button type="button" class="btn btn-sm" data-action="ev-archive"><i class="fa-solid fa-box-archive"></i> คลังเหตุการณ์ 7 วัน</button></div>
                <p class="panel-note">${esc(d.note)}</p>`;
            if (d.items.length) A.showEventItem(d.items[0], { analyse: true });
            else if (d.focus) { H.Map.focus([d.focus.lat, d.focus.lng], d.focus.precision === 'district' ? 13 : 15); if (isMobile()) setSnap('peek'); toast('ไม่พบเหตุที่ตรงกัน — พาไปที่ ' + d.focus.label); }
        } catch (e) {
            if (ticket === aiTicket && $('aiReply')) $('aiReply').innerHTML = `<p class="ai-q"><i class="fa-solid fa-location-crosshairs"></i> ${esc(q)}</p><p class="layer-error"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(e.message)}</p>`;
        } finally {
            aiBusy = false;
            $('aiSend').disabled = false;
        }
    }
    async function showArchive() {
        const box = $('aiAnswer');
        box.innerHTML = `<div class="card" id="aiReply">${loadingHtml('กำลังโหลดคลังเหตุการณ์…')}</div>`;
        try {
            const d = await H.loadEventArchive(7);
            evResults = d.items.slice(0, 60);
            $('aiReply').innerHTML = `<p class="ai-q"><i class="fa-solid fa-box-archive"></i> คลังเหตุการณ์ 7 วันล่าสุด</p>
                <p class="layer-count"><strong>${num(d.count)}</strong> เหตุที่ระบบบันทึกไว้เอง <small>แสดง ${num(evResults.length)} รายการล่าสุด</small></p>
                ${incidentRows({ items: evResults.map(it => ({ ...it, stale: Date.now() - Date.parse(it.lastSeen) > 3 * 3600000 })) })}
                <p class="panel-note">${esc(d.note)}</p>`;
        } catch (e) { $('aiReply').innerHTML = `<p class="layer-error"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(e.message)}</p>`; }
    }
    /** ถาม AI จากช่องค้นหาบนแถบบน: เปิดแผง AI แล้วส่งคำถาม */
    /** ส่งคำถาม/คำค้นจากที่อื่นในหน้า (ช่องบนแถบบน ปุ่ม "ค้นข่าวเหตุการณ์นี้" ใน popup) — mode: 'ask' | 'search' */
    function aiCommand(text, mode) {
        const q = String(text || '').trim();
        if (!mode && INCIDENT_RE.test(q)) mode = 'incident';
        if (mode) setAiMode(mode);
        if (q.length < 3) { setTopic('ai'); $('aiQ').focus(); return; }
        setTopic('ai');
        if (isMobile()) setSnap('half');
        aiSubmit(q);
    }
    function showAiRecord(i) {
        const rec = aiRecords[i];
        if (!rec) return;
        if (rec.kind === 'brief') { $('aiBrief').innerHTML = aiBriefHtml(rec); $('aiBrief').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
        aiTicket++;
        $('aiAnswer').innerHTML = `<div id="aiFocusSlot"></div><div class="card" id="aiReply">${aiAnswerHtml(rec)}</div>`;
        $('aiAnswer').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    function renderAi() {
        if (!$('aiSuggest').children.length) setAiMode(aiMode);
        renderAiHero();
        if (!aiBriefRec || Date.now() - aiBriefAt > 10 * 60000) loadAiBrief();
        loadAiHistory();
    }


    /* ---- ลงทะเบียน ---- */
    A.onTopic('ai', renderAi);
    A.onClick('ai-go', aiGo);
    A.onClick('ai-q', value => aiSubmit(value));
    A.onClick('ai-rec', value => showAiRecord(Number(value)));
    A.onClick('ai-mode', setAiMode);
    A.onAction('ai-refresh', () => loadAiBrief(true));
    A.onClick('ev-hit', i => { const it = evResults[+i]; if (it) A.showEventItem(it, { analyse: true }); });
    A.onAction('ev-search-fresh', () => incidentSearch($('aiQ').value.trim(), true));
    A.onAction('ev-archive', showArchive);
    A.onAction('ai-retry', () => loadAiBrief());
    A.onAction('ai-history', loadAiHistory);
    A.onAction('ai-fly', () => { if (aiFocus) { H.Map.setFocusArea(aiFocus); if (isMobile()) setSnap('peek'); } });
    A.onAction('ai-3d', () => open3d(aiFocus));
    A.onAction('ai-3d-city', () => open3d(null));
    A.onAction('ai-replay', () => { const slot = $('aiFocusSlot'); if (aiFocus && slot) slot.innerHTML = aiFocusHtml(aiFocus); });
    A.onAction('ai-link', async () => {
        if (!aiFocus) return;
        const url = H.Link.url({ q: aiFocus.label, topic: 'ai', cam: null, map: null });
        try { await navigator.clipboard.writeText(url); toast('คัดลอกลิงก์ของพื้นที่นี้แล้ว'); } catch (e) { window.prompt('คัดลอกลิงก์นี้', url); }
    });
    A.onEscape(() => H.View3D.isOpen() && H.View3D.close());
    A.onInit(() => {
        $('aiForm').addEventListener('submit', e => { e.preventDefault(); aiSubmit(); });
        $('aiQ').addEventListener('input', e => { $('aiCount').textContent = e.target.value.length + '/300'; });
        $('aiQ').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); aiSubmit(); } });
        $('ctl3d').addEventListener('click', () => open3d(aiFocus));
        $('hubSearchAi').addEventListener('click', () => aiCommand($('hubSearch').value));
    });
    // เปิดจากลิงก์ที่มี #q=ชื่อสถานที่ → พาไปที่นั่นทันที (ไม่เรียกโมเดล)
    A.onStart(() => { const q = H.Link.read().q; if (q) { setTopic('ai'); aiGo(q); } });

    Object.assign(A, { aiCommand });
})();
