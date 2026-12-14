// Synthetic 16:9 images for deterministic navigation tests. No requests to artwork providers.
module.exports=function poster(i) {
    const [sky,haze,sea,rock,light] = [
        ['#164462','#f5ae80','#215875','#12243c','#ffefbc'],
        ['#343d7a','#f7a695','#674e71','#282240','#fff7dd'],
        ['#12374d','#75d2ba','#26728c','#102741','#efffd6']
    ][i%3]
    let seed=987+i
    const random=()=>((seed=seed*16807%2147483647)/2147483647)
    const many=(n,fn)=>Array.from({length:n},(_,k)=>fn(k)).join('')
    const stars=many(120,()=>`<circle cx="${random()*960}" cy="${random()*166}" r="${random()*.85}" opacity="${.28+random()*.5}" fill="white"/>`)
    const surface=many(340,k=>{
        const y=random()*200, x=k<110?652+(random()-.5)*(y+36):random()*960
        return `<path d="M${x} ${327+y}h${random()*44+1}" stroke="${k<110?light:sky}" stroke-width="${random()*2}" opacity="${.1+random()*.45}"/>`
    })
    const peaks=many(4,n=>{
        const base=245+n*28
        const coords=many(88,k=>`L${k*12} ${base-40*Math.sin(k*.25+n*2)-random()*23-(i%3===1?34:0)}`)
        return `<path d="M0 437 ${coords} L960 437Z" fill="${rock}" opacity="${.18+n*.13}"/>`
    })
    const clouds=many(13,k=>`<ellipse cx="${random()*960}" cy="${110+random()*137}" rx="${random()*160}" ry="${random()*3}" fill="${light}" opacity=".21"/>`)
    const beacon=`<path fill="${rock}" d="M459 380l80-28 92-8 64-35 45-9 38-18 25 6 50-16 21 9 86-47v306H790l-89-103-155-19-22-20 114-5Z"/>
    <g transform="translate(749,168)"><path d="M-21 139l12-111h20l12 111Z" fill="${light}"/><path d="M2 28h9l12 111H4Z" fill="#97514e"/>
    <path d="M-12 57h27l2 20h-31Z" fill="#af4739"/><path fill="${rock}" d="M-17 26h34v6h-34ZM-15 10L0-1l15 11ZM-10 11h20v15h-20ZM-4 108h8v24h-8ZM-3 40h5v9h-5ZM-4 88h6v9h-6Z"/>
    <path fill="${light}" d="M-8 12H7v12H-8Z"/><path fill="url(#beam)" d="M-7 12L-304-10v71L-7 23Z"/>
    <path stroke="${rock}" stroke-width="2" d="M0 0v-14M-15 27v-8h30v8"/>
    <path fill="#edb18d" d="M24 113h51v20H24z"/><path fill="${rock}" d="M18 115l13-16h38l12 16zM45 119h9v12h-9z"/></g>`
    const balloon=`<g transform="translate(736 170)"><path d="M-14 40L-5 65H6l8-25" stroke="${rock}" stroke-width="1" fill="none"/><path d="M-6 63H6L5 73H-5Z" fill="${rock}"/>
    <path d="M-12 48C-139-88 139-88 12 48Z" fill="#bc4f38"/><path d="M-8 48C-88-88 88-88 8 48Z" fill="${light}"/><path d="M-4 48C-34-88 34-88 4 48Z" fill="#f98349"/></g>`
    const sail=`<g transform="translate(688 334)"><path fill="${light}" d="M3-122L51-16H3ZM-3-106V-16H-35Q-10-52-3-106Z"/><path d="M-51-10H61L44 0H-36Z" fill="${rock}"/><path stroke="${rock}" stroke-width="3" d="M0-126V-9"/></g>`
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="810" viewBox="0 0 960 540">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".85" stop-color="${haze}"/></linearGradient>
    <linearGradient id="ocean" x2="0" y2="1"><stop stop-color="${haze}"/><stop offset=".22" stop-color="${sea}"/><stop offset="1" stop-color="${rock}"/></linearGradient>
    <radialGradient id="sun"><stop stop-color="${light}"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>
    <linearGradient id="beam"><stop stop-color="white" stop-opacity="0"/><stop offset="1" stop-color="${light}" stop-opacity=".85"/></linearGradient></defs>
    <path fill="url(#sky)" d="M0 0H960V340H0Z"/>${stars}<circle cx="664" cy="186" r="152" fill="url(#sun)" opacity=".6"/><circle cx="664" cy="186" r="43" fill="${light}"/>${clouds}${peaks}
    <path fill="url(#ocean)" d="M0 325H960V540H0Z"/>${surface}${[beacon,balloon,sail][i%3]}
    <g stroke="${rock}" stroke-width="1.6" fill="none">${many(7,n=>`<path transform="translate(${500+random()*105},${118+random()*65}) scale(${random()+.5})" d="M-9-3Q-3-3 0 2Q3-4 10-4"/>`)}</g></svg>`
}
