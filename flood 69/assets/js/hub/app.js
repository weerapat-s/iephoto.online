/**
 * Camera Hub — เปลือกของหน้าแผนที่: รายการกล้อง หัวข้อ/ลิ้นชัก แผงกล้อง ผนังกล้อง ทะเบียนชั้นข้อมูลและชุดสำเร็จรูป
 *
 * โครงสร้างไฟล์ (โหลดตามลำดับนี้ใน map.php):
 *   core.js      ข้อมูลและตัวโหลดจาก API · ค่าคงที่ · H.PERF (ระดับงานวาดตามอุปกรณ์)
 *   link.js      สถานะของหน้าใน URL (H.Link) · ตัวกันหน้าเว็บปิดตัวกะทันหัน (H.Guard)
 *   player.js    ตัวเล่นภาพกล้อง          map.js     แผนที่ Leaflet และทุกชั้นข้อมูลบนแผนที่ (H.Map)
 *   tour.js      ตัววาดสปอตไลต์            scene.js   ภาพจำลองระดับน้ำ            view3d.js  มุมมอง 3 มิติ
 *   app.js       ไฟล์นี้ — เปลือก + H.App (จุดลงทะเบียนของโมดูล)
 *   features/    หนึ่งไฟล์ต่อหนึ่งเรื่อง: water · weather · flood · news · ai · near · guide · live
 *
 * เพิ่มชั้นข้อมูลใหม่: เขียนตัวโหลดใน core.js → ตัววาดใน map.js → ในโมดูลของเรื่องนั้นเรียก A.layer(key, { get, set })
 * แล้วผูกสวิตช์ใน A.onInit — ทะเบียนชั้นข้อมูล ชุดสำเร็จรูป และตัวอัปเดตอัตโนมัติจะรู้จักชั้นนั้นเอง
 */
