(function () {
    'use strict';
    if (!window.Lampa || window.lmxHomeLoaded) return;
    window.lmxHomeLoaded = true;

    const get = (key, fallback) => Lampa.Storage.get('lmx_' + key, fallback);
    function on(key, fallback = true) {
        const value = get(key, fallback);
        return value === true || value === 'true' || value === 1;
    }
    // The build includes an offline pool. Only public metadata is fetched, never playback URLs.
    let pool = /*ISKRA_CATALOG*/ null;
    const ranking = /*ISKRA_SELECTION*/ null;
    let playing=false;
    const rowTitles = ['Фильмы месяца','Лучшие фильмы','Лучшие сериалы'];
    const TV_ROW=2;
    const genreMap = {act:28,ani:16,cmy:35,crm:80,doc:99,drm:18,fml:10751,fnt:14,hrr:27,hst:36,msc:10402,rma:10749,scf:878,trl:53,war:10752,wsn:37};
    function profile() {
        return (Lampa.Storage.get('account',{}) || {}).profile || {};
    }
    function personal(name) {
        return 'lmx_'+name+'_'+(profile().id || 'local');
    }
    function child() {
        return !!(profile().child || (Lampa.Account && Lampa.Account.Permit && Lampa.Account.Permit.child));
    }
    let bounds;
    function valid(entry,index) {
        if (!entry || !Number.isSafeInteger(entry.votes) || entry.votes<2000 || !Number.isFinite(entry.score) || entry.quality !== '4K' || !(entry.score>=7 && entry.score<=10) ||
            !Number.isSafeInteger(entry.id) || entry.id<=0 || typeof entry.title!=='string' || /[<>]/.test(entry.title) ||
            !Array.isArray(entry.genres) || !/^(backdrop|poster)\/\d+\/[\w-]+$/.test(entry.image) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) return false;
        const n=Math.floor(Date.now()/86400000);
        if(!bounds||bounds.n!==n){
            const today=new Date();
            bounds={n,end:today.toISOString().slice(0,10)};
            today.setUTCFullYear(today.getUTCFullYear()-5);
            bounds.start=today.toISOString().slice(0,10);
        }
        if(entry.date>bounds.end)return false;
        if(index===0)return Number.isInteger(entry.rank)&&entry.rank>0 && entry.rank<=100;
        return entry.date>=bounds.start;
    }
    function imageUrl(entry, size) {
        return 'https://images.justwatch.com/'+entry.image.replace(/\/(?!.*\/)/,'/s'+size+'/')+'.jpg';
    }
    function asCard(entry,index) {
        const tv=index===TV_ROW,cover=imageUrl(entry,640);
        const c = {id:entry.id, media_type:tv?'tv':'movie', source:'tmdb', title:entry.title,
            vote_average:entry.score, lmx4k:true, lmxVotes:entry.votes, lmxRank:entry.rank, lmxMinutes:entry.minutes,imdb_rating:entry.imdb||0,
            lmxFresh:!!entry.added&&Date.now()-Date.parse(entry.added)<7*86400000,
            lmxGenres:entry.genres.map(k=>genresRu[k]).filter(Boolean),
            genre_ids:entry.genres.map(k=>genreMap[k]).filter(Boolean),
            cover, poster:cover, background_image:imageUrl(entry,innerWidth>1440?1440:960),
            params:{style:{name:'wide'}}};
        if(tv) {
            c.name=entry.title;
            c.original_name=entry.original||entry.title;
            c.first_air_date=entry.date;
        } else {
            c.original_title=entry.original||entry.title;
            c.release_date=entry.date;
            c.runtime=entry.minutes;
        }
        return c;
    }
    // Native Lampa HTTP on Android, browser transport where the service permits it.
    function requestChart(query) {
        const url='https://apis.justwatch.com/graphql';
        const post=JSON.stringify({query});
        const headers={'Content-Type':'application/json'};
        if(Lampa.Platform.is && Lampa.Platform.is('android') && Lampa.Reguest){
            return new Promise((ok,fail)=>{
                const net=new Lampa.Reguest();
                net.timeout(9000);
                net.native(url,ok,fail,post,{headers,dataType:'json'});
            });
        }
        return fetchData(url,{headers,method:'POST',body:post});
    }
    function validPool(data){
        return data && data.version===2 && data.country==='US' && /^\d{4}-\d{2}-\d{2}$/.test(data.date) &&
            Array.isArray(data.rows) && data.rows.length===rowTitles.length &&
            data.rows.every((row,i)=>Array.isArray(row)&&row.length<=1000&&row.every(e=>e&&typeof e.title==='string'&&
                ['actors','directors','people','providers','countries'].every(k=>!e[k]||Array.isArray(e[k])&&e[k].every(v=>typeof v==='string')))&&row.filter(e=>valid(e,i)).length>=12);
    }
    const catalogUrl='https://raw.githubusercontent.com/z55mbnps5x-ui/iskra/catalog/picks.json';
    const mirrorUrl='https://z55mbnps5x-ui.github.io/iskra/picks.json';
    function fetchData(url,opts){
        const controller=window.AbortController?new AbortController():null;
        let timer;
        const timeout=new Promise((_,fail)=>{timer=setTimeout(()=>{
            if(controller)controller.abort();
            fail(Error('timeout'));
        },7000);});
        const request=fetch(url,Object.assign({credentials:'omit',referrerPolicy:'no-referrer'},opts,
            controller?{signal:controller.signal}:{})).then(r=>r.ok?r.json():Promise.reject(Error('catalog unavailable')));
        return Promise.race([request,timeout]).then(data=>{clearTimeout(timer);return data;},err=>{clearTimeout(timer);throw err;});
    }
    let pending=false,checked=0;
    function updatePool(){
        if (playing || !on('curated') || child() || pending || Date.now()-checked<6*3600000) return;
        checked=Date.now();
        const saved=Lampa.Storage.get('iskra_catalog_v1',null);
        const current=new Date().toISOString().slice(0,10);
        if(validPool(saved) && saved.date<=current && (!pool || saved.date>=pool.date))pool=saved;
        if(!window.fetch || (saved===pool && pool && pool.date===current && !pool.partial)){releaseNews();return;}
        pending=true;
        const accept=data=>{
            if(!validPool(data)||data.date>current)throw Error('Invalid data');
            if(!pool || data.date>pool.date || (data.date===pool.date && (!data.partial || pool.partial))){
                pool=data;
                remember('iskra_catalog_v1',data);
            }
        };
        fetchData(catalogUrl).then(accept).catch(()=>fetchData(mirrorUrl).then(accept).catch(()=>{networkErrors++;}))
            .then(()=>{
                // Give the scheduled refresh time to publish before contacting JustWatch from the TV.
                if((pool && current===pool.date) || child() || playing)return;
                if(pool && Date.parse(current)-Date.parse(pool.date)<=day && pool.rows[1].length>100)return;
                const charts=/*ISKRA_PROVIDER*/ null;
                if(!charts)return;
                const provider=charts(current);
                return requestChart(provider.query()).then(json=>{
                    if(!json||!json.data||json.errors)return requestChart(provider.query(null,null,true));
                    return json;
                }).then(json=>{
                    // A direct query covers only the first page. Prefer the daily file when it arrives.
                    const data=provider.unpack(json);
                    data.partial=true;
                    accept(data);
                });
            }).catch(()=>{networkErrors++;checked=Date.now()-5*3600000;}).then(()=>{
                pending=false;
                releaseNews();
            });
    }
    const day=86400000;
    const genresRu={act:'Боевик',ani:'Анимация',cmy:'Комедия',crm:'Криминал',doc:'Документальное',drm:'Драма',fml:'Семейное',fnt:'Фэнтези',hrr:'Ужасы',hst:'История',msc:'Музыка',rma:'Мелодрама',scf:'Фантастика',trl:'Триллер',war:'Военное',wsn:'Вестерн',rly:'Реалити',spt:'Спорт',eur:'Европейское кино'};
    const list=name=>{const values=Lampa.Storage.get(personal(name),[]);return Array.isArray(values)?values:[];};
    const safeText=text=>$('<span>').text(String(text)).html();
    const seriesMode=()=>get('series','all');
    const scoreMin=()=>Math.min(9,Math.max(7,Number(get('score',7))||7));
    const keyOf=(i,e)=>'tmdb:'+(i===TV_ROW?'tv:':'movie:')+e.id;
    function remember(name,values){
        try {Lampa.Storage.set(name,values);} catch(e){ /* Full TV storage must not block opening a title. */ }
    }
    function chooseBlocks(){
        choose('Исключить из рекомендаций',[
            {title:'Жанры',kind:'genres'},{title:'Страны',kind:'countries'},
            {title:'Вернуть скрытые фильмы и сериалы',kind:'ignored'}
        ],item=>{
            const key=item.kind;
            if(key==='ignored'){
                const skipped=list(key);
                return choose('Показывать снова',skipped.map(v=>({title:safeText(v.title),key:v.key})),v=>{
                    remember(personal(key),skipped.filter(c=>c.key!==v.key));
                    Lampa.Noty.show('Вернётся при обновлении подборки');
                });
            }
            const values=new Set(list(key));
            if(pool)pool.rows.forEach(row=>row.forEach(c=>{if(Array.isArray(c[key]))c[key].forEach(v=>values.add(v));}));
            let regions;
            if(key==='countries' && window.Intl && Intl.DisplayNames)regions=new Intl.DisplayNames(['ru'],{type:'region'});
            const label=k=>key==='genres'?genresRu[k]||k:regions&&/^[A-Z]{2}$/.test(k)?regions.of(k):k;
            const options=Array.from(values).filter(v=>typeof v==='string').sort((a,b)=>label(a).localeCompare(label(b),'ru'));
            const edit=()=>{
                const current=list(key);
                choose(item.title,options.map(v=>({title:(current.includes(v)?'×  ':'')+safeText(label(v)),value:v})),v=>{
                    remember(personal(key),current.includes(v.value)?current.filter(x=>x!==v.value):current.concat(v.value));
                    edit();
                });
            };
            edit();
        });
    }
    const showCache=Lampa.Storage && Lampa.Storage.get('lmx_series_v1',{})||{};
    function showState(c){
        const last=c.last_episode_to_air, latest=Array.isArray(c.seasons)&&c.seasons.filter(s=>s&&s.season_number>0).pop();
        const ended=c.status==='Ended';
        const complete=ended || !!(last && latest && latest.season_number===last.season_number &&
            last.episode_number>=latest.episode_count && latest.episode_count>0 && last.air_date<=new Date().toISOString().slice(0,10));
        return {ended,complete,time:Date.now()};
    }
    function showMatches(entry,mode){
        const state=showCache[entry.id];
        return mode==='all'||!!(state && Date.now()-state.time<day*(state.ended?30:2) && state[mode]);
    }
    let queue=[],running=0;
    function pump(){
        while(queue.length && running<2){
            const fn=queue.shift();
            running++;
            const end=()=>{running--;pump();};
            Promise.resolve().then(fn).then(end,end);
        }
    }
    const inFlight=new Map();
    function tmdb(path){
        if(!inFlight.has(path)){
            const clear=()=>inFlight.delete(path);
            const work=loadTmdb(path);
            inFlight.set(path,work);
            work.then(clear,clear);
        }
        return inFlight.get(path);
    }
    function loadTmdb(path){
        return new Promise(resolve=>{
            queue.push(()=>new Promise(done=>{
                let finished=false;
                function finish(result){
                    if(finished)return;
                    finished=true;
                    clearTimeout(timer);
                    resolve(result);done();
                }
                const timer=setTimeout(()=>finish(null),5200);
                try {
                    const req=new Lampa.Reguest();
                    req.timeout(4500);
                    const url=Lampa.TMDB.api(path+'?api_key='+Lampa.TMDB.key()+'&language=ru-RU');
                    req.silent(url,finish,()=>finish(null));
                } catch(e){finish(null);}
            }));
            pump();
        });
    }
    let checking=null;
    function checkShows(){
        if(playing)return Promise.resolve();
        if(checking)return checking;
        if(child() || !pool || seriesMode()==='all')return Promise.resolve();
        const batch=[],threshold=scoreMin();
        const seen=new Set();
        for(const e of pool.rows[TV_ROW]){
            if(!valid(e,TV_ROW)||seen.has(e.id)||e.score<threshold)continue;
            seen.add(e.id);
            const state=showCache[e.id];
            if(!state||Date.now()-state.time>(state.ended?30:2)*day)batch.push(e.id);
            if(batch.length===16)break;
        }
        if(!batch.length)return Promise.resolve();

        let failures=0;
        function take(){
            if(playing || !batch.length || failures>=2 || child() || seriesMode()==='all')return;
            const num=batch.shift();
            return tmdb('tv/'+num).then(c=>{
                if(c&&c.id===num&&c.status)showCache[num]=showState(c);
                else failures++;
                return take();
            });
        }
        checking=Promise.all([take(),take()]).then(()=>{
            checking=null;
            Object.keys(showCache).forEach(n=>{if(Date.now()-showCache[n].time>30*day)delete showCache[n];});
            remember('lmx_series_v1',showCache);
        }).catch(()=>{checking=null;});
        return checking;
    }
    // Index the snapshot once. Monthly entries take precedence over the same title in the best movies row.
    let indexedPool,byTitle;
    function catalogIndex(){
        if(indexedPool!==pool){
            byTitle=new Map();
            pool.rows.forEach((row,i)=>row.forEach(c=>{
                const key=keyOf(i,c);
                if(!byTitle.has(key)&&valid(c,i))byTitle.set(key,c);
            }));
            indexedPool=pool;
        }
        return byTitle;
    }
    function preferences(){
        const blocked=new Set(list('ignored').map(e=>e.key));
        const seen=new Set(favorites('viewed').map(id));
        seen.forEach(key=>blocked.add(key));
        favorites('thrown').forEach(c=>blocked.add(id(c)));
        const books=favorites('book'),history=favorites('history');
        const marks=timelineIndex(),likes=new Set(favorites('like').concat(books).map(id));
        const recentHistory=history.slice(0,80);
        recentHistory.forEach(c=>{
            const link=Lampa.Timeline && Lampa.Timeline.link && Lampa.Timeline.link(c,1,1);
            const mark=marks.get(link?link.card:(isShow(c)?'tv_':'movie_')+c.id);
            if(mark && mark.percent>=95 && !isShow(c)){blocked.add(id(c));seen.add(id(c));}
        });
        const stopped=new Set(list('early').filter(x=>Date.now()-x.time<30*day).map(x=>x.key));
        const started=new Set(history.map(id));
        const saved=new Set(books.slice().reverse().filter(c=>!started.has(id(c))).slice(0,30).map(id));

        const first=new Map(list('sequels'));
        const taste=new Map(), people=new Map(), loved=new Map();
        recentHistory.forEach((c,n)=>{if(!stopped.has(id(c)))loved.set(id(c),1/(1+n/12));});
        likes.forEach(k=>loved.set(k,1));
        const add=(map,key,n)=>map.set(key,Math.min(1,(map.get(key)||0)+n));
        const lookup=pool&&catalogIndex();
        loved.forEach((w,key)=>{
            const c=lookup&&lookup.get(key);
            if(!c)return;
            c.genres.forEach(g=>add(taste,g,w));
            (c.actors||c.people||[]).concat(c.directors||[]).forEach(n=>add(people,n,w));
        });
        recentHistory.forEach(c=>{
            const key=id(c);
            if((lookup&&lookup.has(key))||!loved.has(key))return;
            const ids=genres(c);
            for(const g in genreMap)if(ids.includes(genreMap[g]))add(taste,g,loved.get(key));
        });
        const hour=new Date().getHours();
        const now=hour>=22||hour<6?['trl','hrr','crm']:hour<17?['fml','cmy','ani']:['drm','act','scf'];
        return {blocked,taste,people,stopped,saved,started,seen,first,now,series:seriesMode(),omit:list('genres'),countries:list('countries'),score:scoreMin()};
    }
    function match(e,p){return ranking.weight(e,p);}
    function learnSeries(parts){
        const sorted=parts.filter(c=>c&&c.id&&c.release_date).sort((a,b)=>a.release_date.localeCompare(b.release_date));
        if(sorted.length<2)return;
        const map=new Map(list('sequels'));
        sorted.slice(1).forEach(c=>map.set(c.id,'tmdb:movie:'+sorted[0].id));
        remember(personal('sequels'),Array.from(map).slice(-600));
    }
    function candidates(i,p) {
        const seen=new Set();
        return pool.rows[i].filter(e=>{
            if (!valid(e,i) || seen.has(e.id) || e.score<p.score ||
                p.blocked.has(keyOf(i,e)) || (i!==TV_ROW&&p.first.has(e.id)&&!p.seen.has(p.first.get(e.id))) || e.genres.some(g=>p.omit.includes(g)) ||
                (p.countries.length && (!Array.isArray(e.countries)||!e.countries.length||e.countries.some(k=>p.countries.includes(k)))) ||
                (i===TV_ROW && !showMatches(e,p.series)))return false;
            seen.add(e.id);
            return true;
        });
    }
    // Both movie rows share one viewing history. TV identifiers are independent.
    function drawBatch(i,occupied,p=preferences()) {
        const ledger='recent_v2_'+(i===TV_ROW?1:0);
        const storage=personal(ledger);
        const now=Date.now();
        const recent=list(ledger).filter(pair=>Array.isArray(pair)&&pair[1]>now-7*day);
        const avoid=new Map(recent);
        const choices=candidates(i,p).filter(c=>!occupied.has(c.id));
        const index=catalogIndex(),neighbors=[];
        occupied.forEach(n=>{
            const entry=index.get(keyOf(i,{id:n}));
            if(entry)neighbors.push(entry);
        });
        const batch=ranking.draw(choices,i,avoid,p,neighbors);
        if(batch.length) {
            batch.forEach(c=>{avoid.delete(c.id);avoid.set(c.id,now);});
            remember(storage,Array.from(avoid.entries()).slice(-1100));
        }
        return batch.map(e=>asCard(e,i));
    }
    function refreshRow(line,rows,index) {
        if(!line.items || !line.scroll || !document.body.contains(line.render(true)) || child()) return;
        updatePool();
        if(index===TV_ROW)checkShows();
        const previous=rows[index].results;
        const taken=new Set(previous.map(c=>c.id));
        if(index!==TV_ROW)rows[1-index].results.forEach(c=>taken.add(c.id));
        const next=drawBatch(index,taken);
        if(!next.length) return Lampa.Noty.show('Новых совпадений по вашим фильтрам пока нет');
        const old=line.items.slice();
        line.items.length=0;
        line.more=null;
        line.last=null;
        line.active=0;
        old.forEach(c=>{ if(c.destroy) c.destroy(); });
        line.scroll.clear();
        line.scroll.reset();
        line.data.results=rows[index].results=next;
        next.slice(0,line.view||7).forEach(item=>line.emit('createAndAppend',item));
        Lampa.Layer.visible(line.scroll.render(true));
        line.toggle();
    }
    function homeRows() {
        const rows=[],prefs=preferences();
        rowTitles.forEach((title,i)=>{
            const used=new Set(i===1?rows[0].results.map(c=>c.id):[]);
            rows.push({title,results:drawBatch(i,used,prefs),row_name:'lmx_picks_'+i,lmxPicks:true,total_pages:2,
                params:{more:{text:'Обновить'},emit:{
                    onlyMore(){refreshRow(this,rows,i);},
                    onActive(item,card){activeTitle(this,item,card);},
                    onDestroy(){clearTimeout(preload);},
                    onVisible(){
                        const root=this.render(true);
                        root.classList.add('lmx-picks');
                        const buttons=root.querySelectorAll('.items-line__more');
                        buttons.forEach((b,j)=>{if(j)b.remove();else b.textContent='↻  Обновить';});
                    },
                    onAppend(item,card){
                        const view=item.render(true).querySelector('.card__view');
                        if(!view||!card.lmx4k)return;
                        shortcuts(item,card,this,rows,i);
                        if(card.lmxFresh)view.appendChild(document.createElement('i')).className='iskra-new';
                        const tag=document.createElement('div');
                        tag.className='lmx-pick-label';
                        tag.textContent=card.title;
                        const badge=document.createElement('b');
                        badge.textContent='4K';
                        if(card.lmxRank && card.lmxRank<=3){
                            const medal=document.createElement('i');
                            medal.className='lmx-medal';
                            medal.style.background=['','#ffda7c','#dfebff','#f3ad7c'][card.lmxRank];
                            medal.textContent=card.lmxRank;
                            view.appendChild(medal);
                        }
                        const alt=card.cover.replace('/s640/','/s332/');
                        const poster=view.querySelector('img');
                        if(poster)poster.addEventListener('error',function retry(){
                            poster.removeEventListener('error',retry);
                            poster.src=alt;
                        });
                        tag.prepend(badge);
                        view.appendChild(tag);
                    }
                }}
            });
        });
        return rows.filter(r=>r.results.length);
    }
    function installHome() {
        if (!Lampa.Api || typeof Lampa.Api.main!=='function')return;
        const native=Lampa.Api.main;
        Lampa.Api.main=function(params,done,fail){
            if(!on('curated')||child()||!pool||!params||!['tmdb','cub'].includes(params.source||'tmdb'))
                return native.apply(this,arguments);
            updatePool();
            const display=()=>{
                let rows;
                try{rows=homeRows();}catch(e){
                    if(window.__lmxFaults)window.__lmxFaults.push('Главная · подборки');
                    return fail();
                }
                if(!rows.length){
                    if(params.params)params.params.empty={
                        title:'Нет совпадений в 4K',
                        descr:'Оценка TMDB от '+scoreMin()+'. Попробуйте изменить исключения или обновить список.',
                        buttons:[{title:'Фильтры ISKRA',onEnter:()=>Lampa.Settings.create(window.__lmxControlPanel?'lmx':'lmx_home',
                            {onBack:()=>Lampa.Activity.replace()})}]
                    };
                    else Lampa.Noty.show('Нет совпадений. Проверьте фильтры в настройках ISKRA');
                    return fail();
                }
                done(rows);
            };
            if(seriesMode()==='all')return display();
            const check=checkShows();
            const mode=seriesMode(),matches=e=>showMatches(e,mode);
            if(pool.rows[TV_ROW].some(matches))return display();
            Promise.race([check,new Promise(resolve=>setTimeout(resolve,3500))]).then(display);
        };
        updatePool();
    }

    function act(component,name,label,description,callback) {
        Lampa.SettingsApi.addParam({component,param:{name:'lmx_'+name,type:'static'},
            field:{name:label,description},onRender(item){item.on('hover:enter',callback);}});
    }
    function choose(title,items,select) {
        if (!items.length) return Lampa.Noty.show('Подходящих вариантов пока нет');
        const prev=Lampa.Controller.enabled().name;
        Lampa.Select.show({title,items,onSelect:item=>{ Lampa.Controller.toggle(prev); select(item); },
            onBack:()=>Lampa.Controller.toggle(prev)});
    }
    function keepBest(list,entry,i,score,count){
        if(list.length===count&&list[count-1].score>=score)return;
        let pos=list.length;
        while(pos>0&&list[pos-1].score<score)pos--;
        list.splice(pos,0,{entry,i,score});
        if(list.length>count)list.pop();
    }
    function suggestions(movieOnly,genres,limit,mode,count=12) {
        if (!pool||child()) return [];
        const list=[],prefs=preferences(),ids=prefs.started;
        for(let i=0;i<pool.rows.length;i++){
            if(mode==='binge' && i!==TV_ROW)continue;
            if(movieOnly && i===TV_ROW)continue;
            candidates(i,prefs).forEach(entry=>{
                if(mode==='best' && entry.score<8)return;
                if(genres && !entry.genres.some(g=>genres.includes(g)))return;
                if(limit && !(entry.minutes>0 && entry.minutes<=limit))return;
                const key=keyOf(i,entry);
                if(ids.has(key))return;
                ids.add(key);
                keepBest(list,entry,i,Math.random()+(mode==='taste'?match(entry,prefs)*2:0),count);
            });
        }
        return list.map(x=>asCard(x.entry,x.i));
    }
    function browse() {
        choose('Что посмотреть сегодня?',[
            {title:'Лёгкое и смешное',genres:['cmy','fml']},{title:'Захватывающее',genres:['act','trl','crm']},
            {title:'Фантастика и приключения',genres:['scf','fnt']},{title:'Романтика',genres:['rma']},
            {title:'Пощекотать нервы',genres:['hrr','trl']},{title:'Поломать голову',genres:['crm','scf','trl']},
            {title:'С семьёй',genres:['ani','fml']},{title:'Залипнуть в сериал',mode:'binge'},
            {title:'Только шедевры · 8+',mode:'best'},{title:'На мой вкус',mode:'taste'},{title:'Любой жанр'}
        ],mood=>choose('Сколько есть времени?',[
            {title:'До 45 минут',n:45},{title:'До полутора часов',n:90},{title:'До двух часов',n:120},{title:'Без ограничений'}
        ],time=>choose('Сегодня · 4K от '+scoreMin(),suggestions(false,mood.genres,time.n,mood.mode).map(card=>({
            card,title:$('<span>').text(card.title).html(),subtitle:(card.name?'Сериал · серия':'Фильм')+
                (card.lmxMinutes?' · '+card.lmxMinutes+' мин':'')+' · TMDB '+card.vote_average.toFixed(1)
        })),item=>Lampa.Router.call('full',item.card))));
    }
    function randomMovie(surprise){
        const one=suggestions(!surprise,null,null,surprise?'taste':'random',1)[0];
        if(one)Lampa.Router.call('full',one);
        else Lampa.Noty.show('Новых фильмов пока нет');
    }
    function refreshAll(){
        const current=Lampa.Activity.active();
        if(!current||current.component!=='main'||!on('curated')||child())return;
        updatePool();
        Lampa.Activity.replace();
    }
    function related(card,i){
        const anchor=pool.rows[i].find(e=>e.id===card.id);
        if(!anchor)return Lampa.Noty.show('Каталог обновился. Обновите ряд');
        const prefs=preferences(),seen=new Set([card.id]),items=[];
        (i===TV_ROW?[i]:[i,1-i]).forEach(n=>candidates(n,prefs).forEach(e=>{
            if(seen.has(e.id))return;
            seen.add(e.id);
            const score=ranking.similar(e,anchor);
            if(score>0)keepBest(items,e,n,score+e.score/10,12);
        }));
        choose('Похожие · 4K',items.map(({entry:e,i})=>({
            title:safeText(e.title),subtitle:'4K · TMDB '+e.score.toFixed(1)+' · '+e.date.slice(0,4),
            card:asCard(e,i)
        })),o=>Lampa.Router.call('full',clone(o.card)));
    }
    function shortcuts(item,card,line,rows,i){
        if(!Array.isArray(item.menu_list))return;
        // Extend Lampa's own long-press menu, keeping the native actions available.
        item.menu_list.unshift({title:'ISKRA',menu:()=>[
            {title:Lampa.Favorite.check(card).book?'Убрать из закладок':'В закладки',onSelect:()=>Lampa.Favorite.toggle('book',clone(card))},
            {title:'Хочу похожее',onSelect:()=>related(card,i)},
            {title:'Не интересно',onSelect:()=>{
                const hidden=list('ignored').filter(o=>o.key!==id(card));
                hidden.push({title:card.title,key:id(card)});
                remember(personal('ignored'),hidden);
                refreshRow(line,rows,i);
            }},
            {title:'Обновить ряд',onSelect:()=>refreshRow(line,rows,i)},
            {title:'Обновить всю главную',onSelect:refreshAll}
        ]});
    }
    function quickMenu(){
        if(child())return;
        const items=[{title:'Что посмотреть сегодня?',run:browse},{title:'Случайный фильм',run:()=>randomMovie(false)},{title:'Удиви меня',run:()=>randomMovie(true)},
            {title:'Статистика за месяц',run:statistics}];
        if(on('curated')&&Lampa.Activity.active().component==='main')items.push({title:'Обновить всю главную',run:refreshAll});
        if(on('continue'))items.unshift({title:'Продолжить просмотр',run:resume});
        choose('Выбрать на вечер',items,i=>i.run());
    }
    function resume(){
        const marks=timelineIndex();
        const entries=favorites('history').map(card=>({card,mark:progress(card,marks)})).filter(e=>e.mark);
        choose('Продолжить просмотр',entries.slice(0,24).map(e=>({
            title:$('<span>').text(e.card.title||e.card.name).html(),subtitle:e.mark.text,card:e.card
        })),item=>Lampa.Router.call('full',clone(item.card)));
    }
    function month(){
        const d=new Date();
        return d.getFullYear()+'-'+(d.getMonth()+1);
    }
    function counts(){
        const data=Lampa.Storage.get(personal('stats'),{});
        return data && data.month===month() ? data : {month:month(),seconds:0,films:[],shows:[]};
    }
    function statistics(){
        const data=counts(), minutes=Math.floor(data.seconds/60);
        choose('Этот месяц · встроенный плеер',[
            {title:'Фильмов · '+data.films.length},{title:'Сериалов · '+data.shows.length},
            {title:'Время просмотра · '+Math.floor(minutes/60)+' ч '+minutes%60+' мин'}
        ],()=>{});
    }
    function watchStats(){
        if(!Lampa.Player || !Lampa.PlayerVideo || !Lampa.Player.listener || !Lampa.PlayerVideo.listener)return;
        let session;
        function flush(){
            if(!session||session.delta<=0)return;
            if(session.key!==personal('stats')){session=null;return;}
            const data=counts();
            data.seconds+=session.delta;
            const bucket=session.tv?data.shows:data.films;
            if(session.played>=30 && !bucket.includes(session.id))bucket.push(session.id);
            Lampa.Storage.set(session.key,data);
            session.delta=0;
        }
        Lampa.Player.listener.follow('start',d=>{
            playing=true;clearTimeout(preload);
            flush();
            const card=d && d.card;
            session=card && card.id && !d.iptv && !d.youtube ? {id:id(card),key:personal('stats'),
                tv:isShow(card),played:0,delta:0,previous:null,notified:false} : null;
        });
        Lampa.PlayerVideo.listener.follow('timeupdate',e=>{
            if(!session || !Number.isFinite(e.current))return;
            const n=session.previous===null?0:e.current-session.previous;
            session.previous=e.current;
            if(n<=0 || n>3)return;
            session.played+=n;
            session.delta+=n;
            if(session.delta>=30)flush();
            if(session && session.tv && !session.notified && e.duration>120 && e.duration-e.current<=20 && on('next_hint')){
                const play=Lampa.PlayerPlaylist;
                if(play && play.canNext && play.canNext()){
                    session.notified=true;
                    Lampa.Noty.show('Доступна следующая серия · откройте плейлист плеера');
                }
            }
        });
        Lampa.Player.listener.follow('destroy',()=>{
            playing=false;
            flush();
            if(session&&session.key===personal('stats')&&session.played>=15){
                const early=list('early').filter(x=>x.key!==session.id&&Date.now()-x.time<30*day);
                if(session.played<180&&session.previous<180)early.push({key:session.id,time:Date.now()});
                remember(personal('early'),early.slice(-60));
            }
            session=null;
        });
        window.addEventListener('pagehide',flush);
    }
    function episodeNews(){
        if(!on('news') || !Lampa.TimeTable || !Lampa.TimeTable.recently || child())return;
        const key=personal('news'),seen=Lampa.Storage.get(key,[]);
        const fresh=[];
        Lampa.TimeTable.recently().forEach(e=>{
            if(!e.card||!e.episode||Date.now()-e.time>7*86400000)return;
            const tag=[id(e.card),e.episode.season_number,e.episode.episode_number].join(':');
            if(!seen.includes(tag)){fresh.push(e);seen.push(tag);}
        });
        if(fresh.length){
            Lampa.Storage.set(key,seen.slice(-180));
            const c=fresh[0].card;
            Lampa.Noty.show('Новые серии · '+$('<span>').text(c.name||c.title).html()+(fresh.length>1?' и ещё '+(fresh.length-1):''));
        }
    }
    function protectEpisodes(){
        if (!Lampa.Maker || !Lampa.Maker.map) return;
        const map=Lampa.Maker.map('Episode');
        ['Line','Small','Card','Mark'].forEach(name=>{
            const mod=map && map[name], method=name==='Mark'?'onViewed':'onCreate';
            if(!mod)return;
            const original=mod[method];
            mod[method]=function(){
                const result=original && original.apply(this,arguments);
                if(this.html && this.html.classList)this.html.classList.toggle('lmx-unseen',!(this.data.timeline && this.data.timeline.percent>=90));
                return result;
            };
        });
    }
    function diagnostics(){
        const active=Lampa.Controller.enabled().name;
        const first=pool && pool.rows[0][0];
        const ping=(title,run)=>{
            const at=Date.now();
            return run().catch(()=>null).then(v=>({title,subtitle:v?(Date.now()-at)+' мс':'Нет ответа'}));
        };
        const poster=()=>new Promise(resolve=>{
            if(!first)return resolve(null);
            const img=new Image();
            const t=setTimeout(()=>resolve(null),5000);
            img.onload=()=>{clearTimeout(t);resolve(true);};
            img.onerror=()=>{clearTimeout(t);resolve(null);};
            img.src=imageUrl(first,640);
        });
        const plugins=(Lampa.Plugins && Lampa.Plugins.get ? Lampa.Plugins.get() : []).filter(v=>v.status);
        const failures=window.__lmxFaults||[];
        const overlap=plugins.filter(v=>/\/(iskra(?:-lite|-ui|-catalog|-tools)?|lmx-(all|plus|ui|catalog|tools)|interface|proxymx|movie-card|cuboff|trash-filter|autoskip|fav-sort)\.js(?:[?#]|$)/i.test(v.url));
        const stats=[{title:'Lampa '+Lampa.Manifest.app_version+' · ISKRA 1.5.1'},
            {title:'Каталог 4K · '+(pool?pool.date:'нет данных')},
            {title:overlap.length>1?'Возможное дублирование модулей':'Повторных копий по имени не найдено',
                subtitle:overlap.map(v=>v.url.split(/[?#]/)[0].split('/').pop().replace(/[^a-z.-]/gi,'')).join(', ')},
            {title:'Ошибок модулей · '+failures.length,subtitle:failures.join(', ')},{title:'Ошибок сети за сеанс · '+networkErrors}];
        Lampa.Noty.show('Проверяю доступность сервисов…');
        Promise.all([ping('TMDB',()=>tmdb('configuration').then(v=>v&&v.images)),
            ping('Постеры',poster),ping('Каталог 4K',()=>window.fetch?fetchData(catalogUrl).then(validPool):Promise.resolve(null))])
            .then(results=>{if(Lampa.Controller.enabled().name===active)choose('Диагностика ISKRA',results.concat(stats),()=>{});});
    }
    let networkErrors=0;
    function settings() {
        const component = 'lmx_home';
        Lampa.SettingsApi.addComponent({
            component, name: 'ISKRA · Экран и подборки',
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8M5 14h8M5 11h5"/></svg>'
        });
        function field(key, label, description, initial, values) {
            const name = 'lmx_' + key;
            Lampa.SettingsApi.addParam({
                component: ['accent','score'].includes(key) && window.__lmxControlPanel?'lmx':component, param: {name, type: values ? 'select' : 'trigger', values, default: initial},
                field: {name: label, description},
                onChange(value) {
                    Lampa.Storage.set(name, value);
                    if(key==='series')checkShows();
                    applySettings();
                }
            });
        }
        field('accent','Акцентный цвет','Рамка выбора и детали интерфейса','white',
            {white:'Белый',mint:'Мятный',ice:'Голубой',amber:'Янтарный',lilac:'Сиреневый',rose:'Коралловый'});
        field('curated','Главная 4K','Три подборки. Изменения фильтров видны при обновлении главной',true);
        field('score','Минимальная оценка TMDB','От 2 000 голосов IMDb','7',{'7':'7+','7.5':'7,5+','8':'8+','8.5':'8,5+','9':'9+'});
        field('series','Сериалы','Проверка по данным TMDB. При строгом отборе ряд может быть короче','all',{all:'Все',ended:'Только завершённые',complete:'Последний сезон вышел целиком'});
        act(component,'blocks','Исключения','Жанры, страны и скрытые названия',chooseBlocks);
        field('spoilers','Антиспойлер','Скрывать кадры и описания незавершённых серий',true);
        field('news','Уведомления','Новые серии и появление фильмов из закладок в подборках 4K',true);
        act(component,'health','Диагностика','Доступность сервисов, задержки и конфликты',diagnostics);
    }

    let calendarButton;
    function applySettings() {
        const colors={white:'#ffffff',mint:'#8ce8ce',ice:'#8dcaff',amber:'#ffd089',lilac:'#d0b1ff',rose:'#ff9993'};
        const body=document.body;
        body.style.setProperty('--lmx-accent',colors[get('accent','white')]||colors.white);
        body.classList.add('lmx-home','lmx-lite');
        body.classList.toggle('lmx-safe',on('spoilers'));
        body.classList.toggle('lmx-no-quality', !on('quality'));
        if (calendarButton) calendarButton.toggleClass('hide', !on('calendar'));
        if(window.__lmxControlPanel && Lampa.SettingsApi.getParam){
            const menu=Lampa.SettingsApi.getParam('lmx');
            const order=['lmx_accent','lmx_score','lmx_section_lmx_home','lmx_player','lmx_advanced','lmx_version'];
            if(menu)menu.sort((a,b)=>order.indexOf(a.param.name)-order.indexOf(b.param.name));
        }
    }

    function styles() {
        const style = document.createElement('style');
        style.id = 'lmx-home-style';
        style.textContent = `
        .lmx-home .head .open--settings,
        .lmx-home .head .open--profile,
        .lmx-home .head .notice--icon,
        .lmx-home .head .open--notice,
        .lmx-home .head .open--notifications,
        .lmx-home .head .head__time > :not(.head__time-now) {display:none!important}
        .lmx-home .new-interface .card.card--wide.focus .card__view {outline:none}
        .lmx-home .new-interface .card.card--wide.focus .card__view::after {border-color:var(--lmx-accent)}
        .lmx-home .new-interface .card.card--wide .card__vote {top:.5em; right:.5em;bottom:auto;z-index:3}
        .lmx-home .new-interface .card.card--wide .card__icons {left:.4em;top:.4em;}
        .lmx-home .new-interface .card.card--wide .card__view .lmx-progress strong {
            display:block; font-size:1.04em; max-width:100%; overflow:hidden;
            text-overflow:ellipsis; white-space:nowrap; margin-bottom:.2em;
        }
        .lmx-home .applecation .full-start__button.focus,
        .lmx-home .applecation__description-wrapper.focus {outline-color:var(--lmx-accent)}
        .lmx-home .new-interface .full-start__background {
            object-fit:cover; object-position:70% 35%; width:100%; left:0; height:calc(100% + 6em);
            mask-image:none;-webkit-mask-image:none;pointer-events:none;
        }
        .lmx-home .new-interface .full-start__background.loaded {opacity:.9;animation:none!important}
        .lmx-home .new-interface {isolation:isolate}
        .lmx-home .new-interface::before {
            content:""; position:absolute; inset:-6em 0 0; pointer-events:none; z-index:-2; background:#0b111c;
        }
        .lmx-home .new-interface::after {
            content:""; position:absolute; top:-6em;left:0;right:0;bottom:0;pointer-events:none;z-index:-1;
            background:linear-gradient(0deg,#080e18 1%,rgba(8,14,24,.7) 31%,transparent 62%),
                linear-gradient(90deg,rgba(6,11,19,.93),rgba(6,11,19,.72) 39%,rgba(6,11,19,.05) 81%);
        }
        .lmx-home .new-interface.iskra-bright::after, .lmx-home .applecation.iskra-bright .applecation__overlay {
            background:linear-gradient(0deg,#080e18,transparent 58%),linear-gradient(90deg,rgba(6,11,19,.97),rgba(6,11,19,.84) 45%,transparent 86%);
        }
        .iskra-facts {font-size:2.26vh;line-height:1.28;margin-top:.85vh;max-width:65vw;
            color:#e4e6ed;white-space:pre-line;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
        .applecation .iskra-facts {margin-bottom:1vh;max-width:55vw}
        .iskra-facts:empty {display:none}
        .iskra-facts::first-line {color:#fff}
        .lmx-home .empty__descr.iskra-error {line-height:1.45;max-width:37em;margin-inline:auto}
        .lmx-home .new-interface-info__details {font-variant-numeric:tabular-nums}
        .iskra-full .head:not(:has(.focus)) .head__actions {opacity:0;transition:opacity .15s}
        .iskra-full .head:hover .head__actions {opacity:1}
        .lmx-safe .lmx-unseen .full-episode__img img,.lmx-safe .lmx-unseen .season-episode__img img {filter:blur(.85em);opacity:.45}
        .lmx-safe .lmx-unseen .full-episode__overview,.lmx-safe .lmx-unseen .full-episode__name,
        .lmx-safe .lmx-unseen .season-episode__title,.lmx-safe .lmx-unseen .season-episode__info {filter:blur(.36em);opacity:.38}
        .lmx-safe.lmx-lite .lmx-unseen :is(.full-episode__img img,.season-episode__img img,.full-episode__overview,.full-episode__name,.season-episode__title,.season-episode__info){visibility:hidden}
        .lmx-home .lmx-picks .card__view {isolation:isolate}
        .iskra-new {position:absolute;z-index:3;top:.95em;left:2.8em;width:.55em;height:.55em;border-radius:50%;background:var(--lmx-accent);box-shadow:0 0 0 .11em #17171c}
        .lmx-home .lmx-picks .card.focus .card__view {border-radius:.7em}
        .lmx-picks .card__img {border-radius:.7em}
        .lmx-home .lmx-picks .card.card--wide.focus .card__view::after {z-index:4;pointer-events:none}

        .lmx-picks .lmx-pick-label{border-radius:0 0 .7em .7em}
        .lmx-home .lmx-picks .items-line__head {display:flex;align-items:center}
        .lmx-home .lmx-picks .card--wide .card__promo {display:none}
        .lmx-picks .items-line__more {display:block;cursor:pointer;color:var(--lmx-accent);margin-left:auto;font-size:1em;padding:.35em .8em;border:1px solid rgba(255,255,255,.25);border-radius:1.5em;background:rgba(9,15,25,.75)}
        .lmx-picks .items-line__more.focus {background:var(--lmx-accent);color:#08171d}
        .lmx-pick-label {position:absolute;bottom:0;left:0;right:0;padding:2.5em .7em .7em;background:linear-gradient(transparent,rgba(5,9,16,.94));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:1em;font-weight:600;pointer-events:none}
        .lmx-pick-label b {display:inline-block;margin-right:.55em;padding:.1em .3em;background:var(--lmx-accent);color:#101522;border-radius:.28em;font-size:.87em}
        .lmx-progress {position:absolute; left:0; right:0; bottom:0; padding:2em .8em .65em; color:white;
            background:linear-gradient(transparent,rgba(5,9,16,.78) 44%,rgba(5,9,16,.96)); pointer-events:none; z-index:2;
            border-radius:0 0 .55em .55em; font-weight:600; font-variant-numeric:tabular-nums}
        .lmx-progress__text {font-size:.84em; text-shadow:0 1px 3px #000}
        .lmx-progress__track {background:rgba(255,255,255,.33);height:.22em;margin-top:.42em;border-radius:1em}
        .lmx-progress__track i {display:block;height:100%;background:var(--lmx-accent);border-radius:1em}
        .lmx-quality {display:flex; flex-wrap:wrap; align-items:center; gap:.45em; margin:.4em 0; font-size:.86em}
        .lmx-quality span {border:1px solid currentColor; border-radius:.36em; padding:.12em .43em;
             font-weight:700; color:var(--lmx-accent); background:rgba(7,12,22,.55)}
        .lmx-no-quality .lmx-quality {display:none}
        .lmx-lite .new-interface .full-start__background,
        .lmx-lite .applecation *, .no--animation .new-interface .full-start__background,
        .lmx-lite .new-interface .card__view {animation:none!important; transition:none!important}
        .lmx-lite .applecation *, .lmx-lite .new-interface .card__view {
            box-shadow:none!important; backdrop-filter:none!important; will-change:auto!important;
        }
        .lmx-medal {position:absolute;top:.52em;left:.62em;color:#151c23;border-radius:50%;border:2px solid #fff9;font-style:normal;text-align:center;line-height:1.55em;width:1.55em;font-weight:800;box-shadow:0 .13em .35em #0005}
        .lmx-detail {color:var(--lmx-accent);font-size:.96em;line-height:1.38;margin:.3em 0;max-width:38em}
        .lmx-detail:empty {display:none}
        .lmx-tmdb {display:flex;align-items:center;gap:.45em}
        .lmx-tmdb b {font-weight:600;letter-spacing:.04em;font-size:.81em}
        `;
        document.head.appendChild(style);
    }

    function favorites(type) {
        if (!Lampa.Favorite || !Lampa.Favorite.get) return [];
        const list = Lampa.Favorite.get({type});
        return Array.isArray(list) ? list.filter(c => c && c.id && !c.adult) : [];
    }
    function isShow(card) {
        return card.media_type === 'tv' || !!(card.original_name || card.first_air_date || card.number_of_seasons);
    }
    function id(card) {
        const source = card.source === 'cub' ? 'tmdb' : card.source || 'tmdb';
        return source + ':' + (isShow(card) ? 'tv' : 'movie') + ':' + card.id;
    }
    function clone(card) {
        // Параметры рендера меняются внутри Lampa. Не записываем их в закладки.
        return Object.assign({}, card, {params: {}});
    }
    function genres(card) {
        const list = card.genre_ids || card.genres || [];
        return Array.isArray(list) ? list.map(g => Number(g && g.id || g)).filter(Number.isFinite) : [];
    }
    function recommendations() {
        if (!on('suggest')) return;
        const history = favorites('history');
        if (!history.length) return;
        const weights = new Map();
        history.slice(0,40).forEach((card, index) => {
            genres(card).forEach(g => weights.set(g, (weights.get(g) || 0) + 1 / (1 + index / 8)));
        });
        if (!weights.size) return;
        const excluded = new Set(history.concat(favorites('viewed'), favorites('thrown')).map(id));
        const pool = favorites('book').concat(favorites('like'), favorites('wath'), favorites('scheduled'), favorites('look'));
        const results = [];
        pool.forEach(card => {
            const key = id(card);
            if (excluded.has(key)) return;
            const score = genres(card).reduce((n,g) => n + (weights.get(g) || 0), 0);
            if (!score) return;
            results.push({card, score});
            excluded.add(key);
        });
        if (!results.length) return;
        results.sort((a,b) => b.score - a.score || (b.card.vote_average || 0) - (a.card.vote_average || 0));
        return done => done({title:'Для вас · из закладок', results:results.slice(0,16).map(entry => clone(entry.card))});
    }

    let cachedTimeline;
    function invalidateTimeline() {
        cachedTimeline = null;
    }
    function timelineIndex() {
        const index = new Map();
        if (!Lampa.Timeline || !Lampa.Timeline.filename) return index;
        const filename = Lampa.Timeline.filename();
        if (cachedTimeline && cachedTimeline.filename === filename) return cachedTimeline.index;
        const times = Lampa.Storage.get(filename, {}) || {};
        const episodes=new Map();
        Object.keys(times).forEach(hash => {
            const mark = times[hash];
            if (!mark || !mark.card) return;
            if(mark.season>0&&mark.episode>0){
                let progress=episodes.get(mark.card);
                if(!progress)episodes.set(mark.card,progress=new Map());
                const key=mark.season+':'+mark.episode;
                const pct=Number(mark.percent)||0;
                progress.set(key,Math.max(progress.get(key)||0,pct>=95?100:pct));
            }
            const previous = index.get(mark.card);
            if (!previous || Number(mark.updated || 0) >= Number(previous.updated || 0)) index.set(mark.card, mark);
        });
        index.episodes=new Map();
        episodes.forEach((progress,card)=>{
            let total=0;
            progress.forEach(n=>total+=n);
            index.episodes.set(card,total);
        });
        if (Lampa.Timeline.listener && Lampa.Timeline.listener.follow) cachedTimeline = {filename,index};
        return index;
    }
    function progress(card, index) {
        const link = Lampa.Timeline && Lampa.Timeline.link && Lampa.Timeline.link(card, 1, 1);
        const key = link ? link.card : id(card).replace(/^tmdb:/,'').replace(/:/g,'_').toLowerCase();
        let mark = index.get(key);
        if (!mark && card.original_title && !isShow(card) && Lampa.Timeline && Lampa.Timeline.watched) {
            mark = Lampa.Timeline.watched(card,true);
        }
        if (!mark) return;
        const pct = Math.round(Number(mark.percent || (mark.time / mark.duration * 100)));
        if (!(pct > 0 && pct < 95)) return;
        const minutes = Math.ceil((mark.duration - mark.time) / 60);
        let text = minutes > 0 && Number(mark.time) > 0 ? 'Осталось ' + minutes + ' мин' : pct + '%';
        if (mark.episode) text = 'С' + mark.season + ' · Э' + mark.episode + '   ' + text;
        return {pct, text};
    }
    function continueMovies() {
        if (!on('continue') || !Lampa.Timeline) return;
        const skip = new Set(favorites('viewed').concat(favorites('thrown')).map(id));
        const marks = timelineIndex();
        const results = [];
        for (const card of favorites('history')) {
            if (isShow(card) || skip.has(id(card)) || !progress(card,marks)) continue;
            skip.add(id(card));
            results.push(clone(card));
            if (results.length === 16) break;
        }
        if (results.length) return done => done({title:'Продолжить просмотр · фильмы',results});
    }
    function attachProgress() {
        const state = new WeakMap();
        const listener = Lampa.Timeline && Lampa.Timeline.listener;
        if (listener && listener.follow) {
            listener.follow('read', invalidateTimeline);
            listener.follow('update', invalidateTimeline);
        }
        Lampa.Listener.follow('line', e => {
            if (!on('continue') || !e.line || !e.data || !['lmx_continue','continue_watch'].includes(e.data.row_name)) return;
            if (e.type === 'destroy') return state.delete(e.line);
            if (!Array.isArray(e.items) || !e.items.length) return;
            let info = state.get(e.line);
            const marks = timelineIndex();
            if (!info || info.marks !== marks) {
                info = {marks, count:0};
                state.set(e.line,info);
            }
            e.items.slice(info.count).forEach(item => {
                if (!item || !item.data || !item.render) return;
                const view = item.render(true).querySelector('.card__view');
                if (!view) return;
                const old = view.querySelector('.lmx-progress');
                if (old) old.remove();
                const mark = progress(item.data, info.marks);
                if (!mark) return;
                const el = document.createElement('div');
                el.className = 'lmx-progress';
                el.innerHTML = '<strong></strong><div class="lmx-progress__text"></div><div class="lmx-progress__track"><i></i></div>';
                el.firstChild.textContent = item.data.title || item.data.name || '';
                el.children[1].textContent = mark.text;
                el.querySelector('i').style.width = mark.pct + '%';
                view.appendChild(el);
            });
            info.count = e.items.length;
        });
    }

    function calendar() {
        const table = Lampa.TimeTable;
        if (!table || !table.lately || !table.recently) return Lampa.Noty.show('Расписание недоступно в этой версии Lampa');
        const entries = table.lately().concat(table.recently());
        const today = new Date();
        today.setHours(0,0,0,0);
        const seen = new Set();
        const items = [];
        entries.forEach(entry => {
            const card = entry.card, ep = entry.episode;
            if (!card || !ep || !ep.air_date || !Number.isFinite(entry.time)) return;
            const key = [id(card),ep.season_number,ep.episode_number].join(':');
            if (seen.has(key)) return;
            seen.add(key);
            const date = new Date(entry.time);
            const label = date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',weekday:'short'});
            const name = $('<span>').text(card.name || card.title || '').html();
            const future = entry.time >= today.getTime();
            items.push({title:name,subtitle:label + ' · Сезон ' + Number(ep.season_number) + ' · Серия ' + Number(ep.episode_number),
                card, future, time:entry.time});
        });
        if (!items.length) return Lampa.Noty.show('Пока нет дат. Добавьте сериалы в закладки и дождитесь обновления расписания');
        items.sort((a,b) => a.future === b.future ? (a.future ? a.time-b.time : b.time-a.time) : Number(b.future)-Number(a.future));
        const previous = Lampa.Controller.enabled().name;
        Lampa.Select.show({title:'Календарь · ближайшие и недавно вышедшие серии', items,
            onSelect: item => Lampa.Router.call('full', clone(item.card)),
            onBack: () => Lampa.Controller.toggle(previous)});
    }
    // Сведения о текущем источнике, без вывода формата из названия фильма.
    function formats(info) {
        const labels = [];
        const width = Number(info.width), height = Number(info.height);
        if (width >= 7680 || height >= 4320) labels.push('8K');
        else if (width >= 3840 || height >= 2160) labels.push('4K');
        else if (width >= 1920 || height >= 1080) labels.push('Full HD');
        else if (width >= 1280 || height >= 720) labels.push('HD');
        const range = String(info.dynamic_range || info.hdr_format || info.hdr || '').toLowerCase();
        if (info.dolby_vision === true || /dolby vision|^dv$|dovi/.test(range)) labels.push('Dolby Vision');
        else if (/hdr10\+/.test(range)) labels.push('HDR10+');
        else if (/hdr10|smpte2084/.test(range)) labels.push('HDR10');
        else if (range === 'hlg') labels.push('HLG');
        else if (info.hdr === true || range === 'hdr') labels.push('HDR');
        if (info.atmos === true || /\batmos\b/i.test(info.audio_format || info.audio_codec || '')) labels.push('Dolby Atmos');
        if(info.ru)labels.push('Русская дорожка');
        return labels;
    }
    function badges(root, info) {
        if (!root || !root.length) return;
        const labels = formats(info);
        const old = root.children('.lmx-quality');
        if (old.length && old.attr('data-labels') === labels.join('|')) return;
        old.remove();
        if (!labels.length || !on('quality')) return;
        const box = $('<div class="lmx-quality">').attr('data-labels', labels.join('|'));
        labels.forEach(label => box.append($('<span>').text(label)));
        root.append(box);
    }
    function metadata(data) {
        const info = Object.assign({}, data && (data.media_info || data.video_info));
        const probe = data && data.ffprobe;
        const ru=t=>t&&/^(ru|rus|russian|русский)$/i.test(t.language||t.lang||t.tags&&t.tags.language||'');
        if(Array.isArray(data&&data.audio_tracks)&&data.audio_tracks.some(ru))info.ru=true;
        const streams = Array.isArray(probe) ? probe : probe && probe.streams;
        if (!Array.isArray(streams)) return info;
        if(streams.some(s=>s&&s.codec_type==='audio'&&ru(s)))info.ru=true;
        const video = streams.find(s => s && s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
        if (video) {
            info.width = video.width || info.width;
            info.height = video.height || info.height;
            if (/^(dvhe|dvh1|dvav|dva1)$/i.test(video.codec_tag_string) ||
                (Array.isArray(video.side_data_list) && video.side_data_list.some(d=>d && /dovi/i.test(d.side_data_type)))) info.dolby_vision = true;
            else if (video.color_transfer === 'smpte2084') info.hdr = true;
            else if (video.color_transfer === 'arib-std-b67') info.dynamic_range = 'hlg';
        }
        if (streams.some(s => s && s.codec_type === 'audio' &&
            /(^|[^a-z])atmos([^a-z]|$)/i.test([s.profile,s.codec_name,s.codec_long_name].join(' ')))) info.atmos = true;
        return info;
    }
    // Shared by the selected title on the home screen and the full card.
    function voteWord(n){
        if(n%100>=11&&n%100<=14)return 'голосов';
        return n%10===1?'голос':n%10>=2&&n%10<=4?'голоса':'голосов';
    }
    function facts(movie,credits){
        const tv=isShow(movie),extra=[],people=[];
        const entry=pool&&catalogIndex().get(id(movie));
        const names=list=>Array.isArray(list)?list.filter(Boolean).map(e=>e.name).filter(Boolean):[];
        const cast=names(credits&&credits.cast);
        const fallback=movie.credits;
        if(!cast.length&&fallback)cast.push(...names(fallback.cast).slice(0,3));
        const directors=names(credits&&Array.isArray(credits.crew)&&credits.crew.filter(c=>c.job==='Director'));
        const other=!directors.length&&fallback&&Array.isArray(fallback.crew)&&fallback.crew.find(c=>c&&c.job==='Director');
        const director=directors[0]||other&&other.name||entry&&entry.directors&&entry.directors[0];
        if(director)people.push('Режиссёр '+director);
        const actors=(cast.length?cast:entry&&entry.actors||[]).filter(n=>n!==director);
        if(actors.length)people.push('В ролях '+actors.slice(0,2).join(', '));
        const count=n=>Number(n).toLocaleString('ru-RU');
        if(movie.vote_count>0)extra.push('TMDB · '+count(movie.vote_count)+' '+voteWord(movie.vote_count));
        if(entry&&entry.votes)extra.push('IMDb · '+count(entry.votes)+' '+voteWord(entry.votes));
        const provider=entry&&entry.providers&&entry.providers[0];
        if(provider)extra.unshift('4K в США на '+provider);
        else if(tv&&names(movie.networks).length)extra.unshift(names(movie.networks)[0]);
        if(typeof movie.awards==='string'&&movie.awards!=='N/A')extra.push(movie.awards);
        return [people.join(' · '),extra.join(' · ')].filter(Boolean);
    }
    function seriesProgress(movie){
        if(!movie.number_of_episodes||!Lampa.Timeline||!Lampa.Timeline.filename)return 0;
        const key=Lampa.Timeline.link&&Lampa.Timeline.link(movie,1,1);
        const target=key?key.card:'tv_'+movie.id;
        const episodes=timelineIndex().episodes;
        const total=episodes&&episodes.get(target)||0;
        return Math.min(100,Math.round(total/movie.number_of_episodes));
    }
    function extraDetails(movie){
        const labels=[];
        if(isShow(movie)){
            const state={Ended:'Завершён',Canceled:'Отменён','Returning Series':'Продолжается','In Production':'В производстве',Planned:'Запланирован'};
            if(state[movie.status])labels.push(state[movie.status]);
            if(movie.status&&movie.id)showCache[movie.id]=showState(movie);
            const pct=seriesProgress(movie);
            if(pct)labels.push('Просмотрено '+pct+'%');
            if(showState(movie).complete)labels.push('Сезон целиком');
            const next=movie.next_episode_to_air;
            if(next&&next.air_date){
                const d=new Date(next.air_date+'T00:00:00Z'),now=new Date();
                const n=Math.round((d-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/day);
                if(n>=0)labels.push('Серия '+next.episode_number+' · '+(n===0?'сегодня':n===1?'завтра':'через '+n+' дн.'));
            }
        }else{
            if(movie.runtime>0){
                const end=new Date(Date.now()+movie.runtime*60000);
                labels.push('До '+('0'+end.getHours()).slice(-2)+':'+('0'+end.getMinutes()).slice(-2));
            }
            const words=movie.keywords && (movie.keywords.keywords||movie.keywords.results)||[];
            if(Array.isArray(words)){
                if(words.some(k=>k && /after credits (scene|stinger)|post[- ]credits scene/i.test(k.name)))labels.push('Сцена после титров');
                if(words.some(k=>k && /during credits (scene|stinger)|mid[- ]credits scene/i.test(k.name)))labels.push('Сцена в титрах');
            }
        }
        return labels;
    }
    function enrichFull(e){
        const data=e.data,movie=data && data.movie;
        if(!movie||child()||movie.adult)return;
        if(e.type==='start'){
            if(!Array.isArray(movie.production_companies))movie.production_companies=[];
            if(!Array.isArray(movie.genres))movie.genres=[];
            const collection=data.collection;
            if(collection && Array.isArray(collection.parts)){
                learnSeries(collection.parts);
                collection.results=collection.parts.slice().filter(c=>c&&!c.adult).sort((a,b)=>
                    (a.release_date||'9999').localeCompare(b.release_date||'9999'));
            }
            ['simular','recomend'].forEach(k=>{
                if(data[k]&&Array.isArray(data[k].results))
                    data[k].results=data[k].results.filter(c=>c&&!c.adult&&c.vote_average>=scoreMin());
            });
            return;
        }
        if(e.type!=='complite'||!e.object||!e.object.activity)return;
        const root=e.object.activity.render();
        const main=root.find('.applecation__content-wrapper').first();
        const wrap=main.length?main:root.find('.full-start-new__right,.full-start__right').first();
        if(!wrap.length||wrap.find('.lmx-detail').length)return;
        const rate=root.find('.applecation__ratings');
        if(rate.length && movie.vote_average>0 && !rate.find('.lmx-tmdb').length)
            rate.prepend($('<div class="lmx-tmdb"><b>TMDB</b><div></div></div>').find('div').text(Number(movie.vote_average).toFixed(1)).end());
        const details=facts(movie,data.persons||data.credits||movie.credits);
        const desc=wrap.find('.applecation__description-wrapper').first();
        if(desc.length&&details.length){
            desc.before($('<div class="iskra-facts">').text(details.join('\n')));
            desc.find('.applecation__description').css('-webkit-line-clamp',details.length===2?'3':'4');
        }
        const labels=extraDetails(movie);
        const row=wrap.find('.applecation__info').first();
        if(row.length && labels.length)row.append($('<span class="lmx-detail">').text(' · '+labels.join(' · ')));
        else wrap.append($('<div class="lmx-detail">').text(labels.join(' · ')));
        const actions=root.find('.full-start-new__buttons,.full-start__buttons').first();
        if(!actions.length || !movie.id || movie.source && !['tmdb','cub'].includes(movie.source))return;
        const entry={key:id(movie),title:movie.title||movie.name||String(movie.id)};
        const hide=$('<div class="full-start__button selector lmx-ignore"><b style="font-size:.84em;font-weight:600;white-space:nowrap"></b></div>');
        const restore=()=>list('ignored').some(x=>x.key===entry.key);
        const sync=()=>hide.find('b').text(restore()?'Вернуть в подборки':'Не интересно');
        sync();
        hide.on('hover:enter',()=>{
            const blocked=restore(),items=list('ignored').filter(x=>x.key!==entry.key);
            if(!blocked)items.push(entry);
            remember(personal('ignored'),items);
            sync();
            Lampa.Noty.show(blocked?'Вернётся при обновлении':'Скрыто из следующих подборок');
        });
        actions.append(hide);
        if(Lampa.Controller.collectionAppend)Lampa.Controller.collectionAppend(hide);
    }

    function releaseNews(){
        if(!pool || !on('news') || child() || !on('curated'))return;
        const in4k=new Set();
        [0,1].forEach(i=>pool.rows[i].forEach(e=>{if(valid(e,i))in4k.add(e.id);}));
        const previous=Lampa.Storage.get(personal('watch4k'),null);
        const found=[],current={};
        favorites('book').concat(favorites('wath'),favorites('scheduled')).forEach(c=>{
            if(isShow(c)||current[c.id]!==undefined)return;
            current[c.id]=in4k.has(c.id);
            if(current[c.id]&&previous&&previous[c.id]===false)found.push(c);
        });
        remember(personal('watch4k'),current);
        if(found.length)Lampa.Noty.show('В подборках 4K · '+safeText(found[0].title)+(found.length>1?' и ещё '+(found.length-1):''));
    }
    let preload;
    function activeTitle(line,item,c){
        clearTimeout(preload);
        if(!c||!c.lmx4k)return;
        const el=item.render(true);
        const here=()=>!document.hidden && document.body.contains(el) && el.classList.contains('focus') &&
            Lampa.Controller.own(line) && !child();
        const index=line.data.results.findIndex(entry=>entry.id===c.id);
        if(index<0)return;
        if(!(navigator.connection && navigator.connection.saveData))preload=setTimeout(()=>{
            if(playing||!here())return;
            const list=line.data.results;
            [list[index+1],list[index-1]||list[index+2]].filter(Boolean).forEach(entry=>{
                const img=new Image();
                img.decoding='async';img.fetchPriority='low';img.src=entry.cover;
            });
        },350);
    }
    function quality() {
        Lampa.Listener.follow('full', e => {
            if (e.type !== 'complite' || !e.data || !e.data.movie || !e.object || !e.object.activity) return;
            const root = e.object.activity.render();
            const activity=Lampa.Activity.active();
            const picked=activity && activity.card;
            if(picked && picked.lmx4k && picked.id===e.data.movie.id && on('quality')) {
                const details=root.find('.applecation__info').first();
                if(details.length && !details.find('.lmx-release').length)
                    details.append($('<span class="lmx-release">').text(' · Есть в 4K'));
            }
            const render = root.find('.applecation__content-wrapper,.full-start-new__details').first();
            badges(render, metadata(e.data.movie));
        });
        if (!Lampa.Player || !Lampa.Player.listener || !Lampa.PlayerVideo || !Lampa.PlayerVideo.listener) return;
        let active;
        function paint() {
            if (active) badges($('.player-info__body').last(), active);
        }
        Lampa.Player.listener.follow('start', data => {
            active = metadata(data);
            paint();
        });
        Lampa.Player.listener.follow('ready',paint);
        Lampa.PlayerVideo.listener.follow('videosize', data => {
            if (!active || !data.width || !data.height) return;
            if (active.width === data.width && active.height === data.height) return;
            active.width = data.width;
            active.height = data.height;
            paint();
        });
        Lampa.Listener.follow('adaptive_subs', e => {
            if (!active || !e || !/ffprobe|hls|ffp/i.test(e.source || '')) return;
            active.dynamic_range = e.kind;
            paint();
        });
        Lampa.Player.listener.follow('destroy', () => {
            active = null;
            $('.player-info__body .lmx-quality').remove();
        });
    }

    function updateHomeTitle(activity) {
        if(activity && activity.component==='main' && Lampa.Head && Lampa.Head.title){
            Lampa.Head.title('ISKRA');
        }
    }

    function installMenu() {
        if(!Lampa.Menu || !Lampa.Menu.addButton)return;
        const add=(icon,title,action,className)=>{
            const button=Lampa.Menu.addButton(icon,title,()=>{
                if(Lampa.Controller.enabled().name==='menu')Lampa.Controller.toggle('content');
                action();
            });
            return button.addClass(className);
        };
        calendarButton=add('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M4 10h16M8 14h2M14 14h2M8 17h2"/></svg>','Календарь серий',calendar,'lmx-calendar');
        calendarButton.toggleClass('hide',!on('calendar'));
        if(!child()){
            add('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M10 3l2.4 6.6L19 12l-6.6 2.4L10 21l-2.4-6.6L1 12l6.6-2.4zM19 1v6m-3-3h6"/></svg>','Выбрать на вечер',quickMenu,'lmx-evening');
        }
        if(Lampa.Notice && Lampa.Notice.open){
            add('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>','Уведомления',()=>Lampa.Notice.open(),'lmx-menu-notice');
        }
        if(Lampa.Account && Lampa.Account.Profile && Lampa.Account.Profile.select){
            add('<svg><use xlink:href="#sprite-person"></use></svg>','Профиль',()=>Lampa.Account.Profile.select(()=>Lampa.Controller.toggle('content')),'lmx-menu-profile');
        }
    }

    function start() {
        if (!Lampa.SettingsApi || !Lampa.Storage) return;
        settings();
        installHome();
        styles();
        applySettings();
        installMenu();
        updateHomeTitle(Lampa.Activity.active());
        Lampa.Listener.follow('request_error',e=>{if(e.exception!=='abort')networkErrors++;});
        watchStats();
        protectEpisodes();
        if(Lampa.TimeTable)setTimeout(episodeNews,12000);
        Lampa.Listener.follow('activity',e=>{
            if(!e.object || !['start','archive'].includes(e.type))return;
            updateHomeTitle(e.object);
            if(e.type!=='start')return;
            document.body.classList.toggle('iskra-full',e.object.component==='full');
            if(e.object.component==='main')episodeNews();
        });
        Lampa.Listener.follow('lmx_title_info',e=>{
            e.extra=extraDetails(e.movie);
            e.facts=facts(e.movie,e.movie.credits);
            e.formats=on('quality')?formats(metadata(e.movie)):[];
        });
        Lampa.Listener.follow('full',enrichFull);
        attachProgress();
        quality();
        if (Lampa.ContentRows && Lampa.ContentRows.add) {
            Lampa.ContentRows.add({name:'lmx_continue',title:'Продолжить просмотр · фильмы',index:0,screen:'main',call:continueMovies});
            Lampa.ContentRows.add({name:'lmx_for_you',title:'Для вас · из закладок',index:2,screen:'main',call:recommendations});
        }
    }
    if (window.appready) start();
    else Lampa.Listener.follow('app',e=>{ if(e.type==='ready') start(); });
})();
