(function () {
    'use strict';

    if (!window.Lampa) return;

    function catalogPath(url) {
        if (!url || !Lampa.TMDB || !Lampa.TMDB.api) return '';
        var base = Lampa.TMDB.api('').split('?')[0];
        if (!base || url.indexOf(base) !== 0) return '';
        var path = url.slice(base.length).split('?')[0].replace(/^\/+|\/+$/g, '');
        return /^(discover\/(movie|tv)|trending\/(movie|tv|all)\/(day|week)|(movie|tv)\/(popular|top_rated|upcoming|now_playing|on_the_air|airing_today))$/.test(path) ? path : '';
    }

    function applyPreFilters(url) {
        var path = catalogPath(url);
        if (path.indexOf('discover/') !== 0) return url;
        var options = {
            'vote_count.gte': '1',
            'vote_average.gte': '5',
            'include_adult': 'false',
            'without_genres': '10763,10764,10766,10767',
            'without_keywords': '346488,158718,41278,210024'
        };
        options[path === 'discover/tv' ? 'first_air_date.gte' : 'primary_release_date.gte'] = '1990-01-01';
        var keys = url.split(/[?&]/).map(function (part) { return part.split('=')[0]; });
        Object.keys(options).forEach(function (name) {
            if (keys.indexOf(name) < 0) url += (url.indexOf('?') < 0 ? '?' : '&') + name + '=' + options[name];
        });
        return url;
    }

    var bannedCountries = ['CN', 'JP', 'KR', 'TH', 'IN', 'PH', 'ID', 'VN'];

    function applyPostFilters(results) {
        if (!Array.isArray(results)) return results;

        return results.filter(function (item) {
            if (!item) return false;

            /* adult */
            if (item.adult === true) return false;

            /* язык */
            var lang = (item.original_language || '').toLowerCase();

            // жёсткий бан языков
            if (
                lang === 'zh' ||
                lang === 'ja' ||
                lang === 'ko' ||
                lang === 'th' ||
                lang === 'vi' ||
                lang === 'hi' ||
                lang === 'id' ||
                lang === 'tl'
            ) return false;

            /* страны */
            if (item.origin_country && item.origin_country.length) {
                for (var i = 0; i < item.origin_country.length; i++) {
                    if (bannedCountries.indexOf(item.origin_country[i]) !== -1) {
                        return false;
                    }
                }
            }

            /* дата */
            var date = item.release_date || item.first_air_date || '';
            var year = parseInt(date.slice(0, 4));
            if (!year || year < 1990) return false;

            /* постер */
            if (!item.poster_path) return false;

            /* runtime (если есть) */
            if (item.runtime && item.runtime < 60) return false;

            /* RU / UA — всегда пускаем */
            if (lang === 'ru' || lang === 'uk') return true;

            /* рейтинг */
            if ((item.vote_count || 0) < 30) return false;
            if ((item.vote_average || 0) < 6) return false;

            return true;
        });
    }

    /* ================= HELPERS ================= */

    function hasMorePage(data) {
        return !!data &&
            Array.isArray(data.results) &&
            data.original_length !== data.results.length &&
            data.page === 1 &&
            data.total_pages > 1;
    }

    /* ================= INIT ================= */

    function start() {
        if (window.trash_filter_plugin) return;
        window.trash_filter_plugin = true;

        // PRE
        function before(event) {
            if (event.params && event.params.url) {
                event.params.url = applyPreFilters(event.params.url);
            }
        }
        Lampa.Listener.follow('request_before', before);
        Lampa.Listener.follow('request', before);

        // POST
        Lampa.Listener.follow('request_secuses', function (event) {
            if (event.params && catalogPath(event.params.url) && event.data && Array.isArray(event.data.results)) {
                event.data.original_length = event.data.results.length;
                event.data.results = applyPostFilters(event.data.results);
            }
        });

        // кнопка "ЕЩЁ"
        Lampa.Listener.follow('line', function (event) {
            if (!event.params || !event.body || event.type !== 'visible' || !hasMorePage(event.data)) return;

            var head = $(event.body.closest('.items-line')).find('.items-line__head');
            if (head.find('.items-line__more').length) return;

            var btn = $('<div class="items-line__more selector">' + Lampa.Lang.translate('more') + '</div>');
            btn.on('hover:enter', function () {
                Lampa.Activity.push({
                    url: event.data.url,
                    title: event.data.title || Lampa.Lang.translate('title_category'),
                    component: 'category_full',
                    page: 1,
                    genres: event.params.genres,
                    filter: event.data.filter,
                    source: event.data.source || (event.params.object && event.params.object.source)
                });
            });

            head.append(btn);
        });
    }

    if (window.appready) start();
    else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') start();
        });
    }
})();
