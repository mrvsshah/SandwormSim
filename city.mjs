// Sandworm as your daily drive: errands across a city on a worm that eats
// sand by the tonne. The streets, the lights, the traffic, the police and the
// bill. No DOM, no Three.js, and all chance comes in through random.
import {submerged} from './enemies.mjs'
const mix=(a,b,t)=>a+(b-a)*t
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const fract=x=>x-Math.floor(x)
const chance=(i,j,k)=>fract(Math.sin(i*127.1+j*311.7+k*74.7)*43758.5453)

// Streets run both ways every pitch metres. A block is what lies between.
export const pitch=72,roadHalf=9,lane=4.5,kerb=3
const lot=(pitch-2*roadHalf-2*kerb)/2
// One block in seven has a sand shop on its first corner.
export const shopAt=(i,j)=>chance(i,j,9)<.15
// The buildings of a block: centre, width, depth, height, a seed for the
// look, and kind 1 for a sand shop. Some plots are left open.
export function blockAt(i,j){
 const found=[],tall=.35+.65*chance(Math.floor(i/3),Math.floor(j/3),5)
 for(let k=0;k<4;k++){
  const a=k%2,b=k>>1,seed=chance(i*4+a,j*4+b,1)
  const shop=!k&&shopAt(i,j)
  if(!shop&&seed<.14)continue
  const w=shop?20:lot-2-5*chance(i,j,k+20),d=shop?16:lot-2-5*chance(i,j,k+30)
  found.push({
   x:i*pitch+roadHalf+kerb+lot*(a+.5),z:j*pitch+roadHalf+kerb+lot*(b+.5),w,d,
   h:shop?6.5:7+Math.round(46*tall*seed*seed+9*chance(i,j,k+40)),seed,kind:shop?1:0
  })
 }
 return found
}
// Where a worm stops to fill up: on the street beside the shop.
export const pumpAt=(i,j)=>({x:i*pitch,z:j*pitch+roadHalf+kerb+lot/2,i,j})
export function pumpsNear(x,z,reach=5){
 const i=Math.round(x/pitch),j=Math.floor(z/pitch),found=[]
 for(let a=-reach;a<=reach;a++)for(let b=-reach;b<=reach;b++)if(shopAt(i+a,j+b))found.push(pumpAt(i+a,j+b))
 const far=p=>Math.abs(p.x-x)+Math.abs(p.z-z)
 return found.sort((a,b)=>far(a)-far(b))
}
// The lights at a crossing give each street seven seconds, then two of amber.
export const cycle=18
// 0 green, 1 amber, 2 red, for traffic along z (axis 0) or along x (axis 1).
export function signal(i,j,axis,time){
 const t=(time+cycle*chance(i,j,3))%cycle,own=axis?(t+cycle/2)%cycle:t
 return own<7?0:own<9?1:2
}

