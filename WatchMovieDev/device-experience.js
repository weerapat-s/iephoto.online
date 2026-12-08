/* ==========================================================================
   WatchMovie — Pre-Entry Device Check, Adaptive UX/UI & Smart Movie Picker
   Supports: Phone (โทรศัพท์), iPad (แท็บเล็ต), Computer (คอมพิวเตอร์), TV (สมาร์ททีวี)
   ========================================================================== */
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory();
    } else {
        root.WM_DEVICE = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const STORAGE_KEY = 'wm_device_profile_v1';

    const DEVICE_PROFILES = {
        phone: {
            id: 'phone',
            label: 'โทรศัพท์มือถือ',
            shortLabel: 'โทรศัพท์',
            badge: 'โหมดโทรศัพท์ · กดง่ายมือเดียว',
            description: 'จัดปุ่มสำคัญไว้ด้านล่างจอ การ์ดขนาดพอดีสายตา ปิดป๊อปอัปซ้อนทับ และกดเลือกเล่นหรือดูตัวอย่างได้ทันทีด้วยนิ้วเดียว',
            hoverPreview: false,
            spatialNav: false,
            bottomNav: true,
            cardsPerRowHint: 2,
            pickerHint: 'แตะหมวดด่วนด้านล่างเพื่อคัดหนังพากย์ไทย หนังจบในเรื่องเดียว หรือเรื่องดูค้างไว้ทันที'
        },
        ipad: {
            id: 'ipad',
            label: 'iPad / แท็บเล็ต',
            shortLabel: 'iPad',
            badge: 'โหมด iPad · สัมผัสเต็มตา',
            description: 'กริด 3–4 คอลัมน์สำหรับจอสัมผัส ปัดเลื่อนแถวหนังลื่นไหล พร้อมปุ่มลัดเล่นทันทีและดูตัวอย่างบนการ์ดโดยไม่ต้องวางเมาส์',
            hoverPreview: false,
            spatialNav: false,
            bottomNav: false,
            cardsPerRowHint: 4,
            pickerHint: 'แตะตัวกรองด่วนเพื่อคัดเรื่องตามอารมณ์ หรือกดปุ่ม ▶ เล่นทันที / 🎬 ตัวอย่าง บนการ์ดแต่ละเรื่องได้เลย'
        },
        computer: {
            id: 'computer',
            label: 'คอมพิวเตอร์ / โน้ตบุ๊ก',
            shortLabel: 'Computer',
            badge: 'โหมดคอมพิวเตอร์ · โรงภาพยนตร์ครบฟังก์ชัน',
            description: 'แสดงพรีวิวด่วนเมื่อวางเมาส์ (Hover Card) ตารางหนังหลายคอลัมน์ และรองรับปุ่มลัดคีย์บอร์ดครบชุด',
            hoverPreview: true,
            spatialNav: false,
            bottomNav: false,
            cardsPerRowHint: 6,
            pickerHint: 'วางเมาส์เหนือเรื่องเพื่อดูพรีวิวด่วน หรือคลิกหมวดคัดกรองด้านล่างเพื่อหาหนังที่ตรงใจเร็วขึ้น'
        },
        tv: {
            id: 'tv',
            label: 'ทีวี / Smart TV',
            shortLabel: 'TV',
            badge: 'โหมดทีวี · รีโมต & จอใหญ่ 10 ฟุต',
            description: 'ขยายโปสเตอร์และตัวอักษรใหญ่ชัดเจน รองรับปุ่มลูกศร ↑ ↓ ← → และปุ่ม Enter บนรีโมตหรือคีย์บอร์ดเพื่อเลื่อนเลือกหนังทั้งหน้า',
            hoverPreview: false,
            spatialNav: true,
            bottomNav: false,
            cardsPerRowHint: 4,
            pickerHint: 'กดปุ่มลูกศร ← → ↑ ↓ เพื่อเลื่อนกรอบโฟกัสสีแดงไปที่หมวดหรือเรื่องที่ต้องการ แล้วกด Enter เพื่อเริ่มรับชม'
        }
    };

    function detectDeviceMode(env = {}) {
        const nav = typeof navigator !== 'undefined' ? navigator : {};
        const win = typeof window !== 'undefined' ? window : {};
        const ua = String(env.userAgent ?? nav.userAgent ?? '');
        const platform = String(env.platform ?? nav.platform ?? '');
        const maxTouchPoints = Number(env.maxTouchPoints ?? nav.maxTouchPoints ?? 0);
        const width = Number(env.width ?? win.innerWidth ?? 0);
        const coarsePointer = Boolean(
            env.coarsePointer ?? (typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches)
        );
        const canHover = Boolean(
            env.canHover ?? (typeof win.matchMedia === 'function' ? win.matchMedia('(hover: hover)').matches : true)
        );

        if (/\b(smart-?tv|tizen|web0s|webos|bravia|aft[a-z0-9]*|android\s*tv|googletv|appletv|crkey|roku|viera|netcast|hisense|vidaa|hbbtv|philipstv|opera\s*tv)\b/i.test(ua)) {
            return 'tv';
        }
        if (/\bipad\b/i.test(ua) || (/macintosh/i.test(ua || platform) && maxTouchPoints > 1)) {
            return 'ipad';
        }
        if (/\b(tablet|playbook|silk)\b/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
            return 'ipad';
        }
        if (/\b(iphone|ipod|windows phone|iemobile|blackberry|opera mini|mobile)\b/i.test(ua)) {
            return 'phone';
        }
        if (width > 0 && width < 680) {
            return 'phone';
        }
        if (coarsePointer && width >= 680 && width <= 1366) {
            return 'ipad';
        }
        if (width >= 1920 && !canHover && maxTouchPoints === 0) {
            return 'tv';
        }
        return 'computer';
    }

    function readSavedProfile(storage) {
        try {
            const raw = storage?.getItem(STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && DEVICE_PROFILES[parsed.mode]) {
                return parsed;
            }
        } catch (_) {}
        return null;
    }

    function saveProfile(storage, mode, autoDetected, confirmed = true) {
        const cleanMode = DEVICE_PROFILES[mode] ? mode : 'computer';
        const record = {
            mode: cleanMode,
            autoDetected: DEVICE_PROFILES[autoDetected] ? autoDetected : cleanMode,
            confirmed: Boolean(confirmed),
            updatedAt: Date.now()
        };
        try {
            storage?.setItem(STORAGE_KEY, JSON.stringify(record));
        } catch (_) {}
        return record;
    }

    function filterCatalogForQuickPicker(items, filterKey = 'all', context = {}) {
        const list = Array.isArray(items) ? items.slice() : [];
        const query = String(context.query || '').trim().toLowerCase();
        const watchProgress = context.watchProgress || {};
        const resolveProgress = context.resolveProgress;

        let filtered = list;
        if (filterKey === 'continue') {
            filtered = list.filter(item => {
                const saved = watchProgress[item.id];
                if (!saved) return false;
                if (typeof resolveProgress === 'function') {
                    const target = resolveProgress(item, saved);
                    return Boolean(target && !target.finished);
                }
                return !saved.completed && Number(saved.currentTime) > 0;
            }).sort((a, b) => (watchProgress[b.id]?.lastPlayed || 0) - (watchProgress[a.id]?.lastPlayed || 0));
        } else if (filterKey === 'thai-dub') {
            filtered = list.filter(item => item.hasThaiDub || (Array.isArray(item.tags) && item.tags.some(t => String(t).includes('พากย์ไทย'))));
        } else if (filterKey === 'local-direct') {
            filtered = list.filter(item => item.localMediaId || (Array.isArray(item.tags) && item.tags.includes('ไฟล์ในเครื่อง')));
        } else if (filterKey === 'movies-quick') {
            filtered = list.filter(item => item.type === 'movie' && !item.id.startsWith('harry-potter-'));
        } else if (filterKey === 'series-anime') {
            filtered = list.filter(item => item.type === 'series' || item.type === 'anime');
        } else if (filterKey === 'top-rated') {
            filtered = list
                .filter(item => Number.isFinite(parseFloat(item.rating)))
                .sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating));
        } else if (filterKey === 'new-arrivals') {
            filtered = list.sort((a, b) => {
                const ta = Date.parse(a.addedAt || a.catalogedAt || '') || 0;
                const tb = Date.parse(b.addedAt || b.catalogedAt || '') || 0;
                return tb - ta;
            });
        }

        if (query) {
            filtered = filtered.filter(item => {
                const haystack = [
                    item.title,
                    item.thaiTitle,
                    item.synopsis,
                    item.director,
                    ...(Array.isArray(item.tags) ? item.tags : []),
                    ...(Array.isArray(item.cast) ? item.cast : [])
                ].filter(Boolean).join(' ').toLowerCase();
                return haystack.includes(query);
            });
        }

        return filtered;
    }

    function findSpatialTarget(currentRect, candidates, direction) {
        if (!currentRect || !Array.isArray(candidates) || !candidates.length) return null;
        const cx = currentRect.left + currentRect.width / 2;
        const cy = currentRect.top + currentRect.height / 2;
        let best = null;
        let bestScore = Infinity;

        for (const item of candidates) {
            const r = item.rect;
            if (!r || (r.width === 0 && r.height === 0)) continue;
            const tx = r.left + r.width / 2;
            const ty = r.top + r.height / 2;
            const dx = tx - cx;
            const dy = ty - cy;

            if (direction === 'right' && dx <= 6) continue;
            if (direction === 'left' && dx >= -6) continue;
            if (direction === 'down' && dy <= 6) continue;
            if (direction === 'up' && dy >= -6) continue;

            let score;
            if (direction === 'left' || direction === 'right') {
                const primary = Math.abs(dx);
                const cross = Math.abs(dy);
                // Strongly prefer elements in the same horizontal band
                score = primary + cross * 3.5;
            } else {
                const primary = Math.abs(dy);
                const cross = Math.abs(dx);
                score = primary * 1.4 + cross * 0.85;
            }

            if (score < bestScore) {
                bestScore = score;
                best = item.element;
            }
        }
        return best;
    }

    return {
        STORAGE_KEY,
        DEVICE_PROFILES,
        detectDeviceMode,
        readSavedProfile,
        saveProfile,
        filterCatalogForQuickPicker,
        findSpatialTarget
    };
});
