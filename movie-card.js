(function () {
    'use strict';

    if (!window.Lampa || window.lmxApplecation) return;
    window.lmxApplecation = true;
    const logoCache = new Map();

    // Иконка плагина
const PLUGIN_ICON = `
<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="g" cx="50%" cy="40%" r="60%">
      <stop offset="0%" stop-color="hsl(200,80%,85%)"/>
      <stop offset="60%" stop-color="hsl(200,80%,55%)"/>
      <stop offset="100%" stop-color="hsl(200,80%,35%)"/>
    </radialGradient>
  </defs>
  <circle cx="50" cy="50" r="38" fill="url(#g)"/>
</svg>
`;

    /**
     * Анализирует качество контента из данных ffprobe
     * Извлекает информацию о разрешении, HDR, Dolby Vision, аудио каналах
     */
    /**
     * Анализирует качество контента при переходе на страницу full
     */
    // Главная функция плагина
    function initializePlugin() {
        console.log('Applecation', 'v1.2.0');
        
        if (!Lampa.Platform.screen('tv')) {
            console.log('Applecation', 'TV mode only');
            return;
        }

        patchEpisodeTemplate();
        addCustomTemplate();
        addStyles();
        addSettings();
        attachLogoLoader();
        attachEpisodesCorePatch();
    }

    /**
     * Патч логики линии эпизодов (как отдельный episodes_core_patch.js, но интегрировано в Applecation)
     * Цель:
     * - эпизоды всегда идут 1..N, затем next (comeing)
     * - кнопка "Еще" (card-more) всегда последняя при ленивой догрузке
     * Без MutationObserver: патчим scroll.append() у нужной линии.
     */
    function attachEpisodesCorePatch(){
        try{
            if(window.applecation_episodes_core_patch) return;
            window.applecation_episodes_core_patch = true;

            // если где-то отдельно подключен старый плагин-перестановщик — глушим его флагом
            window.episodes_order_fix = true;
            window.episodes_core_patch = true;

            if(!window.Lampa || !Lampa.Utils || typeof Lampa.Utils.createInstance !== 'function') return;
            if(Lampa.Utils.__applecation_episodes_core_patch_applied) return;
            Lampa.Utils.__applecation_episodes_core_patch_applied = true;

            function looksLikeEpisodesLinePayload(element){
                try{
                    if(!element) return false;
                    if(!element.movie) return false;
                    if(!Array.isArray(element.results) || !element.results.length) return false;

                    var hits = 0;
                    for(var i = 0; i < element.results.length; i++){
                        var r = element.results[i];
                        if(!r) continue;

                        if(typeof r.episode_number === 'number') hits++;
                        if(typeof r.season_number === 'number') hits++;
                        if(r.comeing) hits++;
                        if(r.air_date) hits++;
                    }

                    return hits >= 3;
                }catch(e){
                    return false;
                }
            }

            function normalizeEpisodesResults(element){
                try{
                    var results = element.results || [];

                    var next = [];
                    var list = [];

                    for(var i = 0; i < results.length; i++){
                        var r = results[i];
                        if(!r) continue;

                        if(r.comeing) next.push(r);
                        else list.push(r);
                    }

                    // Сортируем по номеру эпизода
                    list.sort(function(a,b){
                        return (a.episode_number || 0) - (b.episode_number || 0);
                    });

                    

                    element.results = list.concat(next);
                }catch(e){}
            }

            function patchScrollAppendToKeepMoreLast(line){
                try{
                    if(!line || !line.scroll || typeof line.scroll.append !== 'function') return;
                    if(line.__applecation_episodes_scroll_append_patched) return;
                    line.__applecation_episodes_scroll_append_patched = true;

                    var originalAppend = line.scroll.append.bind(line.scroll);

                    line.scroll.append = function(object){
                        var node = object instanceof jQuery ? object[0] : object;

                        // "Еще" добавляем как обычно
                        if(node && node.classList && node.classList.contains('card-more')){
                            return originalAppend(object);
                        }

                        // Если "Еще" уже есть — вставляем перед ним
                        var body = typeof line.scroll.body === 'function' ? line.scroll.body(true) : null;
                        if(body){
                            var more = body.querySelector('.card-more');
                            if(more && node && node !== more){
                                body.insertBefore(node, more);
                                return;
                            }
                        }

                        return originalAppend(object);
                    };
                }catch(e){}
            }

            function patchLineCreate(line){
                try{
                    if(!line || typeof line.create !== 'function') return;
                    if(line.__applecation_episodes_create_patched) return;
                    line.__applecation_episodes_create_patched = true;

                    var originalCreate = line.create.bind(line);

                    line.create = function(){
                        // ставим перехват ДО рендера модулей линии
                        patchScrollAppendToKeepMoreLast(line);

                        var res = originalCreate();

                        // убираем стили "первого" у "Еще" (если MoreFirst навесил)
                        setTimeout(function(){
                            try{
                                var body = line && line.scroll && typeof line.scroll.body === 'function' ? line.scroll.body(true) : null;
                                var more = body ? body.querySelector('.card-more') : null;
                                if(more) more.classList.remove('card-more--first');
                            }catch(e){}
                        }, 0);

                        return res;
                    };
                }catch(e){}
            }

            var original = Lampa.Utils.createInstance;

            Lampa.Utils.createInstance = function(BaseClass, element, add_params, replace){
                var isEpisodesLine = looksLikeEpisodesLinePayload(element);

                var shouldReverse = Lampa.Storage.get('applecation_reverse_episodes', true);

                if(isEpisodesLine && shouldReverse){
                    normalizeEpisodesResults(element);
                }

                var instance = original.call(this, BaseClass, element, add_params, replace);

                if(isEpisodesLine && shouldReverse){
                    patchLineCreate(instance);
                }

                return instance;
            };
        }catch(e){}
    }

    // Переводы для настроек
    const translations = {
        show_ratings: {
            ru: 'Показывать рейтинги',
            en: 'Show ratings',
            uk: 'Показувати рейтинги',
            be: 'Паказваць рэйтынгі',
            bg: 'Показване на рейтинги',
            cs: 'Zobrazit hodnocení',
            he: 'הצג דירוגים',
            pt: 'Mostrar classificações',
            zh: '显示评分'
        },
        show_ratings_desc: {
            ru: 'Отображать рейтинги IMDB и КиноПоиск',
            en: 'Display IMDB and KinoPoisk ratings',
            uk: 'Відображати рейтинги IMDB та КіноПошук',
            be: 'Адлюстроўваць рэйтынгі IMDB і КіноПошук',
            bg: 'Показване на рейтинги IMDB и КиноПоиск',
            cs: 'Zobrazit hodnocení IMDB a KinoPoisk',
            he: 'הצג דירוגי IMDB וקינופויסק',
            pt: 'Exibir classificações IMDB e KinoPoisk',
            zh: '显示 IMDB 和 KinoPoisk 评分'
        },
        show_reactions: {
            ru: 'Показывать реакции Lampa',
            en: 'Show Lampa Reactions',
            uk: 'Показувати реакції Lampa',
            be: 'Паказваць рэакцыі Lampa',
            bg: 'Показване на реакции Lampa',
            cs: 'Zobrazit reakce Lampa',
            he: 'הצג תגובות Lampa',
            pt: 'Mostrar reações Lampa',
            zh: '显示 Lampa 反应'
        },
        show_reactions_desc: {
            ru: 'Отображать блок с реакциями на карточке',
            en: 'Display reactions block on card',
            uk: 'Відображати блок з реакціями на картці',
            be: 'Адлюстроўваць блок з рэакцыямі на картцы',
            bg: 'Показване на блока с реакции на картата',
            cs: 'Zobrazit blok s reakcemi na kartě',
            he: 'הצג בלוק תגובות בכרטיס',
            pt: 'Exibir bloco de reações no cartão',
            zh: '在卡片上显示反应块'
        },
        ratings_position: {
            ru: 'Расположение рейтингов',
            en: 'Ratings position',
            uk: 'Розташування рейтингів',
            be: 'Размяшчэнне рэйтынгаў',
            bg: 'Позиция на рейтингите',
            cs: 'Umístění hodnocení',
            he: 'מיקום דירוגים',
            pt: 'Posição das classificações',
            zh: '评分位置'
        },
        ratings_position_desc: {
            ru: 'Выберите где отображать рейтинги',
            en: 'Choose where to display ratings',
            uk: 'Виберіть де відображати рейтинги',
            be: 'Выберыце дзе адлюстроўваць рэйтынгі',
            bg: 'Изберете къде да се показват рейтингите',
            cs: 'Vyberte, kde zobrazit hodnocení',
            he: 'בחר היכן להציג דירוגים',
            pt: 'Escolha onde exibir classificações',
            zh: '选择评分显示位置'
        },
        position_card: {
            ru: 'В карточке',
            en: 'In card',
            uk: 'У картці',
            be: 'У картцы',
            bg: 'В картата',
            cs: 'Na kartě',
            he: 'בכרטיס',
            pt: 'No cartão',
            zh: '在卡片中'
        },
        position_corner: {
            ru: 'В левом нижнем углу',
            en: 'Bottom left corner',
            uk: 'У лівому нижньому куті',
            be: 'У левым ніжнім куце',
            bg: 'В долния ляв ъгъл',
            cs: 'V levém dolním rohu',
            he: 'בפינה השמאלית התחתונה',
            pt: 'Canto inferior esquerdo',
            zh: '左下角'
        },
        year_short: {
            ru: ' г.',
            en: '',
            uk: ' р.',
            be: ' г.',
            bg: ' г.',
            cs: '',
            he: '',
            pt: '',
            zh: '年'
        },
        reverse_episodes: {
            ru: 'Перевернуть список эпизодов',
            en: 'Reverse Episodes List',
            uk: 'Перевернути список епізодів',
            be: 'Перавярнуць спіс эпізодаў',
            bg: 'Обърни списъка с епизоди',
            cs: 'Obrátit seznam epizod',
            he: 'הפוך את רשימת הפרקים',
            pt: 'Inverter lista de episódios',
            zh: '反转剧集列表'
        },
        reverse_episodes_desc: {
            ru: 'Показывать эпизоды в обратном порядке (от новых к старым)',
            en: 'Show episodes in reverse order (from newest to oldest)',
            uk: 'Показувати епізоди у зворотному порядку (від нових до старих)',
            be: 'Паказваць эпізоды ў адваротным парадку (ад новых да старых)',
            bg: 'Показване на епизоди в обратен ред (от нови към стари)',
            cs: 'Zobrazit epizody v opačném pořadí (od nejnovějších po nejstarší)',
            he: 'הצג פרקים בסדר הפוך (מהחדש לישן)',
            pt: 'Mostrar episódios em ordem inversa (do mais novo ao mais antigo)',
            zh: '以相反顺序显示剧集（从新到旧）'
        },
    };

    function t(key) {
        const lang = Lampa.Storage.get('language', 'ru');
        return translations[key] && translations[key][lang] || translations[key].ru;
    }

    // Добавляем настройки плагина
    function addSettings() {
        // Создаем раздел настроек
        Lampa.SettingsApi.addComponent({
            component: 'applecation_settings',
            name: 'Applecation',
            icon: PLUGIN_ICON
        });
        
        // Показывать рейтинги
        Lampa.SettingsApi.addParam({
            component: 'applecation_settings',
            param: {
                name: 'applecation_show_ratings',
                type: 'trigger',
                default: true
            },
            field: {
                name: t('show_ratings'),
                description: t('show_ratings_desc')
            },
            onChange: function(value) {
                if (value) {
                    $('body').removeClass('applecation--hide-ratings');
                } else {
                    $('body').addClass('applecation--hide-ratings');
                }
            }
        });

        // Перевернуть список эпизодов
        Lampa.SettingsApi.addParam({
            component: 'applecation_settings',
            param: {
                name: 'applecation_reverse_episodes',
                type: 'trigger',
                default: true
            },
            field: {
                name: t('reverse_episodes'),
                description: t('reverse_episodes_desc')
            },
            onChange: function(value) {
                Lampa.Storage.set('applecation_reverse_episodes', value);
            }
        });

        if (!Lampa.Storage.get('applecation_show_ratings', true)) {
            $('body').addClass('applecation--hide-ratings');
        }
        $('body').addClass('applecation--ratings-card');
    }

    function addCustomTemplate() {
    const ratingsPosition = 'card';
        
        // Блок с рейтингами
        const ratingsBlock = `<!-- Рейтинги -->
                    <div class="applecation__ratings">
                        <div class="rate--imdb hide">
                            <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none">
                                <path fill="currentColor" d="M4 7c-1.103 0-2 .897-2 2v6.4c0 1.103.897 2 2 2h16c1.103 0 2-.897 2-2V9c0-1.103-.897-2-2-2H4Zm1.4 2.363h1.275v5.312H5.4V9.362Zm1.962 0H9l.438 2.512.287-2.512h1.75v5.312H10.4v-3l-.563 3h-.8l-.512-3v3H7.362V9.362Zm8.313 0H17v1.2c.16-.16.516-.363.875-.363.36.04.84.283.8.763v3.075c0 .24-.075.404-.275.524-.16.04-.28.075-.6.075-.32 0-.795-.196-.875-.237-.08-.04-.163.275-.163.275h-1.087V9.362Zm-3.513.037H13.6c.88 0 1.084.078 1.325.237.24.16.35.397.35.838v3.2c0 .32-.15.563-.35.762-.2.2-.484.288-1.325.288h-1.438V9.4Zm1.275.8v3.563c.2 0 .488.04.488-.2v-3.126c0-.28-.247-.237-.488-.237Zm3.763.675c-.12 0-.2.08-.2.2v2.688c0 .159.08.237.2.237.12 0 .2-.117.2-.238l-.037-2.687c0-.12-.043-.2-.163-.2Z"/>
                            </svg>
                            <div>0.0</div>
                        </div>
                        <div class="rate--kp hide">
                            <svg viewBox="0 0 192 192" xmlns="http://www.w3.org/2000/svg" fill="none">
                                <path d="M96.5 20 66.1 75.733V20H40.767v152H66.1v-55.733L96.5 172h35.467C116.767 153.422 95.2 133.578 80 115c28.711 16.889 63.789 35.044 92.5 51.933v-30.4C148.856 126.4 108.644 115.133 85 105c23.644 3.378 63.856 7.889 87.5 11.267v-30.4L85 90c27.022-11.822 60.478-22.711 87.5-34.533v-30.4C143.789 41.956 108.711 63.11 80 80l51.967-60z" style="fill:none;stroke:currentColor;stroke-width:5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:10"/>
                            </svg>
                            <div>0.0</div>
                        </div>
                    </div>`;
        
        const template = `<div class="full-start-new applecation">
        <div class="full-start-new__body">
            <div class="full-start-new__left hide">
                <div class="full-start-new__poster">
                    <img class="full-start-new__img full--poster" />
                </div>
            </div>

            <div class="full-start-new__right">
                <div class="applecation__left">
                    <div class="applecation__logo"></div>
                    
                    <div class="applecation__content-wrapper">
                        <div class="full-start-new__title">{title}</div>
                        
                        <div class="applecation__meta">
                            <div class="applecation__meta-left">
                                <span class="applecation__network"></span>
                                <span class="applecation__meta-text"></span>
                                <div class="full-start__pg hide"></div>
                            </div>
                        </div>
                        
                        ${ratingsPosition === 'card' ? ratingsBlock : ''}
                        
                        <div class="applecation__description-wrapper">
                            <div class="applecation__description"></div>
                        </div>
                        <div class="applecation__info"></div>
                    </div>
                    
                    <!-- Скрытые оригинальные элементы -->
                    <div class="full-start-new__head" style="display: none;"></div>
                    <div class="full-start-new__details" style="display: none;"></div>

                    <div class="full-start-new__buttons">
                        <div class="full-start__button selector button--play">
                            <svg width="28" height="29" viewBox="0 0 28 29" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <circle cx="14" cy="14.5" r="13" stroke="currentColor" stroke-width="2.7"/>
                                <path d="M18.0739 13.634C18.7406 14.0189 18.7406 14.9811 18.0739 15.366L11.751 19.0166C11.0843 19.4015 10.251 18.9204 10.251 18.1506L10.251 10.8494C10.251 10.0796 11.0843 9.5985 11.751 9.9834L18.0739 13.634Z" fill="currentColor"/>
                            </svg>
                            <span>#{title_watch}</span>
                        </div>

                        <div class="full-start__button selector button--book">
                            <svg width="21" height="32" viewBox="0 0 21 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <path d="M2 1.5H19C19.2761 1.5 19.5 1.72386 19.5 2V27.9618C19.5 28.3756 19.0261 28.6103 18.697 28.3595L12.6212 23.7303C11.3682 22.7757 9.63183 22.7757 8.37885 23.7303L2.30302 28.3595C1.9739 28.6103 1.5 28.3756 1.5 27.9618V2C1.5 1.72386 1.72386 1.5 2 1.5Z" stroke="currentColor" stroke-width="2.5"/>
                            </svg>
                            <span>#{settings_input_links}</span>
                        </div>

                        <div class="full-start__button selector button--reaction">
                            <svg width="38" height="34" viewBox="0 0 38 34" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <path d="M37.208 10.9742C37.1364 10.8013 37.0314 10.6441 36.899 10.5117C36.7666 10.3794 36.6095 10.2744 36.4365 10.2028L12.0658 0.108375C11.7166 -0.0361828 11.3242 -0.0361227 10.9749 0.108542C10.6257 0.253206 10.3482 0.530634 10.2034 0.879836L0.108666 25.2507C0.0369593 25.4236 3.37953e-05 25.609 2.3187e-08 25.7962C-3.37489e-05 25.9834 0.0368249 26.1688 0.108469 26.3418C0.180114 26.5147 0.28514 26.6719 0.417545 26.8042C0.54995 26.9366 0.707139 27.0416 0.880127 27.1131L17.2452 33.8917C17.5945 34.0361 17.9869 34.0361 18.3362 33.8917L29.6574 29.2017C29.8304 29.1301 29.9875 29.0251 30.1199 28.8928C30.2523 28.7604 30.3573 28.6032 30.4289 28.4303L37.2078 12.065C37.2795 11.8921 37.3164 11.7068 37.3164 11.5196C37.3165 11.3325 37.2796 11.1471 37.208 10.9742ZM20.425 29.9407L21.8784 26.4316L25.3873 27.885L20.425 29.9407ZM28.3407 26.0222L21.6524 23.252C21.3031 23.1075 20.9107 23.1076 20.5615 23.2523C20.2123 23.3969 19.9348 23.6743 19.79 24.0235L17.0194 30.7123L3.28783 25.0247L12.2918 3.28773L34.0286 12.2912L28.3407 26.0222Z" fill="currentColor"/>
                                <path d="M25.3493 16.976L24.258 14.3423L16.959 17.3666L15.7196 14.375L13.0859 15.4659L15.4161 21.0916L25.3493 16.976Z" fill="currentColor"/>
                            </svg>
                            <span>#{title_reactions}</span>
                        </div>

                        <div class="full-start__button selector button--subscribe hide">
                            <svg width="25" height="30" viewBox="0 0 25 30" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <path d="M6.01892 24C6.27423 27.3562 9.07836 30 12.5 30C15.9216 30 18.7257 27.3562 18.981 24H15.9645C15.7219 25.6961 14.2632 27 12.5 27C10.7367 27 9.27804 25.6961 9.03542 24H6.01892Z" fill="currentColor"/>
                                <path d="M3.81972 14.5957V10.2679C3.81972 5.41336 7.7181 1.5 12.5 1.5C17.2819 1.5 21.1803 5.41336 21.1803 10.2679V14.5957C21.1803 15.8462 21.5399 17.0709 22.2168 18.1213L23.0727 19.4494C24.2077 21.2106 22.9392 23.5 20.9098 23.5H4.09021C2.06084 23.5 0.792282 21.2106 1.9273 19.4494L2.78317 18.1213C3.46012 17.0709 3.81972 15.8462 3.81972 14.5957Z" stroke="currentColor" stroke-width="2.5"/>
                            </svg>
                            <span>#{title_subscribe}</span>
                        </div>

                        <div class="full-start__button selector button--options">
                            <svg width="38" height="10" viewBox="0 0 38 10" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <circle cx="4.88968" cy="4.98563" r="4.75394" fill="currentColor"/>
                                <circle cx="18.9746" cy="4.98563" r="4.75394" fill="currentColor"/>
                                <circle cx="33.0596" cy="4.98563" r="4.75394" fill="currentColor"/>
                            </svg>
                        </div>
                    </div>
                </div>

                <div class="applecation__right">
                    <div class="full-start-new__reactions selector">
                        <div>#{reactions_none}</div>
                    </div>
                    
                    ${ratingsPosition === 'corner' ? ratingsBlock : ''}

                    <!-- Скрытый элемент для совместимости (предотвращает выход реакций за экран) -->
                    <div class="full-start-new__rate-line">
                        <div class="full-start__status hide"></div>
                    </div>
                    
                    <!-- Пустой маркер для предотвращения вставки элементов от modss.js -->
                    <div class="rating--modss" style="display: none;"></div>
                </div>
            </div>
        </div>

        <div class="hide buttons--container">
            <div class="full-start__button view--torrent hide">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" width="50px" height="50px">
                    <path d="M25,2C12.317,2,2,12.317,2,25s10.317,23,23,23s23-10.317,23-23S37.683,2,25,2z M40.5,30.963c-3.1,0-4.9-2.4-4.9-2.4 S34.1,35,27,35c-1.4,0-3.6-0.837-3.6-0.837l4.17,9.643C26.727,43.92,25.874,44,25,44c-2.157,0-4.222-0.377-6.155-1.039L9.237,16.851 c0,0-0.7-1.2,0.4-1.5c1.1-0.3,5.4-1.2,5.4-1.2s1.475-0.494,1.8,0.5c0.5,1.3,4.063,11.112,4.063,11.112S22.6,29,27.4,29 c4.7,0,5.9-3.437,5.7-3.937c-1.2-3-4.993-11.862-4.993-11.862s-0.6-1.1,0.8-1.4c1.4-0.3,3.8-0.7,3.8-0.7s1.105-0.163,1.6,0.8 c0.738,1.437,5.193,11.262,5.193,11.262s1.1,2.9,3.3,2.9c0.464,0,0.834-0.046,1.152-0.104c-0.082,1.635-0.348,3.221-0.817,4.722 C42.541,30.867,41.756,30.963,40.5,30.963z" fill="currentColor"/>
                </svg>
                <span>#{full_torrents}</span>
            </div>

            <div class="full-start__button selector view--trailer">
                <svg height="70" viewBox="0 0 80 70" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path fill-rule="evenodd" clip-rule="evenodd" d="M71.2555 2.08955C74.6975 3.2397 77.4083 6.62804 78.3283 10.9306C80 18.7291 80 35 80 35C80 35 80 51.2709 78.3283 59.0694C77.4083 63.372 74.6975 66.7603 71.2555 67.9104C65.0167 70 40 70 40 70C40 70 14.9833 70 8.74453 67.9104C5.3025 66.7603 2.59172 63.372 1.67172 59.0694C0 51.2709 0 35 0 35C0 35 0 18.7291 1.67172 10.9306C2.59172 6.62804 5.3025 3.2395 8.74453 2.08955C14.9833 0 40 0 40 0C40 0 65.0167 0 71.2555 2.08955ZM55.5909 35.0004L29.9773 49.5714V20.4286L55.5909 35.0004Z" fill="currentColor"></path>
                </svg>
                <span>#{full_trailers}</span>
            </div>
        </div>
    </div>`;

        Lampa.Template.add('full_start_new', template);

        // Переопределяем шаблон эпизода для стиля Apple TV
        const episodeTemplate = `<div class="full-episode selector layer--visible">
            <div class="full-episode__img">
                <img />
                <div class="full-episode__time">{time}</div>
            </div>

            <div class="full-episode__body">
                <div class="full-episode__num">#{full_episode} {num}</div>
                <div class="full-episode__name">{name}</div>
                <div class="full-episode__overview">{overview}</div>
                <div class="full-episode__date">{date}</div>
            </div>
        </div>`;
        
        Lampa.Template.add('full_episode', episodeTemplate);
    }

    function addStyles() {
        const styles = `<style>

/* Основной контейнер */
.applecation {
    transition: opacity .2s;
}

.applecation .full-start-new__body {
    height: 80vh;
}

.applecation .full-start-new__right {
    display: flex;
    align-items: flex-end;
}

.applecation .full-start-new__title {
    max-width: 46vw;
    font-size: 2.45em;
    letter-spacing: -.025em;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-weight: 700;
    line-height: 1.2;
    margin-bottom: 0.5em;
    text-shadow: 0 0 .1em rgba(0, 0, 0, 0.3);
}

/* Логотип */
.applecation__logo {
    margin-bottom: 0.5em;
    opacity: 0;
    transform: translateY(20px);
    transition: opacity 0.4s ease-out, transform 0.4s ease-out;
}

.applecation__logo.loaded {
    opacity: 1;
    transform: translateY(0);
}

.applecation__logo img {
    display: block;
    max-width: 35vw;
    max-height: 180px;
    width: auto;
    height: auto;
    object-fit: contain;
    object-position: left center;
}

/* Контейнер для масштабируемого контента */
.applecation__content-wrapper {
    font-size: 100%;
}

/* Мета информация (Тип/Жанр/поджанр) */
.applecation__meta {
    display: flex;
    align-items: center;
    color: #fff;
    font-size: 1.1em;
    margin-bottom: 0.5em;
    line-height: 1;
    opacity: 0;
    transform: translateY(15px);
    transition: opacity 0.4s ease-out, transform 0.4s ease-out;
    transition-delay: 0.05s;
}

.applecation__meta.show {
    opacity: 1;
    transform: translateY(0);
}

.applecation__meta-left {
    display: flex;
    align-items: center;
    line-height: 1;
}

.applecation__network {
    display: inline-flex;
    align-items: center;
    line-height: 1;
}

.applecation__network img {
    display: block;
    max-height: 0.8em;
    width: auto;
    object-fit: contain;
    filter: brightness(0) invert(1);
}

.applecation__meta-text {
    margin-left: 1em;
    line-height: 1;
}

.applecation__meta .full-start__pg {
    margin: 0 0 0 0.6em;
    padding: 0.2em 0.5em;
    font-size: 0.85em;
    font-weight: 600;
    border: 1.5px solid rgba(255, 255, 255, 0.4);
    border-radius: 0.3em;
    background: rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.9);
    line-height: 1;
    vertical-align: middle;
}

/* Рейтинги */
.applecation__ratings {
    display: flex;
    align-items: center;
    gap: 0.8em;
    margin-bottom: 0.5em;
    opacity: 0;
    transform: translateY(15px);
    transition: opacity 0.4s ease-out, transform 0.4s ease-out;
    transition-delay: 0.08s;
}

.applecation__ratings.show {
    opacity: 1;
    transform: translateY(0);
}

.applecation__ratings .rate--imdb,
.applecation__ratings .rate--kp {
    display: flex;
    align-items: center;
    gap: 0.35em;
}

.applecation__ratings svg {
    width: 1.8em;
    height: auto;
    flex-shrink: 0;
    color: rgba(255, 255, 255, 0.85);
}

.applecation__ratings .rate--kp svg {
    width: 1.5em;
}

.applecation__ratings > div > div {
    font-size: 0.95em;
    font-weight: 600;
    line-height: 1;
    color: #fff;
}

/* Управление видимостью рейтингов через настройки */
body.applecation--hide-ratings .applecation__ratings {
    display: none !important;
}

/* Расположение рейтингов - в левом нижнем углу */
body.applecation--ratings-corner .applecation__right {
    gap: 1em;
}

body.applecation--ratings-corner .applecation__ratings {
    margin-bottom: 0;
}

/* Обертка для описания */
.applecation__description-wrapper {
    background-color: transparent;
    padding: 0;
    border-radius: 1em;
    width: fit-content;
    opacity: 0;
    transform: translateY(15px);
    transition:
        transform 0.25s ease,
        opacity 0.4s ease-out;
    transition-delay: 0.1s;
}

.applecation__description-wrapper.show {
    opacity: 1;
    transform: translateY(0);
}

.applecation__description-wrapper.focus {
    background: rgba(15, 20, 29, .72);
    outline: .14em solid #fff;
    outline-offset: .3em;
    border-radius: .35em;
    transition-delay: 0s;
}

/* Описание */
.applecation__description {
    color: rgba(255, 255, 255, 0.86);
    font-size: 0.95em;
    line-height: 1.5;
    margin-bottom: 0.5em;
    max-width: 35vw;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-overflow: ellipsis;
}


.focus .applecation__description {
  color: rgba(255, 255, 255, 0.92);
}

/* Дополнительная информация (Год/длительность) */
.applecation__info {
    color: rgba(255, 255, 255, 0.75);
    font-size: 1em;
    line-height: 1.4;
    margin-bottom: 0.5em;
    opacity: 0;
    transform: translateY(15px);
    transition: opacity 0.4s ease-out, transform 0.4s ease-out;
    transition-delay: 0.15s;
}

.applecation__info.show {
    opacity: 1;
    transform: translateY(0);
}

/* Левая и правая части */
.applecation__left {
    flex-grow: 1;
}

.applecation__right {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    position: relative;
}

/* Выравнивание по baseline если рейтинги в углу */
body.applecation--ratings-corner .applecation__right {
    align-items: last baseline;
}

/* Реакции */
.applecation .full-start-new__reactions {
    margin: 0;
    display: flex;
    flex-direction: column-reverse;
    align-items: flex-end;
}

.applecation .full-start-new__reactions > div {
    align-self: flex-end;
}

.applecation .full-start-new__reactions:not(.focus) {
    margin: 0;
}

.applecation .full-start-new__reactions:not(.focus) > div:not(:first-child) {
    display: none;
}

/* Стили первой реакции (всегда видимой) */
.applecation .full-start-new__reactions > div:first-child .reaction {
    display: flex !important;
    align-items: center !important;
    background-color: rgba(0, 0, 0, 0) !important;
    gap: 0 !important;
}

.applecation .full-start-new__reactions > div:first-child .reaction__icon {
    background-color: rgba(0, 0, 0, 0.3) !important;
    -webkit-border-radius: 5em;
    -moz-border-radius: 5em;
    border-radius: 5em;
    padding: 0.5em;
    width: 2.6em !important;
    height: 2.6em !important;
}

.applecation .full-start-new__reactions > div:first-child .reaction__count {
    font-size: 1.2em !important;
    font-weight: 500 !important;
}

/* При фокусе реакции раскрываются вверх */
.applecation .full-start-new__reactions.focus {
    gap: 0.5em;
}

.applecation .full-start-new__reactions.focus > div {
    display: block;
}

/* Скрываем стандартный rate-line (используется только для статуса) */
.applecation .full-start-new__rate-line {
    margin: 0;
    height: 0;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
}

/* Стили действуют только на странице фильма. */
.applecation .full-start__background {
    height: calc(100% + 6em);
    left: 0 !important;
    opacity: 0 !important;
    transition: opacity .28s ease-out !important;
    animation: none !important;
    transform: none !important;
}
.applecation .full-start__background.loaded { opacity: 1 !important; }
.applecation .full-start__background.loaded.dim { opacity: .46 !important; }
.applecation .applecation__ratings > div:not(.hide) {
    padding: .3em .55em;
    border-radius: .45em;
    background: rgba(12, 17, 26, .8);
    font-variant-numeric: tabular-nums;
}
.applecation .applecation__ratings > div.hide { display: none; }
.applecation .full-start__button.focus {
    outline: .14em solid #fff;
    outline-offset: .16em;
}
.applecation__logo:empty { margin: 0; }
.applecation__meta-text:first-child { margin-left: 0; }
/* Скрываем статус для предотвращения выхода реакций за экран */
.applecation .full-start__status {
    display: none;
}

/* Keep the text readable over snow, skies and other light backdrops. */
.applecation .full-start__background.applecation__overlay {
    width:100%;mask-image:none;-webkit-mask-image:none;pointer-events:none;
    background:linear-gradient(0deg,rgba(5,9,16,.91),transparent 64%),
        linear-gradient(90deg,rgba(5,9,16,.9),rgba(5,9,16,.65) 40%,transparent 79%);
}

/* Эпизоды Apple TV */
.applecation .full-episode--small {
    width: 20em !important;
    height: auto !important;
    margin-right: 1.5em !important;
    background: none !important;
    display: flex !important;
    flex-direction: column !important;
    transition: transform 0.3s !important;
}

.applecation .full-episode--small.focus {
    transform: scale(1.02);
}

.applecation .full-episode--next .full-episode__img::after {
  border: none !important;
}

.applecation .full-episode__img {
    padding-bottom: 56.25% !important;
    border-radius: 0.8em !important;
    margin-bottom: 1em !important;
    background-color: rgba(255,255,255,0.05) !important;
    position: relative !important;
    overflow: visible !important;
}

.applecation .full-episode__img img {
    border-radius: 0.8em !important;
    object-fit: cover !important;
}

.applecation .full-episode__time {
    position: absolute;
    bottom: 0.8em;
    left: 0.8em;
    background: rgba(0,0,0,0.6);
    padding: 0.2em 0.5em;
    border-radius: 0.4em;
    font-size: 0.75em;
    font-weight: 600;
    color: #fff;
background: linear-gradient( to bottom, rgba(0,0,0,0.65), rgba(0,0,0,0.85) );
    z-index: 2;
}

.applecation .full-episode__time:empty {
    display: none;
}

.applecation .full-episode__body {
    position: static !important;
    display: flex !important;
    flex-direction: column !important;
    background: none !important;
    padding: 0 0.5em !important;
    opacity: 0.6;
    transition: opacity 0.3s;
}

.applecation .full-episode.focus .full-episode__body {
    opacity: 1;
}

.applecation .full-episode__num {
    font-size: 0.75em !important;
    font-weight: 600 !important;
    text-transform: uppercase !important;
    color: rgba(255,255,255,0.4) !important;
    margin-bottom: 0.2em !important;
    letter-spacing: 0.05em !important;
}

.applecation .full-episode__name {
    font-size: 1.1em !important;
    font-weight: 600 !important;
    color: #fff !important;
    margin-bottom: 0.4em !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    line-height: 1.4 !important;
    padding-bottom: 0.1em !important;
}

.applecation .full-episode__overview {
    font-size: 0.85em !important;
    line-height: 1.4 !important;
    color: rgba(255,255,255,0.5) !important;
    display: -webkit-box !important;
    -webkit-line-clamp: 2 !important;
    -webkit-box-orient: vertical !important;
    overflow: hidden !important;
    margin-bottom: 0.6em !important;
    height: 2.8em !important;
}

.applecation .full-episode__date {
    font-size: 0.8em !important;
    color: rgba(255,255,255,0.3) !important;
}


/* =========================================================
   БАЗА: ничего не блюрим/не затемняем без фокуса
   ========================================================= */

.applecation .full-episode{
  position: relative;
  z-index: 1;
  opacity: 1;
  filter: none;

  transition: transform .6s cubic-bezier(.16,1,.3,1);
}

/* без фокуса — вообще без эффектов */
.applecation .full-episode:not(.focus){
  transform: none;
}

/* фокус — мягкий “apple” подъём */
.applecation .full-episode.focus{
  z-index: 10;
  transform: scale(1.03) translateY(-6px);
}


/* =========================================================
   КАРТИНКА
   ========================================================= */

.applecation .full-episode__img{
  position: relative;
  overflow: hidden;
  border-radius: inherit;

  transition:
    box-shadow .6s cubic-bezier(.16,1,.3,1),
    backdrop-filter .6s cubic-bezier(.16,1,.3,1),
    transform .6s cubic-bezier(.16,1,.3,1);
}


/* =========================================================
   ЖИДКОЕ СТЕКЛО — ТОЛЬКО НА ФОКУСЕ
   ========================================================= */

.applecation .full-episode.focus .full-episode__img{
  box-shadow:
    0 0 0 1px rgba(255,255,255,.18),
    0 26px 65px rgba(0,0,0,.4) !important;

 background: linear-gradient( to bottom, rgba(0,0,0,0.65), rgba(0,0,0,0.85) );
}

/* толщина стекла */
.applecation .full-episode.focus .full-episode__img::before{
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  z-index: 2;

  box-shadow:
    inset 0 0 0 1px rgba(255,255,255,.22),
    inset 0 0 18px rgba(255,255,255,.12),
    inset 0 -14px 22px rgba(0,0,0,.18);

  filter: none; background: linear-gradient( to bottom, rgba(0,0,0,.55), rgba(0,0,0,.75) );
  opacity: 1;
  transition: opacity .45s ease;
}

/* блик */
.applecation .full-episode.focus .full-episode__img::after{
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  z-index: 3;

  background:
    radial-gradient(120% 85% at 18% 10%,
      rgba(255,255,255,.38),
      rgba(255,255,255,.10) 38%,
      transparent 62%),
    linear-gradient(135deg,
      rgba(255,255,255,.20),
      rgba(255,255,255,0) 52%,
      rgba(255,255,255,.06));

  mix-blend-mode: screen;
  opacity: .95;

  transition:
    opacity .45s ease,
    transform .65s cubic-bezier(.16,1,.3,1);
}

/* когда фокуса нет — просто не показываем слои стекла */
.applecation .full-episode:not(.focus) .full-episode__img::before,
.applecation .full-episode:not(.focus) .full-episode__img::after{
  opacity: 0;
}

/* убрать старый оверлей */
.applecation .full-episode.focus::after{
  display: none !important;
}



.applecation .full-episode__viewed {
    top: 0.8em !important;
    right: 0.8em !important;
    background: rgba(0,0,0,0.5) !important;
    border-radius: 50% !important;
    padding: 0.3em !important;
    background: linear-gradient( to bottom, rgba(0,0,0,0.65), rgba(0,0,0,0.85) );
}

/* Статус следующей серии */
.applecation .full-episode--next .full-episode__img:after {
    border-radius: 0.8em !important;
}

/* Scale from the TV viewport even when the Lampa UI scale is small. */
.applecation .applecation__left {min-width:0}
.applecation .applecation__logo.loaded {margin:0 0 1.65vh}
.applecation .applecation__logo img {
    width:43vw; height:23vh; max-width:100%; max-height:none;
    object-fit:contain; object-position:left bottom
}
.applecation .applecation__content-wrapper {font-size:2.86vh;max-width:57vw;text-shadow:0 .06em .22em rgba(0,0,0,.78)}
.applecation .full-start-new__title {font-size:6.25vh;line-height:1.07;max-width:55vw;margin:0 0 1.6vh}
.applecation .applecation__description-wrapper {width:100%}
.applecation .applecation__description {
    max-width:52vw;line-height:1.34;font-size:1em;color:#fff;
    -webkit-line-clamp:4;margin:0 0 1.15vh
}
.applecation .applecation__info,.applecation .applecation__meta {
    font-size:1em;color:#f5f7fa;line-height:1.24;margin:0 0 1.15vh
}
.applecation .applecation__meta-text {margin-left:0}
.applecation .applecation__network:not(:empty) {margin-right:.7em}
.applecation .applecation__ratings {font-size:.94em;margin:0 0 1.25vh;gap:.45em}
.applecation .applecation__ratings>div:not(.hide){min-height:1.68em}
.applecation .applecation__info:empty {display:none}
.applecation .applecation__info {max-width:55vw}
.applecation .full-start-new__buttons {margin-top:1.5vh}
.applecation .applecation__content-wrapper .lmx-quality {margin:.3em 0;font-size:.82em}
@media (max-aspect-ratio:3/2) {
    .applecation .applecation__logo img {width:53vw;height:20vh}
    .applecation .applecation__content-wrapper {max-width:69vw;font-size:2.05vw}
    .applecation .applecation__description,.applecation .applecation__info {max-width:66vw}
}
@media (min-aspect-ratio:2/1) {
    .applecation .applecation__description {-webkit-line-clamp:3}
    .applecation .applecation__logo img {height:19vh}
}
/* =========================================================
   ПЕРСОНЫ (АКТЕРЫ И СЪЕМОЧНАЯ ГРУППА) - APPLE TV СТИЛЬ
   ========================================================= */

.applecation .full-person {
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    width: 10.7em !important;
    background: none !important;
    transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1) !important;
    will-change: transform;
    -webkit-animation: none !important;
    animation: none !important;
    margin-left: 0;
}

.applecation .full-person.focus {
    transform: scale(1.08) translateY(-6px) !important;
    z-index: 10;
}

/* Фото персоны - круглое */
.applecation .full-person__photo {
    position: relative !important;
    width: 9.4em !important;
    height: 9.4em !important;
    margin: 0 0 .3em 0 !important;
    border-radius: 50% !important;
    overflow: hidden !important;
    background: rgba(255, 255, 255, 0.05) !important;
    flex-shrink: 0 !important;
    transition: 
        box-shadow 0.6s cubic-bezier(0.16, 1, 0.3, 1),
        backdrop-filter 0.6s cubic-bezier(0.16, 1, 0.3, 1),
        -webkit-backdrop-filter 0.6s cubic-bezier(0.16, 1, 0.3, 1),
        transform 0.6s cubic-bezier(0.16, 1, 0.3, 1),
        background 0.6s cubic-bezier(0.16, 1, 0.3, 1) !important;

    -webkit-animation: none !important;
    animation: none !important;
}

.applecation .full-person__photo img {
    width: 100% !important;
    height: 100% !important;
    object-fit: cover !important;
    border-radius: 50% !important;
}

/* ЖИДКОЕ СТЕКЛО — БАЗОВЫЕ СЛОИ (скрыты) */
.applecation .full-person__photo::before,
.applecation .full-person__photo::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.6s cubic-bezier(0.16, 1, 0.3, 1) !important;
    will-change: opacity;
}

/* толщина стекла */
.applecation .full-person__photo::before {
    z-index: 2;
    box-shadow:
        inset 2px 2px 1px rgba(255, 255, 255, 0.30),
        inset -2px -2px 2px rgba(255, 255, 255, 0.30);
}

/* ореол и блик */
.applecation .full-person__photo::after {
    z-index: 3;
    background:
        radial-gradient(circle at center,
            transparent 58%,
            rgba(255, 255, 255, 0.22) 75%,
            rgba(255, 255, 255, 0.38) 90%),
        radial-gradient(120% 85% at 18% 10%,
            rgba(255, 255, 255, 0.35),
            rgba(255, 255, 255, 0.10) 38%,
            transparent 62%);
    mix-blend-mode: screen;
}

/* ЭФФЕКТЫ ПРИ ФОКУСЕ */

.applecation .full-person.focus .full-person__photo::before,
.applecation .full-person.focus .full-person__photo::after {
    opacity: 1;
}

.applecation .full-person.focus .full-person__photo::after {
    opacity: 0.9;
}

/* Текстовая информация */
.applecation .full-person__body {
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    text-align: center !important;
    width: 100% !important;
    padding: 0 0.3em !important;
}

/* Имя персоны */
.applecation .full-person__name {
    font-size: 1em !important;
    font-weight: 600 !important;
    color: #fff !important;
    line-height: 1.3 !important;
    width: 100% !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    position: relative !important;
}

/* Роль персоны */
.applecation .full-person__role {
    font-size: 0.8em !important;
    font-weight: 400 !important;
    color: rgba(255, 255, 255, 0.5) !important;
    line-height: 1.3 !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    width: 100% !important;
    margin-top: 0;
}

.applecation .full-person.focus .full-person__role {
    color: rgb(255, 255, 255) !important;
}
body.no--animation .applecation *,
body.light--version .applecation * {
    transition: none !important;
    animation: none !important;
}
@media (prefers-reduced-motion: reduce) {
    .applecation * {
        transition: none !important;
        animation: none !important;
    }
}

</style>`;
        
        Lampa.Template.add('applecation_css', styles);
        $('body').append(Lampa.Template.get('applecation_css', {}, true));
    }

    // Форматирование даты и времени эпизода
    function patchEpisodeTemplate() {
        const originalTemplateJs = Lampa.Template.js;
        Lampa.Template.js = function(name, vars) {
            if (name === 'full_episode' && vars) {
                // Форматируем время (локализовано: 1 ч 10 м или 39 м) - убираем точки
                if (vars.runtime > 0) {
                    vars.time = Lampa.Utils.secondsToTimeHuman(vars.runtime * 60).replace(/\./g, '');
                } else {
                    vars.time = '';
                }

                // Форматируем дату: всегда с годом
                if (vars.air_date) {
                    const dateObj = new Date(vars.air_date.replace(/-/g, '/'));
                    const month = dateObj.getMonth() + 1;
                    const monthEnd = Lampa.Lang.translate('month_' + month + '_e');
                    const yearSuffix = t('year_short');
                    vars.date = dateObj.getDate() + ' ' + monthEnd + ' ' + dateObj.getFullYear() + yearSuffix;
                }
            }
            return originalTemplateJs.apply(this, arguments);
        };

    }

    // Получаем локализованный тип медиа
    function getMediaType(data) {
        const lang = Lampa.Storage.get('language', 'ru');
        const isTv = !!data.name;
        
        const types = {
            ru: isTv ? 'Сериал' : 'Фильм',
            en: isTv ? 'TV Series' : 'Movie',
            uk: isTv ? 'Серіал' : 'Фільм',
            be: isTv ? 'Серыял' : 'Фільм',
            bg: isTv ? 'Сериал' : 'Филм',
            cs: isTv ? 'Seriál' : 'Film',
            he: isTv ? 'סדרה' : 'סרט',
            pt: isTv ? 'Série' : 'Filme',
            zh: isTv ? '电视剧' : '电影'
        };
        
        return types[lang] || types['en'];
    }

    // Загружаем иконку студии/сети
    function loadNetworkIcon(activity, data) {
        const networkContainer = activity.render().find('.applecation__network');
        
        // Для сериалов - телесеть
        if (data.networks && data.networks.length) {
            const network = data.networks[0];
            if (network.logo_path) {
                const logoUrl = Lampa.Api.img(network.logo_path, 'w200');
                networkContainer.empty().append($('<img>').attr({src: logoUrl, alt: network.name}));
                return;
            }
        }
        
        // Для фильмов - студия
        if (data.production_companies && data.production_companies.length) {
            const company = data.production_companies[0];
            if (company.logo_path) {
                const logoUrl = Lampa.Api.img(company.logo_path, 'w200');
                networkContainer.empty().append($('<img>').attr({src: logoUrl, alt: company.name}));
                return;
            }
        }
        
        // Если нет иконки - скрываем контейнер
        networkContainer.remove();
    }

    // Заполняем мета информацию (Тип/Жанр/поджанр)
    function fillMetaInfo(activity, data) {
        const metaTextContainer = activity.render().find('.applecation__meta-text');
        const metaParts = [];

        // Тип контента
        metaParts.push(getMediaType(data));

        // Жанры (первые 2-3)
        if (data.genres && data.genres.length) {
            const genres = data.genres.slice(0, 2).map(g => 
                Lampa.Utils.capitalizeFirstLetter(g.name)
            );
            metaParts.push(...genres);
        }

        const src=Lampa.Api&&Lampa.Api.sources&&Lampa.Api.sources.tmdb;
        const age=src&&src.parsePG&&src.parsePG(data);
        if(age)metaParts.push(age);
        metaTextContainer.text(metaParts.join(' · '));
        
        // Загружаем иконку студии/сети
        loadNetworkIcon(activity, data);
    }

    // Заполняем описание
    function fillDescription(activity, data) {
        const descContainer = activity.render().find('.applecation__description');
        const descWrapper = activity.render().find('.applecation__description-wrapper');
        const description = data.overview || '';
        descContainer.text(description);
        descWrapper.toggle(!!description);
    }

    // Склонение сезонов с локализацией
    function formatSeasons(count) {
        const lang = Lampa.Storage.get('language', 'ru');
        
        // Славянские языки (ru, uk, be, bg) - сложное склонение
        if (['ru', 'uk', 'be', 'bg'].includes(lang)) {
            const cases = [2, 0, 1, 1, 1, 2];
            const titles = {
                ru: ['сезон', 'сезона', 'сезонов'],
                uk: ['сезон', 'сезони', 'сезонів'],
                be: ['сезон', 'сезоны', 'сезонаў'],
                bg: ['сезон', 'сезона', 'сезона']
            };
            
            const langTitles = titles[lang] || titles['ru'];
            const caseIndex = (count % 100 > 4 && count % 100 < 20) ? 2 : cases[Math.min(count % 10, 5)];
            
            return `${count} ${langTitles[caseIndex]}`;
        }
        
        // Английский
        if (lang === 'en') {
            return count === 1 ? `${count} Season` : `${count} Seasons`;
        }
        
        // Чешский
        if (lang === 'cs') {
            if (count === 1) return `${count} série`;
            if (count >= 2 && count <= 4) return `${count} série`;
            return `${count} sérií`;
        }
        
        // Португальский
        if (lang === 'pt') {
            return count === 1 ? `${count} Temporada` : `${count} Temporadas`;
        }
        
        // Иврит
        if (lang === 'he') {
            if (count === 1) return `עונה ${count}`;
            if (count === 2) return `${count} עונות`;
            return `${count} עונות`;
        }
        
        // Китайский (без склонения)
        if (lang === 'zh') {
            return `${count} 季`;
        }
        
        // Остальные языки - базовое склонение
        const seasonWord = Lampa.Lang.translate('full_season');
        return count === 1 ? `${count} ${seasonWord}` : `${count} ${seasonWord}s`;
    }

    // Заполняем дополнительную информацию (Год/длительность)
    function fillAdditionalInfo(activity, data) {
        const infoContainer = activity.render().find('.applecation__info');
        const infoParts = [];

        // Год выпуска
        const releaseDate = data.release_date || data.first_air_date || '';
        if (releaseDate) {
            const year = releaseDate.split('-')[0];
            infoParts.push(year);
        }

        // Длительность
        if (data.name) {
            // Сериал - показываем и продолжительность эпизода, и количество сезонов
            if (data.episode_run_time && data.episode_run_time.length) {
                const avgRuntime = data.episode_run_time[0];
                const timeM = Lampa.Lang.translate('time_m').replace('.', '');
                infoParts.push(`${avgRuntime} ${timeM}`);
            }
            
            // Всегда показываем количество сезонов для сериалов
            const seasons = Lampa.Utils.countSeasons(data);
            if (seasons) {
                infoParts.push(formatSeasons(seasons));
            }
        } else {
            // Фильм - общая продолжительность
            if (data.runtime && data.runtime > 0) {
                const hours = Math.floor(data.runtime / 60);
                const minutes = data.runtime % 60;
                const timeH = Lampa.Lang.translate('time_h').replace('.', '');
                const timeM = Lampa.Lang.translate('time_m').replace('.', '');
                const timeStr = hours > 0 
                    ? `${hours} ${timeH} ${minutes} ${timeM}` 
                    : `${minutes} ${timeM}`;
                infoParts.push(timeStr);
            }
        }

        const textContent = infoParts.length > 0 ? infoParts.join(' · ') : '';
        infoContainer.text(textContent);
    }

    function loadLogo(event) {
        const data = event.data.movie;
        const activity = event.object.activity;
        const root = activity.render();
        const target = root.find('.applecation__logo');
        const title = root.find('.full-start-new__title');
        const language = Lampa.Storage.get('language') || 'en';
        const type = data.media_type || (data.name ? 'tv' : 'movie');
        const key = [type, data.id, language].join(':');
        const token = {};
        root.data('lmx-logo', token);
        target.empty().removeClass('loaded');
        title.text(data.title || data.name || '').css('display', '');
        fillMetaInfo(activity, data);
        fillDescription(activity, data);
        fillAdditionalInfo(activity, data);
        root.find('.applecation__meta,.applecation__description-wrapper,.applecation__info,.applecation__ratings').addClass('show');
        if (!target.length || !data.id) return;

        function display(path) {
            if (!path || root.data('lmx-logo') !== token) return;
            const img = new Image();
            img.decoding = 'async';
            img.alt = data.title || data.name || '';
            const done=()=>{
                if(root.data('lmx-logo')!==token)return;
                target.empty().append(img).addClass('loaded');
                title.hide();
            };
            const make=size=>Lampa.TMDB.image('t/p/'+size+'/'+path.replace(/^\/+/, ''));
            const fail=()=>logoCache.delete(key);
            if(window.iskraArt)return window.iskraArt.loadArt(img,make(innerWidth>=1920?'w780':'w500'),make('w500'),done,fail,true);
            img.onload=done;img.onerror=fail;img.src=make('w500');
        }

        function choose(images) {
            const logos = images && images.logos;
            if (!Array.isArray(logos)) return;
            const lang = language.split('-')[0];
            const logo = logos.find(l=>l.iso_639_1==='ru') || logos.find(l => l.iso_639_1 === lang) || logos.find(l => l.iso_639_1 === 'en') ||
                logos.find(l => !l.iso_639_1) || logos[0];
            if (logoCache.size >= 64) logoCache.delete(logoCache.keys().next().value);
            const path = logo && logo.file_path || '';
            logoCache.set(key, path);
            display(path);
        }

        if(window.iskraArt&&window.iskraArt.logosById.has(key))return display(window.iskraArt.logosById.get(key));
        if (data.logo_path&&!(data.images&&data.images.logos&&data.images.logos.length)) return display(data.logo_path);
        if (logoCache.has(key)) return display(logoCache.get(key));
        if (data.images && Array.isArray(data.images.logos)) return choose(data.images);
        const url = Lampa.TMDB.api(`${type}/${data.id}/images?api_key=${Lampa.TMDB.key()}&include_image_language=ru,${language.split('-')[0]},en,null`);
        const network = new Lampa.Reguest();
        network.timeout(5000);
        network.silent(url, choose, () => {});
    }

    // Добавляем оверлей рядом с фоном
    function addOverlay(activity) {
        const background = activity.render().find('.full-start__background:not(.applecation__overlay)').first();
        if(background.length&&window.iskraArt){
            const setTone=()=>window.iskraArt.tone(background[0],activity.render()[0]);
            if(background[0].complete)setTone();
            else background.one('load',setTone);
        }
        if (background.length && !background.next('.applecation__overlay').length) {
            background.after('<div class="full-start__background loaded applecation__overlay"></div>');
        }
    }

    // Подключаем загрузку логотипов
    function attachLogoLoader() {
        Lampa.Listener.follow('full', (event) => {
            if (event.type === 'complite' && event.data && event.data.movie && event.object && event.object.activity) {
                const activity = event.object.activity;
                const render = activity.render();
                
                // Добавляем класс для применения стилей
                render.addClass('applecation');

                addOverlay(activity);
                loadLogo(event);
            }
        });
    }

    // Регистрация плагина в манифесте
    var pluginManifest = {
        type: 'other',
        version: '1.2.0',
        name: 'Applecation',
        description: 'Карточки фильмов и сериалов для ТВ',
        author: '888',
        icon: PLUGIN_ICON
    };

    // Регистрируем плагин
    if (Lampa.Manifest && Lampa.Manifest.plugins) {
        Lampa.Manifest.plugins = pluginManifest;
    }

    // Запуск плагина
    if (window.appready) {
        initializePlugin();
    } else {
        Lampa.Listener.follow('app', (event) => {
            if (event.type === 'ready') {
                initializePlugin();
            }
        });
    }

})();
