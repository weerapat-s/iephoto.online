/**
 * Pathum Thani Smart Water Level Monitoring System
 * Thailand Water Watch Data Module
 * 
 * Fetches and renders live data from Thailand Water Watch (https://thailandwaterwatch.investic.ai/):
 * - 4 Major Dams (Bhumibol, Sirikit, Kwae Noi, Pasak Jolasid)
 * - Central Chao Phraya Flow points (C.2 Nakhon Sawan, C.13 Chainat)
 * - Bangkok & Greater Metropolitan Telemetry Watchlist
 * - 24-Hour Cumulative Rainfall Leaders
 */

const WaterWatchManager = (function() {
    let summaryData = null;
    let pollTimer = null;
    let countdownSec = 180;
    let countdownTimer = null;
    let isFetching = false;
    let activeFilterProvince = 'all';
    let activeFilterStatus = 'all';
    let searchQuery = '';
    let dwrTop30Stations = [];
    let activeTopFilter = '30';
    let topSearchQuery = '';
    let currentDamTab = 'chaophraya'; // 'chaophraya' or 'all35'
    let allDamsList = [];
    let allDamsKpis = null;
    let gistdaFloodSummary = null;

    /**
     * Initialize Thailand Water Watch Module
     */
    function init() {
        console.log('[WaterWatch] Initializing Thailand Water Watch & DWR Integration...');
        setupEventListeners();
        if (window.WaterWatchMap) {
            window.WaterWatchMap.init();
        }
        fetchSummaryData();
        fetchDwrTop30();
        startPollTimer();
    }

    /**
     * Set up UI Event Listeners for Filters & Refresh
     */
    function setupEventListeners() {
        const btnRefresh = document.getElementById('btnTwwRefresh');
        if (btnRefresh) {
            btnRefresh.addEventListener('click', () => {
                fetchSummaryData(true);
                fetchDwrTop30(true);
                if (window.WaterWatchMap && window.WaterWatchMap.loadDwrData) {
                    window.WaterWatchMap.loadDwrData();
                }
                if (window.WaterWatchMap && window.WaterWatchMap.loadHighwayCctvData) {
                    window.WaterWatchMap.loadHighwayCctvData();
                }
                if (window.WaterWatchMap && window.WaterWatchMap.loadGistdaFloodData) {
                    window.WaterWatchMap.loadGistdaFloodData();
                }
                if (window.WaterWatchMap && window.WaterWatchMap.loadRidDamsData) {
                    window.WaterWatchMap.loadRidDamsData();
                }
            });
        }

        const selProvince = document.getElementById('twwFilterProvince');
        if (selProvince) {
            selProvince.addEventListener('change', (e) => {
                activeFilterProvince = e.target.value;
                filterAndRenderStations();
                updateActiveChipState(activeFilterProvince);
                if (activeFilterProvince.startsWith('district_')) {
                    const distName = activeFilterProvince.replace('district_', '');
                    if (window.WaterWatchMap && typeof window.WaterWatchMap.focusDistrict === 'function') {
                        window.WaterWatchMap.focusDistrict(distName);
                    }
                } else if (activeFilterProvince === 'bangkok') {
                    if (window.WaterWatchMap && typeof window.WaterWatchMap.applyPreset === 'function') {
                        window.WaterWatchMap.applyPreset('bangkok');
                    }
                }
            });
        }

        // Quick Bangkok District Chips click handlers
        document.querySelectorAll('#bkkQuickDistrictChips .btn-chip').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const targetDist = e.currentTarget.getAttribute('data-district');
                if (!targetDist) return;

                document.querySelectorAll('#bkkQuickDistrictChips .btn-chip').forEach(c => {
                    c.classList.remove('active');
                    c.style.background = 'rgba(255, 255, 255, 0.04)';
                    c.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                    c.style.color = '#ccc';
                });
                e.currentTarget.classList.add('active');
                e.currentTarget.style.background = 'rgba(255, 149, 0, 0.15)';
                e.currentTarget.style.borderColor = 'rgba(255, 149, 0, 0.4)';
                e.currentTarget.style.color = '#ffb020';

                if (targetDist === 'bangkok') {
                    activeFilterProvince = 'bangkok';
                    if (selProvince) selProvince.value = 'bangkok';
                    if (window.WaterWatchMap && typeof window.WaterWatchMap.applyPreset === 'function') {
                        window.WaterWatchMap.applyPreset('bangkok');
                    }
                } else {
                    activeFilterProvince = 'district_' + targetDist;
                    if (selProvince) selProvince.value = activeFilterProvince;
                    if (window.WaterWatchMap && typeof window.WaterWatchMap.focusDistrict === 'function') {
                        window.WaterWatchMap.focusDistrict(targetDist);
                    }
                }
                filterAndRenderStations();
            });
        });

        const selStatus = document.getElementById('twwFilterStatus');
        if (selStatus) {
            selStatus.addEventListener('change', (e) => {
                activeFilterStatus = e.target.value;
                filterAndRenderStations();
            });
        }

        const inpSearch = document.getElementById('twwStationSearch');
        if (inpSearch) {
            inpSearch.addEventListener('input', (e) => {
                searchQuery = e.target.value.trim().toLowerCase();
                filterAndRenderStations();
            });
        }

        // Top 30 River Capacity Select Filter
        const selTop = document.getElementById('selTopFilter');
        if (selTop) {
            selTop.addEventListener('change', (e) => {
                activeTopFilter = e.target.value;
                if (activeTopFilter === '50') {
                    fetchDwrTop30(false, 50);
                } else if (activeTopFilter === '30') {
                    fetchDwrTop30(false, 30);
                } else {
                    renderTop30List();
                }
            });
        }

        // Top 30 Search Input
        const inpTopSearch = document.getElementById('top30SearchInput');
        if (inpTopSearch) {
            inpTopSearch.addEventListener('input', (e) => {
                topSearchQuery = e.target.value.trim().toLowerCase();
                renderTop30List();
            });
        }

        // Tab Dams: Chao Phraya vs All 35 Dams
        const tabCp = document.getElementById('tabDamsChaoPhraya');
        const tabAll = document.getElementById('tabDamsAll35');
        const damBadge = document.getElementById('damSectionBadge');

        if (tabCp && tabAll) {
            tabCp.addEventListener('click', () => {
                currentDamTab = 'chaophraya';
                tabCp.classList.add('active');
                tabCp.style.background = '#007aff';
                tabCp.style.color = '#fff';
                tabAll.classList.remove('active');
                tabAll.style.background = 'transparent';
                tabAll.style.color = '#94a3b8';
                if (damBadge) damBadge.textContent = '4 เขื่อนหลักเจ้าพระยา';
                renderDams(summaryData ? summaryData.dams : []);
            });

            tabAll.addEventListener('click', () => {
                currentDamTab = 'all35';
                tabAll.classList.add('active');
                tabAll.style.background = '#007aff';
                tabAll.style.color = '#fff';
                tabCp.classList.remove('active');
                tabCp.style.background = 'transparent';
                tabCp.style.color = '#94a3b8';
                if (damBadge) damBadge.textContent = '35 เขื่อนหลักทั่วประเทศ (RID)';
                renderDams(allDamsList);
            });
        }

        // All Dams Modal
        const btnOpenDamsModal = document.getElementById('btnOpenAllDamsModal');
        const btnCloseDamsModal = document.getElementById('btnCloseAllDamsModal');
        const allDamsModal = document.getElementById('allDamsModal');

        if (btnOpenDamsModal && allDamsModal) {
            btnOpenDamsModal.addEventListener('click', () => {
                allDamsModal.classList.add('active');
                renderAllDamsModalCards();
            });
        }
        if (btnCloseDamsModal && allDamsModal) {
            btnCloseDamsModal.addEventListener('click', () => {
                allDamsModal.classList.remove('active');
            });
        }
        if (allDamsModal) {
            allDamsModal.addEventListener('click', (e) => {
                if (e.target === allDamsModal) allDamsModal.classList.remove('active');
            });
        }

        const damSearchInp = document.getElementById('damGallerySearch');
        const damBasinSel = document.getElementById('damFilterBasin');
        const damStatusSel = document.getElementById('damFilterStatus');

        function triggerDamFilter() {
            const q = damSearchInp ? damSearchInp.value.trim() : '';
            const b = damBasinSel ? damBasinSel.value : 'all';
            const s = damStatusSel ? damStatusSel.value : 'all';
            renderAllDamsModalCards(q, b, s);
        }

        if (damSearchInp) damSearchInp.addEventListener('input', triggerDamFilter);
        if (damBasinSel) damBasinSel.addEventListener('change', triggerDamFilter);
        if (damStatusSel) damStatusSel.addEventListener('change', triggerDamFilter);

        // GISTDA Focus button
        const btnFocusFlood = document.getElementById('btnFocusFloodMap');
        if (btnFocusFlood) {
            btnFocusFlood.addEventListener('click', () => {
                if (window.WaterWatchMap && typeof window.WaterWatchMap.focusGistdaFlood === 'function') {
                    window.WaterWatchMap.focusGistdaFlood();
                }
                const mapEl = document.getElementById('twwLeafletMap');
                if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
        }
    }

    /**
     * Fetch Summary JSON from internal proxy or direct API
     */
    async function fetchSummaryData(force = false) {
        if (isFetching) return;
        isFetching = true;
        updateStatusChip('กำลังอัปเดตข้อมูล…', 'loading');

        try {
            const url = `./api/waterwatch.php?endpoint=summary${force ? '&refresh=true' : ''}`;
            const res = await fetch(url, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            
            const data = await res.json();
            summaryData = data;
            
            try {
                renderAll(data);
            } catch (renderErr) {
                console.warn('[WaterWatch] Rendering warning:', renderErr);
            }
            resetCountdown();
            updateStatusChip(`เชื่อมต่อ Thailand Water Watch สำเร็จ · ${data.kpis ? data.kpis.totalStations : 350}+ สถานี`, 'success');
        } catch (err) {
            console.warn('[WaterWatch] API fetch failed, attempting proxy fallback:', err);
            updateStatusChip('เชื่อมต่อไม่สำเร็จ · กำลังลองใหม่', 'error');
            tryProxyFallback();
        } finally {
            isFetching = false;
        }
    }

    /**
     * Fallback to individual proxy endpoints if summary endpoint had issues
     */
    async function tryProxyFallback() {
        try {
            const [damsRes, flowRes, bkkRes, rainRes] = await Promise.allSettled([
                fetch('./api/waterwatch.php?endpoint=dams'),
                fetch('./api/waterwatch.php?endpoint=flow'),
                fetch('./api/waterwatch.php?endpoint=bangkok'),
                fetch('./api/waterwatch.php?endpoint=rain')
            ]);

            const dams = (damsRes.status === 'fulfilled' && damsRes.value.ok) ? await damsRes.value.json() : { rows: [] };
            const flow = (flowRes.status === 'fulfilled' && flowRes.value.ok) ? await flowRes.value.json() : { rows: [] };
            const bkk = (bkkRes.status === 'fulfilled' && bkkRes.value.ok) ? await bkkRes.value.json() : { rows: [] };
            const rain = (rainRes.status === 'fulfilled' && rainRes.value.ok) ? await rainRes.value.json() : { rows: [] };

            summaryData = {
                dams: dams.rows || [],
                flow: flow.rows || [],
                priorityStations: (bkk.rows || []).slice(0, 15),
                topRain: (rain.rows || []).slice(0, 6),
                kpis: { totalStations: (bkk.rows || []).length }
            };
            try {
                renderAll(summaryData);
            } catch (e) {
                console.warn('[WaterWatch] Fallback render warning:', e);
            }
            updateStatusChip('ดึงข้อมูลผ่านสถานีสำรองสำเร็จ', 'success');
        } catch (e) {
            console.error('[WaterWatch] Proxy fallback failed:', e);
        }
    }

    /**
     * Render All Dashboard Modules safely
     */
    function renderKpis(kpis) {
        if (!kpis) return;
        const fields = { twwKpiTotal: 'totalStations', twwKpiNormal: 'normalCount', twwKpiWarning: 'warningCount', twwKpiCritical: 'criticalCount' };
        for (const [id, key] of Object.entries(fields)) {
            const element = document.getElementById(id);
            if (element && Number.isFinite(Number(kpis[key]))) element.textContent = Number(kpis[key]).toLocaleString('th-TH');
        }
    }

    function renderAll(data) {
        if (!data) return;
        if (data.ridDams && Array.isArray(data.ridDams.dams)) {
            allDamsList = data.ridDams.dams;
            allDamsKpis = data.ridDams.kpis;
            populateBasinFilterOptions(allDamsList);
            updateNationalDamStats(data.ridDams.kpis);
        }
        if (data.gistdaFlood) {
            gistdaFloodSummary = data.gistdaFlood;
            renderGistdaFloodSummary(data.gistdaFlood);
        }

        try { renderKpis(data.kpis); } catch (e) { console.warn('[WaterWatch] renderKpis:', e); }
        try { renderDams(data.dams); } catch (e) { console.warn('[WaterWatch] renderDams:', e); }
        try { renderChaoPhrayaFlow(data.flow); } catch (e) { console.warn('[WaterWatch] renderChaoPhrayaFlow:', e); }
        if (data.bkkDistricts) {
            try { populateDistrictFilter(data.bkkDistricts); } catch (e) { console.warn('[WaterWatch] populateDistrictFilter:', e); }
        }
        try { filterAndRenderStations(); } catch (e) { console.warn('[WaterWatch] filterAndRenderStations:', e); }
        try { renderTopRain(data.topRain); } catch (e) { console.warn('[WaterWatch] renderTopRain:', e); }
        
        // Update Leaflet Map if present
        if (window.WaterWatchMap && typeof window.WaterWatchMap.updateData === 'function') {
            try {
                window.WaterWatchMap.updateData(data);
            } catch (err) {
                console.warn('[WaterWatch] Map updateData warning:', err);
            }
        }

        const timestampEl = document.getElementById('twwLastUpdated');
        if (timestampEl) {
            const timeStr = new Date().toLocaleTimeString('th-TH');
            timestampEl.textContent = `อัปเดตเมื่อ: ${timeStr}`;
        }
    }

    /**
     * Update National Dam Storage KPIs (35 Major Dams)
     */
    function updateNationalDamStats(kpis) {
        if (!kpis) return;
        const pctEl = document.getElementById('ridDamStoragePct');
        if (pctEl) pctEl.textContent = kpis.percentStorage ?? '70.4';

        const descEl = document.getElementById('ridDamStorageDesc');
        if (descEl) {
            const vol = Number(kpis.totalVolume || 0).toLocaleString();
            const cap = Number(kpis.totalCapacity || 0).toLocaleString();
            descEl.textContent = `${vol} / ${cap} ล้าน ลบ.ม. (เฝ้าระวัง ${kpis.highRiskCount || 0} เขื่อน)`;
        }

        const mCap = document.getElementById('modalDamTotalCap');
        if (mCap) mCap.textContent = Number(kpis.totalCapacity || 0).toLocaleString();

        const mVol = document.getElementById('modalDamTotalVol');
        if (mVol) mVol.textContent = Number(kpis.totalVolume || 0).toLocaleString();

        const mPct = document.getElementById('modalDamStoragePct');
        if (mPct) mPct.textContent = kpis.percentStorage ?? '70.4';

        const mCrit = document.getElementById('modalDamCritCount');
        if (mCrit) mCrit.textContent = kpis.highRiskCount ?? '0';
    }

    /**
     * Render GISTDA Satellite Flood Detection Summary & Chips
     */
    function renderGistdaFloodSummary(summary) {
        if (!summary) return;
        const totalRaiEl = document.getElementById('gistdaTotalRai');
        if (totalRaiEl) totalRaiEl.textContent = Number(summary.totalRai || 0).toLocaleString('th-TH', { maximumFractionDigits: 1 });

        const totalSqKmEl = document.getElementById('gistdaTotalSqKm');
        if (totalSqKmEl) totalSqKmEl.textContent = `≈ ${Number(summary.totalSqKm || 0).toLocaleString()} ตร.กม.`;

        const totalZonesEl = document.getElementById('gistdaTotalZones');
        if (totalZonesEl) totalZonesEl.textContent = Number(summary.totalFeatures || 0).toLocaleString();

        const provCountEl = document.getElementById('gistdaProvCount');
        if (provCountEl) provCountEl.textContent = Number(summary.affectedProvincesCount || 0).toLocaleString();

        const provListEl = document.getElementById('gistdaProvList');
        if (provListEl && Array.isArray(summary.provinces)) {
            provListEl.textContent = summary.provinces.map(p => (p.province || '').replace('จ.', '')).join(', ');
        }

        const lblZonesEl = document.getElementById('lblGistdaFloodZones');
        if (lblZonesEl) lblZonesEl.textContent = `${Number(summary.totalFeatures || 0).toLocaleString()} แปลง`;

        const chipsEl = document.getElementById('gistdaProvincesChips');
        if (chipsEl && Array.isArray(summary.provinces)) {
            chipsEl.innerHTML = summary.provinces.map(p => `
                <div class="gistda-prov-chip" style="display:inline-flex; align-items:center; gap:6px; padding:4px 10px; background:rgba(0,229,255,0.08); border:1px solid rgba(0,229,255,0.25); border-radius:20px; font-size:11px; color:#e0f2fe; cursor:pointer;" onclick="if(window.WaterWatchMap&&window.WaterWatchMap.focusProvince){window.WaterWatchMap.focusProvince('${escapeHtml(p.province)}');document.getElementById('twwLeafletMap').scrollIntoView({behavior:'smooth',block:'center'});}">
                    <i class="fa-solid fa-location-dot" style="color:#00e5ff;"></i>
                    <strong>${escapeHtml(p.province)}</strong>
                    <span style="color:#38bdf8;">${Number(p.area_rai).toLocaleString()} ไร่</span>
                    <span style="color:#94a3b8; font-size:10px;">(${p.count} แปลง)</span>
                </div>
            `).join('');
        }
    }

    function populateBasinFilterOptions(dams) {
        const sel = document.getElementById('damFilterBasin');
        if (!sel || sel.getAttribute('data-populated') === 'true') return;
        const basins = new Set();
        dams.forEach(d => { if (d.basin) basins.add(d.basin); });
        Array.from(basins).sort().forEach(b => {
            const opt = document.createElement('option');
            opt.value = b;
            opt.textContent = `ลุ่มน้ำ${b}`;
            sel.appendChild(opt);
        });
        sel.setAttribute('data-populated', 'true');
    }

    function renderAllDamsModalCards(filterQuery = '', filterBasin = 'all', filterStatus = 'all') {
        const grid = document.getElementById('damGalleryGrid');
        const countEl = document.getElementById('damVisibleCount');
        if (!grid) return;

        let filtered = allDamsList;
        if (filterQuery) {
            const q = filterQuery.toLowerCase();
            filtered = filtered.filter(d => 
                (d.name && d.name.toLowerCase().includes(q)) ||
                (d.province && d.province.toLowerCase().includes(q)) ||
                (d.basin && d.basin.toLowerCase().includes(q))
            );
        }
        if (filterBasin && filterBasin !== 'all') {
            filtered = filtered.filter(d => d.basin === filterBasin);
        }
        if (filterStatus && filterStatus !== 'all') {
            filtered = filtered.filter(d => d.status === filterStatus);
        }

        if (countEl) countEl.textContent = `${filtered.length} เขื่อน`;

        if (filtered.length === 0) {
            grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; color:#94a3b8; padding:30px;">ไม่พบเขื่อนที่ตรงตามเงื่อนไข</div>';
            return;
        }

        grid.innerHTML = filtered.map(dam => {
            const pct = parseFloat(dam.percent) || 0;
            let barColor = '#22c55e';
            let badgeClass = 'badge-normal';
            if (pct >= 100) {
                barColor = '#ef4444';
                badgeClass = 'badge-danger';
            } else if (pct >= 80) {
                barColor = '#f97316';
                badgeClass = 'badge-warning';
            } else if (pct >= 50) {
                barColor = '#eab308';
                badgeClass = 'badge-warning';
            } else if (pct < 30) {
                barColor = '#38bdf8';
                badgeClass = 'badge-normal';
            }

            return `
                <div class="tww-dam-card glass-subcard" style="margin-bottom:0;">
                    <div class="dam-card-header">
                        <div>
                            <h4 class="dam-name">${escapeHtml(dam.name)}</h4>
                            <span class="dam-province">จ.${escapeHtml(dam.province || '')} · ลุ่มน้ำ${escapeHtml(dam.basin || '')}</span>
                        </div>
                        <span class="dam-percent-badge ${badgeClass}">${pct.toFixed(1)}%</span>
                    </div>

                    <div class="dam-progress-track" style="margin: 8px 0;">
                        <div class="dam-progress-fill" style="width: ${Math.min(100, pct)}%; background: ${barColor};"></div>
                    </div>

                    <div class="dam-metrics-grid">
                        <div class="dam-metric-item">
                            <span class="dam-m-label">น้ำในอ่าง</span>
                            <strong class="dam-m-val">${Number(dam.volume).toLocaleString()} <small>ล้าน ลบ.ม.</small></strong>
                        </div>
                        <div class="dam-metric-item">
                            <span class="dam-m-label">ความจุ</span>
                            <strong class="dam-m-val">${Number(dam.capacity).toLocaleString()} <small>ล้าน ลบ.ม.</small></strong>
                        </div>
                        <div class="dam-metric-item">
                            <span class="dam-m-label">ไหลเข้า</span>
                            <strong class="dam-m-val text-info">+${Number(dam.inflow).toLocaleString()} <small>ล้าน ลบ.ม./วัน</small></strong>
                        </div>
                        <div class="dam-metric-item">
                            <span class="dam-m-label">ระบายออก</span>
                            <strong class="dam-m-val text-warning">-${Number(dam.outflow).toLocaleString()} <small>ล้าน ลบ.ม./วัน</small></strong>
                        </div>
                    </div>

                    <div style="margin-top: 10px; display: flex; justify-content: space-between; align-items: center;">
                        <span style="font-size: 10px; color: #64748b;">${escapeHtml(dam.owner || 'กรมชลประทาน')}</span>
                        ${(dam.lat && dam.lng) ? `
                            <button type="button" class="btn-dam-locate" onclick="if(window.WaterWatchMap){window.WaterWatchMap.focusLocation([${dam.lat}, ${dam.lng}], 12); document.getElementById('allDamsModal').classList.remove('active'); document.getElementById('twwLeafletMap').scrollIntoView({behavior:'smooth', block:'center'});}" style="background: rgba(59, 130, 246, 0.15); border: 1px solid rgba(59, 130, 246, 0.4); color: #60a5fa; font-size: 11px; padding: 4px 10px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
                                <i class="fa-solid fa-location-dot"></i> ดูบนแผนที่
                            </button>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }

    /**
     * Render Dams (4 Major Dams or 35 Major Dams)
     */
    function renderDams(dams) {
        const container = document.getElementById('twwDamsGrid');
        if (!container) return;

        let targetDams = [];
        if (currentDamTab === 'chaophraya') {
            targetDams = Array.isArray(dams) ? dams.slice(0, 4) : [];
        } else {
            targetDams = allDamsList.length > 0 ? allDamsList : (Array.isArray(dams) ? dams : []);
        }

        if (targetDams.length === 0) {
            container.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--color-text-muted); padding: 20px;">ไม่พบข้อมูลเขื่อน</div>';
            return;
        }

        container.innerHTML = targetDams.map(dam => {
            const pct = parseFloat(dam.percent ?? dam.storage ?? dam.value) || 0;
            let barColor = '#30d158';
            let badgeClass = 'badge-normal';
            let badgeText = `${pct.toFixed(1)}%`;
            if (pct >= 100) {
                barColor = '#ef4444';
                badgeClass = 'badge-danger';
                badgeText = `${pct.toFixed(1)}% ล้นความจุ`;
            } else if (pct >= 80) {
                barColor = '#ff3b30';
                badgeClass = 'badge-danger';
                badgeText = `${pct.toFixed(1)}% วิกฤต`;
            } else if (pct >= 70) {
                barColor = '#ffb020';
                badgeClass = 'badge-warning';
                badgeText = `${pct.toFixed(1)}% เฝ้าระวัง`;
            }

            const cap = Number(dam.capacity || 0);
            const vol = Number(dam.volume || dam.value || 0);
            const inflow = dam.inflow !== undefined ? dam.inflow : 0;
            const outflow = dam.outflow !== undefined ? dam.outflow : (dam.released ?? 0);
            const province = dam.province || dam.area || '';
            const basin = dam.basin ? `ลุ่มน้ำ${dam.basin}` : '';

            return `
                <div class="tww-dam-card glass-subcard">
                    <div class="dam-card-header">
                        <div>
                            <h4 class="dam-name">${escapeHtml(dam.name)}</h4>
                            <span class="dam-province">${escapeHtml(province)} ${basin ? '· ' + escapeHtml(basin) : ''}</span>
                        </div>
                        <span class="dam-percent-badge ${badgeClass}">${badgeText}</span>
                    </div>

                    <div class="dam-progress-track">
                        <div class="dam-progress-fill" style="width: ${Math.min(100, pct)}%; background: ${barColor};"></div>
                    </div>

                    <div class="dam-metrics-grid">
                        <div class="dam-metric-item">
                            <span class="dam-m-label">ปริมาณน้ำปัจจุบัน</span>
                            <strong class="dam-m-val">${vol.toLocaleString()} <small>ล้าน ลบ.ม.</small></strong>
                        </div>
                        <div class="dam-metric-item">
                            <span class="dam-m-label">ความจุอ่างเก็บน้ำ</span>
                            <strong class="dam-m-val">${cap > 0 ? cap.toLocaleString() : '--'} <small>ล้าน ลบ.ม.</small></strong>
                        </div>
                        <div class="dam-metric-item">
                            <span class="dam-m-label">น้ำไหลเข้า (Inflow)</span>
                            <strong class="dam-m-val text-info">+${Number(inflow).toLocaleString()} <small>ล้าน ลบ.ม./วัน</small></strong>
                        </div>
                        <div class="dam-metric-item">
                            <span class="dam-m-label">ระบายออก (Outflow)</span>
                            <strong class="dam-m-val text-warning">-${Number(outflow).toLocaleString()} <small>ล้าน ลบ.ม./วัน</small></strong>
                        </div>
                    </div>

                    ${(dam.lat && dam.lng) ? `
                        <div style="margin-top: 10px; display: flex; justify-content: flex-end;">
                            <button type="button" class="btn-dam-locate" onclick="if(window.WaterWatchMap){window.WaterWatchMap.focusLocation([${dam.lat}, ${dam.lng}], 12); document.getElementById('twwLeafletMap').scrollIntoView({behavior:'smooth', block:'center'});}" style="background: rgba(0, 122, 255, 0.12); border: 1px solid rgba(0, 122, 255, 0.3); color: #38bdf8; font-size: 11px; padding: 3px 8px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
                                <i class="fa-solid fa-location-dot"></i> ดูบนแผนที่
                            </button>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');
    }

    /**
     * Render Central Chao Phraya Flow points (C.2 & C.13)
     */
    function renderChaoPhrayaFlow(flowList) {
        const container = document.getElementById('twwFlowGrid');
        if (!container || !Array.isArray(flowList)) return;

        container.innerHTML = flowList.map(item => {
            const flowVal = Number(item.value || 0);
            let riskLevel = 'ปกติ (ปลอดภัย)';
            let riskClass = 'text-success';
            let riskDesc = 'อัตราการไหลยังไม่ส่งผลกระทบต่อน้ำล้นตลิ่งในเขตปทุมธานี';

            if (flowVal >= 2500) {
                riskLevel = 'วิกฤต (น้ำล้นตลิ่ง)';
                riskClass = 'text-danger';
                riskDesc = 'เสี่ยงน้ำท่วมริมแม่น้ำเจ้าพระยาในเขตเทศบาลเมืองปทุมธานี';
            } else if (flowVal >= 1800) {
                riskLevel = 'เฝ้าระวังพิเศษ';
                riskClass = 'text-warning';
                riskDesc = 'มวลน้ำเหนือกำลังไหลผ่านลงสู่ปทุมธานี-นนทบุรี โปรดติดตามใกล้ชิด';
            }

            return `
                <div class="tww-flow-card glass-subcard">
                    <div class="flow-card-header">
                        <div class="flow-title-group">
                            <i class="fa-solid fa-water-fall flow-icon"></i>
                            <div>
                                <h4 class="flow-name">${escapeHtml(item.name)}</h4>
                                <span class="flow-loc">${escapeHtml(item.area || item.province || '')}</span>
                            </div>
                        </div>
                        <div class="flow-rate-display">
                            <span class="flow-val">${flowVal.toLocaleString()}</span>
                            <span class="flow-unit">${escapeHtml(item.unit || 'ลบ.ม./วินาที')}</span>
                        </div>
                    </div>

                    <div class="flow-meta-strip">
                        <span><i class="fa-solid fa-ruler-vertical"></i> ระดับน้ำ: <strong>${item.level ?? '--'} ม.รทก.</strong></span>
                        <span class="${riskClass}"><i class="fa-solid fa-shield-halved"></i> <strong>${riskLevel}</strong></span>
                    </div>
                    <p class="flow-risk-note">${riskDesc}</p>
                </div>
            `;
        }).join('');
    }

    /**
     * Update active state on quick district filter chips
     */
    function updateActiveChipState(activeFilter) {
        document.querySelectorAll('#bkkQuickDistrictChips .btn-chip').forEach(c => {
            const d = c.getAttribute('data-district');
            const isActive = (activeFilter === 'bangkok' && d === 'bangkok') || (activeFilter === 'district_' + d);
            if (isActive) {
                c.classList.add('active');
                c.style.background = 'rgba(255, 149, 0, 0.15)';
                c.style.borderColor = 'rgba(255, 149, 0, 0.4)';
                c.style.color = '#ffb020';
            } else {
                c.classList.remove('active');
                c.style.background = 'rgba(255, 255, 255, 0.04)';
                c.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                c.style.color = '#ccc';
            }
        });
    }

    /**
     * Populate District Dropdown with all unique Bangkok Districts
     */
    function populateDistrictFilter(districts) {
        const sel = document.getElementById('twwFilterProvince');
        if (!sel || !Array.isArray(districts) || districts.length === 0) return;
        if (sel.getAttribute('data-populated') === 'true') return;

        const currentVal = sel.value || 'bangkok';
        sel.innerHTML = `
            <option value="bangkok">กรุงเทพมหานคร (ครบทุกเขต 50 เขต · 307+ จุด)</option>
            <option value="all">ทุกพื้นที่ (กทม. &amp; ปริมณฑล ทั้งหมด)</option>
            <option value="pathumthani">ปทุมธานี &amp; ริมเจ้าพระยา</option>
            <optgroup label="📍 กรุงเทพมหานคร ครบทุกเขต (${districts.length} เขต)">
                ${districts.map(d => `<option value="district_${escapeHtml(d)}">เขต${escapeHtml(d)}</option>`).join('')}
            </optgroup>
            <option value="nonthaburi">นนทบุรี</option>
        `;
        sel.value = currentVal;
        sel.setAttribute('data-populated', 'true');
    }

    /**
     * Filter & Render Stations Watchlist Table
     */
    function filterAndRenderStations() {
        const container = document.getElementById('twwStationsList');
        if (!container) return;

        const allStations = (summaryData && (summaryData.bkkStations || summaryData.priorityStations)) ? (summaryData.bkkStations || summaryData.priorityStations) : [];
        if (!allStations.length) {
            container.innerHTML = `<div class="tww-empty">กำลังโหลดข้อมูลสถานี...</div>`;
            return;
        }

        let filtered = allStations.filter(st => {
            // Province / District filter
            if (activeFilterProvince !== 'all') {
                const prov = (st.province || st.area || '').toLowerCase();
                const dist = (st.district || '').toLowerCase();
                const name = (st.name || '').toLowerCase();

                if (activeFilterProvince.startsWith('district_')) {
                    const targetDist = activeFilterProvince.replace('district_', '').toLowerCase();
                    if (dist !== targetDist && !name.includes(targetDist)) return false;
                } else if (activeFilterProvince === 'bangkok') {
                    if (!prov.includes('กรุงเทพ') && !prov.includes('กทม')) return false;
                } else if (activeFilterProvince === 'pathumthani') {
                    if (!prov.includes('ปทุม') && !dist.includes('ปทุม')) return false;
                } else if (activeFilterProvince === 'nonthaburi') {
                    if (!prov.includes('นนทบุรี')) return false;
                }
            }

            // Status filter
            if (activeFilterStatus !== 'all') {
                const s = String(st.derivedStatus || st.statusKey || st.status || '').toLowerCase();
                if (activeFilterStatus === 'critical' && !(s.includes('crit') || s.includes('วิกฤต') || s.includes('overflow') || s.includes('ล้น'))) return false;
                if (activeFilterStatus === 'warning' && !(s.includes('warn') || s.includes('เฝ้าระวัง'))) return false;
                if (activeFilterStatus === 'normal' && (s.includes('crit') || s.includes('warn') || s.includes('overflow'))) return false;
            }

            // Search query
            if (searchQuery) {
                const combined = `${st.name || ''} ${st.shortName || ''} ${st.district || ''} ${st.area || ''} ${st.river || ''} ${st.code || ''}`.toLowerCase();
                if (!combined.includes(searchQuery)) return false;
            }

            return true;
        });

        if (!filtered.length) {
            container.innerHTML = `<div class="tww-empty"><i class="fa-solid fa-filter-circle-xmark"></i> ไม่พบสถานีที่ตรงกับเงื่อนไขการค้นหา</div>`;
            return;
        }

        container.innerHTML = `
            <div style="font-size: 11px; color: var(--color-text-muted); margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
                <span><i class="fa-solid fa-list-check text-info"></i> กำลังแสดง <strong>${filtered.length}</strong> จากทั้งหมด ${allStations.length} จุดวัดระดับน้ำใน กทม. &amp; ปริมณฑล</span>
                <span style="color: #60a5fa;"><i class="fa-solid fa-hand-pointer"></i> คลิกที่แถวเพื่อปักหมุดดูบนแผนที่ GIS</span>
            </div>
            <div class="tww-table-responsive" style="max-height: 480px; overflow-y: auto;">
                <table class="tww-station-table">
                    <thead style="position: sticky; top: 0; z-index: 5; background: #0c1527;">
                        <tr>
                            <th>ชื่อสถานี / จุดตรวจวัด</th>
                            <th>ลุ่มน้ำ / ลำคลอง</th>
                            <th>ระดับน้ำปัจจุบัน</th>
                            <th>ระดับวิกฤต</th>
                            <th>สถานะ</th>
                            <th>เวลาตรวจวัด</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filtered.map(st => {
                            const val = parseFloat(st.value ?? st.val) || 0;
                            const crit = parseFloat(st.critical ?? st.crit) || 0;
                            const isCrit = crit > 0 && val >= crit;
                            const warn = parseFloat(st.warning ?? st.warn) || 0;
                            const isWarn = warn > 0 && val >= warn;

                            let statusText = 'ปกติ';
                            let statusBadge = 'status-normal';
                            if (isCrit || st.status === 'critical') {
                                statusText = 'วิกฤต';
                                statusBadge = 'status-critical';
                            } else if (isWarn || st.status === 'warning') {
                                statusText = 'เฝ้าระวัง';
                                statusBadge = 'status-warning';
                            }

                            const timeStr = (st.observedAt || st.time) ? new Date(st.observedAt || st.time).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '--';

                            const targetId = st.id || st.code || st.name;

                            return `
                                <tr onclick="window.focusStationAndShowMap('${escapeHtml(targetId)}', ${st.lat || 0}, ${st.lng || 0});" style="cursor: pointer;" title="คลิกเพื่อปักหมุดบนแผนที่ GIS">
                                    <td data-label="สถานี / จุดตรวจ">
                                        <div class="st-name-cell">
                                            <strong>${escapeHtml(st.name || st.shortName || '')}</strong>
                                            <span class="st-sub">${escapeHtml(st.district ? 'เขต' + st.district : (st.area || ''))}</span>
                                            <button type="button" class="btn-mob-locate" onclick="event.stopPropagation(); window.focusStationAndShowMap('${escapeHtml(targetId)}', ${st.lat || 0}, ${st.lng || 0});">
                                                <i class="fa-solid fa-map-location-dot"></i> ดูบนแผนที่
                                            </button>
                                        </div>
                                    </td>
                                    <td data-label="ลำคลอง"><span class="st-river">${escapeHtml(st.river || (typeof st.name === 'string' && st.name.includes('ค.') ? 'คลองระบายน้ำ' : 'แม่น้ำเจ้าพระยา / คลอง'))}</span></td>
                                    <td data-label="ระดับน้ำ">
                                        <span class="st-level-val ${isCrit ? 'text-danger' : (isWarn ? 'text-warning' : 'text-info')}">
                                            ${val.toFixed(2)} ${escapeHtml(st.unit || 'ม.รทก.')}
                                        </span>
                                    </td>
                                    <td data-label="ระดับวิกฤต"><span class="st-crit-val">${crit > 0 ? crit.toFixed(2) + ' ม.' : '--'}</span></td>
                                    <td data-label="สถานะ"><span class="status-pill ${statusBadge}">${statusText}</span></td>
                                    <td data-label="เวลา"><span class="st-time"><i class="fa-regular fa-clock"></i> ${timeStr}</span></td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    /**
     * Render Top Rainfall Stations
     */
    function renderTopRain(rainList) {
        const container = document.getElementById('twwRainGrid');
        if (!container || !Array.isArray(rainList)) return;

        container.innerHTML = rainList.map((rSt, idx) => {
            const rainVal = parseFloat(rSt.value) || 0;
            return `
                <div class="tww-rain-card glass-subcard">
                    <div class="rain-rank-badge">#${idx + 1}</div>
                    <div class="rain-info">
                        <strong class="rain-st-name">${escapeHtml(rSt.name)}</strong>
                        <span class="rain-st-area">${escapeHtml(rSt.area || rSt.district || '')}</span>
                    </div>
                    <div class="rain-val-box">
                        <span class="rain-num">${rainVal.toFixed(1)}</span>
                        <span class="rain-u">มม./24ชม.</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    /**
     * Fetch DWR Top 30 River Capacity Stations
     */
    async function fetchDwrTop30(force = false, limit = 30) {
        const container = document.getElementById('top30ListContainer');
        try {
            const url = `./api/waterwatch.php?endpoint=dwr_top30&limit=${limit}${force ? '&refresh=true' : ''}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            dwrTop30Stations = data.stations || [];
            renderTop30List();
        } catch (err) {
            console.error('[WaterWatch] fetchDwrTop30 failed:', err);
            if (container && (!dwrTop30Stations || !dwrTop30Stations.length)) {
                container.innerHTML = `
                    <div class="top30-loading">
                        <i class="fa-solid fa-triangle-exclamation text-warning"></i>
                        <span>ไม่สามารถโหลดข้อมูลอันดับได้ชั่วคราว</span>
                    </div>
                `;
            }
        }
    }

    /**
     * Render Top 30 Cards List in the Right Sidebar (matching DWR UI)
     */
    function renderTop30List() {
        const container = document.getElementById('top30ListContainer');
        if (!container) return;

        if (!dwrTop30Stations || !dwrTop30Stations.length) {
            container.innerHTML = `
                <div class="top30-loading">
                    <i class="fa-solid fa-spinner fa-spin"></i>
                    <span>กำลังโหลด 30 อันดับสูงสุดจาก กรมทรัพยากรน้ำ...</span>
                </div>
            `;
            return;
        }

        let list = [...dwrTop30Stations];

        // Filter by activeTopFilter
        if (activeTopFilter === 'all_overflow') {
            list = list.filter(st => (st.cap || 0) >= 100);
        } else if (activeTopFilter === 'all_high') {
            list = list.filter(st => (st.cap || 0) >= 70);
        }

        // Search query filter
        if (topSearchQuery) {
            list = list.filter(st => {
                const combined = `${st.rank || ''} ${st.code || ''} ${st.name || ''} ${st.province || ''} ${st.district || ''}`.toLowerCase();
                return combined.includes(topSearchQuery);
            });
        }

        if (!list.length) {
            container.innerHTML = `
                <div class="top30-loading">
                    <i class="fa-solid fa-magnifying-glass"></i>
                    <span>ไม่พบสถานีตามเงื่อนไขที่ค้นหา</span>
                </div>
            `;
            return;
        }

        container.innerHTML = list.map(st => {
            const capVal = typeof st.cap === 'number' ? Math.round(st.cap) : '--';
            const statusKey = st.statusKey || 'normal';

            // Format Thai timestamp
            let timeStr = 'ณ ขณะนี้';
            if (st.time) {
                try {
                    const d = new Date(st.time);
                    if (!isNaN(d.getTime())) {
                        const day = d.getDate();
                        const thMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
                        const month = thMonths[d.getMonth()];
                        const year = d.getFullYear() + 543;
                        const hours = String(d.getHours()).padStart(2, '0');
                        const mins = String(d.getMinutes()).padStart(2, '0');
                        timeStr = `ณ ${day} ${month} ${year} ${hours}:${mins} น.`;
                    }
                } catch (e) {}
            }

            const cctvTag = st.hasCctv ? `
                <span class="top30-cctv-indicator" title="มีกล้องวงจรปิด CCTV"><i class="fa-solid fa-video"></i> CCTV</span>
            ` : '';

            return `
                <div class="top30-card" onclick="if(window.WaterWatchMap && window.WaterWatchMap.focusStation){ window.WaterWatchMap.focusStation('${escapeHtml(st.code)}', ${st.lat || 0}, ${st.lng || 0}); }">
                    <div class="top30-badge ${statusKey}">
                        ${capVal}%
                    </div>
                    <div class="top30-info">
                        <div class="top30-line1" title="${st.rank} : ${escapeHtml(st.code)} ${escapeHtml(st.name)}">
                            ${st.rank} : ${escapeHtml(st.code)} ${escapeHtml(st.name)}
                        </div>
                        <div class="top30-line2">
                            <span>จ.${escapeHtml(st.province || '--')}</span>
                            <span>${timeStr}</span>
                            ${cctvTag}
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    /**
     * Polling and countdown timer management
     */
    function startPollTimer() {
        if (pollTimer) clearInterval(pollTimer);
        if (countdownTimer) clearInterval(countdownTimer);

        pollTimer = setInterval(() => {
            fetchSummaryData();
            fetchDwrTop30();
        }, 180000); // 3 minutes

        countdownTimer = setInterval(() => {
            countdownSec--;
            if (countdownSec <= 0) countdownSec = 180;
            const cdEl = document.getElementById('twwCountdown');
            if (cdEl) cdEl.textContent = `${countdownSec}s`;
        }, 1000);
    }

    function resetCountdown() {
        countdownSec = 180;
    }

    function updateStatusChip(text, type) {
        const el = document.getElementById('twwLiveStatusText');
        const dot = document.getElementById('twwLiveDot');
        if (el) el.textContent = text;
        if (dot) {
            dot.className = 'status-indicator ' + (type === 'success' ? 'green' : (type === 'loading' ? 'yellow' : 'red'));
        }
    }

    function setElText(id, text) {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    return {
        init,
        refresh: () => {
            fetchSummaryData(true);
            fetchDwrTop30(true);
        },
        getData: () => summaryData,
        getTop30: () => dwrTop30Stations,
        fetchDwrTop30: (force, limit) => fetchDwrTop30(force, limit)
    };
})();

// Attach to global window
window.WaterWatchManager = WaterWatchManager;

/**
 * Mobile-Friendly Instant Station Focus and Map Jumper
 */
window.focusStationAndShowMap = function(stationId, lat, lng) {
    if (window.WaterWatchMap && typeof window.WaterWatchMap.focusStation === 'function') {
        window.WaterWatchMap.focusStation(stationId, lat, lng);
    }
    if (typeof window.switchMobileTab === 'function') {
        window.switchMobileTab('tab-map');
    } else {
        const el = document.getElementById('twwBasinSection') || document.getElementById('twwLeafletMap');
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }
};

