// What the desert does by itself in a free ride and in the deep desert:
// lightning in a storm, quicksand, drum sand and wild worms. No DOM, no
// Three.js, and all chance comes in through random.
import {predict,submerged} from './enemies.mjs'
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const fract=x=>x-Math.floor(x)
const chance=(i,j,k)=>fract(Math.sin(i*269.5+j*183.3+k*97.1)*43758.5453)

// Quicksand and drum sand lie in fixed places, one patch at most to a cell.
// None lie near where a ride begins.
export const patchCell=105,sinkRadius=10,drumRadius=8,calm=260
export function patchAt(i,j){
 const roll=chance(i,j,0),kind=roll<.34?'sink':roll<.58?'drum':null
 if(!kind)return null
 const x=(i+.2+.6*chance(i,j,1))*patchCell,z=(j+.2+.6*chance(i,j,2))*patchCell
 if(Math.hypot(x,z)<calm)return null
 return {key:i+','+j,kind,radius:kind==='sink'?sinkRadius:drumRadius,x,z}
}
export function patchesNear(x,z){
 const i=Math.floor(x/patchCell),j=Math.floor(z/patchCell),found=[]
 for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
  const patch=patchAt(i+a,j+b)
  if(patch)found.push(patch)
 }
 const far=p=>(p.x-x)**2+(p.z-z)**2
 return found.sort((a,b)=>far(a)-far(b))
}

