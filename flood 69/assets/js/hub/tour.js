/**
 * Camera Hub — สอนวิธีใช้งานแบบสปอตไลต์ + หน้าต่างเริ่มต้นใช้งาน
 *
 * H.Tour.welcome(opts)  หน้าต่างต้อนรับ (ครั้งแรกที่เข้าเว็บ) — คืน Promise<'tour' | 'skip'>
 * H.Tour.start(steps)   ไล่ส่องทีละจุด: พื้นหลังมืด เว้นช่องสว่างรอบองค์ประกอบ พร้อมการ์ดอธิบาย
 *
 * step = { el: 'css selector' | rect: () => DOMRect-like, title, text, before?: () => void, wait?: ms }
 *   - จุดที่มองไม่เห็นบนจอนี้ (เช่น ปุ่มที่ซ่อนบนมือถือ) ถูกข้ามเอง
 *   - before() ใช้เตรียมหน้าจอก่อนส่อง (เปิดแผง เลื่อนแผ่นล่าง) แล้วรอ wait มิลลิวินาทีให้การเคลื่อนไหวจบ
 * ระหว่างสอน หน้าจอด้านหลังกดไม่ได้ · ปุ่มลูกศรซ้าย/ขวา = ย้อน/ถัดไป · Esc = ปิด
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;
    const T = H.Tour = {};
    const PAD = 6;
    let root = null, hole, card, steps = [], index = -1, done = null, lastFocus = null, placing = 0;

    const visibleRect = step => {
        let r = null;
        if (typeof step.rect === 'function') r = step.rect();
        else {
            const el = document.querySelector(step.el);
            if (el && el.getClientRects().length) r = el.getBoundingClientRect();
        }
        if (!r || r.width < 2 || r.height < 2) return null;
        // ตัดส่วนที่ล้นจอออก (องค์ประกอบที่เลื่อนได้อาจยาวกว่าจอ)
        const left = Math.max(r.left, 0), top = Math.max(r.top, 0);
        const right = Math.min(r.right, window.innerWidth), bottom = Math.min(r.bottom, window.innerHeight);
        return right - left < 2 || bottom - top < 2 ? null : { left, top, width: right - left, height: bottom - top, right, bottom };
    };

    function build() {
        if (root) return;
        root = document.createElement('div');
        root.className = 'tour';
        root.hidden = true;
        root.innerHTML = `<div class="tour-block"></div>
            <div class="tour-hole" aria-hidden="true"></div>
            <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tourTitle" aria-describedby="tourText">
                <p class="tour-step" id="tourStep"></p>
                <h2 id="tourTitle"></h2>
                <p class="tour-text" id="tourText"></p>
                <div class="tour-actions">
                    <button type="button" class="btn btn-sm tour-skip">ปิด</button>
                    <span class="tour-gap"></span>
                    <button type="button" class="btn btn-sm tour-back">ย้อนกลับ</button>
                    <button type="button" class="btn btn-sm btn-primary tour-next">ถัดไป</button>
                </div>
            </div>`;
        document.body.appendChild(root);
        hole = root.querySelector('.tour-hole');
        card = root.querySelector('.tour-card');
        root.querySelector('.tour-skip').addEventListener('click', () => end(false));
        root.querySelector('.tour-back').addEventListener('click', () => go(-1));
        root.querySelector('.tour-next').addEventListener('click', () => go(1));
        window.addEventListener('resize', () => { if (!root.hidden) place(); });
    }

    /** วางช่องสว่างรอบเป้าหมาย แล้ววางการ์ดในที่ว่างที่กว้างที่สุดรอบช่องนั้น */
    function place() {
        const step = steps[index];
        const r = step && visibleRect(step);
        if (!r) return;
        const vw = window.innerWidth, vh = window.innerHeight;
        const h = { left: Math.max(r.left - PAD, 4), top: Math.max(r.top - PAD, 4) };
        h.width = Math.min(r.right + PAD, vw - 4) - h.left;
        h.height = Math.min(r.bottom + PAD, vh - 4) - h.top;
        Object.assign(hole.style, { left: h.left + 'px', top: h.top + 'px', width: h.width + 'px', height: h.height + 'px' });

        const cw = Math.min(340, vw - 24);
        card.style.width = cw + 'px';
        const ch = card.offsetHeight, gap = 14;
        const room = { below: vh - (h.top + h.height), above: h.top, right: vw - (h.left + h.width), left: h.left };
        let left, top;
        if (room.below >= ch + gap + 8) { top = h.top + h.height + gap; left = h.left + h.width / 2 - cw / 2; }
        else if (room.above >= ch + gap + 8) { top = h.top - gap - ch; left = h.left + h.width / 2 - cw / 2; }
        else if (room.right >= cw + gap + 8) { left = h.left + h.width + gap; top = h.top + h.height / 2 - ch / 2; }
        else if (room.left >= cw + gap + 8) { left = h.left - gap - cw; top = h.top + h.height / 2 - ch / 2; }
        else { left = vw / 2 - cw / 2; top = room.below > room.above ? vh - ch - 16 : 16; }   // เป้าหมายใหญ่เกือบเต็มจอ — วางทับด้านที่ว่างกว่า
        card.style.left = Math.round(Math.min(Math.max(left, 12), vw - cw - 12)) + 'px';
        card.style.top = Math.round(Math.min(Math.max(top, 12), vh - ch - 12)) + 'px';
    }

    /** ไปยังจุดถัดไป/ก่อนหน้าที่มองเห็นได้ (dir = 1 | -1) */
    function go(dir) {
        const ticket = ++placing;
        let i = index + dir;
        const tryStep = () => {
            if (ticket !== placing) return;
            if (i < 0) return;                       // อยู่จุดแรกแล้ว
            if (i >= steps.length) { end(true); return; }
            const step = steps[i];
            if (step.before) { try { step.before(); } catch (e) { /* จุดนี้เตรียมไม่ได้ ก็ข้าม */ } }
            setTimeout(() => {
                if (ticket !== placing) return;
                if (!visibleRect(step)) { i += dir; tryStep(); return; }
                index = i;
                root.querySelector('#tourStep').textContent = `ขั้นที่ ${i + 1} จาก ${steps.length}`;
                root.querySelector('#tourTitle').textContent = step.title;
                root.querySelector('#tourText').textContent = step.text;
                root.querySelector('.tour-back').disabled = !steps.slice(0, i).some(visibleOrPrepared);
                root.querySelector('.tour-next').textContent = i === steps.length - 1 || !steps.slice(i + 1).some(visibleOrPrepared) ? 'เสร็จสิ้น' : 'ถัดไป';
                root.classList.add('ready');
                place();
                root.querySelector('.tour-next').focus({ preventScroll: true });
            }, step.before ? (step.wait || 320) : 0);
        };
        tryStep();
    }
    // จุดที่มี before() อาจยังมองไม่เห็นจนกว่าจะเตรียมหน้าจอ จึงนับว่า "ไปได้"
    const visibleOrPrepared = step => !!step.before || !!visibleRect(step);

    function end(completed) {
        placing++;
        if (!root || root.hidden) return;
        root.hidden = true;
        root.classList.remove('ready');
        document.removeEventListener('keydown', onKey, true);
        index = -1;
        if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
        const cb = done; done = null;
        if (cb) cb(completed);
    }

    function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); return; }
        if (e.key === 'Tab') {   // โฟกัสวนอยู่ในการ์ด
            const btns = [...card.querySelectorAll('button:not(:disabled)')];
            const at = btns.indexOf(document.activeElement);
            e.preventDefault();
            btns[(at + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus({ preventScroll: true });
            return;
        }
        // ปุ่มอื่นไม่ส่งต่อให้หน้าจอด้านหลัง (เช่น "/" ที่เปิดช่องค้นหา) — ยกเว้น Enter/Space บนปุ่มของการ์ด
        if (!(card.contains(e.target) && (e.key === 'Enter' || e.key === ' '))) e.stopPropagation();
    }

    T.active = () => !!root && !root.hidden;
    T.start = (list, onEnd) => {
        build();
        // จุดที่มองไม่เห็นบนจอนี้และไม่มีขั้นเตรียม (เช่น ปุ่มที่ซ่อนบนมือถือ) ตัดออกตั้งแต่ต้น เลขขั้นจึงต่อเนื่อง
        steps = list.filter(visibleOrPrepared); index = -1; done = onEnd || null;
        lastFocus = document.activeElement;
        root.hidden = false;
        document.addEventListener('keydown', onKey, true);
        go(1);
    };
    T.end = () => end(false);

    /** หน้าต่างเริ่มต้นใช้งาน — items = [[ไอคอน Font Awesome, หัวข้อ, คำอธิบาย], …] */
    T.welcome = ({ title, lead, items, note, startLabel, skipLabel }) => new Promise(resolve => {
        const prev = document.activeElement;
        const box = document.createElement('div');
        box.className = 'tour-welcome';
        box.innerHTML = `<div class="tw-card" role="dialog" aria-modal="true" aria-labelledby="twTitle" aria-describedby="twLead">
                <span class="tw-mark" aria-hidden="true"><i class="fa-solid fa-water"></i></span>
                <h2 id="twTitle">${H.esc(title)}</h2>
                <p class="tw-lead" id="twLead">${H.esc(lead)}</p>
                <ul class="tw-items">${items.map(([icon, head, text]) => `<li><i class="fa-solid ${H.esc(icon)}" aria-hidden="true"></i><span><b>${H.esc(head)}</b>${H.esc(text)}</span></li>`).join('')}</ul>
                <div class="tw-actions">
                    <button type="button" class="btn btn-primary" data-tw="tour"><i class="fa-solid fa-wand-magic-sparkles"></i> ${H.esc(startLabel)}</button>
                    <button type="button" class="btn" data-tw="skip">${H.esc(skipLabel)}</button>
                </div>
                <p class="tw-note">${H.esc(note)}</p>
            </div>`;
        document.body.appendChild(box);
        const close = choice => {
            document.removeEventListener('keydown', key, true);
            box.remove();
            if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
            resolve(choice);
        };
        const key = e => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close('skip'); return; }
            if (e.key === 'Tab') {
                const btns = [...box.querySelectorAll('button')];
                e.preventDefault();
                btns[(btns.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus();
                return;
            }
            if (!(box.contains(e.target) && (e.key === 'Enter' || e.key === ' '))) e.stopPropagation();
        };
        document.addEventListener('keydown', key, true);
        box.addEventListener('click', e => {
            const b = e.target.closest('[data-tw]');
            if (b) close(b.dataset.tw);
            else if (e.target === box) close('skip');
        });
        box.querySelector('[data-tw="tour"]').focus();
    });
})();
