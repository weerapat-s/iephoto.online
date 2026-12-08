/**
 * Camera Hub — อนิเมชันฝนตกทับแผนที่ (ใช้ตอนระบบเตือนว่าฝนกำลังตก)
 *
 * H.RainFx.play(level, ms)   เล่นฝนตกความแรง 1–4 เป็นเวลา ms มิลลิวินาที แล้วจางหายเอง
 * H.RainFx.stop()            หยุดทันที
 * H.RainFx.allowed()         false เมื่อผู้ใช้ตั้งค่าระบบให้ลดการเคลื่อนไหว (prefers-reduced-motion)
 *
 * ผ้าใบเดียวเต็มจอ วาดที่ความละเอียด 1 เท่า (ไม่คูณ devicePixelRatio) อยู่เหนือแผนที่แต่ใต้แผงทั้งหมด และไม่รับการแตะ
 * หยุดวาดเมื่อแท็บถูกซ่อน · เครื่องระดับ "light" (โทรศัพท์) ใช้เม็ดฝนน้อยลงและวาด 30 เฟรม/วินาที
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;
    const FX = H.RainFx = {};
    const DROPS = [0, 70, 130, 200, 280];            // จำนวนเม็ดฝนตามความแรง (เต็มจอเดสก์ท็อป)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let canvas = null, ctx = null, drops = [], raf = 0, endAt = 0, level = 0, lastFrame = 0;

    function size() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    function makeDrop(anywhere) {
        const speed = 9 + Math.random() * 7 + level * 2.5;
        return {
            x: Math.random() * (canvas.width + 120) - 60,
            y: anywhere ? Math.random() * canvas.height : -30 - Math.random() * 120,
            len: 10 + Math.random() * 14 + level * 3,
            speed,
            alpha: 0.25 + Math.random() * 0.4
        };
    }
    function frame(now) {
        raf = 0;
        if (!canvas) return;
        const left = endAt - now;
        if (left <= 0) { FX.stop(); return; }
        raf = requestAnimationFrame(frame);
        if (document.hidden) return;
        const light = H.PERF && H.PERF.light;
        if (light && now - lastFrame < 30) return;    // ~30 เฟรม/วินาทีบนโทรศัพท์
        const step = Math.min(3, (now - lastFrame) / 16.7 || 1);
        lastFrame = now;
        const fade = Math.min(1, left / 1200);        // จางออกในช่วง 1.2 วินาทีสุดท้าย
        const slant = 0.18 + level * 0.04;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = level >= 3 ? 1.6 : 1.2;
        ctx.lineCap = 'round';
        for (const d of drops) {
            d.y += d.speed * step;
            d.x -= d.speed * slant * step;
            if (d.y > canvas.height + 20) Object.assign(d, makeDrop(false));
            ctx.strokeStyle = `rgba(186, 220, 255, ${(d.alpha * fade).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x + d.len * slant, d.y - d.len);
            ctx.stroke();
        }
    }

    FX.allowed = () => !reduced.matches;
    FX.active = () => !!canvas;
    FX.play = (lv = 1, ms = 9000) => {
        if (!FX.allowed()) return false;
        level = Math.max(1, Math.min(4, lv | 0));
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.className = 'rain-fx';
            canvas.setAttribute('aria-hidden', 'true');
            document.body.appendChild(canvas);
            ctx = canvas.getContext('2d');
            size();
            window.addEventListener('resize', size);
        }
        const scale = Math.min(1, (canvas.width * canvas.height) / (1440 * 900)) * (H.PERF && H.PERF.light ? 0.7 : 1);
        const count = Math.max(24, Math.round(DROPS[level] * Math.max(0.35, scale)));
        drops = Array.from({ length: count }, () => makeDrop(true));
        endAt = performance.now() + ms;
        lastFrame = performance.now();
        if (!raf) raf = requestAnimationFrame(frame);
        return true;
    };
    FX.stop = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        if (canvas) { window.removeEventListener('resize', size); canvas.remove(); }
        canvas = ctx = null; drops = [];
    };
})();
