// LAMPA_CORE must contain public/ and dest/app.js, built from yumata/lampa-source.
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const core=process.env.LAMPA_CORE
const app='https://lmx.invalid/'
const extraState=()=>[window.track_remember_plugin,window.__skipIntroLoaded,window.adaptive_subs_plugin,window.who_watching_ready,window.fav_sort_plugin,window.traktRussianTitles].map(Boolean)
const titles=['Время прилива','Над облаками','Тихий океан','После дождя','Дальний берег','Полярный круг','К востоку от солнца','Вторая смена','Город света','Северный ветер']
const cards=titles.map((title,i)=>({id:900+i,title,original_title:title,source:'tmdb',genre_ids:[18,12],vote_average:8.3-i/5,vote_count:201,release_date:'2025-01-02',original_language:'ru',backdrop_path:'/poster'+i+'.jpg',poster_path:'/poster'+i+'.jpg',overview:'Молодой океанограф возвращается на родной остров. Вместе с командой ему предстоит разгадать тайну исчезнувшей экспедиции.'}))
const series={id:999,original_name:'В пути',name:'В пути',first_air_date:'2025-01-02',poster_path:'/poster4.jpg',backdrop_path:'/poster4.jpg',source:'tmdb'}
const history={card:[...cards.slice(0,6),series],history:[900,901,902,999],like:[903,904],book:[905]}
const marks=Object.fromEntries(cards.slice(0,3).map((c,i)=>[100+i,{card:'movie_'+c.id,percent:25+i*25,time:1500*(i+1),duration:6000,updated:Date.now()-i*1000}]))
marks[104]={card:'tv_999',season:2,episode:3,percent:50,time:1200,duration:2400,updated:Date.now()}
async function run(browser,scenario){
 const hosts=new Set()
 const height=Number(process.env.TV_HEIGHT||900)
 const page=await browser.newPage({viewport:{width:Math.round(height*16/9),height},serviceWorkers:'block'})
 const errors=[]
 page.on('pageerror',err=>{errors.push(err.message);console.log('ERROR',err.stack?.slice(0,430))})
 page.on('console',m=>{
    if(/\[ISKRA\]|Subscribe.*send error|complete error:|TypeError:|ReferenceError:|onCreateAndAppend error/i.test(m.text())) errors.push(m.text().replace(/api_key=[^& ]+/gi,'…').slice(0,380))
 })
 await page.routeWebSocket('**/*',ws=>ws.onMessage(()=>{}))
 await page.addInitScript(({history,marks,scenario})=>{
    const seed={lmx_mode:'pro',lmx_skin:'minimal',lmx_preview:'true',lmx_palette:'mint',lmx_curated:scenario==='picks'?'true':'false',lmx_kp_key:'fixture',language:'ru',source:'tmdb',navigation_type:'remote',interface:'tv',favorite:JSON.stringify(history),file_view:JSON.stringify(marks),plugins:JSON.stringify([{url:'https://lmx.invalid/lmx.js',status:1}]),applecation_show_ratings:'true',start_page:'main',tmdb_lang:'ru'}
    if(scenario) {
        if(scenario==='layout')seed.kp_rating=JSON.stringify({'tmdb:movie:900':{kp:8.1,imdb:7.8,timestamp:Date.now()}})
        delete seed.favorite
        delete seed.file_view
        seed.proxy_tmdb='true'
    }
    Object.entries(seed).forEach(([k,v])=>localStorage.setItem(k,v))
 },{history,marks,scenario})
 await page.route('**/*',route=>{
    const u=new URL(route.request().url()),name=u.pathname.slice(1)
    if(u.origin+'/'===app){
        if(name==='app.js')return route.fulfill({path:path.join(core,'dest/app.js')})
        if(name==='lmx.js')return route.fulfill({path:process.env.LMX_PATH||'dist/iskra-lite.js'})
        if(name==='plugins/modification.js')return route.fulfill({contentType:'application/javascript',body:' '})
        if(name==='plugins_black_list.json')return route.fulfill({json:[]})
        const dir=path.resolve(core,'public'), file=path.resolve(dir,name||'index.html')
        if(file.startsWith(dir+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file})
    }
    if (scenario && u.hostname.startsWith('geo.'))return route.fulfill({contentType:'text/plain',body:'ru'})
    if (scenario && name.startsWith('3/')) {
        hosts.add(u.hostname)
        if (scenario==='offline' || !u.hostname.startsWith('apitmdb.cub.'))return route.abort('failed')
    }
    if (name.endsWith('picks.json')) return route.fulfill({path:'docs/picks.json'})
    if (process.env.LIVE_ART && u.hostname==='images.justwatch.com')return route.continue()
    if(name.endsWith('/sample-logo.png'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="216" height="72" viewBox="0 0 216 72"><text x="0" y="33" fill="white" font-size="33" font-family="sans-serif" font-weight="700" letter-spacing="3">ВРЕМЯ</text><text x="0" y="67" fill="white" font-size="36" font-family="sans-serif" font-weight="700" letter-spacing="1">ПРИЛИВА</text></svg>'})
    if(route.request().resourceType()==='image'){
        const id=+(name.match(/poster(\d+)/)||[])[1]||Number(name.split('/')[1])%97||0
        return route.fulfill({contentType:'image/svg+xml',body:require('./poster.cjs')(id)})
    }
    if(/\/3\/(movie|tv)\/\d+/.test(u.pathname)){
        if(name.endsWith('/credits'))return route.fulfill({json:{cast:[],crew:[]}})
        if(/\/(similar|recommendations|videos)$/.test(name))return route.fulfill({json:{results:[]}})
        if(name.endsWith('/images'))return route.fulfill({json:{logos:[],backdrops:[],posters:[]}})
        const id=+u.pathname.match(/\/(\d+)/g).pop().slice(1)
        if(scenario==='picks' && name.match(/^3\/tv\/\d+$/) && !u.searchParams.get('append_to_response')) {
            return route.fulfill({json:{id,status:id%2?'Ended':'Returning Series',seasons:[{season_number:1,episode_count:6}],last_episode_to_air:{episode_number:6,season_number:1,air_date:'2023-02-01'}}})
        }
        if(scenario==='picks' && u.searchParams.get('append_to_response')?.startsWith('content_ratings,release_dates,images')){
            const tv=u.pathname.includes('/tv/')
            const catalog=require('../docs/picks.json').rows
            const media=(tv?catalog[2]:catalog[0].concat(catalog[1])).find(c=>c.id===id)
            const genres={act:'боевик',ani:'анимация',cmy:'комедия',crm:'криминал',doc:'документальный',drm:'драма',fml:'семейный',fnt:'фэнтези',hrr:'ужасы',hst:'история',msc:'музыка',rma:'мелодрама',scf:'фантастика',trl:'триллер',war:'военный',wsn:'вестерн'}
            return route.fulfill({json:media?{id,...(tv?{name:media.title,first_air_date:media.date,status:'Returning Series',number_of_seasons:3,episode_run_time:[45]}:{title:media.title,release_date:media.date}),
                vote_average:media.score,runtime:media.minutes,genres:media.genres.map(k=>genres[k]).filter(Boolean).map(name=>({name})),images:{logos:[]}}:{}})
        }
        if(scenario==='layout'){
            return route.fulfill({json:{...cards[0],id,overview:cards[0].overview+' До прилива остаётся всего несколько часов, а единственная подсказка спрятана в старом бортовом журнале.',
                keywords:{keywords:[{name:'after credits scene'}]},media_info:{width:3840,height:2160,dolby_vision:true,atmos:true},
                runtime:147,genres:[{name:'драма'},{name:'приключения'}],images:{logos:[{iso_639_1:'ru',file_path:'/sample-logo.png'}]},
                production_countries:[],credits:{cast:[{name:'Ирина Волкова'},{name:'Илья Серов'}],crew:[{name:'Алексей Орлов',job:'Director'}]},recommendations:{results:[]},similar:{results:[]},release_dates:{results:[]},external_ids:{}}})
        }
        return route.fulfill({json:{...(cards.find(c=>c.id===id)||series),media_info:{width:3840,height:2160,dolby_vision:true,atmos:true},runtime:100,genres:[{name:'драма'}],images:{logos:[],backdrops:[],posters:[]},credits:{cast:[],crew:[]},production_countries:[],recommendations:{results:[]},similar:{results:[]},videos:{results:[]},release_dates:{results:[]},external_ids:{}}})
    }
    if(name.includes('discuss') || name.includes('comment'))return route.fulfill({json:{result:[]}})
    if(name.includes('plugins/blacklist') || name==='lgbt.json')return route.fulfill({json:[]})
    if(name.includes('3/')) return route.fulfill({json:{page:1,total_pages:1,results:cards}})
    if(u.hostname.includes('kinopoisk'))return route.fulfill({json:{items:[{nameRu:'Над облаками',year:2025,kinopoiskId:5,ratingKinopoisk:8.1,ratingImdb:7.8}]}})
    if(route.request().resourceType()==='script')return route.fulfill({contentType:'application/javascript',body:' '})
    return route.fulfill({json:{}})
 })
 await page.goto(app)
 await page.waitForFunction(()=>window.appready,null,{timeout:16000})
 await page.waitForTimeout(1700)
 if(scenario==='errors'){
    const result=await page.evaluate(async()=>{
        const noty=Lampa.Noty;
        noty.show('HTTP 503',{style:'error'});
        const visible=noty.render().find('.noty__text').text();
        const empty=new Lampa.Empty({descr:'<html>504 Gateway Timeout</html>'});
        const el=empty.render().find('.empty__descr');
        const initial=el.text();
        el.text('{"status":429,"debug":"private"}');
        await Promise.resolve();
        const updated=el.text();
        const actions=empty.render().find('.empty__footer .selector').length;
        noty.show('Серия 503');
        return {visible,initial,updated,actions,normal:noty.render().find('.noty__text').text()};
    })
    assert.match(result.visible,/недоступен/)
    assert.match(result.initial,/не ответил/)
    assert.match(result.updated,/Слишком много/)
    assert.equal(result.normal,'Серия 503')
    assert.ok(result.actions)
    assert.deepEqual(errors,[])
    console.log('Friendly Errors in Lampa OK')
    return
 }
 if(scenario==='layout'){
    const measure=async (full)=>{
        const logo=full?'.applecation__logo.loaded img':'.new-interface-info__title-logo'
        await page.waitForSelector(logo,{timeout:3500})
        const layout=await page.evaluate(({full,logo})=>{
            const node=selector=>document.querySelector(selector)
            const box=selector=>node(selector).getBoundingClientRect()
            const description=full?'.applecation__description':'.new-interface-info__description'
            const actions=box(full?'.full-start-new__buttons':'.items-line__head')
            const footer=full?'.applecation__info':'.new-interface-info__timing'
            return {
                top:box(logo).top/innerHeight, width:box(logo).width/innerWidth,
                bottom:actions.bottom/innerHeight, desc:parseFloat(getComputedStyle(node(description)).fontSize)/innerHeight,
                clear:box(footer).bottom<=actions.top+1,info:node(footer).textContent,
                ratings:node(full?'.applecation__ratings':'.new-interface-info__details').textContent
            }
        },{full,logo})
        console.log(full?'full':'home',height,layout)
        if(process.env.DOCS_DEMO)await page.evaluate(()=>document.body.classList.add('lmx-hide-friday'))
        if(height<=1080)await page.screenshot({path:'/tmp/lmx-'+(full?'detail':'hero')+'-'+height+'.png'})
        assert.ok(layout.top>=.074 && layout.width>=.4 && layout.bottom<=1 && layout.clear && layout.desc>=.027)
        assert.match(layout.info,/До \d\d:\d\d/)
        assert.match(layout.info,/Сцена после титров/)
        assert.match(layout.ratings,/8.3/)
        assert.match(await page.locator(full?'.applecation .iskra-facts':'.new-interface-info .iskra-facts').first().textContent(),/Алексей Орлов/)
    }
    await measure(false)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1200)
    await measure(true)
    assert.deepEqual(errors,[])
    await page.close()
    return
 }
 if(scenario==='picks'){
    const rows=()=>page.evaluate(()=>Array.from(document.querySelectorAll('.items-line')).map((l,i)=>{
        const cards=Array.from(l.querySelectorAll('.card')).map(n=>n.card_data)
        return {name:l.querySelector('.items-line__title')?.textContent,more:l.querySelector('.items-line__more')?.textContent,
            ids:cards.map(c=>c.id),ok:cards.length>0&&cards.every(c=>{
                const cutoff=new Date()
                cutoff.setUTCFullYear(cutoff.getUTCFullYear()-5)
                return c.lmx4k && c.lmxVotes>=2000 && c.vote_average>=7 && c.media_type===(i===2?'tv':'movie') &&
                    (i===0 ? c.lmxRank>0 && c.lmxRank<=100 : (c.release_date||c.first_air_date)>=cutoff.toISOString().slice(0,10))
            })}
    }))
    async function refreshFocused(index){
        const prev=await rows()
        await page.locator('.items-line').nth(index).locator('.items-line__more').first().evaluate(n=>n.dispatchEvent(new CustomEvent('hover:enter')))
        await page.waitForTimeout(600)
        const next=await rows()
        assert.ok(next[index].ok && !next[index].ids.some(id=>prev[index].ids.includes(id)))
        assert.ok(!next[0].ids.some(id=>next[1].ids.includes(id)))
        assert.equal(await page.locator('.items-line').nth(index).locator('.card.focus').count(),1)
    }
    const before=await rows()
    const detail=await page.evaluate(()=>{
        const menu=Lampa.SettingsApi.getParam('lmx')
        const removed=menu.concat(Lampa.SettingsApi.getParam('lmx_home')).some(o=>['lmx_mode','lmx_preview','lmx_skin'].includes(o.param.name))
        const accent=menu.find(o=>o.param.name==='lmx_accent')
        const initial=document.body.style.getPropertyValue('--lmx-accent')
        accent.onChange('mint')
        const selected=document.body.style.getPropertyValue('--lmx-accent')
        accent.onChange('white')
        const hide=Lampa.SettingsApi.getParam('lmx_modules').find(o=>o.param.name==='lmx_hide_friday')
        hide.onChange(true)
        const hidden=document.body.classList.contains('lmx-hide-friday')
        hide.onChange(false)
        return [initial,selected,removed,hidden]
    })
    assert.deepEqual(detail,['#ffffff','#8ce8ce',false,true])
    assert.match(await page.locator('.card__img').first().getAttribute('src'),/images\.justwatch\.com/)
    const episodes=await page.evaluate(()=>{
        const data={season_number:1,episode_number:2,name:'Episode',original_name:'Original',air_date:'2025-01-01',runtime:40}
        const ep=Lampa.Maker.make('Episode',data,m=>m.only('Small','Mark'))
        ep.create()
        const hidden=ep.render(true).classList.contains('lmx-unseen')
        ep.data.timeline.percent=95
        ep.emit('viewed')
        const shown=!ep.render(true).classList.contains('lmx-unseen')
        ep.destroy()
        return [hidden,shown]
    })
    assert.deepEqual(episodes,[true,true])
    await page.waitForTimeout(380)
    if(process.env.DOCS_DEMO)await page.evaluate(()=>document.body.classList.add('lmx-hide-friday'))
    await page.screenshot({path:'/tmp/lmx-picks.png'})
    if(process.env.DOCS_DEMO)await page.evaluate(()=>document.body.classList.remove('lmx-hide-friday'))
    assert.equal(await page.locator('body.lmx-lite').count(),1)
    assert.equal(await page.locator('.lmx-vpn:visible').count(),1)
    assert.deepEqual(await page.evaluate(()=>Object.keys(Lampa.SettingsApi.allComponents()).filter(k=>['lmx','lmx_home','lmx_modules','applecation_settings','adaptive_subs','skip_intro','track_remember','bookmarks_sync'].includes(k))),['lmx'])
    assert.match(await page.locator('.new-interface-info__timing').innerText(),/До \d\d:\d\d/)
    assert.match(await page.locator('.new-interface-info__details').innerText(),/TMDB/)
    assert.equal(await page.locator('iframe.lmx-preview').count(),0)
    assert.equal(await page.locator('.head__title').innerText(),'ISKRA')
    assert.equal(await page.locator('.head .open--settings:visible,.head .open--profile:visible,.head .notice--icon:visible,.head .head__time-date:visible,.head .head__time-week:visible').count(),0)
    assert.equal(await page.locator('.head .head__time-now:visible').count(),1)
    assert.equal(await page.locator('.head .lmx-evening,.head .lmx-calendar').count(),0)
    assert.equal(await page.locator('.menu .lmx-evening,.menu .lmx-calendar,.menu .lmx-menu-notice,.menu .lmx-menu-profile').count(),4)
    assert.equal(await page.locator('.menu [data-action="settings"]').count(),1)
    assert.deepEqual(before.map(r=>r.name.trim()),['Фильмы месяца','Лучшие фильмы','Лучшие сериалы'])
    assert.ok(before.every(r=>r.ok))
    assert.ok(before.every(r=>/Обновить/.test(r.more)))
    assert.ok(!before[0].ids.some(id=>before[1].ids.includes(id)))
    await page.evaluate(()=>document.querySelector('.items-line__more').dispatchEvent(new CustomEvent('hover:enter')))
    await page.waitForTimeout(620)
    const after=await rows()

    assert.ok(after[0].ids.length && !after[0].ids.some(id=>before[0].ids.includes(id)))
    assert.deepEqual(before.slice(1),after.slice(1))
    assert.equal(await page.locator('.items-line').first().locator('.card.focus').count(),1)
    for(let i=0;i<12;i++){
        await page.keyboard.press('ArrowRight')
        await page.waitForTimeout(205)
    }
    assert.equal(await page.locator('.card-more.focus').count(),1)
    assert.match(await page.locator('.card-more.focus').innerText(),/Обновить/i)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(450)
    assert.equal(await page.locator('.items-line').first().locator('.card.focus').count(),1)
    await page.evaluate(()=>{
        Lampa.Controller.toggle('menu')
        Lampa.Controller.collectionFocus(document.querySelector('.menu .lmx-evening'),$('.menu'),true)
    })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    assert.match(await page.locator('.selectbox').last().innerText(),/Случайный фильм/)
    async function select(text) {
        const option=page.locator('.selectbox').last().locator('.selectbox-item').filter({hasText:text}).first()
        await option.evaluate(n=>$(n).trigger('hover:enter'),null,{timeout:1800})
        await page.waitForTimeout(380)
    }
    if(process.env.ISKRA_MENU){
        await select('Обновить всю главную')
        await page.waitForTimeout(1400)
        const fresh=await rows()
        assert.ok(fresh.length===3 && fresh.every((r,i)=>r.ok&&r.ids.join()!==after[i].ids.join()))
        const long=async()=>{
            await page.locator('.items-line .card.focus').first().evaluate(n=>n.dispatchEvent(new CustomEvent('hover:long')))
            await page.waitForTimeout(400)
            assert.match(await page.locator('.selectbox').last().innerText(),/Хочу похожее/)
        }
        await long()
        await select('Хочу похожее')
        assert.match(await page.locator('.selectbox').last().innerText(),/TMDB/)
        await page.keyboard.press('Escape')
        await page.waitForTimeout(450)
        await long()
        await select('Не интересно')
        const hidden=(await rows())[0]
        assert.ok(!hidden.ids.includes(fresh[0].ids[0]))
        await page.evaluate(()=>{
            const k='lmx_genres_'+(Lampa.Storage.get('account',{})?.profile?.id||'local')
            Lampa.Storage.set(k,'act ani cmy crm doc drm fml fnt hrr hst msc msc rma scf trl war wsn rly spt eur his mus'.split(' '))
            Lampa.Storage.set('lmx_score','9')
            Lampa.Storage.set('lmx_countries_'+(Lampa.Storage.get('account',{})?.profile?.id||'local'),Array.from({length:676},(_,i)=>String.fromCharCode(65+Math.floor(i/26),65+i%26)))
            Lampa.Activity.replace()
        })
        await page.waitForTimeout(1100)
        assert.match(await page.locator('.empty').last().innerText({timeout:2000}),/Фильтры ISKRA/)
        assert.deepEqual(errors,[])
        console.log('menu, refresh, related, hide, strict filters OK')
        return
    }
    await select('Что посмотреть сегодня')
    await select('Лёгкое и смешное')
    await select('До полутора часов')
    const choices=await page.locator('.selectbox').last().innerText()
    assert.match(choices,/TMDB/)
    assert.ok(Array.from(choices.matchAll(/(\d+) мин/g),m=>Number(m[1])).every(n=>n>0&&n<=90))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(360)
    await page.evaluate(()=>$('.lmx-evening').trigger('hover:enter'))
    await page.waitForTimeout(300)
    await select('Статистика за месяц')
    assert.match(await page.locator('.selectbox').last().innerText(),/Время просмотра/)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(360)
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(500)
    assert.equal(await page.locator('.items-line').nth(1).locator('.card.focus').count(),1)
    await refreshFocused(1)
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(500)
    assert.equal(await page.locator('.items-line').nth(2).locator('.card.focus').count(),1)
    await refreshFocused(2)
    assert.match(await page.locator('.new-interface-info__timing').innerText(),/Продолжается/)
    assert.doesNotMatch(await page.locator('.new-interface-info__timing').innerText(),/До \d\d:/)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(950)
    assert.equal(await page.evaluate(()=>Lampa.Activity.active().component),'full')
    assert.notEqual(await page.locator('.head__title').innerText(),'ISKRA')
    await page.screenshot({path:'/tmp/lmx-check-card.png'})
    assert.equal(await page.locator('.lmx-ignore').count(),1)
    assert.equal(await page.locator('.lmx-friday-card').count(),1)
    await page.evaluate(()=>$('.lmx-ignore').trigger('hover:enter'))
    assert.match(await page.locator('.lmx-ignore').innerText(),/Вернуть/i)
    await page.evaluate(()=>$('.lmx-friday-card').trigger('hover:enter'))
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.lmx-friday-qr svg').count(),1)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(700)
    assert.equal(await page.evaluate(()=>Lampa.Activity.active().component),'main')
    assert.equal(await page.locator('.head__title').innerText(),'ISKRA')
    assert.equal(await page.locator('.items-line').nth(2).locator('.card.focus').count(),1)
    await page.evaluate(()=>{
        Lampa.Controller.toggle('menu')
        Lampa.Controller.collectionFocus(document.querySelector('.menu [data-action="settings"]'),$('.menu'),true)
    })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(350)
    await page.evaluate(()=>$('.settings-folder[data-component=lmx]').trigger('hover:enter'))
    await page.waitForTimeout(350)
    assert.equal(await page.locator('.settings__body .settings-param.selector').count(),5)
    assert.equal(await page.locator('.settings__body .settings-param.focus').getAttribute('data-name'),'lmx_accent')
    assert.equal(await page.locator('[data-name=lmx_score]').count(),1)
    await page.screenshot({path:'/tmp/lmx-settings.png'})
    await page.evaluate(()=> $('[data-lmx-section=advanced]').trigger('hover:enter'))
    await page.waitForTimeout(380)
    await select('Модули и доступ')
    assert.equal(await page.locator('[data-name=lmx_enabled_cuboff]').count(),1)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(620)
    assert.equal(await page.locator('[data-lmx-section=lmx_home]').count(),1)
    await page.evaluate(()=> $('[data-lmx-section=lmx_home]').trigger('hover:enter'))
    await page.waitForTimeout(410)
    assert.equal(await page.locator('[data-name=lmx_series]').count(),1)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(410)
    assert.equal(await page.locator('[data-lmx-section=lmx_home].focus').count(),1)
    const filtered=await page.evaluate(async ()=>{
        const get=()=>new Promise((resolve,reject)=>Lampa.Api.main({source:'tmdb'},resolve,reject))
        Lampa.Storage.set('lmx_score','8')
        const r=await get()
        Lampa.Storage.set('lmx_score','7')
        const blocked=r[0].results[0]
        const key='lmx_ignored_'+(Lampa.Storage.get('account',{})?.profile?.id||'local')
        Lampa.Storage.set(key,[{key:'tmdb:movie:'+blocked.id,title:blocked.title}])
        const again=await get()
        return [r.every(row=>row.results.every(c=>c.vote_average>=8)),again.every(row=>row.results.every(c=>c.media_type==='tv'||c.id!==blocked.id))]
    })
    assert.deepEqual(filtered,[true,true])
    const shows=await page.evaluate(async ()=>{
        const get=()=>new Promise((resolve,reject)=>Lampa.Api.main({source:'tmdb'},resolve,reject))
        Lampa.Storage.set('lmx_series','ended')
        const ended=(await get()).filter(r=>r.results[0].name).flatMap(r=>r.results)
        Lampa.Storage.set('lmx_series','complete')
        const complete=(await get()).filter(r=>r.results[0].name).flatMap(r=>r.results)
        return [ended.length>0&&ended.every(c=>c.id%2===1),complete.some(c=>c.id%2===0)]
    })
    assert.deepEqual(shows,[true,true])
    assert.deepEqual(errors,[])
    console.log('picks OK')
    await page.close()
    return
 }
 if(scenario){
    const status=await page.evaluate(()=>{
        const footer=document.querySelector('.empty__footer .selector')
        return {count:document.querySelectorAll('.items-line .card').length,header:!!document.querySelector('.new-interface-info'),visible:!!footer && footer.getBoundingClientRect().bottom<=innerHeight,footer:footer?.getBoundingClientRect().bottom}
    })
    console.log(scenario,Array.from(hosts),status)
    if(process.env.CAPTURE)await page.screenshot({path:process.env.CAPTURE+'-'+scenario+'.png'})
    if (scenario==='offline') assert.ok(!status.header && status.visible,'show empty message with reachable actions')
    else assert.ok(status.count && status.header && Array.from(hosts).every(h=>h.startsWith('apitmdb.cub.')),'respect Lampa regional proxy')
    assert.deepEqual(errors,[])
    await page.close()
    return
 }
 const plus = process.env.LMX_PATH?.endsWith('iskra.js')
 const version=await page.evaluate(()=>Lampa.Manifest.app_version)
 assert.equal(version,'3.5.3')
 assert.equal(await page.locator('.lmx-progress').count(),4)
 assert.deepEqual(await page.locator('.lmx-progress__text').allTextContents(),['Осталось 75 мин','Осталось 50 мин','Осталось 25 мин','С2 · Э3   Осталось 20 мин'])
 assert.equal(await page.locator('.lmx-calendar').count(),1)
 assert.equal(await page.evaluate(()=>Lampa.SettingsApi.getParam('lmx_modules').filter(o=>o.param.type==='trigger' && o.param.name.startsWith('lmx_enabled_')).length),plus?18:12)
 if(plus)assert.deepEqual(await page.evaluate(extraState),Array(6).fill(true))
 const rows=await page.evaluate(()=>Array.from(document.querySelectorAll('.items-line')).map(row=>[row.querySelector('.items-line__title')?.textContent,[...row.querySelectorAll('.card')].map(c=>c.card_data.id)]))
 assert.deepEqual(rows[0][1],[900,901,902])
 assert.deepEqual(rows.find(r=>r[0]?.includes('Для вас'))?.[1],[903,904,905])
 await page.screenshot({path:'/tmp/lmx-home.png'})
 const arrow=async key=>{await page.keyboard.press(key);await page.waitForTimeout(425)}
 await arrow('ArrowRight')
 assert.equal(await page.locator('.new-interface-info__title').innerText(),'Над облаками')
 await page.waitForFunction(()=>!document.querySelector('.lmx-outgoing'),null,{timeout:1300})
 await arrow('Enter')
 await page.waitForTimeout(1100)
 assert.equal(await page.locator('.applecation__content-wrapper').count(),1)
 assert.deepEqual(await page.locator('.applecation .lmx-quality span').allTextContents(),['4K','Dolby Vision','Dolby Atmos'])
 if(process.env.DOCS_DEMO)await page.evaluate(()=>document.body.classList.add('lmx-hide-friday'))
 await page.screenshot({path:'/tmp/lmx-full.png'})
 if(process.env.DOCS_DEMO)await page.evaluate(()=>document.body.classList.remove('lmx-hide-friday'))
 await arrow('Escape')
 assert.equal(await page.evaluate(()=>Lampa.Activity.active().component),'main')
 assert.equal(await page.locator('body.lmx-lite').count(),1)
 assert.equal(await page.locator('body.lmx-pro').count(),0)
 await page.evaluate(()=>{
    const date=new Date(Date.now()+86400000*2).toISOString().slice(0,10)
    Lampa.TimeTable.all().push({id:999,episodes:[],next:{season_number:2,episode_number:4,air_date:date}})
    $('.lmx-calendar').trigger('hover:enter')
 })
 await page.waitForTimeout(300)
 const calendarText=await page.locator('.selectbox').last().innerText({timeout:1800})
 assert.match(calendarText,/В пути/)
 assert.equal(calendarText.match(/Серия 4/g)?.length,1)
 await arrow('Escape')
 assert.equal(await page.evaluate(()=>Lampa.Select.opened()),false)
 if(plus){
    const sorted=await page.evaluate(()=>new Promise(resolve=>{
        Lampa.Storage.set('fav_sort_state',{like:{sort:'added_asc'}})
        Lampa.Api.favorite({type:'like',page:1},data=>resolve(data.results.map(item=>item.id)),()=>resolve([]))
    }))
    assert.deepEqual(sorted,[904,903])
    await page.evaluate(()=>{
        const card=document.createElement('div')
        card.className='card'
        card.id='test-trakt'
        card.style.cssText='position:fixed;top:50px;left:40px;z-index:2400'
        card.card_data={type:'movie',ids:{trakt:42,tmdb:900}}
        card.innerHTML='<div class="card__title">Tide</div>'
        document.body.appendChild(card)
    })
    await page.waitForFunction(()=>document.querySelector('#test-trakt .card__title').textContent==='Время прилива',null,{timeout:2500})
    await page.evaluate(()=>document.getElementById('test-trakt').remove())
 }

 const media=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas')
    canvas.width=1280;canvas.height=720
    const context=canvas.getContext('2d')
    const stream=canvas.captureStream(12)
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'})
    const bytes=[]
    recorder.ondataavailable=event=>bytes.push(event.data)
    const done=new Promise(resolve=>recorder.onstop=resolve)
    recorder.start()
    for(let i=0;i<30;i++){
        context.fillStyle='hsl('+(i+180)+',45%,31%)'
        context.fillRect(0,0,1280,720)
        context.fillStyle='#fff'
        context.fillRect(i*38,50,24,450)
        await new Promise(resolve=>setTimeout(resolve,85))
    }
    recorder.stop()
    await done
    stream.getTracks().forEach(t=>t.stop())
    return Array.from(new Uint8Array(await new Blob(bytes).arrayBuffer()))
 })
 await page.route('**/fixture.webm*',route=>route.fulfill({contentType:'video/webm',body:Buffer.from(media)}))
 await page.evaluate(()=>{
    window.playedFrames=[]
    Lampa.PlayerVideo.listener.follow('timeupdate', e=>window.playedFrames.push(e.current))
    Lampa.Player.play({url:'https://lmx.invalid/fixture.webm',title:'Тест видео',card:{id:900,title:'Время прилива',original_title:'Время прилива'}})
 })
 await page.waitForTimeout(1000)
 await page.waitForFunction(()=>window.playedFrames.some(t=>t>.3),null,{timeout:3000})
 assert.equal(await page.locator('.player-info__body .lmx-quality').textContent({timeout:900}),'HD')
 assert.equal(await page.evaluate(()=>Lampa.Player.opened()),true)
 await page.evaluate(()=>Lampa.Player.close())
 await page.waitForTimeout(350)
 assert.equal(await page.locator('.player-info__body .lmx-quality').count(),0)
 const stats=await page.evaluate(()=>Lampa.Storage.get('lmx_stats_'+(Lampa.Storage.get('account',{})?.profile?.id||'local'),{}))
 assert.ok(stats.seconds>0&&stats.seconds<=4)
 assert.deepEqual(stats.films,[])
 await page.evaluate(plus=>{
    const params=Lampa.SettingsApi.getParam('lmx_modules')
    if(plus)for(const id of ['track_remember','autoskip','adaptive_subs','who-watching','fav-sort','trakt-russian-titles']){
        params.find(o=>o.param.name==='lmx_enabled_'+id).onChange(false)
    }
    const home=Lampa.SettingsApi.getParam('lmx_home')
    for(const id of ['suggest','calendar','continue'])Lampa.Storage.set('lmx_'+id,false)
 },plus)
 await page.reload()
 await page.waitForFunction(()=>window.appready && document.querySelector('.new-interface .full-start__background.loaded'),null,{timeout:10000})
 assert.deepEqual(await page.evaluate(extraState),Array(6).fill(false))
 assert.equal(await page.locator('.lmx-calendar:visible,.lmx-progress').count(),0)
 assert.equal(await page.locator('.items-line__title').filter({hasText:'Для вас · из закладок'}).count(),0)
 assert.equal(await page.locator('body.lmx-lite').count(),1)
 assert.match(await page.locator('.new-interface .full-start__background.loaded').first().getAttribute('src'),/w780/)
 assert.deepEqual(errors,[])
 console.log(plus?'ISKRA':'Lite',version,'passed: home, progress, recommendations, remote navigation, card, accent, calendar, video, teardown, restart, lite')
 await page.close()
}
;(async()=>{const browser=await chromium.launch();try{await run(browser,process.env.LMX_SCENARIO)}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
