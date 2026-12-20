// node scripts/build.cjs — автономные варианты для установки по URL.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = path.resolve(__dirname, '..')
const output = path.join(root, 'dist')
const catalog = ['proxymx', 'trash-filter']
const ui = ['interface', 'movie-card', 'color', 'rating', 'notrailer', 'lmx-home']
const tools = ['reload-buttom', 'welcome']
const all = ['cuboff', ...catalog, ...ui, ...tools, 'local']
const extraOptions = {
    'track_remember': ['Запоминание дорожек', 'Озвучка и субтитры между сериями во встроенном плеере'],
    'adaptive_subs': ['Адаптивные субтитры', 'Яркость субтитров для HDR и Dolby Vision'],
    'autoskip': ['Пропуск заставок', 'Внешние базы таймкодов получают идентификаторы контента'],
    'who-watching': ['Кто смотрит?', 'Выбор при запуске для двух и более профилей CUB'],
    'fav-sort': ['Сортировка закладок', 'Кнопка фильтра на экране закладок'],
    'trakt-russian-titles': ['Перевод названий Trakt', 'Требуется установленный TraktTV. Переводы загружаются из TMDB']
}
const options = {
    'lmx-home': ['Экран и подборки', 'Акцентный цвет, календарь, прогресс, рекомендации и метки качества'],
    cuboff: ['CUB OFF', 'Блокировать прероллы и баннеры CUB. После изменения перезапустите Lampa'],
    proxymx: ['Прокси TMDB', 'Сохранять настройки Lampa и при сбое прямого доступа использовать резервный сервер CUB'],
    'trash-filter': ['Фильтр каталога', 'Отбирать фильмы и сериалы по языку, дате и оценкам'],
    interface: ['Главный экран', 'Широкие карточки, описание и фон выбранного фильма'],
    'movie-card': ['Карточка фильма', 'Оформление Applecation в режиме ТВ'],
    color: ['Цветные оценки', 'Выделять оценки на постерах'],
    rating: ['Кинопоиск и IMDb', 'Загружать оценки в карточке. Их видимость также зависит от настроек Applecation'],
    notrailer: ['Скрывать трейлеры', 'Убирать кнопку трейлера из карточки'],
    'reload-buttom': ['Кнопка перезагрузки', 'Добавить в шапку кнопку очистки кэша и перезагрузки'],
    welcome: ['Город при запуске', 'Получать город и провайдера через ipapi.co один раз за сеанс'],
    local: ['Импорт закладок', 'Добавить в настройки импорт из CUB']
}

// Only components bundled with ISKRA use this adapter. Native settings stay intact.
function lmxSection({component,name}) {
    if (!Lampa.Settings || !Lampa.Settings.create || !Lampa.Template)
        return Lampa.SettingsApi.addComponent({component,name})
    Lampa.Template.add('settings_'+component,'<div></div>')
    const titles={lmx_modules:'Модули и доступ',lmx_home:'Фильтры контента',applecation_settings:'Карточка фильма',
        track_remember:'Дорожки плеера',adaptive_subs:'Адаптивные субтитры',skip_intro:'Пропуск заставок',bookmarks_sync:'Импорт закладок'}
    if(component!=='lmx_home'){
        const section=['track_remember','adaptive_subs','skip_intro'].includes(component)?'player':'advanced'
        lmxSection[section].push({title:titles[component]||name,component})
        return
    }
    Lampa.SettingsApi.addParam({component:'lmx',param:{name:'lmx_section_'+component,type:'static'},
        field:{name:titles[component]||name},
        onRender(item){
            item.attr('data-lmx-section',component).find('.settings-param__name').append('<span style="float:right;opacity:.55">›</span>')
            item.on('hover:enter',function(){
                const index=item.parent().find('.selector').index(item)
                Lampa.Controller.enabled().controller.back()
                Lampa.Settings.create(component,{onBack:()=>Lampa.Settings.create('lmx',{last_index:index})})
            })
        }
    })
}

