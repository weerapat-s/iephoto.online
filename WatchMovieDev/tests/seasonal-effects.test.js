const { test } = require('node:test');
const assert = require('node:assert/strict');
const Effects = require('../seasonal-effects.js');
function fixture() {
    let time = 0, serial = 0, blocked = false;
    const jobs = new Map(), listeners = {};
    class Element {
        constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; this.hidden = false; this.className = ''; this.properties = {}; this.style = { setProperty: (key, value) => this.properties[key] = value }; this.classList = { contains: value => this.className.split(' ').includes(value), add: value => { if (!this.classList.contains(value)) this.className += ' ' + value; }, remove: value => { this.className = this.className.split(' ').filter(word => word !== value).join(' '); } }; }
        appendChild(child) { this.children.push(child); child.parent = this; }
        setAttribute(key, value) { this[key] = value; }
        remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
    }
    const query = { matches: false, addEventListener: (_, callback) => listeners.motion = callback };
    const document = { body: new Element('body'), hidden: false, createElement: tag => new Element(tag), querySelector: () => blocked, addEventListener: (event, callback) => listeners[event] = callback };
    const window = { matchMedia: () => query, addEventListener: (event, callback) => listeners[event] = callback };
    const effects = new Effects({ document, window, random: () => 0, now: () => time, setTimeout: (callback, delay) => { jobs.set(++serial, { callback, at: time + delay }); return serial; }, clearTimeout: id => jobs.delete(id) });
    function advance(delta) {
        const end = time + delta;
        while (true) {
            const next = [...jobs].filter(([, job]) => job.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) break;
            time = next[1].at; jobs.delete(next[0]); next[1].callback();
        }
        time = end;
    }
    const update = patch => effects.update({ enabled: true, themeId: 'halloween', strength: 1, motion: true, ...patch });
    return { effects, document, query, jobs, listeners, advance, update, block: value => blocked = value };
}
test('ghosts appear for eight seconds with at least 65 seconds between appearances and cycle corners', () => {
    const f = fixture(); f.update(); assert.equal(f.jobs.size, 1);
    f.advance(19999); assert.ok(!f.effects.ghost.classList.contains('is-peeking'));
    f.advance(1); assert.match(f.effects.ghost.className, /ghost-corner-0 is-peeking/);
    f.advance(8000); assert.ok(!f.effects.ghost.classList.contains('is-peeking'));
    f.advance(56999); assert.ok(!f.effects.ghost.classList.contains('is-peeking'));
    f.advance(1); assert.match(f.effects.ghost.className, /ghost-corner-1 is-peeking/);
    f.advance(65000); assert.match(f.effects.ghost.className, /ghost-corner-2 is-peeking/);
    f.advance(65000); assert.match(f.effects.ghost.className, /ghost-corner-3 is-peeking/);
});
test('snow stays bounded, grows gradually and cannot capture input or accessibility focus', () => {
    const f = fixture(); f.update({ themeId: 'christmas', strength: .1 });
    assert.equal(f.effects.host.children[4].children.length, 6);
    f.update({ themeId: 'christmas', strength: 1 });
    assert.equal(f.effects.host.children[4].children.length, 22);
    assert.equal(f.effects.host.inert, true); assert.equal(f.effects.host['aria-hidden'], 'true'); assert.equal(f.document.body.children.length, 1);
});
test('account preference and system reduced motion retain static corners only', () => {
    const f = fixture(); f.update({ themeId: 'christmas', motion: false }); assert.equal(f.effects.host.children.length, 4); assert.equal(f.jobs.size, 0);
    f.update(); f.query.matches = true; f.listeners.motion(); assert.equal(f.effects.ghost, null); assert.equal(f.effects.host.children.length, 4); assert.equal(f.jobs.size, 0);
});
test('playback, dialogs and hidden pages stop timers and conceal effects until safe to resume', () => {
    const f = fixture(); f.update({ preview: true }); f.advance(1200); assert.match(f.effects.ghost.className, /is-peeking/);
    f.block(true); f.effects.sync(); assert.equal(f.effects.host.hidden, true); assert.equal(f.jobs.size, 0);
    f.advance(120000); assert.ok(!f.effects.ghost.classList.contains('is-peeking'));
    f.block(false); f.effects.sync(); assert.equal(f.effects.host.hidden, false); assert.equal(f.jobs.size, 1);
    f.document.hidden = true; f.listeners.visibilitychange(); assert.equal(f.jobs.size, 0);
    f.document.hidden = false; f.document.body.className = 'netflix-cinema-active'; f.effects.sync(); assert.equal(f.effects.host.hidden, true);
    f.document.body.className = 'auth-required'; f.effects.sync(); assert.equal(f.effects.host.hidden, true);
});
test('turning a theme off removes all particles and rejects pending ghost callbacks', () => {
    const f = fixture(); f.update(); const stale = [...f.jobs.values()][0].callback;
    f.update({ enabled: false }); stale(); f.advance(200000);
    assert.equal(f.effects.host, null); assert.equal(f.document.body.children.length, 0); assert.equal(f.jobs.size, 0);
});
test('reapplying an unchanged theme does not restart the ghost schedule', () => {
    const f = fixture(); f.update(); f.advance(10000); f.update(); f.advance(10000);
    assert.match(f.effects.ghost.className, /is-peeking/); assert.equal(f.jobs.size, 1);
});
