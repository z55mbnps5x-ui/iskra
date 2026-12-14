(function () {
    'use strict';
    if (!window.Lampa || !Lampa.TMDB || window.tmdb_proxy_prod) return;
    var tmdb = Lampa.TMDB;
    var nativeApi = tmdb.api;
    if (typeof nativeApi !== 'function') return;
    window.tmdb_proxy_prod = true;

    // Lampa selects the regional proxy before loading extensions. Preserve that
    // route, including the original account parameters and the image mirrors.
    var direct = /^https?:\/\/api\.themoviedb\.org\/3\//i;
    var mirror = /^https:\/\/apitmdb\.cub\.(best|black)\/3\//i;
    var fallbackUntil = 0;
    function proxyEnabled() {
        var flag = Lampa.Storage.field('proxy_tmdb');
        return flag === true || flag === 'true' || flag === 1;
    }
    tmdb.api = function () {
        var url = nativeApi.apply(this, arguments);
        if (!fallbackUntil || Date.now() >= fallbackUntil || !proxyEnabled() || !direct.test(url)) return url;
        var host = Lampa.Manifest.cub_domain;
        if (host !== 'cub.best' && host !== 'cub.black') return url;
        return url.replace(direct, 'https://apitmdb.' + host + '/3/');
    };

    Lampa.Listener.follow('request_error', function (event) {
        var url = event.params && event.params.url;
        var status = event.error && event.error.status;
        if (!url || !proxyEnabled() || event.exception === 'abort' ||
            (event.error && event.error.statusText === 'abort')) return;
        if (status !== 0 && !(status >= 500) && event.exception !== 'timeout') return;
        if (direct.test(url)) fallbackUntil = Date.now() + 60000;
        else if (mirror.test(url)) fallbackUntil = 0;
    });
})();
