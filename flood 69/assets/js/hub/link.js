/**
 * Camera Hub — สถานะของหน้าใน URL (ลิงก์เชื่อมโยง) + ตัวกันหน้าเว็บปิดตัวกะทันหัน
 *
 * H.Link   เก็บสิ่งที่ผู้ใช้กำลังดูไว้ในส่วน # ของ URL เพื่อให้รีโหลด แชร์ หรือกลับมาเปิดแล้วอยู่ที่เดิม
 *            #map=lat,lng,zoom   ตำแหน่งและระดับซูมของแผนที่
 *            &topic=ai|cameras|… หัวข้อที่เปิดอยู่
 *            &cam=<key>          กล้องที่เปิดอยู่
 *            &q=<ชื่อสถานที่>     พื้นที่ที่ AI พาไป (เขต ถนน คลอง …)
 *          H.Link.read()        → { map: {lat, lng, zoom} | null, topic, cam, q }
 *          H.Link.set({ … })    → รวมค่าใหม่เข้ากับของเดิม (null = ลบ) แล้วเขียน URL แบบไม่เพิ่มประวัติ
 *          H.Link.url({ … })    → URL เต็มสำหรับแชร์
 *
 * H.Guard  ถ้ารอบก่อนหน้าแท็บนี้ถูกปิดทั้งที่ยังเปิดใช้งานอยู่ (เบราว์เซอร์บนโทรศัพท์ปิดหน้าเว็บเมื่อหน่วยความจำเต็ม)
 *          H.Guard.crashed = true ในรอบถัดไป — หน้าเว็บจะเปิดชุดชั้นข้อมูลแบบประหยัดเครื่องแทนชุดเต็ม
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;
    const KEYS = ['map', 'topic', 'cam', 'q'];

    const parse = () => {
        const out = {};
        for (const part of location.hash.replace(/^#/, '').split('&')) {
            const i = part.indexOf('=');
            if (i < 1) continue;
            const key = part.slice(0, i);
            if (KEYS.includes(key)) { try { out[key] = decodeURIComponent(part.slice(i + 1)); } catch (e) { /* ข้ามค่าที่ถอดรหัสไม่ได้ */ } }
        }
        return out;
    };
    const build = state => {
        const parts = KEYS.filter(k => state[k] != null && state[k] !== '').map(k => k + '=' + encodeURIComponent(state[k]).replace(/%2C/g, ','));
        return location.pathname + location.search + (parts.length ? '#' + parts.join('&') : '');
    };
    let state = parse(), timer = null;

    H.Link = {
        read() {
            const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/.exec(state.map || '');
            const map = m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 && +m[3] >= 3 && +m[3] <= 20 ? { lat: +m[1], lng: +m[2], zoom: +m[3] } : null;
            return { map, topic: /^\w+$/.test(state.topic || '') ? state.topic : null, cam: state.cam || null, q: state.q ? state.q.slice(0, 120) : null };
        },
        set(patch) {
            for (const [k, v] of Object.entries(patch)) {
                if (v == null || v === '') delete state[k];
                else state[k] = k === 'map' ? `${v.lat.toFixed(4)},${v.lng.toFixed(4)},${Math.round(v.zoom * 2) / 2}` : String(v);
            }
            // เขียนรวบครั้งเดียวหลังหยุดเปลี่ยน (แผนที่ขยับส่งมาถี่) — Safari จำกัดจำนวน replaceState ต่อช่วงเวลา
            clearTimeout(timer);
            timer = setTimeout(() => { try { history.replaceState(null, '', build(state)); } catch (e) { /* โหมดที่ห้ามแก้ประวัติ */ } }, 350);
        },
        url(patch = {}) {
            const next = { ...state };
            for (const [k, v] of Object.entries(patch)) { if (v == null) delete next[k]; else next[k] = String(v); }
            return location.origin + build(next);
        },
        /** อ่านใหม่เมื่อผู้ใช้แก้ # เองหรือกดลิงก์ภายในหน้า */
        refresh() { state = parse(); return H.Link.read(); }
    };

    /* ---- ตัวกันปิดตัวกะทันหัน: ธงใน sessionStorage ยังเป็น "กำลังแสดงอยู่" ตอนโหลดใหม่ = รอบก่อนไม่ได้ปิดเอง ---- */
    const FLAG = 'hub.alive';
    let crashed = false;
    try {
        crashed = sessionStorage.getItem(FLAG) === '1';
        const mark = on => { try { sessionStorage.setItem(FLAG, on ? '1' : '0'); } catch (e) { /* โหมดส่วนตัว */ } };
        mark(document.visibilityState === 'visible');
        document.addEventListener('visibilitychange', () => mark(document.visibilityState === 'visible'));
        window.addEventListener('pagehide', () => mark(false));
    } catch (e) { /* ไม่มี sessionStorage — ไม่ตรวจ */ }
    H.Guard = { crashed };
})();