(() => {
    const H = window.Hub;
    const S = H.state;
    const $ = id => document.getElementById(id);
    const esc = H.esc;
    const body = document.body;
    const mqMobile = window.matchMedia('(max-width: 767px)');
    const isMobile = () => mqMobile.matches;
    const PAGE = 80;

    const F = {
        srcs: new Set(H.store.get('srcs', H.SOURCE_ORDER).filter(s => H.SOURCES[s])),
        inView: H.store.get('inView', true),
        hot: false,
        live: false,
        q: '',
        group: null
    };
    if (!F.srcs.size) H.SOURCE_ORDER.forEach(s => F.srcs.add(s));
    // แหล่งกล้องที่เพิ่มเข้าระบบทีหลัง: เปิดให้เองครั้งแรกที่ผู้ใช้เดิมกลับมา (ตัวกรองที่จำไว้ไม่รู้จักแหล่งใหม่)
    {
        const known = H.store.get('srcsKnown', ['own', 'dwr', 'bkk', 'local', 'doh', 'itic']);
        const fresh = H.SOURCE_ORDER.filter(s => !known.includes(s));
        if (fresh.length) { fresh.forEach(s => F.srcs.add(s)); H.store.set('srcs', [...F.srcs]); H.store.set('srcsKnown', H.SOURCE_ORDER); }
    }
    let favs = new Set(H.store.get('favs', []));
    let recent = H.store.get('recent', []);
    let selected = null;
    let navList = [];
    let listLimit = PAGE;
    let userLL = null;
    let player = null;
    let lastFocus = null;
    let wallPlayers = [];
    // สถานะเปิด/ปิดและตัวเลือกของชั้นข้อมูล — ใช้ร่วมกันทุกโมดูลใน features/
    const FL = {
        gistda: false, period: H.store.get('gistdaPeriod', 'flood3'), freq: false, elev: false, risk: [], hyacinth: false,
        roads: false, traffy: false, hours: 24, view: 'points', sensors: false, crowd: false, infra: false,
        rivers: false, tw: false, canals: false, cyclones: false, gauges: false, gaugePeriod: H.store.get('gaugePeriod', 'r24h'), news: false
    };

    /* =====================================================================
     * ตัวช่วยร่วม + จุดลงทะเบียนของโมดูล (features/*.js)
     * ===================================================================== */
    const num = (n, d = 0) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: d });
    const sync = (ids, on) => ids.forEach(id => { const el = $(id); if (el) el.checked = on; });
    const loadingHtml = text => `<p class="layer-loading"><i class="fa-solid fa-circle-notch fa-spin"></i> ${text}</p>`;
    const errorHtml = (text, action) => `<p class="layer-error"><i class="fa-solid fa-triangle-exclamation"></i> ${text} <button type="button" class="btn btn-sm" data-action="${action}">ลองใหม่</button></p>`;
    const LAYERS = {
        cameras: { get: () => $('layerCameras').checked, set: on => { $('layerCameras').checked = on; H.Map.setCamerasVisible(on); } }
    };
    const hooks = { click: [], action: {}, topic: {}, init: [], start: [], escape: [] };
    const subs = {};   // ตัวเลือกย่อยของชั้นข้อมูลที่โมดูลลงทะเบียน (A.sub) — ดู renderSubs()
    /**
     * H.App — สิ่งที่โมดูลใน features/ ใช้ร่วมกับเปลือก
     *   A.layer(key, { get, set })      เพิ่มชั้นข้อมูลเข้าทะเบียน (preset และรายการชั้นข้อมูลใช้ทะเบียนนี้)
     *   A.onClick(name, fn)             คลิกที่องค์ประกอบ [data-<name>] → fn(ค่าของ data, องค์ประกอบ, event)
     *   A.onAction(name, fn)            คลิกที่ [data-action="<name>"]
     *   A.onTopic(name, fn)             เปิดหัวข้อ name บนแถบหัวข้อ
     *   A.onEscape(fn)                  กด Esc — คืน true เมื่อปิดบางอย่างไปแล้ว
     *   A.onInit(fn) / A.onStart(fn)    ผูกเหตุการณ์ของโมดูล / งานหลังหน้าเว็บพร้อม
     *   A.sub(key, { items, get, apply })  ตัวเลือกย่อยของชั้น key (ชิปใต้แถวในรายการชั้นข้อมูลและ .lp-subs[data-sub=key] ในแผง)
     *                                   items() → [{ v, th, color, icon, n }] · get() → Set ที่เลือก · apply(Set ใหม่) วาดชั้นใหม่
     *   A.renderSubs(key)               วาดชิปใหม่ (เช่น เมื่อโหลดข้อมูลแล้วมีจำนวนต่อประเภท)
     */
    const A = H.App = {
        layer: (key, def) => { LAYERS[key] = def; },
        onClick: (name, fn) => hooks.click.push([`[data-${name}]`, name.replace(/-(\w)/g, (m, c) => c.toUpperCase()), fn]),
        onAction: (name, fn) => { hooks.action[name] = fn; },
        onTopic: (name, fn) => { (hooks.topic[name] = hooks.topic[name] || []).push(fn); },
        onEscape: fn => hooks.escape.push(fn),
        onInit: fn => hooks.init.push(fn),
        onStart: fn => hooks.start.push(fn),
        sub: (key, def) => { subs[key] = def; renderSubs(key); },
        renderSubs: key => renderSubs(key)
    };

    /* =====================================================================
     * รายการกล้อง
     * ===================================================================== */
    function mapCams() {
        const tokens = H.tokens(F.q);
        return S.cameras.filter(c => F.srcs.has(c.src)
            && (!F.hot || H.cameraRisk(c) >= 4)
            && (!F.live || c.live)
            && H.matchCamera(c, tokens));
    }
    function refPoint() {
        if (userLL) return userLL;
        const c = H.Map.visibleCenter();
        return [c.lat, c.lng];
    }
    function listCams() {
        let list = mapCams();
        if (F.group) list = S.cameras.filter(c => F.group.has(c.key));
        else if (F.inView && !F.q) {
            const b = H.Map.visibleBounds();
            list = list.filter(c => b.contains([c.lat, c.lng]));
        }
        const ref = refPoint();
        for (const c of list) c._d = H.km(ref, [c.lat, c.lng]);
        list.sort(F.hot ? (a, b) => H.cameraRisk(b) - H.cameraRisk(a) || a._d - b._d : (a, b) => a._d - b._d);
        return list;
    }

    function waterChip(cam) {
        if (cam.own) {
            const s = H.OWN_STATUS[cam.own.status];
            return s ? `<span class="wchip" style="--w:${s.color}">${s.th}</span>` : '';
        }
        if (cam.stationId) {
            const st = S.stationById.get(cam.stationId);
            const key = H.stationStatus(st);
            if (key && H.WATER[key].rank >= 4) {
                return `<span class="wchip" style="--w:${H.WATER[key].color}">${H.WATER[key].th}${st && st.cap ? ' ' + Math.round(st.cap) + '%' : ''}</span>`;
            }
        }
        return '';
    }
    function camIcon(cam) { return cam.src === 'own' ? 'fa-house-flood-water' : (cam.live ? 'fa-video' : 'fa-camera'); }
    function camRow(cam) {
        const s = H.SOURCES[cam.src];
        const fav = favs.has(cam.key);
        const dist = userLL && cam._d != null ? ' · ' + H.fmtDist(cam._d) : '';
        return `<li class="cam-item${cam.key === selected ? ' is-sel' : ''}" data-key="${esc(cam.key)}">
            <button type="button" class="cam-row" data-open="${esc(cam.key)}">
                <span class="cam-ico" style="--c:${s.color}"><i class="fa-solid ${camIcon(cam)}"></i></span>
                <span class="cam-txt">
                    <span class="cam-name">${esc(cam.name)}</span>
                    <span class="cam-sub">${esc(s.label)}${cam.province ? ' · ' + esc(cam.province) : ''}${dist}</span>
                </span>
                <span class="cam-tags">${waterChip(cam)}${cam.live ? '<span class="live-tag">สด</span>' : ''}</span>
            </button>
            <button type="button" class="cam-fav" data-fav="${esc(cam.key)}" aria-pressed="${fav}" aria-label="${fav ? 'เลิกติดตาม' : 'ติดตาม'} ${esc(cam.name)}"><i class="fa-${fav ? 'solid' : 'regular'} fa-star"></i></button>
        </li>`;
    }

    function renderList() {
        const list = listCams();
        navList = list.map(c => c.key);
        const total = S.cameras.length;
        const shown = list.slice(0, listLimit);
        let line;
        if (!total) line = 'กำลังโหลดทะเบียนกล้อง…';
        else if (F.group) line = `กลุ่มกล้องที่เลือก ${list.length} ตัว`;
        else if (F.q) line = `พบ ${list.length.toLocaleString('th-TH')} กล้องจาก “${F.q}”`;
        else if (F.inView) line = `${list.length.toLocaleString('th-TH')} กล้องในแผนที่ · ทั้งระบบ ${total.toLocaleString('th-TH')}`;
        else line = `${list.length.toLocaleString('th-TH')} กล้องตามตัวกรอง`;
        $('camCountLine').textContent = line;

        const groupBar = F.group ? `<div class="group-bar"><span><i class="fa-solid fa-object-group"></i> แสดงเฉพาะกลุ่มที่แตะบนแผนที่</span><button type="button" class="btn btn-sm" data-action="clear-group">แสดงทั้งหมด</button></div>` : '';
        if (!list.length && total) {
            $('camList').innerHTML = groupBar + `<li class="empty">
                <i class="fa-solid fa-video-slash"></i>
                <strong>${F.q ? 'ไม่พบกล้องที่ตรงกับคำค้น' : 'ไม่มีกล้องในส่วนนี้ของแผนที่'}</strong>
                <span>${F.q ? 'ลองคำอื่น เช่น ชื่อถนน เขต หรือรหัสสถานี' : 'ย่อแผนที่ออก เปลี่ยนพื้นที่ด้านบน หรือปิด “เฉพาะในแผนที่”'}</span>
                ${!F.q && F.inView ? '<button type="button" class="btn btn-sm" data-action="all-cams">ดูกล้องทั้งหมด</button>' : ''}
            </li>`;
        } else if (!total) {
            $('camList').innerHTML = Array.from({ length: 6 }, () => '<li class="skeleton"><span></span><span></span></li>').join('');
        } else {
            $('camList').innerHTML = groupBar + shown.map(camRow).join('');
        }
        $('camListMore').innerHTML = list.length > shown.length
            ? `<button type="button" class="btn btn-block" data-action="more">แสดงเพิ่ม (${(list.length - shown.length).toLocaleString('th-TH')} กล้อง)</button>` : '';
        updateNavPos();
    }

    function renderSourceChips() {
        const counts = {};
        for (const c of S.cameras) counts[c.src] = (counts[c.src] || 0) + 1;
        $('sourceChips').innerHTML = H.SOURCE_ORDER.map(src => {
            const s = H.SOURCES[src], on = F.srcs.has(src);
            return `<button type="button" class="chip${on ? ' on' : ''}" data-src="${src}" aria-pressed="${on}" style="--c:${s.color}">
                <span class="chip-dot"></span>${esc(s.label)}<b>${counts[src] ? counts[src].toLocaleString('th-TH') : '…'}</b></button>`;
        }).join('');
    }

    function renderSearchExtras() {
        const box = $('searchExtras');
        if (!F.q) { box.innerHTML = ''; return; }
        const tokens = H.tokens(F.q);
        const areaNames = { metro: 'กรุงเทพ ปริมณฑล', pathum: 'ปทุมธานี', bangkok: 'กรุงเทพ กทม', nonthaburi: 'นนทบุรี', basin: 'เจ้าพระยา ลุ่มน้ำ', thailand: 'ประเทศไทย ทั้งประเทศ' };
        const areas = Object.keys(areaNames).filter(k => tokens.every(t => areaNames[k].includes(t)));
        const stations = S.stations.filter(st => {
            const hay = st._hay || (st._hay = H.norm([st.name, st.code, st.province, st.district, st.basin].join(' ')));
            return tokens.every(t => hay.includes(t));
        }).sort((a, b) => H.WATER[H.stationStatus(b)].rank - H.WATER[H.stationStatus(a)].rank).slice(0, 4);
        let html = '';
        if (areas.length) {
            html += areas.map(k => `<button type="button" class="jump-row" data-area="${k}"><i class="fa-solid fa-location-crosshairs"></i> ไปที่ ${esc($('hubArea').querySelector(`option[value="${k}"]`).textContent)}</button>`).join('');
        }
        if (stations.length) {
            html += `<h3 class="list-title">สถานีวัดระดับน้ำ</h3><ul class="stn-list">${stations.map(st => A.stnRow(st, 'dwr')).join('')}</ul><h3 class="list-title">กล้อง</h3>`;
        }
        box.innerHTML = html;
    }

    function renderAll() {
        renderList();
        H.Map.setCameraData(mapCams(), selected, favs);
    }

    /* =====================================================================
     * หัวข้อ / ลิ้นชัก / แผ่นเลื่อนมือถือ
     * ===================================================================== */
    function setTopic(topic, { open = true } = {}) {
        body.dataset.topic = topic;
        document.querySelectorAll('.drawer-panel').forEach(p => { p.hidden = p.dataset.panel !== topic; });
        document.querySelectorAll('.rail-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.topic === topic);
            b.setAttribute('aria-expanded', String(b.dataset.topic === topic && body.classList.contains('drawer-open')));
        });
        if (open) openDrawer(true);
        H.store.set('topic', topic);
        H.Link.set({ topic });
        if (topic === 'watch') renderWatch();
        if (topic === 'own') renderOwn();
        (hooks.topic[topic] || []).forEach(fn => fn());
        if (isMobile() && open && $('hubDrawer').dataset.snap === 'peek') setSnap('half');
    }
    function openDrawer(open) {
        body.classList.toggle('drawer-open', open);
        document.querySelectorAll('.rail-btn').forEach(b => b.setAttribute('aria-expanded', String(open && b.dataset.topic === body.dataset.topic)));
        updateInsetsSoon();
    }
    function setSnap(snap) {
        const d = $('hubDrawer');
        d.style.transform = '';
        d.dataset.snap = snap;
        $('drawerGrip').setAttribute('aria-label', snap === 'full' ? 'ย่อแผง' : 'ขยายแผง');
        updateInsetsSoon();
    }
    function setupSheetDrag() {
        const d = $('hubDrawer');
        let startY = 0, startTop = 0, dragging = false, moved = false, onGrip = false;
        const snaps = () => {
            const full = d.getBoundingClientRect().height;
            return { peek: full - 132, half: full - window.innerHeight * 0.5, full: 0 };
        };
        const onDown = e => {
            if (!isMobile() || e.target.closest('button:not(.drawer-grip), input, select, a')) return;
            dragging = true; moved = false; startY = e.clientY;
            onGrip = !!e.target.closest('.drawer-grip');
            startTop = snaps()[d.dataset.snap] ?? 0;
            d.classList.add('dragging');
        };
        const onMove = e => {
            if (!dragging) return;
            const dy = e.clientY - startY;
            if (Math.abs(dy) > 4) moved = true;
            const s = snaps();
            d.style.transform = `translateY(${Math.max(0, Math.min(s.peek, startTop + dy))}px)`;
        };
        const onUp = e => {
            if (!dragging) return;
            dragging = false; d.classList.remove('dragging');
            if (!moved) { d.style.transform = ''; if (onGrip) cycleSnap(); return; }
            const s = snaps(), y = startTop + (e.clientY - startY);
            const best = Object.entries(s).sort((a, b) => Math.abs(a[1] - y) - Math.abs(b[1] - y))[0][0];
            setSnap(best);
        };
        for (const el of [$('drawerGrip'), ...document.querySelectorAll('.panel-head')]) el.addEventListener('pointerdown', onDown);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        $('drawerGrip').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cycleSnap(); } });
    }
    function cycleSnap() {
        const d = $('hubDrawer');
        setSnap({ peek: 'half', half: 'full', full: 'peek' }[d.dataset.snap] || 'half');
    }

    let insetTimer;
    function updateInsets() {
        // แถบเตือนฝน (เมื่อแสดงอยู่) นับเป็นส่วนที่บังแผนที่ด้านบนด้วย — popup จะไม่เปิดไปซ้อนใต้แถบ
        const top = Math.max(document.querySelector('.hub-top').getBoundingClientRect().bottom, $('presetBar').getBoundingClientRect().bottom, $('hubAlerts').offsetHeight ? $('hubAlerts').getBoundingClientRect().bottom : 0);
        const sheet = $('camSheet');
        if (isMobile()) {
            const tab = document.querySelector('.hub-rail').getBoundingClientRect().top;
            const d = $('hubDrawer').getBoundingClientRect().top;
            // แบบรายงานน้ำท่วม (เมื่อเปิดอยู่) บังแผนที่ด้านล่างด้วย — เป้าเล็งจึงอยู่กลางส่วนที่ยังมองเห็น
            const rc = $('reportCard');
            H.Map.setInsets({ left: 0, right: 0, top, bottom: window.innerHeight - Math.min(tab, d, rc.hidden ? Infinity : rc.getBoundingClientRect().top) });
        } else {
            // อ่านจากตัวแปร CSS ไม่ใช่ตำแหน่งจริง — ระหว่างแอนิเมชันเปิด/ปิดแผง ตำแหน่งจริงยังไม่นิ่ง
            const css = getComputedStyle(document.documentElement);
            const px = name => parseFloat(css.getPropertyValue(name)) || 0;
            const gap = px('--gap'), rail = px('--rail-w');
            const left = gap * 2 + rail + (body.classList.contains('drawer-open') ? px('--drawer-w') + gap : 0);
            const right = !sheet.hidden ? px('--sheet-w') + gap * 2 : 64;
            H.Map.setInsets({ left, right, top, bottom: px('--dock-h') + gap * 2 });
        }
    }
    function updateInsetsSoon() {
        updateInsets();
        clearTimeout(insetTimer);
        insetTimer = setTimeout(() => { updateInsets(); if (F.inView && body.dataset.topic === 'cameras') renderList(); }, 320);
    }

    /* =====================================================================
     * แผงกล้อง
     * ===================================================================== */
    function openCamera(key, { fly = true, fromList = false } = {}) {
        const cam = S.byKey.get(key);
        if (!cam) return;
        const wasOpen = !$('camSheet').hidden;
        if (!wasOpen) lastFocus = document.activeElement;
        selected = key;
        if (!fromList || !navList.includes(key)) navList = listCams().map(c => c.key);

        const s = H.SOURCES[cam.src];
        $('sheetKicker').innerHTML = `<span class="chip-dot" style="--c:${s.color}"></span>${esc(s.label)}`;
        $('sheetTitle').textContent = cam.name;
        $('sheetSub').textContent = [cam.province && 'จ.' + cam.province.replace(/^จ\./, ''), cam.area].filter(Boolean).join(' · ');
        const src = $('btnSource');
        if (cam.sourceUrl) { src.href = cam.sourceUrl; src.hidden = false; src.querySelector('span').textContent = cam.src === 'own' ? 'แดชบอร์ด' : 'ต้นทาง'; }
        else src.hidden = true;

        const sheet = $('camSheet');
        sheet.hidden = false;
        requestAnimationFrame(() => sheet.classList.add('open'));
        body.classList.add('sheet-open');

        if (!player) {
            player = new H.Player($('sheetPlayer'), {
                refreshMs: 30000,
                onState: onPlayerState,
                onRequestMode: mode => { player.setMode(mode); syncModeSeg(); }
            });
        }
        player.load(cam);
        syncModeSeg();
        renderSheetInfo(cam);
        syncFavBtn();
        updateNavPos();

        addRecent(key);
        H.Link.set({ cam: key });

        updateInsets();
        if (fly) H.Map.focus([cam.lat, cam.lng], Math.max(H.Map.map.getZoom(), cam.src === 'itic' || cam.src === 'doh' ? 14 : 15));
        renderAll();
        if (!wasOpen) setTimeout(() => $('sheetClose').focus({ preventScroll: true }), 50);
        $('sheetBody').scrollTop = 0;
    }
    function closeCamera() {
        const sheet = $('camSheet');
        if (sheet.hidden) return;
        if (player) { player.destroy(); player = null; }
        sheet.classList.remove('open');
        body.classList.remove('sheet-open');
        selected = null;
        H.Link.set({ cam: null });
        setTimeout(() => { if (!sheet.classList.contains('open')) { sheet.hidden = true; updateInsetsSoon(); } }, 220);
        renderAll();
        if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    }
    function stepCamera(delta) {
        if (!selected || !navList.length) return;
        const i = navList.indexOf(selected);
        const next = navList[(i + delta + navList.length) % navList.length];
        openCamera(next, { fromList: true });
    }
    function updateNavPos() {
        const i = selected ? navList.indexOf(selected) : -1;
        $('navPos').textContent = i >= 0 ? `${(i + 1).toLocaleString('th-TH')} / ${navList.length.toLocaleString('th-TH')} ในรายการ` : 'กล้องนี้ไม่อยู่ในรายการปัจจุบัน';
        $('btnPrev').disabled = $('btnNext').disabled = navList.length < 2 || i < 0;
    }
    function syncModeSeg() {
        const cam = selected && S.byKey.get(selected);
        document.querySelectorAll('#modeSeg .seg-btn').forEach(b => {
            const m = b.dataset.mode;
            const available = cam && (m === 'snapshot' ? !!cam.snapshot : !!cam.live);
            b.disabled = !available;
            b.title = available ? '' : (m === 'snapshot' ? 'ต้นทางไม่มีภาพนิ่ง' : 'ต้นทางไม่มีภาพสด');
            b.setAttribute('aria-checked', String(player && player.mode === m));
        });
    }
    function onPlayerState(ev) {
        const note = $('playerNote');
        const notes = {
            loading: '',
            ready: ev.mode === 'snapshot' ? (ev.cam.snapshot.note ? ev.cam.snapshot.note + (ev.cam.live ? ' — กด “ดูสด” เพื่อเปิดภาพสด' : '') : ev.cam.snapshot.via === 'img' ? 'ภาพล่าสุดที่ระบบวัดระดับน้ำบันทึกไว้' : 'ภาพนิ่งจากต้นทาง อัปเดตอัตโนมัติทุก 30 วินาทีขณะเปิดแผงนี้') : '',
            stale: ev.note || 'ภาพนี้เก่ากว่า 45 นาที — ต้นทางอาจยังไม่ส่งภาพใหม่ ภาพจึงไม่ได้บอกสถานการณ์ปัจจุบัน',
            live: 'ภาพสดจากต้นทาง · หยุดเองหลัง 5 นาทีเพื่อประหยัดข้อมูล',
            paused: '',
            offline: ev.note || ''
        };
        note.textContent = ev.notice && ev.state !== 'loading' ? ev.notice : (notes[ev.state] ?? '');
        if (ev.notice) note.dataset.state = 'stale';
        if (!ev.notice) note.dataset.state = ev.state;
        syncModeSeg();
    }

    function stationFacts(st) {
        const key = H.stationStatus(st);
        const w = H.WATER[key];
        if (key === 'nodata') return { key, w, html: '<p class="panel-note">สถานีนี้ไม่มีค่าตรวจวัดล่าสุดจากต้นทาง — จัดระดับไม่ได้ ไม่ได้แปลว่าปลอดภัย</p>' };
        const rows = [
            ['ความจุลำน้ำ', st.cap != null ? st.cap.toLocaleString('th-TH', { maximumFractionDigits: 1 }) + ' %' : '–'],
            ['ระดับน้ำ', st.wl != null ? st.wl.toFixed(2) + ' ม.รทก.' : '–'],
            ['ฝนสะสม', st.rf != null ? st.rf + ' มม.' : '–'],
            ['เวลาตรวจวัด', st.time ? H.fmtDateTime(st.time) : '–']
        ];
        return { key, w, html: `<div class="facts">${rows.map(([k, v]) => `<div><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>` };
    }
    function nearestStation(cam, maxKm = 5) {
        let best = null;
        for (const st of S.stations) {
            if (H.stationStatus(st) === 'nodata') continue;
            const d = H.km([cam.lat, cam.lng], [st.lat, st.lng]);
            if (d <= maxKm && (!best || d < best.d)) best = { d, st, net: 'dwr' };
        }
        for (const st of S.bkkStations) {
            if (H.bkkStatus(st) === 'nodata') continue;
            const d = H.km([cam.lat, cam.lng], [Number(st.lat), Number(st.lng)]);
            if (d <= maxKm && (!best || d < best.d)) best = { d, st, net: 'bkk' };
        }
        return best;
    }
    function renderSheetInfo(cam) {
        let water = '';
        if (cam.own) {
            const o = cam.own, s = H.OWN_STATUS[o.status] || { th: o.status || '–', color: '#64748b' };
            let diff = '';
            if (typeof o.level === 'number') {
                if (o.crit != null && o.level >= o.crit) diff = `สูงกว่าเกณฑ์วิกฤต ${(o.level - o.crit).toFixed(2)} ม.`;
                else if (o.warn != null && o.level >= o.warn) diff = `สูงกว่าเกณฑ์เฝ้าระวัง ${(o.level - o.warn).toFixed(2)} ม.`;
                else if (o.warn != null) diff = `ต่ำกว่าเกณฑ์เฝ้าระวัง ${(o.warn - o.level).toFixed(2)} ม.`;
            }
            water = `<div class="water-card" style="--w:${s.color}">
                <div class="water-head"><span class="wchip" style="--w:${s.color}">${esc(s.th)}</span><span>ระดับน้ำจากกล้องวัดอัตโนมัติ</span></div>
                <div class="water-big"><strong>${typeof o.level === 'number' ? o.level.toFixed(2) : '–'}</strong> ม. <small>${esc(diff)}</small></div>
                <div class="facts">
                    <div><small>เกณฑ์เฝ้าระวัง</small><strong>${o.warn != null ? o.warn.toFixed(2) + ' ม.' : '–'}</strong></div>
                    <div><small>เกณฑ์วิกฤต</small><strong>${o.crit != null ? o.crit.toFixed(2) + ' ม.' : '–'}</strong></div>
                    <div><small>อัปเดต</small><strong>${o.updated ? H.fmtTime(o.updated) + ' · ' + H.fmtAge(Date.now() - Date.parse(o.updated)) : '–'}</strong></div>
                </div>
                <a class="btn btn-block" href="./s/${encodeURIComponent(cam.rawId)}"><i class="fa-solid fa-chart-line"></i> กราฟและประวัติระดับน้ำ</a>
            </div>`;
        } else if (cam.stationId && S.stationById.get(cam.stationId)) {
            const f = stationFacts(S.stationById.get(cam.stationId));
            water = `<div class="water-card" style="--w:${f.w.color}">
                <div class="water-head"><span class="wchip" style="--w:${f.w.color}">${f.w.th}</span><span>สถานีโทรมาตรที่ตั้งกล้องนี้</span></div>
                ${f.html}
            </div>`;
        } else {
            const n = nearestStation(cam);
            if (n) {
                const key = n.net === 'dwr' ? H.stationStatus(n.st) : H.bkkStatus(n.st);
                const w = H.WATER[key];
                const val = n.net === 'dwr' ? (n.st.cap != null ? n.st.cap + '% ความจุ' : '') : (typeof n.st.value === 'number' ? n.st.value.toFixed(2) + ' ' + (n.st.unit || 'ม.') : '');
                water = `<div class="water-card compact" style="--w:${w.color}">
                    <div class="water-head"><span class="wchip" style="--w:${w.color}">${w.th}</span><span>สถานีวัดน้ำใกล้สุด ${H.fmtDist(n.d)}</span></div>
                    <p class="water-near"><strong>${esc(n.st.name)}</strong>${val ? ' · ' + esc(val) : ''}</p>
                </div>`;
            }
        }
        $('sheetWater').innerHTML = water;

        const meta = [
            ['แหล่งข้อมูล', H.SOURCES[cam.src].label],
            ['รหัส', cam.code || '–'],
            ['พิกัด', cam.lat.toFixed(5) + ', ' + cam.lng.toFixed(5)],
            ['ชนิดภาพ', [cam.snapshot && 'ภาพนิ่ง', cam.live && ({ hls: 'วิดีโอสด', mjpeg: 'ภาพสด (MJPEG)', mp4: 'วิดีโอสด', embed: 'ภาพสด (หน้าเล่นของต้นทาง)' }[cam.live.type])].filter(Boolean).join(' + ') || 'ดูที่ต้นทาง']
        ];
        if (cam.approx) meta.push(['ตำแหน่งหมุด', 'โดยประมาณ (จุดของย่าน/สถานที่ ไม่ใช่ตำแหน่งกล้อง)']);
        if (userLL) meta.push(['ห่างจากคุณ', H.fmtDist(H.km(userLL, [cam.lat, cam.lng]))]);
        $('sheetMeta').innerHTML = meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');

        const near = S.cameras.filter(c => c.key !== cam.key)
            .map(c => ({ c, d: H.km([cam.lat, cam.lng], [c.lat, c.lng]) }))
            .sort((a, b) => a.d - b.d).slice(0, 6);
        $('nearList').innerHTML = near.map(({ c, d }) => `<li><button type="button" class="near-row" data-open="${esc(c.key)}">
            <span class="cam-ico sm" style="--c:${H.SOURCES[c.src].color}"><i class="fa-solid ${camIcon(c)}"></i></span>
            <span class="cam-txt"><span class="cam-name">${esc(c.name)}</span><span class="cam-sub">${esc(H.SOURCES[c.src].label)} · ${H.fmtDist(d)}</span></span>
            ${waterChip(c)}</button></li>`).join('');
    }

    /* =====================================================================
     * ติดตาม / ล่าสุด / ผนังกล้อง
     * ===================================================================== */
    function toggleFav(key) {
        const cam = S.byKey.get(key);
        if (favs.has(key)) { favs.delete(key); toast('เลิกติดตาม ' + (cam ? cam.name : '')); }
        else { favs.add(key); toast('เพิ่มในผนังกล้องแล้ว · ' + favs.size + ' กล้อง'); }
        H.store.set('favs', [...favs]);
        syncFavBtn(); updateBadges(); renderAll();
        if (body.dataset.topic === 'watch') renderWatch();
        if (!$('camWall').hidden) renderWall();
    }
    function syncFavBtn() {
        const on = selected && favs.has(selected);
        const b = $('btnFav');
        b.setAttribute('aria-pressed', String(!!on));
        b.querySelector('i').className = (on ? 'fa-solid' : 'fa-regular') + ' fa-star';
        b.querySelector('span').textContent = on ? 'ติดตามอยู่' : 'ติดตาม';
    }
    function addRecent(key) {
        recent = [key, ...recent.filter(k => k !== key)].slice(0, 12);
        H.store.set('recent', recent);
    }
    function renderWatch() {
        const favCams = [...favs].map(k => S.byKey.get(k)).filter(Boolean);
        for (const c of favCams) c._d = userLL ? H.km(userLL, [c.lat, c.lng]) : null;
        $('favList').innerHTML = favCams.length ? favCams.map(camRow).join('') : `<li class="empty">
            <i class="fa-regular fa-star"></i><strong>ยังไม่มีกล้องที่ติดตาม</strong>
            <span>กดดาวที่กล้องในรายการหรือในแผงกล้อง แล้วเปิดผนังกล้องเพื่อดูหลายจุดพร้อมกัน</span>
            <button type="button" class="btn btn-sm" data-action="suggest"><i class="fa-solid fa-wand-magic-sparkles"></i> เพิ่มชุดแนะนำ: ปทุมธานี</button>
        </li>`;
        $('btnOpenWall').disabled = !favCams.length;
        $('btnOpenWall').innerHTML = `<i class="fa-solid fa-table-cells-large"></i> เปิดผนังกล้อง${favCams.length ? ' (' + favCams.length + ')' : ''}`;
        const rec = recent.map(k => S.byKey.get(k)).filter(c => c && !favs.has(c.key)).slice(0, 8);
        $('recentTitle').hidden = !rec.length;
        $('recentList').innerHTML = rec.map(camRow).join('');
    }
    function suggestSet() {
        // กล้อง DWR ที่สถานีเราใช้ภาพอยู่แล้วนับเป็นกล้องเดียวกัน ไม่ใส่ซ้ำ
        const ownDwr = S.own.map(o => /stnId=([\w-]+)/.exec(o.stream_url || '')).filter(Boolean).map(m => 'dwr:' + m[1]);
        const pick = S.cameras.filter(c => c.src === 'own' || (c.src === 'dwr' && c.province === 'ปทุมธานี' && !ownDwr.includes(c.key)) || (c.src === 'local' && c.province === 'ปทุมธานี'));
        pick.slice(0, 9).forEach(c => favs.add(c.key));
        H.store.set('favs', [...favs]);
        toast(`เพิ่ม ${Math.min(pick.length, 9)} กล้องในปทุมธานีแล้ว`);
        updateBadges(); renderWatch(); renderAll();
    }

    function renderWall() {
        wallPlayers.forEach(p => p.destroy());
        wallPlayers = [];
        const cams = [...favs].map(k => S.byKey.get(k)).filter(Boolean);
        const colsPref = H.store.get('wallCols', 'auto');
        const cols = colsPref === 'auto' ? (cams.length <= 1 ? 1 : cams.length <= 4 ? 2 : cams.length <= 9 ? 3 : 4) : Number(colsPref);
        $('wallGrid').style.setProperty('--cols', isMobile() ? Math.min(cols, 2) : cols);
        document.querySelectorAll('#wallCols .seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cols === String(colsPref))));
        $('wallSub').textContent = `${cams.length} กล้อง · ภาพนิ่งอัปเดตอัตโนมัติทุก 30 วินาที · แตะภาพเพื่อเปิดดูเต็ม`;
        if (!cams.length) {
            $('wallGrid').innerHTML = '<div class="empty"><i class="fa-regular fa-star"></i><strong>ยังไม่มีกล้องที่ติดตาม</strong><span>กดดาวที่กล้องเพื่อเพิ่มลงผนัง</span></div>';
            return;
        }
        $('wallGrid').innerHTML = cams.map(c => `<figure class="tile" data-key="${esc(c.key)}">
            <div class="tile-player"></div>
            <figcaption>
                <span class="chip-dot" style="--c:${H.SOURCES[c.src].color}"></span>
                <span class="tile-name">${esc(c.name)}</span>
                ${waterChip(c)}
                <button type="button" class="icon-btn icon-btn-sm" data-fav="${esc(c.key)}" aria-label="เอาออกจากผนัง ${esc(c.name)}"><i class="fa-solid fa-xmark"></i></button>
            </figcaption>
            <button type="button" class="tile-open" data-open="${esc(c.key)}" aria-label="เปิดกล้อง ${esc(c.name)}"></button>
        </figure>`).join('');
        let liveCount = 0;
        cams.forEach((c, i) => {
            const el = $('wallGrid').querySelector(`.tile[data-key="${CSS.escape(c.key)}"] .tile-player`);
            const p = new H.Player(el, { compact: true, refreshMs: 30000 });
            wallPlayers.push(p);
            // ภาพนิ่งทยอยโหลด ไม่ยิงพร้อมกันทั้งผนัง; กล้องที่มีแต่ภาพสดเปิดได้ไม่เกิน 4 ช่อง
            setTimeout(() => {
                if (!wallPlayers.includes(p)) return;
                if (c.snapshot) p.load(c, 'snapshot');
                else if (c.live && liveCount++ < 4) p.load(c, 'live');
                else p.showMessage('info', 'แตะเพื่อดูภาพสด');
            }, i * 350);
        });
    }
    function openWall() {
        const w = $('camWall');
        lastFocus = document.activeElement;
        w.hidden = false;
        body.classList.add('wall-open');
        renderWall();
        $('wallClose').focus();
    }
    function closeWall() {
        const w = $('camWall');
        if (w.hidden) return;
        wallPlayers.forEach(p => p.destroy());
        wallPlayers = [];
        w.hidden = true;
        body.classList.remove('wall-open');
        if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    }

    /* =====================================================================
     * สถานีของเรา
     * ===================================================================== */
    function renderOwn() {
        const cams = S.cameras.filter(c => c.src === 'own');
        if (!cams.length) { $('ownGrid').innerHTML = '<p class="panel-note">กำลังโหลดข้อมูลสถานี…</p>'; return; }
        $('ownGrid').innerHTML = cams.map(c => {
            const o = c.own, s = H.OWN_STATUS[o.status] || { th: o.status || '–', color: '#64748b' };
            let diff = '';
            if (typeof o.level === 'number' && o.warn != null) {
                diff = o.crit != null && o.level >= o.crit ? `สูงกว่าเกณฑ์วิกฤต ${(o.level - o.crit).toFixed(2)} ม.`
                    : o.level >= o.warn ? `สูงกว่าเกณฑ์เฝ้าระวัง ${(o.level - o.warn).toFixed(2)} ม.` : `ต่ำกว่าเกณฑ์เฝ้าระวัง ${(o.warn - o.level).toFixed(2)} ม.`;
            }
            return `<article class="own-card" style="--w:${s.color}">
                <button type="button" class="own-thumb" data-open="${esc(c.key)}" aria-label="เปิดกล้อง ${esc(c.name)}">
                    ${c.snapshot ? `<img src="${esc(c.snapshot.url)}" alt="" loading="lazy">` : '<i class="fa-solid fa-video-slash"></i>'}
                    <span class="wchip" style="--w:${s.color}">${esc(s.th)}</span>
                    ${c.live ? '<span class="live-tag">มีภาพสด</span>' : ''}
                </button>
                <div class="own-body">
                    <h3>${esc(c.name)}</h3>
                    <p class="own-way">${esc(o.waterway || '')}</p>
                    <div class="own-level"><strong>${typeof o.level === 'number' ? o.level.toFixed(2) : '–'}</strong><span>ม.</span></div>
                    <p class="own-diff">${esc(diff)}</p>
                    <p class="own-time">${o.updated ? 'อัปเดต ' + H.fmtTime(o.updated) + ' · ' + H.fmtAge(Date.now() - Date.parse(o.updated)) : ''}</p>
                    <div class="own-actions">
                        <button type="button" class="btn btn-sm btn-primary" data-open="${esc(c.key)}"><i class="fa-solid fa-video"></i> ดูกล้อง</button>
                        <a class="btn btn-sm" href="./s/${encodeURIComponent(c.rawId)}"><i class="fa-solid fa-chart-line"></i> กราฟ</a>
                    </div>
                </div>
            </article>`;
        }).join('');
    }

    function camImageHtml(cam) {
        if (!cam || !cam.snapshot || cam.src === 'bkk') return '';
        return `<button type="button" class="pop-photo-btn" data-open="${esc(cam.key)}" aria-label="เปิดกล้อง ${esc(cam.name)}">
            <img class="pop-photo" src="${esc(cam.snapshot.url)}" alt="ภาพจากกล้อง ${esc(cam.name)}" loading="lazy" onerror="this.closest('.pop-photo-btn').remove()">
            <span><i class="fa-solid fa-expand"></i> ${esc(cam.name)}</span></button>`;
    }
    function nearCamButtons(lat, lng, max = 2, withImage = false) {
        const near = S.cameras.map(c => ({ c, d: H.km([lat, lng], [c.lat, c.lng]) })).sort((a, b) => a.d - b.d).slice(0, max).filter(x => x.d < 10);
        if (!near.length) return '';
        const image = withImage && near[0].d < 1.5 ? camImageHtml(near[0].c) : '';
        return `<div class="pop-cams"><small>กล้องใกล้จุดนี้</small>${image}${near.map(({ c, d }) => `<button type="button" class="btn btn-sm btn-block" data-open="${esc(c.key)}"><i class="fa-solid ${camIcon(c)}"></i> ${esc(c.name)} · ${H.fmtDist(d)}</button>`).join('')}</div>`;
    }
    /* ---- ขอบเขตจังหวัด/อำเภอ (ส่วนของแผนที่ฐาน ไม่นับเป็นชั้นข้อมูลใน preset) ---- */
    async function setBounds(on) {
        $('layerBounds').checked = on;
        H.store.set('bounds', on);
        if (!on) { H.Map.setBounds(null); return; }
        try {
            const data = await H.loadBoundaries();
            if ($('layerBounds').checked) H.Map.setBounds(data);
        } catch (e) { $('layerBounds').checked = false; toast('โหลดเส้นขอบเขตจังหวัดไม่ได้'); }
    }
    /** เน้นขอบจังหวัดของพื้นที่ที่เลือก (กทม./ปทุมธานี/นนทบุรี/ฉะเชิงเทรา) — พื้นที่กว้างกว่านั้นไม่มีเส้นเน้น */
    async function outlineArea(key) {
        const names = (H.AREAS[key] || {}).provinces;
        if (!names) { H.Map.setAreaOutline(null); return; }
        try {
            const data = await H.loadBoundaries();
            if ($('hubArea').value === key) H.Map.setAreaOutline(data, names);
        } catch (e) { /* เส้นเน้นเป็นส่วนเสริม ไม่มีก็ใช้งานต่อได้ */ }
    }

    /* =====================================================================
     * ทะเบียนชั้นข้อมูล + ชุดสำเร็จรูป (preset)
     * ===================================================================== */
    const PRESETS = {
        // ชุดเริ่มต้น: แม่น้ำ · จุดวัดน้ำ (แม่น้ำ + คลอง กทม.) · ข่าว · จุดท่วม (รายงานประชาชน + เซนเซอร์ถนน + พื้นที่จากดาวเทียม) · กล้อง · การเดินทาง (ถนนน้ำท่วม)
        now:     { label: 'สถานการณ์ตอนนี้', icon: 'fa-bolt', on: ['cameras', 'rivers', 'tw', 'canals', 'news', 'crowd', 'sensors', 'gistda', 'roads', 'quakes', 'incidents'], hint: 'แม่น้ำ · จุดวัดน้ำ · ข่าว · จุดท่วม · กล้อง · การเดินทาง · แผ่นดินไหว' },
        hazard:  { label: 'ภัยพิบัติ', icon: 'fa-house-crack', on: ['quakes', 'temps', 'ddpmwater', 'air', 'cyclones', 'radar', 'incidents', 'news'], hint: 'แผ่นดินไหว · สภาพอากาศ · ระดับน้ำ ปภ. · คุณภาพอากาศ · พายุ · เรดาร์ฝน · เหตุบนถนน · ข่าว' },
        reports: { label: 'รับแจ้งเหตุ', icon: 'fa-bullhorn', on: ['cameras', 'gistda', 'traffy', 'crowd'], hint: 'พื้นที่น้ำท่วม · เรื่องร้องเรียน · รายงานระดับน้ำ · กล้อง' },
        cameras: { label: 'กล้องอย่างเดียว', icon: 'fa-video', on: ['cameras'] },
        travel:  { label: 'เดินทาง', icon: 'fa-car-side', on: ['cameras', 'events', 'roads', 'sensors', 'incidents'], hint: 'ถนนน้ำท่วม · เซนเซอร์ถนน · เหตุบนถนน/อุบัติเหตุ · กล้องจราจร' },
        help:    { label: 'ที่พัก · ที่จอด', icon: 'fa-people-roof', on: ['shelters', 'parking', 'roads', 'incidents'], hint: 'ศูนย์พักพิง · ที่จอดรถ · ถนนน้ำท่วม · เหตุบนถนน' },
        river:   { label: 'แม่น้ำ · เขื่อน', icon: 'fa-water', on: ['rivers', 'canallines', 'tw', 'canals', 'ddpmwater', 'dams', 'cameras'], hint: 'เส้นแม่น้ำ · เส้นคลองและทิศน้ำไหล · สถานี/อัตราการไหล · คลอง กทม. · ระดับน้ำ ปภ. · เขื่อน · กล้อง' },
        region:  { label: 'ภูมิภาคลุ่มน้ำโขง', icon: 'fa-earth-asia', on: ['mekong', 'plants', 'grid', 'checkpoints', 'corridors'], hint: 'แม่น้ำโขง (MRC) · โรงไฟฟ้า · สายส่ง · การค้ารายด่าน · ระเบียงเศรษฐกิจ', fit: [[5.6, 92.2], [28.4, 109.6]] },
        rain:    { label: 'ฝน/พายุ/ลม', icon: 'fa-cloud-showers-heavy', on: ['radar', 'gauges', 'cyclones', 'wind', 'cameras'], hint: 'เรดาร์ · ฝนรายสถานีทั่วประเทศ · พายุ · ลม · กล้อง' },
        news:    { label: 'ข่าว', icon: 'fa-newspaper', on: ['news', 'gistda'], hint: 'หมุดข่าว · พื้นที่น้ำท่วม' },
        risk:    { label: 'พื้นที่เสี่ยง', icon: 'fa-triangle-exclamation', on: ['freq', 'risk', 'infra'], hint: 'น้ำท่วมซ้ำซาก · คาบ 10/25/100 ปี · ระบบระบายน้ำ กทม.' },
        all:     { label: 'ทุกชั้น', icon: 'fa-layer-group', get on() { return Object.keys(LAYERS); } },
        // ชุดประหยัดเครื่อง: ใช้อัตโนมัติเมื่อรอบก่อนหน้าเว็บถูกปิดกะทันหัน (หน่วยความจำของอุปกรณ์เต็ม)
        safe:    { label: 'ประหยัดเครื่อง', icon: 'fa-battery-half', on: ['cameras', 'sensors', 'crowd'], hint: 'กล้อง · เซนเซอร์ถนน · รายงานระดับน้ำ (ไม่มีชั้นที่ใช้หน่วยความจำมาก)' }
    };
    const currentLayers = () => Object.keys(LAYERS).filter(k => LAYERS[k].get());
    function detectPreset() {
        const on = currentLayers().sort().join(',');
        return Object.keys(PRESETS).find(k => [...PRESETS[k].on].sort().join(',') === on) || 'custom';
    }
    function refreshLayerUi() {
        const active = detectPreset();
        $('presetBar').innerHTML = `<button type="button" class="preset time-chip" id="timeChip" aria-haspopup="dialog" aria-controls="timePop" aria-expanded="${!$('timePop').hidden}" title="ช่วงเวลาที่แสดง: ซ่อนเหตุการณ์ที่เก่ากว่านี้"><i class="fa-solid fa-clock-rotate-left"></i>${H.Time.label()}</button>`
            + Object.entries(PRESETS).map(([k, p]) =>
            `<button type="button" class="preset${k === active ? ' on' : ''}" data-preset="${k}" aria-pressed="${k === active}" title="${esc(p.hint || p.label)}"><i class="fa-solid ${p.icon}"></i>${esc(p.label)}</button>`).join('')
            + `<button type="button" class="preset${active === 'custom' ? ' on' : ''}" data-preset="custom" aria-pressed="${active === 'custom'}" title="เปิด/ปิดทีละชั้นเอง"><i class="fa-solid fa-sliders"></i>${active === 'custom' ? 'กำหนดเอง (' + currentLayers().length + ')' : 'เลือกเอง'}</button>`;
        const n = currentLayers().length;
        $('ctlLayers').dataset.count = n;
        lpCounts();
        renderSubs();
        if (rememberLayers) {
            H.store.set('preset', active);
            H.store.set('layers', currentLayers());
        }
        updateInsetsSoon();
    }
    /** remember: false = ไม่บันทึกเป็นชุดที่ผู้ใช้เลือก (ใช้ตอนเปิดแบบประหยัดเครื่องชั่วคราว) จนกว่าผู้ใช้จะเปลี่ยนชั้นข้อมูลเอง */
    let rememberLayers = true;
    function applyLayers(keys, { remember = true } = {}) {
        rememberLayers = remember;
        for (const k of Object.keys(LAYERS)) {
            const want = keys.includes(k);
            if (LAYERS[k].get() !== want) LAYERS[k].set(want);
        }
        refreshLayerUi();
    }
    function applyPreset(key) {
        if (key === 'custom') {   // เปิดรายการชั้นข้อมูลให้เลือกเอง
            lpPop(true);
            return;
        }
        if (!PRESETS[key]) return;
        applyLayers(PRESETS[key].on);
        if (PRESETS[key].fit) H.Map.fitKeys(PRESETS[key].fit, 7);   // ชุดระดับภูมิภาค: ซูมออกให้เห็นทั้งพื้นที่
        toast('ชุดชั้นข้อมูล: ' + PRESETS[key].label + (PRESETS[key].hint ? ' — ' + PRESETS[key].hint : ''));
    }

    /* =====================================================================
     * รายการชั้นข้อมูล (#layersPop): จำนวนที่เปิดต่อกลุ่ม · ค้นหา · เฉพาะที่เปิด · ตัวเลือกย่อย
     * ===================================================================== */
    function lpCounts() {
        const pop = $('layersPop');
        pop.querySelectorAll('.lp-group[data-g]:not(.lp-legend)').forEach(g => {
            const inputs = [...g.querySelectorAll('.lp-row input')], on = inputs.filter(i => i.checked).length;
            const gn = g.querySelector('.lp-gn');
            if (gn && g.dataset.g !== 'base') { gn.textContent = on ? `${on}/${inputs.length}` : String(inputs.length); gn.classList.toggle('on', on > 0); }
            g.classList.toggle('has-on', on > 0);
        });
        const n = currentLayers().length;
        $('lpOn').textContent = n ? `เปิด ${n}` : '';
    }
    /** กาง/พับกลุ่มโดยโปรแกรม — ทำเครื่องหมายไว้ เพื่อไม่ให้ถูกจำเป็นสิ่งที่ผู้ใช้เลือก */
    const lpSetOpen = (g, want) => { if (g.open !== want) { g.dataset.auto = '1'; g.open = want; } };
    function lpPop(open) {
        $('layersPop').hidden = !open;
        $('ctlLayers').setAttribute('aria-expanded', String(open));
        if (open) { lpCounts(); renderSubs(); }
    }
    /** ค้นหาชั้นข้อมูล: ทุกคำต้องอยู่ในชื่อ คำอธิบาย หรือคำค้นเพิ่มของแถว · ระหว่างค้นหา กลุ่มที่มีผลถูกกางออก (คืนสภาพเดิมเมื่อล้างคำค้น) */
    function lpFilter() {
        const pop = $('layersPop'), tokens = $('lpSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        let any = false;
        pop.querySelectorAll('.lp-group').forEach(g => {
            if (tokens.length && g.dataset.prevOpen == null) g.dataset.prevOpen = g.open ? '1' : '';
            let hits = 0;
            g.querySelectorAll('.lp-row').forEach(row => {
                const text = (row.textContent + ' ' + (row.dataset.k || '')).toLowerCase();
                const ok = !tokens.length || tokens.every(t => text.includes(t));
                row.classList.toggle('lp-hide', !ok);
                const sub = row.nextElementSibling;
                if (sub && sub.classList.contains('lp-subs')) sub.classList.toggle('lp-hide', !ok);
                if (ok) hits++;
            });
            const show = !tokens.length || (hits > 0 && !g.classList.contains('lp-legend'));
            g.classList.toggle('lp-hide', !show);
            g.querySelectorAll('.base-grid').forEach(el => el.classList.toggle('lp-hide', tokens.length > 0));
            if (tokens.length) { if (show) lpSetOpen(g, true); }
            else if (g.dataset.prevOpen != null) { lpSetOpen(g, g.dataset.prevOpen === '1'); delete g.dataset.prevOpen; }
            if (show && hits) any = true;
        });
        $('lpEmpty').hidden = !tokens.length || any;
    }
    function subChip(it, on) {
        return `<button type="button" class="lp-sub" data-subv="${esc(String(it.v))}" aria-pressed="${on}"${it.color ? ` style="--c:${it.color}"` : ''}>${it.icon ? H.icon(it.icon) : ''}${esc(it.th)}${it.n != null ? ` <small>${num(it.n)}</small>` : ''}</button>`;
    }
    /**
     * ชิปตัวเลือกย่อยใต้แถวของชั้นที่เปิดอยู่
     *   data-sub="key"        ตัวเลือกที่โมดูลลงทะเบียนด้วย A.sub (เลือกได้หลายอย่าง · มีชิป "ทั้งหมด" เมื่อเกิน 4 ตัวเลือก)
     *   data-mirror="selector" ปุ่ม/ช่องเลือกเดิมในแผงด้านข้าง — แตะชิป = แตะปุ่มเดิม (สถานะอยู่ที่ปุ่มเดิมที่เดียว)
     */
    function renderSubs(only) {
        document.querySelectorAll('.lp-subs').forEach(box => {
            const key = box.dataset.sub;
            if (only && key !== only) return;
            const forEl = $(box.dataset.for);
            box.hidden = !(forEl && forEl.checked);
            if (box.hidden) return;
            if (key) {
                const def = subs[key];
                if (!def) { box.hidden = true; return; }
                const items = def.items(), sel = def.get();
                const all = items.length > 4 ? `<button type="button" class="lp-sub" data-subv="*" aria-pressed="${items.every(it => sel.has(it.v))}">ทั้งหมด</button>` : '';
                box.innerHTML = all + items.map(it => subChip(it, sel.has(it.v))).join('');
                return;
            }
            const targets = [...document.querySelectorAll(box.dataset.mirror)];
            if (!targets.length) { box.hidden = true; return; }
            box.innerHTML = targets.map((el, i) => {
                const isInput = el.matches('input');
                const on = isInput ? el.checked : el.getAttribute('aria-pressed') === 'true';
                return `<button type="button" class="lp-sub" data-mi="${i}" aria-pressed="${on}">${isInput ? esc(el.closest('label').textContent.trim()) : el.innerHTML}</button>`;
            }).join('');
        });
    }
    let lpSynthetic = false;   // กำลังแตะปุ่มเดิมในแผงแทนผู้ใช้ — ไม่ปิดรายการชั้นข้อมูล
    function onSubClick(e) {
        const b = e.target.closest('.lp-sub');
        if (!b) return;
        const box = b.closest('.lp-subs');
        if (box.dataset.sub) {
            const def = subs[box.dataset.sub];
            if (!def) return;
            const items = def.items(), cur = new Set(def.get());
            let next;
            if (b.dataset.subv === '*') next = new Set(items.map(it => it.v));
            else {
                const v = items.find(it => String(it.v) === b.dataset.subv);
                if (!v) return;
                next = new Set(cur);
                if (next.has(v.v)) next.delete(v.v); else next.add(v.v);
                if (!next.size) { toast('เลือกไว้อย่างน้อย 1 ประเภท — ปิดทั้งชั้นได้ที่สวิตช์ด้านบน'); return; }
            }
            def.apply(next);
            setTimeout(() => renderSubs(box.dataset.sub), 0);
            return;
        }
        const target = document.querySelectorAll(box.dataset.mirror)[+b.dataset.mi];
        if (!target) return;
        lpSynthetic = true;
        try { target.click(); } finally { lpSynthetic = false; }
        setTimeout(() => renderSubs(), 80);
    }

    /* =====================================================================
     * แถบสถานะ / ป้าย / นาฬิกา / แจ้งเตือน
     * ===================================================================== */
    function renderHealth() {
        const items = [...H.SOURCE_ORDER.map(src => [src, H.SOURCES[src].label]), ['water', 'สถานีวัดน้ำ']];
        $('dockSources').innerHTML = items.map(([id, label]) => {
            const h = S.health[id] || { status: 'loading' };
            const title = h.status === 'ok' ? `${label}: ${h.count ?? ''} รายการ${h.at ? ' · ดึงข้อมูล ' + H.fmtDateTime(h.at) : ''}`
                : h.status === 'stale' ? `${label}: ใช้ทะเบียนเดิม (ดึงรอบล่าสุดไม่สำเร็จ)` : h.status === 'error' ? `${label}: ดึงข้อมูลไม่ได้` : `${label}: กำลังโหลด`;
            return `<span class="hs" data-status="${h.status}" title="${esc(title)}"><i></i>${esc(label)}${h.count != null ? ' <b>' + h.count.toLocaleString('th-TH') + '</b>' : ''}</span>`;
        }).join('');
    }
    function updateBadges() {
        const set = (id, v) => { const el = $(id); el.textContent = v ? (v > 999 ? '999+' : String(v)) : ''; el.hidden = !v; };
        set('badgeCameras', 0);
        set('badgeWatch', favs.size);
        set('badgeOwn', S.cameras.filter(c => c.own && ['WARNING', 'CRITICAL'].includes(c.own.status)).length);
        set('badgeWater', S.stations.filter(s => H.stationStatus(s) === 'overflow').length);
    }
    function tickClock() {
        $('hubClock').querySelector('.t').textContent = H.fmtTime(Date.now()) + ' น.';
    }
    let toastTimer;
    function toast(msg) {
        const t = $('hubToast');
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
    }

    function renderExternal() {
        const list = S.externalSources || [];
        $('extSources').innerHTML = list.length ? list.map(s => `<a class="ext-row" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">
            <span><strong>${esc(s.name)}</strong><small>${esc(s.description || '')} · ${esc(s.province || '')}</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>`).join('')
            : '<p class="panel-note">ไม่มีรายการ</p>';
    }

    /* ---- ตำแหน่งของผู้ใช้ ---- */
    function locateUser() {
        if (!navigator.geolocation) { toast('เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง'); return; }
        $('ctlLocate').classList.add('busy');
        navigator.geolocation.getCurrentPosition(pos => {
            $('ctlLocate').classList.remove('busy');
            userLL = [pos.coords.latitude, pos.coords.longitude];
            H.Map.showUser(userLL);
            H.Map.focus(userLL, 14);
            H.emit('user:located', userLL);
            renderAll();
            if (isMobile()) setSnap('peek');
            // ตำแหน่งใช้คำนวณในเบราว์เซอร์นี้เท่านั้น (ส่งไปเฉพาะคำถามพิกัดถึง GISTDA ผ่านเซิร์ฟเวอร์เรา)
            setTimeout(() => A.checkNear(userLL, 'รอบตำแหน่งของฉัน'), 400);
        }, err => {
            $('ctlLocate').classList.remove('busy');
            toast(err.code === 1 ? 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง — เปิดสิทธิ์ในเบราว์เซอร์แล้วลองใหม่' : 'หาตำแหน่งไม่ได้ในขณะนี้');
        }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    }

    /* =====================================================================
     * แชร์
     * ===================================================================== */
    async function shareCamera() {
        const cam = selected && S.byKey.get(selected);
        if (!cam) return;
        const url = H.Link.url({ cam: cam.key, q: null, map: null });
        if (navigator.share && isMobile()) {
            try { await navigator.share({ title: cam.name, text: 'กล้อง ' + cam.name, url }); return; } catch { /* ยกเลิก */ }
        }
        try { await navigator.clipboard.writeText(url); toast('คัดลอกลิงก์กล้องแล้ว'); }
        catch { window.prompt('คัดลอกลิงก์นี้', url); }
    }

    /* =====================================================================
     * ผูกเหตุการณ์ของเปลือก (โมดูลผูกของตัวเองผ่าน A.onInit)
     * ===================================================================== */
    function bind() {
        // หัวข้อ
        document.querySelectorAll('.rail-btn').forEach(b => b.addEventListener('click', () => {
            const t = b.dataset.topic;
            if (!isMobile() && body.dataset.topic === t && body.classList.contains('drawer-open')) openDrawer(false);
            else setTopic(t);
        }));
        document.querySelectorAll('.drawer-close').forEach(b => b.addEventListener('click', () => isMobile() ? setSnap('peek') : openDrawer(false)));

        // ช่องบนแถบบน: พิมพ์ = กรองรายการกล้อง (เมื่อเปิดแผงกล้องอยู่) · Enter = ถาม AI
        let qTimer;
        const search = $('hubSearch');
        search.addEventListener('input', () => {
            clearTimeout(qTimer);
            $('hubSearchClear').hidden = !search.value;
            qTimer = setTimeout(() => {
                if (body.dataset.topic !== 'cameras') return;
                F.q = search.value.trim(); F.group = null; listLimit = PAGE;
                if (isMobile() && F.q && $('hubDrawer').dataset.snap === 'peek') setSnap('half');
                renderSearchExtras(); renderAll();
                $('camScroll').scrollTop = 0;
            }, 140);
        });
        search.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); A.aiCommand(search.value); search.blur(); }
            if (e.key === 'Escape') { clearSearch(); search.blur(); }
        });
        $('hubSearchClear').addEventListener('click', () => { clearSearch(); search.focus(); });

        $('hubArea').addEventListener('change', e => { H.Map.goArea(e.target.value); H.store.set('area', e.target.value); outlineArea(e.target.value); });
        $('layerBounds').addEventListener('change', e => setBounds(e.target.checked));

        // ตัวกรองรายการกล้อง
        $('sourceChips').addEventListener('click', e => {
            const chip = e.target.closest('[data-src]');
            if (!chip) return;
            const src = chip.dataset.src;
            if (F.srcs.has(src) && F.srcs.size === 1) { H.SOURCE_ORDER.forEach(x => F.srcs.add(x)); }
            else if (F.srcs.size === H.SOURCE_ORDER.length) { F.srcs.clear(); F.srcs.add(src); }
            else if (F.srcs.has(src)) F.srcs.delete(src); else F.srcs.add(src);
            H.store.set('srcs', [...F.srcs]); listLimit = PAGE;
            renderSourceChips(); renderAll();
        });
        $('optInView').checked = F.inView;
        $('optInView').addEventListener('change', e => { F.inView = e.target.checked; H.store.set('inView', F.inView); listLimit = PAGE; renderList(); });
        $('optHotOnly').addEventListener('change', e => { F.hot = e.target.checked; listLimit = PAGE; renderAll(); if (F.hot && !listCams().length) toast('ตอนนี้ยังไม่มีกล้องที่จุดน้ำสูงในพื้นที่นี้ — ลองปิด “เฉพาะในแผนที่”'); });
        $('optLiveOnly').addEventListener('change', e => { F.live = e.target.checked; listLimit = PAGE; renderAll(); });

        // คลิกในรายการ/แผง/popup: ของเปลือกก่อน แล้วไล่ตามที่โมดูลลงทะเบียนไว้ (A.onClick / A.onAction)
        const actions = {
            more: () => { listLimit += PAGE; renderList(); },
            'clear-group': () => { F.group = null; renderList(); },
            'all-cams': () => { $('optInView').checked = F.inView = false; H.store.set('inView', false); renderList(); },
            suggest: suggestSet
        };
        document.addEventListener('click', e => {
            const fav = e.target.closest('[data-fav]');
            if (fav) { e.preventDefault(); toggleFav(fav.dataset.fav); return; }
            const open = e.target.closest('[data-open]');
            if (open) {
                e.preventDefault();
                H.Map.closePopup();
                openCamera(open.dataset.open, { fromList: !!open.closest('#camList'), fly: !open.closest('#camWall') });
                return;
            }
            for (const [selector, key, fn] of hooks.click) {
                const el = e.target.closest(selector);
                if (el) { fn(el.dataset[key], el, e); return; }
            }
            const goto = e.target.closest('[data-goto]');
            if (goto) { H.Map.focus(goto.dataset.goto.split(',').map(Number), 13); if (isMobile()) setSnap('peek'); return; }
            const area = e.target.closest('[data-area]');
            if (area) { $('hubArea').value = area.dataset.area; H.Map.goArea(area.dataset.area); outlineArea(area.dataset.area); clearSearch(); return; }
            const act = e.target.closest('[data-action]');
            if (act) { const fn = actions[act.dataset.action] || hooks.action[act.dataset.action]; if (fn) fn(act, e); }
        });
        // ชี้รายการ = ไฮไลต์หมุด
        for (const id of ['camList', 'favList', 'recentList', 'nearList']) {
            const mark = e => { const li = e.target.closest('[data-key], [data-open]'); if (li) H.Map.hover(S.byKey.get(li.dataset.key || li.dataset.open)); };
            $(id).addEventListener('mouseover', mark);
            $(id).addEventListener('focusin', mark);
            $(id).addEventListener('mouseleave', () => H.Map.hover(null));
        }

        // แผงกล้อง
        $('sheetClose').addEventListener('click', closeCamera);
        $('btnPrev').addEventListener('click', () => stepCamera(-1));
        $('btnNext').addEventListener('click', () => stepCamera(1));
        $('btnFav').addEventListener('click', () => selected && toggleFav(selected));
        $('btnShare').addEventListener('click', shareCamera);
        $('btnLocate').addEventListener('click', () => {
            const c = selected && S.byKey.get(selected);
            if (!c) return;
            if (isMobile()) closeCamera();
            H.Map.focus([c.lat, c.lng], 17);
        });
        $('btnRefresh').addEventListener('click', () => player && player.refresh());
        $('btnFullscreen').addEventListener('click', () => player && player.fullscreen());
        $('modeSeg').addEventListener('click', e => {
            const b = e.target.closest('[data-mode]');
            if (!b || b.disabled || !player) return;
            player.setMode(b.dataset.mode); syncModeSeg();
        });
        // ปัดลงเพื่อปิดแผงกล้องบนมือถือ
        let swipeY = null;
        document.querySelector('.sheet-head').addEventListener('pointerdown', e => { if (isMobile() && !e.target.closest('button')) swipeY = e.clientY; });
        window.addEventListener('pointerup', e => { if (swipeY != null && e.clientY - swipeY > 70) closeCamera(); swipeY = null; });

        // ผนังกล้อง
        $('btnOpenWall').addEventListener('click', openWall);
        $('wallClose').addEventListener('click', closeWall);
        $('wallCols').addEventListener('click', e => {
            const b = e.target.closest('[data-cols]');
            if (!b) return;
            H.store.set('wallCols', b.dataset.cols); renderWall();
        });

        // ชั้นข้อมูล ชุดสำเร็จรูป และแผนที่ฐาน
        $('layerCameras').addEventListener('change', e => H.Map.setCamerasVisible(e.target.checked));
        $('presetBar').addEventListener('click', e => { const b = e.target.closest('[data-preset]'); if (b) { e.stopPropagation(); applyPreset(b.dataset.preset); } });
        // ผู้ใช้เปิด/ปิดชั้นเอง → อัปเดตแถบ preset (อาจกลายเป็น "กำหนดเอง") หลังชั้นนั้นทำงานเสร็จ
        document.addEventListener('change', e => { if (e.target.id !== 'layerBounds' && e.target.matches('#layersPop input, .drawer-panel .switch input')) { rememberLayers = true; setTimeout(refreshLayerUi, 0); } });
        $('baseSeg').addEventListener('click', e => {
            const b = e.target.closest('[data-base]');
            if (!b) return;
            const pick = () => { H.Map.setBase(b.dataset.base); document.querySelectorAll('#baseSeg [data-base]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); toast('แผนที่ฐาน: ' + b.textContent.trim()); };
            if (b.dataset.base !== 'gtraffic') { pick(); return; }
            // แผนที่จราจรของ Google โหลดเมื่อเลือก — key ผิดหรือโหลดไม่ได้ก็อยู่ที่แผนที่ฐานเดิม
            toast('กำลังโหลดแผนที่จราจรของ Google…');
            H.Map.googleTraffic().then(pick, err => toast(err.message === 'auth' ? 'Google Maps API key ใช้ไม่ได้ — ตรวจ key และการเปิด Maps JavaScript API' : 'โหลดแผนที่จราจรของ Google ไม่ได้'));
        });
        const base = H.store.get('base', 'dark');
        document.querySelectorAll('#baseSeg [data-base]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.base === base)));

        // ปุ่มแผนที่
        $('ctlZoomIn').addEventListener('click', H.Map.zoomIn);
        $('ctlZoomOut').addEventListener('click', H.Map.zoomOut);
        $('ctlLocate').addEventListener('click', locateUser);
        $('ctlLayers').addEventListener('click', e => {
            e.stopPropagation();
            lpPop($('layersPop').hidden);
        });
        document.addEventListener('click', e => {
            // ชิปที่เพิ่งถูกวาดใหม่หลุดจากหน้าแล้ว (isConnected = false) — ไม่นับว่าแตะนอกรายการ
            if (!$('layersPop').hidden && !lpSynthetic && e.target.isConnected && !e.target.closest('#layersPop, #ctlLayers')) lpPop(false);
        });
        document.addEventListener('click', onSubClick);
        $('lpSearch').addEventListener('input', lpFilter);
        $('lpOnly').addEventListener('click', () => {
            const on = $('lpOnly').getAttribute('aria-pressed') !== 'true';
            $('lpOnly').setAttribute('aria-pressed', String(on));
            $('layersPop').classList.toggle('lp-only', on);
            if (on) $('layersPop').querySelectorAll('.lp-group.has-on').forEach(g => lpSetOpen(g, true));
        });
        $('layersPop').addEventListener('toggle', e => {
            if (!e.target.matches('.lp-group[data-g]')) return;
            if (e.target.dataset.auto) { delete e.target.dataset.auto; return; }
            if ($('lpSearch').value.trim()) return;
            const st = H.store.get('lpOpen', {}) || {};
            st[e.target.dataset.g] = e.target.open;
            H.store.set('lpOpen', st);
        }, true);

        // แผนที่
        H.on('map:clickCamera', key => openCamera(key));
        H.on('map:clusterPick', keys => {
            F.group = new Set(keys);
            setTopic('cameras');
            renderList();
            toast(`${keys.length} กล้องอยู่จุดเดียวกัน — เลือกจากรายการ`);
        });
        H.on('map:moved', () => {
            if (F.inView && !F.q && !F.group) { listLimit = PAGE; renderList(); }
            const c = H.Map.map.getCenter();
            H.Link.set({ map: { lat: c.lat, lng: c.lng, zoom: H.Map.map.getZoom() } });
        });

        // คีย์บอร์ด
        document.addEventListener('keydown', e => {
            const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
            if (e.key === '/' && !typing) { e.preventDefault(); search.focus(); search.select(); return; }
            if (e.key === 'Escape') {
                if (hooks.escape.some(fn => fn())) return;
                if (!$('layersPop').hidden) { lpPop(false); $('ctlLayers').focus(); return; }
                if (document.querySelector('.pl-max')) { document.querySelector('.pl-max').classList.remove('pl-max'); return; }
                if (!$('camSheet').hidden) { closeCamera(); return; }
                if (!$('camWall').hidden) { closeWall(); return; }
            }
            if (!typing && !$('camSheet').hidden && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
                e.preventDefault(); stepCamera(e.key === 'ArrowRight' ? 1 : -1);
            }
        });

        window.addEventListener('resize', () => { updateInsetsSoon(); H.Map.invalidate(); });
        mqMobile.addEventListener('change', () => { setSnap('peek'); updateInsetsSoon(); if (!$('camWall').hidden) renderWall(); });
        window.addEventListener('hashchange', () => { H.Link.refresh(); openFromHash(); });

        hooks.init.forEach(fn => fn());
    }
    function clearSearch() {
        const s = $('hubSearch');
        s.value = ''; $('hubSearchClear').hidden = true;
        F.q = ''; listLimit = PAGE;
        renderSearchExtras(); renderAll();
    }
    /** เปิดกล้องตาม #cam=… ใน URL — คืน true เมื่อกล้องนั้นอยู่ในทะเบียน */
    function openFromHash() {
        const key = H.Link.read().cam;
        if (!key) return false;
        if (S.byKey.has(key)) { if (key !== selected) openCamera(key); return true; }
        return false;
    }

    /* =====================================================================
     * เริ่มต้น
     * ===================================================================== */
    function start() {
        H.Map.init();
        bind();
        setupSheetDrag();
        const link = H.Link.read();
        const area = H.AREAS[H.store.get('area', 'metro')] ? H.store.get('area', 'metro') : 'metro';
        $('hubArea').value = area;
        const topic = link.topic || H.store.get('topic', 'ai');
        setTopic(document.querySelector(`.drawer-panel[data-panel="${topic}"]`) ? topic : 'ai', { open: !isMobile() });
        if (isMobile()) setSnap('peek');
        updateInsets();
        // ลิงก์ที่มี #map=… กลับไปที่มุมมองเดิม · ไม่มีก็วางพื้นที่เริ่มต้นไว้กลางส่วนที่ไม่ถูกแผงบัง
        if (link.map) H.Map.map.setView([link.map.lat, link.map.lng], link.map.zoom, { animate: false });
        else H.Map.focus(H.AREAS[area].center, H.AREAS[area].zoom, false);
        renderSourceChips(); renderList(); renderHealth(); updateBadges(); tickClock();
        setInterval(tickClock, 15000);
        updateInsetsSoon();

        let hashPending = !!link.cam;
        H.on('cameras', () => {
            renderSourceChips(); renderAll(); updateBadges();
            if (body.dataset.topic === 'own') renderOwn();
            if (body.dataset.topic === 'watch') renderWatch();
            if (hashPending && openFromHash()) hashPending = false;
            // อัปเดตข้อมูลของกล้องที่เปิดอยู่ (เช่นภาพล่าสุดของสถานีเรา) โดยไม่ตัดภาพสดที่กำลังดู
            if (selected && S.byKey.has(selected)) {
                const cam = S.byKey.get(selected);
                renderSheetInfo(cam);
                if (player && player.mode === 'snapshot' && cam.snapshot && cam.snapshot.via === 'img' && player.cam && player.cam.snapshot.url !== cam.snapshot.url) player.load(cam, 'snapshot');
            }
        });
        const stationsChanged = () => {
            H.Map.renderStations();
            if (selected && S.byKey.has(selected)) renderSheetInfo(S.byKey.get(selected));
        };
        H.on('stations', () => { stationsChanged(); updateBadges(); renderAll(); });
        H.on('bkkStations', stationsChanged);
        H.on('health', renderHealth);
        H.on('externalSources', renderExternal);

        // ทะเบียนกล้องเริ่มโหลดก่อน แล้วจึงเปิดชุดชั้นข้อมูล: ชุดที่ผู้ใช้เลือกไว้ครั้งก่อน หรือชุดเริ่มต้น
        const loading = H.loadAll();
        if (!link.map) outlineArea(area);
        if (H.store.get('bounds', false)) setBounds(true);
        const site = window.HUB_SITE || {};
        const savedPreset = H.store.get('preset', site.defaultPreset || 'now');   // ผู้เข้าชมใหม่: ชุดที่ผู้ดูแลตั้งไว้ที่ /dashboard
        // ประกาศจากผู้ดูแล
        const ann = site.announcement;
        if (ann && ann.text && H.store.get('annSeen', '') !== ann.at) {
            const box = $('hubAnnounce');
            box.className = 'hub-announce lvl-' + (ann.level || 'info');
            box.innerHTML = `<i class="fa-solid ${ann.level === 'danger' ? 'fa-triangle-exclamation' : 'fa-bullhorn'}"></i><span>${esc(ann.text)}</span><button type="button" class="icon-btn" data-action="announce-close" aria-label="ปิดประกาศ"><i class="fa-solid fa-xmark"></i></button>`;
            box.hidden = false;
        }
        const savedLayers = H.store.get('layers', null);
        if (H.Guard.crashed) {
            // รอบก่อนแท็บนี้ถูกปิดทั้งที่ยังใช้งานอยู่ — เปิดชุดที่เบากว่า (ไม่เขียนทับชุดที่ผู้ใช้บันทึกไว้)
            applyLayers(PRESETS.safe.on, { remember: false });
            setTimeout(() => toast('รอบก่อนหน้าเว็บปิดตัวกะทันหัน จึงเปิดแบบประหยัดเครื่อง — เลือกชุดข้อมูลอื่นได้ที่แถบด้านบน'), 1200);
        } else {
            applyLayers(savedPreset === 'custom' && Array.isArray(savedLayers) ? savedLayers.filter(k => LAYERS[k]) : (PRESETS[savedPreset] || PRESETS.now).on);
        }

        // กลุ่มในรายการชั้นข้อมูลที่กาง/พับไว้ จำไว้ในเครื่อง · ครั้งแรก: กางแผนที่ฐานและกลุ่มที่มีชั้นเปิดอยู่
        const lpOpen = H.store.get('lpOpen', null);
        $('layersPop').querySelectorAll('.lp-group[data-g]').forEach(g => {
            lpSetOpen(g, lpOpen && g.dataset.g in lpOpen ? !!lpOpen[g.dataset.g] : g.dataset.g === 'base' || g.classList.contains('has-on'));
        });

        loading.then(() => {
            renderHealth();
            if (hashPending && !openFromHash()) toast('ไม่พบกล้องจากลิงก์นี้ในทะเบียนปัจจุบัน');
            hashPending = false;
        });
        // ข้อมูลสถานีเราอัปเดตทุก 1 นาที ระดับน้ำทุก 3 นาที (หยุดเมื่อแท็บถูกซ่อน)
        setInterval(() => { if (!document.hidden) H.refreshOwn(); }, 60000);
        setInterval(() => { if (!document.hidden) H.refreshWater(); }, 3 * 60000);
        hooks.start.forEach(fn => fn());
    }
    A.onAction('announce-close', () => { $('hubAnnounce').hidden = true; const ann = (window.HUB_SITE || {}).announcement; if (ann) H.store.set('annSeen', ann.at); });
    A.onAction('layers-off', () => { applyLayers([]); toast('ปิดทุกชั้นข้อมูลแล้ว — เปิดใหม่ทีละชั้น หรือเลือกชุดสำเร็จรูปที่แถบด้านบน'); });
    A.onAction('layers-close', () => { lpPop(false); $('ctlLayers').focus(); });

    // สิ่งที่โมดูลใน features/ ใช้จากเปลือก
    Object.assign(A, {
        $, esc, S, F, FL, body, isMobile, num, sync, loadingHtml, errorHtml, toast,
        setTopic, setSnap, openDrawer, updateInsetsSoon, refreshLayerUi, applyPreset, LAYERS, PRESETS,
        camIcon, camImageHtml, nearCamButtons, nearestStation, stationFacts, openCamera, closeCamera, closeWall,
        refPoint, hasUserPoint: () => !!userLL
    });

    // โมดูลใน features/ โหลดหลังไฟล์นี้และลงทะเบียนก่อน DOMContentLoaded เสมอ (สคริปต์ทั้งหมดอยู่ท้าย <body>)
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else setTimeout(start, 0);
})();
