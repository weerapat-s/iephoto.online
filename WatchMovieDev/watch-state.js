/* Stable episode bookmarks; shared by the viewer, cloud sync and Node tests. */
(function (root) {
    'use strict';
    const key = (season, episode) => `${season}:${episode}`;
    const stamp = value => Number(value?.lastPlayed) || 0;
    const completed = value => value?.completed === true || (value?.completed === undefined && value?.percent >= 98);
    function bookmark(record, season, episode) {
        const saved = record?.episodes?.[key(season, episode)] ||
            (String(record?.seasonNumber) === String(season) && String(record?.epNumber) === String(episode) ? record : null);
        return saved || null;
    }
    function resolve(item, record) {
        const all = (item?.seasons || []).flatMap((season, seasonIndex) =>
            (season.episodes || []).map((episode, epIndex) => ({ season, episode, seasonIndex, epIndex })));
        if (!all.length) return null;
        let index = record ? all.findIndex(target => String(target.season.seasonNumber) === String(record.seasonNumber) &&
            (record.epNumber != null ? String(target.episode.epNumber) === String(record.epNumber) : target.epIndex === record.epIndex)) : 0;
        const missing = index < 0;
        if (missing) index = 0;
        let next = false;
        if (!missing && completed(record)) {
            if (index + 1 === all.length) return { ...all[index], resume: 0, finished: true, next: false };
            index++; next = true;
        }
        const target = all[index];
        const saved = bookmark(record, target.season.seasonNumber, target.episode.epNumber) ||
            (!missing && !next && record?.epNumber == null ? record : null);
        const resume = !missing && !completed(saved) && Number.isFinite(saved?.currentTime) ? Math.max(0, saved.currentTime) : 0;
        return { ...target, resume, finished: false, next, missing, saved };
    }
    function capture(record, season, episode, epIndex, snapshot, now, ended = false) {
        if (!snapshot?.ready || !Number.isFinite(snapshot.duration) || snapshot.duration <= 0 ||
            !Number.isFinite(snapshot.currentTime) || snapshot.currentTime < 0) return record;
        // Metadata/handshake at time zero must never erase a real bookmark.
        if (snapshot.currentTime < 1 && !ended) return record;
        const time = Math.min(snapshot.duration, snapshot.currentTime);
        if (String(record?.seasonNumber) === String(season) && String(record?.epNumber) === String(episode.epNumber) &&
            record.currentTime === time && record.duration === snapshot.duration && record.completed === ended) return record;
        const saved = { seasonNumber: season, epNumber: episode.epNumber, epIndex, epTitle: episode.title || '',
            currentTime: time, duration: snapshot.duration, percent: time / snapshot.duration * 100,
            completed: ended, lastPlayed: now };
        const episodes = { ...(record?.episodes || {}) };
        if (record?.epNumber != null) {
            const { episodes: ignored, ...legacy } = record;
            episodes[key(record.seasonNumber, record.epNumber)] ||= legacy;
        }
        episodes[key(season, episode.epNumber)] = saved;
        return { ...saved, episodes };
    }
    function merge(left = {}, right = {}) {
        const result = {};
        for (const id of new Set([...Object.keys(left || {}), ...Object.keys(right || {})])) {
            const a = left?.[id], b = right?.[id];
            const latest = stamp(a) > stamp(b) ? a : b || a;
            const episodes = {};
            for (const record of [a, b]) {
                if (!record) continue;
                const entries = { ...(record.episodes || {}) };
                if (record.epNumber != null) { const { episodes: ignored, ...flat } = record; entries[key(record.seasonNumber, record.epNumber)] = flat; }
                for (const [k, value] of Object.entries(entries)) if (!episodes[k] || stamp(value) >= stamp(episodes[k])) episodes[k] = value;
            }
            result[id] = { ...latest, episodes };
        }
        return result;
    }
    const api = { key, completed, bookmark, resolve, capture, merge };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.WatchState = api;
})(typeof window !== 'undefined' ? window : globalThis);
