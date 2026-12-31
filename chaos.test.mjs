import assert from 'node:assert/strict'
import {Ride,maxSpeed,mireSpeed} from './ride.mjs'
import {Mission,levels} from './missions.mjs'
import {terrain} from './desert.js'
import {Chaos,patchesNear,patchAt,boltWarning,boltRadius} from './chaos.mjs'
import {Blooms,blowRadius} from './weather.mjs'
import {acts} from './deep.mjs'
import {evader} from './autopilot.mjs'
const flat=()=>0
const seeded=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647
const riding=(speed=maxSpeed)=>Object.assign(new Ride(flat),{speed})
// Patches stay where they are and there are both kinds.
{
 const all=[]
 for(let i=-8;i<8;i++)for(let j=-8;j<8;j++){const p=patchAt(i,j);if(p)all.push(p)}
 assert.deepEqual(patchAt(3,-2),patchAt(3,-2))
 assert.equal(patchAt(0,0),null)
 assert(all.some(p=>p.kind==='sink')&&all.some(p=>p.kind==='drum'))
 assert.equal(patchesNear(0,0).length,0)
 assert(patchesNear(600,600).length>0)
}
// Quicksand slows a worm on the surface and lets go of one that jumps.
{
 const sink=patchesNear(600,600).concat(patchesNear(900,300),patchesNear(-700,200)).find(p=>p.kind==='sink')
 const chaos=new Chaos({terrain:flat,random:seeded(5)}),ride=riding()
 Object.assign(ride,{x:sink.x,z:sink.z})
 chaos.step(1/60,ride,null,0,false)
 assert.equal(ride.mire,1)
 assert.deepEqual(chaos.drain().map(e=>e.type),['mire'])
 for(let i=0;i<60;i++){ride.x=sink.x;ride.z=sink.z;ride.advance(1/60,{gas:true})}
 assert.equal(ride.speed,mireSpeed)
 ride.airborne=true
 chaos.step(1/60,ride,null,0,false)
 assert.equal(ride.mire,0)
}
// Drum sand booms once and calls a worm, which comes up and goes again.
{
 const drum=patchesNear(600,600).concat(patchesNear(900,300),patchesNear(-700,200),patchesNear(500,-900)).find(p=>p.kind==='drum')
 const chaos=new Chaos({terrain:flat,random:seeded(9)}),ride=riding()
 Object.assign(ride,{x:drum.x,z:drum.z})
 chaos.step(1/60,ride,null,0,true)
 chaos.step(1/60,ride,null,0,true)
 assert.deepEqual(chaos.drain().map(e=>e.type),['boom','breach'])
 assert(chaos.worm.charging)
 let seen=0
 for(let i=0;i<60*14;i++){
  ride.x+=1000 // Far from it, so that it finds nothing to hit.
  chaos.step(1/60,ride,null,0,false)
  ride.x-=1000
  if(chaos.wild.visible){seen++;assert(chaos.spine.every(Number.isFinite))}
 }
 assert(seen>60*9)
 assert.equal(chaos.worm,null)
 assert.equal(chaos.wild.visible,false)
}
// A wild worm in the way knocks the rider's worm aside, once.
{
 const chaos=new Chaos({terrain:flat,random:seeded(3)}),ride=riding()
 chaos.breach(ride,true)
 const types=[]
 for(let i=0;i<60*12;i++){
  ride.advance(1/60,{gas:true})
  chaos.step(1/60,ride,null,0,false)
  types.push(...chaos.drain().map(e=>e.type))
 }
 assert.deepEqual(types,['breach','bite'])
}
// Lightning only comes in a storm. It warns, then stops a worm it lands on,
// and misses one under the sand.
{
 const chaos=new Chaos({terrain:flat,random:seeded(7)}),ride=riding()
 for(let i=0;i<60*20;i++)chaos.step(1/60,ride,null,.3,false)
 assert.equal(chaos.bolts.length,0)
 for(let i=0;i<60*8&&!chaos.bolts.length;i++)chaos.step(1/60,ride,null,1,false)
 const bolt=chaos.bolts[0]
 assert(bolt&&Math.abs(bolt.left-boltWarning)<.02)
 Object.assign(ride,{x:bolt.x+boltRadius-1,z:bolt.z})
 chaos.nextBolt=99
 for(let i=0;i<60*2;i++)chaos.step(1/60,ride,null,1,false)
 const [event]=chaos.drain()
 assert.equal(event.type,'bolt');assert.equal(event.hit,true)
 assert(ride.speed<maxSpeed/2)
 const under=riding();under.charge=1
 chaos.bolts.push({x:0,z:0,y:0,left:.01,struck:false,seed:0})
 chaos.step(1/60,under,null,1,false)
 assert.equal(chaos.drain()[0].hit,false)
 assert.equal(under.speed,maxSpeed)
}
// A spice blow goes off from further away and leaves small blooms to gather.
{
 const blooms=new Blooms(),ride=new Ride(flat)
 let blow
 for(let x=-2000;x<2000&&!blow;x+=80)for(let z=-2000;z<2000&&!blow;z+=80)blow=blooms.near(x,z).find(b=>b.blow)
 assert(blow)
 Object.assign(ride,{x:blow.x+blowRadius-1,z:blow.z})
 assert.equal(blooms.gather(ride).key,blow.key)
 const small=blooms.near(blow.x,blow.z).filter(b=>b.small)
 assert.equal(small.length,5)
 Object.assign(ride,{x:small[0].x,z:small[0].z})
 assert.equal(blooms.gather(ride).key,small[0].key)
 assert.equal(blooms.count,2)
 ride.time=100
 blooms.gather(ride)
 assert.equal(blooms.near(blow.x,blow.z).filter(b=>b.small).length,0)
}
// The deep desert never ends by itself. It runs more acts as time goes on,
// every position stays finite, and it scores what the rider does.
const deep=levels.findIndex(level=>level.endless)
function survive(pilot,seed,seconds,fps=60){
 const ride=new Ride(terrain);ride.ground=ride.floor(0,0)
 const mission=new Mission(deep,{terrain,random:seeded(seed)}),chaos=new Chaos({terrain,random:seeded(seed+1)})
 const seen=new Set(),stages=new Set()
 let most=0
 for(let i=0;i<seconds*fps&&!mission.done;i++){
  mission.advance(1/fps,ride,pilot(ride,mission.encounter,mission))
  chaos.step(1/fps,ride,mission,i%(40*fps)>20*fps?1:0,false)
  const live=mission.encounter.acts.filter(act=>act.live)
  most=Math.max(most,live.length)
  for(const act of mission.encounter.acts)seen.add(act.id)
  for(const foe of mission.encounter.foes)for(const key of ['x','y','z'])assert(Number.isFinite(foe[key]),foe.kind+' '+key)
  for(const event of mission.drain())if(event.stage)stages.add(event.stage)
  assert(Number.isFinite(ride.x)&&Number.isFinite(ride.height))
 }
 return {mission,seen,stages,most}
}
{
 const idle=survive(()=>({}),11,400).mission
 assert.equal(idle.state,'lost')
 assert.equal(idle.stars,idle.earned.filter(Boolean).length)
 for(const seed of [1,2,3]){
  const {mission,seen,stages,most}=survive(evader(.3,18),seed,260)
  assert(mission.time>45,'lasted '+mission.time)
  assert(seen.size>=3,'acts '+[...seen])
  assert([...stages].every(id=>id in acts))
  assert(most>=2||mission.time<60)
  assert(mission.encounter.points>=0)
  assert.equal(mission.stars,levels[deep].rank.filter(t=>mission.time>=t).length)
  console.log('deep',seed,mission.state,mission.time.toFixed(0)+'s',mission.encounter.points,'points, acts',[...seen].join(' '),'most',most)
 }
}
console.log('Chaos passed')
