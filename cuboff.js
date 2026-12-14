// @name: Cub_off
// @version: 22.0
// @description: Отключение рекламы CUB
(function () {
    'use strict';
    if (window.lmxCubOff) return;
    window.lmxCubOff = true;

    var settings = window.lampa_settings = window.lampa_settings || {};
    settings.account_use = true;
    settings.plugins_store = true;
    settings.torrents_use = true;
    settings.read_only = false;
    settings.disable_features = Object.assign({}, settings.disable_features, {
        dmca: true, ads: true, trailers: true, reactions: true,
        discuss: false, ai: true, blacklist: true
    });

    var style = document.createElement('style');
    style.id = 'lmx-cub-off';
    style.textContent = `
        .ad-server, .player-advertising, .layer--advertising,
        .card-promo, .settings--account-premium {
            display: none !important;
        }
        .settings__content::after {
            content: "CUB OFF  ·  22.0";
            display: block;
            padding: 1em;
            text-align: center;
            color: rgba(255,255,255,.55);
            font-size: .85em;
            pointer-events: none;
        }
    `;
    (document.head || document.documentElement).appendChild(style);
    // Adapted from Lampa Preroll Blocker and Lampa NoAds (MIT, notices below).
    // Only the two GET catalogues on CUB and the user's configured mirrors.
    function catalogue(method, input) {
        if (String(method).toUpperCase() !== 'GET') return false;
        try {
            var raw = typeof input === 'string' ? input : input && (input.url || input.href);
            if (!raw || raw.indexOf('/api/ad/get/') === -1) return false;
            var url = new URL(raw, window.location.href);
            if (!/^https?:$/.test(url.protocol) || !/^\/api\/ad\/get\/(preroll|banner)\/?$/.test(url.pathname)) return false;
            var manifest = window.Lampa && Lampa.Manifest || {};
            var hosts = ['cub.best', 'cub.black', 'cub.red', 'durex.monster', 'cubnotrip.top'];
            return hosts.concat(manifest.cub_mirrors || [], manifest.cub_domain || []).some(function (value) {
                return String(value).toLowerCase().replace(/^https?:\/\//, '').split('/')[0] === url.host;
            });
        } catch (ignore) { return false; }
    }

    var empty = '{"ad":[]}';
    var xhr = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
    var nativeOpen = xhr && xhr.open;
    var nativeFetch = window.fetch;
    var blob;
    if (nativeOpen && window.URL && URL.createObjectURL && window.Blob) {
        xhr.open = function (method, url) {
            if (catalogue(method, url)) {
                try {
                    if (!blob) blob = URL.createObjectURL(new Blob([empty], {type:'application/json'}));
                    var args = Array.prototype.slice.call(arguments);
                    args[1] = blob;
                    return nativeOpen.apply(this, args);
                } catch (ignore) {}
            }
            return nativeOpen.apply(this, arguments);
        };
    }
    if (nativeFetch && window.Response) {
        window.fetch = function (input, config) {
            var method = (config && config.method) || (input && input.method) || 'GET';
            if (!catalogue(method, input)) return nativeFetch.apply(this, arguments);
            return Promise.resolve(new Response(empty, {headers:{'Content-Type':'application/json'}}));
        };
    }

    function init() {
        if (!window.Lampa || !Lampa.Player || !Lampa.Player.listener) return;
        Lampa.Player.listener.follow('create', function (event) {
            var item = event && event.data;
            if (!item || typeof item !== 'object') return;
            ['vast_url', 'vast_banner'].forEach(function (field) {
                if (Object.prototype.hasOwnProperty.call(item, field)) {
                    try { delete item[field]; } catch (ignore) {}
                }
            });
        });
    }
    if (window.Lampa && Lampa.Player && Lampa.Player.listener) init();
    else if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') init(); });
    } else document.addEventListener('DOMContentLoaded', init);
})();

/*! https://github.com/ElSanches85/lampa-preroll-blocker
MIT License

Copyright (c) 2026 ElSanches85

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

/*! https://github.com/myratmyradov1997/lampa-noads
MIT License

Copyright (c) 2026 Myrat Myradov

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
