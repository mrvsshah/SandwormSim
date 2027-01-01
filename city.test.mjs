import assert from 'node:assert/strict'
import {Ride} from './ride.mjs'
import {Mission,levels} from './missions.mjs'
import {City,blockAt,pumpsNear,signal,cycle,pitch,roadHalf,fines,tank,shopAt} from './city.mjs'
import {commuter} from './autopilot.mjs'
const flat=()=>0
const seeded=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647
const city=levels.findIndex(level=>level.city)
const begin=seed=>{
 const ride=new Ride(flat),mission=new Mission(city,{terrain:flat,random:seeded(seed)})
 return {ride,mission,town:mission.encounter}
}
// Buildings keep off the streets, and every part of town has a sand shop.
{
 let shops=0
 for(let i=-6;i<6;i++)for(let j=-6;j<6;j++){
  assert.deepEqual(blockAt(i,j),blockAt(i,j))
  for(const b of blockAt(i,j)){
   const x=b.x-i*pitch,z=b.z-j*pitch
   assert(x-b.w/2>=roadHalf+2&&x+b.w/2<=pitch-roadHalf-2&&z-b.d/2>=roadHalf+2&&z+b.d/2<=pitch-roadHalf-2)
   if(b.kind)shops++
  }
  assert.equal(blockAt(i,j).some(b=>b.kind),shopAt(i,j))
 }
 assert(shops>8)
 for(const [x,z] of [[0,0],[900,-400],[-2000,3000]])assert(pumpsNear(x,z).length>0)
}
// The two streets at a crossing are never green together.
for(let t=0;t<cycle*2;t+=.25){
 const a=signal(3,-2,0,t),b=signal(3,-2,1,t)
 assert(a===2||b===2)
 assert(!(a===2&&b===2))
}
// A worm left standing runs out of sand.
{
 const {ride,mission}=begin(1)
 for(let i=0;i<60*400&&!mission.done;i++)mission.advance(1/60,ride,{})
 assert.equal(mission.state,'lost');assert.equal(mission.reason,'Out of sand')
}
// Sand goes with the distance, and a shop fills the tank at a price.
{
 const {ride,mission,town}=begin(2)
 const pump=pumpsNear(0,0)[0]
 // Nothing is used while the brief is up.
 for(let i=0;i<60*3;i++)mission.advance(1/60,ride,{gas:true})
 const sand=town.sand,from=ride.distance
 for(let i=0;i<60*4;i++)mission.advance(1/60,ride,{gas:true})
 const used=sand-town.sand,gone=(ride.distance-from)/16
 assert(used>gone&&used<gone+.6,used+' for '+gone)
 Object.assign(ride,{x:pump.x,z:pump.z+3,speed:0})
 const bill=town.bill
 for(let i=0;i<60*6;i++)mission.advance(1/60,ride,{})
 assert.equal(town.sand,tank)
 assert(town.bill-bill>85*(tank-26)-1)
 assert(town.lines.get('Sand')>0)
}
// Running a red light is a fine and a star. A green one is free.
for(const [want,fined] of [[2,true],[0,false]]){
 const {ride,mission,town}=begin(3)
 let t=0
 while(signal(0,1,0,t+3.2)!==want||signal(0,1,0,t+3.9)!==want)t+=.1
 town.time=t
 Object.assign(ride,{x:0,z:pitch-70,speed:19})
 town.cars.length=0;town.traffic=()=>{}
 for(let i=0;i<60*5;i++)mission.advance(1/60,ride,{gas:true})
 assert.equal(town.lines.has('Red lights'),fined)
 assert.equal(town.wanted>0,fined)
}
// A car under the head is scrap, and the police come.
{
 const {ride,mission,town}=begin(4)
 for(let i=0;i<60*3;i++)mission.advance(1/60,ride,{})
 const car=town.cars.find(car=>!car.patrol)
 Object.assign(ride,{x:car.x,z:car.z,speed:10})
 mission.advance(1/60,ride,{})
 assert(car.flat>0)
 assert.equal(town.lines.get('Cars'),fines.car)
 assert.equal(town.wanted,1)
 for(let i=0;i<30;i++)mission.advance(1/60,ride,{})
 assert(town.cars.some(car=>car.patrol))
 assert(mission.drain().some(e=>e.type==='crush'))
}
// A patrol car that stays alongside costs a point. Three and the licence goes.
{
 const {ride,mission,town}=begin(5)
 for(let round=0;round<3;round++){
  town.wanted=1
  for(let i=0;i<60*40&&mission.health===3-round;i++){
   Object.assign(ride,{x:0,z:0,speed:0})
   mission.advance(1/60,ride,{})
  }
  assert.equal(mission.health,2-round)
  mission.safe=0
 }
 assert.equal(mission.state,'lost');assert.equal(mission.reason,'Licence revoked')
}
// A worm under the street is never caught, and the police give up.
{
 const {ride,mission,town}=begin(6)
 town.wanted=2
 for(let i=0;i<60*30;i++){ride.speed=0;mission.advance(1/60,ride,{dive:true})}
 assert.equal(mission.health,3)
 assert.equal(town.wanted,0)
 assert(town.lines.has('Tunnelling'))
}
// A building stops a worm on the surface and lets one pass underneath.
{
 const {ride,mission,town}=begin(7)
 for(let i=0;i<60*3;i++)mission.advance(1/60,ride,{})
 const b=town.blocks.find(b=>Math.abs(b.x)<pitch&&b.z>0&&b.z<pitch)
 const east=Math.sign(b.x)
 Object.assign(ride,{x:b.x-east*(b.w/2+8),z:b.z,heading:east*Math.PI/2,speed:15})
 for(let i=0;i<60;i++)mission.advance(1/60,ride,{gas:true})
 assert(Math.abs(ride.x-b.x)>=b.w/2+3-1e-6)
 assert(ride.speed<=2.5)
 assert.equal(town.lines.get('Property'),fines.building)
}
// The commute can be done, at a price, and every car stays on its street.
for(const seed of [1,2,3]){
 const {ride,mission,town}=begin(seed),pilot=commuter(pumpsNear)
 for(let i=0;i<60*600&&!mission.done;i++){
  mission.advance(1/60,ride,pilot(ride,town))
  for(const car of town.cars){
   assert(Number.isFinite(car.x)&&Number.isFinite(car.z))
   const x=Math.abs(car.x-Math.round(car.x/pitch)*pitch),z=Math.abs(car.z-Math.round(car.z/pitch)*pitch)
   assert(Math.min(x,z)<roadHalf,'car off the street')
  }
 }
 assert.equal(mission.state,'won',mission.reason+' after '+mission.time.toFixed(0)+'s, errand '+town.errand+', sand '+town.sand.toFixed(0))
 assert(town.lines.get('Sand')>0)
 console.log('city',seed,mission.time.toFixed(0)+'s',town.summary(),'stars',mission.stars,JSON.stringify([...town.lines].map(([k,v])=>k+' '+Math.round(v))))
}
console.log('City passed')
