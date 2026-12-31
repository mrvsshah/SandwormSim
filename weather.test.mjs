import assert from 'node:assert/strict'
import {Ride,maxSpeed,surgeSpeed} from './ride.mjs'
import {Storm,Blooms,darkness,orbAt,dayLength,day,gale,bloomRadius} from './weather.mjs'
const flat=()=>0
// The day runs from light to dark and back, without a jump at midnight or noon.
assert.equal(darkness(0),0)
assert.equal(darkness(day.light+day.dusk+1),1)
assert.equal(darkness(dayLength),0)
for(let t=0;t<2*dayLength;t+=.5){
 const a=darkness(t),b=darkness(t+.5)
 assert(a>=0&&a<=1&&Math.abs(a-b)<.08,'jump at '+t)
}
// The sun and the moon stand in the same place and sink between the two.
{
 const sun=[-.86,.297,.421]
 for(const night of [0,1])orbAt(sun,night).forEach((v,i)=>assert(Math.abs(v-sun[i]/Math.hypot(...sun))<.01))
 assert(orbAt(sun,.5)[1]<-.15)
 for(let n=0;n<=1;n+=.05)assert(Math.abs(Math.hypot(...orbAt(sun,n))-1)<1e-6)
}
// A storm builds, pushes across the heading and blows itself out.
{
 const storm=new Storm(()=>.5)
 for(let i=0;i<600;i++)storm.step(.1,0,false)
 assert.equal(storm.strength,0)
 for(let i=0;i<1200&&!storm.active;i++)storm.step(.1,0,true)
 assert(storm.active)
 for(let i=0;i<80;i++)storm.step(.1,0,true)
 assert.equal(storm.strength,1)
 const [x,z]=storm.push
 assert(Math.abs(x)>Math.abs(z)&&Math.hypot(x,z)<=gale)
 for(let i=0;i<600;i++)storm.step(.1,0,true)
 assert.equal(storm.active,false)
 assert.equal(storm.strength,0)
 // One called by the rider stays until it is sent away.
 storm.toggle(1)
 for(let i=0;i<3000;i++)storm.step(.1,1,false)
 assert.equal(storm.strength,1)
 storm.toggle(1)
 for(let i=0;i<200;i++)storm.step(.1,1,false)
 assert.equal(storm.strength,0)
}
// Wind moves a worm under way, not one at rest or under the sand.
{
 const drift=(keys,setup=()=>{})=>{
  const ride=new Ride(flat)
  ride.windX=gale
  for(let i=0;i<60*6;i++){setup(ride);ride.advance(1/60,keys)}
  return ride.x
 }
 assert.equal(drift({}),0)
 assert(drift({gas:true})>8)
 assert(drift({gas:true,dive:true})<drift({gas:true})/3)
}
// Blooms stay where they are, are gathered once from the surface and give a rush.
{
 const blooms=new Blooms(),ride=new Ride(flat)
 const first=blooms.near(0,0)[0]
 assert.deepEqual(new Blooms().near(0,0)[0],first)
 assert(Math.hypot(first.x,first.z)>30)
 Object.assign(ride,{x:first.x+bloomRadius+1,z:first.z})
 assert.equal(blooms.gather(ride),null)
 ride.x=first.x
 ride.charge=1
 assert.equal(blooms.gather(ride),null)
 ride.charge=0
 assert.equal(blooms.gather(ride).key,first.key)
 assert.equal(blooms.gather(ride),null)
 assert.equal(blooms.count,1)
 blooms.reset()
 assert.equal(blooms.near(0,0)[0].taken,undefined)
 // The rush lifts the top speed for a while, then it settles back.
 const fast=new Ride(flat)
 for(let i=0;i<60*5;i++)fast.advance(1/60,{gas:true})
 assert.equal(fast.speed,maxSpeed)
 fast.surge=4
 for(let i=0;i<60*3;i++)fast.advance(1/60,{gas:true})
 assert.equal(fast.speed,surgeSpeed)
 for(let i=0;i<60*5;i++)fast.advance(1/60,{gas:true})
 assert.equal(fast.speed,maxSpeed)
}
console.log('Weather passed')
