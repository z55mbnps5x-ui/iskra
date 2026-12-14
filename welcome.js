(function () {
    'use strict';

    /* ============ utils ============ */
    function getCountryFlag(code) {
        if (!code || code.length !== 2) return '';
        return code.toUpperCase().split('').map(function (c) {
            return String.fromCodePoint(127397 + c.charCodeAt(0));
        }).join('');
    }

    const countryTranslations = {
        DE: 'Германия',
        RU: 'Россия',
        US: 'США',
        FR: 'Франция',
        NL: 'Нидерланды',
        GB: 'Великобритания',
        PL: 'Польша',
        UA: 'Украина',
        KZ: 'Казахстан',
        IT: 'Италия',
        ES: 'Испания',
        TR: 'Турция'
    };

    function getLocalTime() {
        const d = new Date();
        return d.toLocaleTimeString('ru-RU', {
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    /* ============ UI ============ */
    if (!window.Lampa || window.lmxWelcome) return;
    window.lmxWelcome = true;

    function showStartupBanner(data) {
        const code = data.country;
        const box = document.createElement('div');
        box.id = 'startup-info';
        box.setAttribute('role', 'status');
        const style = document.createElement('style');
        style.textContent = `
            #startup-info {
                position: fixed; bottom: 6vh; left: 50%; z-index: 9999;
                transform: translateX(-50%); pointer-events: none;
                padding: .85em 1.25em; max-width: 82vw; border-radius: .9em;
                color: white; background: rgba(14,20,30,.96);
                border: 1px solid rgba(255,255,255,.18);
                box-shadow: 0 .4em 1.6em rgba(0,0,0,.32);
                text-align: center; line-height: 1.5; overflow-wrap: anywhere;
                transition: opacity .2s ease;
            }
            #startup-info small {display:block; color:#c7ced9; font-size:.85em}
            #startup-info b {color:#a1efd3; margin-left:.9em}
            body.no--animation #startup-info {transition:none}
        `;
        const heading = document.createElement('strong');
        heading.textContent = getCountryFlag(code) + ' ' + (countryTranslations[code] || data.country_name || code) +
            (data.city ? ' · ' + data.city : '');
        const time = document.createElement('b');
        time.textContent = getLocalTime();
        const network = document.createElement('small');
        network.textContent = [data.org || data.org_name, '@maksim8'].filter(Boolean).join(' · ');
        [style, heading, time, network].forEach(el => box.appendChild(el));
        document.body.appendChild(box);
        setTimeout(() => {
            box.style.opacity = '0';
            setTimeout(() => box.remove(), 220);
        }, 4500);
    }

    function start() {
        if (!window.fetch || document.getElementById('startup-info')) return;
        try { if (sessionStorage.getItem('startup-info-shown')) return; } catch (e) {}
        const controller = window.AbortController ? new AbortController() : null;
        let expired = false;
        const timer = setTimeout(() => {
            expired = true;
            if (controller) controller.abort();
        }, 4000);
        fetch('https://ipapi.co/json/', controller ? {signal: controller.signal} : {})
            .then(r => r.ok ? r.json() : null)
            .then(data => {
                clearTimeout(timer);
                if (expired || !data || !data.country) return;
                showStartupBanner(data);
                try { sessionStorage.setItem('startup-info-shown', 'true'); } catch (e) {}
            }).catch(() => clearTimeout(timer));
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', e => { if (e.type === 'ready') start(); });
})();
