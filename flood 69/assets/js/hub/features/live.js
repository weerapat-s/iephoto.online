/**
 * Camera Hub — อัปเดตอัตโนมัติ: ชั้นข้อมูลที่เปิดอยู่ดึงข้อมูลใหม่ตามรอบของต้นทาง
 *
 * ปุ่มนาฬิกาบนแถบบน = ดึงเดี๋ยวนี้
 */
(() => {
    const H = window.Hub;
    const A = H.App;
    const { $, toast, LAYERS, body } = A;

    /* =====================================================================
     * อัปเดตอัตโนมัติ: ชั้นข้อมูลที่เปิดอยู่ดึงใหม่ตามรอบของต้นทาง (หยุดเมื่อแท็บถูกซ่อน)
     * ===================================================================== */
    // วินาทีต่อรอบ — ตั้งตามรอบที่ต้นทางเปลี่ยนจริง ไม่ถี่กว่าแคชฝั่งเซิร์ฟเวอร์
    const LIVE = { sensors: 60, crowd: 60, canals: 60, canallines: 120, roads: 120, gauges: 300, radar: 300, incidents: 120, quakes: 180, temps: 1800, dams: 3600, traffy: 180, tw: 300, news: 180, cyclones: 900, ddpmwater: 300, air: 900, nowcast: 300, events: 300, outages: 900, flights: 20, mekong: 1800, nightlights: 3600, traffic: 120, hexes: 180, fires: 3600, aqregion: 3600, citylife: 120 };
    const liveLast = {};
    let liveStamp = 0, liveBusy = false, liveForcedAt = 0;
    function renderLive() {
        $('liveAge').textContent = liveStamp ? 'อัปเดต ' + new Date(liveStamp).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'อัปเดตอัตโนมัติ';
        $('hubClock').classList.toggle('busy', liveBusy);
    }
    async function liveTick(force = false) {
        if (liveBusy || (document.hidden && !force)) return;
        const now = Date.now();
        const due = Object.keys(LIVE).filter(k => {
            if (!LAYERS[k].get()) { delete liveLast[k]; return false; }
            // เพิ่งเห็นว่าชั้นนี้เปิดอยู่ — ถือว่าโหลดไปเมื่อรอบตรวจก่อนหน้า (15 วิ) แล้วเริ่มนับรอบจากตรงนั้น
            if (liveLast[k] == null && !force) { liveLast[k] = now - 15000; return false; }
            return force || now - liveLast[k] >= LIVE[k] * 1000 - 2000;   // เผื่อ 2 วิ ให้ตัวจับเวลาที่คลาดเล็กน้อย
        });
        const cpy = body.dataset.topic === 'water' && (force || now - (liveLast.cpy || 0) >= 120000);
        if (!due.length && !cpy) return;
        liveBusy = true; renderLive();
        try {
            if (force) H.forgetLive();
            const jobs = due.map(k => { liveLast[k] = now; return Promise.resolve(LAYERS[k].set(true)).catch(() => {}); });
            if (cpy) { liveLast.cpy = now; jobs.push(A.renderCpyCard().catch(() => {})); }
            if (force) jobs.push(H.refreshOwn().catch(() => {}), H.refreshWater().catch(() => {}), Promise.resolve(A.refreshRain()).catch(() => {}));
            await Promise.all(jobs);
            liveStamp = Date.now();
        } finally { liveBusy = false; renderLive(); }
    }
    function liveNow() {
        if (Date.now() - liveForcedAt < 15000) { toast('เพิ่งดึงข้อมูลไปเมื่อสักครู่ — รออีกไม่กี่วินาที'); return; }
        liveForcedAt = Date.now();
        toast('กำลังดึงข้อมูลล่าสุดของชั้นที่เปิดอยู่…');
        liveTick(true);
    }


    A.onInit(() => {
        $('hubClock').addEventListener('click', liveNow);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) liveTick(); });
    });
    // ชั้นข้อมูลที่เปิดอยู่: ตรวจทุก 15 วินาทีว่าถึงรอบดึงใหม่ของชั้นใดบ้าง
    A.onStart(() => { renderLive(); setInterval(liveTick, 15000); });

})();
