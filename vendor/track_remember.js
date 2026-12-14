/*! https://github.com/emoorpheus/lampa-track-remember/blob/73662d04d017b8abca268b4cd7704ef9611c7693/track_remember.js
MIT License

Copyright (c) 2026 emoorpheus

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
/*!
 * Track & Subtitles Remember for Lampa v1.1.0
 * Automatically remembers and restores audio tracks and subtitles across serial episodes.
 * Supports LG webOS Luna API (with pipeline readiness retry & double-check fix),
 * HTML5 video, and HLS/DASH multi-audio balancers.
 * ES5 compatible.
 */
(function () {
    'use strict';

    var VERSION = '1.1.0';
    if (window.track_remember_plugin && window.track_remember_plugin.version === VERSION) return;

    var STORAGE_KEY = 'track_remember_history';
    var JOURNAL_KEY = 'track_remember_journal';
    var MAX_HISTORY = 300;
    var MAX_JOURNAL = 50;
    var MAX_CONFIRM_ATTEMPTS = 3;
    var MAX_READY_ATTEMPTS = 100;
    var SESSION_TTL = 1800000; // 30 минут активности сессии сериала

    var DEFAULTS = {
        track_remember_enabled: 'true',
        track_remember_subs: 'true',
        track_remember_notify: 'true',
        track_remember_default_lang: 'ru',
        track_remember_debug: 'false'
    };

    var TR_I18N = {
        tr_component_name: { ru: 'Запоминание дорожек', en: 'Track Remember' },
        tr_enabled_name: { ru: 'Запоминать аудиодорожку', en: 'Remember audio track' },
        tr_enabled_desc: { ru: 'Автоматически включать выбранную озвучку в следующих сериях', en: 'Automatically select your chosen audio track in next episodes' },
        tr_subs_name: { ru: 'Запоминать субтитры', en: 'Remember subtitles' },
        tr_subs_desc: { ru: 'Сохранять выбор субтитров (включая состояние «Выключены»)', en: 'Persist subtitle preference (including the "Off" state)' },
        tr_deflang_name: { ru: 'Язык аудио по умолчанию', en: 'Default audio language' },
        tr_deflang_desc: { ru: 'Какую дорожку предпочитать, если для сериала ещё нет сохранённого выбора', en: 'Preferred audio language when no choice is saved for a title yet' },
        tr_lang_ru: { ru: 'Русский', en: 'Russian' },
        tr_lang_en: { ru: 'Английский', en: 'English' },
        tr_lang_orig: { ru: 'Оригинальный (без вмешательства)', en: 'Original (do not override)' },
        tr_notify_name: { ru: 'Уведомление при автовыборе', en: 'Auto-selection toast' },
        tr_notify_desc: { ru: 'Показывать всплывающее сообщение при автоматическом включении дорожки', en: 'Show a popup notification when tracks are restored automatically' },
        tr_debug_name: { ru: 'Журнал отладки', en: 'Debug journal' },
        tr_debug_desc: { ru: 'Сохранять диагностический журнал в хранилище (только для диагностики)', en: 'Persist diagnostic log to Storage (for troubleshooting only)' },
        tr_clear_name: { ru: 'Очистить историю дорожек', en: 'Clear track history' },
        tr_clear_desc: { ru: 'Сбросить все сохранённые предпочтения для сериалов', en: 'Reset all saved audio and subtitle preferences' },
        tr_history_cleared: { ru: 'История выбора дорожек очищена', en: 'Track selection history cleared' },
        tr_off: { ru: 'Выкл', en: 'Off' },
        tr_track_n: { ru: 'Дорожка', en: 'Track' },
        tr_subtitles: { ru: 'Субтитры', en: 'Subtitles' }
    };

    function initLang() {
        try {
            if (window.Lampa && Lampa.Lang && typeof Lampa.Lang.add === 'function') {
                Lampa.Lang.add(TR_I18N);
            }
        } catch (e) {}
    }

    function tr(key) {
        try {
            if (window.Lampa && Lampa.Lang && typeof Lampa.Lang.translate === 'function') {
                var val = Lampa.Lang.translate(key);
                if (val && val !== key) return val;
            }
        } catch (e) {}
        return (TR_I18N[key] && TR_I18N[key].ru) || key;
    }

    // Журнал отладки: хранится в RAM, сброс в Storage выполняется только при включённом track_remember_debug
    var journal = [];
    var journal_flush_timer = null;

    function opt(name) {
        try {
            var v = Lampa.Storage.get(name, DEFAULTS[name]);
            return (v === undefined || v === null || v === '') ? DEFAULTS[name] : v;
        } catch (e) {
            return DEFAULTS[name];
        }
    }

    function isBoolTrue(val) {
        return val === true || val === 'true';
    }

    function isEnabled() {
        return isBoolTrue(opt('track_remember_enabled'));
    }

    function isSubsEnabled() {
        return isBoolTrue(opt('track_remember_subs'));
    }

    function isNotifyEnabled() {
        return isBoolTrue(opt('track_remember_notify'));
    }

    function isDebugEnabled() {
        return isBoolTrue(opt('track_remember_debug'));
    }

    function flushJournal() {
        if (!isDebugEnabled()) return;
        try {
            if (window.Lampa && Lampa.Storage) {
                Lampa.Storage.set(JOURNAL_KEY, journal);
            }
        } catch (e) {}
    }

    function log(msg, data) {
        var entry = {
            t: Date.now(),
            m: msg + (data !== undefined ? ' ' + (typeof data === 'object' ? JSON.stringify(data) : String(data)) : '')
        };
        journal.push(entry);
        if (journal.length > MAX_JOURNAL) journal.shift();
        try {
            console.log('TrackRemember', entry.m);
        } catch (e) {}
        if (isDebugEnabled()) {
            clearTimeout(journal_flush_timer);
            journal_flush_timer = setTimeout(flushJournal, 2000);
        }
    }

    // Глобальная сессия текущего сериала: сохраняется между сериями одного сезона / плейлиста
    var active_session = {
        card_id: '',
        torrent_hash: '',
        title: '',
        clean_title: '',
        audio: null,
        subs: null,
        last_action: 0
    };

    // Флаги применения и подтверждения для текущей серии
    var current_state = {
        applied_audio_media_id: '',
        applied_subs_media_id: '',
        confirmed_audio_media_id: '',
        confirmed_subs_media_id: '',
        subs_setter_synced_media_id: '',
        audio_confirm_inflight: false,
        subs_confirm_inflight: false,
        audio_confirm_attempts: 0,
        subs_confirm_attempts: 0,
        applied_audio_score: 0,
        applied_subs_score: 0,
        target_audio: null,
        target_subs: null,
        target_audio_is_webos: null,
        target_subs_is_webos: null,
        audio_done: false,
        subs_done: false
    };

    var notify_timer = null;
    var subs_select_timer = null;
    var playing_confirm_timer = null;
    var rewind_subs_timer = null;
    var pending_notify = { audio: '', subs: '' };
    var current_translates = { tracks: null, subs: null };
    var current_tracks = null;
    var current_subs = null;
    var current_tracks_is_webos = false;
    var current_subs_is_webos = false;
    var player_active = false;
    var in_select_callback = false;
    var last_voiceover_switch = { key: '', time: 0 };

    function clearSubsSelectTimer() {
        if (subs_select_timer) {
            clearTimeout(subs_select_timer);
            subs_select_timer = null;
        }
    }

    function clearPendingTimers() {
        clearSubsSelectTimer();
        if (notify_timer) {
            clearTimeout(notify_timer);
            notify_timer = null;
        }
        pending_notify.audio = '';
        pending_notify.subs = '';
        if (playing_confirm_timer) {
            clearTimeout(playing_confirm_timer);
            playing_confirm_timer = null;
        }
        if (rewind_subs_timer) {
            clearTimeout(rewind_subs_timer);
            rewind_subs_timer = null;
        }
    }

    function isWebOS() {
        return (window.Lampa && Lampa.Platform && Lampa.Platform.is('webos')) ||
               (typeof webOS !== 'undefined' && Boolean(webOS.service));
    }

    // Определяет программный/адаптивный поток (HLS/DASH/MSE/voiceovers), который не использует Luna webos_tracks
    function isProgrammaticStream(v) {
        var src = (v && (v.currentSrc || v.src)) || '';
        var pUrl = '';
        try {
            var pd = window.Lampa && Lampa.Player && Lampa.Player.playdata && Lampa.Player.playdata();
            if (pd && typeof pd.url === 'string') pUrl = pd.url;
            if (pd && Array.isArray(pd.voiceovers) && pd.voiceovers.length > 0) return true;
        } catch (e) {}
        if (src.indexOf('blob:') === 0) return true;
        if (/\.m3u8(\?|$|#)/i.test(src) || /\.m3u8(\?|$|#)/i.test(pUrl)) return true;
        if (/\.mpd(\?|$|#)/i.test(src) || /\.mpd(\?|$|#)/i.test(pUrl)) return true;
        return false;
    }

    // Определяет программные внешние субтитры (TorrServer /subs ASS/SRT или data.subtitles балансера)
    function isCustomSubsList(subs, v) {
        if (!subs || !subs.length) return false;
        if (v && v.customSubs && subs === v.customSubs) return true;
        for (var i = 0; i < subs.length; i++) {
            var s = subs[i];
            if (s && s.index !== -1 && (s.url || s.vtt || s.ass)) return true;
        }
        return false;
    }

    // Проверяет наличие собственного сеттера mode от Lampa WebOSManager
    function hasOwnModeSetter(sub) {
        if (!sub || typeof sub !== 'object') return false;
        try {
            var desc = Object.getOwnPropertyDescriptor(sub, 'mode');
            return Boolean(desc && typeof desc.set === 'function');
        } catch (e) {
            return false;
        }
    }

    function resolveTrackIndex(track, list, fallback, isSub) {
        if (!track) return typeof fallback === 'number' ? fallback : -1;
        if (typeof track.index === 'number') return track.index;
        if (typeof track.id === 'number') return track.id;
        var pos = typeof fallback === 'number' ? fallback : -1;
        if (list && list.length) {
            for (var i = 0; i < list.length; i++) {
                if (list[i] === track) {
                    pos = i;
                    break;
                }
            }
        }
        if (isSub && pos > 0 && list && list.length && list[0] && list[0].index === -1) {
            return pos - 1;
        }
        return pos;
    }

    // ---------- Хранилище предпочтений ----------

    function getHistory() {
        try {
            var raw = Lampa.Storage.get(STORAGE_KEY, '{}');
            return typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
        } catch (e) {
            return {};
        }
    }

    function saveHistory(data) {
        try {
            var keys = Object.keys(data);
            if (keys.length > MAX_HISTORY) {
                var sorted = keys.sort(function (a, b) {
                    var ta = data[a] && data[a].updated ? data[a].updated : 0;
                    var tb = data[b] && data[b].updated ? data[b].updated : 0;
                    return ta - tb;
                });
                while (sorted.length > MAX_HISTORY) {
                    delete data[sorted.shift()];
                }
            }
            Lampa.Storage.set(STORAGE_KEY, data);
        } catch (e) {
            console.error('TrackRemember', 'saveHistory error:', e);
        }
    }

    // Unicode-диапазоны для ES5 без флага /u: ASCII, расширенная латиница, кириллица (вкл. укр/бел), кана, CJK, хангыль
    var WORD_CLASS = 'a-z0-9\\u00C0-\\u024F\\u0400-\\u04FF\\u3040-\\u30FF\\u3400-\\u9FFF\\uAC00-\\uD7AF';
    var RE_NON_WORD_SPACE = new RegExp('[^' + WORD_CLASS + '_\\s]', 'gi');
    var RE_NON_WORD_SEP = new RegExp('[^' + WORD_CLASS + ']+', 'gi');
    var RE_S_E_BOTH = new RegExp('(?:^|[^' + WORD_CLASS + '])s\\d{1,2}\\s*e\\d{1,3}(?=[^' + WORD_CLASS + ']|$)', 'gi');
    var RE_S_OR_E = new RegExp('(?:^|[^' + WORD_CLASS + '])(?:s\\d{1,2}|e\\d{1,3})(?=[^' + WORD_CLASS + ']|$)', 'gi');
    var RE_NUM_EP = new RegExp('(?:^|[^' + WORD_CLASS + '])\\d{1,3}\\s*(?:сезон|серия|серія|эпизод|епізод|season|episode|ep)(?=[^' + WORD_CLASS + ']|$)', 'gi');
    var RE_EP_NUM = new RegExp('(?:^|[^' + WORD_CLASS + '])(?:сезон|серия|серія|эпизод|епізод|season|episode|ep)\\s*\\d{0,3}(?=[^' + WORD_CLASS + ']|$)', 'gi');
    var RE_RELEASE_TAGS = new RegExp(
        '(?:^|[^' + WORD_CLASS + '])(?:2160p|1080p|1080i|720p|480p|4k|uhd|hdr10\\+?|hdr|dolby[\\s._-]*vision|web[\\s._-]*dl|webrip|bdrip|brrip|bluray|blu[\\s._-]*ray|remux|hdtv|hevc|avc|h[\\s._-]*26[45]|x26[45]|ddp?\\s*5[\\s._-]*1|ddp?\\s*2[\\s._-]*0|eac3|ac3|aac|dts|truehd|atmos|flac|mkv|mp4|avi)(?=[^' + WORD_CLASS + ']|$)',
        'gi'
    );

    function cleanString(str) {
        if (!str) return '';
        return String(str).toLowerCase()
            .replace(RE_NON_WORD_SPACE, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function cleanMediaTitle(str) {
        if (!str) return '';
        var base = String(str).toLowerCase()
            .replace(/<[^>]*>/g, ' ')
            .replace(RE_S_E_BOTH, ' ')
            .replace(RE_S_OR_E, ' ')
            .replace(RE_NUM_EP, ' ')
            .replace(RE_EP_NUM, ' ');

        var stripped = base.replace(RE_RELEASE_TAGS, ' ');

        var normStripped = stripped.replace(RE_NON_WORD_SEP, '_').replace(/^_|_$/g, '');
        if (normStripped) return normStripped.slice(0, 60);
        return base.replace(RE_NON_WORD_SEP, '_').replace(/^_|_$/g, '').slice(0, 60);
    }

    function isSameCleanTitle(a, b) {
        if (!a || !b) return false;
        if (a === b) return true;
        var shorter = a.length <= b.length ? a : b;
        var longer = a.length <= b.length ? b : a;
        if (shorter.length < 6 || shorter.indexOf('_') === -1) return false;
        return longer.indexOf(shorter + '_') === 0;
    }

    function extractMediaInfo(data) {
        var cardId = '';
        var torrentHash = '';
        var rawTitle = '';

        try {
            var pdata = (Lampa.Player && Lampa.Player.playdata && Lampa.Player.playdata()) || {};
            var act = (Lampa.Activity && Lampa.Activity.active && Lampa.Activity.active()) || {};
            var card = (data && data.card) || pdata.card || act.card || (act.component && act.component.card) || {};

            if (card && card.id) {
                cardId = String(card.id);
            }
            torrentHash = (data && data.torrent_hash) || pdata.torrent_hash || '';
            rawTitle = (card && (card.title || card.name)) || (data && (data.fname || data.title)) || pdata.title || '';
        } catch (e) {}

        var clean = cleanMediaTitle(rawTitle);
        return {
            card_id: cardId,
            torrent_hash: torrentHash,
            title: rawTitle,
            clean_title: clean
        };
    }

    function hasSessionIdentity() {
        return Boolean(active_session && (active_session.card_id || active_session.torrent_hash || active_session.clean_title));
    }

    function doesInfoMatchSession(info) {
        if (!active_session || !info) return false;
        if (!info.card_id && !info.torrent_hash && !info.clean_title) return hasSessionIdentity();
        if (!hasSessionIdentity()) return false;
        if (info.card_id && active_session.card_id) return info.card_id === active_session.card_id;
        if (info.torrent_hash && active_session.torrent_hash) return info.torrent_hash === active_session.torrent_hash;
        if (info.clean_title && active_session.clean_title) return isSameCleanTitle(info.clean_title, active_session.clean_title);
        return false;
    }

    function persistPreferences(audio, subs) {
        var info = extractMediaInfo();
        var now = Date.now();
        var sessionFresh = active_session && (now - active_session.last_action < SESSION_TTL);
        var sessionMatches = sessionFresh && doesInfoMatchSession(info);

        var cardId = info.card_id || (sessionMatches ? active_session.card_id : '');
        var hash = info.torrent_hash || (sessionMatches ? active_session.torrent_hash : '');
        var clean = info.clean_title || (sessionMatches ? active_session.clean_title : '');

        var history = getHistory();

        var entry = {};
        if (audio !== undefined) entry.audio = audio;
        if (subs !== undefined) entry.subs = subs;
        entry.updated = now;

        if (cardId) {
            var kCard = 'card_' + cardId;
            var prevC = history[kCard] || {};
            for (var ca in entry) {
                if (Object.prototype.hasOwnProperty.call(entry, ca)) prevC[ca] = entry[ca];
            }
            history[kCard] = prevC;
        }

        if (hash) {
            var kHash = 'torr_' + hash;
            var prevH = history[kHash] || {};
            for (var ha in entry) {
                if (Object.prototype.hasOwnProperty.call(entry, ha)) prevH[ha] = entry[ha];
            }
            history[kHash] = prevH;
        }

        if (clean) {
            var kTitle = 'title_' + clean;
            var prevT = history[kTitle] || {};
            for (var ta in entry) {
                if (Object.prototype.hasOwnProperty.call(entry, ta)) prevT[ta] = entry[ta];
            }
            history[kTitle] = prevT;
        }

        saveHistory(history);

        if (!sessionMatches && hasSessionIdentity() && (info.card_id || info.torrent_hash || info.clean_title)) {
            active_session.card_id = '';
            active_session.torrent_hash = '';
            active_session.clean_title = '';
            active_session.audio = null;
            active_session.subs = null;
        }

        if (audio !== undefined) active_session.audio = audio;
        if (subs !== undefined) active_session.subs = subs;
        if (cardId) active_session.card_id = cardId;
        if (hash) active_session.torrent_hash = hash;
        if (clean) active_session.clean_title = clean;
        active_session.last_action = now;

        log('Saved preferences. Card:' + cardId + ' Hash:' + hash + ' Title:' + clean, { audio: audio, subs: subs });
    }

    function findSavedPreferences() {
        var info = extractMediaInfo();
        var sessionFresh = active_session && (Date.now() - active_session.last_action < SESSION_TTL);
        var sessionMatches = sessionFresh && doesInfoMatchSession(info);

        var cardId = info.card_id || (sessionMatches ? active_session.card_id : '');
        var hash = info.torrent_hash || (sessionMatches ? active_session.torrent_hash : '');
        var clean = info.clean_title || (sessionMatches ? active_session.clean_title : '');

        // 1. Проверяем сессионную память (продолжение просмотра текущего сериала)
        if (sessionMatches && (active_session.audio || active_session.subs)) {
            return {
                audio: active_session.audio,
                subs: active_session.subs,
                source: 'session'
            };
        }

        // 2. Ищем в постоянном хранилище и выбираем самую свежую запись по .updated
        var h = getHistory();
        var candidates = [];
        if (cardId && h['card_' + cardId]) candidates.push(h['card_' + cardId]);
        if (hash && h['torr_' + hash]) candidates.push(h['torr_' + hash]);
        if (clean && h['title_' + clean]) candidates.push(h['title_' + clean]);

        // 3. Контролируемый нечёткий поиск по названию в истории (только если точных ключей нет)
        if (!candidates.length && clean) {
            var keys = Object.keys(h);
            for (var i = 0; i < keys.length; i++) {
                if (keys[i].indexOf('title_') === 0) {
                    var kt = keys[i].slice(6);
                    if (kt && isSameCleanTitle(clean, kt) && h[keys[i]]) {
                        candidates.push(h[keys[i]]);
                    }
                }
            }
        }

        if (!candidates.length) return null;

        var best = candidates[0];
        var bestUpdated = (best && typeof best.updated === 'number') ? best.updated : 0;
        for (var c = 1; c < candidates.length; c++) {
            var cand = candidates[c];
            var u = (cand && typeof cand.updated === 'number') ? cand.updated : 0;
            if (u > bestUpdated) {
                best = cand;
                bestUpdated = u;
            }
        }
        return best;
    }

    // ---------- Сопоставление дорожек ----------

    var LANG_MAP = {
        'ru': 'ru', 'rus': 'ru', 'russian': 'ru', 'рус': 'ru', 'русский': 'ru', 'русская': 'ru', 'русские': 'ru',
        'en': 'en', 'eng': 'en', 'english': 'en', 'анг': 'en', 'англ': 'en', 'английский': 'en', 'английская': 'en', 'английские': 'en',
        'uk': 'uk', 'ukr': 'uk', 'ukrainian': 'uk', 'укр': 'uk', 'украинский': 'uk', 'украинская': 'uk', 'українська': 'uk', 'український': 'uk', 'українські': 'uk',
        'ja': 'ja', 'jp': 'ja', 'jpn': 'ja', 'japanese': 'ja', 'яп': 'ja', 'японский': 'ja', 'японская': 'ja',
        'ko': 'ko', 'kor': 'ko', 'korean': 'ko', 'кор': 'ko', 'корейский': 'ko', 'корейская': 'ko',
        'zh': 'zh', 'chi': 'zh', 'zho': 'zh', 'chinese': 'zh', 'кит': 'zh', 'китайский': 'zh', 'китайская': 'zh',
        'de': 'de', 'ger': 'de', 'deu': 'de', 'german': 'de', 'нем': 'de', 'немецкий': 'de', 'немецкая': 'de',
        'fr': 'fr', 'fre': 'fr', 'fra': 'fr', 'french': 'fr', 'фр': 'fr', 'фран': 'fr', 'французский': 'fr', 'французская': 'fr',
        'es': 'es', 'spa': 'es', 'spanish': 'es', 'исп': 'es', 'испанский': 'es', 'испанская': 'es',
        'it': 'it', 'ita': 'it', 'italian': 'it', 'ит': 'it', 'итальянский': 'it', 'итальянская': 'it',
        'und': '', 'undetermined': '', 'unknown': '', 'mul': '', 'mis': ''
    };

    function normLang(lang) {
        if (!lang) return '';
        var c = cleanString(lang);
        if (!c) return '';
        if (Object.prototype.hasOwnProperty.call(LANG_MAP, c)) return LANG_MAP[c];
        var primary = c.split(/[\s_]+/)[0];
        if (Object.prototype.hasOwnProperty.call(LANG_MAP, primary)) return LANG_MAP[primary];
        if (/^[a-z]{2,3}$/.test(primary)) return primary.slice(0, 2);
        return primary;
    }

    // Конкретные студии идут строго перед общими маркерами ('дубляж', 'dub', 'original', 'оригинал')
    var KNOWN_STUDIOS = [
        'lostfilm', 'лостфильм', 'кубик в кубе', 'kubik', 'red head sound', 'rhs',
        'newstudio', 'ньюстудио', 'hdrezka', 'резка', 'alexfilm', 'алексфильм', 'tvshows',
        'пифагор', 'невафильм', 'jaskier', 'яскьер', 'flarrow films', 'фэрроу', 'vsi moscow',
        'anilibria', 'анилибрия', 'shiza project', 'студийная банда', 'animevost', 'animedia',
        'дубляж', 'dub', 'original', 'оригинал'
    ];

    function extractStudio(label) {
        if (!label) return '';
        var cl = ' ' + cleanString(label) + ' ';
        for (var i = 0; i < KNOWN_STUDIOS.length; i++) {
            var st = KNOWN_STUDIOS[i];
            if (st.length <= 3) {
                if (cl.indexOf(' ' + st + ' ') !== -1) return st;
            } else if (cl.indexOf(st) !== -1) {
                return st;
            }
        }
        return '';
    }

    function getTrackLabel(track, index, isSub) {
        if (!track) return '';
        var label = track.label || track.title || track.name || '';
        if (typeof index === 'number' && index >= 0) {
            if (isSub) {
                if (current_translates.subs && current_translates.subs[index]) {
                    var trSub = current_translates.subs[index];
                    if (trSub.label || trSub.name) label = trSub.label || trSub.name;
                }
            } else {
                if (current_translates.tracks && current_translates.tracks[index]) {
                    var trTrack = current_translates.tracks[index];
                    if (trTrack.label || trTrack.name) label = trTrack.label || trTrack.name;
                }
            }
        }
        if (!label && track.extra && track.extra.label) label = track.extra.label;
        return label;
    }

    function getTrackLang(track, index, isSub) {
        if (!track) return '';
        var lang = track.language || track.lang || '';
        if (typeof index === 'number' && index >= 0) {
            if (isSub) {
                if (current_translates.subs && current_translates.subs[index]) {
                    var trSub = current_translates.subs[index];
                    if (trSub.language || trSub.lang) lang = trSub.language || trSub.lang;
                }
            } else {
                if (current_translates.tracks && current_translates.tracks[index]) {
                    var trTrack = current_translates.tracks[index];
                    if (trTrack.language || trTrack.lang) lang = trTrack.language || trTrack.lang;
                }
            }
        }
        if (!lang && track.extra && track.extra.language) lang = track.extra.language;
        return lang;
    }

    function scoreAudioMatch(track, saved, index) {
        if (!track || !saved) return 0;
        var score = 0;
        var effIdx = typeof index === 'number' ? index : resolveTrackIndex(track, current_tracks, -1);
        var tLabel = getTrackLabel(track, effIdx, false);
        var tLang = normLang(getTrackLang(track, effIdx, false));
        var sLabel = saved.label || '';
        var sLang = normLang(saved.lang);

        var tStudio = extractStudio(tLabel);
        var sStudio = saved.studio || extractStudio(sLabel);

        // 1. Совпадение студии озвучки (наивысший приоритет)
        if (sStudio && tStudio && sStudio === tStudio) {
            score += 100;
        }

        // 2. Название
        var cT = cleanString(tLabel);
        var cS = cleanString(sLabel);
        if (cS && cT) {
            if (cT === cS) score += 80;
            else if (cT.indexOf(cS) !== -1 || cS.indexOf(cT) !== -1) score += 50;
        }

        // 3. Язык
        if (sLang && tLang && sLang === tLang) {
            score += 40;
        }

        // 4. Каналы (5.1 / 2.0)
        var sChannels = saved.channels || (saved.extra && saved.extra.channels);
        var tChannels = track.channels || (track.extra && track.extra.channels);
        if (sChannels && tChannels && String(sChannels) === String(tChannels)) {
            score += 15;
        }

        // 5. Кодек
        var sCodec = saved.codec || (saved.extra && (saved.extra.fourCC || saved.extra.codec));
        var tCodec = track.codec || (track.extra && (track.extra.fourCC || track.extra.codec));
        if (sCodec && tCodec && String(sCodec).toLowerCase() === String(tCodec).toLowerCase()) {
            score += 10;
        }

        // 6. Индекс дорожки в контейнере / потоке
        if (typeof saved.index === 'number' && effIdx === saved.index) {
            score += 10;
        }

        return score;
    }

    function scoreSubsMatch(sub, saved, index) {
        if (!sub || !saved) return 0;
        var score = 0;
        var effIdx = typeof index === 'number' ? index : resolveTrackIndex(sub, current_subs, -1, true);
        var subLabel = getTrackLabel(sub, effIdx, true);
        var subLang = normLang(getTrackLang(sub, effIdx, true));
        var sLabel = saved.label || '';
        var sLang = normLang(saved.lang);

        var cSub = cleanString(subLabel);
        var cS = cleanString(sLabel);

        var isForcedSub = cSub.indexOf('forced') !== -1 || cSub.indexOf('форс') !== -1;
        var isForcedSaved = Boolean(saved.forced || cS.indexOf('forced') !== -1 || cS.indexOf('форс') !== -1);

        if (cS && cSub) {
            if (cSub === cS) score += 70;
            else if (cSub.indexOf(cS) !== -1 || cS.indexOf(cSub) !== -1) score += 40;
        }

        if (sLang && subLang && sLang === subLang) {
            score += 50;
        }

        // Бонус за тип forced и индекс начисляем ТОЛЬКО при совпадении языка или названия
        // (или если обе дорожки полностью без метаданных и совпадают по индексу)
        if (score > 0) {
            if (isForcedSub === isForcedSaved) {
                score += 30;
            } else {
                score -= 20;
            }
            if (typeof saved.index === 'number' && effIdx === saved.index) {
                score += 15;
            }
        } else if (!sLang && !cS && !subLang && !cSub && typeof saved.index === 'number' && effIdx === saved.index) {
            score += 30;
        }

        return score;
    }

    // ---------- Уведомления пользователя ----------

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function scheduleNotification() {
        if (!isNotifyEnabled()) return;
        clearTimeout(notify_timer);
        notify_timer = setTimeout(function () {
            notify_timer = null;
            var parts = [];
            if (pending_notify.audio) parts.push('🔊 ' + escapeHtml(pending_notify.audio));
            if (pending_notify.subs) parts.push('💬 ' + escapeHtml(pending_notify.subs));
            if (parts.length && window.Lampa && Lampa.Noty) {
                Lampa.Noty.show(parts.join('   •   '), { time: 3500 });
            }
            pending_notify.audio = '';
            pending_notify.subs = '';
        }, 500);
    }

    // ---------- Прямой вызов Luna API для webOS ----------

    function sendLuna(method, params, call, fail) {
        if (!isWebOS() || typeof webOS === 'undefined' || !webOS.service) return;
        webOS.service.request("luna://com.webos.media", {
            method: method,
            parameters: params,
            onSuccess: function (res) {
                if (call) call(res);
            },
            onFailure: function (err) {
                log('Luna ' + method + ' failed:', err);
                if (fail) fail(err);
            }
        });
    }

    // ---------- Ручной выбор дорожки пользователем ----------

    function onUserSelectedAudio(track) {
        if (!track || !isEnabled()) return;

        var tIdx = resolveTrackIndex(track, current_tracks, -1, false);
        var tLabel = getTrackLabel(track, tIdx, false);
        var tLang = getTrackLang(track, tIdx, false);
        var tChannels = track.channels || (track.extra && track.extra.channels) || '';
        var tCodec = track.codec || (track.extra && (track.extra.fourCC || track.extra.codec)) || '';
        var tStudio = extractStudio(tLabel) || extractStudio(track.title);

        var audioData = {
            index: tIdx >= 0 ? tIdx : track.index,
            label: tLabel,
            lang: tLang,
            channels: tChannels,
            codec: tCodec,
            studio: tStudio,
            title: track.title || tLabel || tLang
        };

        current_state.target_audio = track;
        current_state.target_audio_is_webos = Boolean(current_tracks_is_webos && typeof track.index === 'number');
        var v = window.Lampa && Lampa.PlayerVideo && Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
        if (v && v.mediaId) {
            current_state.confirmed_audio_media_id = v.mediaId;
            current_state.applied_audio_media_id = v.mediaId;
        }
        persistPreferences(audioData, undefined);
    }

    function onUserSelectedSubs(sub) {
        if (!sub || !isSubsEnabled()) return;

        clearSubsSelectTimer();
        current_state.subs_confirm_inflight = false;

        var rawTitle = cleanString(sub.title || sub.label || '');
        var isOff = sub.index === -1 || rawTitle === 'отключено' || rawTitle === 'disabled' || rawTitle === 'выкл' || rawTitle === 'off';
        var sIdx = isOff ? -1 : resolveTrackIndex(sub, current_subs, -1, true);
        var sLabel = isOff ? '' : getTrackLabel(sub, sIdx, true);
        var sTitle = isOff ? tr('tr_off') : (sub.title || sLabel);
        var isForced = cleanString(sTitle).indexOf('forced') !== -1 || cleanString(sTitle).indexOf('форс') !== -1;

        var subsData = {
            off: isOff,
            index: isOff ? -1 : (sIdx >= 0 ? sIdx : sub.index),
            label: sLabel,
            lang: isOff ? '' : getTrackLang(sub, sIdx, true),
            forced: isForced,
            title: sTitle
        };

        current_state.target_subs = sub;
        current_state.target_subs_is_webos = Boolean(current_subs_is_webos && !isCustomSubsList(current_subs, null));
        var v = window.Lampa && Lampa.PlayerVideo && Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
        if (v && v.mediaId) {
            current_state.confirmed_subs_media_id = v.mediaId;
            current_state.applied_subs_media_id = v.mediaId;
        }
        persistPreferences(undefined, subsData);
    }

    // ---------- Автоматическое применение аудиодорожки ----------

    function autoApplyAudio(tracks, isWebOSTracks, allowUpgrade) {
        if (!isEnabled()) return;
        if (!tracks || !tracks.length) return;

        var v = Lampa.PlayerVideo && Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
        var currentMediaId = (v && v.mediaId) || '';
        var isVoiceovers = Boolean(!isWebOSTracks && tracks[0] && typeof tracks[0].onSelect === 'function' && typeof tracks[0].index === 'undefined');

        // На webOS игнорируем предварительные HTML5 треки для нативных потоков (ждём Luna webos_tracks),
        // но пропускаем HLS/DASH/MSE потоки и voiceovers онлайн-балансеров
        if (!isWebOSTracks && !isVoiceovers && isWebOS() && !isProgrammaticStream(v)) {
            log('Skipping generic HTML5 tracks on webOS in favor of Luna tracks');
            return;
        }

        // Защита от повторного применения: по mediaId на webOS Luna или по флагу audio_done на программных потоках
        if (!allowUpgrade) {
            if (isWebOSTracks && currentMediaId) {
                if (current_state.applied_audio_media_id === currentMediaId) return;
            } else if (current_state.audio_done) {
                return;
            }
        }

        var prefs = findSavedPreferences();
        var savedAudio = prefs && prefs.audio;

        var targetTrack = null;
        var bestScore = 0;
        var isFallbackApply = false;

        if (savedAudio) {
            for (var i = 0; i < tracks.length; i++) {
                var trIdx = resolveTrackIndex(tracks[i], tracks, i, false);
                var s = scoreAudioMatch(tracks[i], savedAudio, trIdx);
                if (s > bestScore) {
                    bestScore = s;
                    targetTrack = tracks[i];
                }
            }
        }

        // Фоллбек на язык по умолчанию (не перезатирает явно сохранённый выбор другого языка)
        if (!targetTrack || bestScore < 25) {
            var defLang = normLang(opt('track_remember_default_lang'));
            var savedLang = savedAudio ? normLang(savedAudio.lang) : '';
            var conflictsWithSavedLang = Boolean(savedAudio && savedLang && defLang && savedLang !== defLang);

            if (!conflictsWithSavedLang && defLang && defLang !== 'orig') {
                var fallbackTrack = null;
                for (var j = 0; j < tracks.length; j++) {
                    var defIdx = resolveTrackIndex(tracks[j], tracks, j, false);
                    if (normLang(getTrackLang(tracks[j], defIdx, false)) === defLang) {
                        fallbackTrack = tracks[j];
                        break;
                    }
                }
                if (fallbackTrack) {
                    targetTrack = fallbackTrack;
                    isFallbackApply = true;
                }
            } else if (conflictsWithSavedLang && bestScore < 10) {
                // Если сохранённый иностранный язык вообще не совпал даже по индексу — оставляем оригинал потока
                targetTrack = null;
            }
        }

        if (targetTrack) {
            if (allowUpgrade && current_state.audio_done && bestScore <= current_state.applied_audio_score) {
                return;
            }

            var wasAlreadySelected = Boolean(targetTrack.selected);
            var targetPos = resolveTrackIndex(targetTrack, tracks, 0, false);
            var useDirectLuna = isWebOS() && Boolean(isWebOSTracks) && Boolean(currentMediaId) && typeof targetTrack.index === 'number';

            current_state.target_audio = targetTrack;
            current_state.target_audio_is_webos = Boolean(isWebOSTracks && typeof targetTrack.index === 'number');
            current_state.applied_audio_media_id = isWebOSTracks ? currentMediaId : '';
            current_state.applied_audio_score = bestScore;
            current_state.audio_done = true;

            log('Auto-applying audio track (score ' + bestScore + ') index ' + targetPos, {
                title: targetTrack.title || targetTrack.label || targetTrack.name,
                isWebOS: isWebOSTracks,
                mediaId: currentMediaId
            });

            try {
                // 1. Очищаем selected строго на ВСЕХ треках; на webOS не дёргаем сеттер enabled,
                // чтобы не дублировать вызов Luna selectTrack
                tracks.forEach(function (t) {
                    if (!useDirectLuna) t.enabled = false;
                    t.selected = false;
                });
                if (!useDirectLuna) targetTrack.enabled = true;
                targetTrack.selected = true;

                // Для онлайн-балансеров с data.voiceovers вызываем onSelect элемента не более одного раза на старт эпизода
                if (!useDirectLuna && !wasAlreadySelected && typeof targetTrack.onSelect === 'function') {
                    var epInfo = extractMediaInfo();
                    var pdUrl = '';
                    try {
                        var pd = window.Lampa && Lampa.Player && Lampa.Player.playdata && Lampa.Player.playdata();
                        pdUrl = (pd && typeof pd.url === 'string') ? pd.url : '';
                    } catch (ve) {}
                    var voiceSig = [
                        epInfo.card_id,
                        epInfo.clean_title,
                        epInfo.title,
                        pdUrl,
                        getTrackLabel(targetTrack, targetPos, false) || targetTrack.title || targetTrack.name || targetPos
                    ].join('|');
                    var nowTs = Date.now();
                    if (last_voiceover_switch.key !== voiceSig || (nowTs - last_voiceover_switch.time >= 5000)) {
                        last_voiceover_switch.key = voiceSig;
                        last_voiceover_switch.time = nowTs;
                        targetTrack.onSelect(targetTrack);
                    } else {
                        log('Skipping duplicate voiceover.onSelect loop for ' + voiceSig);
                    }
                }

                // Синхронизируем параметры PlayerVideo для ядра Lampa
                if (window.Lampa && Lampa.PlayerVideo && Lampa.PlayerVideo.setParams && typeof targetPos === 'number' && targetPos >= 0) {
                    try {
                        var pCurrent = (Lampa.PlayerVideo.saveParams && Lampa.PlayerVideo.saveParams()) || {};
                        pCurrent.track = targetPos;
                        Lampa.PlayerVideo.setParams(pCurrent);
                    } catch (pe) {}
                }

                // 2. Для webOS: единичный прямой вызов Luna selectTrack с защитой от параллельного дубля на timeupdate
                if (useDirectLuna) {
                    current_state.audio_confirm_inflight = true;
                    sendLuna("selectTrack", {
                        type: "audio",
                        mediaId: currentMediaId,
                        index: targetTrack.index
                    }, function () {
                        current_state.audio_confirm_inflight = false;
                        log('Luna selectTrack audio OK for mediaId ' + currentMediaId);
                        current_state.confirmed_audio_media_id = currentMediaId;
                    }, function () {
                        current_state.audio_confirm_inflight = false;
                    });
                    if (v) v.webos_tracks = tracks;
                }

                // 3. Уведомление (не спамим тостом на новом фильме, если дефолтная дорожка уже была активна)
                if (!(isFallbackApply && wasAlreadySelected)) {
                    var trackName = targetTrack.title || getTrackLabel(targetTrack, targetPos, false) || targetTrack.language || (tr('tr_track_n') + ' ' + (targetPos + 1));
                    pending_notify.audio = trackName;
                    scheduleNotification();
                }
            } catch (e) {
                console.error('TrackRemember', 'Error applying audio track:', e);
            }
        }
    }

    // ---------- Автоматическое применение субтитров ----------

    function autoApplySubs(subs, isWebOSSubs, allowUpgrade) {
        if (!isSubsEnabled()) return;
        if (!subs || !subs.length) return;

        var v = Lampa.PlayerVideo && Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
        var currentMediaId = (v && v.mediaId) || '';
        var isCustom = !isWebOSSubs && isCustomSubsList(subs, v);

        if (!isWebOSSubs && !isCustom && isWebOS() && !isProgrammaticStream(v)) {
            return;
        }

        var prefs = findSavedPreferences();
        var savedSubs = prefs && prefs.subs;
        if (!savedSubs) return;

        // Разрешаем повторный проход при allowUpgrade или если пришли внешние customSubs при выключенных сабах / до успешного подбора
        if (!allowUpgrade) {
            if (isWebOSSubs && currentMediaId) {
                if (current_state.applied_subs_media_id === currentMediaId) return;
            } else if (current_state.subs_done && !(isCustom && savedSubs.off)) {
                return;
            }
        }

        var useDirectLuna = isWebOS() && Boolean(isWebOSSubs) && !isCustom && Boolean(currentMediaId);

        try {
            if (savedSubs.off) {
                clearSubsSelectTimer();
                current_state.subs_confirm_inflight = false;
                if (isWebOSSubs) current_state.applied_subs_media_id = currentMediaId;
                current_state.subs_done = true;
                current_state.target_subs_is_webos = Boolean(isWebOSSubs && !isCustom);

                log('Auto-disabling subtitles per preference');
                subs.forEach(function (s) {
                    if (!useDirectLuna) s.mode = 'disabled';
                    s.selected = false;
                });

                // Единственная галочка — на пункте «Отключено» (index === -1)
                var offItem = subs.filter(function (s) { return s.index === -1; })[0];
                if (offItem) {
                    if (!useDirectLuna) offItem.mode = 'showing';
                    offItem.selected = true;
                    current_state.target_subs = offItem;
                } else if (!isCustom && subs[0] && subs[0].index === -1) {
                    subs[0].selected = true;
                    current_state.target_subs = subs[0];
                } else {
                    current_state.target_subs = { index: -1, selected: true };
                }

                // Синхронизируем параметры PlayerVideo: sub = -1 блокирует запуск subtitles_start в loadSubs
                if (window.Lampa && Lampa.PlayerVideo && Lampa.PlayerVideo.setParams) {
                    try {
                        var pCurrentSubOff = (Lampa.PlayerVideo.saveParams && Lampa.PlayerVideo.saveParams()) || {};
                        pCurrentSubOff.sub = -1;
                        Lampa.PlayerVideo.setParams(pCurrentSubOff);
                    } catch (pe) {}
                }

                if (useDirectLuna) {
                    if (offItem && hasOwnModeSetter(offItem)) {
                        // Штатный сеттер WebOSManager синхронизирует приватный subtitle_visible = false;
                        // финальное подтверждение выполнит confirmHardwarePlayback на старте воспроизведения
                        offItem.mode = 'showing';
                        current_state.subs_setter_synced_media_id = currentMediaId;
                    } else {
                        current_state.subs_confirm_inflight = true;
                        sendLuna("setSubtitleEnable", { mediaId: currentMediaId, enable: false }, function () {
                            current_state.subs_confirm_inflight = false;
                            log('Luna setSubtitleEnable false OK for mediaId ' + currentMediaId);
                            current_state.confirmed_subs_media_id = currentMediaId;
                        }, function () {
                            current_state.subs_confirm_inflight = false;
                        });
                    }
                    if (v) v.webos_subs = subs;
                }

                if (window.jQuery || window.$) {
                    $('.player-video__subtitles').addClass('hide');
                }
            } else {
                var targetSub = null;
                var bestScore = 0;
                for (var i = 0; i < subs.length; i++) {
                    if (subs[i].index === -1) continue;
                    var subIdx = resolveTrackIndex(subs[i], subs, i, true);
                    var sc = scoreSubsMatch(subs[i], savedSubs, subIdx);
                    if (sc > bestScore) {
                        bestScore = sc;
                        targetSub = subs[i];
                    }
                }

                if (targetSub && bestScore >= 25) {
                    if (allowUpgrade && current_state.subs_done && bestScore <= current_state.applied_subs_score) {
                        return;
                    }

                    clearSubsSelectTimer();
                    current_state.target_subs = targetSub;
                    current_state.target_subs_is_webos = Boolean(isWebOSSubs && !isCustom);
                    if (isWebOSSubs) current_state.applied_subs_media_id = currentMediaId;
                    current_state.applied_subs_score = bestScore;
                    current_state.subs_done = true;

                    var tSubIdx = resolveTrackIndex(targetSub, subs, 0, true);
                    log('Auto-applying subtitles (score ' + bestScore + ') index ' + tSubIdx, {
                        title: targetSub.title || targetSub.label,
                        mediaId: currentMediaId,
                        isCustom: isCustom
                    });

                    subs.forEach(function (s) {
                        if (!useDirectLuna) s.mode = 'disabled';
                        s.selected = false;
                    });
                    if (!useDirectLuna) targetSub.mode = 'showing';
                    targetSub.selected = true;

                    // Синхронизируем параметры PlayerVideo: задаем точный index сабов, предотвращая запуск subtitles_start
                    if (window.Lampa && Lampa.PlayerVideo && Lampa.PlayerVideo.setParams && typeof tSubIdx === 'number') {
                        try {
                            var pCurrentSub = (Lampa.PlayerVideo.saveParams && Lampa.PlayerVideo.saveParams()) || {};
                            pCurrentSub.sub = tSubIdx;
                            Lampa.PlayerVideo.setParams(pCurrentSub);
                        } catch (pe) {}
                    }

                    if (useDirectLuna) {
                        if (hasOwnModeSetter(targetSub)) {
                            // Вызываем сеттер WebOSManager: он ставит subtitle_visible = true (переживает перемотку rewound());
                            // финальное аппаратное подтверждение выполнит confirmHardwarePlayback после старта декодера
                            targetSub.mode = 'showing';
                            current_state.subs_setter_synced_media_id = currentMediaId;
                        } else {
                            current_state.subs_confirm_inflight = true;
                            sendLuna("setSubtitleEnable", { mediaId: currentMediaId, enable: true });
                            subs_select_timer = setTimeout(function () {
                                subs_select_timer = null;
                                var liveV = Lampa.PlayerVideo && Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
                                if (!liveV || liveV.mediaId !== currentMediaId || !current_state.target_subs || current_state.target_subs.index === -1) {
                                    current_state.subs_confirm_inflight = false;
                                    return;
                                }
                                sendLuna("selectTrack", {
                                    type: "text",
                                    mediaId: currentMediaId,
                                    index: targetSub.index
                                }, function () {
                                    current_state.subs_confirm_inflight = false;
                                    log('Luna selectTrack text OK for mediaId ' + currentMediaId);
                                    current_state.confirmed_subs_media_id = currentMediaId;
                                }, function () {
                                    current_state.subs_confirm_inflight = false;
                                });
                            }, 550);
                        }
                        if (v) v.webos_subs = subs;
                    }

                    if (window.jQuery || window.$) {
                        $('.player-video__subtitles').removeClass('hide');
                    }

                    var subName = targetSub.title || getTrackLabel(targetSub, tSubIdx, true) || targetSub.language || tr('tr_subtitles');
                    pending_notify.subs = subName;
                    scheduleNotification();
                }
            }
        } catch (e) {
            console.error('TrackRemember', 'Error applying subtitles:', e);
        }
    }

    // ---------- Подтверждение аппаратного переключения на timeupdate / playing ----------

    // Когда видео реально начало воспроизводиться (timeupdate > 0.1s или playing),
    // аппаратный пайплайн starfish-media-pipeline 100% готов к переключению треков.
    function confirmHardwarePlayback() {
        if (!isWebOS()) return;
        var v = Lampa.PlayerVideo && Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
        var currentMediaId = (v && v.mediaId) || '';
        if (!currentMediaId || isProgrammaticStream(v)) return;

        // 1. Подтверждаем аудиодорожку (только для нативных webOS треков с числовым index)
        if (current_state.target_audio &&
            current_state.target_audio_is_webos !== false &&
            typeof current_state.target_audio.index === 'number' &&
            current_state.confirmed_audio_media_id !== currentMediaId &&
            !current_state.audio_confirm_inflight &&
            current_state.audio_confirm_attempts < MAX_CONFIRM_ATTEMPTS) {
            current_state.audio_confirm_inflight = true;
            current_state.audio_confirm_attempts++;
            log('Confirming hardware audio selectTrack at playback (attempt ' + current_state.audio_confirm_attempts + ') for mediaId ' + currentMediaId, current_state.target_audio.index);
            sendLuna("selectTrack", {
                type: "audio",
                mediaId: currentMediaId,
                index: current_state.target_audio.index
            }, function () {
                current_state.audio_confirm_inflight = false;
                current_state.confirmed_audio_media_id = currentMediaId;
                log('Confirmed audio hardware switch OK for mediaId ' + currentMediaId);
            }, function () {
                current_state.audio_confirm_inflight = false;
            });
            if (v && v.webos_tracks) {
                v.webos_tracks.forEach(function (t) {
                    t.selected = (t.index === current_state.target_audio.index);
                });
            }
        }

        // 2. Подтверждаем субтитры (только для нативных webOS субтитров, не для внешних customSubs)
        if (current_state.target_subs &&
            current_state.target_subs_is_webos !== false &&
            current_state.confirmed_subs_media_id !== currentMediaId &&
            !current_state.subs_confirm_inflight &&
            current_state.subs_confirm_attempts < MAX_CONFIRM_ATTEMPTS) {
            var isTargetOff = current_state.target_subs.index === -1;
            if (isTargetOff) {
                current_state.subs_confirm_attempts++;
                log('Confirming hardware subtitles disabled (attempt ' + current_state.subs_confirm_attempts + ') for mediaId ' + currentMediaId);
                if (hasOwnModeSetter(current_state.target_subs)) {
                    current_state.target_subs.mode = 'showing';
                    current_state.subs_setter_synced_media_id = currentMediaId;
                    current_state.confirmed_subs_media_id = currentMediaId;
                } else {
                    current_state.subs_confirm_inflight = true;
                    sendLuna("setSubtitleEnable", { mediaId: currentMediaId, enable: false }, function () {
                        current_state.subs_confirm_inflight = false;
                        current_state.confirmed_subs_media_id = currentMediaId;
                    }, function () {
                        current_state.subs_confirm_inflight = false;
                    });
                }
                if (window.jQuery || window.$) $('.player-video__subtitles').addClass('hide');
            } else if (typeof current_state.target_subs.index === 'number' && current_state.target_subs.index !== -1) {
                var targetSubIndex = current_state.target_subs.index;
                current_state.subs_confirm_attempts++;
                log('Confirming hardware subtitles selectTrack (attempt ' + current_state.subs_confirm_attempts + ') for mediaId ' + currentMediaId, targetSubIndex);
                if (hasOwnModeSetter(current_state.target_subs)) {
                    current_state.target_subs.mode = 'showing';
                    current_state.subs_setter_synced_media_id = currentMediaId;
                    current_state.confirmed_subs_media_id = currentMediaId;
                } else {
                    current_state.subs_confirm_inflight = true;
                    sendLuna("setSubtitleEnable", { mediaId: currentMediaId, enable: true });
                    clearSubsSelectTimer();
                    subs_select_timer = setTimeout(function () {
                        subs_select_timer = null;
                        var liveV = Lampa.PlayerVideo && Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
                        if (!liveV || liveV.mediaId !== currentMediaId || !current_state.target_subs || current_state.target_subs.index === -1) {
                            current_state.subs_confirm_inflight = false;
                            return;
                        }
                        sendLuna("selectTrack", {
                            type: "text",
                            mediaId: currentMediaId,
                            index: targetSubIndex
                        }, function () {
                            current_state.subs_confirm_inflight = false;
                            current_state.confirmed_subs_media_id = currentMediaId;
                            log('Confirmed subs hardware switch OK for mediaId ' + currentMediaId);
                        }, function () {
                            current_state.subs_confirm_inflight = false;
                        });
                    }, 500);
                }
                if (window.jQuery || window.$) $('.player-video__subtitles').removeClass('hide');
            }
            if (v && v.webos_subs) {
                var targetSubIdx = isTargetOff ? -1 : current_state.target_subs.index;
                v.webos_subs.forEach(function (s) {
                    s.selected = (s.index === targetSubIdx);
                });
            }
        }
    }

    // ---------- Гарантия ОДНОЙ галочки в меню выбора (Select.show) ----------

    function isAudioTracksSelect(object) {
        if (!object || !object.items) return false;
        if (current_tracks && object.items === current_tracks) return true;
        var title = object.title || '';
        var expTracks = (window.Lampa && Lampa.Lang && Lampa.Lang.translate('player_tracks')) || '';
        if (title && (title === expTracks || title === 'Аудиодорожки' || title === 'Audio tracks')) return true;
        if (player_active) {
            var expVoice = (window.Lampa && Lampa.Lang && Lampa.Lang.translate('player_voice')) || '';
            var expTorrVoice = (window.Lampa && Lampa.Lang && Lampa.Lang.translate('torrent_parser_voice')) || '';
            if (title && (title === expVoice || title === expTorrVoice || title === 'Перевод' || title === 'Озвучка' || title === 'Voiceover')) {
                return true;
            }
            if (object.items.length && object.items[0]) {
                var it = object.items[0];
                if (it.extra && (it.extra.channels || it.extra.fourCC)) return true;
                if (typeof it.enabled === 'boolean' && (typeof it.language === 'string' || typeof it.index === 'number')) return true;
            }
        }
        return false;
    }

    function isSubsSelect(object) {
        if (!object || !object.items) return false;
        if (current_subs && object.items === current_subs) return true;
        var title = object.title || '';
        var expSubs = (window.Lampa && Lampa.Lang && Lampa.Lang.translate('player_subs')) || '';
        if (title && (title === expSubs || title === 'Субтитры' || title === 'Subtitles')) return true;
        if (player_active && !title && object.items.length && object.items[0]) {
            var it = object.items[0];
            if (it.mode === 'disabled' || it.mode === 'showing' || Boolean(it.vtt || it.ass)) return true;
        }
        return false;
    }

    // Санитизация галочек: гарантирует ровно один выбранный элемент в меню
    function enforceSingleSelection(items, targetItem) {
        if (!items || !items.length) return;
        var chosen = null;
        if (targetItem) {
            for (var i = 0; i < items.length; i++) {
                if (items[i] === targetItem || (typeof targetItem.index !== 'undefined' && items[i].index === targetItem.index)) {
                    chosen = items[i];
                    break;
                }
            }
        }
        if (!chosen) {
            // Если целевой не передан или не найден по индексу, берем последний с selected: true
            for (var k = items.length - 1; k >= 0; k--) {
                if (items[k].selected) {
                    chosen = items[k];
                    break;
                }
            }
        }
        if (!chosen) chosen = items[0];

        // Оставляем selected ТОЛЬКО у одного элемента
        for (var j = 0; j < items.length; j++) {
            items[j].selected = (items[j] === chosen);
        }
    }

    function runSelectHandlerOnce(handler, item) {
        if (in_select_callback) return;
        in_select_callback = true;
        try {
            handler(item);
        } catch (e) {
            log('Select handler error:', e && e.message);
        } finally {
            in_select_callback = false;
        }
    }

    function wrapItemsOnSelect(items, handler) {
        if (!items || !items.length) return;
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            if (item && typeof item.onSelect === 'function' && !item.__tr_item_wrapped) {
                (function (it, origFn) {
                    it.__tr_item_wrapped = true;
                    it.onSelect = function () {
                        var r = origFn.apply(this, arguments);
                        runSelectHandlerOnce(handler, it);
                        return r;
                    };
                })(item, item.onSelect);
            }
        }
    }

    function attachSelectHook() {
        if (!window.Lampa || !Lampa.Select || !Lampa.Select.show) return;
        if (Lampa.Select.__tr_show_hooked) return;

        var origShow = Lampa.Select.show;
        Lampa.Select.show = function (object) {
            if (object && object.items && object.items.length) {
                if (isAudioTracksSelect(object)) {
                    if (isEnabled()) {
                        if (!current_tracks) current_tracks = object.items;
                        enforceSingleSelection(object.items, current_state.target_audio);
                        wrapItemsOnSelect(object.items, onUserSelectedAudio);
                        if (object.onSelect && !object.__tr_wrapped) {
                            object.__tr_wrapped = true;
                            var origAudioSelect = object.onSelect;
                            object.onSelect = function (a) {
                                var res = origAudioSelect.apply(this, arguments);
                                runSelectHandlerOnce(onUserSelectedAudio, a);
                                return res;
                            };
                        }
                    }
                } else if (isSubsSelect(object)) {
                    if (isSubsEnabled()) {
                        if (!current_subs) current_subs = object.items;
                        enforceSingleSelection(object.items, current_state.target_subs);
                        wrapItemsOnSelect(object.items, onUserSelectedSubs);
                        if (object.onSelect && !object.__tr_wrapped) {
                            object.__tr_wrapped = true;
                            var origSubsSelect = object.onSelect;
                            object.onSelect = function (a) {
                                var res = origSubsSelect.apply(this, arguments);
                                runSelectHandlerOnce(onUserSelectedSubs, a);
                                return res;
                            };
                        }
                    }
                }
            }
            return origShow.apply(this, arguments);
        };
        Lampa.Select.__tr_show_hooked = true;
    }

    // ---------- Перехват методов интерфейса плеера ----------

    function resetConfirmationState() {
        clearPendingTimers();
        current_state.applied_audio_media_id = '';
        current_state.applied_subs_media_id = '';
        current_state.confirmed_audio_media_id = '';
        current_state.confirmed_subs_media_id = '';
        current_state.subs_setter_synced_media_id = '';
        current_state.audio_confirm_inflight = false;
        current_state.subs_confirm_inflight = false;
        current_state.audio_confirm_attempts = 0;
        current_state.subs_confirm_attempts = 0;
    }

    function reapplyOnTranslate(where) {
        if (where === 'tracks' && current_tracks && current_tracks.length) {
            try { autoApplyAudio(current_tracks, current_tracks_is_webos, true); } catch (e) { log('reapplyOnTranslate tracks error:', e && e.message); }
        }
        if (where === 'subs' && current_subs && current_subs.length) {
            try { autoApplySubs(current_subs, current_subs_is_webos, true); } catch (e) { log('reapplyOnTranslate subs error:', e && e.message); }
        }
    }

    function attachPlayerHooks() {
        attachSelectHook();

        if (!window.Lampa || !Lampa.PlayerPanel) return;

        // 1. Хук PlayerPanel.setTranslate и PlayerPanel.updateTranslate
        if (Lampa.PlayerPanel.setTranslate && !Lampa.PlayerPanel.__tr_translate_hooked) {
            var origSetTranslate = Lampa.PlayerPanel.setTranslate;
            Lampa.PlayerPanel.setTranslate = function (data) {
                var res = origSetTranslate.apply(this, arguments);
                if (data && typeof data === 'object') {
                    if (data.tracks) {
                        current_translates.tracks = data.tracks;
                        reapplyOnTranslate('tracks');
                    }
                    if (data.subs) {
                        current_translates.subs = data.subs;
                        reapplyOnTranslate('subs');
                    }
                }
                return res;
            };
            Lampa.PlayerPanel.__tr_translate_hooked = true;
        }

        if (Lampa.PlayerPanel.updateTranslate && !Lampa.PlayerPanel.__tr_update_translate_hooked) {
            var origUpdateTranslate = Lampa.PlayerPanel.updateTranslate;
            Lampa.PlayerPanel.updateTranslate = function (where, data) {
                var res = origUpdateTranslate.apply(this, arguments);
                if (where === 'tracks' && data) {
                    current_translates.tracks = data;
                    reapplyOnTranslate('tracks');
                }
                if (where === 'subs' && data) {
                    current_translates.subs = data;
                    reapplyOnTranslate('subs');
                }
                return res;
            };
            Lampa.PlayerPanel.__tr_update_translate_hooked = true;
        }

        // 2. Хук PlayerPanel.setTracks
        if (Lampa.PlayerPanel.setTracks && !Lampa.PlayerPanel.__tr_tracks_hooked) {
            var origSetTracks = Lampa.PlayerPanel.setTracks;
            Lampa.PlayerPanel.setTracks = function (tr) {
                player_active = true;
                current_tracks = tr;
                current_tracks_is_webos = false;
                var res = origSetTracks.apply(this, arguments);
                try { autoApplyAudio(tr, false); } catch (e) { log('setTracks hook error:', e && e.message); }
                return res;
            };
            Lampa.PlayerPanel.__tr_tracks_hooked = true;
        }

        // 3. Хук PlayerPanel.setSubs
        if (Lampa.PlayerPanel.setSubs && !Lampa.PlayerPanel.__tr_subs_hooked) {
            var origSetSubs = Lampa.PlayerPanel.setSubs;
            Lampa.PlayerPanel.setSubs = function (su) {
                player_active = true;
                current_subs = su;
                current_subs_is_webos = false;
                var res = origSetSubs.apply(this, arguments);
                try { autoApplySubs(su, false); } catch (e) { log('setSubs hook error:', e && e.message); }
                return res;
            };
            Lampa.PlayerPanel.__tr_subs_hooked = true;
        }

        // 4. Слушатели событий PlayerVideo
        if (Lampa.PlayerVideo && Lampa.PlayerVideo.listener && !Lampa.PlayerVideo.__tr_listener_hooked) {
            // Событие переводов из ядра Lampa (например, HlsStream.createParser)
            Lampa.PlayerVideo.listener.follow('translate', function (e) {
                if (!e) return;
                if (e.where === 'tracks' && e.translate) {
                    current_translates.tracks = e.translate;
                    reapplyOnTranslate('tracks');
                }
                if (e.where === 'subs' && e.translate) {
                    current_translates.subs = e.translate;
                    reapplyOnTranslate('subs');
                }
            });

            // WebOS Luna аппаратные дорожки
            Lampa.PlayerVideo.listener.follow('webos_tracks', function (e) {
                if (e && e.tracks) {
                    player_active = true;
                    current_tracks = e.tracks;
                    current_tracks_is_webos = true;
                    autoApplyAudio(e.tracks, true);
                }
            });

            Lampa.PlayerVideo.listener.follow('webos_subs', function (e) {
                if (e && e.subs) {
                    player_active = true;
                    current_subs = e.subs;
                    current_subs_is_webos = true;
                    autoApplySubs(e.subs, true);
                }
            });

            // Стандартные события плеера (HLS, DASH, HTML5 video, customSubs)
            Lampa.PlayerVideo.listener.follow('tracks', function (e) {
                if (e && e.tracks) {
                    player_active = true;
                    current_tracks = e.tracks;
                    current_tracks_is_webos = false;
                    autoApplyAudio(e.tracks, false);
                }
            });

            Lampa.PlayerVideo.listener.follow('subs', function (e) {
                if (e && e.subs) {
                    player_active = true;
                    current_subs = e.subs;
                    current_subs_is_webos = false;
                    autoApplySubs(e.subs, false);
                }
            });

            // На webOS Lampa пересоздает <video> после зондирования:
            // ловим reset_continue и timeupdate для подтверждения аппаратного переключения
            Lampa.PlayerVideo.listener.follow('reset_continue', function () {
                log('WebOS reset_continue detected — video element recreated');
                resetConfirmationState();
            });

            Lampa.PlayerVideo.listener.follow('timeupdate', function (e) {
                if (e && typeof e.current === 'number' && e.current > 0.1) {
                    confirmHardwarePlayback();
                }
            });

            Lampa.PlayerVideo.listener.follow('playing', function () {
                if (playing_confirm_timer) clearTimeout(playing_confirm_timer);
                playing_confirm_timer = setTimeout(function () {
                    playing_confirm_timer = null;
                    confirmHardwarePlayback();
                }, 200);
            });

            // Защита субтитров на webOS после перемотки (WebOSManager.rewound вызывается через 1000мс после rewind)
            Lampa.PlayerVideo.listener.follow('rewind', function () {
                if (!isWebOS()) return;
                if (rewind_subs_timer) clearTimeout(rewind_subs_timer);
                rewind_subs_timer = setTimeout(function () {
                    rewind_subs_timer = null;
                    var v = Lampa.PlayerVideo && Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
                    var mid = (v && v.mediaId) || '';
                    if (!mid || isProgrammaticStream(v)) return;
                    if (current_state.target_subs &&
                        current_state.target_subs_is_webos !== false &&
                        typeof current_state.target_subs.index === 'number' &&
                        current_state.target_subs.index !== -1 &&
                        current_state.subs_setter_synced_media_id !== mid) {
                        sendLuna("setSubtitleEnable", { mediaId: mid, enable: true });
                    }
                }, 1150);
            });

            Lampa.PlayerVideo.__tr_listener_hooked = true;
        }

        // 5. Мост для PlayerVideo.saveParams
        if (Lampa.PlayerVideo && Lampa.PlayerVideo.saveParams && !Lampa.PlayerVideo.__tr_params_hooked) {
            var origSaveParams = Lampa.PlayerVideo.saveParams;
            Lampa.PlayerVideo.saveParams = function () {
                var p = {};
                try { p = origSaveParams.apply(this, arguments) || {}; } catch (e) {}
                if (isEnabled() && current_state.target_audio && typeof current_state.target_audio.index === 'number') {
                    p.track = current_state.target_audio.index;
                }
                if (isSubsEnabled()) {
                    if (current_state.target_subs && typeof current_state.target_subs.index === 'number') {
                        p.sub = current_state.target_subs.index;
                    } else if (!current_state.subs_done) {
                        var prefs = findSavedPreferences();
                        if (prefs && prefs.subs && prefs.subs.off) {
                            p.sub = -1;
                        }
                    }
                }
                return p;
            };
            Lampa.PlayerVideo.__tr_params_hooked = true;
        }

        // 6. Управление жизненным циклом (start / destroy)
        if (Lampa.Player && Lampa.Player.listener) {
            if (Lampa.Player.__tr_start_fn) {
                try { Lampa.Player.listener.remove('start', Lampa.Player.__tr_start_fn); } catch (e) {}
            }
            if (Lampa.Player.__tr_destroy_fn) {
                try { Lampa.Player.listener.remove('destroy', Lampa.Player.__tr_destroy_fn); } catch (e) {}
            }

            Lampa.Player.__tr_start_fn = function (data) {
                player_active = true;
                resetConfirmationState();
                current_state.target_audio = null;
                current_state.target_subs = null;
                current_state.target_audio_is_webos = null;
                current_state.target_subs_is_webos = null;
                current_state.applied_audio_score = 0;
                current_state.applied_subs_score = 0;
                current_state.audio_done = false;
                current_state.subs_done = false;
                current_tracks = null;
                current_subs = null;
                current_tracks_is_webos = false;
                current_subs_is_webos = false;

                // Подхватываем переводы из data.translate (ffprobe торрентов и балансеров)
                var initTr = (data && typeof data.translate === 'object' && data.translate) ? data.translate : null;
                current_translates.tracks = (initTr && initTr.tracks) ? initTr.tracks : null;
                current_translates.subs = (initTr && initTr.subs) ? initTr.subs : null;

                var info = extractMediaInfo(data);
                var hasNewInfo = Boolean(info.card_id || info.torrent_hash || info.clean_title);

                // Проверяем смену сериала (включая переход между сезонами одной карточки и переход торрент <-> балансер)
                var isDifferentShow = hasSessionIdentity() && hasNewInfo && !doesInfoMatchSession(info);

                if (isDifferentShow) {
                    log('Switched to different media, resetting active session', info);
                    active_session.audio = null;
                    active_session.subs = null;
                    active_session.card_id = info.card_id;
                    active_session.torrent_hash = info.torrent_hash;
                    active_session.clean_title = info.clean_title;
                } else {
                    if (info.card_id) active_session.card_id = info.card_id;
                    if (info.torrent_hash) active_session.torrent_hash = info.torrent_hash;
                    if (info.clean_title && !active_session.clean_title) active_session.clean_title = info.clean_title;
                }

                active_session.last_action = Date.now();
                log('Player start. Serial: ' + (active_session.clean_title || active_session.card_id || active_session.torrent_hash) +
                    ' | Has session audio: ' + Boolean(active_session.audio) + ' | Has session subs: ' + Boolean(active_session.subs));

                // Поддержка data.voiceovers онлайн-балансеров (Option.setTracks вызывается ядром напрямую в обход PlayerPanel.setTracks)
                if (data && Array.isArray(data.voiceovers) && data.voiceovers.length) {
                    current_tracks = data.voiceovers;
                    current_tracks_is_webos = false;
                    try { autoApplyAudio(data.voiceovers, false); } catch (e) { log('voiceovers apply error:', e && e.message); }
                }
            };

            Lampa.Player.__tr_destroy_fn = function () {
                player_active = false;
                last_voiceover_switch.key = '';
                last_voiceover_switch.time = 0;
                resetConfirmationState();
                current_state.audio_done = false;
                current_state.subs_done = false;
                current_state.applied_audio_score = 0;
                current_state.applied_subs_score = 0;
                current_translates.tracks = null;
                current_translates.subs = null;
                current_tracks = null;
                current_subs = null;
                current_tracks_is_webos = false;
                current_subs_is_webos = false;
                active_session.last_action = Date.now();
                log('Player destroy. Active session preserved.');
            };

            Lampa.Player.listener.follow('start', Lampa.Player.__tr_start_fn);
            Lampa.Player.listener.follow('destroy', Lampa.Player.__tr_destroy_fn);
        }
    }

    // ---------- Настройки плагина ----------

    function initSettings() {
        if (!window.Lampa || !Lampa.SettingsApi) return;

        if (Lampa.SettingsApi.__tr_settings_added) return;
        Lampa.SettingsApi.__tr_settings_added = true;

        initLang();

        Lampa.SettingsApi.addComponent({
            component: 'track_remember',
            name: tr('tr_component_name'),
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'track_remember',
            param: {
                name: 'track_remember_enabled',
                type: 'trigger',
                default: true
            },
            field: {
                name: tr('tr_enabled_name'),
                description: tr('tr_enabled_desc')
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'track_remember',
            param: {
                name: 'track_remember_subs',
                type: 'trigger',
                default: true
            },
            field: {
                name: tr('tr_subs_name'),
                description: tr('tr_subs_desc')
            }
        });

        var langValues = {
            'ru': tr('tr_lang_ru'),
            'en': tr('tr_lang_en'),
            'orig': tr('tr_lang_orig')
        };

        Lampa.SettingsApi.addParam({
            component: 'track_remember',
            param: {
                name: 'track_remember_default_lang',
                type: 'select',
                values: langValues,
                default: 'ru'
            },
            field: {
                name: tr('tr_deflang_name'),
                description: tr('tr_deflang_desc')
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'track_remember',
            param: {
                name: 'track_remember_notify',
                type: 'trigger',
                default: true
            },
            field: {
                name: tr('tr_notify_name'),
                description: tr('tr_notify_desc')
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'track_remember',
            param: {
                name: 'track_remember_debug',
                type: 'trigger',
                default: false
            },
            field: {
                name: tr('tr_debug_name'),
                description: tr('tr_debug_desc')
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'track_remember',
            param: {
                name: 'track_remember_clear',
                type: 'button'
            },
            field: {
                name: tr('tr_clear_name'),
                description: tr('tr_clear_desc')
            },
            onRender: function (item) {
                item.on('hover:enter', function () {
                    clearTimeout(journal_flush_timer);
                    journal_flush_timer = null;
                    journal.length = 0;
                    Lampa.Storage.set(STORAGE_KEY, {});
                    Lampa.Storage.set(JOURNAL_KEY, []);
                    active_session.audio = null;
                    active_session.subs = null;
                    Lampa.Noty.show(tr('tr_history_cleared'));
                });
            }
        });
    }

    // ---------- Запуск плагина ----------

    var plugin_started = false;
    var ready_attempts = 0;

    function startPlugin() {
        if (plugin_started) return;
        plugin_started = true;
        initLang();
        attachPlayerHooks();
        initSettings();
        log('Plugin v' + VERSION + ' initialized successfully');
    }

    function checkReady() {
        if (plugin_started) return;
        if (window.Lampa && Lampa.Player && Lampa.PlayerPanel && Lampa.SettingsApi && Lampa.Storage && Lampa.Select) {
            startPlugin();
        } else if (ready_attempts < MAX_READY_ATTEMPTS) {
            ready_attempts++;
            setTimeout(checkReady, 300);
        }
    }

    window.track_remember_plugin = {
        version: VERSION,
        active_session: active_session,
        current_state: current_state,
        cleanMediaTitle: cleanMediaTitle,
        isProgrammaticStream: isProgrammaticStream,
        scoreAudioMatch: scoreAudioMatch,
        scoreSubsMatch: scoreSubsMatch,
        extractMediaInfo: extractMediaInfo,
        findSavedPreferences: findSavedPreferences,
        persistPreferences: persistPreferences,
        autoApplyAudio: autoApplyAudio,
        autoApplySubs: autoApplySubs,
        confirmHardwarePlayback: confirmHardwarePlayback,
        enforceSingleSelection: enforceSingleSelection,
        onUserSelectedAudio: onUserSelectedAudio,
        onUserSelectedSubs: onUserSelectedSubs,
        isAudioTracksSelect: isAudioTracksSelect,
        isSubsSelect: isSubsSelect,
        flushJournal: flushJournal,
        journal: function () { return journal; }
    };

    if (window.appready) {
        checkReady();
    } else if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (e) {
            if (e && e.type === 'ready') checkReady();
        });
    } else {
        setTimeout(checkReady, 500);
    }
})();
