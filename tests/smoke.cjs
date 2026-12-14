// Run from the repository root with Playwright, Chromium and jquery@3.7.1.
const {chromium} = require('playwright')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const files = fs.readdirSync('.').filter(f => f.endsWith('.js') && f !== 'boost.js')
const groups = ['cuboff','iskra-catalog','iskra-ui','iskra-tools','local'].map(id=>'dist/modules/'+id+'.js')
async function run(browser, reverse, files) {
    const page = await browser.newPage({viewport:{width:1920,height:1080}})
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', msg => { if(msg.type()==='error' && msg.text().includes('[ISKRA]')) errors.push(msg.text()) })
    await page.route('**/*', route => {
        const url = route.request().url()
        if (url === 'https://test.invalid/') return route.fulfill({contentType:'text/html',body:
            '<!doctype html><meta charset="utf-8"><style>body{background:#121721;color:white;font:18px sans-serif}.hide{display:none}</style><div id="app"><div class="head"><div class="head__actions"></div></div></div>'})
        if (url.includes('ipapi.co')) return route.fulfill({json:{country:'RU',city:'Москва',org:'Test'}})
        if (url.endsWith('broken.png')) return route.abort()
        return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="70"><rect width="100%" height="100%" fill="blue"/></svg>'})
    })
    await page.goto('https://test.invalid/')
    await page.addScriptTag({path: require.resolve('jquery')})
    await page.evaluate((ready) => {
        const templates = {account_add_device:'<div><img class="account-add-device__qr"><div class="simple-button"></div></div>'}
        const listeners = {}, plugins = [], main = {Items:{},Create:{}}
        const config = {lmx_kp_key:'fixture',poster_size:'w300',language:'ru',applecation_show_ratings:true, favorite:{card:[{id:1}],like:[1]}}
        const no = () => {}
        const get = (k,f) => k in config ? config[k] : f
        const send = (name, data) => (listeners[name] || []).slice().forEach(fn => fn(data))
        window.appready = ready
        window.qa = {config, send, main, templates, params:{},calls:[],messages:[],orig:[setTimeout,Object.defineProperty,CanvasRenderingContext2D.prototype.drawImage]}
        $.ajax = options => qa.calls.push({url:options.url,ok:options.success,err:options.error,body:options.data,options})
        window.Lampa = {
            Listener: {follow:(name,fn) => (listeners[name] ||= []).push(fn)},
            Manifest: {cub_domain:'cub.best',app_digital:353, get plugins(){return plugins}, set plugins(v){if(v.type)plugins.push(v)}},
            Platform:{screen:()=>true,tv:()=>true},
            Storage: {get,field:get,set:(k,v)=>config[k]=v,cache:(k,max,f)=>get(k,f)},
            Api: {img:(path,size)=>Lampa.TMDB.image('t/p/'+size+'/'+path),sources:{}},
            TMDB:{
                key:()=> 'sample',
                api:path=>(config.nativeProxy || 'https://api.themoviedb.org/3/')+path.replace(/^\/+/, ''),
                image:path=>'https://images.example/'+path.replace(/\/+/g,'/').replace(/^\/+/, '')
            },Maker:{map:()=>main},
            Utils: {protocol:()=> 'https://',createInstance:no,capitalizeFirstLetter:s=>s,secondsToTime:()=> '95 мин',
                countSeasons:()=>2,numberWithSpaces:String,parseTime:()=>({full:'2026'}),addUrlComponent:(url,p)=>url+'?'+p},
            Template: {
                add:(k,v)=>templates[k]=v,js:no,
                get:(k,data={},raw=false)=>{
                    let html=templates[k].replace(/\{(\w+)\}/g,(m,name)=>data[name]??m)
                    return raw?html:$(html)
                }
            },
            Controller: {collectionAppend:no,collectionSet:no,collectionFocus:no,toggle:no,add:(k,obj)=>qa.controller=obj},
            SettingsApi:{addComponent:no,addParam:item=>qa.params[item.param.name]=item},
            Lang:{translate:s=>s}, Loading:{start:no,stop:no}, Noty:{show:m=>qa.messages.push(m)},
            Input:{edit:(opts,cb)=>qa.code=cb}, Modal:{open:opts=>qa.modal=opts,close:no},
            Select:{show:opts=>qa.select=opts}, Activity:{active:()=>qa.active},
            Reguest:class{
                clear(){} timeout(){}
                silent(url,ok,err,body,options){qa.calls.push({url,ok,err,body,options})}
            }
        }
    }, !reverse)
    const scripts = reverse ? files.slice().reverse() : files
    for (const file of scripts) await page.addScriptTag({path:file})
    if (reverse) await page.evaluate(()=>{window.appready=true;qa.send('app',{type:'ready'})})
    for (const file of scripts) await page.addScriptTag({path:file})
    assert.deepEqual(errors,[])
    const total = await page.evaluate(async () => {
        let n=0
        function check(cond,msg){ if (!cond) throw Error(msg); n++ }
        const wait = t => new Promise(resolve=>setTimeout(resolve,t))
        const {config,send,calls,main,orig} = qa
        check(orig[0]===setTimeout && orig[1]===Object.defineProperty && orig[2]===CanvasRenderingContext2D.prototype.drawImage,'browser globals')
        check(document.querySelectorAll('#hard-reload-btn').length===1,'reload control')
        check(document.querySelectorAll('#vote-modern-3-style').length===1,'duplicate CSS')
        const vote=$('<span class="card__vote">4,7</span>').appendTo('body')
        await wait(0)
        check(vote.hasClass('vote--bad'),'new badge')
        vote[0].firstChild.data='8.1'
        await wait(0)
        check(vote.hasClass('vote--excellent') && !vote.hasClass('vote--bad'),'updated badge')
        const url=Lampa.TMDB.api('/discover/movie?api_key=sample&vote_count.gte=125')
        check(new URL(url).searchParams.getAll('api_key').length===1,'unique API key')
        const params={url}
        send('request_before',{params});send('request',{params})
        const query=new URL(params.url).searchParams
        check(query.getAll('vote_count.gte').join()==='125' && query.getAll('vote_average.gte').length===1,'discover filters')
        const search={params:{url:Lampa.TMDB.api('search/person')},data:{results:[{name:'Ada'}]}}
        send('request_secuses',search)
        check(search.data.results.length===1,'search')
        const data={results:[{adult:true},{id:4,original_language:'ru',release_date:'2022',poster_path:'a'}]}
        send('request_secuses',{params,data})
        check(data.results.length===1 && data.results[0].id===4,'catalog')
        check(!Lampa.TMDB.image('/t/p/w500//img').includes('w500//'),'image slash')
        config.proxy_tmdb=true
        send('request_error',{params,error:{status:503}})
        check(Lampa.TMDB.api('movie/1').includes('apitmdb.cub.best/3/'),'backup')
        config.nativeProxy='https://custom.invalid/tmdb/'
        check(Lampa.TMDB.api('movie/1')==='https://custom.invalid/tmdb/movie/1','honor host proxy')
        check(Lampa.TMDB.image('t/p/w500/x')==='https://images.example/t/p/w500/x','honor image mirror')
        delete config.nativeProxy
        config.proxy_tmdb=false
        check(Lampa.TMDB.api('movie/1')==='https://api.themoviedb.org/3/movie/1','proxy off')
        const root=$('<section>').appendTo('body')[0]
        const home={render:()=>root,scroll:{minus(){}},object:{source:'tmdb'}}
        main.Items.onInit.call(home)
        check(!root.querySelector('.new-interface-info'),'empty catalog has no banner')
        const list=Array.from({length:20},(_,i)=>({id:i+1,title:'Film '+(i+1),backdrop_path:'/a.png'}))
        main.Items.onAppend.call(home,{use(){}},{results:list})
        const state=home.__newInterfaceState
        check(calls.length===0,'no row prefetch')
        list.forEach(m=>state.update(m))
        await wait(220)
        check(calls.length===1 && calls[0].url.includes('movie/20?'),'rapid navigation')
        state.update(list[0])
        calls.shift().ok({id:20,overview:'stale'})
        check(!root.textContent.includes('stale'),'ignore late response')
        await wait(290)
        calls.shift().ok({...list[0],overview:'Current',images:{logos:[{iso_639_1:'ru',file_path:'/broken.png'}]}})
        await wait(90)
        check(root.textContent.includes('Current') && root.textContent.includes('Film 1'),'title fallback')
        state.update(list[1]);state.update(list[0])
        await wait(210)
        check(calls.length===0 && root.textContent.includes('Current'),'cache')
        state.update(list[2]);main.Items.onDestroy.call(home)
        await wait(210)
        check(!calls.length && !root.querySelector('.new-interface-info'),'destroy')
        function open(movie){
            const dom=$('<article><img class="full-start__background"><div class="view--trailer"></div></article>').appendTo('body')
            dom.append(Lampa.Template.get('full_start_new',{title:movie.title||movie.name}))
            const obj=qa.active={activity:{render:()=>dom}}
            send('full',{type:'complite',object:obj,data:{movie}})
            return dom
        }
        const a=open({id:8,title:'A',overview:'A story',release_date:'2021-01-02',logo_path:'/broken.png'})
        const b=open({id:8,name:'Series',overview:'B story',logo_path:'/ok.png'})
        check(a.find('.applecation__meta.show').length && !a.find('.view--trailer').length,'card shown immediately')
        check(!a.find('.lmx-quality').length && !b.find('.lmx-quality').length,'no guessed video labels')
        check(calls.length===2,'two rating queries')
        calls.shift().ok({items:[]})
        check(a.find('.rate--kp > div').text()==='—' && b.find('.rate--kp').hasClass('hide'),'ratings bound to card')
        calls.shift().ok({items:[{nameRu:'Series',kinopoiskId:22,ratingKinopoisk:8.1,ratingImdb:7.8}]})
        check(b.find('.rate--kp > div').text()==='8.1','rating')
        check(Object.keys(config.kp_rating).length===2,'movie and tv cache keys')
        await wait(150)
        check(a.find('.full-start-new__title').is(':visible') && b.find('.applecation__logo img').length===1,'logo handling')
        a.find('.applecation__description-wrapper').trigger('hover:enter')
        check(!$('.applecation-description-overlay').length && a.find('.applecation__description').text()==='A story','inline description')
        check(!Object.keys(qa.params).some(k=>/^applecation_(description_overlay|.*_scale)$/.test(k)),'automatic layout')
        const sync=$('<div>')
        qa.params.SyncParam.onRender(sync);sync.trigger('hover:enter')
        const startCode=()=>qa.modal.html.find('.simple-button').trigger('hover:enter')
        check(qa.modal.html.find('img').attr('src') === 'https://cub.best/img/other/qr-add-device.png','CUB default')
        startCode();qa.code('12abc3')
        check(!calls.length,'invalid code')
        startCode();qa.code('001234')
        const code=calls.shift()
        check(code.url.startsWith('https://') && code.body.code==='001234','HTTPS and leading zeros')
        code.ok({token:'test'})
        calls.shift().ok({profiles:[{id:7,name:'qa',icon:2}]})
        qa.select.onSelect(qa.select.items[0])
        const bookmarks=calls.shift()
        check(bookmarks.options.headers.profile===7,'profile selection')
        bookmarks.ok({bookmarks:[{type:'like',data:'{"id":2}'},{type:'like',data:'{"id":2}'}]})
        check(config.favorite.card.length===1,'no auto overwrite')
        qa.select.onSelect(qa.select.items[0])
        check(config.favorite.card.length===2 && config.favorite.like.join()==='1,2','merge + dedup')
        const old = config.favorite
        config.cub_domain = 'http://custom.invalid/'
        sync.trigger('hover:enter')
        startCode();qa.code('001234')
        const custom = calls.shift()
        check(custom.url==='https://custom.invalid/api/device/add','custom domain')
        custom.ok({token:'test'})
        calls.shift().ok({profiles:[{id:7,name:'qa',icon:2}]})
        qa.select.onSelect(qa.select.items[0])
        calls.shift().ok({bookmarks:[{type:'history',data:'broken'}]})
        qa.select.onSelect(qa.select.items[1])
        check(config.favorite===old,'preserve local on invalid data')
        const c = open({id:9,title:'Fail',overview:'Test'})
        check(calls.length===2,'rating and logo')
        calls.splice(0).forEach(call=>call.err())
        check(c.find('.full-start-new__title').is(':visible') && c.find('.rate--kp > div').text()==='—','network failures')
        check($('#startup-info').length===1,'one welcome')
        $('body').addClass('applecation--hide-ratings')
        open({id:40,title:'Hidden',logo_path:'/ok.png'})
        check(calls.length===0,'no requests for hidden ratings')
        $('.head__actions').empty()
        await wait(0)
        check($('#hard-reload-btn').length===1,'header restored')
        return n
    })
    await page.evaluate(()=>{
        Object.defineProperty(window,'caches',{value:{
            keys:async()=>['reject','slow'],
            delete:key=>{
                if(key==='reject')return Promise.reject(Error('test'))
                return new Promise(resolve=>setTimeout(()=>{
                    sessionStorage.setItem('cleared',String(Number(sessionStorage.getItem('cleared'))+1))
                    resolve(true)
                },380))
            }
        }})
        Object.defineProperty(navigator,'serviceWorker',{value:{getRegistrations:async()=>[]}})
    })
    await Promise.all([
        page.waitForEvent('load',{timeout:6000}),
        page.evaluate(()=>$('#hard-reload-btn').trigger('hover:enter').trigger('hover:click'))
    ])
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('cleared')),'1')
    assert.deepEqual(errors,[])
    console.log(files.length+' files',reverse?'Reverse, before ready':'Alphabetical, after ready',total+1,'checks passed')
    await page.close()
}
async function switches(browser) {
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror', e=>errors.push(e.message))
    page.on('console', m=>{ if(m.type()==='error')errors.push(m.text()) })
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<div id="app"><div class="head"><div class="head__actions"></div></div></div>'}))
    await page.goto('https://test.invalid/')
    for (const phase of [0,1,2]) {
        if (phase) await page.reload()
        await page.addScriptTag({path: require.resolve('jquery')})
        await page.evaluate(()=>{
            window.appready=true
            window.params={}
            window.Lampa={
                Storage:{get:(k,d)=>localStorage.getItem(k)??d,set:(k,v)=>localStorage.setItem(k,v)},
                SettingsApi:{addComponent(){},addParam:o=>params[o.param.name]=o},
                Listener:{follow(){}}
            }
            if (localStorage.length===0) {
                for (const k of ['lmx-home','cuboff','proxymx','trash-filter','interface','movie-card','color','rating','notrailer','reload-buttom','welcome','local']) {
                    localStorage.setItem('lmx_enabled_'+k,false)
                }
            }
        })
        await page.addScriptTag({path:'dist/iskra-lite.js'})
        const state=await page.evaluate(phase=>{
            const names=Object.keys(params).filter(k=>k.startsWith('lmx_enabled_'))
            params['lmx_enabled_reload-buttom'].onChange(phase===0)
            return [names.length,!!document.querySelector('#hard-reload-btn'),!!window.lmxCubOff,!!window.rating_plugin]
        },phase)
        assert.deepEqual(state,[12,phase===1,false,false])
    }
    assert.deepEqual(errors,[])
    console.log('Module switches: off, on and off verified across reloads')
    await page.close()
}
;(async()=>{
    const browser=await chromium.launch()
    try {
        for (const list of [files,groups,['dist/iskra-lite.js']]) {
            await run(browser,false,list)
            await run(browser,true,list)
        }
        await switches(browser)
    } finally { await browser.close() }
})().catch(err=>{console.error(err);process.exitCode=1})
