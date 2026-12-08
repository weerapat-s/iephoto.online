/* Seasonal collections and private, device-local countdowns. No third-party scraping. */
(function () {
    'use strict';
    const C = window.SeasonalCore;
    const state = { uid: null, entries: [], mode: 'auto', motion: true, calendar: { festivals: [] }, ready: false, view: 'following', preview: '', day: '', section: 'home', timer: null, removed: null };
    let options = {}, effects = null, highlightedIds = new Set();
    const $ = id => document.getElementById(id);
    function accountData(uid) {
        try { return C.readAccount(localStorage, uid); }
        catch (_) { return { entries: [], mode: 'auto', motion: true }; }
    }
    const labels = { anime: 'อนิเมะ', movie: 'หนัง', animation: 'การ์ตูน', series: 'ซีรีส์', important: 'วันสำคัญ' };
    function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text != null) element.textContent = text;
        return element;
    }
    function button(text, className, action) {
        const element = node('button', className, text); element.type = 'button'; element.addEventListener('click', action); return element;
    }
    function link(text, url, className = '') {
        const element = node('a', className, text); element.href = C.safeSource(url) || 'https://yourcountdown.to/'; element.target = '_blank'; element.rel = 'noopener noreferrer'; return element;
    }
    function dateLabel(date) {
        if (C.dayNumber(date) === null) return 'ยังไม่ประกาศวันที่';
        return new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
    }
    function motif(kind) {
        const symbols = {
            moon: '<path d="M150 30a74 74 0 1 0 55 119 63 63 0 0 1-55-119Z" fill="currentColor"/><path d="m38 116 12-12 12 12 10-7-2 17-20-4-20 4-2-17Zm154-73 9-10 9 10 10-7-3 17-16-4-16 4-3-17Z" fill="currentColor"/>',
            stars: '<path d="m120 32 15 50 51 1-41 31 14 49-39-29-42 29 16-49-42-31 52-1Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="m40 34 3 12 12 3-12 3-3 12-3-12-12-3 12-3Zm160 120 3 12 12 3-12 3-3 12-3-12-12-3 12-3Z" fill="currentColor"/>',
            heart: '<path d="M120 169 52 103C7 57 77 7 120 62c43-55 113-5 68 41Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="m196 26 3 12 12 3-12 3-3 12-3-12-12-3 12-3Z" fill="currentColor"/>',
            water: '<path d="M120 30c-15 30-54 62-54 94a54 54 0 0 0 108 0c0-32-39-64-54-94Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M86 121q0 31 29 34M40 152q18-20 36 0m92 0q18-20 36 0" fill="none" stroke="currentColor" stroke-width="3"/>',
            lantern: '<path d="M98 31h44m-22-17v17m-22 131h44m-22 0v25M120 42c-75 0-75 108 0 108s75-108 0-108Zm0 0c-34 0-34 108 0 108s34-108 0-108Zm0 0v108" fill="none" stroke="currentColor" stroke-width="3"/>',
            lotus: '<path d="M120 146c-62-12-71-56-67-78 35 1 59 23 67 78Zm0 0c62-12 71-56 67-78-35 1-59 23-67 78Zm0-1c-35-35-34-67 0-105 34 38 35 70 0 105ZM40 162q80 29 160 0M67 181h106" fill="none" stroke="currentColor" stroke-width="3"/>',
            bloom: '<path d="M120 76c-50-79-93 6-33 30-86 32-7 100 33 37 40 63 119-5 33-37 60-24 17-109-33-30Z" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="120" cy="112" r="17" fill="none" stroke="currentColor" stroke-width="3"/>'
        };
        const art = node('div', 'seasonal-art'); art.setAttribute('aria-hidden', 'true');
        art.innerHTML = `<svg viewBox="0 0 240 210" fill="none" xmlns="http://www.w3.org/2000/svg">${symbols[kind] || symbols.stars}<circle cx="42" cy="82" r="2" fill="currentColor"/><circle cx="204" cy="116" r="3" fill="currentColor"/><circle cx="70" cy="187" r="2" fill="currentColor"/></svg>`;
        return art;
    }
    function notice(message, undo = false) {
        const area = $('countdownNotice'); if (!area) return;
        area.hidden = false; area.querySelector('span').textContent = message;
        $('undoCountdownBtn').hidden = !undo;
        options.notify?.(undo ? 'นำรายการออกแล้ว เลิกทำได้ในหน้าปฏิทิน' : message);
    }
    function commit(entries = state.entries, mode = state.mode, motion = state.motion) {
        if (!state.uid) return false;
        if (entries.length > 200) { notice('ติดตามได้สูงสุด 200 รายการในอุปกรณ์นี้'); return false; }
        try {
            localStorage.setItem(`wm_seasonal_v1:${state.uid}`, JSON.stringify({ version: 1, entries, mode, motion }));
            state.entries = entries; state.mode = mode; state.motion = motion; return true;
        } catch (_) { notice('บันทึกไม่ได้ ตรวจพื้นที่จัดเก็บและสิทธิ์ของเบราว์เซอร์'); return false; }
    }
    function currentSeason() {
        const actual = C.season(state.calendar);
        const preview = state.calendar.festivals.find(event => event.id === state.preview);
        return { ...actual, chosen: preview || actual.active, preview: !!preview };
    }
    function applyTheme() {
        const { chosen, intensity, preview } = currentSeason();
        const active = state.uid && state.mode === 'auto' && chosen;
        const body = document.body;
        if (active) {
            body.dataset.seasonalTheme = chosen.id;
            body.dataset.seasonalPreview = String(preview);
            body.style.setProperty('--seasonal-strength', String(preview ? 1 : intensity));
            const palette = (chosen.palette || []).map(color => /^#[0-9a-f]{6}$/i.test(color) ? color : '#aab7d0');
            body.style.setProperty('--seasonal-accent', palette[0] || '#aab7d0');
            body.style.setProperty('--seasonal-secondary', palette[1] || '#b4a5d4');
        } else {
            delete body.dataset.seasonalTheme; delete body.dataset.seasonalPreview;
            ['--seasonal-strength', '--seasonal-accent', '--seasonal-secondary'].forEach(name => body.style.removeProperty(name));
        }
        highlightedIds = new Set(active ? C.recommendations(options.data || [], chosen, 200).map(item => item.id) : []);
        refreshHighlights();
        effects?.update({ enabled: !!active, themeId: chosen?.id, motif: chosen?.motif, strength: preview ? 1 : intensity, preview, motion: state.motion });
        const accent = $('seasonalHeroAccent');
        if (accent) { accent.replaceChildren(); if (active) accent.appendChild(motif(chosen.motif)); }
        if ($('seasonalPreviewStatus')) $('seasonalPreviewStatus').textContent = preview ? `กำลังดูตัวอย่างธีม ${chosen.name} · วันในปฏิทินยังเป็นวันจริง${state.mode === 'off' ? ' · เปิดบรรยากาศอัตโนมัติเพื่อแสดงตัวอย่าง' : ''}` : '';
    }
    function refreshHighlights() {
        document.querySelectorAll('.content-card[data-id], [data-seasonal-content]').forEach(element => {
            const id = element.dataset.id || element.dataset.seasonalContent;
            element.toggleAttribute('data-seasonal-pick', highlightedIds.has(id));
        });
    }
    function nextOccurrence(festivalId) { return C.upcoming(state.calendar).find(event => event.id === festivalId); }
    function followedFestival(festivalId) { return state.entries.some(event => event.festivalId === festivalId); }
    function followFestival(festivalId) {
        const festival = state.calendar.festivals.find(event => event.id === festivalId);
        if (!festival || !state.uid) return;
        if (followedFestival(festivalId)) { setTab('following'); return; }
        const saved = C.entry({ id: `festival:${festivalId}`, festivalId, title: festival.name, category: 'important', sourceUrl: festival.sourceUrl });
        if (!commit([...state.entries, saved])) return;
        renderDashboard(); options.onHomeChange?.(); notice('ติดตามวันสำคัญแล้ว ระบบจะเลือกวันของปีถัดไปเมื่อมีข้อมูล');
        document.querySelector(`[data-follow-festival="${festivalId}"]`)?.focus({ preventScroll: true });
    }
    function timerLabel(event) {
        const element = node('strong', 'countdown-value', C.countdown(event).label);
        element.dataset.countdownDate = event.date || ''; element.dataset.countdownTime = event.time || ''; element.dataset.countdownEnd = event.endDate || '';
        return element;
    }
    function exportCalendar(event) {
        try {
            const blob = new Blob([C.calendarFile(event)], { type: 'text/calendar;charset=utf-8' });
            const url = URL.createObjectURL(blob), a = node('a'); a.href = url; a.download = 'watchmovie-countdown.ics';
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
            notice('สร้างไฟล์ปฏิทินแล้ว การแจ้งเตือนขึ้นอยู่กับแอปปฏิทินที่ใช้');
        } catch (error) { notice(error.message); }
    }
    function removeEntry(id) {
        const removed = state.entries.find(event => event.id === id); if (!removed) return;
        if (!commit(state.entries.filter(event => event.id !== id))) return;
        state.removed = { entry: removed, uid: state.uid };
        renderDashboard(); notice('นำออกจากการติดตามแล้ว', true);
        $('undoCountdownBtn').focus({ preventScroll: true });
    }
    function eventCard(event, saved = null) {
        const card = node('article', 'countdown-card');
        const badge = node('span', 'countdown-kind', labels[event.category || 'important']);
        const heading = node('h3', '', event.title || event.name);
        const top = node('div', 'countdown-card-top'); top.append(badge);
        if (saved) {
            const menu = node('details', 'countdown-card-menu'), summary = node('summary', '', '•••');
            summary.setAttribute('aria-label', `จัดการ ${event.title}`); menu.append(summary);
            const actions = node('div');
            if (!saved.festivalId) actions.append(button('แก้ไขกำหนดการ', '', () => openEditor(saved)));
            actions.append(button('เลิกติดตาม', '', () => removeEntry(saved.id))); menu.append(actions); top.append(menu);
        }
        card.append(top, heading, timerLabel(event));
        card.append(node('p', 'countdown-date', `${dateLabel(event.date)}${event.time ? ` · ${event.time} น. เวลาไทย` : ''}`));
        const status = C.countdown(event).status;
        card.append(node('p', 'countdown-provenance', event.festivalId || event.name ? 'ปฏิทินวันสำคัญ · อ้างอิงแหล่งข้อมูล' : !event.date ? 'ยังไม่ทราบวัน ไม่เริ่มนับถอยหลัง' : status === 'passed' ? 'ถึงกำหนดตามข้อมูลที่บันทึก · ตรวจสอบต้นทาง' : 'วันที่ที่คุณบันทึก · ตรวจสอบต้นทางเมื่อกำหนดการเปลี่ยน'));
        const actions = node('div', 'countdown-card-actions');
        if (!saved && event.id) {
            const follow = button(followedFestival(event.id) ? 'กำลังติดตาม' : 'ติดตามทุกปี', 'seasonal-secondary', () => followFestival(event.id));
            follow.dataset.followFestival = event.id; follow.setAttribute('aria-pressed', String(followedFestival(event.id))); actions.append(follow);
        }
        if (event.date) {
            const download = button('เพิ่มลงปฏิทิน', 'countdown-text-button', () => exportCalendar(event)); download.setAttribute('aria-label', `เพิ่ม ${event.title || event.name} ลงปฏิทิน`); actions.append(download);
        }
        if (event.sourceUrl) actions.append(link('ดูต้นทาง ↗', event.sourceUrl, 'countdown-text-button'));
        card.append(actions); return card;
    }
    function showCollection(festival) {
        $('seasonalCollectionTitle').textContent = `เรื่องที่เข้าบรรยากาศ${festival.name}`;
        $('seasonalCollectionDescription').textContent = `${festival.tagline} · คัดตามแนวเรื่องจากคลัง WatchMovie`;
        fillMovieTrack($('seasonalCollectionList'), festival);
        $('seasonalCollectionDialog').showModal();
    }
    function fillMovieTrack(track, festival) {
        track.replaceChildren();
        const items = C.recommendations(options.data || [], festival);
        if (!items.length) { track.append(node('p', 'seasonal-empty', 'ยังไม่มีเรื่องแนวนี้ในคลัง')); return; }
        items.forEach(item => {
            const card = button('', 'seasonal-movie', () => { $('seasonalCollectionDialog')?.close(); options.openItem?.(item); });
            const image = node('img'); image.src = item.backdrop || item.poster; image.alt = ''; image.loading = 'lazy'; image.dataset.artworkFallback = item.poster;
            card.append(image, node('span', 'seasonal-movie-play', '▶'), node('strong', '', item.thaiTitle || item.title));
            card.setAttribute('aria-label', `ดูรายละเอียด ${item.thaiTitle || item.title}`); track.append(card);
        });
    }
    function renderHomeCollection(container) {
        if (!state.uid || !state.ready) return;
        const { chosen, next, preview } = currentSeason(), event = chosen || next;
        if (!event) return;
        const block = node('section', `seasonal-home-feature ${chosen ? 'is-in-season' : 'is-upcoming'}`); block.id = 'seasonalHomeFeature';
        const copy = node('div', 'seasonal-home-copy');
        copy.append(node('span', 'seasonal-eyebrow', preview ? 'ตัวอย่างธีม · วันจริงไม่เปลี่ยน' : chosen ? 'บรรยากาศประจำเทศกาล' : 'วันพิเศษที่กำลังจะมาถึง'));
        copy.append(node('h2', '', event.name), node('p', '', event.tagline));
        const actual = nextOccurrence(event.id);
        if (actual) copy.append(node('span', 'seasonal-home-date', `${dateLabel(actual.date)} · ${C.countdown(actual).label}`));
        if (!chosen && actual) copy.append(node('small', '', `ธีมเริ่ม ${dateLabel(C.addDays(actual.date, -10))} · ค่อย ๆ ชัดขึ้นก่อนวันจริง`));
        copy.append(button('เปิดปฏิทินของคุณ ↗', 'countdown-text-button', () => options.navigate?.('countdown')));
        const moment = node('div', 'seasonal-home-moment'); moment.append(copy, motif(event.motif)); block.append(moment);
        if (chosen) {
            const track = node('div', 'seasonal-movie-track'); fillMovieTrack(track, chosen); block.append(track);
        }
        container.append(block);
    }
    function renderSpotlight() {
        const host = $('countdownSpotlight'); host.replaceChildren();
        const next = C.season(state.calendar).next;
        if (!next) { host.hidden = true; return; } host.hidden = false;
        const copy = node('div', 'seasonal-spotlight-copy');
        copy.append(node('span', 'seasonal-eyebrow', 'วันพิเศษถัดไป'), node('h2', '', next.name), node('p', '', next.tagline));
        copy.append(node('span', 'seasonal-spotlight-date', `${dateLabel(next.date)} · เวลาไทย`));
        const actions = node('div', 'seasonal-spotlight-actions');
        const follow = button(followedFestival(next.id) ? 'ดูที่ติดตาม' : 'ติดตามทุกปี', 'seasonal-primary', () => followFestival(next.id));
        follow.dataset.followFestival = next.id;
        actions.append(follow, button('เลือกเรื่องเข้าบรรยากาศ', 'seasonal-secondary', () => showCollection(next))); copy.append(actions);
        const display = node('div', 'seasonal-spotlight-counter'); display.append(motif(next.motif), timerLabel(next));
        host.append(copy, display);
    }
    function renderFollowing() {
        const host = $('countdownFollowingList'); host.replaceChildren();
        const term = $('countdownSearch').value.trim().toLocaleLowerCase(), category = $('countdownCategory').value;
        const events = state.entries.map(saved => ({ saved, event: C.resolveEntry(saved, state.calendar) }))
            .filter(({ event }) => (category === 'all' || event.category === category) && (!term || event.title.toLocaleLowerCase().includes(term)))
            .sort((a, b) => {
                const rank = event => { const status = C.countdown(event).status; return status === 'passed' ? 2 : status === 'pending' ? 1 : 0; };
                return rank(a.event) - rank(b.event) || (a.event.date || '9999').localeCompare(b.event.date || '9999') || b.saved.updatedAt - a.saved.updatedAt;
            });
        if (!events.length) {
            const empty = node('div', 'countdown-empty'); empty.append(node('span', 'seasonal-empty-mark', '＋'), node('h3', '', state.entries.length ? 'ไม่พบรายการที่ค้นหา' : 'เรื่องที่อยากรอ เริ่มเก็บไว้ตรงนี้'), node('p', '', state.entries.length ? 'ลองชื่ออื่นหรือเลือกทุกประเภท' : 'เพิ่มอนิเมะ หนัง การ์ตูน หรือเลือกวันสำคัญจากปฏิทิน'));
            if (!state.entries.length) empty.append(button('เพิ่มรายการแรก', 'seasonal-secondary', () => openEditor())); host.append(empty);
        }
        events.forEach(({ saved, event }) => host.append(eventCard(event, saved)));
    }
    function renderImportant() {
        const host = $('countdownImportantList'); host.replaceChildren();
        const seen = new Set();
        C.upcoming(state.calendar).forEach(event => { if (seen.has(event.id)) return; seen.add(event.id); host.append(eventCard(event)); });
        state.calendar.festivals.filter(event => !seen.has(event.id)).forEach(event => host.append(eventCard({ ...event, date: '' })));
    }
    function renderDashboard() {
        if (!state.ready || !state.uid) return;
        $('followedCount').textContent = String(state.entries.length);
        $('seasonalThemeMode').value = state.mode; $('seasonalMotion').checked = state.motion;
        renderSpotlight(); renderFollowing(); renderImportant(); applyTheme();
    }
    function setTab(view) {
        state.view = ['following', 'important', 'discover'].includes(view) ? view : 'following';
        for (const [name, id] of [['following', 'countdownFollowingPanel'], ['important', 'countdownImportantPanel'], ['discover', 'countdownDiscoverPanel']]) $(id).hidden = name !== state.view;
        document.querySelectorAll('[data-countdown-tab]').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.countdownTab === state.view)));
    }
    function openEditor(saved = null) {
        if (!state.uid) return;
        const form = $('countdownEditForm'); form.reset(); $('countdownFormError').hidden = true;
        $('countdownEditTitle').textContent = saved ? 'แก้ไขการติดตาม' : 'เพิ่มการติดตาม';
        $('countdownEntryId').value = saved?.id || ''; $('countdownEntryTitle').value = saved?.title || '';
        $('countdownEntryCategory').value = saved?.category || 'anime'; $('countdownEntrySource').value = saved?.sourceUrl || '';
        $('countdownEntryDate').value = saved?.date || ''; $('countdownEntryTime').value = saved?.time || '';
        state.editingUid = state.uid;
        $('countdownEditDialog').showModal(); $('countdownEntryTitle').focus();
    }
    function submitEditor(event) {
        event.preventDefault();
        if (!state.uid || state.editingUid !== state.uid) { $('countdownEditDialog').close(); return; }
        try {
            const saved = C.entry({ id: $('countdownEntryId').value, title: $('countdownEntryTitle').value, category: $('countdownEntryCategory').value,
                sourceUrl: $('countdownEntrySource').value, date: $('countdownEntryDate').value, time: $('countdownEntryTime').value });
            const duplicate = saved.sourceUrl && state.entries.find(entry => !entry.festivalId && entry.sourceUrl === saved.sourceUrl && entry.id !== saved.id);
            if (duplicate) saved.id = duplicate.id;
            const entries = state.entries.filter(entry => entry.id !== saved.id); entries.push(saved);
            if (!commit(entries)) throw Error('บันทึกไม่ได้ ตรวจพื้นที่จัดเก็บและสิทธิ์ของเบราว์เซอร์');
            $('countdownEditDialog').close(); setTab('following'); renderDashboard(); notice(duplicate ? 'อัปเดตรายการจากลิงก์เดิมแล้ว' : 'บันทึกการติดตามแล้ว');
            $('addCountdownBtn').focus({ preventScroll: true });
        } catch (error) { $('countdownFormError').textContent = error.message; $('countdownFormError').hidden = false; }
    }
    function tick() {
        if (!state.uid || document.hidden) return;
        const day = C.dateKey(Date.now());
        if (day !== state.day) { state.day = day; renderDashboard(); options.onHomeChange?.(); }
        document.querySelectorAll('[data-countdown-date]').forEach(element => {
            const value = C.countdown({ date: element.dataset.countdownDate, time: element.dataset.countdownTime, endDate: element.dataset.countdownEnd }).label;
            if (element.textContent !== value) element.textContent = value;
        });
    }
    function schedule() {
        clearInterval(state.timer); state.timer = null;
        if (state.uid && !document.hidden) state.timer = setInterval(tick, state.section === 'countdown' ? 1000 : 30000);
        tick();
    }
    function setAccount(uid) {
        const next = uid ? String(uid) : null;
        if (state.uid === next) return;
        for (const id of ['countdownEditDialog', 'seasonalCollectionDialog']) if ($(id)?.open) $(id).close();
        state.uid = next; state.preview = ''; state.removed = null; state.editingUid = null;
        const data = accountData(next); state.entries = data.entries; state.mode = data.mode; state.motion = data.motion;
        state.day = C.dateKey(Date.now());
        if (state.ready) {
            $('countdownSearch').value = ''; $('countdownCategory').value = 'all'; $('countdownEditForm').reset(); $('countdownEntryId').value = '';
            $('seasonalThemePreview').value = ''; $('countdownNotice').hidden = true; setTab('following');
            if (next) renderDashboard();
            else { $('countdownFollowingList').replaceChildren(); $('countdownImportantList').replaceChildren(); $('followedCount').textContent = '0'; }
            applyTheme(); schedule(); options.onHomeChange?.();
        }
    }
    async function loadCalendar() {
        try {
            const response = await fetch(options.calendarUrl, { cache: 'no-cache' });
            if (!response.ok) throw Error('calendar');
            const calendar = await response.json();
            if (!Array.isArray(calendar.festivals) || calendar.festivals.length > 80 || calendar.festivals.some(event => !/^[a-z0-9-]+$/.test(event.id) || !event.name || !event.rule)) throw Error('calendar');
            state.calendar = calendar;
            const select = $('seasonalThemePreview'); select.replaceChildren(new Option('ใช้วันจริง', ''));
            calendar.festivals.forEach(event => select.add(new Option(event.name, event.id)));
            $('seasonalLoadStatus').hidden = true;
        } catch (_) {
            const status = $('seasonalLoadStatus'); status.hidden = false; status.replaceChildren(node('span', '', 'โหลดปฏิทินวันสำคัญไม่ได้ รายการที่เพิ่มเองยังใช้ได้ '), button('ลองใหม่', 'countdown-text-button', loadCalendar));
        }
        renderDashboard(); options.onHomeChange?.();
    }
    function init(config) {
        if (state.ready) return;
        options = config; state.ready = true;
        effects = window.SeasonalEffects ? new window.SeasonalEffects() : null;
        new MutationObserver(records => {
            if (records.some(record => Array.from(record.addedNodes).some(element => element.nodeType === 1 && (element.matches?.('.content-card') || element.querySelector?.('.content-card'))))) refreshHighlights();
        }).observe(document.querySelector('main') || document.body, { childList: true, subtree: true });
        $('addCountdownBtn').addEventListener('click', () => openEditor()); $('addSourceCountdownBtn').addEventListener('click', () => openEditor());
        $('closeCountdownDialog').addEventListener('click', () => $('countdownEditDialog').close()); $('cancelCountdownEdit').addEventListener('click', () => $('countdownEditDialog').close());
        $('countdownEditForm').addEventListener('submit', submitEditor); $('closeSeasonalCollection').addEventListener('click', () => $('seasonalCollectionDialog').close());
        for (const id of ['countdownEditDialog', 'seasonalCollectionDialog']) $(id).addEventListener('click', event => { if (event.target === $(id)) { const r = $(id).getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) $(id).close(); } });
        document.querySelectorAll('[data-countdown-tab]').forEach(item => item.addEventListener('click', () => setTab(item.dataset.countdownTab)));
        $('countdownSearch').addEventListener('input', renderFollowing); $('countdownCategory').addEventListener('change', renderFollowing);
        $('seasonalThemeMode').addEventListener('change', event => {
            if (!commit(state.entries, event.target.value)) { event.target.value = state.mode; return; }
            applyTheme(); options.onHomeChange?.();
        });
        $('seasonalMotion').addEventListener('change', event => {
            if (!commit(state.entries, state.mode, event.target.checked)) { event.target.checked = state.motion; return; }
            applyTheme();
        });
        $('seasonalThemePreview').addEventListener('change', event => { state.preview = event.target.value; applyTheme(); options.onHomeChange?.(); });
        $('undoCountdownBtn').addEventListener('click', () => {
            if (!state.removed || state.removed.uid !== state.uid) return;
            if (!commit([...state.entries.filter(item => item.id !== state.removed.entry.id), state.removed.entry])) return;
            state.removed = null; renderDashboard(); notice('คืนรายการติดตามแล้ว');
        });
        document.addEventListener('visibilitychange', schedule); window.addEventListener('pageshow', schedule);
        window.addEventListener('pagehide', () => { clearInterval(state.timer); state.timer = null; });
        document.addEventListener('click', event => document.querySelectorAll('.countdown-card-menu[open]').forEach(menu => { if (!menu.contains(event.target)) menu.open = false; }));
        window.addEventListener('storage', event => {
            if (!state.uid || event.key !== `wm_seasonal_v1:${state.uid}`) return;
            const data = accountData(state.uid); state.entries = data.entries; state.mode = data.mode; state.motion = data.motion;
            renderDashboard(); options.onHomeChange?.();
        });
        loadCalendar(); schedule();
    }
    window.WM_SEASONAL = { init, setAccount, renderHomeCollection, refreshHighlights, onSectionChange(section) { state.section = section; effects?.sync(); if (section === 'countdown') renderDashboard(); schedule(); } };
})();
