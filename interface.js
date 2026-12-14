(function () {
    'use strict';

    if (typeof Lampa === 'undefined') return;

    const logosById=new Map(),bounds=new Map(),tones=new Map();
    function sample(img,w,h,scale=1){
        const c=document.createElement('canvas');
        c.width=w;c.height=h;
        const ctx=c.getContext('2d');
        ctx.drawImage(img,0,0,w*scale,h);
        return ctx.getImageData(0,0,w,h).data;
    }
    function tone(img,node){
        if(tones.has(img.src)){
            node.classList.toggle('iskra-bright',tones.get(img.src));
            return;
        }
        node.classList.remove('iskra-bright');
        try{
            const px=sample(img,8,6,2);
            let n=0;
            for(let i=0;i<px.length;i+=4)if(px[i]*.21+px[i+1]*.72+px[i+2]*.07>155)n++;
            if(tones.size>=32)tones.delete(tones.keys().next().value);
            tones.set(img.src,n>=12);
            node.classList.toggle('iskra-bright',n>=12);
        }catch(e){} // The fixed gradient still works with a cross-origin backdrop.
    }
    function trim(img){
        const key=img.src,w=120,h=64;
        if(!bounds.has(key)){
            const px=sample(img,w,h);
            let l=w,r=0,t=h,b=0;
            for(let y=0;y<h;y++)for(let x=0;x<w;x++){
                if(px[(y*w+x)*4+3]<14)continue;
                l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
            }
            if(bounds.size>=96)bounds.delete(bounds.keys().next().value);
            bounds.set(key,[Math.max(0,l-2),Math.min(w,r+3),Math.max(0,t-2),Math.min(h,b+3)]);
        }
        const [l,r,t,b]=bounds.get(key);
        if(r<=l||b<=t||(r-l>w*.94&&b-t>h*.94))return;
        const c=document.createElement('canvas'),x=img.naturalWidth/w,y=img.naturalHeight/h;
        c.width=Math.ceil((r-l)*x);c.height=Math.ceil((b-t)*y);
        c.getContext('2d').drawImage(img,-Math.floor(l*x),-Math.floor(t*y));
        const src=c.toDataURL();
        img.onload=null;img.removeAttribute('crossorigin');img.src=src;
    }
    function loadArt(img,url,alt,done,fail,logo){
        let attempt=0;
        img.crossOrigin='anonymous';img.decoding='async';
        img.onload=()=>{
            if(logo&&img.crossOrigin)try{trim(img);}catch(e){}
            done();
        };
        img.onerror=()=>{
            attempt++;
            if(attempt===1){img.removeAttribute('crossorigin');img.src=url;}
            else if(attempt===2&&alt&&url!==alt)img.src=alt;
            else fail();
        };
        img.src=url;
    }
    window.iskraArt={loadArt,tone,logosById};

    function startPluginV3() {
        if (!Lampa.Maker || !Lampa.Maker.map || !Lampa.Utils) return;
        if (window.plugin_interface_ready_v3) return;
        addStyleV3();

        const mainMap = Lampa.Maker.map('Main');

        if (!mainMap || !mainMap.Items || !mainMap.Create) return;
        window.plugin_interface_ready_v3 = true;

        wrap(mainMap.Items, 'onInit', function (original, args) {
            if (original) original.apply(this, args);
            this.__newInterfaceEnabled = shouldUseNewInterface(this && this.object);
        });

        wrap(mainMap.Create, 'onCreateAndAppend', function (original, args) {
            const element = args && args[0];
            if (this.__newInterfaceEnabled && element) {
                prepareLineData(element);
            }
            return original ? original.apply(this, args) : undefined;
        });

        wrap(mainMap.Items, 'onAppend', function (original, args) {
            if (original) original.apply(this, args);
            if (!this.__newInterfaceEnabled) return;
            const item = args && args[0];
            const element = args && args[1];
            // Reserve banner space only once Lampa has rendered a row.
            // On failure its Empty component needs the entire viewport.
            if (item && element) {
                ensureState(this).attach();
                attachLineHandlers(this, item, element);
            }
        });

        wrap(mainMap.Items, 'onDestroy', function (original, args) {
            if (this.__newInterfaceState) {
                this.__newInterfaceState.destroy();
                delete this.__newInterfaceState;
            }
            delete this.__newInterfaceEnabled;
            if (original) original.apply(this, args);
        });
    }

    function shouldUseNewInterface(object) {
        if (!object) return false;
        if (object.source === 'other' && !object.backdrop_path) return false;
        if (window.innerWidth < 767) return false;
        // интерфейс доступен всем
        return true;
    }

    function ensureState(main) {
        if (main.__newInterfaceState) return main.__newInterfaceState;
        const state = createInterfaceState(main);
        main.__newInterfaceState = state;
        return state;
    }

    function createInterfaceState(main) {
        const info = new InterfaceInfo();
        info.create();

        const background = document.createElement('img');
        background.className = 'full-start__background';

        const state = {
            main,
            info,
            background,
            infoElement: null,
            backgroundTimer: null,
            backgroundLast: '',
            attached: false,
            attach() {
                if (this.attached) return;

                const container = main.render(true);
                if (!container) return;

                container.classList.add('new-interface');

                if (!background.parentElement) {
                    container.insertBefore(background, container.firstChild || null);
                }

                const infoNode = info.render(true);
                this.infoElement = infoNode;

                if (infoNode && infoNode.parentNode !== container) {
                    if (background.parentElement === container) {
                        container.insertBefore(infoNode, background.nextSibling);
                    } else {
                        container.insertBefore(infoNode, container.firstChild || null);
                    }
                }

                main.scroll.minus(infoNode);

                this.attached = true;
            },
            update(data) {
                if (!data || this.destroyed || info.current === data) return;
                if (data.card && data.episode) data = data.card;
                info.update(data);
                this.updateBackground(data);
            },
            updateBackground(data) {
                clearTimeout(this.backgroundTimer);
                const path=data.backdrop_path?Lampa.Api.img(data.backdrop_path,innerWidth>=1920?'w1280':'w780'):(data.lmx4k?data.background_image:'');
                if (this.pendingImage) {
                    this.pendingImage.onload = this.pendingImage.onerror = null;
                    this.pendingImage = null;
                }
                if (!path) {
                    this.backgroundLast = '';
                    background.classList.remove('loaded');
                    return;
                }
                if (path === this.backgroundLast) return;
                this.backgroundTimer = setTimeout(() => {
                    const image = this.pendingImage = new Image();
                    const alt=data.lmx4k?data.cover:Lampa.Api.img(data.backdrop_path,'w500');
                    loadArt(image,path,alt,()=>{
                        if (this.pendingImage !== image) return;
                        this.pendingImage = null;
                        this.backgroundLast = path;
                        if(background.classList.contains('loaded')&&background.animate&&
                            !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
                            const old=background.cloneNode(false);
                            background.parentNode.insertBefore(old,background.nextSibling);
                            const fade=old.animate([{opacity:.9},{opacity:0}],{duration:230,fill:'forwards'});
                            fade.onfinish=fade.oncancel=()=>old.remove();
                        }
                        tone(image,background.parentNode);
                        background.src = image.src;
                        background.classList.add('loaded');
                    },()=>{
                        if (this.pendingImage !== image) return;
                        this.pendingImage = null;
                        this.backgroundLast = '';
                        background.classList.remove('loaded');
                    });
                }, 240);
            },
            reset() {
                clearTimeout(this.backgroundTimer);
                if (this.pendingImage) this.pendingImage.onload = this.pendingImage.onerror = null;
                this.pendingImage = null;
                info.empty();
            },
            destroy() {
                this.reset();
                this.destroyed = true;
                info.destroy();

                const container = main.render(true);
                if (container) container.classList.remove('new-interface');

                if (this.infoElement && this.infoElement.parentNode) {
                    this.infoElement.parentNode.removeChild(this.infoElement);
                }

                if (background && background.parentNode) {
                    background.parentNode.removeChild(background);
                }

                this.attached = false;
            }
        };

        return state;
    }

    function prepareLineData(element) {
        if (!element) return;
        if (Array.isArray(element.results)) {
            Lampa.Utils.extendItemsParams(element.results, {
                style: {
                    name: 'wide'
                }
            });
        }
    }

    function decorateCard(state, card) {
        if (!card || card.__newInterfaceCard || typeof card.use !== 'function' || !card.data) return;

        card.__newInterfaceCard = true;

        card.params = card.params || {};
        card.params.style = card.params.style || {};

        if (!card.params.style.name) card.params.style.name = 'wide';

        card.use({
            onFocus() {
                state.update(card.data);
            },
            onHover() {
                state.update(card.data);
            },
            onTouch() {
                state.update(card.data);
            },
            onDestroy() {
                delete card.__newInterfaceCard;
            }
        });
    }

    function getCardData(card, element, index = 0) {
        if (card && card.data) return card.data;
        if (element && Array.isArray(element.results)) return element.results[index] || element.results[0];
        return null;
    }

    function getDomCardData(node) {
        if (!node) return null;

        let current = node && node.jquery ? node[0] : node;

        while (current && !current.card_data) {
            current = current.parentNode;
        }

        return current && current.card_data ? current.card_data : null;
    }

    function getFocusedCardData(line) {
        const container = line && typeof line.render === 'function' ? line.render(true) : null;
        if (!container || !container.querySelector) return null;

        const focus = container.querySelector('.selector.focus') || container.querySelector('.focus');

        return getDomCardData(focus);
    }

    function attachLineHandlers(main, line, element) {
        if (line.__newInterfaceLine) return;
        line.__newInterfaceLine = true;

        const state = ensureState(main);
        const applyToCard = (card) => decorateCard(state, card);

        let toggleTimer;
        line.use({
            onInstance(card) {
                applyToCard(card);
            },
            onActive(card, itemData) {
                const current = getCardData(card, itemData);
                if (current) state.update(current);
            },
            onToggle() {
                clearTimeout(toggleTimer);
                toggleTimer = setTimeout(() => {
                    const domData = getFocusedCardData(line);
                    if (domData) state.update(domData);
                }, 32);
            },
            onMore() {
                state.reset();
            },
            onDestroy() {
                clearTimeout(toggleTimer);
                delete line.__newInterfaceLine;
            }
        });

        if (Array.isArray(line.items) && line.items.length) {
            line.items.forEach(applyToCard);
        }

        if (line.last) {
            const lastData = getDomCardData(line.last);
            if (lastData) state.update(lastData);
        }
    }

    function wrap(target, method, handler) {
        if (!target) return;
        const original = typeof target[method] === 'function' ? target[method] : null;
        target[method] = function (...args) {
            return handler.call(this, original, args);
        };
    }

    function addStyleV3() {
        if (addStyleV3.added) return;
        addStyleV3.added = true;

        Lampa.Template.add('new_interface_style_v3', `<style>
        .new-interface {
            position: relative;
        }

        .new-interface .card.card--wide {
            width: 18.3em;
        }

        .new-interface .new-interface-info {
            position:relative;display:flex;align-items:center;
            padding:1.2vh 1.5em 0;height:52vh;
        }
        .new-interface .new-interface-info__body {
            position:relative;width:65vw;min-width:0;
            color:#fff;text-shadow:0 .06em .22em rgba(0,0,0,.8);
        }
        .new-interface-info__head,.new-interface-info__timing {
            font-size:2.55vh;line-height:1.3;font-weight:500;
            white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
        }
        .new-interface-info__head {color:var(--lmx-accent,#fff);letter-spacing:.025em}
        .new-interface-info__title {
            display:flex;align-items:center;height:15.5vh;width:59vw;
            margin:1.1vh 0 1.35vh;overflow:hidden;
        }
        .new-interface-info__title.iskra-title-text {height:auto;min-height:8vh;margin:1.55vh 0}
        .new-interface-info__title span {
            font-size:6.25vh;font-weight:700;letter-spacing:-.025em;line-height:1.1;
            display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;
            overflow:hidden;overflow-wrap:anywhere;
        }
        .new-interface-info__title-logo {
            width:42vw;height:100%;object-fit:contain;object-position:left center;
        }
        .new-interface-info__details {
            display:flex;align-items:center;min-height:4.1vh;overflow:hidden;
            white-space:nowrap;font-size:2.45vh;line-height:1.2;
        }
        .new-interface-info__details>span {
            display:inline-flex;align-items:center;background:rgba(7,13,23,.82);
            margin-right:.52em;padding:.22em .55em;border-radius:.34em;
            font-size:.96em;font-weight:600;min-height:1.7em;
        }
        .new-interface-info__details>span>b {font-size:.77em;margin-right:.45em;font-weight:600;color:#e3e7ed}
        .new-interface-info__details>span.lmx-format {color:var(--lmx-accent,#fff);box-shadow:inset 0 0 0 1px currentColor}
        .new-interface-info__details:empty {display:none}
        .new-interface-info__description {
            font-size:2.8vh;line-height:1.32;width:54vw;margin:1.3vh 0 0;
            display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;
            overflow:hidden;overflow-wrap:anywhere;
        }
        .new-interface-info__timing {color:#ebeff5;margin-top:1.2vh}
        .new-interface-info__timing strong {font-weight:600;color:var(--lmx-accent,#fff)}
        .new-interface-info__description:empty,.new-interface-info__timing:empty {display:none}
        @media (max-aspect-ratio:3/2) {
            .new-interface .new-interface-info__body {width:83vw}
            .new-interface-info__title {width:76vw}
            .new-interface-info__description {width:67vw;font-size:2.02vw}
            .new-interface-info__details,.new-interface-info__head,.new-interface-info__timing {font-size:1.93vw}
        }
        .new-interface .full-start__background {
            mask-image:linear-gradient(90deg,transparent,rgba(0,0,0,.4) 37%,#000 85%);
            -webkit-mask-image:linear-gradient(90deg,transparent,rgba(0,0,0,.4) 37%,#000 85%);
        }

        .new-interface .card-more__box {
            padding-bottom: 95%;
        }

        .new-interface .full-start__background {
            height: 100%;
            top: -6em;
        }

        .new-interface .full-start__rate {
            font-size: 1.3em;
            margin-right: 0;
        }

        .new-interface .card__promo {
            display: none;
        }

        .new-interface .card.card--wide + .card-more .card-more__box {
            padding-bottom: 95%;
        }

        .new-interface .card.card--wide .card-watched {
            display: none !important;
        }

        </style>`);

        $('body').append(Lampa.Template.get('new_interface_style_v3', {}, true));
    }

    class InterfaceInfo {
        constructor() {
            this.html = null;
            this.timer = null;
            this.network = new Lampa.Reguest();
            this.loaded = new Map();
        }

        create() {
            if (this.html) return;

            this.html = $(`<div class="new-interface-info">
                <div class="new-interface-info__body">
                    <div class="new-interface-info__head"></div>
                    <div class="new-interface-info__title"></div>
                    <div class="new-interface-info__details"></div>
                    <div class="iskra-facts"></div>
                    <div class="new-interface-info__description"></div>
                    <div class="new-interface-info__timing"></div>
                </div>
            </div>`);
            this.head=this.html.find('.new-interface-info__head');
            this.details=this.html.find('.new-interface-info__details');
            this.timing=this.html.find('.new-interface-info__timing');
            this.facts=this.html.find('.iskra-facts');
            this.description=this.html.find('.new-interface-info__description');
            this.title=this.html.find('.new-interface-info__title');
        }

        render(js) {
            if (!this.html) this.create();
            return js ? this.html[0] : this.html;
        }

        setTitle(text) {
            this.title.addClass('iskra-title-text').empty().append($('<span>').text(text));
        }

        update(data) {
            if (!data || !this.html) return;
            if(Lampa.Listener.send)Lampa.Listener.send('lmx_home_ratings',{node:this.details[0]});
            this.current = data;
            this.setTitle(data.title || data.name || '');
            if(!this.load(data))this.draw(data);
        }

        load(data) {
            clearTimeout(this.timer);
            this.currentUrl = null;
            this.cancelLogo();
            this.network.clear();
            const source = data.source || 'tmdb';
            if (!data.id || (source !== 'tmdb' && source !== 'cub')) return;
            if (!Lampa.TMDB || !Lampa.TMDB.api || !Lampa.TMDB.key) return;
            const type = data.media_type || (data.name ? 'tv' : 'movie');
            if (type !== 'movie' && type !== 'tv') return;
            const language = Lampa.Storage.get('language') || 'en';
            const shortLang = language.split('-')[0];
            const langs = Array.from(new Set(['ru',shortLang,'en','null'])).join(',');
            const url = Lampa.TMDB.api(`${type}/${data.id}?api_key=${Lampa.TMDB.key()}&append_to_response=content_ratings,release_dates,images,keywords,credits&include_image_language=${langs}&language=${language}`);
            this.currentUrl = url;
            if (this.loaded.has(url)) {
                const cached=this.loaded.get(url);
                this.loaded.delete(url);
                this.loaded.set(url,cached);
                this.draw(cached);
                return true;
            }
            this.timer = setTimeout(() => {
                this.network.timeout(5000);
                this.network.silent(url, (movie) => {
                    if (!movie || !this.html || this.currentUrl !== url) return;
                    const limit=8;
                    movie=Object.assign({},movie);
                    if(movie.credits){
                        const {cast,crew}=movie.credits;
                        movie.credits={cast:Array.isArray(cast)?cast.slice(0,3):[],
                            crew:Array.isArray(crew)?crew.filter(p=>p&&p.job==='Director').slice(0,2):[]};
                    }
                    // The title panel only needs logos. Drop the potentially large artwork lists.
                    if(movie.images)movie.images={logos:movie.images.logos};
                    if(Array.isArray(movie.seasons))movie.seasons=movie.seasons.map(s=>s&&({
                        episode_count:s.episode_count,season_number:s.season_number
                    }));
                    while (this.loaded.size >= limit) this.loaded.delete(this.loaded.keys().next().value);
                    this.loaded.set(url, movie);
                    this.draw(movie);
                });
            }, 160);
        }

        draw(movie) {
            if (!movie || !this.html || !this.current) return;
            const card=this.current;
            const tv=card.media_type==='tv'||!!(card.original_name||card.name);
            const year=String(movie.release_date||movie.first_air_date||card.release_date||card.first_air_date||'').slice(0,4);
            const meta=[tv?'Сериал':'Фильм'];
            if(card.lmxRank)meta.push('№ '+card.lmxRank+' за месяц');
            if(year)meta.push(year);
            const source=Lampa.Api&&Lampa.Api.sources&&Lampa.Api.sources.tmdb;
            const countries=source&&source.parseCountries&&movie.production_countries?source.parseCountries(movie):[];
            if(countries&&countries.length)meta.push(countries.slice(0,2).join(', '));
            const genres=Array.isArray(movie.genres)&&movie.genres.length?
                movie.genres.filter(g=>g&&g.name).map(g=>Lampa.Utils.capitalizeFirstLetter(g.name)):card.lmxGenres||[];
            if(genres.length)meta.push(genres.slice(0,3).join(' · '));
            this.head.text(meta.join(' · '));

            const info={movie:Object.assign({},card,movie),extra:[],formats:[]};
            if(Lampa.Listener.send)Lampa.Listener.send('lmx_title_info',info);
            const row=this.details.empty();
            const ratings=!document.body.classList.contains('applecation--hide-ratings');
            const rate=(name,value)=>{
                const score=Number(value);
                if(!ratings||!(score>0&&score<=10))return;
                return $('<span>').append($('<b>').text(name),document.createTextNode(score.toFixed(1))).appendTo(row);
            };
            const showRatings=values=>{
                row.children('.lmx-rating').remove();
                const add=(name,score)=>{
                    const el=rate(name,score);
                    if(el)el.addClass('lmx-rating');
                };
                add('IMDb',values.imdb||movie.imdb_rating||card.imdb_rating);
                add('КП',values.kp||movie.kp_rating||card.kp_rating);
            };
            const formats=info.formats;
            if(card.lmx4k && !formats.some(s=>/^(8K|4K|HD|Full HD)$/.test(s)))formats.unshift('4K');
            formats.forEach(s=>row.append($('<span class="lmx-format">').text(s)));
            const pg=source&&source.parsePG?source.parsePG(movie):'';
            if(pg)row.append($('<span>').text(pg));
            rate('TMDB',card.lmx4k?card.vote_average:movie.vote_average||card.vote_average);
            showRatings({});
            if(ratings&&Lampa.Listener.send&&movie!==card){
                Lampa.Listener.send('lmx_home_ratings',{card:info.movie,node:row[0],update:values=>{
                    if(this.current===card)showRatings(values);
                }});
            }
            const minutes=Number(movie.runtime||(movie.episode_run_time||[])[0]||card.lmxMinutes||card.runtime);
            const timing=[];
            if(minutes>0)timing.push((tv?'Серия · ':'')+(minutes>=60?Math.floor(minutes/60)+' ч ':'')+(minutes%60?minutes%60+' мин':'').trim());
            const n=Number(movie.number_of_seasons);
            if(tv&&n>0)timing.push(n+' '+(n%100>=11&&n%100<=14?'сезонов':n%10===1?'сезон':n%10>=2&&n%10<=4?'сезона':'сезонов'));
            this.timing.text(timing.join(' · '));
            if(info.extra.length)this.timing.append($('<strong>').text((timing.length?' · ':'')+info.extra.join(' · ')));
            this.facts.text((info.facts||[]).join('\n'));
            this.description.text(movie.overview||card.overview||'');
            this.description.css('-webkit-line-clamp',info.facts&&info.facts.length?'3':'4');
            if(movie===card)return;

            // Логотип TMDB вместо текста, если доступен
            const titleNode = this.title;
            const logos = movie.images && Array.isArray(movie.images.logos) ? movie.images.logos : [];
            const lang = (Lampa.Storage.get('language') || 'en').split('-')[0];
            const logo = logos.find(l=>l.iso_639_1==='ru') || logos.find(l => l.iso_639_1 === lang) || logos.find(l => l.iso_639_1 === 'en') ||
                logos.find(l => !l.iso_639_1) || logos[0];
            const path = logo && logo.file_path || movie.logo_path;
            if (!path) return;
            const url = this.currentUrl;
            const image = this.pendingLogo = new Image();
            image.className = 'new-interface-info__title-logo';
            image.decoding='async';
            image.alt = movie.title || movie.name || '';
            const key=[tv?'tv':'movie',card.id,Lampa.Storage.get('language')||'en'].join(':');
            if(logosById.size>63)logosById.delete(logosById.keys().next().value);
            logosById.set(key,path);
            loadArt(image,Lampa.Api.img(path,innerWidth>=1920?'w780':'w500'),Lampa.Api.img(path,'w500'),()=>{
                if (this.html && this.currentUrl === url) titleNode.removeClass('iskra-title-text').empty().append(image);
            },()=>logosById.delete(key),true);
        }

        cancelLogo() {
            if(this.pendingLogo){
                this.pendingLogo.onload=this.pendingLogo.onerror=null;
                this.pendingLogo=null;
            }
        }

        empty() {
            this.cancelLogo();
            clearTimeout(this.timer);
            if(this.html&&Lampa.Listener.send)Lampa.Listener.send('lmx_home_ratings',{node:this.details[0]});
            this.current = this.currentUrl = null;
            this.network.clear();
            if (this.html) this.html.find('.new-interface-info__body').children().empty();
        }

        destroy() {
            this.empty();
            this.loaded.clear();

            if (this.html) {
                this.html.remove();
                this.html = null;
            }
        }
    }
    if (Lampa.Manifest.app_digital >= 300) {
        startPluginV3();
        if (!window.plugin_interface_ready_v3 && !window.appready && !window.lmxWaitingForMain) {
            window.lmxWaitingForMain = true;
            Lampa.Listener.follow('app', e => { if (e.type === 'ready') startPluginV3(); });
        }
        return;
    }

    function create() {
      var html;
      var timer;
      var network = new Lampa.Reguest();
      var loaded = {};
      var selected;

      this.create = function () {
        html = $("<div class=\"new-interface-info\">\n            <div class=\"new-interface-info__body\">\n                <div class=\"new-interface-info__head\"></div>\n                <div class=\"new-interface-info__title\"></div>\n                <div class=\"new-interface-info__details\"></div>\n                <div class=\"new-interface-info__description\"></div>\n            </div>\n        </div>");
      };

      this.update = function (data) {
        html.find('.new-interface-info__head,.new-interface-info__details').text('---');
        html.find('.new-interface-info__title').text(data.title);
        html.find('.new-interface-info__description').text(data.overview || Lampa.Lang.translate('full_notext'));
        Lampa.Background.change(Lampa.Api.img(data.backdrop_path, 'w200'));
        this.load(data);
      };

      this.draw = function (data) {
        var create = ((data.release_date || data.first_air_date || '0000') + '').slice(0, 4);
        var vote = parseFloat((data.vote_average || 0) + '').toFixed(1);
        var head = [];
        var details = [];
        var countries = Lampa.Api.sources.tmdb.parseCountries(data);
        var pg = Lampa.Api.sources.tmdb.parsePG(data);
        if (create !== '0000') head.push('<span>' + create + '</span>');
        if (countries.length > 0) head.push(countries.join(', '));
        if (vote > 0) details.push('<div class="full-start__rate"><div>' + vote + '</div><div>TMDB</div></div>');
        if (data.genres && data.genres.length > 0) details.push(data.genres.map(function (item) {
          return Lampa.Utils.capitalizeFirstLetter(item.name);
        }).join(' | '));
        if (data.runtime) details.push(Lampa.Utils.secondsToTime(data.runtime * 60, true));
        if (pg) details.push('<span class="full-start__pg" style="font-size: 0.9em;">' + pg + '</span>');
        html.find('.new-interface-info__head').empty().append(head.join(', '));
        html.find('.new-interface-info__details').html(details.join('<span class="new-interface-info__split">&#9679;</span>'));
      };

      this.load = function (data) {
        var _this = this;

        clearTimeout(timer);
        var url = selected = Lampa.TMDB.api((data.name ? 'tv' : 'movie') + '/' + data.id + '?api_key=' + Lampa.TMDB.key() + '&append_to_response=content_ratings,release_dates&language=' + Lampa.Storage.get('language'));
        if (loaded[url]) return this.draw(loaded[url]);
        timer = setTimeout(function () {
          network.clear();
          network.timeout(5000);
          network.silent(url, function (movie) {
            if (!html || selected !== url || !movie) return;
            if (Object.keys(loaded).length >= 32) delete loaded[Object.keys(loaded)[0]];
            loaded[url] = movie;

            _this.draw(movie);
          });
        }, 300);
      };

      this.render = function () {
        return html;
      };

      this.empty = function () {};

      this.destroy = function () {
        clearTimeout(timer);
        selected = null;
        network.clear();
        html.remove();
        loaded = {};
        html = null;
      };
    }

    function component(object) {
      var network = new Lampa.Reguest();
      var scroll = new Lampa.Scroll({
        mask: true,
        over: true,
        scroll_by_item: true
      });
      var items = [];
      var html = $('<div class="new-interface"><img class="full-start__background"></div>');
      var active = 0;
      var newlampa = Lampa.Manifest.app_digital >= 166;
      var info;
      var lezydata;
      var viewall = Lampa.Storage.field('card_views_type') == 'view' || Lampa.Storage.field('navigation_type') == 'mouse';
      var background_img = html.find('.full-start__background');
      var background_last = '';
      var background_timer;
      var swap_timer;

      this.create = function () {};

      this.empty = function () {
        var button;

        if (object.source == 'tmdb') {
          button = $('<div class="empty__footer"><div class="simple-button selector">' + Lampa.Lang.translate('change_source_on_cub') + '</div></div>');
          button.find('.selector').on('hover:enter', function () {
            Lampa.Storage.set('source', 'cub');
            Lampa.Activity.replace({
              source: 'cub'
            });
          });
        }

        var empty = new Lampa.Empty();
        html.append(empty.render(button));
        this.start = empty.start;
        this.activity.loader(false);
        this.activity.toggle();
      };

      this.loadNext = function () {
        var _this = this;

        if (this.next && !this.next_wait && items.length) {
          this.next_wait = true;
          this.next(function (new_data) {
            _this.next_wait = false;
            new_data.forEach(_this.append.bind(_this));
            Lampa.Layer.visible(items[active + 1].render(true));
          }, function () {
            _this.next_wait = false;
          });
        }
      };

      this.push = function () {};

      this.build = function (data) {
        var _this2 = this;

        lezydata = data;
        info = new create(object);
        info.create();
        scroll.minus(info.render());
        data.slice(0, viewall ? data.length : 2).forEach(this.append.bind(this));
        html.append(info.render());
        html.append(scroll.render());

        if (newlampa) {
          Lampa.Layer.update(html);
          Lampa.Layer.visible(scroll.render(true));
          scroll.onEnd = this.loadNext.bind(this);

          scroll.onWheel = function (step) {
            if (!Lampa.Controller.own(_this2)) _this2.start();
            if (step > 0) _this2.down();else if (active > 0) _this2.up();
          };
        }

        this.activity.loader(false);
        this.activity.toggle();
      };

      this.background = function (elem) {
        var new_background = Lampa.Api.img(elem.backdrop_path, 'w1280');
        clearTimeout(background_timer);
        if (new_background == background_last) return;
        background_timer = setTimeout(function () {
          background_img.removeClass('loaded');

          background_img[0].onload = function () {
            background_img.addClass('loaded');
          };

          background_img[0].onerror = function () {
            background_img.removeClass('loaded');
          };

          background_last = new_background;
          swap_timer = setTimeout(function () {
            background_img[0].src = background_last;
          }, 300);
        }, 1000);
      };

      this.append = function (element) {
        var _this3 = this;

        if (element.ready) return;
        element.ready = true;
        var item = new Lampa.InteractionLine(element, {
          url: element.url,
          card_small: true,
          cardClass: element.cardClass,
          genres: object.genres,
          object: object,
          card_wide: true,
          nomore: element.nomore
        });
        item.create();
        item.onDown = this.down.bind(this);
        item.onUp = this.up.bind(this);
        item.onBack = this.back.bind(this);

        item.onToggle = function () {
          active = items.indexOf(item);
        };

        if (this.onMore) item.onMore = this.onMore.bind(this);

        item.onFocus = function (elem) {
          info.update(elem);

          _this3.background(elem);
        };

        item.onHover = function (elem) {
          info.update(elem);

          _this3.background(elem);
        };

        item.onFocusMore = info.empty.bind(info);
        scroll.append(item.render());
        items.push(item);
      };

      this.back = function () {
        Lampa.Activity.backward();
      };

      this.down = function () {
        active++;
        active = Math.min(active, items.length - 1);
        if (!viewall) lezydata.slice(0, active + 2).forEach(this.append.bind(this));
        items[active].toggle();
        scroll.update(items[active].render());
      };

      this.up = function () {
        active--;

        if (active < 0) {
          active = 0;
          Lampa.Controller.toggle('head');
        } else {
          items[active].toggle();
          scroll.update(items[active].render());
        }
      };

      this.start = function () {
        var _this4 = this;

        Lampa.Controller.add('content', {
          link: this,
          toggle: function toggle() {
            if (_this4.activity.canRefresh()) return false;

            if (items.length) {
              items[active].toggle();
            }
          },
          update: function update() {},
          left: function left() {
            if (Navigator.canmove('left')) Navigator.move('left');else Lampa.Controller.toggle('menu');
          },
          right: function right() {
            Navigator.move('right');
          },
          up: function up() {
            if (Navigator.canmove('up')) Navigator.move('up');else Lampa.Controller.toggle('head');
          },
          down: function down() {
            if (Navigator.canmove('down')) Navigator.move('down');
          },
          back: this.back
        });
        Lampa.Controller.toggle('content');
      };

      this.refresh = function () {
        this.activity.loader(true);
        this.activity.need_refresh = true;
      };

      this.pause = function () {};

      this.stop = function () {};

      this.render = function () {
        return html;
      };

      this.destroy = function () {
        network.clear();
        clearTimeout(background_timer);
        clearTimeout(swap_timer);
        Lampa.Arrays.destroy(items);
        scroll.destroy();
        if (info) info.destroy();
        html.remove();
        items = null;
        network = null;
        lezydata = null;
      };
    }

    function startPlugin() {
      window.plugin_interface_ready = true;
      var old_interface = Lampa.InteractionMain;
      var new_interface = component;

      Lampa.InteractionMain = function (object) {
        var use = new_interface;
        if (!(object.source == 'tmdb' || object.source == 'cub')) use = old_interface;
        if (window.innerWidth < 767) use = old_interface;
        // Отключена проверка премиума — оставляем новый интерфейс
        if (Lampa.Manifest.app_digital < 153) use = old_interface;
        return new use(object);
      };

      Lampa.Template.add('new_interface_style', "\n        <style>\n        .new-interface .card--small.card--wide {\n            width: 18.3em;\n        }\n        \n        .new-interface-info {\n            position: relative;\n            padding: 1.5em;\n            height: 24em;\n        }\n        \n        .new-interface-info__body {\n            width: 80%;\n            padding-top: 1.1em;\n        }\n        \n        .new-interface-info__head {\n            color: rgba(255, 255, 255, 0.6);\n            margin-bottom: 1em;\n            font-size: 1.3em;\n            min-height: 1em;\n        }\n        \n        .new-interface-info__head span {\n            color: #fff;\n        }\n        \n        .new-interface-info__title {\n            font-size: 4em;\n            font-weight: 600;\n            margin-bottom: 0.3em;\n            overflow: hidden;\n            -o-text-overflow: \".\";\n            text-overflow: \".\";\n            display: -webkit-box;\n            -webkit-line-clamp: 1;\n            line-clamp: 1;\n            -webkit-box-orient: vertical;\n            margin-left: -0.03em;\n            line-height: 1.3;\n        }\n        \n        .new-interface-info__details {\n            margin-bottom: 1.6em;\n            display: -webkit-box;\n            display: -webkit-flex;\n            display: -moz-box;\n            display: -ms-flexbox;\n            display: flex;\n            -webkit-box-align: center;\n            -webkit-align-items: center;\n            -moz-box-align: center;\n            -ms-flex-align: center;\n            align-items: center;\n            -webkit-flex-wrap: wrap;\n            -ms-flex-wrap: wrap;\n            flex-wrap: wrap;\n            min-height: 1.9em;\n            font-size: 1.1em;\n        }\n        \n        .new-interface-info__split {\n            margin: 0 1em;\n            font-size: 0.7em;\n        }\n        \n        .new-interface-info__description {\n            font-size: 1.2em;\n            font-weight: 400;\n            line-height: 1.5;\n            overflow: hidden;\n            -o-text-overflow: \".\";\n            text-overflow: \".\";\n            display: -webkit-box;\n            -webkit-line-clamp: 2;\n            line-clamp: 2;\n            -webkit-box-orient: vertical;\n            width: 70%;\n        }\n        \n        .new-interface .card-more__box {\n            padding-bottom: 95%;\n        }\n        \n        .new-interface .full-start__background {\n            height: 100%;\n            top: -6em;\n        }\n        \n        .new-interface .full-start__rate {\n            font-size: 1.3em;\n            margin-right: 0;\n        }\n        \n        .new-interface .card__promo {\n            display: none;\n        }\n        \n        .new-interface .card.card--wide+.card-more .card-more__box {\n            padding-bottom: 95%;\n        }\n        \n        .new-interface .card.card--wide .card-watched {\n            display: none !important;\n        }\n        \n        body.light--version .new-interface-info__body {\n            width: 69%;\n            padding-top: 1.5em;\n        }\n        \n        body.light--version .new-interface-info {\n            height: 25.3em;\n        }\n\n        body.advanced--animation:not(.no--animation) .new-interface .card--small.card--wide.focus .card__view{\n            animation: animation-card-focus 0.2s\n        }\n        body.advanced--animation:not(.no--animation) .new-interface .card--small.card--wide.animate-trigger-enter .card__view{\n            animation: animation-trigger-enter 0.2s forwards\n        }\n        </style>\n    ");
      $('body').append(Lampa.Template.get('new_interface_style', {}, true));
    }

    if (!window.plugin_interface_ready) startPlugin();

})();
