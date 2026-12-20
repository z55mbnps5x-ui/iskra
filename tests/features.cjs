const assert=require('node:assert/strict')
const fs=require('node:fs')
const {draw,weight,similar}=require('../scripts/selection.cjs')()
const provider=require('../scripts/provider.cjs')('2026-12-14')
assert.match(provider.query(2,2026,false,'cursor'),/after:"cursor"/)
assert.match(provider.query(1),/objectTypes:\[MOVIE\] imdbVotes:\{min:2000\}/)
assert.match(provider.query(2),/objectTypes:\[SHOW\]/)
assert.equal(provider.query().match(/streamingCharts/g).length,1)
function accepted(i,imdbVotes,date='2021-12-14',quality='_4K',tmdbScore=7){
    const content={title:'Test',originalReleaseDate:date,externalIds:{tmdbId:123},scoring:{tmdbScore,imdbVotes},
        posterUrl:'/poster/12/{profile}/abc.{format}'}
    const edge={streamingChartInfo:{rank:1},node:{content,offers:[{presentationType:quality}]}}
    return provider.unpack({data:{['r'+i]:{edges:[edge]}}},i).rows[i].length
}
for(const i of [0,1,2]){
    assert.equal(accepted(i,2000),1)
    for(const n of [1999,undefined,null,'2000',2000.5])assert.equal(accepted(i,n),0)
    assert.equal(accepted(i,2000,'2021-12-13'),i===0?1:0)
    assert.equal(accepted(i,2000,'2026-12-15'),0)
    assert.equal(accepted(i,2000,'2026-12-10','HD'),0)
    assert.equal(accepted(i,2000,'2026-12-10','_4K',6.99),0)
}
const feed=require('../docs/picks.json')
assert.equal(feed.version,2)
assert.equal(feed.rows.length,3)
const cutoff=new Date(feed.date)
cutoff.setUTCFullYear(cutoff.getUTCFullYear()-5)
for(const [i,row] of feed.rows.entries()){
    assert.equal(new Set(row.map(c=>c.id)).size,row.length)
    assert.ok(row.length>=20&&row.length<=1000)
    assert.ok(row.every(c=>c.quality==='4K'&&c.score>=7&&c.score<=10&&c.date<=feed.date))
    assert.ok(row.every(c=>Number.isSafeInteger(c.votes)&&c.votes>=2000))
    if(i===0)assert.ok(row.every(c=>c.rank>0&&c.rank<=100))
    else assert.ok(row.every(c=>!c.rank&&c.date>=cutoff.toISOString().slice(0,10)))
}
const prefs={people:new Map([['A',1]]),taste:new Map(),now:[],saved:new Set(),stopped:new Set()}
const rows=Array.from({length:24},(_,i)=>({id:i,title:'Title '+i+'!',genres:[i%2?'drm':'act'],rank:i+1,votes:100000,score:8}))
assert.ok(weight({...rows[0],directors:['A']},prefs)>weight({...rows[0],actors:['A']},prefs))
assert.ok(similar(rows[0],rows[2])>similar(rows[0],rows[1]))
rows[2].title=rows[0].title+': Next'
const pick=()=>draw(rows,0,new Map(),prefs,[],()=>0)
assert.equal(pick().length,12)
assert.ok(!pick().some(c=>c.id===2))
assert.ok(pick().every((e,i,a)=>!i||e.genres[0]!==a[i-1].genres[0]))
prefs.stopped.add('tmdb:movie:0')
assert.ok(!pick().some(c=>c.id===0))
const avoid=new Map(pick().map(c=>[c.id,1]))
assert.ok(draw(rows,0,avoid,prefs,[]).every(c=>!avoid.has(c.id)))
assert.deepEqual(fs.readdirSync('docs').filter(name=>name.endsWith('.js')),['iskra.js'])
for(const name of ['README.md','docs/index.html']){
    const text=fs.readFileSync(name,'utf8')
    assert.equal(text.split('https://z55mbnps5x-ui.github.io/iskra/iskra.js').length,2)
    assert.ok(!/Lite|jsdelivr|iskra-lite/i.test(text))
}
{
    const file='iskra.js'
    const js=fs.readFileSync('docs/'+file,'utf8')
    assert.ok(js.startsWith('// ISKRA — Lampa Plugin 1.5.1'))
    assert.ok(!js.includes('z55mbnps5x-ui/lmx-plus'))
    assert.equal(js,fs.readFileSync('dist/'+file,'utf8'))
}
console.log('Catalog, ranking, discovery, rotation and published bundles OK')
