/**
 * Pathum Thani Smart Water Level Monitoring System
 * Weather Service Adapter & UI Updater
 * 
 * Fetches real-time weather & rainfall data from /api/weather.php
 * Updates weather cards, rainfall indicators, and correlates with water level.
 */

const WeatherManager = (function() {
    let currentWeather = null;
    let pollTimer = null;
    let isFetching = false;
    let onWeatherUpdateCallbacks = [];

    /**
     * Map Weather Icon Code to FontAwesome icon class
     */
    function getFontAwesomeIcon(iconCode, rainIntensity) {
        if (rainIntensity >= 3) return 'fa-solid fa-cloud-showers-heavy text-danger';
        if (rainIntensity === 2) return 'fa-solid fa-cloud-rain text-warning';
        if (rainIntensity === 1) return 'fa-solid fa-cloud-sun-rain text-info';
        
        switch (iconCode) {
            case 'cloud-rain': return 'fa-solid fa-cloud-rain text-info';
            case 'cloud-bolt': return 'fa-solid fa-cloud-bolt text-warning';
            case 'sun': return 'fa-solid fa-sun text-warning';
            case 'cloud-sun': return 'fa-solid fa-cloud-sun text-info';
            case 'cloud': return 'fa-solid fa-cloud text-secondary';
            default: return 'fa-solid fa-cloud text-info';
        }
    }

    /**
     * Fetch weather from PHP proxy / cache endpoint
     */
    async function fetchWeather(forceRefresh = false) {
        if (isFetching) return;
        isFetching = true;

        const config = window.APP_CONFIG.weather;
        const url = `${config.apiUrl}?lat=${config.coords.lat}&lng=${config.coords.lng}` + (forceRefresh ? '&refresh=true' : '');

        try {
            const resp = await fetch(url);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = await resp.json();

            if (data && data.status === 'success') {
                currentWeather = data;
                updateUi(data);
                notifyListeners(data);

                // Update Health dot
                const elDot = document.getElementById('dotWeather');
                const elVal = document.getElementById('valWeather');
                if (elDot) elDot.className = 'health-dot green';
                if (elVal) {
                    elVal.textContent = 'ONLINE';
                    elVal.className = 'health-val text-success';
                }
            } else {
                throw new Error('Weather API returned invalid status');
            }
        } catch (err) {
            console.warn('[WeatherManager] Weather fetch failed, continuing without weather:', err);
            handleWeatherFailure();
        } finally {
            isFetching = false;
        }
    }

    /**
     * Handle Weather failure gracefully
     */
    function handleWeatherFailure() {
        const elStatus = document.getElementById('weatherStatusText');
        if (elStatus) elStatus.textContent = 'ไม่สามารถดึงข้อมูลสภาพอากาศได้';
        const elDot = document.getElementById('dotWeather');
        const elVal = document.getElementById('valWeather');
        if (elDot) elDot.className = 'health-dot yellow';
        if (elVal) {
            elVal.textContent = 'UNAVAILABLE';
            elVal.className = 'health-val text-warning';
        }
    }

    /**
     * Update Dashboard Weather Cards
     */
    function updateUi(data) {
        // Temperature
        const elTemp = document.getElementById('weatherTempVal');
        if (elTemp) elTemp.textContent = `${data.temperature.toFixed(1)} °C`;

        // Humidity
        const elHum = document.getElementById('weatherHumidityVal');
        if (elHum) elHum.textContent = `${data.humidity} %`;

        // Rainfall mm
        const elRain = document.getElementById('rainfallVal');
        if (elRain) elRain.textContent = `${data.rainfallMm.toFixed(1)}`;

        // Rain Status Thai
        const elRainStatus = document.getElementById('rainStatusText');
        if (elRainStatus) {
            elRainStatus.textContent = data.rainStatusTh || data.rainStatus;
            elRainStatus.className = 'rain-status-text ' + (data.rainIntensityLevel > 1 ? 'text-danger' : (data.rainIntensityLevel === 1 ? 'text-warning' : 'text-info'));
        }

        // Weather Condition Text (Combine Condition and Time)
        const elCond = document.getElementById('weatherConditionText');
        if (elCond) {
            const timeStr = data.updatedTime ? data.updatedTime.split(' ')[1] : '--:--';
            elCond.textContent = `${data.conditionTh || data.condition} (อัปเดต: ${timeStr})`;
        }

        // Weather Icon
        const elIcon = document.getElementById('weatherHeroIcon');
        if (elIcon) {
            elIcon.className = getFontAwesomeIcon(data.icon, data.rainIntensityLevel);
        }

        // Weather Status Subtitle (If exists)
        const elStatusText = document.getElementById('weatherStatusText');
        if (elStatusText) {
            elStatusText.textContent = `อัปเดตล่าสุด: ${data.updatedTime ? data.updatedTime.split(' ')[1] : '--:--'}`;
        }
    }

    /**
     * Register listeners for weather updates
     */
    function onUpdate(callback) {
        if (typeof callback === 'function') {
            onWeatherUpdateCallbacks.push(callback);
        }
    }

    function notifyListeners(data) {
        onWeatherUpdateCallbacks.forEach(cb => {
            try { cb(data); } catch (e) {}
        });
    }

    /**
     * Start background polling
     */
    function start() {
        fetchWeather();
        const interval = (window.APP_CONFIG && window.APP_CONFIG.weather) ? 
            window.APP_CONFIG.weather.pollIntervalMs : 300000;
        
        pollTimer = setInterval(() => {
            fetchWeather();
        }, interval);
    }

    function stop() {
        if (pollTimer) clearInterval(pollTimer);
    }

    return {
        start,
        stop,
        fetchWeather,
        onUpdate,
        getCurrentWeather: () => currentWeather
    };
})();

window.WeatherManager = WeatherManager;
