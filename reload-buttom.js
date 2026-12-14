// ==UserScript==
// @name        Lampa Hard Reload
// @version     1.1.0
// @description Кнопка жесткой перезагрузки с очисткой кеша
// ==/UserScript==

(function () {
    'use strict';

    if (!window.Lampa || window.lmxReload) return;
    window.lmxReload = true;
    const BUTTON_ID = 'hard-reload-btn';
    let busy = false;

    function hardReload() {
        if (busy) return;
        busy = true;
        let done = false;
        function reload() {
            if (done) return;
            done = true;
            clearTimeout(timer);
            location.reload(true);
        }
        const timer = setTimeout(reload, 5000);
        function settle(task) {
            return Promise.resolve().then(task).catch(() => false);
        }
        const clearCaches = () => window.caches && caches.keys().then(keys =>
            Promise.all(keys.map(key => settle(() => caches.delete(key)))));
        const clearWorkers = () => navigator.serviceWorker && navigator.serviceWorker.getRegistrations &&
            navigator.serviceWorker.getRegistrations().then(regs =>
                Promise.all(regs.map(reg => settle(() => reg.unregister()))));
        Promise.all([settle(clearCaches), settle(clearWorkers)]).then(reload);
    }

    function addButton() {
        if (document.getElementById(BUTTON_ID)) return;

        const actions = document.querySelector('#app .head__actions');
        if (!actions) return;

        const btn = document.createElement('div');
        btn.id = BUTTON_ID;
        btn.className = 'head__action selector reload-screen';
        btn.setAttribute('title', 'Очистить кэш и перезагрузить');
        btn.setAttribute('aria-label', btn.title);

        btn.innerHTML = `
            <svg fill="#ffffff" viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg">
                <path d="M4,12a1,1,0,0,1-2,0A9.983,9.983,0,0,1,18.242,4.206V2.758a1,1,0,1,1,2,0v4a1,1,0,0,1-1,1h-4a1,1,0,0,1,0-2h1.743A7.986,7.986,0,0,0,4,12Zm17-1a1,1,0,0,0-1,1A7.986,7.986,0,0,1,7.015,18.242H8.757a1,1,0,1,0,0-2h-4a1,1,0,0,0-1,1v4a1,1,0,0,0,2,0V19.794A9.984,9.984,0,0,0,22,12,1,1,0,0,0,21,11Z"/>
            </svg>
        `;

        $(btn).on('hover:enter hover:click hover:touch click', hardReload);

        actions.appendChild(btn);
    }

    function start() {
        addButton();
        const app = document.getElementById('app');
        if (app && window.MutationObserver) {
            let header;
            const observer = new MutationObserver(watchHeader);
            function watchHeader() {
                const current = app.querySelector('.head');
                if (header !== current) {
                    header = current;
                    observer.disconnect();
                    observer.observe(app, {childList: true});
                    if (header) observer.observe(header, {childList: true, subtree: true});
                }
                addButton();
            }
            watchHeader();
        }
        Lampa.Listener.follow('activity', addButton);
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') start(); });
})();