// Lightning lands where the worm is heading, give or take, after a warning.
export const boltWarning=1.6,boltRadius=5.5,boltFlash=.4
// A wild worm is forty rings a metre apart, like the rival.
const rings=40,sunk=-7.5,crest=1.6,wildSpeed=15,wildLife=11,wildReach=5
export class Chaos {
 constructor({terrain,random=Math.random}){
  this.terrain=terrain;this.random=random
  this.spine=new Float64Array(rings*4)
  this.reset()
 }
 reset(){
  this.bolts=[];this.events=[]
  this.nextBolt=3
  this.inside='';this.drummed=new Map()
  this.boom=null
  this.wild={visible:false,spine:this.spine,age:0,hit:0}
  this.worm=null;this.nextWorm=30+30*this.random()
  this.turn=0;this.heading=null;this.time=0
 }
 emit(type,at,more){this.events.push({type,x:at.x,z:at.z,...more})}
 drain(){return this.events.splice(0)}
 // mission is null in a free ride, where nothing costs health. worms says
 // whether wild worms may come: the deep desert has a rival of its own.
 step(h,ride,mission,storm,worms){
  this.time+=h
  if(this.heading===null)this.heading=ride.heading
  if(h>0)this.turn=mix(this.turn,Math.max(-1.6,Math.min(1.6,(ride.heading-this.heading)/h)),1-Math.exp(-12*h))
  this.heading=ride.heading
  const live=!mission||mission.live
  this.lightning(h,ride,mission,live?storm:0)
  this.patches(h,ride,mission,live,worms)
  if(this.boom){this.boom.age+=h;if(this.boom.age>1.4)this.boom=null}
  this.roam(h,ride,live&&worms)
 }
 // The worm stops dead and is thrown about. In the deep desert it is hurt too.
 strike(ride,mission,reason,at,lift){
  if(mission&&!mission.hurt(reason,at))return false
  ride.speed*=.35;ride.shock=1
  if(lift&&!ride.flying)ride.launch(lift)
  return true
 }
 lightning(h,ride,mission,storm){
  for(const bolt of this.bolts){
   bolt.left-=h
   if(bolt.left<=0&&!bolt.struck){
    bolt.struck=true
    const hit=!submerged(ride)&&Math.hypot(bolt.x-ride.x,bolt.z-ride.z)<boltRadius
    this.emit('bolt',bolt,{hit:hit&&this.strike(ride,mission,'Struck by lightning',bolt,0)})
   }
  }
  this.bolts=this.bolts.filter(bolt=>bolt.left>-boltFlash)
  if(storm<.6)return
  this.nextBolt-=h
  if(this.nextBolt>0)return
  this.nextBolt=2.2+3*this.random()
  // Somewhere within a few worm widths of where it will be.
  const at=predict(ride,this.turn,boltWarning),a=this.random()*Math.PI*2,r=16*this.random()
  const x=at.x+r*Math.sin(a),z=at.z+r*Math.cos(a)
  this.bolts.push({kind:'bolt',x,z,y:this.terrain(x,z),left:boltWarning,struck:false,seed:this.random()})
 }
 patches(h,ride,mission,live,worms){
  ride.mire=0
  const patch=patchesNear(ride.x,ride.z)[0]
  const on=live&&patch&&!submerged(ride)&&!ride.airborne&&ride.height<1.5&&Math.hypot(patch.x-ride.x,patch.z-ride.z)<patch.radius
  if(!on){this.inside='';return}
  const entered=this.inside!==patch.key
  this.inside=patch.key
  if(patch.kind==='sink'){
   ride.mire=1
   if(entered){
    this.emit('mire',patch)
    mission?.say('Quicksand. Jump clear')
   }
  }else if(entered&&!(this.time-this.drummed.get(patch.key)<40)){
   // The sand booms under the worm, and something answers.
   this.drummed.set(patch.key,this.time)
   this.boom={x:patch.x,z:patch.z,age:0}
   this.emit('boom',patch)
   mission?.say('Drum sand. Something heard that')
   if(mission)mission.encounter.summon?.('rival')
   else if(worms&&!this.worm)this.breach(ride,true)
  }
 }
 // A wild worm surfaces ahead and to one side. Most cross the path and go
 // their way. One that charges keeps turning for the rider.
 breach(ride,charging){
  const side=this.random()<.5?-1:1,a=ride.heading+side*(.35+.5*this.random()),far=70
  const x=ride.x+far*Math.sin(a),z=ride.z+far*Math.cos(a)
  const meet=predict(ride,this.turn,3.4)
  this.worm={x,z,heading:Math.atan2(meet.x-x,meet.z-z)+(charging?0:side*.25),charging,age:0,trail:[],struck:false}
  this.emit('breach',this.worm)
 }
 roam(h,ride,allowed){
  const worm=this.worm
  if(!worm){
   this.wild.visible=false
   if(!allowed)return
   this.nextWorm-=h
   if(this.nextWorm<=0&&ride.speed>8){
    this.nextWorm=45+45*this.random()
    this.breach(ride,this.random()<.3)
   }
   return
  }
  worm.age+=h
  if(worm.charging&&worm.age<wildLife-3){
   const at=predict(ride,this.turn,Math.min(2,Math.hypot(ride.x-worm.x,ride.z-worm.z)/wildSpeed))
   const want=wrap(Math.atan2(at.x-worm.x,at.z-worm.z)-worm.heading)
   worm.heading+=Math.max(-.55*h,Math.min(.55*h,want))
  }
  // Lay down a point of the path every metre, newest first.
  const s=Math.sin(worm.heading),c=Math.cos(worm.heading)
  worm.x+=s*wildSpeed*h;worm.z+=c*wildSpeed*h
  const last=worm.trail[0]
  if(!last||Math.hypot(worm.x-last.x,worm.z-last.z)>=1){
   worm.trail.unshift({x:worm.x,z:worm.z})
   worm.trail.length=Math.min(worm.trail.length,rings)
  }
  const p=this.spine,head=worm.trail[0],tail=worm.trail.at(-1),short=worm.trail.length
  for(let i=0;i<rings;i++){
   // Before the path is long enough, the body lies straight behind.
   const at=i<short?worm.trail[i]:{x:tail.x-(i-short+1)*s,z:tail.z-(i-short+1)*c}
   const x=i?at.x:worm.x,z=i?at.z:worm.z
   const up=smooth(0,1.4,worm.age-i*.05)*(1-smooth(wildLife-2.4,wildLife-.4,worm.age-i*.03))
   const top=mix(crest+.5*Math.sin(worm.age*2.2-i*.25),-2.9,smooth(20,38,i))
   p[i*4]=x;p[i*4+1]=this.terrain(x,z)+mix(sunk,top,up);p[i*4+2]=z;p[i*4+3]=0
  }
  Object.assign(this.wild,{visible:true,age:worm.age})
  // Any part of it out of the sand knocks the rider's worm aside.
  if(!worm.struck&&worm.age>1&&worm.age<wildLife-2.4&&!submerged(ride)){
   for(let i=0;i<30;i++){
    if(Math.hypot(p[i*4]-ride.x,p[i*4+2]-ride.z)>wildReach)continue
    worm.struck=true
    this.strike(ride,null,'',ride,9)
    this.emit('bite',ride)
    break
   }
  }
  if(worm.age>=wildLife){this.worm=null;this.wild.visible=false}
 }
}
