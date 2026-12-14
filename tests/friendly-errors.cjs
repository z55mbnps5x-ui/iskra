const assert=require('node:assert/strict')
const {chromium}=require('playwright')
;(async()=>{
    const browser=await chromium.launch()
    try {
        const page=await browser.newPage()
        await page.addScriptTag({path:require.resolve('jquery')})
        await page.evaluate(()=>{
            window.nativeText=$.fn.text
            window.Lampa={Listener:{follow:(key,f)=>window.ready=f},Template:{
                get(name,vars={},raw){
                    const markup='<div class="empty"><div class="empty__descr">'+(vars.descr||'')+'</div><button>Обновить</button></div>'
                    return raw?markup:$(markup)
                },
                js(name,vars){return this.get(name,vars)[0]}
            }}
        })
        await page.addScriptTag({path:'scripts/friendly-errors.js'})
        const results=await page.evaluate(async()=>{
            Lampa.Noty={show(text,params){return [text,params,this===Lampa.Noty]}}
            ready({type:'ready'})
            const before=Lampa.Noty.show
            ready({type:'ready'})
            const same=before===Lampa.Noty.show&&nativeText===$.fn.text
            const test=text=>Lampa.Noty.show(text,{time:700})[0]
            const cases=['<html><title>503 Service Unavailable</title>private</html>',
                'Ошибка 504','HTTP/1.1 403 Forbidden','{"statusCode":429,"debug":"private"}',
                '<form><input type="password"></form>','<html>Just a moment</html>',
                'TypeError: Failed to fetch','net::ERR_CONNECTION_REFUSED',
                '504 Gateway Timeout','<html>'+'private'.repeat(10000), '{"id":404,"foo":"private"}']
            const ordinary=['Добавлено в закладки','Серия 503','<b>Новый сезон</b>','<div>Готово</div>','[4K] 2026',null,7]
            const original={descr:cases[0]}
            const empty=Lampa.Template.get('empty',original)
            const raw=Lampa.Template.get('empty',original,true)
            const untouched=Lampa.Template.get('card',original,true)
            const desc=empty.find('.empty__descr')
            desc.text('HTTP 401')
            await Promise.resolve()
            const login=desc.text()
            desc.text('Серия 504')
            await Promise.resolve()
            return {same,output:cases.map(test),ordinary:ordinary.every(v=>v===test(v)),
                passed:Lampa.Noty.show('OK',{time:700}),login,raw,untouched,original,after:desc.text(),
                button:empty.find('button').text()}
        })
        assert.ok(results.same&&results.ordinary)
        assert.deepEqual(results.passed,['OK',{time:700},true])
        const match=[/503/,/504/,/403/,/429/,/вход/,/проверку/,/сеть/,/сеть/,/504/,/неожиданный/,/неожиданный/]
        results.output.forEach((v,i)=>{assert.match(v,match[i]);assert.doesNotMatch(v,/private|<html>/)})
        assert.match(results.login,/401/)
        assert.match(results.raw,/недоступен/)
        assert.match(results.untouched,/private/)
        assert.match(results.original.descr,/private/)
        assert.equal(results.after,'Серия 504')
        assert.equal(results.button,'Обновить')
        console.log('Friendly Errors OK')
    } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
