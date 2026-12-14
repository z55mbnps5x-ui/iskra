/*! https://github.com/HayimBarukh/Lampa/blob/4cd0dc409913758501e29df9900b87d4623c8e16/plugins/trakt-russian-titles.js
MIT License

Copyright (c) 2026 HayimBarukh

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
/* Trakt Russian Titles for Lampa. Independent companion to LampaME TraktTV. MIT. */
(function () {
    'use strict';

    var lampa = window.Lampa;
    if (!lampa || window.traktRussianTitles) return;
    if (typeof MutationObserver !== 'function' || typeof IntersectionObserver !== 'function') return;
    window.traktRussianTitles = true;

    var limit = 4;
    var cache = new Map();
    var queue = [];
    var active = 0;
    var scheduled = new WeakMap();
    var cardSelector = '.card';
    var screenPattern = /^(?:trakt_|trakttv_)/;

    function lookup(card) {
        var data = card.card_data;
        if (!data || typeof data !== 'object') return null;
        var ids = data.ids || {};
        var current;
        try { current = lampa.Activity.active(); } catch (_) {}
        if (!(ids.trakt || data.source === 'trakttv' || card.closest('.trakt-ru-line') ||
            current && (current.source === 'trakttv' || screenPattern.test(current.component || '')))) return null;

        var type = data.card_type || data.method || data.type || '';
        if (type === 'show' || type === 'series') type = 'tv';
        if (type !== 'tv' && type !== 'movie') return null;
        var id = String(ids.tmdb || data.id || '');
        if (!/^[1-9][0-9]*$/.test(id)) return null;
        return { type: type, id: id, data: data, key: type + ':' + id };
    }

    function scan(root) {
        if (!root || root.nodeType !== 1) return;
        if (root.matches(cardSelector)) observe(root);
        root.querySelectorAll(cardSelector).forEach(observe);
    }

    function observe(card) {
        var target = lookup(card);
        if (target && scheduled.get(card) !== target.data) visible.observe(card);
    }

    function request(target, done) {
        var settled = false;
        function finish(title, ttl) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            done(title, ttl);
        }
        var timer = setTimeout(function () { finish('', 30000); }, 6000);
        try {
            var endpoint = target.type + '/' + target.id + '?api_key=' +
                encodeURIComponent(lampa.TMDB.key()) + '&language=ru-RU&append_to_response=translations';
            new lampa.Reguest().silent(lampa.TMDB.api(endpoint), function (result) {
                var key = target.type === 'movie' ? 'title' : 'name';
                var entries = result && result.translations && result.translations.translations;
                var russian = Array.isArray(entries) ? entries.filter(function (entry) {
                    return entry && entry.iso_639_1 === 'ru' && entry.data &&
                        typeof entry.data[key] === 'string' && entry.data[key].trim();
                }) : [];
                var best = russian.find(function (entry) { return entry.iso_3166_1 === 'RU'; }) || russian[0];
                var title = best ? best.data[key] : '';
                // Some Lampa-compatible gateways do not return appended translations.
                if (!Array.isArray(entries) && result && /[А-Яа-яЁё]/.test(result[key] || '')) title = result[key];
                finish(typeof title === 'string' ? title.trim() : '', 3600000);
            }, function () { finish('', 30000); });
        } catch (_) { finish('', 30000); }
    }

    function run() {
        while (active < limit && queue.length) {
            var entry = queue.shift();
            if (!entry.cards.some(function (item) { return item.card.isConnected; })) {
                cache.delete(entry.target.key);
                continue;
            }
            active++;
            dispatch(entry);
        }
    }

    function apply(item, title) {
        if (!title || !item.card.isConnected || item.card.card_data !== item.data) return;
        var caption = item.card.querySelector('.card__title, .card__name');
        if (caption && !caption.firstElementChild && caption.textContent !== title) caption.textContent = title;
    }

    function dispatch(entry) {
        request(entry.target, function (title, ttl) {
            active--;
            entry.cards.forEach(function (item) { apply(item, title); });
            cache.delete(entry.target.key);
            cache.set(entry.target.key, { title: title, until: Date.now() + ttl });
            if (cache.size > 600) {
                for (var pair of cache) {
                    if (!pair[1].cards) { cache.delete(pair[0]); break; }
                }
            }
            run();
        });
    }

    function translate(card) {
        var target = lookup(card);
        if (!target || scheduled.get(card) === target.data) return;
        scheduled.set(card, target.data);
        var item = { card: card, data: target.data };
        var entry = cache.get(target.key);
        if (entry && entry.cards) entry.cards.push(item);
        else if (entry && entry.until > Date.now()) apply(item, entry.title);
        else {
            entry = { target: target, cards: [item] };
            cache.set(target.key, entry);
            queue.push(entry);
            run();
        }
    }

    var visible = new IntersectionObserver(function (records) {
        records.forEach(function (record) {
            if (!record.isIntersecting) return;
            visible.unobserve(record.target);
            translate(record.target);
        });
    });

    if (lampa.Listener && typeof lampa.Listener.follow === 'function') {
        lampa.Listener.follow('line', function (event) {
            if (!event || event.type !== 'create' || !event.data || !event.data.trakt_line ||
                !event.line || typeof event.line.render !== 'function') return;
            var node = event.line.render(true);
            node = node && (node.nodeType ? node : node[0]);
            if (node && node.classList) {
                node.classList.add('trakt-ru-line');
                scan(node);
            }
        });
    }

    var changes = new MutationObserver(function (records) {
        records.forEach(function (record) {
            record.removedNodes.forEach(function (root) {
                if (root.nodeType !== 1 || root.isConnected) return;
                if (root.matches(cardSelector)) visible.unobserve(root);
                root.querySelectorAll(cardSelector).forEach(function (card) { visible.unobserve(card); });
            });
            record.addedNodes.forEach(scan);
        });
    });
    changes.observe(document.documentElement, { childList: true, subtree: true });
    scan(document.documentElement);
})();
