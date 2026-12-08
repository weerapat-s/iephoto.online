/* Calendar and countdown rules. All calendar boundaries use Asia/Bangkok. */
(function (root) {
    'use strict';
    const DAY = 86400000, OFFSET = 7 * 3600000;
    const categories = ['anime', 'movie', 'animation', 'series', 'important'];
    const dateKey = now => new Date(Number(now) + OFFSET).toISOString().slice(0, 10);
    function dayNumber(value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
        const parsed = Date.parse(`${value}T00:00:00Z`);
        return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value ? parsed / DAY : null;
    }
    const addDays = (date, amount) => new Date((dayNumber(date) + amount) * DAY).toISOString().slice(0, 10);
    function easter(year) {
        const a = year % 19, b = Math.floor(year / 100), c = year % 100;
        const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
        const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
        const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
        const month = Math.floor((h + l - 7 * m + 114) / 31), day = (h + l - 7 * m + 114) % 31 + 1;
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    function occurrence(festival, year) {
        const rule = festival.rule || {};
        let date;
        if (rule.kind === 'fixed') date = `${year}-${rule.monthDay}`;
        if (rule.kind === 'dated') date = rule.dates?.[year];
        if (rule.kind === 'easter') date = easter(year);
        if (rule.kind === 'weekday') {
            const first = new Date(Date.UTC(year, rule.month - 1, 1)).getUTCDay();
            const day = 1 + (rule.weekday - first + 7) % 7 + (rule.nth - 1) * 7;
            date = `${year}-${String(rule.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }
        if (dayNumber(date) === null) return null;
        return { ...festival, sourceUrl: festival.dateSources?.[year] || festival.sourceUrl, date, endDate: addDays(date, Math.max(0, Number(rule.durationDays || 1) - 1)), year };
    }
    function upcoming(calendar, now = Date.now()) {
        const today = dateKey(now), year = Number(today.slice(0, 4));
        return (calendar?.festivals || []).flatMap(festival => [year - 1, year, year + 1, year + 2]
            .map(y => occurrence(festival, y)).filter(event => event && event.endDate >= today))
            .map(event => ({ ...event, daysUntil: Math.max(0, dayNumber(event.date) - dayNumber(today)) }))
            .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    }
    function season(calendar, now = Date.now()) {
        const events = upcoming(calendar, now), today = dateKey(now);
        const candidates = events.filter(event => dayNumber(event.date) - dayNumber(today) <= 10);
        const active = candidates.find(event => event.date <= today && event.endDate >= today) || candidates[0] || null;
        return { active, next: events[0] || null, intensity: active ? Math.min(1, (100 - 9 * active.daysUntil) / 100) : 0, today };
    }
    function recommendations(data, festival, limit = 6) {
        if (!festival) return [];
        const seeds = festival.featuredIds || [], tags = festival.tags || [];
        const matches = (data || []).map((item, index) => {
            const itemTags = (item.tags || []).map(tag => String(tag).toLowerCase());
            const score = (seeds.includes(item.id) ? 100 - seeds.indexOf(item.id) : 0) + tags.filter(tag => itemTags.includes(tag.toLowerCase())).length;
            return { item, score, index };
        }).filter(result => result.score > 0 && result.item.seasons?.some(s => s.episodes?.length))
            .sort((a, b) => b.score - a.score || a.index - b.index);
        const groups = new Set();
        return matches.filter(({ item }) => {
            const group = item.id.startsWith('harry-potter') ? 'harry-potter' : item.id;
            if (groups.has(group)) return false;
            groups.add(group); return true;
        }).slice(0, limit).map(result => result.item);
    }
    function safeSource(value) {
        if (!String(value || '').trim()) return '';
        try {
            const url = new URL(value);
            if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href.length > 1200) return null;
            url.hash = '';
            return url.href.replace(/\/$/, '');
        } catch (_) { return null; }
    }
    function entry(input, now = Date.now()) {
        const title = String(input.title || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
        if (!title || title.length > 140) throw Error('กรอกชื่อไม่เกิน 140 ตัวอักษร');
        if (!categories.includes(input.category)) throw Error('เลือกประเภทการติดตาม');
        const sourceUrl = safeSource(input.sourceUrl);
        if (sourceUrl === null) throw Error('ใช้ลิงก์ https ที่ไม่มีข้อมูลเข้าสู่ระบบ');
        const date = String(input.date || ''), time = String(input.time || '');
        if (date && (dayNumber(date) === null || Number(date.slice(0, 4)) < 1900 || Number(date.slice(0, 4)) > 2200)) throw Error('ตรวจสอบวันที่อีกครั้ง');
        if (time && (!date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) throw Error('ระบุวันที่และเวลาไทยให้ถูกต้อง');
        return { id: String(input.id || `event-${now}-${Math.random().toString(36).slice(2, 10)}`).slice(0, 160), title, category: input.category,
            sourceUrl, date, time, festivalId: String(input.festivalId || '').slice(0, 80), updatedAt: now };
    }
    function resolveEntry(saved, calendar, now = Date.now()) {
        if (!saved.festivalId) return saved;
        const festival = calendar?.festivals?.find(event => event.id === saved.festivalId);
        const next = upcoming(calendar, now).find(event => event.id === saved.festivalId);
        return { ...saved, title: festival?.name || saved.title, date: next?.date || '', endDate: next?.endDate, sourceUrl: next?.sourceUrl || festival?.sourceUrl || saved.sourceUrl, time: '', year: next?.year };
    }
    function countdown(event, now = Date.now()) {
        if (!event?.date || dayNumber(event.date) === null) return { status: 'pending', label: 'รอยืนยันวัน', days: null };
        const delta = dayNumber(event.date) - dayNumber(dateKey(now));
        if (!event.time) {
            const today = dateKey(now);
            if (event.date <= today && (event.endDate || event.date) >= today) return { status: 'today', label: 'วันนี้', days: 0 };
            return { status: delta < 0 ? 'passed' : 'upcoming', days: Math.abs(delta), label: delta < 0 ? `ผ่านมาแล้ว ${-delta} วัน` : `อีก ${delta} วัน` };
        }
        const seconds = Math.ceil((Date.parse(`${event.date}T${event.time}:00+07:00`) - Number(now)) / 1000);
        if (seconds <= 0) return { status: 'passed', label: 'ถึงกำหนดแล้ว', days: 0, seconds: 0 };
        return { status: 'upcoming', days: Math.floor(seconds / 86400), hours: Math.floor(seconds % 86400 / 3600), minutes: Math.floor(seconds % 3600 / 60), seconds: seconds % 60,
            label: `อีก ${Math.floor(seconds / 86400)} วัน ${Math.floor(seconds % 86400 / 3600)} ชม. ${Math.floor(seconds % 3600 / 60)} นาที ${seconds % 60} วินาที` };
    }
    function readAccount(storage, uid) {
        if (!uid) return { entries: [], mode: 'auto', motion: true };
        try {
            const data = JSON.parse(storage.getItem(`wm_seasonal_v1:${uid}`) || '{}');
            const seen = new Set();
            const entries = (Array.isArray(data.entries) ? data.entries : []).slice(0, 200).flatMap(value => {
                try { const valid = entry(value, Number(value.updatedAt) || 0); if (seen.has(valid.id)) return []; seen.add(valid.id); return [valid]; } catch (_) { return []; }
            });
            return { entries, mode: data.mode === 'off' ? 'off' : 'auto', motion: data.motion !== false };
        } catch (_) { return { entries: [], mode: 'auto', motion: true }; }
    }
    const escapeICS = text => String(text || '').replace(/\\/g, '\\\\').replace(/[\r\n]+/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
    function foldLine(line) {
        let result = '', length = 0;
        for (const char of line) {
            const bytes = new TextEncoder().encode(char).length;
            if (length + bytes > 75) { result += '\r\n '; length = 1; }
            result += char; length += bytes;
        }
        return result;
    }
    function calendarFile(event, now = Date.now()) {
        if (dayNumber(event?.date) === null) throw Error('กำหนดวันก่อนเพิ่มลงปฏิทิน');
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WatchMovie//Countdown//TH', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
            `UID:${escapeICS(event.id)}@watchmovie.local`, `DTSTAMP:${new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`];
        if (event.time) lines.push(`DTSTART:${new Date(`${event.date}T${event.time}:00+07:00`).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`);
        else lines.push(`DTSTART;VALUE=DATE:${event.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(event.endDate || event.date, 1).replace(/-/g, '')}`);
        lines.push(`SUMMARY:${escapeICS(event.title || event.name)}`, `DESCRIPTION:${escapeICS('กำหนดการที่บันทึกใน WatchMovie ตรวจสอบแหล่งข้อมูลก่อนวันจริง')}`);
        if (safeSource(event.sourceUrl)) lines.push(`URL:${escapeICS(safeSource(event.sourceUrl))}`);
        lines.push('END:VEVENT', 'END:VCALENDAR');
        return lines.map(foldLine).join('\r\n') + '\r\n';
    }
    const api = { DAY, dateKey, dayNumber, addDays, occurrence, upcoming, season, recommendations, safeSource, entry, resolveEntry, countdown, readAccount, calendarFile };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.SeasonalCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
