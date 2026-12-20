// Device and snapshot builder share one schema, filter and parser.
module.exports = function provider(date) {
    const year=Number(date.slice(0,4))
    const types=['MOVIE','MOVIE','SHOW']
    const cutoff=new Date(date)
    cutoff.setUTCFullYear(year-5)
    const since=cutoff.toISOString().slice(0,10)
    function query(index,release,compact,cursor){
        const extra=compact?'':'productionCountries credits(role:ACTOR){name} directors:credits(role:DIRECTOR){name}'
        return '{'+types.map((type,i)=>{
            if(index!=null && index!==i)return ''
            const after=cursor?' after:'+JSON.stringify(cursor):''
            const method = i===0
                ? 'streamingCharts(country:US first:100 filter:{objectType:'+type+' category:MONTHLY_POPULARITY_SAME_CONTENT_TYPE}){edges{ streamingChartInfo{rank}'
                : 'popularTitles(country:US first:100'+after+' filter:{objectTypes:['+type+'] '+(compact?'':'imdbVotes:{min:2000} ')+'presentationTypes:[_4K] releaseYear:{min:'+(release||year-5)+(release?' max:'+release:'')+'}}){pageInfo{endCursor hasNextPage} edges{'
            return 'r'+i+':'+method+'node{offers(country:US platform:WEB){presentationType '+(compact?'':'package{clearName}')+'} content(country:US language:ru){title ... on MovieOrShowContent{originalTitle '+extra+'} originalReleaseDate posterUrl backdrops{backdropUrl} runtime externalIds{tmdbId} genres{shortName} scoring{tmdbScore imdbVotes '+(compact?'':'imdbScore')+'}}}}}'
        }).join(' ')+'}'
    }
    function unpack(result,index){
        const rows=types.map((type,i)=>{
            if(index!=null && index!==i)return []
            const output=[],seen=new Set()
            result.data['r'+i].edges.forEach(e=>{
                const node=e && e.node,c=node && node.content
                if(!c||!c.externalIds||!c.scoring||!c.title||!c.originalReleaseDate||c.originalReleaseDate>date)return
                if(!Number.isSafeInteger(c.scoring.imdbVotes)||c.scoring.imdbVotes<2000)return
                const id=Number(c.externalIds.tmdbId),score=c.scoring.tmdbScore
                if(!Number.isSafeInteger(id)||id<1||seen.has(id)||!(score>=7&&score<=10)||!(node.offers||[]).some(o=>o&&o.presentationType==='_4K'))return
                const image=(c.backdrops&&c.backdrops[0]&&c.backdrops[0].backdropUrl)||c.posterUrl
                const path=/^\/(backdrop|poster)\/(\d+)\/\{profile\}\/([\w-]+)\.\{format\}$/.exec(image)
                const rank=i===0 && e.streamingChartInfo && e.streamingChartInfo.rank
                if(!path || (i>0 ? c.originalReleaseDate<since : !(rank>0&&rank<=100)))return
                const names=(people,n)=>(people||[]).slice(0,n).map(p=>p.name).filter(Boolean)
                output.push({id,title:c.title,original:c.originalTitle||c.title,date:c.originalReleaseDate,score,
                    rank:rank||0,imdb:c.scoring.imdbScore||0,votes:c.scoring.imdbVotes,minutes:c.runtime||0,
                    countries:c.productionCountries||[],actors:names(c.credits,4),directors:names(c.directors,2),
                    providers:[...new Set((node.offers||[]).filter(o=>o&&o.presentationType==='_4K'&&o.package).map(o=>o.package.clearName))].slice(0,3),
                    genres:(c.genres||[]).map(g=>g.shortName),image:path[1]+'/'+path[2]+'/'+path[3],quality:'4K'})
                seen.add(id)
            })
            if(i>0) output.sort((a,b)=>b.score-a.score||b.votes-a.votes)
            return output
        })
        return {version:2,date,country:'US',rows}
    }
    return {query,unpack}
}