export const tank=40,perMetre=1/16,idling=.12,price=85,speedLimit=50/3.6
export const fines={red:180,speeding:240,car:24000,patrol:61000,building:9500,tunnel:4000,stopped:500}
const errands=[
 ['School run','The worm filled the whole drop-off lane'],
 ['Office','It took eleven parking spaces'],
 ['Dentist','They asked you not to wait outside'],
 ['Groceries','The trolley bay did not survive'],
 ['Home','The neighbours are writing to the council']
]
const carSpeed=11,patrolSpeed=20.5,gripRadius=10,gripTime=1.6,headRadius=5
export class City {
 constructor({random}){
  this.random=random
  // pumps: the sand shops near enough to draw, each with how full its pile is.
  this.cars=[];this.signals=[];this.blocks=[];this.pumps=[]
  this.key='';this.time=0
  this.sand=26;this.bill=0;this.lines=new Map()
  this.wanted=0;this.calm=0;this.hold=0
  this.errand=0;this.parked=0;this.filling=0;this.fast=0;this.bumped=0
  this.under=false;this.crossing=null
  this.stop={kind:'stop',x:0,y:0,z:0,marked:true,label:errands[0][0],visible:true,hold:0}
  this.shop={kind:'pump',x:0,y:0,z:0,marked:false,label:'Sand shop',visible:false,fill:0}
  this.place({x:0,z:0},0)
 }
 get foes(){return [this.stop,this.shop,...this.cars.filter(car=>car.patrol&&car.flat<1)]}
 summary(){return '$'+Math.round(this.bill).toLocaleString('en-US')}
 charge(name,amount){
  this.bill+=amount
  this.lines.set(name,(this.lines.get(name)??0)+amount)
 }
 // The next errand: a few blocks off, half way along a street.
 place(from,heading){
  const i=Math.round(from.x/pitch),j=Math.floor(from.z/pitch)
  let a,b
  do{a=Math.floor(this.random()*7)-3;b=Math.floor(this.random()*7)-3}while(Math.abs(a)+Math.abs(b)<3||Math.abs(a)+Math.abs(b)>4)
  Object.assign(this.stop,{x:(i+a)*pitch,z:(j+b)*pitch+pitch/2,label:errands[this.errand][0],hold:0})
 }
 offend(mission,name,amount,text,stars){
  this.charge(name,amount)
  this.wanted=Math.min(3,this.wanted+stars);this.calm=0
  mission.say(text+'. $'+amount.toLocaleString('en-US'))
 }
 step(h,ride,mission){
  this.time+=h
  this.survey(ride)
  const live=mission.state==='playing'&&mission.live,up=!submerged(ride)
  if(live)this.drive(h,ride,mission,up)
  this.traffic(h,ride,mission,live&&up)
  this.patrols(h,ride,mission,live,up)
  mission.task='Sand '+Math.ceil(this.sand)+' t · '+this.summary()+(this.wanted?' · '+'★'.repeat(this.wanted):'')
 }
 // What stands around the worm, for collisions and for drawing.
 survey(ride){
  const i=Math.floor(ride.x/pitch),j=Math.floor(ride.z/pitch)
  if(this.key!==i+','+j){
   this.key=i+','+j
   this.blocks=[]
   for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++)this.blocks.push(...blockAt(i+a,j+b))
   this.pumps=pumpsNear(ride.x,ride.z,3).slice(0,6).map(pump=>({...pump,stock:1}))
  }
  this.signals=[]
  const ci=Math.round(ride.x/pitch),cj=Math.round(ride.z/pitch)
  for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
   const x=(ci+a)*pitch,z=(cj+b)*pitch
   for(let k=0;k<4;k++){
    // One head on the near right corner of each approach.
    const axis=k%2,dir=k<2?1:-1,across=roadHalf+1.2
    this.signals.push({
     x:x+(axis?-dir*across:dir*across),z:z+(axis?-dir*across:-dir*across),
     heading:axis?dir*Math.PI/2:dir>0?0:Math.PI,state:signal(ci+a,cj+b,axis,this.time)
    })
   }
  }
 }
 drive(h,ride,mission,up){
  // It eats whether it moves or not, and half as much again under the street.
  this.sand=Math.max(0,this.sand-h*(idling+ride.speed*perMetre*(up?1:1.5)))
  if(!this.sand)return mission.lose('Out of sand')
  const {stop,shop}=this
  // Under the street is quick and ruinous.
  if(!up&&!this.under)this.offend(mission,'Tunnelling',fines.tunnel,'Unlicensed tunnelling',0)
  this.under=!up
  // Over the limit for three seconds in a row.
  this.fast=up&&ride.speed>speedLimit+1?this.fast+h:0
  if(this.fast>3){this.fast=-3;this.offend(mission,'Speeding',fines.speeding,'Speeding',0)}
  this.lights(ride,mission,up)
  this.walls(h,ride,mission,up)
  // The nearest sand shop shows once the tank is under half.
  const pump=pumpsNear(ride.x,ride.z)[0]
  Object.assign(shop,pump??{},{visible:!!pump,marked:!!pump&&this.sand<tank/2})
  const slow=ride.speed<3&&up
  if(pump&&slow&&Math.hypot(pump.x-ride.x,pump.z-ride.z)<14&&this.sand<tank){
   const load=Math.min(tank-this.sand,10*h)
   this.sand+=load;this.charge('Sand',load*price)
   this.filling+=h
   if(this.filling>.5){this.filling=0;mission.emit('fill',pump)}
   mission.prompt=this.sand<tank?'Filling up. '+Math.ceil(this.sand)+' of '+tank+' tonnes':'Full'
  }else if(this.sand<9)mission.prompt='Sand low. Find a sand shop'
  shop.fill=this.sand/tank
  // Park on the mark to finish the errand.
  const far=Math.hypot(stop.x-ride.x,stop.z-ride.z)
  if(far<13&&up){
   if(ride.speed<4)stop.hold+=h
   else{stop.hold=0;mission.prompt='Slow down to park'}
   if(stop.hold>.6){
    const [name,remark]=errands[this.errand]
    this.errand++
    mission.score(stop)
    if(mission.state!=='playing')return
    mission.say(name+' done. '+remark,3.2)
    this.place(stop,ride.heading)
   }
  }else stop.hold=0
 }
 // Crossing a stop line against the light.
 lights(ride,mission,up){
  const i=Math.round(ride.x/pitch),j=Math.round(ride.z/pitch)
  const x=ride.x-i*pitch,z=ride.z-j*pitch
  const inside=Math.abs(x)<roadHalf+2&&Math.abs(z)<roadHalf+2
  const key=inside?i+','+j:null
  if(key&&key!==this.crossing&&up){
   // Which street it came in along.
   const axis=Math.abs(Math.sin(ride.heading))>Math.SQRT1_2?1:0
   if(signal(i,j,axis,this.time)===2&&ride.speed>3)this.offend(mission,'Red lights',fines.red,'Ran a red light',1)
  }
  this.crossing=key
 }
 // A building stops a worm on the surface, and is never the same again.
 walls(h,ride,mission,up){
  this.bumped-=h
  if(!up)return
  for(const b of this.blocks){
   if(ride.height>b.h)continue
   const x=ride.x-b.x,z=ride.z-b.z,w=b.w/2+3,d=b.d/2+3
   if(Math.abs(x)>=w||Math.abs(z)>=d)continue
   // Out by the nearest wall.
   if(w-Math.abs(x)<d-Math.abs(z))ride.x=b.x+Math.sign(x||1)*w
   else ride.z=b.z+Math.sign(z||1)*d
   if(ride.speed>5&&this.bumped<=0){
    this.bumped=2
    this.offend(mission,'Property',fines.building,b.kind?'Hit the sand shop':'Hit a building',1)
    mission.emit('crash',ride)
    ride.shock=1
   }
   ride.speed=Math.min(ride.speed,2.5)
   return
  }
 }
 // A car keeps to its lane: along z on street k (axis 0) or along x (axis 1).
 where(car){
  const line=car.road*pitch+(car.axis?-1:1)*car.dir*lane
  car.x=car.axis?car.s:line;car.z=car.axis?line:car.s
  car.aim=car.axis?car.dir*Math.PI/2:car.dir>0?0:Math.PI
 }
 spawn(ride,patrol){
  const axis=this.random()<.5?0:1,dir=this.random()<.5?-1:1
  const along=axis?ride.x:ride.z,across=axis?ride.z:ride.x
  const car={
   axis,dir,patrol,road:Math.round(across/pitch)+Math.floor(this.random()*5)-2,
   s:along+(this.random()<.5?-1:1)*(patrol?110:120+50*this.random()),
   speed:patrol?patrolSpeed:carSpeed,heading:0,flat:0,honk:0,paint:this.random(),kind:patrol?'patrol':'car',
   y:0,marked:patrol,danger:patrol,label:'Police',visible:true,hold:0
  }
  this.where(car);car.heading=car.aim
  this.cars.push(car)
  return car
 }
 traffic(h,ride,mission,hit){
  const cars=this.cars
  for(let count=cars.filter(car=>!car.patrol).length;count<34;count++)this.spawn(ride,false)
  for(const car of cars){
   if(car.flat){car.flat=Math.min(1,car.flat+h*6);continue}
   if(car.patrol)continue
   const ahead=car.dir*((car.axis?ride.x:ride.z)-car.s),beside=Math.abs((car.axis?ride.z:ride.x)-(car.axis?car.z:car.x))
   let want=carSpeed
   // The light, from a little way back.
   const next=car.dir>0?Math.ceil((car.s+roadHalf+3)/pitch):Math.floor((car.s-roadHalf-3)/pitch)
   const line=car.dir*(next*pitch-car.s)-roadHalf-3
   const state=car.axis?signal(next,car.road,1,this.time):signal(car.road,next,0,this.time)
   if(state&&line<16&&line>-.5)want=Math.min(want,Math.max(0,line)*1.4)
   // The car in front.
   for(const other of cars){
    if(other===car||other.axis!==car.axis||other.road!==car.road||other.dir!==car.dir)continue
    const gap=car.dir*(other.s-car.s)
    if(gap>0&&gap<13)want=Math.min(want,Math.max(0,gap-6)*1.5)
   }
   // The worm in front. Nobody drives into that.
   if(ahead>0&&ahead<20&&beside<7&&ride.charge<.5){
    want=Math.min(want,Math.max(0,ahead-10))
    car.honk-=h
    if(car.honk<=0&&want<2){car.honk=1.5+2*this.random();mission.emit('honk',car)}
   }
   car.speed=want<car.speed?Math.max(want,car.speed-22*h):Math.min(want,car.speed+5*h)
   const before=car.s
   car.s+=car.dir*car.speed*h
   // Now and then one turns at a crossing.
   const centre=Math.round(car.s/pitch)*pitch
   if((before-centre)*(car.s-centre)<=0&&before!==car.s&&this.random()<.3){
    const road=Math.round(car.s/pitch)
    Object.assign(car,{axis:1-car.axis,s:car.road*pitch,road,dir:this.random()<.5?-1:1})
   }
   this.where(car)
   car.heading+=wrap(car.aim-car.heading)*(1-Math.exp(-7*h))
  }
  // Under the head of a worm, a car is scrap.
  if(hit&&ride.height<2.5)for(const car of cars){
   if(car.flat||Math.hypot(car.x-ride.x,car.z-ride.z)>headRadius)continue
   if(car.patrol&&ride.speed<6)continue
   car.flat=.01;car.marked=false
   mission.emit('crush',car)
   if(car.patrol)this.offend(mission,'Patrol cars',fines.patrol,'Flattened a patrol car',2)
   else this.offend(mission,'Cars',fines.car,'Flattened a car',1)
  }
  this.cars=cars.filter(car=>Math.abs(car.x-ride.x)+Math.abs(car.z-ride.z)<(car.flat?150:car.patrol?400:230))
 }
 patrols(h,ride,mission,live,up){
  const patrols=this.cars.filter(car=>car.patrol&&!car.flat)
  if(live&&this.wanted&&patrols.length<this.wanted){
   patrols.push(this.spawn(ride,true))
   if(patrols.length===1){mission.emit('siren',ride);mission.say('Police. Dive or lose them')}
  }
  // They lose a worm they cannot see.
  if(up||!this.seen)this.seen={x:ride.x,z:ride.z}
  let near=Infinity
  for(const car of patrols){
   const far=Math.hypot(car.x-ride.x,car.z-ride.z)
   near=Math.min(near,far)
   const goal=this.wanted&&live?this.seen:{x:car.x+car.dir*(car.axis?900:0),z:car.z+car.dir*(car.axis?0:900)}
   // Close in, then sit beside it. Nothing with a siren waits for a light.
   const gap=car.dir*((car.axis?goal.x:goal.z)-car.s),off=Math.abs((car.axis?goal.z:goal.x)-car.road*pitch)
   const want=this.wanted&&live&&off<pitch/2&&gap<7?ride.speed*Math.max(0,Math.cos(car.aim-ride.heading)):patrolSpeed
   car.speed=want<car.speed?Math.max(want,car.speed-30*h):Math.min(want,car.speed+12*h)
   const before=car.s
   car.s+=car.dir*car.speed*h
   const centre=Math.round(car.s/pitch)*pitch
   if((before-centre)*(car.s-centre)<=0&&before!==car.s){
    // At each crossing, take the street that closes the distance.
    const cross=Math.round(car.s/pitch),dx=goal.x-(car.axis?cross*pitch:car.road*pitch),dz=goal.z-(car.axis?car.road*pitch:cross*pitch)
    const along=car.axis?dx:dz,across=car.axis?dz:dx
    if(Math.abs(across)>pitch/2&&(Math.abs(across)>Math.abs(along)||along*car.dir<0))Object.assign(car,{axis:1-car.axis,s:car.road*pitch,road:cross,dir:Math.sign(across)})
    else if(along*car.dir<-pitch/2)car.dir=-car.dir
   }
   this.where(car)
   car.heading+=wrap(car.aim-car.heading)*(1-Math.exp(-9*h))
   car.hold=live&&up&&far<gripRadius?car.hold+h/gripTime:Math.max(0,car.hold-2*h)
   if(car.hold>=1){
    // Pulled over: a ticket, a point off the licence, and a standing start.
    car.hold=0
    this.charge('Stopped by police',fines.stopped)
    this.wanted=0;ride.speed=0
    if(mission.hurt('Licence revoked',ride))mission.say('Pulled over. One point off your licence')
   }
  }
  this.hold=Math.max(0,...patrols.map(car=>car.hold))
  if(live&&this.hold>0&&this.hold<1)mission.prompt='Police alongside. Dive or pull away'
  // Out of sight for long enough, and they give up.
  if(this.wanted&&live){
   this.calm=near>70||!up?this.calm+h:0
   if(this.calm>9){this.wanted=0;mission.say('Lost them')}
  }
 }
}
