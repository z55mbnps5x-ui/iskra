const assert=require('node:assert/strict')
const fs=require('node:fs')
const {draw,weight,similar}=require('../scripts/selection.cjs')()
const provider=require('../scripts/provider.cjs')('2026-12-14')
assert.match(provider.query(2,2026,false,'cursor'),/after:"cursor"/)
const feed=require('../docs/picks.json')
for(const [i,row] of feed.rows.entries()){
    assert.equal(new Set(row.map(c=>c.id)).size,row.length)
    assert.ok(row.length>=20&&row.length<=1000)
    assert.ok(row.every(c=>c.quality==='4K'&&c.score>=7&&c.score<=10&&c.date<=feed.date))
    if(i<2)assert.ok(row.every(c=>c.rank>0&&c.rank<=100))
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
    assert.ok(js.startsWith('// ISKRA — Lampa Plugin 1.4.1'))
    assert.ok(!js.includes('z55mbnps5x-ui/lmx-plus'))
    assert.equal(js,fs.readFileSync('dist/'+file,'utf8'))
}
console.log('Catalog, ranking, discovery, rotation and published bundles OK')
