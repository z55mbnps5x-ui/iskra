// Refresh metadata only. Publish the entire snapshot or keep the previous one.
const fs=require('node:fs')
const path=require('node:path')
const today=new Date().toISOString().slice(0,10)
const year=Number(today.slice(0,4))
const provider=require('./provider.cjs')(today)
async function page(index,y,cursor,compact=false){
    try {
        const query=provider.query(index,y,compact,cursor)
        const r=await fetch('https://apis.justwatch.com/graphql',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query}),signal:AbortSignal.timeout(26000)})
        if(!r.ok)throw Error('JustWatch '+r.status)
        const json=await r.json()
        if(json.errors)throw Error(json.errors[0].message)
        const info=json.data['r'+index].pageInfo
        return {items:provider.unpack(json,index).rows[index],next:info&&info.hasNextPage&&info.endCursor}
    } catch (e) {
        if(compact)throw e
        await new Promise(resolve=>setTimeout(resolve,2000))
        return page(index,y,cursor,true)
    }
}
async function build(){
    const rows=[(await page(0)).items]
    for(const i of [1,2]){
        const titles=new Map()
        for(let y=year; y>=year-5;y--){
            let cursor
            for(let n=0;n<10;n++){
                const {items,next}=await page(i,y,cursor)
                for(const c of items)titles.set(c.id,c)
                if(!next||next===cursor)break
                cursor=next
                await new Promise(resolve=>setTimeout(resolve,300))
            }
            console.log(i,y,titles.size)
        }
        rows[i]=Array.from(titles.values()).sort((a,b)=>b.score-a.score||b.votes-a.votes).slice(0,1000)
    }
    console.log(today,rows.map(r=>[r.length,r.filter(e=>e.actors.length).length]))
    if(rows.some(r=>r.length<20||r.some(e=>!Number.isFinite(e.score)||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)))) throw Error('Incomplete snapshot, keeping previous data')
    const file=path.resolve(__dirname,'../docs/picks.json')
    const baseline=JSON.parse(fs.readFileSync(process.env.ISKRA_PREVIOUS||file,'utf8'))
    rows.forEach((row,i)=>{
        const previous=baseline.rows[baseline.version===1?[0,2,3][i]:i]
        const old=new Map(previous.filter(c=>c.votes>=2000).map(c=>[c.id,c]))
        if(i>0&&row.length<old.size*.65)throw Error('Incomplete pages, keeping previous data')
        for(const c of row){
            const prev=old.get(c.id)
            if(!prev && (baseline.version===2 || i===0))c.added=today
            else if(prev&&prev.added&&Date.parse(today)-Date.parse(prev.added)<7*86400000)c.added=prev.added
        }
    })
    fs.writeFileSync(file+'.tmp',JSON.stringify({version:2,date:today,country:'US',rows})+'\n')
    fs.renameSync(file+'.tmp',file)
}
build().catch(e=>{console.error(e);process.exitCode=1})