function controlPanel(modules, friday) {
    if (window.__lmxControlPanel) return
    window.__lmxControlPanel = true
    function register() {
        if (!Lampa.SettingsApi) return
        const component = 'lmx_modules'
        Lampa.SettingsApi.addComponent({
            component: 'lmx', name: 'ISKRA',
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/></svg>'
        })
        lmxSection({component,name:'Модули'})
        Lampa.SettingsApi.addParam({
            component:'lmx',param:{name:'lmx_version',type:'title'},field:{name:'ISKRA 1.5.0'}
        })
        for(const section of ['player','advanced']){
        if(section==='player'&&!modules.track_remember)continue
        const title=section==='player'?'Настройки плеера':'Дополнительно'
        Lampa.SettingsApi.addParam({
            component:'lmx',param:{name:'lmx_'+section,type:'static'},field:{name:title},
            onRender(item){
                item.attr('data-lmx-section',section).on('hover:enter',function(){
                    const index=item.parent().find('.selector').index(item)
                    const restore=()=>Lampa.Controller.toggle('settings_component')
                    const items=lmxSection[section].slice()
                    if(!items.length)return Lampa.Noty.show('Включите модули плеера в разделе «Дополнительно»')
                    Lampa.Select.show({title,items,onBack:restore,onSelect(entry){
                        restore()
                        Lampa.Controller.enabled().controller.back()
                        Lampa.Settings.create(entry.component,{onBack:()=>Lampa.Settings.create('lmx',{last_index:index})})
                    }})
                })
            }
        })
        }
        Lampa.SettingsApi.addParam({
            component: component, param: {name: 'lmx_note', type: 'title'},
            field: {name: 'ISKRA 1.5.0 · Изменения вступят в силу после перезапуска Lampa'}
        })
        Object.keys(modules).forEach(function (name) {
            if (name === 'proxymx') friday(component)
            const key = 'lmx_enabled_' + name
            Lampa.SettingsApi.addParam({
                component: component,
                param: {name: key, type: 'trigger', default: true},
                field: {name: modules[name][0], description: (window.__lmxFaults.includes(name)?'Ошибка запуска. Выключите и включите модуль для повтора. ':'')+modules[name][1]},
                onChange: function (value) {
                    try {localStorage.removeItem('iskra_150_fail_'+name)}catch(e){}
                    Lampa.Storage.set(key, value === true || value === 'true' || value === 1)
                }
            })
        })
    }
    if (window.appready) register()
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') register() })
}

function safeModule(name,boot) {
    const key='iskra_150_fail_'+name
    let failures=0
    try { failures=Number(localStorage.getItem(key))||0 } catch(e){}
    if (failures>=2) {
        window.__lmxFaults.push(name)
        return
    }
    try {
        boot()
        if(failures)try {localStorage.removeItem(key)}catch(e){}
    } catch (error) {
        window.__lmxFaults.push(name)
        try {localStorage.setItem(key,String(failures+1))}catch(e){}
        console.error('[ISKRA]',name,error)
    }
}
function enabled(name) {
    const key = 'lmx_enabled_' + name
    const value = window.Lampa && Lampa.Storage ? Lampa.Storage.get(key, true) : localStorage.getItem(key)
    return value !== false && value !== 'false' && value !== 0 && value !== '0'
}

function source(name) {
    const src = fs.readFileSync(path.join(root, extraOptions[name] ? 'vendor' : '.', name + '.js'), 'utf8').trim().replace(/\r\n/g, '\n')
    new vm.Script(src, {filename: name+'.js'})
    return src
}

