// Pure ranking functions, also used in the offline bundle.
module.exports = function selection(){
    const names=e=>(e.actors||e.people||[]).concat(e.directors||[])
    function family(e){
        return String(e.title||e.original).toLowerCase().split(/: | — | - /)[0]
            .replace(/\s+(?:(?:part|chapter|часть)\s+)?(?:[2-9]|ii|iii|iv|vi{0,3})$/i,'').trim()
    }
    function weight(e,p){
        function max(keys,table){
            let result=0
            if(table.size)for(const key of keys)result=Math.max(result,table.get(key)||0)
            return result
        }
        return .26*max(e.genres,p.taste)+.34*max(e.actors||e.people||[],p.people)+
            .54*max(e.directors||[],p.people)+(e.genres.some(g=>p.now.includes(g))?.15:0)
    }
    function similar(e,anchor){
        const common=names(anchor)
        return e.genres.filter(g=>anchor.genres.includes(g)).length+
            names(e).filter(n=>common.includes(n)).length*1.6
    }
    function draw(all,index,avoid,p,occupied,random=Math.random){
        const items=all.map(c=>{
            const rank=index===0?1-c.rank/100:(c.score-7)/2+Math.min(1,Math.log10(1+c.votes)/5)*.6
            const key='tmdb:'+(index===2?'tv:':'movie:')+c.id
            const match=weight(c,p)
            const penalty=(p.stopped.has(key)?1.2:0)+(c.imdb>0&&c.imdb<6.5?1:0)
            return {c,seen:avoid.get(c.id)||0,family:family(c),
                merit:rank+match+random()*.65+(p.saved.has(key)?.45:0)-penalty,
                discovery:c.score/2-match*.7+(c.votes<20000?.5:0)+random()*.4-penalty}
        })
        const batch=[],families=new Set(occupied.map(family))
        const size=Math.min(12,items.length)
        const explore=Math.round(size*.2),slots=new Set()
        for(let i=0;i<explore;i++)slots.add(Math.floor((i+.7)*size/explore))
        while(batch.length<size){
            const field=slots.has(batch.length)?'discovery':'merit'
            const prev=batch[batch.length-1]
            let best=-1,score=-Infinity
            for(let j=0;j<items.length;j++){
                const v=items[j]
                const value=v[field]-(prev&&prev.genres[0]&&prev.genres[0]===v.c.genres[0]?4:0)
                    -(families.has(v.family)?8:0)
                if(best<0||v.seen<items[best].seen||(items[best].seen===v.seen&&value>score)){
                    best=j
                    score=value
                }
            }
            const entry=items.splice(best,1)[0]
            batch.push(entry.c)
            families.add(entry.family)
        }
        return batch
    }
    return {weight,similar,draw,family}
}
