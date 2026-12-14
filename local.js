(function () {
    'use strict';

    if (!window.Lampa) return;

    function combineFavorites(rows, local) {
        var result = {card: []};
        var cards = Object.create(null);
        var categories = Object.create(null);
        function addCard(card) {
            if (!card || (typeof card.id !== 'string' && typeof card.id !== 'number') || card.id === '') {
                throw new Error('card');
            }
            if (!cards[card.id]) {
                cards[card.id] = true;
                result.card.push(card);
            }
        }
        function addId(type, id) {
            if (typeof type !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(type) ||
                type === 'card' || type in Object.prototype) throw new Error('category');
            if (!categories[type]) {
                result[type] = [];
                categories[type] = Object.create(null);
            }
            if (!categories[type][id]) {
                categories[type][id] = true;
                result[type].push(id);
            }
        }
        function addBookmark(item) {
            var card = typeof item.data === 'string' ? JSON.parse(item.data) : item.data;
            addCard(card);
            addId(item.type, card.id);
        }
        if (local) {
            (local.card || []).forEach(addCard);
            Object.keys(local).forEach(function (name) {
                if (name !== 'card' && Array.isArray(local[name])) {
                    local[name].forEach(function (id) { addId(name, id); });
                }
            });
        }
        for (var i = rows.length - 1; i >= 0; i--) {
            if (rows[i].type === 'history') addBookmark(rows[i]);
        }
        rows.forEach(function (item) { if (item.type !== 'history') addBookmark(item); });
        return result;
    }

    function chooseImport(rows) {
        if (!Array.isArray(rows) || !rows.length) return Lampa.Noty.show('В выбранном профиле нет закладок');
        var local = Lampa.Storage.get('favorite', '{}') || {};
        var count = local.card ? local.card.length : 0;
        Lampa.Select.show({
            title: 'Закладок из CUB — ' + rows.length + ' · Локальных карточек — ' + count,
            items: [
                {title: 'Объединить и сохранить местные закладки', merge: true},
                {title: 'Заменить местные закладки и историю', merge: false}
            ],
            onBack: restore,
            onSelect: function (option) {
                restore();
                var result;
                try {
                    result = combineFavorites(rows, option.merge ? local : null);
                } catch (e) {
                    return Lampa.Noty.show('Ошибка данных. Закладки не изменены');
                }
                var failed = false;
                try {
                    Lampa.Storage.set('favorite', result, false, function () { failed = true; });
                } catch (e) { failed = true; }
                if (failed) {
                    try { Lampa.Storage.set('favorite', local); } catch (e) {}
                    return Lampa.Noty.show('Не удалось сохранить закладки. Проверьте свободное место');
                }
                if (Lampa.Favorite && Lampa.Favorite.read) Lampa.Favorite.read();
                Lampa.Noty.show('Карточек после импорта — ' + result.card.length);
            }
        });
    }

    function restore() {
        Lampa.Controller.toggle('settings_component');
    }

    function syncFavorite() {
        var defaultDomain = Lampa.Manifest && Lampa.Manifest.cub_domain || 'cub.best';
        var domain = String(Lampa.Storage.get('cub_domain') || defaultDomain).trim()
            .replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        if (!/^[a-z0-9.-]+(:\d+)?$/i.test(domain)) return Lampa.Noty.show('Проверьте адрес CUB');
        var cubUrl = 'https://' + domain;
        var qr = domain === defaultDomain ? '/img/other/qr-add-device.png' : '/img/qr/qr_device.svg';
        var html = Lampa.Template.get('account_add_device');
        html.find('.account-add-device__qr').attr('src', cubUrl + qr).css('opacity', 1);

        function fail() {
            Lampa.Loading.stop();
            restore();
            Lampa.Noty.show('Не удалось загрузить данные. Проверьте код и доступность CUB по HTTPS');
        }
        function request(path, headers, body, done) {
            // Reguest может переписать схему и домен CUB при выборе зеркала.
            $.ajax({
                url: cubUrl + '/api/' + path, type: body ? 'POST' : 'GET',
                dataType: 'json', timeout: 12000, headers: headers, data: body || undefined,
                success: function (result) {
                    if (!result || result.secuses === false) return fail();
                    done(result);
                },
                error: fail
            });
        }

        function selectProfile(token, result) {
            if (!Array.isArray(result.profiles) || !result.profiles.length) return fail();
            Lampa.Loading.stop();
            Lampa.Select.show({
                title: Lampa.Lang.translate('account_profiles'),
                items: result.profiles.slice().reverse().map(function (profile) {
                    return {
                        id: profile.id,
                        title: $('<span>').text(String(profile.name || '')).html(),
                        template: 'selectbox_icon',
                        icon: '<img src="' + cubUrl + '/img/profiles/' + encodeURIComponent(profile.icon) + '.png">'
                    };
                }),
                onBack: restore,
                onSelect: function (profile) {
                    restore();
                    Lampa.Loading.start();
                    request('bookmarks/all?full=1', {token: token, profile: profile.id}, false, function (data) {
                        Lampa.Loading.stop();
                        chooseImport(data.bookmarks);
                    });
                }
            });
        }

        html.find('.simple-button').on('hover:enter', function () {
            Lampa.Modal.close();
            Lampa.Input.edit({
                free: true, title: Lampa.Lang.translate('account_code_enter'),
                nosave: true, value: '', layout: 'nums'
            }, function (code) {
                if (!code) return restore();
                if (!/^\d{6}$/.test(code)) {
                    Lampa.Noty.show(Lampa.Lang.translate('account_code_wrong'));
                    return syncFavorite();
                }
                Lampa.Loading.start();
                request('device/add', {}, {code: String(code)}, function (device) {
                    if (!device.token) return fail();
                    request('profiles/all', {token: device.token}, false, function (data) {
                        selectProfile(device.token, data);
                    });
                });
            });
        });
        Lampa.Modal.open({
            title: '', html: html, size: 'small',
            onBack: function () { Lampa.Modal.close(); restore(); }
        });
    }

    function start() {
        if (window.bookmarks_sync == true) {
            return;
        }

        window.bookmarks_sync = true;

        Lampa.SettingsApi.addComponent({
            component: 'bookmarks_sync',
            name: 'Импорт закладок с CUB',
            icon: '<svg fill="white" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" height="50px" width="50px" version="1.1" id="Capa_1" viewBox="0 0 56 56" xml:space="preserve"><g><path d="M52.199,44.02c-0.549-0.105-1.069,0.241-1.18,0.781C49.903,50.303,45.574,54,40.249,54c-5.028,0-9.446-3.3-10.948-8H34v-2 h-8v8h2v-3.848C30.169,52.833,34.915,56,40.249,56c6.304,0,11.42-4.341,12.731-10.801C53.09,44.657,52.74,44.13,52.199,44.02z"/><path d="M52,32v4.308C49.75,31.855,45.296,29,40.249,29c-6.109,0-11.541,3.997-13.209,9.721c-0.154,0.53,0.15,1.085,0.681,1.239 c0.531,0.157,1.086-0.15,1.239-0.681C30.358,34.482,35.105,31,40.249,31c4.565,0,8.562,2.766,10.33,7H46v2h8v-8H52z"/><polygon points="36,11 36,0 19,0 2,0 2,11 19,11 "/><path d="M36,26.382V13H19H2v41.443C2,55.302,2.699,56,3.559,56c0.412,0,0.801-0.162,1.091-0.452L19,41l4.259,4.317 C23.1,44.4,23,43.462,23,42.5C23,34.604,28.579,27.993,36,26.382z"/></g></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'bookmarks_sync',
            param: {
                name: 'SyncParam',
                type: 'static',
            },
            field: {
                name: 'Импорт из CUB',
                description: 'Объединить или заменить закладки и историю'
            },
            onRender: function (item) {
                item.on('hover:enter', function () {
                    syncFavorite();
                });
            }
        });
    }

    if (window.appready) start();
    else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type == 'ready') {
                start();
            }
        });
    }
})();