function build(file, modules, panel = false) {
    const chunks = ['// ISKRA · ' + modules.join(', '), "(function () {\n'use strict';"]
    if (panel) {
        const active = {}
        modules.forEach(name => { active[name] = options[name] || extraOptions[name] })
        chunks.push("if(window.__lmxBundle) return; window.__lmxBundle = true; window.__lmxFaults=[];")
        chunks.push(safeModule.toString(),enabled.toString(),lmxSection.toString(),'lmxSection.advanced=[];lmxSection.player=[];')
        const friendly = fs.readFileSync(path.join(__dirname,'friendly-errors.js'),'utf8')
        chunks.push("safeModule('friendly-errors',function(){\n"+friendly+"\n});")
        chunks.push('try { (' + controlPanel.toString() + ')(' + JSON.stringify(active) + ', ' + require('./friday.cjs').toString() +
            ") } catch (error) { console.error('[ISKRA] settings', error) }")
    }
    for (const name of modules) {
        let code = source(name)
        if(panel)code=code.replace(/(?:Lampa\.SettingsApi|api)\.addComponent\(/g, 'lmxSection(')
        if (name === 'lmx-home') {
            code = code.replace('/*ISKRA_PROVIDER*/ null', () => require('./provider.cjs').toString())
            code = code.replace('/*ISKRA_SELECTION*/ null',()=> '('+require('./selection.cjs').toString()+')()')
            const seed = JSON.parse(fs.readFileSync(path.join(root,'docs','picks.json'),'utf8'))
            seed.rows = seed.rows.map((row,i)=>row.filter(e=>e.votes>=2000).slice(0,i===0?54:64).map(e=>{
                const {original,countries,actors,directors,providers,...rest}=e
                return {...rest,countries,actors:actors.slice(0,2),directors:directors.slice(0,1),providers:providers.slice(0,1)}
            }))
            code = code.replace('/*ISKRA_CATALOG*/ null', () => JSON.stringify(seed).replace(/</g,'\\u003c'))
        }
        if (name === 'fav-sort') {
            // Оценки уже загружает rating.js. Не запрашивать лишний kp/ratings.json.
            const marker = 'var KP_URL = (function () {'
            if (!code.includes(marker)) throw Error('Check fav-sort integration')
            code = code.replace(marker, 'var KP_URL = false && (function () {')
        }
        if (panel && name === 'cuboff') {
            // В общей сборке за трейлеры отвечает только переключатель notrailer.
            if (!code.includes('trailers: true,')) throw Error('Check CUB trailer settings')
            code = code.replace('trailers: true, ', '')
        }
        const lazy=panel && ['fav-sort','trakt-russian-titles'].includes(name)
        if(lazy) chunks.push("(function(boot){if(window.requestIdleCallback) window.requestIdleCallback(boot,{timeout:450}); else setTimeout(boot,80)})(function(){")
        chunks.push('// ' + name + '.js\ntry {\n' +
            (panel ? "if (enabled('" + name + "')) safeModule('" + name + "',function(){\n" : '') +
            code + '\n;' + (panel ? '\n});' : '') +
            "\n} catch (error) { if(window.__lmxFaults) window.__lmxFaults.push('" + name + "'); console.error('[ISKRA] " + name + "', error) }")
        if(lazy) chunks.push('});')
    }
    chunks.push('})();\n')
    const result = '// ISKRA — Lampa Plugin 1.5.0\n'+require('terser').minify_sync(chunks.join('\n'),{
        compress:false,mangle:true,format:{comments:/^!/}
    }).code+'\n'
    new vm.Script(result, {filename: file})
    const dest = path.join(output, file)
    fs.mkdirSync(path.dirname(dest), {recursive:true})
    fs.writeFileSync(dest, result)
}

build('iskra-lite.js', all, true)
build('iskra.js', all.concat(Object.keys(extraOptions)), true)
build('modules/iskra-ui.js', ui)
build('modules/iskra-catalog.js', catalog)
build('modules/iskra-tools.js', tools)
for (const name of ['cuboff', 'local']) {
    fs.copyFileSync(path.join(root, name + '.js'), path.join(output, 'modules', name + '.js'))
}

// Only publish the complete plugin. The other builds exercise modules in isolation.
if (process.argv.includes('--publish-files')) {
    fs.copyFileSync(path.join(output,'iskra.js'),path.join(root,'docs','iskra.js'))
}
