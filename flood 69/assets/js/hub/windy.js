/**
 * Camera Hub — แผนที่อากาศ Windy.com (ลม ฝน อุณหภูมิ เมฆ ความกดอากาศ คลื่น) แบบเต็มจอ
 *
 * H.Windy.open({ lat, lng, zoom, overlay })   เปิดที่ตำแหน่งนั้น (ปกติ = ตำแหน่งแผนที่หลักขณะนั้น)
 * H.Windy.close()
 *
 * ใช้ตัวฝัง (embed) ทางการของ Windy ซึ่งไม่ต้องมี API key — โหลด iframe เมื่อผู้ใช้กดเปิดเท่านั้น
 * (เปิดแล้วเบราว์เซอร์ของผู้ใช้จะติดต่อเซิร์ฟเวอร์ของ Windy โดยตรง) · ข้อมูลเป็นผลพยากรณ์ของแบบจำลอง ECMWF ไม่ใช่ค่าที่วัดได้
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;
    const W = H.Windy = {};
    const OVERLAYS = [
        ['wind', 'ลม', 'fa-wind'], ['gust', 'ลมกระโชก', 'fa-tornado'], ['rain', 'ฝน · ฟ้าผ่า', 'fa-cloud-showers-heavy'], ['rainAccu', 'ฝนสะสม', 'fa-droplet'],
        ['temp', 'อุณหภูมิ', 'fa-temperature-half'], ['clouds', 'เมฆ', 'fa-cloud'], ['pressure', 'ความกดอากาศ', 'fa-gauge'], ['waves', 'คลื่น', 'fa-water'],
        ['pm2p5', 'ฝุ่น PM2.5', 'fa-smog']
    ];
    let root = null, state = { lat: 13.75, lng: 100.5, zoom: 6, overlay: 'wind' }, returnFocus = null;

    const src = () => 'https://embed.windy.com/embed.html?type=map&location=coordinates&metricRain=mm&metricTemp=%C2%B0C&metricWind=km%2Fh'
        + `&zoom=${Math.round(state.zoom)}&overlay=${encodeURIComponent(state.overlay)}&product=ecmwf&level=surface`
        + `&lat=${state.lat.toFixed(3)}&lon=${state.lng.toFixed(3)}&detailLat=${state.lat.toFixed(3)}&detailLon=${state.lng.toFixed(3)}&marker=true&message=true`;

    function build() {
        if (root) return;
        root = document.createElement('section');
        root.className = 'windy-view';
        root.hidden = true;
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-labelledby', 'windyTitle');
        root.innerHTML = `<header class="wv-head">
                <div><h2 id="windyTitle">แผนที่อากาศ Windy</h2><p>พยากรณ์จากแบบจำลอง ECMWF · ลากแถบเวลาด้านล่างเพื่อดูล่วงหน้า</p></div>
                <div class="wv-tools" role="group" aria-label="ชั้นข้อมูลอากาศ">${OVERLAYS.map(([k, th, icon]) => `<button type="button" class="btn btn-sm" data-wv="${k}" aria-pressed="false"><i class="fa-solid ${icon}"></i> ${th}</button>`).join('')}</div>
                <button type="button" class="icon-btn" id="windyClose" aria-label="ปิดแผนที่อากาศ"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <iframe class="wv-frame" title="แผนที่อากาศจาก Windy.com" loading="lazy" referrerpolicy="no-referrer" allow="fullscreen"></iframe>
            <p class="wv-credit">ข้อมูลและแผนที่โดย <a href="https://www.windy.com/" target="_blank" rel="noopener noreferrer">Windy.com</a> · เป็นผลพยากรณ์ของแบบจำลอง ไม่ใช่ค่าที่วัดได้ และไม่ใช่ประกาศของกรมอุตุนิยมวิทยา</p>`;
        document.body.appendChild(root);
        root.addEventListener('click', e => {
            if (e.target.closest('#windyClose')) { W.close(); return; }
            const b = e.target.closest('[data-wv]');
            if (b) { state.overlay = b.dataset.wv; render(); }
        });
    }
    function render() {
        root.querySelectorAll('[data-wv]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wv === state.overlay)));
        root.querySelector('.wv-frame').src = src();
    }

    W.isOpen = () => !!root && !root.hidden;
    W.open = (opt = {}) => {
        build();
        state = { ...state, ...opt };
        state.zoom = Math.max(3, Math.min(11, state.zoom || 6));
        returnFocus = document.activeElement;
        root.hidden = false;
        document.body.classList.add('windy-open');
        render();
        root.querySelector('#windyClose').focus();
    };
    W.close = () => {
        if (!W.isOpen()) return false;
        root.hidden = true;
        document.body.classList.remove('windy-open');
        root.querySelector('.wv-frame').removeAttribute('src');   // หยุดการทำงานของ iframe
        if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
        return true;
    };
})();
