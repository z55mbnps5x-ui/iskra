// Included in the two bundles by build.cjs. No requests until a user follows the link.
module.exports = function friday(component) {
    const icon = '<svg style="width:1.15em;height:1.15em;margin-right:.45em;vertical-align:-.2em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2 3.8 5.4v5.3c0 5.4 3.8 9.1 8.2 11.3 4.4-2.2 8.2-5.9 8.2-11.3V5.4L12 2Z"/><path d="M10 16V8h6m-6 4h4"/></svg>'
    function open() {
        if (!Lampa.Modal || $('.lmx-friday-qr').length) return
        const trigger = this
        const prev = Lampa.Controller.enabled().name
        // Static QR for https://fvpn.pro/ with a four-module quiet zone.
        const rows = ["1111111011110110101111111","1000001001111111001000001","1011101011101101001011101","1011101010011110001011101","1011101001000111001011101","1000001010000111101000001","1111111010101010101111111","0000000011110010000000000","0101011110010001111101101","0111110100100010101000001","0000001011000000011100011","1110100010010010001010000","1110011110011000011001011","0001110010101000001101101","1011111011101100111110101","0111110110110101010010010","1100101010100010111111100","0000000010101000100011001","1111111010011111101011011","1000001010011010100011100","1011101000101000111111011","1011101011001001100111100","1011101001110101100110101","1000001010100111111001000","1111111000110000100100011"]
        const size = rows.length + 8
        let path = ''
        rows.forEach(function (row, y) {
            row.replace(/1+/g, function (run, x) {
                path += 'M' + (x + 4) + ' ' + (y + 4) + 'h' + run.length + 'v1h-' + run.length + 'Z'
                return run
            })
        })
        const box = $('<div class="lmx-friday-qr" style="text-align:center"></div>')
        box.append('<svg viewBox="0 0 '+size+' '+size+'" role="img" aria-label="https://fvpn.pro/" shape-rendering="crispEdges" style="display:block;width:17em;max-width:100%;max-height:43vh;margin:0 auto 1em"><rect width="100%" height="100%" fill="white"/><path fill="black" d="'+path+'"/></svg>')
        box.append('<a href="https://fvpn.pro/" target="_blank" rel="noopener noreferrer" style="font-size:1.5em;font-weight:700;color:var(--lmx-accent,#ffffff)">fvpn.pro</a><div style="margin-top:.45em;line-height:1.4">Наведите камеру телефона на QR-код</div>')
        function close() {
            Lampa.Modal.close()
            Lampa.Controller.toggle(prev)
            if (trigger && trigger.nodeType===1 && document.body.contains(trigger)) Lampa.Controller.collectionFocus(trigger, $(trigger).parent())
        }
        Lampa.Modal.open({title:'Friday VPN',html:box,size:'small',align:'center',onBack:close,
            buttons:[{name:'Закрыть',onSelect:close}]})
    }
    const hidden = () => {
        const value = Lampa.Storage.get('lmx_hide_friday',false)
        return value===true || value==='true' || value===1
    }
    function sync(){
        document.body.classList.toggle('lmx-hide-friday',hidden())
    }
    const style=document.createElement('style')
    style.textContent='.lmx-hide-friday .lmx-friday-card,.lmx-hide-friday .lmx-friday{display:none!important}'
    document.head.appendChild(style)
    sync()
    ;[component].forEach(function(place){
        Lampa.SettingsApi.addParam({
            component:place, param: {name: 'lmx_friday_'+place, type: 'static'},
            field: {name: 'Friday VPN · fvpn.pro', description: 'Попробовать бесплатно · Открыть QR-код'},
            onRender: function (item) {
                item.addClass('lmx-friday').on('hover:enter', open)
                item.find('.settings-param__name').prepend(icon)
            }
        })
    })
    Lampa.SettingsApi.addParam({
        component:component,param:{name:'lmx_hide_friday',type:'trigger',default:false},
        field:{name:'Скрыть предложения Friday VPN',description:'В карточках, настройках и при сбоях сети'},
        onChange(value){ Lampa.Storage.set('lmx_hide_friday',value);sync() }
    })
    // Only attach a suggestion to a failed TMDB catalogue, never over a running player.
    let lastFailure=0
    Lampa.Listener.follow('request_error',function(e){
        const url=e.params && e.params.url
        if(!url || e.exception==='abort' || e.error && e.error.statusText==='abort')return
        if(/\/3\/(discover|movie|trending|tv)\//.test(url) &&
            (e.exception==='timeout'||e.error && (e.error.status===0||e.error.status>=500)))lastFailure=Date.now()
    })
    const map=Lampa.Maker && Lampa.Maker.map && Lampa.Maker.map('Main')
    if(map && map.Empty && typeof map.Empty.onEmpty==='function'){
        const original=map.Empty.onEmpty
        map.Empty.onEmpty=function(){
            const result=original.apply(this,arguments)
            if(!hidden() && this.object.source==='tmdb' && Date.now()-lastFailure<45000 && this.empty_class && this.empty_class.addButtons){
                this.empty_class.addButtons([{title:'Проблемы с доступом? Friday VPN',onEnter:()=>open.call(null)}])
            }
            return result
        }
    }
    if (Lampa.Head && Lampa.Head.addIcon) {
        const link=Lampa.Head.addIcon(icon,function(){ if(!hidden())open.call(link[0]) })
        link.addClass('lmx-friday lmx-vpn').attr({'aria-label':'Friday VPN · Попробовать бесплатно',title:'Friday VPN · Попробовать бесплатно'})
        link.append('<span style="font-size:.72em;letter-spacing:.04em;font-weight:600">VPN</span>')
        style.textContent+='.head__action.lmx-vpn,.head__action.lmx-vpn>div{width:auto}.lmx-vpn{display:flex;align-items:center;color:var(--lmx-accent,#ffffff);padding:0 .45em}.lmx-vpn svg{width:1em!important;margin-right:.22em!important}.lmx-vpn.focus{color:#121820}'
    }
    Lampa.Listener.follow('full', function (e) {
        if (e.type !== 'complite' || !e.object || !e.object.activity) return
        const actions = e.object.activity.render().find('.full-start-new__buttons,.full-start__buttons').first()
        if (!actions.length || actions.find('.lmx-friday-card').length) return
        const button = $('<div class="full-start__button selector lmx-friday-card" aria-label="Friday VPN · Попробовать бесплатно"></div>')
        button.append(icon).append('<div style="font-size:.76em;line-height:1.22;white-space:nowrap"><b>Friday VPN</b><div style="font-size:.85em;opacity:.86">Попробовать бесплатно</div></div>')
        button.on('hover:enter',open)
        actions.append(button)
        if (Lampa.Controller.collectionAppend) Lampa.Controller.collectionAppend(button)
    })
}
