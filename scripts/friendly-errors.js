/*! Friendly Errors, adapted for ISKRA from https://github.com/anteaterantibus-tech/Lampa-toolkit/blob/main/friendly-errors.js
MIT License

Copyright (c) 2026 Lampa Toolkit contributors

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
(function friendlyErrors(){
    'use strict';
    if (!window.Lampa || window.__friendlyErrorsInstalled) return;

    const messages = {
        401:'Войдите в аккаунт источника и повторите попытку.',
        403:'Источник отказал в доступе. Проверьте авторизацию или выберите другой источник.',
        404:'Материал не найден. Выберите другой источник.',
        408:'Источник не ответил вовремя. Повторите попытку.',
        429:'Слишком много запросов. Повторите попытку через несколько минут.',
        500:'Ошибка на стороне источника. Попробуйте позже.',
        502:'Источник временно недоступен. Повторите попытку позже.',
        503:'Источник временно недоступен. Попробуйте позже или выберите другой.',
        504:'Источник не ответил вовремя. Попробуйте ещё раз или смените источник.'
    };
    function clean(text){
        if (typeof text!=='string'||!text) return text;
        // Never parse entire network responses or quote their contents in the UI.
        const s=text.slice(0,2048).trim();
        const page=/(?:<|&lt;)(?:!doctype\s+html|html|head|body|title|script|form|meta)\b/i.test(s);
        const json=/^(?:\{\s*"|\[\s*\{)/.test(s)||s.length>256&&/^\[\s*(?:"|\d+\s*,)/.test(s);
        const fragment=/^(?:<|&lt;)(?:div|p|h[1-6]|pre)\b/i.test(s);
        const raw=page||json||fragment;
        if(raw&&/captcha|cf-chl|just a moment|anubis|проверяем, что вы не бот|checking your browser/i.test(s))
            return 'Источник просит пройти проверку. Откройте его в браузере или выберите другой.';
        if(raw&&/loginform|type=["']password|authorization required|требуется авторизация/i.test(s))
            return 'Требуется вход. Проверьте аккаунт в настройках источника.';

        const http=/(?:\bhttp(?:\/\d(?:\.\d)?)?(?:\s+error)?|\berror|ошибка(?: сервера)?|(?:status(?:code)?|code)")["'\s:=–-]*(\d{3})\b/i.exec(s);
        const code=http?http[1]:page||fragment?(/\b(40[1348]|429|50[0234])\b/.exec(s)||[])[1]:null;
        if(code&&messages[code])return messages[code]+' ('+code+')';
        if(/^(?:401 unauthorized|403 forbidden|404 not found|408 request timeout|429 too many requests|500 internal server error|502 bad gateway|503 service unavailable|504 gateway time-?out)\b/i.test(s))
            return messages[s.slice(0,3)]+' ('+s.slice(0,3)+')';
        if(/^(?:service unavailable|bad gateway|internal server error|gateway time-?out)\b/i.test(s))
            return 'Источник временно недоступен. Повторите попытку позже.';
        if(/^(?:(?:typeerror|error|net:)\s*:\s*)?(?:failed to fetch|networkerror|network error|err_(?:internet_disconnected|name_not_resolved|connection_reset|connection_refused))\b/i.test(s))
            return 'Не удалось подключиться к источнику. Проверьте сеть и повторите попытку.';
        if(/^(?:timeout|request timed out|etimedout|net::err_(?:connection_)?timed_out)\b/i.test(s))
            return messages[408];
        if(page||json||fragment&&/(?:error|ошибка|gateway|unavailable|cloudflare)/i.test(s))
            return 'Источник прислал неожиданный ответ. Повторите попытку или выберите другой источник.';
        return text;
    }

    // Only observe dynamic text inside an error description, never the whole page.
    function observe(node,changed){
        if(!node)return;
        if(changed)node.classList.add('iskra-error');
        if(!window.MutationObserver)return;
        const observer=new MutationObserver(()=>{
            if(node.childElementCount){node.classList.remove('iskra-error');return;}
            const before=node.textContent,after=clean(before);
            node.classList.toggle('iskra-error',after!==before);
            if(after!==before){
                node.textContent=after;
                observer.takeRecords();
            }
        });
        observer.observe(node,{childList:true});
    }
    function install(){
        const noty=Lampa.Noty;
        if(noty&&typeof noty.show==='function'&&!noty.__friendlyErrors){
            const show=noty.show;
            noty.show=function(){
                if(arguments.length)arguments[0]=clean(arguments[0]);
                return show.apply(this,arguments);
            };
            noty.__friendlyErrors=true;
        }
        const tpl=Lampa.Template;
        if(!tpl||tpl.__iskraErrors)return;
        for(const method of ['get','js']){
            const original=tpl[method];
            if(typeof original!=='function')continue;
            tpl[method]=function(name,params){
                if(name!=='empty'&&name!=='list_empty'&&name!=='error'&&name!=='empty_filter')
                    return original.apply(this,arguments);
                const key=name==='error'||name==='empty_filter'?'text':'descr';
                if(params&&typeof params[key]==='string'){
                    const value=clean(params[key]);
                    if(value!==params[key])arguments[1]=Object.assign({},params,{[key]:value});
                }
                const result=original.apply(this,arguments);
                if(result&&typeof result!=='string'){
                    const root=result.nodeType?result:result[0];
                    if(root&&root.querySelector)observe(root.querySelector('.empty__descr,.error__text,.empty-filter__subtitle'),arguments[1]!==params);
                }
                return result;
            };
        }
        tpl.__iskraErrors=true;
    }
    install();
    if(!window.appready&&Lampa.Listener&&Lampa.Listener.follow)
        Lampa.Listener.follow('app',e=>{if(e.type==='ready')install();});
})();
