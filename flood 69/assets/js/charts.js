/**
 * Pathum Thani Smart Water Level Monitoring System
 * Advanced Chart.js Controller: Cleaned Hydro-Curve, Interactive Photo Scrubbing & KPI Engine
 * 
 * Features:
 * 1. Ingests cleaned time-series history from /api/station.php?station={id}&action=history
 * 2. Rejects false detection drops (<1.20m) & glitch spikes for silky-smooth Chao Phraya curves
 * 3. Interactive click-to-photo scrubbing: Clicking any chart point instantly loads the physical capture into PhotoViewer
 * 4. Dual warning thresholds (2.20m / 2.50m) & Historical Flood Benchmarks (2553=3.05m, 2565=3.00m, 2564=2.95m)
 * 5. Real-time 4 KPI Summary Cards (Peak High, Low, Average, Net Change / Rising Rate)
 * 6. Multi-day range switching: 24 ชม. (1 วัน), 3 วัน, 7 วัน, 30 วัน
 */

const ChartsController = (function() {
    let realTimeChart = null;
    let historicalChart = null;

    let currentStationId = 'pathumthani';
    let currentRangeDays = 1;
    let showFloodMarkers = true;
    let loadedPoints = [];
    let stationMarkers = [];

    // Rolling real-time buffer
    const maxRealTimePoints = 60;
    const realTimeLabels = [];
    const realTimeData = [];
    const realTimeRain = [];

    /**
     * Custom Threshold & Historical Flood Benchmark Plugin
     * Draws threshold dashed lines and places label badges in the right margin
     * so they never block the hydro-curve line, data points, or scrubber.
     */
    const thresholdLinesPlugin = {
        id: 'thresholdLinesPlugin',
        afterDraw(chart) {
            if (chart.canvas && chart.canvas.id !== 'realtimeChart') return;
            const { ctx, chartArea, scales } = chart;
            if (!chartArea || !scales.y) return;
            const { left, right, top, bottom } = chartArea;
            const y = scales.y;

            const calib = window.CalibrationManager ? window.CalibrationManager.get() : { warningLevel: 2.20, criticalLevel: 2.50 };
            const warningLevel = calib.warningLevel || 2.20;
            const criticalLevel = calib.criticalLevel || 2.50;

            const linesToDraw = [
                {
                    level: warningLevel,
                    color: '#ffb020',
                    label: ` เฝ้าระวัง ${warningLevel.toFixed(2)} ม. `,
                    dash: [6, 4],
                    priority: true
                },
                {
                    level: criticalLevel,
                    color: '#ff3b30',
                    label: ` วิกฤต ${criticalLevel.toFixed(2)} ม. `,
                    dash: [4, 4],
                    priority: true
                }
            ];

            // Add historical flood markers if toggle is active
            if (showFloodMarkers && Array.isArray(stationMarkers) && stationMarkers.length > 0) {
                stationMarkers.forEach(m => {
                    const lvl = parseFloat(m.level);
                    // Avoid duplicating warning/critical
                    if (Math.abs(lvl - warningLevel) < 0.05 || Math.abs(lvl - criticalLevel) < 0.05) return;
                    
                    let strokeColor = 'rgba(148, 163, 184, 0.7)';
                    if (m.color === 'red') strokeColor = '#ff3b30';
                    else if (m.color === 'orange') strokeColor = '#ffb020';
                    else if (m.color === 'yellow') strokeColor = '#facc15';

                    linesToDraw.push({
                        level: lvl,
                        color: strokeColor,
                        label: ` ${m.label} (${lvl.toFixed(2)}ม.) `,
                        dash: [3, 4],
                        priority: false
                    });
                });
            }

            // Filter lines within chart viewport
            const visibleLines = [];
            linesToDraw.forEach(line => {
                const yPos = y.getPixelForValue(line.level);
                if (yPos >= top - 2 && yPos <= bottom + 2) {
                    visibleLines.push({ ...line, yPos });
                }
            });

            // Sort from top to bottom
            visibleLines.sort((a, b) => a.yPos - b.yPos);

            const badgeHeight = 16;
            const minSpacing = badgeHeight + 3;

            // Anti-collision: prevent badges from overlapping each other vertically
            visibleLines.forEach((line, idx) => {
                let targetY = line.yPos - (badgeHeight / 2);
                if (idx > 0) {
                    const prevBadgeY = visibleLines[idx - 1].badgeY;
                    if (targetY < prevBadgeY + minSpacing) {
                        targetY = prevBadgeY + minSpacing;
                    }
                }
                line.badgeY = targetY;
            });

            visibleLines.forEach(line => {
                ctx.save();

                // 1. Dashed line across chart area extending into margin
                ctx.strokeStyle = line.color;
                ctx.lineWidth = line.priority ? 1.6 : 1.1;
                ctx.setLineDash(line.dash);
                ctx.beginPath();
                ctx.moveTo(left, line.yPos);
                ctx.lineTo(right + 4, line.yPos);
                ctx.stroke();

                // 2. Glowing pill badge positioned in the right margin OUTSIDE chart area
                // Never blocks the data curve, dots, or latest points!
                ctx.font = line.priority ? '600 10px Inter, "Noto Sans Thai", sans-serif' : '500 9px Inter, "Noto Sans Thai", sans-serif';
                const textWidth = ctx.measureText(line.label).width;
                const badgeX = right + 6;
                const badgeY = Math.max(top, Math.min(bottom - badgeHeight, line.badgeY));

                // Connector tick if badge was shifted for anti-collision
                if (Math.abs(badgeY + (badgeHeight / 2) - line.yPos) > 3) {
                    ctx.beginPath();
                    ctx.strokeStyle = line.color;
                    ctx.lineWidth = 1;
                    ctx.setLineDash([2, 2]);
                    ctx.moveTo(right + 4, line.yPos);
                    ctx.lineTo(badgeX, badgeY + (badgeHeight / 2));
                    ctx.stroke();
                }

                ctx.setLineDash([]);
                ctx.fillStyle = 'rgba(10, 18, 35, 0.92)';
                ctx.strokeStyle = line.color;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.roundRect(badgeX, badgeY, textWidth + 6, badgeHeight, 3.5);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = line.color;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(line.label, badgeX + 3, badgeY + (badgeHeight / 2));

                ctx.restore();
            });
        }
    };

    if (window.Chart && window.Chart.register) {
        window.Chart.register(thresholdLinesPlugin);
    }

    function createGradient(ctx, topColor, bottomColor) {
        const gradient = ctx.createLinearGradient(0, 0, 0, 240);
        gradient.addColorStop(0, topColor);
        gradient.addColorStop(1, bottomColor);
        return gradient;
    }

    /**
     * Initialize Primary Water Level Trend Chart
     */
    function initRealTimeChart(canvasId = 'realtimeChart') {
        const canvas = document.getElementById(canvasId);
        if (!canvas || !window.Chart) return;
        const ctx = canvas.getContext('2d');

        const cyanGradient = createGradient(ctx, 'rgba(0, 229, 255, 0.35)', 'rgba(0, 229, 255, 0.01)');

        realTimeChart = new Chart(canvas, {
            type: 'line',
            data: {
                labels: [],
                datasets: [
                    {
                        label: 'ระดับน้ำตรวจวัด (เมตร)',
                        data: [],
                        borderColor: '#00e5ff',
                        backgroundColor: cyanGradient,
                        borderWidth: 2.8,
                        fill: true,
                        tension: 0.32,
                        pointRadius: 2.5,
                        pointHoverRadius: 7,
                        pointBackgroundColor: '#00e5ff',
                        pointBorderColor: '#ffffff',
                        pointBorderWidth: 1.5,
                        yAxisID: 'y'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: {
                        top: 12,
                        bottom: 6,
                        left: 4,
                        right: 88
                    }
                },
                animation: { duration: 350 },
                interaction: { mode: 'index', intersect: false },
                onClick: (event, activeElements) => {
                    if (activeElements && activeElements.length > 0) {
                        const idx = activeElements[0].index;
                        const pt = loadedPoints[idx];
                        if (pt && pt.timestamp && window.PhotoViewer) {
                            window.PhotoViewer.loadAtTimestamp(pt.timestamp);
                        }
                    }
                },
                plugins: {
                    legend: {
                        display: true,
                        position: 'top',
                        labels: {
                            color: '#e2e8f0',
                            font: { family: 'Inter, "Noto Sans Thai", sans-serif', size: 11, weight: '600' },
                            usePointStyle: true,
                            boxWidth: 8
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(10, 18, 35, 0.95)',
                        titleColor: '#f8fafc',
                        bodyColor: '#38bdf8',
                        borderColor: 'rgba(56, 189, 248, 0.4)',
                        borderWidth: 1,
                        padding: 12,
                        cornerRadius: 8,
                        callbacks: {
                            label: function(context) {
                                return ` ระดับน้ำ: ${context.parsed.y.toFixed(2)} เมตร`;
                            },
                            afterLabel: function() {
                                return '📸 คลิกเพื่อดูภาพถ่ายตรวจวัดจริง';
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: 'rgba(255, 255, 255, 0.05)' },
                        ticks: { color: 'rgba(226, 232, 240, 0.75)', maxTicksLimit: 12, font: { size: 10, family: 'Inter' } }
                    },
                    y: {
                        position: 'left',
                        min: 1.2,
                        max: 3.2,
                        grid: { color: 'rgba(255, 255, 255, 0.08)' },
                        ticks: {
                            color: '#38bdf8',
                            stepSize: 0.2,
                            font: { family: 'Inter', size: 11, weight: '600' },
                            callback: v => `${v.toFixed(2)} ม.`
                        },
                        title: { display: true, text: 'ระดับน้ำ (ม.รทก.)', color: '#38bdf8', font: { size: 11, weight: '600' } }
                    }
                }
            }
        });

        attachRangeControls();
        fetchHistory(currentStationId, currentRangeDays);
    }

    /**
     * Wire up Range filter buttons & Benchmark toggle
     */
    function attachRangeControls() {
        const rangeContainer = document.getElementById('historyRangeFilter');
        if (rangeContainer) {
            rangeContainer.querySelectorAll('.filter-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    rangeContainer.querySelectorAll('.filter-chip').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    const days = parseInt(btn.dataset.days || 1, 10);
                    currentRangeDays = days;
                    fetchHistory(currentStationId, days);
                });
            });
        }

        const chkMarkers = document.getElementById('chkShowFloodMarkers');
        if (chkMarkers) {
            chkMarkers.addEventListener('change', () => {
                showFloodMarkers = chkMarkers.checked;
                if (realTimeChart) realTimeChart.update();
            });
        }
    }

    /**
     * Fetch cleaned history & markers from API
     */
    async function fetchHistory(stationId = 'pathumthani', days = 1) {
        currentStationId = stationId;
        currentRangeDays = days;

        const now = Math.floor(Date.now() / 1000);
        const from = now - (days * 86400);

        try {
            // Fetch markers in parallel
            fetch(`./api/station.php?station=${stationId}&action=markers`)
                .then(r => r.ok ? r.json() : null)
                .then(mData => {
                    if (mData && Array.isArray(mData.markers)) {
                        stationMarkers = mData.markers;
                        if (realTimeChart) realTimeChart.update();
                    }
                })
                .catch(() => {});

            const resp = await fetch(`./api/station.php?station=${stationId}&action=history&from=${from}&to=${now}`);
            if (!resp.ok) throw new Error('Failed to load history');
            const data = await resp.json();

            const points = data.points || [];
            loadedPoints = points;

            if (points.length > 0) {
                renderHistoryOnChart(points, data.kpi);
            }
        } catch (err) {
            console.warn('[ChartsController] History fetch failed:', err);
        }
    }

    /**
     * Render cleaned historical points on Chart and update KPIs
     */
    function renderHistoryOnChart(points, serverKpi) {
        if (!realTimeChart) return;

        const labels = [];
        const levels = [];

        points.forEach(pt => {
            const dt = new Date(pt.timestamp * 1000);
            if (currentRangeDays <= 1) {
                labels.push(dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }));
            } else if (currentRangeDays <= 3) {
                labels.push(dt.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) + ' ' +
                            dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }));
            } else {
                labels.push(dt.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) + ' ' +
                            dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }));
            }
            levels.push(pt.level);
        });

        // Dynamic scale boundaries
        const minVal = Math.min(...levels);
        const maxVal = Math.max(...levels);

        // Adjust Y scale with breathing room
        if (realTimeChart.options.scales && realTimeChart.options.scales.y) {
            let yMin = Math.max(0, Math.floor((minVal - 0.25) * 10) / 10);
            let yMax = Math.ceil((maxVal + 0.35) * 10) / 10;
            
            // For Pathum Thani, make sure 2.20 and 2.50 thresholds fit
            if (currentStationId === 'pathumthani') {
                yMin = Math.min(yMin, 1.4);
                yMax = Math.max(yMax, 2.7);
            }

            realTimeChart.options.scales.y.min = yMin;
            realTimeChart.options.scales.y.max = yMax;
        }

        // Apply Warning/Critical color accent to line
        const latestLvl = levels[levels.length - 1] || 2.20;
        const ctx = realTimeChart.ctx;
        if (latestLvl >= 2.50) {
            realTimeChart.data.datasets[0].borderColor = '#ff3b30';
            realTimeChart.data.datasets[0].backgroundColor = createGradient(ctx, 'rgba(255, 59, 48, 0.4)', 'rgba(255, 59, 48, 0.02)');
            realTimeChart.data.datasets[0].pointBackgroundColor = '#ff3b30';
        } else if (latestLvl >= 2.20) {
            realTimeChart.data.datasets[0].borderColor = '#ffb020';
            realTimeChart.data.datasets[0].backgroundColor = createGradient(ctx, 'rgba(255, 176, 32, 0.35)', 'rgba(255, 176, 32, 0.02)');
            realTimeChart.data.datasets[0].pointBackgroundColor = '#ffb020';
        } else {
            realTimeChart.data.datasets[0].borderColor = '#00e5ff';
            realTimeChart.data.datasets[0].backgroundColor = createGradient(ctx, 'rgba(0, 229, 255, 0.35)', 'rgba(0, 229, 255, 0.01)');
            realTimeChart.data.datasets[0].pointBackgroundColor = '#00e5ff';
        }

        realTimeChart.data.labels = labels;
        realTimeChart.data.datasets[0].data = levels;
        realTimeChart.update();

        // Update 4 KPI Cards
        updateKpiCards(points, serverKpi);
    }

    /**
     * Compute and populate 4 KPI Cards above the chart
     */
    function updateKpiCards(points, serverKpi) {
        if (!points || points.length === 0) return;

        let maxPt = points[0];
        let minPt = points[0];
        let sum = 0;

        points.forEach(p => {
            sum += p.level;
            if (p.level > maxPt.level) maxPt = p;
            if (p.level < minPt.level) minPt = p;
        });

        const avg = sum / points.length;
        const current = points[points.length - 1];
        const first = points[0];
        const netChangeM = current.level - first.level;
        const netChangeCm = netChangeM * 100;

        // Estimate hourly rate across the selected timeframe
        const hours = (current.timestamp - first.timestamp) / 3600;
        const ratePerHourCm = hours > 0 ? (netChangeCm / hours) : 0;

        // Elements
        const elHigh = document.getElementById('kpiHighVal');
        const elHighTime = document.getElementById('kpiHighTime');
        const elLow = document.getElementById('kpiLowVal');
        const elLowTime = document.getElementById('kpiLowTime');
        const elAvg = document.getElementById('kpiAvgVal');
        const elChange = document.getElementById('kpiChangeVal');
        const elChangeRate = document.getElementById('kpiChangeRate');

        if (elHigh) elHigh.textContent = `${maxPt.level.toFixed(2)} ม.`;
        if (elHighTime) {
            const dt = new Date(maxPt.timestamp * 1000);
            elHighTime.textContent = dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        }

        if (elLow) elLow.textContent = `${minPt.level.toFixed(2)} ม.`;
        if (elLowTime) {
            const dt = new Date(minPt.timestamp * 1000);
            elLowTime.textContent = dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        }

        if (elAvg) elAvg.textContent = `${avg.toFixed(2)} ม.`;

        if (elChange) {
            const sign = netChangeCm >= 0 ? '+' : '';
            elChange.textContent = `${sign}${netChangeCm.toFixed(1)} cm`;
            elChange.className = 'kpi-value ' + (netChangeCm > 2 ? 'text-danger' : (netChangeCm < -2 ? 'text-success' : 'text-cyan'));
        }

        if (elChangeRate) {
            const rateSign = ratePerHourCm >= 0 ? '+' : '';
            elChangeRate.textContent = `${rateSign}${ratePerHourCm.toFixed(2)} cm/ชม.`;
        }

        // Also update standard header badges and gauge if present
        if (window.App && typeof window.App.updateOfficialWaterLevel === 'function') {
            window.App.updateOfficialWaterLevel(current, currentStationId);
        } else {
            const curLvlEl = document.getElementById('currentWaterLevel');
            if (curLvlEl) curLvlEl.textContent = current.level.toFixed(2);
        }
    }

    /**
     * Add real-time live reading to chart and buffer
     */
    function addRealTimeReading(level, rainfall = 0, timestamp = new Date()) {
        if (!realTimeChart) return;

        const ts = (timestamp instanceof Date ? timestamp : new Date(timestamp)).getTime() / 1000;
        loadedPoints.push({ timestamp: ts, level: level, measured: true });

        const timeStr = new Date(ts * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        realTimeChart.data.labels.push(timeStr);
        realTimeChart.data.datasets[0].data.push(level);

        if (realTimeChart.data.labels.length > 200) {
            realTimeChart.data.labels.shift();
            realTimeChart.data.datasets[0].data.shift();
            loadedPoints.shift();
        }

        realTimeChart.update('none');
        updateKpiCards(loadedPoints);
    }

    function updateStationData(stationId, points) {
        currentStationId = stationId;
        if (points && points.length > 0) {
            loadedPoints = points;
            renderHistoryOnChart(points);
        } else {
            fetchHistory(stationId, currentRangeDays);
        }
    }

    /**
     * Dual-Axis Historical Rainfall & Water Level Chart (Canvas 2)
     */
    function loadHistoricalData(chartCanvasId, readings) {
        const canvas = document.getElementById(chartCanvasId);
        if (!canvas || !window.Chart) return;
        const ctx = canvas.getContext('2d');

        const labels = readings.map(r => {
            const d = new Date(r.timestamp);
            return d.toLocaleDateString('th-TH', { day: '2-digit', month: 'short' }) + ' ' +
                   d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        });
        const levels = readings.map(r => r.level);
        const rains = readings.map(r => r.weather ? (r.weather.rainfallMm || 0) : 0);

        const greenGradient = createGradient(ctx, 'rgba(48, 209, 88, 0.3)', 'rgba(48, 209, 88, 0.01)');

        if (historicalChart) {
            historicalChart.data.labels = labels;
            historicalChart.data.datasets[0].data = levels;
            historicalChart.data.datasets[1].data = rains;
            historicalChart.update();
            return;
        }

        historicalChart = new Chart(canvas, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'ระดับน้ำ (เมตร)',
                        data: levels,
                        borderColor: '#30d158',
                        backgroundColor: greenGradient,
                        borderWidth: 2.8,
                        fill: true,
                        tension: 0.3,
                        pointRadius: 2.5,
                        pointHoverRadius: 6,
                        pointBackgroundColor: '#30d158',
                        pointBorderColor: '#ffffff',
                        pointBorderWidth: 1.5,
                        yAxisID: 'y'
                    },
                    {
                        label: 'ปริมาณฝน (มม.)',
                        data: rains,
                        type: 'bar',
                        backgroundColor: 'rgba(56, 189, 248, 0.45)',
                        borderColor: '#38bdf8',
                        borderWidth: 1.5,
                        yAxisID: 'yRain',
                        barThickness: 6
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        display: true,
                        position: 'top',
                        labels: {
                            color: '#e2e8f0',
                            font: { family: 'Inter, "Noto Sans Thai", sans-serif', size: 11, weight: '600' },
                            usePointStyle: true,
                            boxWidth: 8
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: 'rgba(226, 232, 240, 0.7)', font: { size: 10, family: 'Inter' } },
                        grid: { color: 'rgba(255,255,255,0.05)' }
                    },
                    y: {
                        position: 'left',
                        min: 1.0,
                        max: 3.2,
                        grid: { color: 'rgba(255, 255, 255, 0.08)' },
                        ticks: {
                            color: '#30d158',
                            stepSize: 0.2,
                            font: { family: 'Inter', size: 11, weight: '600' },
                            callback: v => `${v.toFixed(2)} ม.`
                        },
                        title: { display: true, text: 'ระดับน้ำ (ม.)', color: '#30d158', font: { size: 11, weight: '600' } }
                    },
                    yRain: {
                        position: 'right',
                        min: 0,
                        grid: { drawOnChartArea: false },
                        ticks: {
                            color: '#7dd3fc',
                            stepSize: 5,
                            font: { family: 'Inter', size: 10 },
                            callback: v => `${v} mm`
                        },
                        title: { display: true, text: 'ปริมาณฝน (มม.)', color: '#7dd3fc', font: { size: 11 } }
                    }
                }
            }
        });
    }

    return {
        initRealTimeChart,
        fetchHistory,
        addRealTimeReading,
        updateStationData,
        loadHistoricalData,
        updateKpiCards,
        getCurrentRangeDays: () => currentRangeDays,
        getCurrentStationId: () => currentStationId
    };
})();

window.ChartsController = ChartsController;
