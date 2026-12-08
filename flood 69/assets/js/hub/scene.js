/**
 * Camera Hub — ภาพจำลองระดับน้ำแบบเคลื่อนไหว (SVG ล้วน ไม่ใช้ไลบรารี)
 *
 * H.Scene.street({ cm, source, name })   ถนน: คน จักรยานยนต์ รถเก๋ง และบ้าน ตามสัดส่วนความสูงจริง (1 ซม. = 0.5 หน่วย)
 *                                         น้ำค่อย ๆ ขึ้นจนถึงความลึกที่วัด/แจ้งได้ พร้อมไม้วัดและรถที่ไม่ควรลุย
 * H.Scene.canal({ pct, warnPct, critPct, name, wl, bank })
 *                                         หน้าตัดคลอง: น้ำขึ้นจากท้องคลองถึงระดับปัจจุบันเทียบตลิ่ง (pct 1 = เสมอตลิ่ง เกิน 1 = ล้น)
 *
 * ทั้งสองคืนสตริง HTML · น้ำขึ้นด้วย CSS animation (ดู .sc-* ใน hub.css) — ผู้ใช้ที่ตั้งค่าลดการเคลื่อนไหวจะเห็นระดับสุดท้ายทันที
 * เป็นภาพประกอบให้เห็นขนาดของตัวเลข ไม่ใช่ภาพจากสถานที่จริง
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;
    const S = H.Scene = {};
    const esc = s => H.esc(String(s == null ? '' : s));
    // เกณฑ์ความลึกที่รถไม่ควรลุย (ซม.) — ค่าทั่วไปชุดเดียวกับชั้นรายงานระดับน้ำ
    S.VEHICLES = [['fa-motorcycle', 'จยย.', 15], ['fa-car-side', 'เก๋ง', 20], ['fa-truck-pickup', 'กระบะ', 40], ['fa-truck', 'รถใหญ่', 60]];
    S.bodyLevel = cm => cm <= 0 ? 'แห้ง' : cm <= 15 ? 'ไม่เกินข้อเท้า' : cm <= 30 ? 'ครึ่งแข้ง' : cm <= 50 ? 'ถึงเข่า' : cm <= 90 ? 'ถึงเอว' : cm <= 130 ? 'ถึงอก' : 'เกินอก';

    /** คลื่นหนึ่งชั้น: เส้นโค้งซ้ำทุก 90 หน่วย กว้างเกินฉากสองเท่า เลื่อนไปทางขวาแล้ววนกลับได้ไม่สะดุด */
    const wave = (y, amp, cls, fill) => {
        let d = `M-360 ${y}`;
        for (let x = -360; x < 720; x += 90) d += ` q22.5 ${-amp} 45 0 t45 0`;
        return `<path class="sc-wave ${cls}" d="${d} V${y + 240} H-360 Z" fill="${fill}"/>`;
    };
    const sky = id => `<defs>
            <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1428"/><stop offset="1" stop-color="#17294d"/></linearGradient>
            <clipPath id="${id}c"><rect x="0" y="0" width="360" height="180" rx="10"/></clipPath>
        </defs>
        <rect width="360" height="180" fill="url(#${id}s)"/>
        <circle cx="318" cy="26" r="11" fill="#f1f5f9" opacity="0.9"/><circle cx="313" cy="23" r="11" fill="#0d1a33" opacity="0.55"/>
        <g fill="#e2e8f0" opacity="0.5"><circle cx="40" cy="20" r="0.8"/><circle cx="95" cy="12" r="0.7"/><circle cx="150" cy="26" r="0.8"/><circle cx="210" cy="14" r="0.7"/><circle cx="262" cy="30" r="0.8"/></g>`;
    let uid = 0;

    S.street = ({ cm, source, name }) => {
        const id = 'scn' + (++uid);
        const depth = Math.max(0, Math.min(Number(cm) || 0, 200));
        const rise = depth * 0.5;                // 1 ซม. = 0.5 หน่วย · พื้นถนนอยู่ที่ y = 140
        const ticks = [];
        for (let c = 0; c < 200; c += 20) ticks.push(`<rect x="20" y="${140 - (c + 20) * 0.5}" width="9" height="10" fill="${(c / 20) % 2 ? '#ef4444' : '#f8fafc'}"/>`);
        const blocked = S.VEHICLES.filter(v => depth > v[2]).map(v => v[1]);
        const srcText = source === 'sensor' ? 'ค่าจากเซนเซอร์ถนน' : source === 'crowd' ? 'ค่าที่ประชาชนแจ้ง ยังไม่ตรวจสอบ' : 'ค่าที่รายงาน';
        return `<figure class="scene" data-scene="street">
            <svg viewBox="0 0 360 180" role="img" aria-label="ภาพจำลองน้ำลึก ${depth} เซนติเมตร เทียบกับคน จักรยานยนต์ รถเก๋ง และบ้าน" style="--rise:${rise}px">
                ${sky(id)}
                <g clip-path="url(#${id}c)">
                    <g fill="#0f1d38"><rect x="118" y="62" width="34" height="78"/><rect x="156" y="78" width="26" height="62"/><rect x="232" y="54" width="30" height="86"/><rect x="266" y="84" width="22" height="56"/></g>
                    <rect x="0" y="140" width="360" height="40" fill="#1e293b"/>
                    <rect x="0" y="140" width="360" height="2" fill="#475569"/>
                    <!-- ไม้วัด 0–200 ซม. -->
                    <g>${ticks.join('')}<rect x="20" y="40" width="9" height="100" fill="none" stroke="#0f172a" stroke-width="0.6"/>
                        <g class="sc-num"><text x="33" y="118">50</text><text x="33" y="93">100</text><text x="33" y="68">150</text><text x="33" y="43">200</text></g></g>
                    <!-- คน สูง 170 ซม. -->
                    <g fill="#e2e8f0"><circle cx="66" cy="61.5" r="6.5"/><path d="M57 72 q9 -5 18 0 l2 30 h-5 l-1 -20 h-1 l0 58 h-5 l-1 -34 h-2 l-1 34 h-5 l0 -58 h-1 l-1 20 h-5 z"/></g>
                    <!-- จักรยานยนต์ เบาะสูง ~80 ซม. -->
                    <g><circle cx="110" cy="126" r="14" fill="#0f172a" stroke="#94a3b8" stroke-width="3"/><circle cx="158" cy="126" r="14" fill="#0f172a" stroke="#94a3b8" stroke-width="3"/>
                        <path d="M110 126 L126 100 H148 L158 126 M126 100 L120 88 H132 M146 100 L152 86 L160 84" fill="none" stroke="#f59e0b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
                        <rect x="124" y="94" width="24" height="7" rx="3" fill="#fbbf24"/></g>
                    <!-- รถเก๋ง สูง ~145 ซม. -->
                    <g><path d="M184 124 v-18 q0 -6 6 -7 l16 -3 l14 -24 q3 -4 8 -4 h34 q5 0 8 4 l14 24 l14 3 q6 1 6 7 v18 q0 4 -4 4 h-112 q-4 0 -4 -4 z" fill="#38bdf8"/>
                        <path d="M224 96 l10 -18 h22 v18 z M262 78 h18 l10 18 h-28 z" fill="#0c1a30"/>
                        <circle cx="212" cy="128" r="12" fill="#0f172a" stroke="#cbd5e1" stroke-width="3"/><circle cx="274" cy="128" r="12" fill="#0f172a" stroke="#cbd5e1" stroke-width="3"/></g>
                    <!-- บ้าน ประตูสูง 200 ซม. -->
                    <g><path d="M308 52 l30 -22 l30 22 v88 h-60 z" fill="#334155"/><rect x="320" y="74" width="26" height="66" fill="#78350f"/><circle cx="341" cy="108" r="1.6" fill="#fde68a"/>
                        <rect x="314" y="136" width="38" height="4" fill="#64748b"/></g>
                    <!-- น้ำ -->
                    <g class="sc-water">${wave(140, 3.2, 'sc-wave-b', 'rgba(14,116,144,0.55)')}${wave(141.5, 2.4, 'sc-wave-a', 'rgba(56,189,248,0.5)')}</g>
                    <g class="sc-water sc-mark"><line x1="0" y1="140" x2="360" y2="140" stroke="#e0f2fe" stroke-width="1" stroke-dasharray="5 4" opacity="0.9"/></g>
                </g>
                <g class="sc-water sc-label"><rect x="${depth >= 100 ? 262 : 268}" y="121" width="${depth >= 100 ? 92 : 86}" height="17" rx="8.5" fill="#082f49" stroke="#7dd3fc" stroke-width="1"/>
                    <text x="311" y="133.5" text-anchor="middle">${depth} ซม.</text></g>
            </svg>
            <figcaption>
                <b>น้ำลึก ${depth} ซม. · ${S.bodyLevel(depth)}</b>
                <span class="sc-veh">${S.VEHICLES.map(([icon, th, limit]) => `<span class="${depth > limit ? 'no' : 'ok'}"><i class="fa-solid ${icon}"></i>${th}</span>`).join('')}</span>
                <small>${blocked.length ? esc(blocked.join(' · ')) + ' ไม่ควรลุย' : depth > 0 ? 'รถทุกประเภทยังผ่านได้ตามเกณฑ์ทั่วไป ขับช้า ๆ' : 'ไม่มีน้ำบนถนน'} · ${esc(srcText)}${name ? ' ที่ ' + esc(name) : ''}</small>
            </figcaption>
        </figure>`;
    };

    S.canal = ({ pct, warnPct, critPct, name, river, title }) => {
        const id = 'scn' + (++uid);
        const p = Math.max(0, Math.min(Number(pct) || 0, 1.45));
        const H0 = 82;                            // ท้องคลอง y = 160 · ตลิ่ง y = 78
        const rise = p * H0;
        const line = (v, color, label) => v == null || v <= 0.04 || v >= 1.4 ? '' :
            `<g><line x1="92" y1="${160 - v * H0}" x2="268" y2="${160 - v * H0}" stroke="${color}" stroke-width="1.2" stroke-dasharray="4 3"/><text class="sc-th" x="6" y="${163 - v * H0}" fill="${color}">${label}</text></g>`;
        const over = pct > 1;
        const pctText = Math.round((Number(pct) || 0) * 100);
        return `<figure class="scene" data-scene="canal">
            <svg viewBox="0 0 360 180" role="img" aria-label="ภาพจำลองระดับน้ำคลอง ${pctText} เปอร์เซ็นต์ของความสูงตลิ่ง" style="--rise:${rise}px">
                ${sky(id)}
                <defs><clipPath id="${id}w"><path d="M0 0 H360 V78 H270 L242 160 H118 L90 78 H0 Z"/></clipPath></defs>
                <g clip-path="url(#${id}c)">
                    <!-- บ้านเรือนริมตลิ่ง -->
                    <g fill="#12233f"><rect x="8" y="34" width="26" height="44"/><rect x="38" y="50" width="20" height="28"/><path d="M60 78 v-20 l12 -10 l12 10 v20 z"/>
                        <rect x="282" y="42" width="24" height="36"/><rect x="310" y="26" width="28" height="52"/><path d="M276 78 v-14 l-10 0 z" opacity="0"/></g>
                    <g fill="#fde68a" opacity="0.75"><rect x="14" y="42" width="4" height="5"/><rect x="24" y="54" width="4" height="5"/><rect x="316" y="36" width="4" height="5"/><rect x="326" y="50" width="4" height="5"/><rect x="288" y="52" width="4" height="5"/></g>
                    <!-- หน้าตัดคลอง -->
                    <path d="M0 78 H90 L118 160 H242 L270 78 H360 V180 H0 Z" fill="#3b2f25"/>
                    <path d="M0 78 H90 L118 160 H242 L270 78 H360" fill="none" stroke="#a8a29e" stroke-width="2"/>
                    <g clip-path="url(#${id}w)"><g class="sc-water">${wave(160, 2.6, 'sc-wave-b', 'rgba(14,116,144,0.7)')}${wave(161.5, 2, 'sc-wave-a', 'rgba(56,189,248,0.55)')}</g></g>
                    ${line(1, '#e2e8f0', 'ตลิ่ง')}${line(critPct, '#f87171', 'วิกฤต')}${line(warnPct, '#fbbf24', 'เฝ้าระวัง')}
                </g>
                <g class="sc-label sc-static"><rect x="238" y="8" width="114" height="19" rx="9.5" fill="${over ? '#7f1d1d' : '#082f49'}" stroke="${over ? '#fca5a5' : '#7dd3fc'}" stroke-width="1"/>
                    <text x="295" y="21.5" text-anchor="middle">${over ? 'ล้นตลิ่ง' : pctText + '% ของตลิ่ง'}</text></g>
            </svg>
            <figcaption>
                <b>${esc(title || (over ? 'น้ำสูงกว่าตลิ่ง' : 'น้ำอยู่ที่ ' + pctText + '% ของความสูงตลิ่ง'))}</b>
                <small>${name ? esc(name) + (river ? ' · ' + esc(river) : '') + ' · ' : ''}เทียบจากท้องคลองถึงตลิ่ง ณ จุดวัด ช่วงอื่นของคลองอาจต่างจากนี้</small>
            </figcaption>
        </figure>`;
    };
})();
