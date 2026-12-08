/**
 * Camera Hub — ช่วงเวลาที่แสดง (timeline): ซ่อนเหตุการณ์ที่เก่ากว่าช่วงที่เลือก ลดความรกของแผนที่และรายการ
 *
 * ปุ่ม "🕒 24 ชม." หน้าแถบชุดชั้นข้อมูล → แผงเลือกช่วง (1 ชม. … 7 วัน) พร้อมกราฟแท่งจำนวนเหตุการณ์ตามเวลา
 * ค่าเริ่มต้น 24 ชั่วโมง — เหตุการณ์ที่เก่ากว่านั้นจะเห็นก็ต่อเมื่อผู้ใช้เลือกช่วงที่ยาวขึ้น
 * ตัวกรองอยู่ใน H.Time (core.js); แต่ละโมดูลกรองข้อมูลของตัวเองด้วย H.Time.clip / H.Time.within
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, num, toast, refreshLayerUi, LAYERS } = A;

    // ชั้นข้อมูลที่เป็นเหตุการณ์มีเวลา — เปลี่ยนช่วงแล้ววาดใหม่จากข้อมูลที่โหลดไว้ (ไม่ดึงใหม่)
    const TIMED = ['news', 'crowd', 'traffy', 'roads', 'incidents', 'quakes', 'hexes'];
    const NAMES = { news: 'ข่าว', crowd: 'รายงานประชาชน', traffy: 'เรื่องร้องเรียน', roads: 'ถนนน้ำท่วม', incidents: 'เหตุบนถนน', quakes: 'แผ่นดินไหว' };
    const BARS = 28, SPAN_H = 168;   // กราฟแท่ง 7 วัน แท่งละ 6 ชั่วโมง

    const isOpen = () => !$('timePop').hidden;
    function render() {
        const h = H.Time.hours;
        document.querySelectorAll('#timeStops [data-th]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.th) === h)));
        // กราฟแท่ง: เหตุการณ์ทั้งหมดของชั้นที่เปิดอยู่ (รวมที่ถูกซ่อน) — แท่งในช่วงที่เลือกเป็นสีเข้ม
        const now = Date.now(), step = SPAN_H / BARS * 3600000, bins = new Array(BARS).fill(0);
        let total = 0, shown = 0;
        const per = [];
        for (const key of TIMED) {
            if (!LAYERS[key] || !LAYERS[key].get() || !H.Time.feeds[key]) continue;
            const times = H.Time.feeds[key]().filter(Number.isFinite);
            const inWindow = times.filter(t => now - t <= h * 3600000).length;
            per.push(`${NAMES[key]} ${num(inWindow)}${times.length > inWindow ? ` <small>(ซ่อน ${num(times.length - inWindow)})</small>` : ''}`);
            total += times.length; shown += inWindow;
            for (const t of times) { const i = BARS - 1 - Math.floor((now - t) / step); if (i >= 0 && i < BARS) bins[i]++; }
        }
        const max = Math.max(1, ...bins);
        $('timeBars').innerHTML = bins.map((n, i) => {
            const ageH = (BARS - 1 - i) * SPAN_H / BARS;
            return `<i class="${ageH < h ? 'in' : ''}" style="--h:${Math.round(n / max * 100)}%" title="${num(n)} เหตุการณ์ · ${ageH < 24 ? Math.round(ageH) + ' ชม. ก่อน' : (ageH / 24).toFixed(1) + ' วันก่อน'}"></i>`;
        }).join('');
        $('timeInfo').innerHTML = total
            ? `แสดง <b>${num(shown)}</b> จาก ${num(total)} เหตุการณ์ของชั้นที่เปิดอยู่${total > shown ? ` — ซ่อน ${num(total - shown)} รายการที่เก่ากว่า ${H.Time.label()}` : ''}<br>${per.join(' · ')}`
            : 'เปิดชั้นข้อมูลที่เป็นเหตุการณ์ (ข่าว รายงาน เหตุบนถนน แผ่นดินไหว) เพื่อดูจำนวนตามเวลา';
    }
    function open(on) {
        $('timePop').hidden = !on;
        const chip = $('timeChip');
        if (chip) chip.setAttribute('aria-expanded', String(on));
        if (on) render();
    }
    async function reapply() {
        for (const key of TIMED) if (LAYERS[key] && LAYERS[key].get()) await Promise.resolve(LAYERS[key].set(true)).catch(() => {});
        refreshLayerUi();
        if (isOpen()) render();
    }

    A.onEscape(() => { if (!isOpen()) return false; open(false); return true; });
    A.onInit(() => {
        $('timeStops').innerHTML = H.Time.STOPS.map(h => `<button type="button" class="chip" data-th="${h}" aria-pressed="false">${H.Time.label(h)}</button>`).join('');
        // ปุ่มช่วงเวลาอยู่ในแถบชุดชั้นข้อมูล ซึ่งถูกวาดใหม่บ่อย — จับคลิกที่แถบ
        $('presetBar').addEventListener('click', e => { if (e.target.closest('#timeChip')) { e.stopPropagation(); open(!isOpen()); } });
        $('timeStops').addEventListener('click', e => {
            const b = e.target.closest('[data-th]');
            if (b) H.Time.set(Number(b.dataset.th));
        });
        $('timeClose').addEventListener('click', () => open(false));
        document.addEventListener('click', e => { if (isOpen() && !e.target.closest('#timePop, #timeChip')) open(false); });
        H.on('time:changed', h => {
            toast(`แสดงเหตุการณ์ใน ${H.Time.label(h)} ล่าสุด${h > 24 ? ' (รวมที่เก่ากว่า 24 ชม.)' : ''}`);
            reapply();
        });
    });
})();
