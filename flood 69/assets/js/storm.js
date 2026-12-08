/**
 * Pathum Thani Smart Water Level Monitoring System
 * Storm Center — โมดูลติดตามพายุ (พายุหมุนเขตร้อน / กลุ่มเมฆ / สนามลม)
 *
 * 1) Satellite IR Cloud Layer : Himawari-9 AHI Band 13 (Clean Infrared 10.3 µm) ผ่าน NASA GIBS
 *    - ให้ค่า maxNativeZoom = 6 (ต้นทางไม่รองรับซูมลึก) จึงต้องขยายภาพอัตโนมัติ
 *      เพื่อไม่ให้เกิดปัญหา "Zoom Level Not Supported" หรือไทล์ 404
 * 2) Wind Layer : สนามลมกริด (Open-Meteo) เรนเดอร์เป็นอนุภาคลมเคลื่อนที่บน canvas
 *    - รองรับ 2 ระดับ : ลมผิวพื้น 10 ม. และลมชั้นบน 250 hPa (เจ็ตสตรีม / ทางพายุ)
 *    - แตะบนแผนที่เพื่ออ่านความเร็ว + ทิศทางลมของจุดนั้น
 */

const StormLayer = (function() {
    const API_URL = './api/storm.php';

    let map = null;

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // Wind color scales (m/s) — ใช้ทั้งการระบายสีอนุภาคและคำอธิบายสัญลักษณ์
    const WIND_SCALES = {
        '10m': [
            { max: 2,  color: '#a5e9ff', label: '0-7' },
            { max: 4,  color: '#38bdf8', label: '7-14' },
            { max: 6,  color: '#22c55e', label: '14-22' },
            { max: 9,  color: '#eab308', label: '22-32' },
            { max: 13, color: '#f97316', label: '32-47' },
            { max: 18, color: '#ef4444', label: '47-65' },
            { max: Infinity, color: '#a855f7', label: '65+' }
        ],
        '250hPa': [
            { max: 8,  color: '#a5e9ff', label: '0-29' },
            { max: 15, color: '#38bdf8', label: '29-54' },
            { max: 22, color: '#22c55e', label: '54-79' },
            { max: 30, color: '#eab308', label: '79-108' },
            { max: 38, color: '#f97316', label: '108-137' },
            { max: 48, color: '#ef4444', label: '137-173' },
            { max: Infinity, color: '#a855f7', label: '173+' }
        ]
    };

    // ความเร็วการเคลื่อนที่ของอนุภาคลม (พิกเซลต่อวินาที ต่อ 1 m/s)
    const WIND_SPEED_SCALE = { '10m': 3.4, '250hPa': 2.1 };

    const sources = {
        satellite: { key: 'satellite', label: 'ดาวเทียมอินฟราเรด (เมฆ/พายุ)', frames: [], payload: null, loaded: false, loading: false, promise: null, error: null, index: -1 },
        wind10:    { key: 'wind10',    label: 'ลมผิวพื้น 10 ม.',              frames: [], payload: null, loaded: false, loading: false, promise: null, error: null, index: -1 },
        wind250:   { key: 'wind250',   label: 'ลมชั้นบน 250 hPa (เจ็ตสตรีม)', frames: [], payload: null, loaded: false, loading: false, promise: null, error: null, index: -1 },
        cyclones:  { key: 'cyclones',  label: 'เส้นทางพายุหมุนเขตร้อน (GDACS)', frames: [], payload: null, loaded: false, loading: false, promise: null, error: null, index: -1, defaultIndex: -1 }
    };

    let satelliteLayer = null;
    let windCanvas = null;
    let cycloneGroup = null;
    let cycloneParts = null;
    let activeCycloneIdx = 0;
    let builtCycloneIdx = -1;
    let activeSource = null;
    let currentOpacity = 0.88;

    const listeners = { framesReady: [], error: [] };

    /* ---------------------------------------------------------------
     * Wind particle canvas (Leaflet layer)
     * --------------------------------------------------------------- */
    function createWindCanvas(field, level) {
        const WindLayer = L.Layer.extend({
            initialize: function(fieldData, options) {
                L.setOptions(this, options);
                this._field = fieldData || null;
            },

            onAdd: function(mapInstance) {
                this._map = mapInstance;
                const canvas = this._canvas = L.DomUtil.create('canvas', 'storm-wind-canvas');
                canvas.style.position = 'absolute';
                canvas.style.pointerEvents = 'none';
                canvas.style.zIndex = 360;
                canvas.style.opacity = String(currentOpacity);
                canvas.style.display = 'none';
                const targetPane = mapInstance.getPane('weatherOverlayPane') || mapInstance.getPane('overlayPane');
                targetPane.appendChild(canvas);
                this._ctx = canvas.getContext('2d');

                this._onViewChange = this._onViewChange.bind(this);
                this._onClick = this._onClick.bind(this);

                mapInstance.on('moveend zoomend resize', this._onViewChange);
                mapInstance.on('click', this._onClick);

                this._resize();
                this._startLoop();
                return this;
            },

            onRemove: function(mapInstance) {
                this._stopLoop();
                mapInstance.off('moveend zoomend resize', this._onViewChange);
                mapInstance.off('click', this._onClick);
                if (this._canvas && this._canvas.parentNode) {
                    this._canvas.parentNode.removeChild(this._canvas);
                }
                this._canvas = null;
                this._ctx = null;
            },

            setField: function(fieldData) {
                this._field = fieldData || null;
                if (this._map && this._canvas) {
                    this._resize();
                }
            },

            setOpacity: function(value) {
                if (this._canvas) {
                    this._canvas.style.opacity = String(value);
                }
            },

            show: function() {
                if (this._canvas) {
                    this._canvas.style.display = 'block';
                    this._visible = true;
                    this._resetParticles();
                }
            },

            hide: function() {
                if (this._canvas) {
                    this._canvas.style.display = 'none';
                    this._visible = false;
                    this._clear();
                }
            },

            redraw: function() {
                this._onViewChange();
            },

            /* ---- internals ---- */
            _resize: function() {
                if (!this._map || !this._canvas) return;
                const size = this._map.getSize();
                const pr = (window.devicePixelRatio && window.devicePixelRatio > 1) ? Math.min(2, window.devicePixelRatio) : 1;
                this._pr = pr;
                this._w = size.x;
                this._h = size.y;
                this._canvas.width = Math.max(1, Math.round(size.x * pr));
                this._canvas.height = Math.max(1, Math.round(size.y * pr));
                this._canvas.style.width = size.x + 'px';
                this._canvas.style.height = size.y + 'px';
                if (this._ctx) {
                    this._ctx.setTransform(pr, 0, 0, pr, 0, 0);
                }
                this._reposition();
                this._buildGeometry();
                this._resetParticles();
            },

            _reposition: function() {
                if (!this._map || !this._canvas) return;
                const topLeft = this._map.containerPointToLayerPoint([0, 0]);
                L.DomUtil.setPosition(this._canvas, topLeft);
            },

            _onViewChange: function() {
                this._resize();
            },

            _buildGeometry: function() {
                const fieldData = this._field;
                if (!fieldData || !fieldData.grid || !this._map) {
                    this._pts = null;
                    return;
                }
                const g = fieldData.grid;
                const pts = new Float64Array(g.nx * g.ny * 2);
                for (let j = 0; j < g.ny; j++) {
                    const lat = g.la1 + j * g.dy;
                    for (let i = 0; i < g.nx; i++) {
                        const lon = g.lo1 + i * g.dx;
                        const p = this._map.latLngToContainerPoint([lat, lon]);
                        const idx = (j * g.nx + i) * 2;
                        pts[idx] = p.x;
                        pts[idx + 1] = p.y;
                    }
                }
                this._pts = pts;
            },

            _clear: function() {
                if (this._ctx) {
                    this._ctx.clearRect(0, 0, this._w, this._h);
                }
            },

            /**
             * ช่วงกริดที่มองเห็นบนจอ — ปล่อยอนุภาคเฉพาะบริเวณที่ผู้ใช้กำลังดูอยู่
             * (กริดลมมีขนาดใหญ่ระดับประเทศ ถ้าปล่อยทั่วกริดจะเห็นลมน้อยมากเมื่อซูมลึก)
             */
            _computeVisibleRect: function() {
                const g = this._field && this._field.grid;
                if (!g) return { x0: 0, x1: 1, y0: 0, y1: 1 };

                const full = { x0: 0, x1: g.nx - 1, y0: 0, y1: g.ny - 1 };
                const bounds = this._map ? this._map.getBounds() : null;
                if (!bounds) return full;

                const west = bounds.getWest();
                const east = bounds.getEast();
                // ข้ามเส้นแบ่งวัน (ไม่คาดว่าจะเกิดกับประเทศไทย) -> ใช้ทั้งกริด
                if (east <= west) return full;

                const padX = 0.08 * (g.nx - 1);
                const padY = 0.08 * (g.ny - 1);
                const dy = Math.abs(g.dy);

                let x0 = (west - g.lo1) / g.dx - padX;
                let x1 = (east - g.lo1) / g.dx + padX;
                let y0 = (g.la1 - bounds.getNorth()) / dy - padY;
                let y1 = (g.la1 - bounds.getSouth()) / dy + padY;

                // ถ้าจออยู่นอกกริดทั้งหมด ให้กลับไปใช้กริดเต็ม
                if (x1 < 0 || x0 > g.nx - 1 || y1 < 0 || y0 > g.ny - 1) return full;

                x0 = Math.max(0, Math.min(g.nx - 1.001, x0));
                x1 = Math.max(x0 + 0.001, Math.min(g.nx - 1, x1));
                y0 = Math.max(0, Math.min(g.ny - 1.001, y0));
                y1 = Math.max(y0 + 0.001, Math.min(g.ny - 1, y1));

                return { x0: x0, x1: x1, y0: y0, y1: y1 };
            },

            _resetParticles: function() {
                const fieldData = this._field;
                if (!fieldData || !fieldData.grid || !this._ctx) return;

                this._rect = this._computeVisibleRect();

                const area = Math.max(1, this._w * this._h);
                const wanted = Math.round(area / 1400);
                const count = Math.max(90, Math.min(this.options.maxParticles, wanted));
                const particles = new Array(count);
                for (let i = 0; i < count; i++) {
                    particles[i] = this._spawn({});
                }
                this._particles = particles;
                this._clear();
            },

            _spawn: function(p) {
                const g = this._field.grid;
                // กันกรณีไม่รู้ขนาดกริด (ยังโหลดไม่เสร็จ)
                if (!g) return p;

                const rect = this._rect || { x0: 0, x1: g.nx - 1, y0: 0, y1: g.ny - 1 };
                p.x = rect.x0 + Math.random() * (rect.x1 - rect.x0);
                p.y = rect.y0 + Math.random() * (rect.y1 - rect.y0);
                p.age = Math.floor(Math.random() * this.options.particleAge);
                return p;
            },

            _sampleUV: function(fx, fy) {
                const f = this._field;
                const nx = f.grid.nx;
                const ny = f.grid.ny;
                const i0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
                const j0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
                const i1 = i0 + 1;
                const j1 = j0 + 1;
                const tx = Math.max(0, Math.min(1, fx - i0));
                const ty = Math.max(0, Math.min(1, fy - j0));
                const u = f.u, v = f.v;
                const u00 = u[j0 * nx + i0], u10 = u[j0 * nx + i1], u01 = u[j1 * nx + i0], u11 = u[j1 * nx + i1];
                const v00 = v[j0 * nx + i0], v10 = v[j0 * nx + i1], v01 = v[j1 * nx + i0], v11 = v[j1 * nx + i1];
                const top = { i: u00 + (u10 - u00) * tx, j: v00 + (v10 - v00) * tx };
                const bottom = { i: u01 + (u11 - u01) * tx, j: v01 + (v11 - v01) * tx };
                return {
                    u: top.i + (bottom.i - top.i) * ty,
                    v: top.j + (bottom.j - top.j) * ty
                };
            },

            _project: function(fx, fy) {
                const g = this._field.grid;
                const nx = g.nx;
                const i0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
                const j0 = Math.max(0, Math.min(g.ny - 2, Math.floor(fy)));
                const i1 = i0 + 1;
                const j1 = j0 + 1;
                const tx = Math.max(0, Math.min(1, fx - i0));
                const ty = Math.max(0, Math.min(1, fy - j0));
                const pts = this._pts;
                if (!pts) return { x: 0, y: 0 };
                const a = (j0 * nx + i0) * 2, b = (j0 * nx + i1) * 2, c = (j1 * nx + i0) * 2, d = (j1 * nx + i1) * 2;
                const xTop = pts[a] + (pts[b] - pts[a]) * tx;
                const yTop = pts[a + 1] + (pts[b + 1] - pts[a + 1]) * tx;
                const xBottom = pts[c] + (pts[d] - pts[c]) * tx;
                const yBottom = pts[c + 1] + (pts[d + 1] - pts[c + 1]) * tx;
                return {
                    x: xTop + (xBottom - xTop) * ty,
                    y: yTop + (yBottom - yTop) * ty
                };
            },

            _cellPixels: function(fx, fy) {
                const g = this._field.grid;
                const pts = this._pts;
                if (!pts) return { w: 20, h: 20 };
                const i = Math.max(0, Math.min(g.nx - 2, Math.round(fx)));
                const j = Math.max(0, Math.min(g.ny - 2, Math.round(fy)));
                const a = (j * g.nx + i) * 2;
                const b = (j * g.nx + i + 1) * 2;
                const c = ((j + 1) * g.nx + i) * 2;
                return {
                    w: Math.max(6, Math.abs(pts[b] - pts[a])),
                    h: Math.max(6, Math.abs(pts[c + 1] - pts[a + 1]))
                };
            },

            _colorFor: function(speed) {
                const scale = WIND_SCALES[this.options.level] || WIND_SCALES['10m'];
                for (let i = 0; i < scale.length; i++) {
                    if (speed <= scale[i].max) return scale[i].color;
                }
                return scale[scale.length - 1].color;
            },

            _startLoop: function() {
                if (this._raf) return;
                this._lastTs = 0;
                const loop = (ts) => {
                    this._raf = requestAnimationFrame(loop);
                    if (!this._lastTs) this._lastTs = ts;
                    const dt = Math.min(0.06, Math.max(0.001, (ts - this._lastTs) / 1000));
                    this._lastTs = ts;
                    this._step(dt);
                };
                this._raf = requestAnimationFrame(loop);
            },

            _stopLoop: function() {
                if (this._raf) {
                    cancelAnimationFrame(this._raf);
                    this._raf = null;
                }
            },

            _step: function(dt) {
                if (!this._visible || !this._field || !this._ctx || !this._pts || !this._particles) return;

                const ctx = this._ctx;
                // ออกแบบให้หางลมค่อย ๆ จางหายบนพื้นหลังโปร่งใส
                ctx.globalCompositeOperation = 'destination-in';
                ctx.fillStyle = 'rgba(0, 0, 0, ' + this.options.fade + ')';
                ctx.fillRect(0, 0, this._w, this._h);
                ctx.globalCompositeOperation = 'source-over';
                ctx.lineWidth = this.options.lineWidth;
                ctx.lineCap = 'round';

                const g = this._field.grid;
                const rect = this._rect || { x0: 0, x1: g.nx - 1.001, y0: 0, y1: g.ny - 1.001 };
                const speedScale = this.options.speedScale;
                const particles = this._particles;

                for (let k = 0; k < particles.length; k++) {
                    const p = particles[k];
                    if (p.age > this.options.particleAge ||
                        p.x < rect.x0 || p.x > rect.x1 || p.y < rect.y0 || p.y > rect.y1 ||
                        p.x < 0 || p.x > g.nx - 1.001 || p.y < 0 || p.y > g.ny - 1.001) {
                        this._spawn(p);
                        continue;
                    }

                    const uv = this._sampleUV(p.x, p.y);
                    const cell = this._cellPixels(p.x, p.y);
                    const stepX = (uv.u * speedScale * dt) / cell.w;
                    const stepY = -(uv.v * speedScale * dt) / cell.h;

                    const fromX = p.x, fromY = p.y;
                    const toX = fromX + stepX;
                    const toY = fromY + stepY;

                    if (toX < rect.x0 || toX > rect.x1 || toY < rect.y0 || toY > rect.y1 ||
                        toX < 0 || toX > g.nx - 1.001 || toY < 0 || toY > g.ny - 1.001) {
                        this._spawn(p);
                        continue;
                    }

                    const from = this._project(fromX, fromY);
                    const to = this._project(toX, toY);

                    // ข้ามเส้นที่ตัดขอบหน้าจอ เพื่อไม่ให้เกิดเส้นลากยาวผิดตำแหน่ง
                    if (Math.abs(to.x - from.x) < this._w * 0.5 && Math.abs(to.y - from.y) < this._h * 0.5) {
                        ctx.strokeStyle = this._colorFor(Math.sqrt(uv.u * uv.u + uv.v * uv.v));
                        ctx.beginPath();
                        ctx.moveTo(from.x, from.y);
                        ctx.lineTo(to.x, to.y);
                        ctx.stroke();
                    }

                    p.x = toX;
                    p.y = toY;
                    p.age++;
                }
            },

            _onClick: function(e) {
                if (!this._visible || !this._field) return;
                const g = this._field.grid;
                const fy = (g.la1 - e.latlng.lat) / Math.abs(g.dy);
                const fx = (e.latlng.lng - g.lo1) / g.dx;
                if (fx < 0 || fy < 0 || fx > g.nx - 1 || fy > g.ny - 1) return;

                const uv = this._sampleUV(fx, fy);
                const speedKmh = Math.sqrt(uv.u * uv.u + uv.v * uv.v) * 3.6;
                const dirFrom = (Math.atan2(-uv.u, -uv.v) * 180 / Math.PI + 360) % 360;
                const dirTo = (dirFrom + 180) % 360;

                const dirs = ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'];
                const idx = Math.round(dirFrom / 45) % 8;

                L.popup({
                    className: 'glass-leaflet-popup',
                    maxWidth: 260,
                    closeButton: true
                }).setLatLng(e.latlng).setContent(`
                    <div class="map-popup-card">
                        <div class="popup-header" style="background: linear-gradient(135deg, rgba(56, 189, 248, 0.35), rgba(14, 165, 233, 0.2));">
                            <i class="fa-solid fa-wind" style="color: #7dd3fc;"></i>
                            <div>
                                <h4 style="margin:0; font-size:13px; font-weight:700; color:#fff;">ลม ${escapeHtml(this.options.levelLabel || '')}</h4>
                                <span style="font-size:11px; color:#bae6fd;">${this.options.frameLabel || ''}</span>
                            </div>
                        </div>
                        <div class="popup-body" style="padding:10px;">
                            <div class="popup-metric-main" style="margin-bottom:6px;">
                                <span class="m-label">ความเร็วลม:</span>
                                <strong class="m-val" style="color:#7dd3fc; font-size:19px;">${speedKmh.toFixed(1)} กม./ชม.</strong>
                            </div>
                            <div class="popup-meta-grid" style="font-size:11px;">
                                <div>พัดจากทิศ: <strong>${dirs[idx]} (${dirFrom.toFixed(0)}°)</strong></div>
                                <div>พัดไปทาง: <strong>${dirTo.toFixed(0)}°</strong></div>
                            </div>
                        </div>
                    </div>
                `).openOn(this._map);
            }
        });

        return new WindLayer(field, {
            level: level,
            levelLabel: level === '250hPa' ? 'ชั้นบน 250 hPa' : 'ผิวพื้น 10 ม.',
            frameLabel: '',
            maxParticles: 900,
            particleAge: 110,
            fade: 0.94,
            lineWidth: 1.3,
            speedScale: WIND_SPEED_SCALE[level] || 3
        });
    }

    /* ---------------------------------------------------------------
     * Cyclone storm track (GDACS): track + forecast + uncertainty cone
     * --------------------------------------------------------------- */
    function currentCyclone() {
        const payload = getPayload('cyclones');
        if (!payload || !Array.isArray(payload.storms) || !payload.storms.length) return null;
        const idx = Math.max(0, Math.min(activeCycloneIdx, payload.storms.length - 1));
        return payload.storms[idx] || null;
    }

    /**
     * รวมจุดเส้นทาง (อดีต + พยากรณ์) ของพายุ 1 ลูก เป็น "เฟรม" เรียงตามเวลา
     * เพื่อให้แถบเวลา/ปุ่มเล่น เดินตามเส้นทางพายุได้เหมือนเรดาร์
     */
    function stormTrackFrames(storm) {
        if (!storm) return [];
        const nowSec = Math.floor(Date.now() / 1000);

        const pastPoints = (storm.trackPast || [])
            .filter((p) => p && isFinite(p.lat) && isFinite(p.lng))
            .map((p) => ({
                lat: Number(p.lat),
                lng: Number(p.lng),
                time: Number(p.time) || nowSec,
                timeTh: p.timeTh || '',
                distanceKm: Number(p.distanceKm) || 0,
                isForecast: false
            }));

        const forecastPoints = (storm.trackForecast || [])
            .filter((p) => p && isFinite(p.lat) && isFinite(p.lng))
            .map((p) => ({
                lat: Number(p.lat),
                lng: Number(p.lng),
                time: Number(p.time) || (nowSec + 3600),
                timeTh: p.timeTh || '',
                distanceKm: Number(p.distanceKm) || 0,
                isForecast: true
            }));

        // If no past points, but current position is known, use current as base
        if (!pastPoints.length && storm.current && isFinite(storm.current.lat) && isFinite(storm.current.lng)) {
            pastPoints.push({
                lat: Number(storm.current.lat),
                lng: Number(storm.current.lng),
                time: Number(storm.current.time) || nowSec,
                timeTh: 'ปัจจุบัน',
                distanceKm: Number(storm.current.distanceKm) || 0,
                isForecast: false
            });
        }

        const points = pastPoints.concat(forecastPoints);
        points.sort((a, b) => a.time - b.time);

        const unique = [];
        points.forEach((p) => {
            const last = unique[unique.length - 1];
            if (last && Math.abs(last.lat - p.lat) < 0.0001 && Math.abs(last.lng - p.lng) < 0.0001 && last.time === p.time) {
                // Skip duplicate
            } else {
                unique.push(p);
            }
        });
        return unique;
    }

    /**
     * เฟรมเริ่มต้นที่ควรแสดง: จุดที่ใกล้เวลาปัจจุบันที่สุด
     */
    function defaultIndexForFrames(frames) {
        if (!frames.length) return -1;
        const nowSec = Math.floor(Date.now() / 1000);
        let best = 0;
        for (let i = 0; i < frames.length; i++) {
            if (!frames[i].isForecast) best = i;
        }
        return best;
    }

    function framesForPayload(key, payload) {
        if (key === 'cyclones') {
            const storm = currentCyclone();
            sources.cyclones.defaultIndex = -1;
            const frames = stormTrackFrames(storm);
            sources.cyclones.defaultIndex = defaultIndexForFrames(frames);
            return frames;
        }
        return Array.isArray(payload.frames) ? payload.frames : [];
    }

    /**
     * เลือกพายุ 1 ลูกเพื่อแสดงบนแผนที่ (และเลื่อนแผนที่ไปที่เส้นทางนั้น)
     */
    function selectCyclone(idx, options) {
        const payload = getPayload('cyclones');
        if (!payload || !Array.isArray(payload.storms) || !payload.storms[idx]) return false;

        activeCycloneIdx = idx;
        builtCycloneIdx = -1;
        const storm = payload.storms[idx];
        sources.cyclones.frames = stormTrackFrames(storm);
        sources.cyclones.defaultIndex = defaultIndexForFrames(sources.cyclones.frames);
        sources.cyclones.index = -1;

        if (map && !(options && options.noFly)) {
            // Determine best bounds
            let targetBounds = null;
            if (Array.isArray(storm.bounds) && storm.bounds.length >= 2) {
                targetBounds = L.latLngBounds(storm.bounds);
            } else if (sources.cyclones.frames.length) {
                targetBounds = L.latLngBounds(sources.cyclones.frames.map(f => [f.lat, f.lng]));
            }

            if (targetBounds && targetBounds.isValid()) {
                try {
                    map.flyToBounds(targetBounds.pad(0.35), {
                        maxZoom: 7,
                        duration: 0.8,
                        paddingTopLeft: [12, 12],
                        paddingBottomRight: [12, overlayBottomPadding()]
                    });
                } catch (err) {}
            }
        }

        renderCyclonePanel();

        // แจ้งเตือนผู้ควบคุมภายนอกว่าเฟรมเปลี่ยนไปแล้ว
        const currentFrameIndex = sources.cyclones.defaultIndex >= 0 ? sources.cyclones.defaultIndex : 0;
        listeners.framesReady.forEach((cb) => {
            try { cb('cyclones', sources.cyclones.frames, payload); } catch (err) {}
        });

        // สร้างและแสดงเส้นทางทันที
        showCyclones(currentFrameIndex);
        return true;
    }

    /**
     * วาดเส้นทางพายุ + กรวยความไม่แน่นอน + จุดพยากรณ์
     */
    function buildCycloneLayers(storm) {
        if (cycloneGroup && map && map.hasLayer(cycloneGroup)) {
            map.removeLayer(cycloneGroup);
        }
        cycloneGroup = L.layerGroup();
        cycloneParts = null;

        const color = storm.color || '#38bdf8';
        const fcColor = storm.alertColor || color || '#fbbf24';

        // 1) กรวยความไม่แน่นอนของเส้นทางพยากรณ์ (Uncertainty Cone)
        (storm.cone || []).forEach((ring) => {
            if (!Array.isArray(ring) || ring.length < 3) return;
            const coneLatLngs = ring.map((p) => [Number(p[1]), Number(p[0])]).filter(pt => isFinite(pt[0]) && isFinite(pt[1]));
            if (coneLatLngs.length < 3) return;

            L.polygon(coneLatLngs, {
                className: 'storm-cyclone-cone',
                color: storm.alertColor || '#f59e0b',
                weight: 2,
                opacity: 0.85,
                dashArray: '6 6',
                fillColor: storm.alertColor || '#f59e0b',
                fillOpacity: 0.18,
                interactive: false
            }).addTo(cycloneGroup);
        });

        const frames = stormTrackFrames(storm);
        sources.cyclones.frames = frames;

        if (!frames.length) {
            if (storm.current && isFinite(storm.current.lat) && isFinite(storm.current.lng)) {
                cycloneGroup.addLayer(L.marker([storm.current.lat, storm.current.lng], {
                    icon: cycloneCenterIcon(storm),
                    zIndexOffset: 950
                }).bindPopup(cyclonePopupHtml(storm, storm.current, null), { className: 'glass-leaflet-popup', maxWidth: 300 }));
            }
            cycloneGroup.addTo(map);
            return;
        }

        const pastFrames = frames.filter((f) => !f.isForecast);
        const fcFrames = frames.filter((f) => f.isForecast);

        // 2.1) เส้นทางที่ผ่านมา (Past Track) — เส้นทึบ high-contrast พร้อมขอบมืด
        if (pastFrames.length >= 2) {
            const pastLatLngs = pastFrames.map((f) => [f.lat, f.lng]);
            // Casing
            L.polyline(pastLatLngs, {
                color: '#020617',
                weight: 6,
                opacity: 0.9,
                interactive: false
            }).addTo(cycloneGroup);
            // Solid Track Line
            L.polyline(pastLatLngs, {
                className: 'storm-cyclone-track-past',
                color: '#e2e8f0',
                weight: 3.5,
                opacity: 0.95,
                interactive: false
            }).addTo(cycloneGroup);
        }

        // 2.2) เส้นทางพยากรณ์ล่วงหน้า (Forecast Track) — เส้นประนีออนชัดเจน เชื่อมจากจุดปัจจุบัน
        if (fcFrames.length >= 1) {
            const anchorPoint = pastFrames.length ? pastFrames[pastFrames.length - 1] : (storm.current || fcFrames[0]);
            const fcLatLngs = [[anchorPoint.lat, anchorPoint.lng]].concat(fcFrames.map((f) => [f.lat, f.lng]));

            // Dark casing for strong contrast
            L.polyline(fcLatLngs, {
                color: '#000000',
                weight: 7,
                opacity: 0.95,
                interactive: false
            }).addTo(cycloneGroup);

            // Bold glowing dashed forecast line
            L.polyline(fcLatLngs, {
                className: 'storm-cyclone-track-fc',
                color: fcColor,
                weight: 4.5,
                opacity: 1,
                dashArray: '8 7',
                interactive: false
            }).addTo(cycloneGroup);
        }

        // 3) จุดเวลาแต่ละช่วง (Waypoints with Tooltips)
        const dots = frames.map((f, i) => {
            const isFc = f.isForecast;
            const dotColor = isFc ? fcColor : '#cbd5e1';

            const marker = L.circleMarker([f.lat, f.lng], {
                className: 'storm-cyclone-dot ' + (isFc ? 'storm-dot-forecast' : 'storm-dot-past'),
                radius: isFc ? 5 : 4,
                color: isFc ? '#ffffff' : '#0f172a',
                weight: isFc ? 2 : 1.5,
                fillColor: dotColor,
                fillOpacity: 1
            });

            const tipHtml = `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 11px; line-height: 1.4;">
                    <div style="font-weight: 700; color: ${isFc ? '#fbbf24' : '#38bdf8'}; font-size: 12px; margin-bottom: 2px;">
                        ${isFc ? '<i class=\"fa-solid fa-clock-rotate-left\"></i> เส้นทางพยากรณ์' : '<i class=\"fa-solid fa-circle-check\"></i> ตำแหน่งที่ผ่านมา'}
                    </div>
                    <div>เวลา: <strong>${escapeHtml(f.timeTh || '--')} น.</strong></div>
                    <div>ระยะห่างจากไทย: <strong>${Math.round(f.distanceKm).toLocaleString()} กม.</strong></div>
                </div>
            `;

            marker.bindTooltip(tipHtml, {
                className: 'storm-cyclone-tip',
                direction: 'top',
                offset: [0, -8]
            }).addTo(cycloneGroup);

            return marker;
        });

        // 4) เส้นทางที่ "เดินไปแล้ว" ในแอนิเมชัน (Lead Line)
        const leadLine = L.polyline([[frames[0].lat, frames[0].lng]], {
            className: 'storm-cyclone-lead',
            color: '#38bdf8',
            weight: 3.5,
            opacity: 0.9,
            interactive: false
        }).addTo(cycloneGroup);

        // 5) Cyclone Center Marker
        const defaultCenterFrame = pastFrames.length ? pastFrames[pastFrames.length - 1] : frames[0];
        const center = L.marker([defaultCenterFrame.lat, defaultCenterFrame.lng], {
            icon: cycloneCenterIcon(storm),
            zIndexOffset: 950
        }).bindPopup(cyclonePopupHtml(storm, defaultCenterFrame, null), {
            className: 'glass-leaflet-popup',
            maxWidth: 300
        }).addTo(cycloneGroup);

        cycloneParts = {
            leadLine: leadLine,
            center: center,
            dots: dots,
            pastFrames: pastFrames,
            fcFrames: fcFrames
        };
        builtCycloneIdx = activeCycloneIdx;
        cycloneGroup.addTo(map);
    }

    /**
     * ระยะเว้นด้านล่างของแผนที่เมื่อกางแผง
     * เพื่อให้เส้นทางพายุอยู่ในพื้นที่ที่ยังมองเห็น (มือถือแผงกินพื้นที่ครึ่งจอ)
     */
    function overlayBottomPadding() {
        const overlay = document.getElementById('rainViewerPlayerOverlay');
        if (!overlay || !map) return 12;
        if (window.innerWidth > 900) return 12;
        const container = map.getContainer();
        const maxPad = container.clientHeight * 0.45;
        return Math.round(Math.min(overlay.getBoundingClientRect().height + 12, maxPad));
    }

    /**
     * ชื่อระดับพายุแบบสั้น (ใช้บนจอเล็กที่พื้นที่จำกัด)
     */
    function shortCategory(windKmh) {
        const w = Number(windKmh) || 0;
        if (w >= 185) return 'ซุปเปอร์';
        if (w >= 118) return 'ไต้ฝุ่น';
        if (w >= 89) return 'โซนร้อนแรง';
        if (w >= 63) return 'โซนร้อน';
        return 'ดีเปรสชัน';
    }

    function cycloneCenterIcon(storm) {
        const color = storm.color || '#38bdf8';
        return L.divIcon({
            className: 'storm-cyclone-center-wrap',
            html: `<span class="storm-cyclone-center" style="--storm-color:${color}">
                       <i class="fa-solid fa-hurricane"></i>
                   </span>`,
            iconSize: [34, 34],
            iconAnchor: [17, 17]
        });
    }

    function cyclonePopupHtml(storm, frame, index) {
        const dist = frame.distanceKm || (frame.distanceKm === 0 ? 0 : null);
        return `
            <div class="map-popup-card">
                <div class="popup-header" style="background: linear-gradient(135deg, ${storm.color}55, rgba(15, 23, 42, 0.35));">
                    <i class="fa-solid fa-hurricane" style="color:${storm.color};"></i>
                    <div>
                        <h4 style="margin:0; font-size:13px; font-weight:700; color:#fff;">พายุ ${escapeHtml(storm.name)}</h4>
                        <span style="font-size:11px; color:#cbd5e1;">${escapeHtml(storm.categoryTh)} · ลม ${storm.windKmh} กม./ชม.</span>
                    </div>
                </div>
                <div class="popup-body" style="padding:10px;">
                    <div class="popup-meta-grid" style="font-size:11px;">
                        <div>เวลา: <strong>${escapeHtml(frame.timeTh || '-')} น.${frame.isForecast ? ' (พยากรณ์)' : ''}</strong></div>
                        <div>ห่างจากไทย: <strong>${dist === null ? '-' : Math.round(dist) + ' กม.'}</strong></div>
                        <div>ระดับเตือนภัย: <strong style="color:${storm.alertColor}">${escapeHtml(storm.alertTh)}</strong></div>
                        ${storm.closest ? `<div>ใกล้สุด: <strong>${storm.closest.km} กม. (${escapeHtml(storm.closest.timeTh)} น.)</strong></div>` : ''}
                        ${storm.reportUrl ? `<div><a href="${escapeHtml(storm.reportUrl)}" target="_blank" rel="noopener">รายงานฉบับเต็ม (GDACS)</a></div>` : ''}
                    </div>
                </div>
            </div>
        `;
    }

    function showCyclones(index) {
        const storm = currentCyclone();
        if (!storm) return;

        if (!cycloneGroup || builtCycloneIdx !== activeCycloneIdx) {
            buildCycloneLayers(storm);
        } else if (!map.hasLayer(cycloneGroup)) {
            cycloneGroup.addTo(map);
        }

        const frames = sources.cyclones.frames || [];
        if (!frames.length || !cycloneParts) return;

        const i = Math.max(0, Math.min(index, frames.length - 1));
        const frame = frames[i];

        // ไฮไลต์เส้นทางที่เดินไปแล้วในแอนิเมชัน
        if (cycloneParts.leadLine && i >= 1) {
            cycloneParts.leadLine.setLatLngs(frames.slice(0, i + 1).map((f) => [f.lat, f.lng]));
        }

        if (cycloneParts.center) {
            cycloneParts.center.setLatLng([frame.lat, frame.lng]);
            cycloneParts.center.setPopupContent(cyclonePopupHtml(storm, frame, i));
        }

        // ไฮไลต์จุดตามไทม์ไลน์
        if (cycloneParts.dots) {
            cycloneParts.dots.forEach((dot, di) => {
                if (di === i) {
                    dot.setStyle({ radius: 7, weight: 3, opacity: 1, fillOpacity: 1 });
                } else {
                    const isFc = frames[di] && frames[di].isForecast;
                    dot.setStyle({
                        radius: isFc ? 5 : 4,
                        weight: isFc ? 2 : 1.5,
                        opacity: di <= i ? 1 : 0.7,
                        fillOpacity: di <= i ? 1 : 0.65
                    });
                }
            });
        }

        sources.cyclones.index = i;
    }

    /* ---------------------------------------------------------------
     * แผงรายชื่อพายุ (แปะใน index.php)
     * --------------------------------------------------------------- */
    function renderCycloneAlert() {
        const chip = document.getElementById('rvCycloneAlert');
        if (!chip) return;
        const payload = getPayload('cyclones');
        const storms = (payload && payload.storms) || [];
        const near = (payload && payload.nearThailand) || [];

        if (near.length) {
            const s = near[0];
            const km = s.closest ? s.closest.km : s.distanceKm;
            const hours = s.closest ? s.closest.hoursFromNow : 0;
            chip.innerHTML = `<i class="fa-solid fa-hurricane"></i> พายุ ${escapeHtml(s.name)} ใกล้ไทย ${km} กม.${hours > 0 ? ` (อีก ~${Math.max(1, hours)} ชม.)` : ''} · แตะดูเส้นทาง`;
            chip.className = 'rv-storm-chip rv-storm-chip-alert';
            chip.style.display = 'inline-flex';
            chip.dataset.stormIdx = String(storms.indexOf(s));
        } else if (storms.length) {
            chip.innerHTML = `<i class="fa-solid fa-hurricane"></i> พายุในระบบ ${storms.length} ลูก · ไม่มีลูกที่ใกล้ไทย · แตะดูเส้นทาง`;
            chip.className = 'rv-storm-chip';
            chip.style.display = 'inline-flex';
            chip.dataset.stormIdx = '0';
        } else {
            chip.style.display = 'none';
        }
    }

    function renderCyclonePanel() {
        const panel = document.getElementById('rvCyclonePanel');
        if (!panel) return;
        const payload = getPayload('cyclones');

        renderCycloneAlert();

        if (!payload) {
            panel.style.display = activeSource === 'cyclones' ? '' : 'none';
            return;
        }

        const storms = payload.storms || [];
        const list = panel.querySelector('#rvCycloneList');
        const detail = panel.querySelector('#rvCycloneDetail');
        const summary = panel.querySelector('#rvCycloneSummary');

        if (summary) summary.textContent = payload.summary || '';

        if (list) {
            if (!storms.length) {
                list.innerHTML = '<div class="rv-cyclone-empty"><i class="fa-solid fa-circle-check"></i> ขณะนี้ไม่มีการแจ้งเตือนพายุหมุนเขตร้อนในระบบ GDACS</div>';
            } else {
                list.innerHTML = storms.map((s, i) => {
                    const km = s.closest ? s.closest.km : s.distanceKm;
                    const active = i === activeCycloneIdx ? ' active' : '';
                    return `<button type="button" class="rv-cyclone-item${active}" data-storm-idx="${i}" style="--storm-color:${s.color}">
                        <span class="rv-cyclone-dot" style="background:${s.color}"></span>
                        <span class="rv-cyclone-name">${escapeHtml(s.name)}</span>
                        <span class="rv-cyclone-cat">${escapeHtml(s.categoryTh)}</span>
                        <span class="rv-cyclone-cat-short">${escapeHtml(shortCategory(s.windKmh))}</span>
                        <span class="rv-cyclone-wind">${s.windKmh} กม./ชม.</span>
                        <span class="rv-cyclone-dist">${km === null || km === undefined ? '-' : Math.round(km).toLocaleString('en-US') + ' กม.'}</span>
                    </button>`;
                }).join('');
            }
        }

        const storm = storms[activeCycloneIdx];
        if (detail && storm) {
            const frames = sources.cyclones.frames || [];
            const hoursAhead = storm.closest && storm.closest.time
                ? Math.round((storm.closest.time - Date.now() / 1000) / 3600)
                : 0;
            detail.innerHTML = `
                <div class="rv-cyclone-detail-row">
                    <span class="rv-cyclone-alert" style="--storm-color:${storm.alertColor}">${escapeHtml(storm.alertTh)}</span>
                    <span>ลมแรงสุด ${storm.windKmh} กม./ชม.</span>
                    <span>${frames.length} จุดเวลาในเส้นทาง</span>
                </div>
                <div class="rv-cyclone-detail-row rv-cyclone-detail-soft">
                    ${storm.closest ? `<span><i class="fa-solid fa-location-dot"></i> ใกล้ไทยที่สุด ${storm.closest.km.toLocaleString('en-US')} กม. ${hoursAhead > 0 ? `(อีก ~${Math.max(1, hoursAhead)} ชม. · ${escapeHtml(storm.closest.timeTh)} น.)` : `(${escapeHtml(storm.closest.timeTh)} น.)`}</span>` : ''}
                    ${storm.reportUrl ? `<a href="${escapeHtml(storm.reportUrl)}" target="_blank" rel="noopener">รายงาน GDACS <i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ''}
                </div>
            `;
        } else if (detail) {
            detail.innerHTML = '';
        }

        panel.style.display = activeSource === 'cyclones' ? '' : 'none';
    }

    function bindCyclonePanel() {
        const chip = document.getElementById('rvCycloneAlert');
        if (chip && !chip.dataset.bound) {
            chip.dataset.bound = '1';
            chip.addEventListener('click', () => {
                const idx = parseInt(chip.dataset.stormIdx || '0', 10);
                if (isFinite(idx)) activeCycloneIdx = idx;
                notifyModeRequest('cyclones');
            });
        }

        const panel = document.getElementById('rvCyclonePanel');
        if (!panel || panel.dataset.bound) return;
        panel.dataset.bound = '1';
        panel.addEventListener('click', (ev) => {
            const item = ev.target.closest('.rv-cyclone-item');
            if (!item) return;
            const idx = parseInt(item.getAttribute('data-storm-idx') || '0', 10);
            if (!isFinite(idx)) return;
            selectCyclone(idx);
            notifyModeRequest('cyclones');
        });
    }

    /**
     * ขอให้ผู้ควบคุมแผนที่สลับโหมด (waterwatch-map.js รับฟัง event นี้)
     */
    function notifyModeRequest(mode) {
        try {
            window.dispatchEvent(new CustomEvent('waterwatch:map-mode', { detail: { mode: mode } }));
        } catch (err) {}
        renderCyclonePanel();
    }

    /* ---------------------------------------------------------------
     * Data loading
     * --------------------------------------------------------------- */
    function buildEndpoint(key) {
        if (key === 'satellite') return API_URL + '?endpoint=satellite';
        if (key === 'cyclones') return API_URL + '?endpoint=cyclones';
        if (key === 'wind250') return API_URL + '?endpoint=wind&level=250hPa';
        return API_URL + '?endpoint=wind&level=10m';
    }

    function loadSource(key, force) {
        const src = sources[key];
        if (!src) return Promise.resolve(null);
        if (src.loaded && !force) return Promise.resolve(src.payload);
        if (src.promise) return src.promise;

        src.loading = true;
        src.error = null;

        src.promise = fetch(buildEndpoint(key), { cache: 'no-store' })
            .then((res) => {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then((payload) => {
                src.loading = false;
                src.promise = null;
                if (!payload || payload.status !== 'success') {
                    throw new Error((payload && payload.message) || 'ข้อมูลพายุไม่พร้อมใช้งาน');
                }
                src.payload = payload;
                src.frames = framesForPayload(key, payload);
                src.loaded = true;
                if (key === 'cyclones') {
                    bindCyclonePanel();
                    renderCyclonePanel();
                }
                listeners.framesReady.forEach((cb) => {
                    try { cb(key, src.frames, payload); } catch (err) { console.warn('[StormLayer] listener error:', err); }
                });
                return payload;
            })
            .catch((err) => {
                src.loading = false;
                src.promise = null;
                src.error = err.message || 'โหลดข้อมูลไม่สำเร็จ';
                console.warn('[StormLayer] load ' + key + ' failed:', src.error);
                listeners.error.forEach((cb) => {
                    try { cb(key, src.error); } catch (e) {}
                });
                return null;
            });

        return src.promise;
    }

    /* ---------------------------------------------------------------
     * Layer control
     * --------------------------------------------------------------- */
    function show(key, index) {
        const src = sources[key];
        if (!src || !map) return;

        if (key === 'satellite') {
            showSatellite(src, index);
            return;
        }

        if (key === 'cyclones') {
            showCyclones(index);
            activeSource = 'cyclones';
            renderCyclonePanel();
            return;
        }

        const level = key === 'wind250' ? '250hPa' : '10m';
        const frame = src.frames[index];
        if (!frame || !src.payload || !src.payload.grid) return;

        // ชั้นลมต้องการ "สนามลม" (grid + u/v) ไม่ใช่ข้อมูลเฟรมตรง ๆ
        const field = {
            grid: src.payload.grid,
            u: frame.u,
            v: frame.v
        };

        // สลับระดับลม = สร้าง layer ใหม่ เพื่อรีเซ็ตสถานะอนุภาคให้สะอาด
        if (!windCanvas || windCanvas.options._levelShown !== level) {
            if (windCanvas && map.hasLayer(windCanvas)) {
                map.removeLayer(windCanvas);
            }
            windCanvas = createWindCanvas(field, level);
            windCanvas.options._levelShown = level;
        } else {
            windCanvas.setField(field);
        }

        windCanvas.options.frameLabel = (frame.label || '') + ' · ' + (frame.timeTh || '') + ' น.';

        if (!map.hasLayer(windCanvas)) {
            windCanvas.addTo(map);
        }
        windCanvas.setOpacity(currentOpacity);
        windCanvas.show();
        src.index = index;
        activeSource = key;
    }

    function showSatellite(src, index) {
        const frame = src.frames[index];
        if (!frame) return;
        const product = (src.payload && src.payload.product) || {};

        if (!satelliteLayer) {
            satelliteLayer = L.tileLayer(frame.tileUrl, {
                pane: (map && map.getPane('weatherOverlayPane')) ? 'weatherOverlayPane' : 'tilePane',
                zIndex: 350,
                opacity: currentOpacity,
                maxNativeZoom: product.maxNativeZoom || 6,
                maxZoom: 19,
                tileSize: 256,
                detectRetina: false,
                updateWhenZooming: false,
                keepBuffer: 1,
                className: 'storm-tile-layer',
                attribution: product.attribution || '&copy; NASA EOSDIS GIBS',
                bounds: product.bounds ? L.latLngBounds(product.bounds) : undefined
            });
        } else {
            satelliteLayer.setUrl(frame.tileUrl);
        }

        if (!map.hasLayer(satelliteLayer)) {
            satelliteLayer.addTo(map);
        }
        satelliteLayer.setOpacity(currentOpacity);
        src.index = index;
        activeSource = 'satellite';
    }

    function hide(key) {
        if (key === 'satellite' || !key) {
            if (satelliteLayer && map && map.hasLayer(satelliteLayer)) {
                map.removeLayer(satelliteLayer);
            }
        }
        if (key === 'wind10' || key === 'wind250' || !key) {
            if (windCanvas && map && map.hasLayer(windCanvas)) {
                windCanvas.hide();
                map.removeLayer(windCanvas);
            }
        }
        if (key === 'cyclones' || !key) {
            if (cycloneGroup && map && map.hasLayer(cycloneGroup)) {
                map.removeLayer(cycloneGroup);
            }
        }
    }

    function isLayerActive(key) {
        if (!map) return false;
        if (key === 'satellite') return !!(satelliteLayer && map.hasLayer(satelliteLayer));
        if (key === 'wind10' || key === 'wind250' || key === 'wind') return !!(windCanvas && map.hasLayer(windCanvas));
        if (key === 'cyclones') return !!(cycloneGroup && map.hasLayer(cycloneGroup));
        return false;
    }

    function hideAll() {
        hide();
        activeSource = null;
        renderCyclonePanel();
    }

    function setOpacity(value) {
        currentOpacity = Math.max(0.1, Math.min(1, value));
        if (satelliteLayer) satelliteLayer.setOpacity(currentOpacity);
        if (windCanvas) windCanvas.setOpacity(currentOpacity);
        return currentOpacity;
    }

    function refresh() {
        const key = activeSource;
        const index = key ? sources[key].index : -1;
        loadSource('satellite', true);
        loadSource('wind10', true);
        loadSource('wind250', true);
        loadSource('cyclones', true);
        if (key) {
            setTimeout(() => show(key, index < 0 ? 0 : index), 1200);
        }
    }

    /* ---------------------------------------------------------------
     * Meta helpers (ใช้โดย UI)
     * --------------------------------------------------------------- */
    function getFrames(key) {
        const src = sources[key];
        return src ? src.frames : [];
    }

    function getPayload(key) {
        const src = sources[key];
        return src ? src.payload : null;
    }

    function isLoading(key) {
        const src = sources[key];
        return !!(src && src.loading);
    }

    function getError(key) {
        const src = sources[key];
        return src ? src.error : null;
    }

    function getMaxNativeZoom(key) {
        if (key === 'satellite') {
            const p = getPayload('satellite');
            return (p && p.product && p.product.maxNativeZoom) || 6;
        }
        return 99;
    }

    /**
     * ดัชนีเฟรมเริ่มต้นของแต่ละชั้น (เรดาร์/ลม = เฟรมล่าสุด, พายุ = ตำแหน่งปัจจุบัน)
     */
    function getDefaultIndex(key) {
        const src = sources[key];
        if (!src || !src.frames.length) return -1;
        if (src.defaultIndex >= 0 && src.defaultIndex < src.frames.length) return src.defaultIndex;
        return src.frames.length - 1;
    }

    function getLegendHtml(key) {
        if (key === 'cyclones') {
            return `
                <span class="rv-legend-label">ความแรงลมพายุ (กม./ชม.) · เส้นทางจาก GDACS</span>
                <div class="rv-legend-gradient rv-legend-gradient-cyclone"></div>
                <div class="rv-legend-ticks">
                    <span>ดีเปรสชัน</span>
                    <span>โซนร้อน</span>
                    <span>กำลังแรง</span>
                    <span>ไต้ฝุ่น</span>
                    <span>ซุปเปอร์</span>
                </div>
                <div class="rv-cyclone-legend-keys">
                    <span><i class="line-solid"></i> เส้นทางที่ผ่านมา</span>
                    <span><i class="line-dashed"></i> เส้นทางพยากรณ์</span>
                    <span><i class="cone"></i> กรวยความไม่แน่นอน</span>
                </div>
            `;
        }

        if (key === 'satellite') {
            return `
                <span class="rv-legend-label">น้ำหนักเมฆ/ความเย็นยอดเมฆ (อินฟราเรด 10.3 µm)</span>
                <div class="rv-legend-gradient rv-legend-gradient-ir"></div>
                <div class="rv-legend-ticks">
                    <span>โปร่ง/เมฆอุ่น</span>
                    <span>เมฆหนา</span>
                    <span>เมฆเย็นจัด</span>
                    <span>ยอดพายุ (เย็นสุด)</span>
                </div>
            `;
        }

        const level = key === 'wind250' ? '250hPa' : '10m';
        const scale = WIND_SCALES[level];
        const stops = scale.map((s) => s.color).join(', ');
        const ticks = scale.map((s) => `<span>${s.label}</span>`).join('');
        return `
            <span class="rv-legend-label">ความเร็วลม (กม./ชม.) · ${level === '250hPa' ? 'ชั้นบน 250 hPa' : 'ผิวพื้น 10 ม.'}</span>
            <div class="rv-legend-gradient" style="background: linear-gradient(to right, ${stops});"></div>
            <div class="rv-legend-ticks">${ticks}</div>
        `;
    }

    /**
     * ข้อมูลสรุปของเฟรม สำหรับแสดง badge / mobile glance
     */
    function getFrameMeta(key, index) {
        const src = sources[key];
        if (!src || !src.frames.length) return null;
        const frame = src.frames[Math.max(0, Math.min(index, src.frames.length - 1))];
        if (!frame) return null;

        if (key === 'satellite') {
            return {
                timeTh: frame.timeTh,
                dateTh: frame.dateTh,
                badgeClass: 'live',
                statusText: 'ดาวเทียม IR: ' + frame.timeTh + ' น.',
                glanceText: 'เมฆ/พายุสด: ' + frame.timeTh + ' น.',
                infoText: 'Himawari-9 อินฟราเรด · เฟรมทุก 10 นาที'
            };
        }

        if (key === 'cyclones') {
            const storm = currentCyclone();
            const name = storm ? storm.name : '';
            const dist = Math.round(frame.distanceKm || 0);
            return {
                timeTh: frame.timeTh,
                dateTh: frame.dateTh,
                badgeClass: frame.isForecast ? 'nowcast' : 'live',
                statusText: 'พายุ ' + name + ': ' + frame.timeTh + ' น.',
                glanceText: 'พายุ ' + name + ' ห่างไทย ' + dist.toLocaleString('en-US') + ' กม.',
                infoText: name
                    ? ('พายุ ' + name + ' · ' + (storm.categoryTh || '') + ' · ลม ' + storm.windKmh + ' กม./ชม. · ห่างไทย ' + dist.toLocaleString('en-US') + ' กม.')
                    : ''
            };
        }

        return {
            timeTh: frame.timeTh,
            dateTh: frame.dateTh,
            badgeClass: frame.isForecast ? 'nowcast' : 'live',
            statusText: 'ลม ' + (frame.label || '') + ': ' + frame.timeTh + ' น.',
            glanceText: 'ลมแรงสุด ' + (frame.maxSpeedKmh || 0) + ' กม./ชม. (' + (frame.label || '') + ')',
            infoText: 'ลมแรงสุด ' + (frame.maxSpeedKmh || 0) + ' กม./ชม.' +
                (frame.maxWind ? ' · จุดที่แรงที่สุด ' + frame.maxWind.lat + '°N ' + frame.maxWind.lon + '°E' : '')
        };
    }

    function on(eventName, cb) {
        if (listeners[eventName] && typeof cb === 'function') {
            listeners[eventName].push(cb);
        }
    }

    function init(mapInstance) {
        map = mapInstance;
        bindCyclonePanel();
        return true;
    }

    return {
        init,
        load: loadSource,
        getFrames,
        getPayload,
        getMaxNativeZoom,
        getDefaultIndex,
        getLegendHtml,
        getFrameMeta,
        isLoading,
        getError,
        show,
        hide,
        hideAll,
        setOpacity,
        refresh,
        on,
        selectCyclone,
        renderCyclonePanel,
        getCycloneIndex: () => activeCycloneIdx,
        getActiveCyclone: currentCyclone,
        getActiveSource: () => activeSource,
        isLayerActive
    };
})();

window.StormLayer = StormLayer;
