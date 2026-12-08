const { test } = require('node:test');
const assert = require('node:assert/strict');
const D = require('../device-experience.js');

test('detectDeviceMode identifies Phone, iPad, Computer, and Smart TV accurately', () => {
    // Phone
    assert.equal(D.detectDeviceMode({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
        width: 390, coarsePointer: true, canHover: false, maxTouchPoints: 5
    }), 'phone');
    assert.equal(D.detectDeviceMode({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
        width: 412, coarsePointer: true, canHover: false, maxTouchPoints: 5
    }), 'phone');

    // iPad & iPadOS desktop-class UA with multi-touch
    assert.equal(D.detectDeviceMode({
        userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
        width: 820, coarsePointer: true, canHover: false, maxTouchPoints: 5
    }), 'ipad');
    assert.equal(D.detectDeviceMode({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        platform: 'MacIntel', width: 1024, coarsePointer: true, canHover: false, maxTouchPoints: 5
    }), 'ipad');

    // Smart TV
    assert.equal(D.detectDeviceMode({
        userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 SamsungBrowser/6.0 TV Safari/537.36',
        width: 1920, coarsePointer: false, canHover: false, maxTouchPoints: 0
    }), 'tv');
    assert.equal(D.detectDeviceMode({
        userAgent: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/108.0 Safari/537.36 WebAppManager',
        width: 1920, coarsePointer: false, canHover: false, maxTouchPoints: 0
    }), 'tv');

    // Computer
    assert.equal(D.detectDeviceMode({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        platform: 'MacIntel', width: 1440, coarsePointer: false, canHover: true, maxTouchPoints: 0
    }), 'computer');
});

test('saveProfile and readSavedProfile persist confirmed device mode and reject unknown modes', () => {
    const store = new Map();
    const storage = {
        getItem: k => store.get(k) || null,
        setItem: (k, v) => store.set(k, v)
    };
    assert.equal(D.readSavedProfile(storage), null);
    const saved = D.saveProfile(storage, 'ipad', 'computer', true);
    assert.equal(saved.mode, 'ipad');
    assert.equal(saved.autoDetected, 'computer');
    assert.equal(saved.confirmed, true);
    assert.equal(D.readSavedProfile(storage).mode, 'ipad');

    store.set(D.STORAGE_KEY, '{"mode":"invalid-device"}');
    assert.equal(D.readSavedProfile(storage), null);
});

test('filterCatalogForQuickPicker filters by mood/format and search query for fast movie selection', () => {
    const catalog = [
        {
            id: 'spider-man-brand-new-day', type: 'movie',
            title: 'Spider-Man: Brand New Day', thaiTitle: 'สไปเดอร์แมน แบรนด์ นิว เดย์',
            rating: '8.1', hasThaiDub: true, tags: ['Action', 'Sci-Fi', 'พากย์ไทย'],
            cast: ['ทอม ฮอลแลนด์'], addedAt: '2026-11-14T12:00:00Z'
        },
        {
            id: 'sasaki-to-pii-chan', type: 'anime',
            title: 'Sasaki to Pii-chan', thaiTitle: 'ซาซากิกับพีจัง',
            hasThaiDub: false, tags: ['Fantasy', 'ซับไทย'], addedAt: '2026-10-19T19:00:00Z'
        },
        {
            id: 'twenty-five-twenty-one', type: 'series',
            title: 'Twenty-Five Twenty-One', thaiTitle: 'ยี่สิบห้า ยี่สิบเอ็ด',
            rating: '8.7', hasThaiDub: true, tags: ['Drama', 'พากย์ไทย'], addedAt: '2026-10-10T00:00:00Z'
        },
        {
            id: 'swapped-2026', type: 'movie',
            title: 'Swapped', thaiTitle: 'สลับร่างผจญภัย (Swapped)',
            localMediaId: 'swapped-2026', hasThaiDub: true, tags: ['Animation', 'พากย์ไทย', 'ไฟล์ในเครื่อง'],
            addedAt: '2026-11-18T00:00:00Z'
        }
    ];

    assert.deepEqual(D.filterCatalogForQuickPicker(catalog, 'local-direct').map(x => x.id), [
        'swapped-2026'
    ]);
    assert.deepEqual(D.filterCatalogForQuickPicker(catalog, 'thai-dub').map(x => x.id), [
        'spider-man-brand-new-day', 'twenty-five-twenty-one', 'swapped-2026'
    ]);
    assert.deepEqual(D.filterCatalogForQuickPicker(catalog, 'movies-quick').map(x => x.id), [
        'spider-man-brand-new-day', 'swapped-2026'
    ]);
    assert.deepEqual(D.filterCatalogForQuickPicker(catalog, 'series-anime').map(x => x.id), [
        'sasaki-to-pii-chan', 'twenty-five-twenty-one'
    ]);
    assert.deepEqual(D.filterCatalogForQuickPicker(catalog, 'top-rated').map(x => x.id), [
        'twenty-five-twenty-one', 'spider-man-brand-new-day'
    ]);
    assert.deepEqual(D.filterCatalogForQuickPicker(catalog, 'new-arrivals').map(x => x.id), [
        'swapped-2026', 'spider-man-brand-new-day', 'sasaki-to-pii-chan', 'twenty-five-twenty-one'
    ]);
    assert.deepEqual(D.filterCatalogForQuickPicker(catalog, 'all', { query: 'ทอม ฮอลแลนด์' }).map(x => x.id), [
        'spider-man-brand-new-day'
    ]);
    assert.deepEqual(D.filterCatalogForQuickPicker(catalog, 'continue', {
        watchProgress: { 'sasaki-to-pii-chan': { currentTime: 180, completed: false, lastPlayed: 100 } }
    }).map(x => x.id), ['sasaki-to-pii-chan']);
});

test('findSpatialTarget navigates Left, Right, Up, and Down across 2D card grids for TV mode', () => {
    const r00 = { left: 0, top: 0, width: 200, height: 300 };
    const r01 = { left: 220, top: 0, width: 200, height: 300 };
    const r10 = { left: 0, top: 340, width: 200, height: 300 };
    const r11 = { left: 220, top: 340, width: 200, height: 300 };
    const candidates = [
        { element: 'c00', rect: r00 },
        { element: 'c01', rect: r01 },
        { element: 'c10', rect: r10 },
        { element: 'c11', rect: r11 }
    ];

    assert.equal(D.findSpatialTarget(r00, candidates, 'right'), 'c01');
    assert.equal(D.findSpatialTarget(r01, candidates, 'left'), 'c00');
    assert.equal(D.findSpatialTarget(r00, candidates, 'down'), 'c10');
    assert.equal(D.findSpatialTarget(r11, candidates, 'up'), 'c01');
});
