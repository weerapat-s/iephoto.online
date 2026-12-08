/**
 * Camera Hub — ข่าวและจุดที่เกิด: รายการข่าว หมุดข่าว ภาพข่าว และหน้าต่างดูภาพใหญ่
 *
 * แผง "ข่าว" และชั้นข้อมูล news
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, esc, num, sync, loadingHtml, errorHtml, toast, isMobile, setSnap, refreshLayerUi, nearCamButtons, FL, body } = A;

    let newsData = null, newsFilter = 'all', newsKind = 'all', newsVia = 'all', newsLimit = 80;
    // แพลตฟอร์มของรายการ: สำนักข่าว (RSS/Bing/Google News) · ช่อง YouTube · โพสต์สาธารณะที่ Google News จัดทำดัชนี
    const VIA = { news: ['fa-solid fa-newspaper', '#c084fc'], facebook: ['fa-brands fa-facebook', '#60a5fa'], instagram: ['fa-brands fa-instagram', '#f472b6'], tiktok: ['fa-brands fa-tiktok', '#e2e8f0'],
        youtube: ['fa-brands fa-youtube', '#f87171'], pantip: ['fa-solid fa-comments', '#a78bfa'], linetoday: ['fa-brands fa-line', '#4ade80'], x: ['fa-brands fa-x-twitter', '#e2e8f0'] };
    const viaOf = n => n.via || 'news';
    const KIND_ICON = { hail: 'fa-cloud-meatball', quake: 'fa-house-crack', landslide: 'fa-hill-rockslide', fire: 'fa-fire', flood: 'fa-house-flood-water',
        storm: 'fa-cloud-bolt', cold: 'fa-temperature-half', drought: 'fa-sun-plant-wilt', accident: 'fa-car-burst' };
    const ofKind = n => (newsKind === 'all' || (n.kinds || []).includes(newsKind)) && (newsVia === 'all' || viaOf(n) === newsVia) && H.Time.within(n.t);
    H.Time.feed('news', () => (newsData ? newsData.items.map(n => Date.parse(n.t)) : []));
    const pinned = () => newsData.items.filter(n => n.lat != null && ofKind(n));

    /* =====================================================================
     * ข่าวและจุดที่เกิด
     * ===================================================================== */
    const NEWS_LEVEL = { point: 'ตำแหน่งที่ Floodboard ระบุ', area: 'ระดับย่าน (โดยประมาณ)', district: 'ระดับเขต (โดยประมาณ)', province: 'ระดับจังหวัด (โดยประมาณ)', country: 'ระดับประเทศ (ปักที่เมืองหลัก)' };
    async function setNews(on) {
        FL.news = on;
        sync(['optNews', 'layerNews'], on);
        if (!on) { H.Map.setNews(null); return; }
        try {
            newsData = await H.loadNews();
            if (FL.news) H.Map.setNews(pinned());
        } catch (e) { toast('โหลดข่าวไม่ได้ในขณะนี้'); FL.news = false; sync(['optNews', 'layerNews'], false); refreshLayerUi(); }
        if (body.dataset.topic === 'news') renderNews();
    }
    async function renderNews() {
        const list = $('newsList');
        if (!newsData) {
            list.innerHTML = `<li>${loadingHtml('กำลังโหลดข่าว…')}</li>`;
            try { newsData = await H.loadNews(); } catch (e) { list.innerHTML = `<li>${errorHtml('โหลดข่าวไม่ได้', 'retry-news')}</li>`; return; }
        }
        document.querySelectorAll('#newsFilter .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.nf === newsFilter)));
        // จำนวนบนปุ่มนับเฉพาะรายการในช่วงเวลาที่แสดง (timeline)
        const inTime = newsData.items.filter(n => H.Time.within(n.t));
        const byVia = {}, byKind = {};
        for (const n of inTime) { byVia[viaOf(n)] = (byVia[viaOf(n)] || 0) + 1; for (const k of n.kinds || []) byKind[k] = (byKind[k] || 0) + 1; }
        // ประเภทภัย: ปุ่มเรียงตามจำนวนข่าว — เลือกแล้วทั้งรายการและหมุดบนแผนที่แสดงเฉพาะประเภทนั้น
        const kinds = Object.entries(byKind).sort((a, b) => b[1] - a[1]);
        $('newsKinds').innerHTML = `<button type="button" class="chip" data-nk="all" aria-pressed="${newsKind === 'all'}">ทุกภัย <b>${num(inTime.length)}</b></button>`
            + kinds.map(([k, n]) => `<button type="button" class="chip" data-nk="${esc(k)}" aria-pressed="${newsKind === k}"><i class="fa-solid ${KIND_ICON[k] || 'fa-triangle-exclamation'}"></i> ${esc((newsData.kinds || {})[k] || k)} <b>${num(n)}</b></button>`).join('');
        const vias = Object.keys(VIA).filter(v => byVia[v]);
        $('newsVias').innerHTML = `<button type="button" class="chip" data-nv="all" aria-pressed="${newsVia === 'all'}">ทุกแหล่ง</button>`
            + vias.map(v => `<button type="button" class="chip" data-nv="${v}" aria-pressed="${newsVia === v}" style="--c:${VIA[v][1]}"><i class="${VIA[v][0]}"></i> ${esc((newsData.vias || {})[v] || v)} <b>${num(byVia[v])}</b></button>`).join('');
        const bounds = H.Map.visibleBounds();
        const items = newsData.items.filter(n => ofKind(n) && (newsFilter === 'all' ? true : newsFilter === 'photo' ? !!n.img : newsFilter === 'located' ? n.lat != null : n.lat != null && bounds.contains([n.lat, n.lng])));
        const located = inTime.filter(n => n.lat != null).length;
        const photos = inTime.filter(n => n.img).length;
        $('newsSub').textContent = `${num(inTime.length)} รายการใน ${H.Time.label()} ล่าสุด${inTime.length < newsData.items.length ? ` (ซ่อน ${num(newsData.items.length - inTime.length)} ที่เก่ากว่า)` : ''} · มีภาพ ${num(photos)} · ระบุตำแหน่งได้ ${num(located)} · ค้นอัตโนมัติทุก 3 นาที · ล่าสุด ${H.fmtTime(newsData.fetchedAt)}`;
        list.innerHTML = items.length ? items.slice(0, newsLimit).map((n, i) => {
            const idx = newsData.items.indexOf(n);
            const via = VIA[viaOf(n)] || VIA.news;
            const isNew = n.t && Date.parse(n.t) > seenMark;
            const meta = `${isNew ? '<b class="news-new">ใหม่</b> ' : ''}<i class="${via[0]} news-via" style="color:${via[1]}" title="${esc((newsData.vias || {})[viaOf(n)] || '')}"></i> ${newsKind === 'all' && n.kind && n.kind !== 'flood' ? `<b class="news-kind"><i class="fa-solid ${KIND_ICON[n.kind] || 'fa-triangle-exclamation'}"></i> ${esc((newsData.kinds || {})[n.kind] || '')}</b> · ` : ''}${esc(n.source || '')}${n.t ? ' · ' + H.fmtAge(Date.now() - Date.parse(n.t)) : ''}`;
            return `<li class="news-item">
                ${newsThumbHtml(n, idx)}
                ${n.lat != null
                    ? `<button type="button" class="news-row" data-news="${idx}"><span class="news-title">${esc(n.title)}</span><span class="news-meta">${meta}</span><span class="news-place"><i class="fa-solid fa-location-dot"></i> ${esc(n.place)}</span></button>`
                    : `<div class="news-row"><span class="news-title">${esc(n.title)}</span><span class="news-meta">${meta}</span></div>`}
                <a class="news-link" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer" aria-label="อ่านข่าวที่ต้นทาง: ${esc(n.title)}"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
            </li>`;
        }).join('') + (items.length > newsLimit ? `<li><button type="button" class="btn btn-sm btn-block" data-action="news-more">แสดงเพิ่ม (อีก ${num(items.length - newsLimit)} รายการ)</button></li>` : '')
            : '<li class="empty"><i class="fa-regular fa-newspaper"></i><strong>ไม่มีข่าวในเงื่อนไขนี้</strong><span>ลองเลือก “ทั้งหมด” หรือย่อแผนที่ออก</span></li>';
        $('newsNote').textContent = (newsData.note || '') + ' · รายการจาก Facebook · Instagram · TikTok · X · Pantip เป็นโพสต์สาธารณะที่ Google News จัดทำดัชนี ยังไม่ได้ตรวจสอบและไม่มีภาพ · แสดงเฉพาะพาดหัวและภาพตัวอย่าง แตะภาพเพื่อดูภาพใหญ่ กดลูกศรเพื่ออ่านที่เว็บต้นทาง' + (newsData.stale ? ' · ข้อมูลเดิม (รอบล่าสุดดึงไม่สำเร็จ)' : '');
    }
    /** ภาพย่อของข่าว (โหลดจากเว็บต้นทางโดยตรง) — โหลดไม่ได้ก็เอาออก ไม่ทิ้งกรอบว่าง */
    function newsThumbHtml(n, idx, cls = 'news-thumb') {
        if (!n.img) return '';
        return `<button type="button" class="${cls}" data-photo="${idx}" aria-label="ดูภาพข่าว: ${esc(n.title)}"><img src="${esc(n.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></button>`;
    }
    function newsPopupHtml(items, lat, lng) {
        const first = items[0];
        const lead = items.find(n => n.img);   // ภาพนำ = ข่าวแรกในกลุ่มที่มีภาพ
        const idxOf = n => newsData.items.indexOf(n);
        return `<div class="pop pop-wide"><span class="wchip" style="--w:#c084fc">ข่าว ${items.length > 1 ? num(items.length) + ' เรื่อง' : ''}</span>
            <h3>${esc(first.place || 'ตำแหน่งข่าว')}</h3>
            <p class="pop-sub">${esc(NEWS_LEVEL[first.level] || '')}</p>
            ${lead ? `<button type="button" class="pop-photo-btn" data-photo="${idxOf(lead)}" aria-label="ดูภาพข่าว: ${esc(lead.title)}">
                <img class="pop-photo" src="${esc(lead.img)}" alt="" referrerpolicy="no-referrer" onerror="this.closest('.pop-photo-btn').remove()">
                <span><i class="fa-solid fa-expand"></i> ภาพ: ${esc(lead.source || 'สำนักข่าวต้นทาง')}</span></button>` : ''}
            <ul class="pop-news">${items.slice(0, 6).map(n => `<li>${n !== lead ? newsThumbHtml(n, idxOf(n), 'pop-thumb') : ''}<div><a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a><small>${esc(n.source || '')}${n.t ? ' · ' + H.fmtAge(Date.now() - Date.parse(n.t)) : ''}</small></div></li>`).join('')}</ul>
            ${items.length > 6 ? `<p class="pop-sub">และอีก ${items.length - 6} เรื่อง — ดูในแผงข่าว</p>` : ''}
            ${nearCamButtons(lat, lng, 2)}</div>`;
    }
    /** หน้าต่างดูภาพข่าวขนาดใหญ่ พร้อมพาดหัว แหล่งข่าว และลิงก์ไปอ่านที่ต้นทาง */
    let photoReturn = null;
    function openPhoto(idx) {
        const n = newsData && newsData.items[idx];
        if (!n || !n.img) return;
        photoReturn = document.activeElement;
        const view = $('photoView');
        // ภาพย่อของ Bing News ขอขนาดใหญ่ขึ้นได้จาก URL เดิม
        $('photoImg').src = n.img.replace('&w=640&h=360&c=14', '&w=1200&h=675&c=14');
        $('photoImg').alt = 'ภาพประกอบข่าว: ' + n.title;
        $('photoTitle').textContent = n.title;
        $('photoMeta').textContent = [n.source, n.t ? H.fmtDateTime(n.t) + ' · ' + H.fmtAge(Date.now() - Date.parse(n.t)) : '', n.place ? n.place + (n.level && n.level !== 'point' ? ' (โดยประมาณ)' : '') : ''].filter(Boolean).join(' · ');
        $('photoLink').href = n.url;
        $('photoLocate').hidden = n.lat == null;
        $('photoLocate').dataset.news = idx;
        view.hidden = false;
        $('photoClose').focus();
    }
    function closePhoto() {
        if ($('photoView').hidden) return false;
        $('photoView').hidden = true;
        $('photoImg').removeAttribute('src');
        if (photoReturn && document.contains(photoReturn)) photoReturn.focus();
        photoReturn = null;
        return true;
    }
    function showNews(idx) {
        const n = newsData && newsData.items[idx];
        if (!n || n.lat == null) return;
        if (!FL.news) setNews(true);
        const same = newsData.items.filter(x => x.lat === n.lat && x.lng === n.lng);
        H.Map.focus([n.lat, n.lng], n.level === 'country' ? 6 : Math.max(H.Map.map.getZoom(), n.level === 'province' ? 9 : 13));
        if (isMobile()) setSnap('peek');
        setTimeout(() => H.Map.popup([n.lat, n.lng], newsPopupHtml([n, ...same.filter(x => x !== n)], n.lat, n.lng)), 350);
    }


    /* =====================================================================
     * ค้นข่าวอัตโนมัติ: ถามเซิร์ฟเวอร์ทุก 3 นาทีว่ามีรายการใหม่ไหม (ชุดเล็ก เฉพาะที่ใหม่กว่ารอบก่อน)
     *   มีข่าวใหม่ → ตัวเลขบนปุ่ม "ข่าว" · แผงข่าว/หมุดที่เปิดอยู่อัปเดตเอง · ข่าวด่วน (ลูกเห็บ แผ่นดินไหว ดินถล่ม) ขึ้นข้อความแจ้ง
     * เซิร์ฟเวอร์เองค้นใหม่ทุก 3 นาที และเพิ่มคำค้นตามสถานการณ์ (จังหวัดที่ฝนหนัก แผ่นดินไหวล่าสุด) เอง
     * ===================================================================== */
    let seenMark = Date.parse(H.store.get('newsSeenAt', '')) || Date.now();   // รายการที่ใหม่กว่านี้ติดป้าย "ใหม่"
    let pollFrom = new Date().toISOString(), unseen = 0;
    const setBadge = () => { $('badgeNews').textContent = unseen ? (unseen > 99 ? '99+' : String(unseen)) : ''; };
    async function pollNews() {
        if (document.hidden) return;
        try {
            const d = await H.loadNewsSince(pollFrom);
            if (!d.newCount) return;
            pollFrom = d.items.reduce((max, n) => (n.t > max ? n.t : max), pollFrom);
            const open = body.dataset.topic === 'news' && body.classList.contains('drawer-open');
            if (!open) { unseen += d.newCount; setBadge(); }
            const urgent = d.items.find(n => ['hail', 'quake', 'landslide'].includes(n.kind) && ['news', 'linetoday', 'youtube'].includes(n.via || 'news'));
            if (urgent && !open) toast('ข่าวด่วน: ' + urgent.title.slice(0, 90));
            H.forget('news');
            if (FL.news || open) {
                newsData = await H.loadNews();
                if (FL.news) H.Map.setNews(pinned());
                if (body.dataset.topic === 'news') renderNews();
            }
        } catch (e) { /* รอบนี้ถามไม่ได้ — รอบหน้าลองใหม่ */ }
    }
    function markSeen() {
        seenMark = Date.parse(H.store.get('newsSeenAt', '')) || seenMark;   // ป้าย "ใหม่" เทียบกับครั้งก่อนที่เปิดแผง
        H.store.set('newsSeenAt', new Date().toISOString());
        unseen = 0; setBadge();
    }

    /* ---- ลงทะเบียน ---- */
    A.onTopic('news', markSeen);
    A.onStart(() => setInterval(pollNews, 180000));
    A.layer('news', { get: () => FL.news, set: on => setNews(on) });
    A.onTopic('news', renderNews);
    A.onClick('photo', (value, el, e) => { e.preventDefault(); openPhoto(Number(value)); });   // ต้องมาก่อน news: ปุ่มภาพอยู่ในแถวข่าว
    A.onClick('news', value => { closePhoto(); showNews(Number(value)); });
    A.onAction('retry-news', () => { newsData = null; renderNews(); });
    A.onAction('news-more', () => { newsLimit += 120; renderNews(); });
    A.onEscape(closePhoto);
    A.onInit(() => {
        for (const id of ['optNews', 'layerNews']) $(id).addEventListener('change', e => setNews(e.target.checked));
        $('newsFilter').addEventListener('click', e => { const b = e.target.closest('[data-nf]'); if (b) { newsFilter = b.dataset.nf; renderNews(); } });
        const refilter = () => { newsLimit = 80; renderNews(); if (FL.news && newsData) H.Map.setNews(pinned()); };
        $('newsKinds').addEventListener('click', e => { const b = e.target.closest('[data-nk]'); if (b) { newsKind = b.dataset.nk; refilter(); } });
        $('newsVias').addEventListener('click', e => { const b = e.target.closest('[data-nv]'); if (b) { newsVia = b.dataset.nv; refilter(); } });
        $('photoView').addEventListener('click', e => { if (e.target.closest('#photoClose') || e.target === $('photoView')) closePhoto(); });
        H.on('map:clickNews', ({ items, lat, lng }) => H.Map.popup([lat, lng], newsPopupHtml(items, lat, lng)));
        H.on('map:moved', () => { if (body.dataset.topic === 'news' && newsFilter === 'view') renderNews(); });
    });

    Object.assign(A, { closePhoto });
})();
