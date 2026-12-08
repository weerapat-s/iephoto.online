/* Decorative effects: bounded particles, infrequent friendly ghosts, no playback overlay. */
(function (root) {
    'use strict';
    const art = {
        web: '<path d="M2 2v88M2 2h88M2 2l74 74M2 24q11 0 16-7M2 48q27 0 33-16M2 74q42 0 53-22M24 2q0 11-7 16M48 2q0 27-16 33M74 2q0 42-22 53" fill="none" stroke="currentColor" stroke-width="1.4"/>',
        pumpkin: '<path d="M47 25q-9-20 7-21" fill="none" stroke="#92b399" stroke-width="5"/><path d="M48 28C-9-4-7 89 46 81c53 8 63-85 2-53Z" fill="currentColor"/><path d="M45 30q-22 28 0 48m5-48q22 28 0 48" fill="none" stroke="#704728" stroke-width="2" opacity=".5"/><path d="m24 48 11-4 1 11m34-7-11-4-1 11" fill="#352430"/><path d="M34 63q14 13 28-2" fill="none" stroke="#352430" stroke-width="3"/>',
        fir: '<path d="m47 5 24 27H59l24 25H66l25 28H3l25-28H11l24-25H23Z" fill="currentColor"/><path d="M40 84h14v10H40Z" fill="#c4aa81"/><circle cx="40" cy="39" r="3" fill="#f6d597"/><circle cx="57" cy="62" r="3" fill="#e7a6ac"/><circle cx="32" cy="72" r="3" fill="#f6d597"/>',
        gift: '<path d="M20 46h60v40H20ZM15 35h70v14H15Z" fill="currentColor"/><path d="M46 35h9v51h-9Z" fill="#f0d4a0"/><path d="M49 35C10 34 28 3 49 35Zm2 0C90 34 72 3 51 35Z" fill="none" stroke="#f0d4a0" stroke-width="5"/>',
        heart: '<path d="M48 78 18 48C-6 22 31-2 48 23 66-2 103 22 79 48Z" fill="currentColor" opacity=".9"/>',
        water: '<path d="M48 4C36 27 13 44 13 65a35 35 0 0 0 70 0C83 44 60 27 48 4Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M29 62q0 21 18 23" fill="none" stroke="currentColor" stroke-width="3"/>',
        lantern: '<path d="M38 5h23m-12 0v14m-13 63h26m-13 0v14M49 20C-4 20-4 77 49 77s53-57 0-57Zm0 0c-24 0-24 57 0 57s24-57 0-57Z" fill="none" stroke="currentColor" stroke-width="3"/>',
        lotus: '<path d="M49 73C15 66 9 42 12 30 32 31 45 43 49 73Zm0 0c34-7 40-31 37-43-20 1-33 13-37 43Zm0 0C29 53 30 35 49 14c19 21 20 39 0 59ZM8 84q42 17 82 0" fill="none" stroke="currentColor" stroke-width="3"/>',
        star: '<path d="m48 5 11 29 32 2-25 20 7 31-25-17-25 17 7-31L5 36l32-2Z" fill="none" stroke="currentColor" stroke-width="2"/>'
    };
    const ghostArt = '<svg viewBox="0 0 100 115" xmlns="http://www.w3.org/2000/svg"><path d="M18 100V48a32 32 0 0 1 64 0v52l-11-9-11 10-11-10-11 10-10-10Z" fill="#f1eaf8" stroke="#c6b6dc" stroke-width="2"/><ellipse cx="39" cy="50" rx="4" ry="6" fill="#534363"/><ellipse cx="64" cy="50" rx="4" ry="6" fill="#534363"/><path d="M46 65q5 6 11 0" fill="none" stroke="#7b627e" stroke-width="3" stroke-linecap="round"/><ellipse cx="29" cy="63" rx="7" ry="4" fill="#eebbcf" opacity=".7"/><ellipse cx="74" cy="63" rx="7" ry="4" fill="#eebbcf" opacity=".7"/><path d="M18 70 9 61m73 9 9-9" stroke="#f1eaf8" stroke-width="7" stroke-linecap="round"/></svg>';
    const svg = name => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${art[name] || art.star}</svg>`;
    class SeasonalEffects {
        constructor({ document = root.document, window = root, random = Math.random, now = Date.now, setTimeout = root.setTimeout.bind(root), clearTimeout = root.clearTimeout.bind(root) } = {}) {
            Object.assign(this, { document, window, random, now, setTimeout, clearTimeout });
            this.settings = {}; this.generation = 0; this.nextGhostAt = 0; this.key = '';
            this.motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
            this.sync = this.sync.bind(this);
            document.addEventListener('visibilitychange', this.sync);
            window.addEventListener('pageshow', this.sync);
            window.addEventListener('pagehide', () => this.pause());
            this.motionQuery?.addEventListener?.('change', () => { this.key = ''; this.update(this.settings); });
            if (window.MutationObserver) {
                this.observer = new window.MutationObserver(records => {
                    if (records.some(record => record.target === document.body || record.attributeName === 'open')) this.sync();
                });
                this.observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class', 'open'] });
            }
        }
        canRun() {
            const body = this.document.body;
            return !!this.settings.enabled && !this.document.hidden && !body.classList.contains('auth-required') && !body.classList.contains('netflix-cinema-active') && !this.document.querySelector('dialog[open], #section-detail.active');
        }
        motionAllowed() { return this.settings.motion !== false && !this.motionQuery?.matches; }
        update(settings) {
            this.settings = { ...settings };
            if (!settings.enabled || !settings.themeId) { this.clear(); return; }
            const strength = Math.max(.1, Math.min(1, Number(settings.strength) || .1));
            const count = Math.ceil(4 + strength * 18);
            const key = `${settings.themeId}:${this.motionAllowed()}:${count}`;
            if (key !== this.key) {
                this.clear(); this.key = key;
                const host = this.document.createElement('div'); host.id = 'seasonalEffects'; host.className = 'seasonal-effects'; host.dataset.theme = settings.themeId;
                host.setAttribute('aria-hidden', 'true'); host.inert = true;
                const types = settings.themeId === 'halloween' ? ['web', 'web', 'pumpkin', 'pumpkin'] : settings.themeId === 'christmas' ? ['fir', 'fir', 'gift', 'gift'] : [settings.motif, settings.motif, settings.motif, settings.motif];
                types.forEach((name, index) => {
                    const corner = this.document.createElement('div'); corner.className = `seasonal-corner corner-${index}`; corner.innerHTML = svg(name); host.appendChild(corner);
                });
                if (settings.themeId === 'christmas' && this.motionAllowed()) {
                    const snow = this.document.createElement('div'); snow.className = 'seasonal-snow';
                    for (let i = 0; i < count; i++) {
                        const flake = this.document.createElement('i'); flake.style.setProperty('--snow-x', `${this.random() * 100}%`);
                        flake.style.setProperty('--snow-size', `${2 + this.random() * 4}px`); flake.style.setProperty('--snow-duration', `${12 + this.random() * 14}s`);
                        flake.style.setProperty('--snow-delay', `${-this.random() * 25}s`); flake.style.setProperty('--snow-drift', `${this.random() * 100 - 50}px`); snow.appendChild(flake);
                    }
                    host.appendChild(snow);
                }
                if (settings.themeId === 'halloween' && this.motionAllowed()) {
                    this.ghost = this.document.createElement('div'); this.ghost.className = 'seasonal-ghost ghost-corner-0'; this.ghost.innerHTML = ghostArt; host.appendChild(this.ghost);
                    this.ghostCorner = 0; this.nextGhostAt = this.now() + (settings.preview ? 1200 : 20000 + this.random() * 15000);
                }
                this.host = host; this.document.body.appendChild(host);
            }
            this.sync();
        }
        pause() {
            this.generation++;
            this.clearTimeout(this.ghostTimer); this.clearTimeout(this.hideTimer); this.ghostTimer = null; this.hideTimer = null;
            if (this.host) { this.host.hidden = true; this.host.classList.add('effects-paused'); }
            this.ghost?.classList.remove('is-peeking');
        }
        sync() {
            if (!this.host) return;
            if (!this.canRun()) { this.pause(); return; }
            this.host.hidden = false; this.host.classList.remove('effects-paused');
            if (!this.ghost || this.ghostTimer || this.hideTimer || !this.motionAllowed()) return;
            const generation = this.generation;
            this.ghostTimer = this.setTimeout(() => {
                this.ghostTimer = null;
                if (generation !== this.generation || !this.canRun()) return;
                this.ghost.className = `seasonal-ghost ghost-corner-${this.ghostCorner++ % 4} is-peeking`;
                this.nextGhostAt = this.now() + 65000 + this.random() * 40000;
                this.hideTimer = this.setTimeout(() => {
                    this.hideTimer = null;
                    if (generation !== this.generation) return;
                    this.ghost?.classList.remove('is-peeking'); this.sync();
                }, 8000);
            }, Math.max(1200, this.nextGhostAt - this.now()));
        }
        clear() {
            this.pause(); this.host?.remove(); this.host = null; this.ghost = null; this.key = ''; this.nextGhostAt = 0;
        }
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = SeasonalEffects;
    else root.SeasonalEffects = SeasonalEffects;
})(typeof window !== 'undefined' ? window : globalThis);
