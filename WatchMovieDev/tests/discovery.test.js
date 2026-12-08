const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('app.js', 'utf8');
function extract(start, end) {
    const offset = source.indexOf(`    function ${start}(`);
    return source.slice(offset, source.indexOf(`    function ${end}(`, offset));
}
function trailerFixture() {
    const calls = [], classes = new Set();
    const elements = { trailerTitle: {}, trailerYoutubeLink: {} };
    const context = {
        URL, state: { isPlaying: true, trailerReturnFocus: null },
        document: { activeElement: { isConnected: true, focus: () => calls.push('focus') },
            body: { classList: { contains: key => classes.has(key), add: key => classes.add(key), remove: key => classes.delete(key) } },
            getElementById: id => elements[id], createElement: () => ({}) },
        dom: { trailerDialog: { open: false, showModal() { this.open = true; }, close() { this.open = false; } },
            trailerStage: { children: [], replaceChildren(...nodes) { this.children = nodes; } } },
        playback: { pause: () => calls.push('pause') }, cancelAutoNextCountdown: () => calls.push('cancel')
    };
    vm.createContext(context);
    vm.runInContext(extract('getTrailerVideoId', 'setupTrailers'), context);
    return { context, calls, elements, classes };
}
test('trailers accept supported YouTube links and reject lookalike hosts and malformed IDs', () => {
    const { context: c } = trailerFixture();
    for (const url of ['Q7o7jkOlZMA', 'https://youtu.be/Q7o7jkOlZMA?t=1', 'https://www.youtube.com/watch?v=Q7o7jkOlZMA', 'https://www.youtube-nocookie.com/embed/Q7o7jkOlZMA', 'https://m.youtube.com/shorts/Q7o7jkOlZMA']) {
        assert.equal(c.getTrailerVideoId(url), 'Q7o7jkOlZMA');
    }
    for (const url of [null, {}, 'javascript:alert(1)', 'https://youtube.com.evil.test/watch?v=Q7o7jkOlZMA', 'https://youtube.com@evil.test/watch?v=Q7o7jkOlZMA', 'https://evil.test@youtube.com/watch?v=Q7o7jkOlZMA', 'https://youtube.com/watch?v=bad', 'https://youtube.com/embed/Q7o7jkOlZMA/extra']) {
        assert.equal(c.getTrailerVideoId(url), '');
    }
});
test('opening a trailer pauses the film and closing unloads the iframe and restores focus', () => {
    const { context: c, calls, elements, classes } = trailerFixture();
    c.openTrailer({ title: 'ประเสริฐ', trailerUrl: 'https://youtu.be/Q7o7jkOlZMA' });
    assert.ok(c.dom.trailerDialog.open);
    assert.ok(classes.has('trailer-open'));
    assert.deepEqual(calls, ['pause', 'cancel']);
    assert.equal(c.dom.trailerStage.children.length, 1);
    assert.match(c.dom.trailerStage.children[0].src, /^https:\/\/www.youtube-nocookie.com\/embed\/Q7o7jkOlZMA\?/);
    assert.equal(elements.trailerYoutubeLink.href, 'https://www.youtube.com/watch?v=Q7o7jkOlZMA');
    c.closeTrailer();
    assert.equal(c.dom.trailerStage.children.length, 0);
    assert.equal(c.dom.trailerDialog.open, false);
    assert.equal(classes.has('trailer-open'), false);
    assert.equal(calls.at(-1), 'focus');
    c.closeTrailer(); // Repeated close events are harmless.
    assert.equal(calls.filter(x => x === 'focus').length, 1);
});
test('missing trailers and signed-out users never create an external player', () => {
    const { context: c, classes } = trailerFixture();
    c.openTrailer({ title: 'No trailer' });
    assert.equal(c.dom.trailerStage.children.length, 0);
    classes.add('auth-required');
    c.openTrailer({ title: 'Film', trailerUrl: 'Q7o7jkOlZMA' });
    assert.equal(c.dom.trailerStage.children.length, 0);
});
function catalogFixture(data) {
    const context = { state: { data }, Date, Intl };
    vm.createContext(context);
    vm.runInContext(extract('catalogTimestamp', 'renderNewContentGrid'), context);
    return context;
}
test('new arrivals sort by import dates and saved legacy dates, without changing catalog order', () => {
    const items = [{ id: 'undated', type: 'movie' }, { id: 'old', type: 'movie', catalogedAt: '2026-10-09T00:00:00Z' }, { id: 'new', type: 'anime', addedAt: '2026-10-13T00:00:00Z' }, { id: 'broken', type: 'movie', addedAt: 'invalid' }];
    const c = catalogFixture(items);
    assert.deepEqual(Array.from(c.recentlyAddedItems(), x => x.id), ['new', 'old', 'undated', 'broken']);
    assert.deepEqual(Array.from(c.recentlyAddedItems('movie'), x => x.id), ['old', 'undated', 'broken']);
    assert.deepEqual(items.map(x => x.id), ['undated', 'old', 'new', 'broken']);
});
test('new badges expire after 30 days and never label undated or future items as new', () => {
    const c = catalogFixture([]), now = Date.parse('2026-10-13T00:00:00Z');
    assert.equal(c.isRecentlyAdded({ addedAt: '2026-10-13T00:00:00Z' }, now), true);
    assert.equal(c.isRecentlyAdded({ catalogedAt: '2026-10-09T00:00:00Z' }, now), true);
    assert.equal(c.isRecentlyAdded({ addedAt: '2026-09-13T00:00:00Z' }, now), false);
    assert.equal(c.isRecentlyAdded({ addedAt: '2026-10-14T00:00:00Z' }, now), false);
    assert.equal(c.isRecentlyAdded({}, now), false);
});
test('legacy dates are labelled as first seen and displayed in Bangkok time', () => {
    const c = catalogFixture([]);
    assert.match(c.catalogDateLabel({ addedAt: '2026-10-12T20:00:00Z' }), /^เพิ่มเมื่อ 13/);
    assert.match(c.catalogDateLabel({ catalogedAt: '2026-10-12T20:00:00Z' }), /^พบในคลังเมื่อ 13/);
    assert.equal(c.catalogDateLabel({}), '');
});
test('trailer metadata summary and modal actions distinguish promo trailers from playable catalog titles', () => {
    const { context: c, elements } = trailerFixture();
    const makeContainer = () => ({ children: [], hidden: false, replaceChildren(...nodes) { this.children = nodes; } });
    elements.trailerEyebrow = {};
    elements.trailerSubTitle = {};
    elements.trailerSynopsis = {};
    elements.trailerMetaBadges = makeContainer();
    elements.trailerCredits = makeContainer();
    elements.trailerTags = makeContainer();
    elements.trailerPrimaryActions = makeContainer();
    elements.trailerPlaylist = makeContainer();
    c.document.createElement = tag => ({
        tag, children: [], className: '', textContent: '', hidden: false,
        append(...nodes) { this.children.push(...nodes); },
        appendChild(node) { this.children.push(node); },
        setAttribute() {}, addEventListener() {}
    });
    c.state.data = [
        {
            id: 'spider-man-brand-new-day', type: 'movie',
            title: 'Spider-Man: Brand New Day', thaiTitle: 'สไปเดอร์แมน แบรนด์ นิว เดย์',
            year: '2026', rating: '8.1', ratingSource: 'Movie2FreeHD', maturity: 'PG-13',
            duration: '145 นาที', quality: 'HD 720p ตามต้นทาง', hasThaiDub: true,
            director: 'เดสติน แดเนียล เครตตัน', cast: ['ทอม ฮอลแลนด์'],
            trailerUrl: 'https://www.youtube.com/watch?v=Ac7C7JCm_zg',
            trailerLabel: 'ตัวอย่างทางการ · Sony Pictures Thailand (ซับไทย)',
            tags: ['Action', 'Sci-Fi', 'พากย์ไทย'],
            synopsis: 'ปีเตอร์ พาร์คเกอร์ เริ่มต้นบทใหม่ในมหานครนิวยอร์ก',
            seasons: [{ seasonNumber: 1, episodes: [{ epNumber: 1, title: 'Full Movie' }] }]
        },
        {
            id: 'kaiju-no-8', type: 'anime',
            title: 'Kaiju No. 8', thaiTitle: 'ไคจูหมายเลข 8',
            hasThaiDub: true, tags: ['Action', 'พากย์ไทย', 'ซับไทย'],
            seasons: [{ seasonNumber: 1, episodes: [{ epNumber: 1 }, { epNumber: 2 }] }]
        }
    ];
    c.state.myList = [];

    const promoMeta = c.summarizeTrailerMetadata({ heroPreview: true, title: 'ประเสริฐ', trailerUrl: 'Q7o7jkOlZMA' });
    assert.equal(promoMeta.isPromo, true);
    assert.equal(promoMeta.typeLabel, 'ตัวอย่างโปรโมต');
    assert.equal(promoMeta.rating, '');
    assert.equal(promoMeta.durationOrCount, '');

    const movieMeta = c.summarizeTrailerMetadata(c.state.data[0]);
    assert.equal(movieMeta.isPromo, false);
    assert.equal(movieMeta.typeLabel, 'ภาพยนตร์');
    assert.equal(movieMeta.durationOrCount, '145 นาที');
    assert.equal(movieMeta.audioLabel, 'พากย์ไทย');
    assert.equal(movieMeta.rating, '8.1');

    const animeMeta = c.summarizeTrailerMetadata(c.state.data[1]);
    assert.equal(animeMeta.durationOrCount, '1 ซีซั่น · 2 ตอน');
    assert.equal(animeMeta.audioLabel, 'พากย์ไทย & ซับไทย');
    assert.equal(c.getTrailerVideoId(c.resolveItemTrailerUrl(c.state.data[1])), 'V0OZWzTAqHg');

    // Movie filter includes FEATURED_TRAILER + spider-man-brand-new-day (2 items)
    assert.equal(c.getCatalogTrailerItems('movie').length, 2);
    assert.equal(c.getCatalogTrailerItems('series-anime').length, 1);

    // Promo trailer shows promo note instead of fake full-movie playback buttons
    c.openTrailer({ heroPreview: true, title: 'ประเสริฐ', trailerUrl: 'Q7o7jkOlZMA' });
    assert.equal(elements.trailerPrimaryActions.children.length, 1);
    assert.equal(elements.trailerPrimaryActions.children[0].className, 'trailer-promo-note');

    // Playable movie trailer shows full-movie play, detail, and My List buttons + credits
    c.openTrailer(c.state.data[0]);
    assert.equal(elements.trailerPrimaryActions.children.length, 3);
    assert.equal(elements.trailerPrimaryActions.children[0].id, 'btnTrailerPlayFull');
    assert.equal(elements.trailerCredits.hidden, false);
    assert.ok(elements.trailerMetaBadges.children.some(pill => pill.textContent === '145 นาที'));
});
